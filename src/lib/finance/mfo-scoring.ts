import { z } from 'zod';
import { isBlockedBrandText } from '../firewall-guard';
import { estimateNewStandardMfoRepayment, MFO_LEGAL_LIMITS } from './mfo-cap';
import type { PayoutMethod } from '../../db/schema';

export type CreditHistoryTier = 'good' | 'average' | 'bad_closed' | 'active_overdue';
export type IncomeStability = 'official' | 'self_employed' | 'informal' | 'pension' | 'none';

export interface MfoScoringInput {
  applicationDate: string; // Дата предполагаемого заключения договора, YYYY-MM-DD.
  amountRub: number;
  termDays: number;
  age: number;
  creditHistory: CreditHistoryTier;
  incomeStability: IncomeStability;
  existingMfoCount: number;
  overdueMfoCount?: number;
  // Включает потребительские кредиты банков и займы МФО.
  outstandingOver200PskCount?: number;
  outstandingOver100PskCount?: number;
  // null означает, что погашенных договоров с ПСК выше 100% не было.
  daysSinceOver100PskSettlement?: number | null;
  totalExistingDebtRub: number;
  wantZeroPercent: boolean;
  firstLoanEligibleOfferIds?: readonly number[]; // Заёмщик подтвердил право на первый заём.
  preferredPayout?: PayoutMethod;
  needRoundTheClock?: boolean;
  needNoCalls?: boolean;
}

export interface CatalogMfoOffer {
  id: number;
  slug: string;
  title: string;
  legalEntity: string;
  inn: string;
  erid: string;
  affiliateUrl: string;
  minAmountRub: number;
  maxAmountRub: number;
  minTermDays: number;
  maxTermDays: number;
  dailyRatePct: number;
  // ПСК для запрошенных суммы и срока по стандартным условиям.
  standardPskPct?: number;
  isZeroPercentFirstLoan: boolean;
  firstLoanPromotion?: {
    minAmountRub: number;
    maxAmountRub: number;
    minTermDays: number;
    maxTermDays: number;
    pskPct?: number;
    availableForRepeat?: boolean;
  };
  acceptsBadCredit: boolean;
  isRoundTheClock: boolean;
  noPhoneCalls: boolean;
  ageMin: number;
  ageMax: number;
  approvalRatePct: number;
  payoutMethods: PayoutMethod[];
  epcRub: number;
  isActive: boolean;
}

export type PreparedMfoOffer = Omit<CatalogMfoOffer, 'affiliateUrl'>;

export interface RankedMfoMatch {
  offer: PreparedMfoOffer;
  estimatedApprovalPct: number;
  estimatedReturnRub: number;
  zeroPercentApplied: boolean;
  appliedPskPct: number | null;
  creditLimitWarning: string | null;
  matchReasons: string[];
  rankScore: number;
}

export type MfoScoringCalcSegment =
  | 'mfo_cross_bfl'
  | 'mfo_zero_pct'
  | 'mfo_bad_ki'
  | 'mfo_standard';

export interface MfoScoringResult {
  approvalIndexPct: number;
  riskTier: 'high_chance' | 'medium_chance' | 'low_chance' | 'overindebted_switch_to_bfl';
  shouldCrossSellBfl: boolean;
  bflCrossSellMessage: string | null;
  calcSegment: MfoScoringCalcSegment;
  estimatedStandardReturnRub: number;
  estimatedZeroPercentReturnRub: number;
  legalMaxCapTotalRub: number;
  matches: RankedMfoMatch[];
}

const money = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER / 100);
const count = z.number().int().nonnegative();
const applicationNumbers = z.object({
  applicationDate: z.string().date().refine(
    (date) => date >= MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_START_DATE,
    'Скоринг поддерживает новые договоры с 1 апреля 2026 года'
  ),
  amountRub: money.positive(),
  termDays: count.min(1).max(365),
  age: count,
  existingMfoCount: count,
  overdueMfoCount: count.optional(),
  outstandingOver200PskCount: count.optional(),
  outstandingOver100PskCount: count.optional(),
  daysSinceOver100PskSettlement: count.nullable().optional(),
  totalExistingDebtRub: money,
});
type ApplicationNumbers = z.output<typeof applicationNumbers>;

// 545-ФЗ, ст. 4 и п. 13 ч. 1 ст. 12 закона 151-ФЗ в редакции с 01.04.2027.
export function getExpensiveCreditThreshold(applicationDate: string) {
  if (applicationDate < '2026-10-01') return null;
  return applicationDate < '2027-04-01' ? 200 : 100;
}

function getExpensiveCreditLimit(input: Pick<ApplicationNumbers, 'applicationDate' | 'outstandingOver200PskCount' |
  'outstandingOver100PskCount' | 'daysSinceOver100PskSettlement'>) {
  const thresholdPct = getExpensiveCreditThreshold(input.applicationDate);
  if (thresholdPct === null) return null;
  if (thresholdPct === 200) {
    const outstandingCount = input.outstandingOver200PskCount;
    return {
      thresholdPct,
      borrowerAtLimit: outstandingCount === undefined ? null : outstandingCount >= 2,
    };
  }

  const outstandingCount = input.outstandingOver100PskCount;
  const daysSinceSettlement = input.daysSinceOver100PskSettlement;
  const withinWaitingPeriod = typeof daysSinceSettlement === 'number' && daysSinceSettlement < 4;
  if ((outstandingCount !== undefined && outstandingCount > 0) || withinWaitingPeriod) {
    return { thresholdPct, borrowerAtLimit: true };
  }
  return {
    thresholdPct,
    borrowerAtLimit: outstandingCount === 0 && daysSinceSettlement !== undefined ? false : null,
  };
}

function passesFirewall(offer: RankedMfoMatch['offer'], affiliateUrl: string): boolean {
  if (typeof affiliateUrl !== 'string' || !affiliateUrl.trim()) return false;
  if (isBlockedBrandText(JSON.stringify(offer)) || isBlockedBrandText(affiliateUrl)) return false;
  try {
    return !isBlockedBrandText(decodeURIComponent(affiliateUrl));
  } catch {
    return false;
  }
}

const pskPctSchema = z.number().finite().nonnegative();

const DAY_MS = 86_400_000;
const onlineMfoCheckInput = z.object({
  applicationDate: z.string().date(),
  lender: z.enum(['mfc', 'mcc']),
  pskPct: pskPctSchema.optional(),
  activeExpensiveCount: count.optional(),
  lastExpensiveSettlement: z.string().date().nullable().optional(),
  hasBiometrics: z.boolean().optional(),
  hasSelfBan: z.boolean().optional(),
  fraudDatabase: z.enum(['no', 'suspected', 'confirmed', 'unknown']),
}).refine(({ applicationDate, lastExpensiveSettlement }) =>
  !lastExpensiveSettlement || lastExpensiveSettlement <= applicationDate, { path: ['lastExpensiveSettlement'] });

export type OnlineMfoCheckInput = z.input<typeof onlineMfoCheckInput>;

export function checkOnlineMfoEligibility(input: OnlineMfoCheckInput) {
  const parsed = onlineMfoCheckInput.safeParse(input);
  if (!parsed.success) return null;
  const { applicationDate, lender, pskPct, activeExpensiveCount, lastExpensiveSettlement,
    hasBiometrics, hasSelfBan, fraudDatabase } = parsed.data;
  const blockers: Array<'self_ban' | 'biometrics' | 'fraud_database' | 'expensive_count' | 'expensive_wait'> = [];
  const unknown: Array<'self_ban' | 'biometrics' | 'fraud_database' | 'expensive_limit'> = [];
  const biometricsRequired = applicationDate >= (lender === 'mfc' ? '2026-03-01' : '2027-03-01');
  if (biometricsRequired && hasBiometrics === false) blockers.push('biometrics');
  if (biometricsRequired && hasBiometrics === undefined) unknown.push('biometrics');
  if (hasSelfBan === true) blockers.push('self_ban');
  if (hasSelfBan === undefined) unknown.push('self_ban');
  if (applicationDate >= '2026-03-01') {
    if (fraudDatabase === 'confirmed') blockers.push('fraud_database');
    if (fraudDatabase === 'suspected' || fraudDatabase === 'unknown') unknown.push('fraud_database');
  }

  const settlementTime = lastExpensiveSettlement ? Date.parse(lastExpensiveSettlement) : lastExpensiveSettlement === null ? null : undefined;
  const elapsedDays = typeof settlementTime === 'number'
    ? (Date.parse(applicationDate) - settlementTime) / DAY_MS
    : settlementTime;
  const creditLimit = getExpensiveCreditLimit({
    applicationDate,
    outstandingOver200PskCount: activeExpensiveCount,
    outstandingOver100PskCount: activeExpensiveCount,
    daysSinceOver100PskSettlement: elapsedDays,
  });
  let nextExpensiveDate: string | null = null;
  if (creditLimit && (pskPct === undefined || pskPct > creditLimit.thresholdPct)) {
    if (creditLimit.borrowerAtLimit && pskPct !== undefined) {
      if (activeExpensiveCount !== undefined && activeExpensiveCount >= (creditLimit.thresholdPct === 100 ? 1 : 2)) {
        blockers.push('expensive_count');
      }
      if (creditLimit.thresholdPct === 100 && typeof settlementTime === 'number' && typeof elapsedDays === 'number' && elapsedDays < 4) {
        blockers.push('expensive_wait');
        if (activeExpensiveCount === 0) nextExpensiveDate = new Date(settlementTime + 4 * DAY_MS).toISOString().slice(0, 10);
      }
    } else if (creditLimit.borrowerAtLimit !== false) unknown.push('expensive_limit');
  }
  return { blockers, unknown, biometricsRequired, thresholdPct: creditLimit?.thresholdPct ?? null, nextExpensiveDate };
}

export function prepareMfoOffer({ affiliateUrl, ...offer }: CatalogMfoOffer): PreparedMfoOffer | null {
  return offer.isActive && passesFirewall(offer, affiliateUrl) ? offer : null;
}

export function scoreAndMatchMfoOffers(
  input: MfoScoringInput,
  catalog: readonly CatalogMfoOffer[]
): MfoScoringResult {
  const prepared = catalog.map(prepareMfoOffer).filter((offer) => offer !== null);
  return scorePreparedMfoOffers(input, prepared);
}

// Каталог для браузера предварительно проверяется на сервере функцией prepareMfoOffer.
export function scorePreparedMfoOffers(
  input: MfoScoringInput,
  catalog: readonly PreparedMfoOffer[]
): MfoScoringResult {
  const application = applicationNumbers.parse(input);
  const {
    amountRub: amount,
    termDays,
    age,
    existingMfoCount: existingMfo,
    overdueMfoCount = 0,
    totalExistingDebtRub: totalExistingDebt,
  } = application;
  const creditLimit = getExpensiveCreditLimit(application);
  const isHardCredit =
    input.creditHistory === 'bad_closed' || input.creditHistory === 'active_overdue';

  // 1. Оценка базового индекса одобрения (детерминированная скоринговая модель)
  let baseScore = 78;

  if (input.creditHistory === 'good') baseScore += 14;
  else if (input.creditHistory === 'average') baseScore += 4;
  else if (input.creditHistory === 'bad_closed') baseScore -= 14;
  else if (input.creditHistory === 'active_overdue') baseScore -= 30;

  if (input.incomeStability === 'official') baseScore += 6;
  else if (input.incomeStability === 'pension') baseScore += 4;
  else if (input.incomeStability === 'self_employed') baseScore += 2;
  else if (input.incomeStability === 'informal') baseScore -= 6;
  else if (input.incomeStability === 'none') baseScore -= 22;

  if (amount > 30_000) baseScore -= 10;
  else if (amount <= 15_000) baseScore += 5;

  if (existingMfo >= 5) baseScore -= 20;
  else if (existingMfo >= 3) baseScore -= 10;

  if (age < 21 || age > 70) baseScore -= 8;

  const approvalIndexPct = age < 18 ? 0 : Math.max(12, Math.min(96, Math.round(baseScore)));

  // 2. Детекция перекредитованности -> мягкий кросс-селл в калькулятор БФЛ
  const shouldCrossSellBfl = totalExistingDebt >= 250_000 || overdueMfoCount >= 3;

  let riskTier: MfoScoringResult['riskTier'];
  if (shouldCrossSellBfl) riskTier = 'overindebted_switch_to_bfl';
  else if (approvalIndexPct >= 72) riskTier = 'high_chance';
  else if (approvalIndexPct >= 48) riskTier = 'medium_chance';
  else riskTier = 'low_chance';

  const bflCrossSellMessage = shouldCrossSellBfl
    ? 'Новый заём увеличит вашу долговую нагрузку. Проверьте, подходит ли вам банкротство по 127-ФЗ.'
    : null;

  // 3. Фильтрация и ранжирование витрины (с жёсткой проверкой firewall)
  const matches: RankedMfoMatch[] = [];

  for (const offer of catalog) {
    if (amount < offer.minAmountRub || amount > offer.maxAmountRub) continue;
    if (termDays < offer.minTermDays || termDays > offer.maxTermDays) continue;
    if (age < 18 || age < offer.ageMin || age > offer.ageMax) continue;
    if (input.needRoundTheClock && !offer.isRoundTheClock) continue;
    if (input.needNoCalls && !offer.noPhoneCalls) continue;
    if (input.preferredPayout && !offer.payoutMethods.includes(input.preferredPayout)) continue;
    if (isHardCredit && !offer.acceptsBadCredit) continue;

    const promotion = offer.firstLoanPromotion;
    const zeroPercentApplied = Boolean(
      offer.isZeroPercentFirstLoan &&
      input.firstLoanEligibleOfferIds?.includes(offer.id) &&
      promotion &&
      amount >= promotion.minAmountRub && amount <= promotion.maxAmountRub &&
      termDays >= promotion.minTermDays && termDays <= promotion.maxTermDays
    );
    if (input.wantZeroPercent && !zeroPercentApplied) continue;

    const psk = pskPctSchema.safeParse(zeroPercentApplied ? promotion?.pskPct : offer.standardPskPct);
    const appliedPskPct = psk.success ? psk.data : null;
    let creditLimitWarning = null;
    if (creditLimit && creditLimit.borrowerAtLimit !== false &&
      (appliedPskPct === null || appliedPskPct > creditLimit.thresholdPct)) {
      if (creditLimit.borrowerAtLimit && appliedPskPct !== null) continue;
      creditLimitWarning = `Для проверки ограничения по займам с ПСК выше ${creditLimit.thresholdPct}% годовых нужны подтверждённая ПСК предложения и сведения о действующих обязательствах${creditLimit.thresholdPct === 100 ? ' и недавних погашениях' : ''}.`;
    }

    const creditBonus = isHardCredit ? 12 : 0;
    const estimatedApprovalPct = Math.max(
      15,
      Math.min(97, Math.round(approvalIndexPct * 0.6 + offer.approvalRatePct * 0.4 + creditBonus))
    );

    const estimatedReturnRub = zeroPercentApplied
      ? amount
      : estimateNewStandardMfoRepayment(amount, termDays, offer.dailyRatePct).estimatedReturnRub;

    const matchReasons: string[] = [];
    if (zeroPercentApplied) matchReasons.push('Первый заём под 0% при возврате в срок');
    if (isHardCredit) matchReasons.push('Лояльный скоринг при сложной КИ');
    if (offer.isRoundTheClock) matchReasons.push('Автоматическое рассмотрение 24/7');
    if (offer.noPhoneCalls) matchReasons.push('Без звонков оператора');
    if (input.preferredPayout === 'sbp' && offer.payoutMethods.includes('sbp')) {
      matchReasons.push('Перевод по СБП');
    }

    // Комбинированный скор: релевантность пользователю + монетизация (EPC)
    const epcComponent = Math.min(30, offer.epcRub / 4);
    const rankScore = Number((estimatedApprovalPct * 0.75 + epcComponent).toFixed(2));

    matches.push({
      offer,
      estimatedApprovalPct,
      estimatedReturnRub,
      zeroPercentApplied,
      appliedPskPct,
      creditLimitWarning,
      matchReasons,
      rankScore,
    });
  }

  matches.sort((a, b) => b.rankScore - a.rankScore);

  const {
    estimatedReturnRub: estimatedStandardReturnRub,
    legalMaxCapTotalRub,
  } = estimateNewStandardMfoRepayment(amount, termDays);

  const calcSegment: MfoScoringCalcSegment = shouldCrossSellBfl
    ? 'mfo_cross_bfl'
    : input.wantZeroPercent
      ? 'mfo_zero_pct'
      : input.creditHistory === 'active_overdue' || input.creditHistory === 'bad_closed'
        ? 'mfo_bad_ki'
        : 'mfo_standard';

  return {
    approvalIndexPct,
    riskTier,
    shouldCrossSellBfl,
    bflCrossSellMessage,
    calcSegment,
    estimatedStandardReturnRub,
    estimatedZeroPercentReturnRub: amount,
    legalMaxCapTotalRub,
    matches,
  };
}
