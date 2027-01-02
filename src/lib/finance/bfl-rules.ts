/**
 * Детерминированный движок проверки права на банкротство физических лиц (ФЗ-127).
 * 127-ФЗ, ст. 213.4, 213.6, 213.30 и 223.2, в редакции на 30.11.2026.
 * Госпошлина при подаче самим должником — пп. 8 п. 1 ст. 333.21 НК РФ.
 */

export interface MfcFacts {
  enforcementClosedUnderArticle46: boolean; // п. 4 ч. 1 ст. 46 229-ФЗ
  hasLaterOpenMonetaryEnforcement: boolean;
  qualifyingPensionIsMainIncome: boolean;
  participatesOrParticipatedInSvo: boolean;
  receivesChildBenefit: boolean;
  hasSeizableAssets: boolean; // без доходов, прямо исключённых для выбранного основания
  enforcementDocument?: {
    completedYearsSinceIssue: number; // полные календарные годы к дате подачи
    presentedForEnforcement: boolean;
    fullySatisfied: boolean;
  };
  completedYearsSincePreviousProcedure: number | null; // null, если предыдущей процедуры не было
}

export interface CourtFilingFacts {
  cannotFulfillObligationsOnTime: boolean;
  hasSignsOfInsolvency: boolean;
  hasInsufficientAssets: boolean;
  payingSomeCreditorsPreventsPayingOthers: boolean;
  isSelfFilingBarredByPriorBankruptcy: boolean; // п. 2 ст. 213.30
}

export interface BflInput {
  totalDebtRub: number; // сумма обязательств для ст. 213.4, без санкций по п. 2 ст. 4
  mfcDebtRub?: number; // сумма для ст. 223.2, если отличается (например, из-за алиментов)
  monthlyIncomeRub: number;
  regionLivingWageRub: number;
  dependentsCount: number;
  mfcFacts: MfcFacts;
  courtFacts?: CourtFilingFacts;
  hasSoleResidence: boolean;
  hasMortgage: boolean;
  hasAutoOrSecondProperty: boolean;
  hasRecentAssetTransfers3y: boolean; // Продажа/дарение имущества за последние 3 года
  hasNonDischargeableDebts: boolean; // Алименты, вред здоровью/жизни, субсидиарка
}

export type BflVerdictType =
  | 'mfc_free' // Внесудебное банкротство через МФЦ (0 ₽)
  | 'court_recommended' // судебный вариант для рассмотрения по оценке бюджета
  | 'court_possible_low_margin' // судебное основание есть, бюджет требует отдельной оценки
  | 'restructure_or_negotiate';

export type BflCalcSegment =
  | 'bfl_other'
  | 'mfc_eligible'
  | 'court_high_debt'
  | 'court_mid_debt'
  | 'court_borderline'
  | 'refinance_only';

export interface BflAssessmentResult {
  verdict: BflVerdictType;
  verdictTitle: string;
  mfcEligible: boolean;
  mfcMissingReasons: string[];
  courtEligible: boolean | null; // null, если не опрошены условия ст. 213.4
  courtHasVoluntaryGround: boolean | null;
  courtFilingRequired: boolean | null;
  canRepayIn36Months: boolean;
  estimatedCourtMandatoryCostsRub: {
    stateDutyRub: number;
    financialManagerDepositRub: number;
    publicationsAndMailMinRub: number;
    publicationsAndMailMaxRub: number;
    totalMandatoryMinRub: number;
    totalMandatoryMaxRub: number;
  };
  estimatedDurationMonths: { min: number; max: number };
  protectedMonthlyIncomeRub: number;
  riskFlags: Array<{
    severity: 'high' | 'medium' | 'info';
    code: string;
    message: string;
  }>;
  recommendedOfferCategories: Array<'bfl' | 'refinance'>;
  calcSegment: BflCalcSegment;
}

export const BFL_CONSTANTS = {
  MFC_MIN_DEBT_RUB: 25_000,
  MFC_MAX_DEBT_RUB: 1_000_000,
  COURT_PRACTICAL_THRESHOLD_RUB: 300_000,
  COURT_OBLIGATION_THRESHOLD_RUB: 500_000,
  FINANCIAL_MANAGER_DEPOSIT_RUB: 25_000,
  DEBTOR_SELF_FILING_STATE_DUTY_RUB: 0,
  PUBLICATIONS_MAIL_MIN_RUB: 15_000,
  PUBLICATIONS_MAIL_MAX_RUB: 22_000,
} as const;

export function assessBflEligibility(input: BflInput): BflAssessmentResult {
  const totalDebt = Math.max(0, input.totalDebtRub);
  const mfcDebt = input.mfcDebtRub ?? totalDebt;
  const livingWage = Math.max(0, input.regionLivingWageRub);
  const dependents = Math.max(0, Math.floor(input.dependentsCount));

  // Ориентир для бюджета: переданный прожиточный минимум на должника и иждивенцев.
  const protectedMonthlyIncomeRub = livingWage * (1 + dependents);

  // 1. Проверка внесудебного банкротства через МФЦ (ст. 223.2 ФЗ-127)
  const mfcMissingReasons: string[] = [];
  if (mfcDebt < BFL_CONSTANTS.MFC_MIN_DEBT_RUB) {
    mfcMissingReasons.push(
      `Сумма долга ниже минимального порога МФЦ (${BFL_CONSTANTS.MFC_MIN_DEBT_RUB.toLocaleString('ru-RU')} ₽).`
    );
  }
  if (mfcDebt > BFL_CONSTANTS.MFC_MAX_DEBT_RUB) {
    mfcMissingReasons.push(
      `Сумма долга превышает лимит МФЦ (${BFL_CONSTANTS.MFC_MAX_DEBT_RUB.toLocaleString('ru-RU')} ₽).`
    );
  }
  const mfc = input.mfcFacts;
  const document = mfc.enforcementDocument;
  const hasOutstandingDocument = document?.presentedForEnforcement && !document.fullySatisfied;
  const closedEnforcementGround = mfc.enforcementClosedUnderArticle46 && !mfc.hasLaterOpenMonetaryEnforcement;
  const oneYearGround = hasOutstandingDocument && document.completedYearsSinceIssue >= 1 &&
    !mfc.hasSeizableAssets && (mfc.qualifyingPensionIsMainIncome || mfc.participatesOrParticipatedInSvo || mfc.receivesChildBenefit);
  const sevenYearGround = hasOutstandingDocument && document.completedYearsSinceIssue >= 7;
  if (!closedEnforcementGround && !oneYearGround && !sevenYearGround) {
    mfcMissingReasons.push(
      'По указанным данным не выполнены условия ни одного основания по п. 1 ст. 223.2 127-ФЗ.'
    );
  }
  if (mfc.completedYearsSincePreviousProcedure !== null && mfc.completedYearsSincePreviousProcedure < 5) {
    mfcMissingReasons.push('Со дня окончания предыдущей процедуры или прекращения дела должно пройти пять лет.');
  }

  const mfcEligible = mfcMissingReasons.length === 0;

  // 2. Основания для заявления самого должника и отдельная оценка бюджета.
  const court = input.courtFacts;
  const courtHasVoluntaryGround = court
    ? totalDebt > 0 && court.cannotFulfillObligationsOnTime &&
      (court.hasSignsOfInsolvency || court.hasInsufficientAssets)
    : null;
  const courtFilingRequired = totalDebt < BFL_CONSTANTS.COURT_OBLIGATION_THRESHOLD_RUB
    ? false
    : court?.payingSomeCreditorsPreventsPayingOthers ?? null;
  const courtEligible = court
    ? !court.isSelfFilingBarredByPriorBankruptcy && (courtHasVoluntaryGround === true || courtFilingRequired === true)
    : null;
  const freeMonthlySurplus = Math.max(0, input.monthlyIncomeRub - protectedMonthlyIncomeRub);
  const canRepayIn36Months = freeMonthlySurplus * 36 >= totalDebt && totalDebt > 0;

  const mandatoryCosts = {
    stateDutyRub: BFL_CONSTANTS.DEBTOR_SELF_FILING_STATE_DUTY_RUB,
    financialManagerDepositRub: BFL_CONSTANTS.FINANCIAL_MANAGER_DEPOSIT_RUB,
    publicationsAndMailMinRub: BFL_CONSTANTS.PUBLICATIONS_MAIL_MIN_RUB,
    publicationsAndMailMaxRub: BFL_CONSTANTS.PUBLICATIONS_MAIL_MAX_RUB,
    totalMandatoryMinRub:
      BFL_CONSTANTS.DEBTOR_SELF_FILING_STATE_DUTY_RUB +
      BFL_CONSTANTS.FINANCIAL_MANAGER_DEPOSIT_RUB +
      BFL_CONSTANTS.PUBLICATIONS_MAIL_MIN_RUB,
    totalMandatoryMaxRub:
      BFL_CONSTANTS.DEBTOR_SELF_FILING_STATE_DUTY_RUB +
      BFL_CONSTANTS.FINANCIAL_MANAGER_DEPOSIT_RUB +
      BFL_CONSTANTS.PUBLICATIONS_MAIL_MAX_RUB,
  };

  // 3. Карта рисков
  const riskFlags: BflAssessmentResult['riskFlags'] = [];

  if (input.hasMortgage) {
    riskFlags.push({
      severity: 'high',
      code: 'MORTGAGE_PLEDGE',
      message:
        'На ипотечное жильё может быть обращено взыскание. Для единственного жилья закон предусматривает отдельное мировое соглашение с залоговым кредитором (ст. 213.10-1 127-ФЗ).',
    });
  } else if (input.hasSoleResidence) {
    riskFlags.push({
      severity: 'info',
      code: 'SOLE_RESIDENCE_PROTECTED',
      message:
        'На единственное незалоговое жильё обычно распространяется исполнительский иммунитет (ст. 446 ГПК РФ).',
    });
  }

  if (input.hasAutoOrSecondProperty) {
    riskFlags.push({
      severity: 'high',
      code: 'PROPERTY_REALIZATION',
      message:
        'Автомобиль, гараж или второе жильё могут включить в конкурсную массу и продать на торгах.',
    });
  }

  if (input.hasRecentAssetTransfers3y) {
    riskFlags.push({
      severity: 'high',
      code: 'TRANSACTIONS_CHALLENGE_3Y',
      message:
        'Сделки по продаже или дарению имущества за последние 3 года могут быть оспорены финансовым управляющим (ст. 61.2 ФЗ-127).',
    });
  }

  if (input.hasNonDischargeableDebts) {
    riskFlags.push({
      severity: 'medium',
      code: 'NON_DISCHARGEABLE',
      message:
        'Алименты, возмещение вреда жизни или здоровью и субсидиарная ответственность сохраняются после банкротства (ст. 213.28 127-ФЗ).',
    });
  }

  // 4. Финальный вердикт и сегмент атрибуции
  let verdict: BflVerdictType;
  let verdictTitle: string;
  let estimatedDurationMonths = { min: 6, max: 10 };
  let recommendedOfferCategories: Array<'bfl' | 'refinance'> = ['bfl'];
  let calcSegment: BflCalcSegment = 'bfl_other';

  if (mfcEligible) {
    verdict = 'mfc_free';
    verdictTitle = 'Доступно бесплатное внесудебное банкротство через МФЦ';
    estimatedDurationMonths = { min: 6, max: 6 };
    recommendedOfferCategories = ['bfl'];
    calcSegment = 'mfc_eligible';
  } else if (courtEligible && totalDebt >= BFL_CONSTANTS.COURT_PRACTICAL_THRESHOLD_RUB &&
    !canRepayIn36Months && !input.hasNonDischargeableDebts) {
    verdict = 'court_recommended';
    verdictTitle = 'По предварительной оценке стоит рассмотреть судебное банкротство';
    estimatedDurationMonths = input.hasAutoOrSecondProperty || input.hasMortgage ? { min: 9, max: 14 } : { min: 6, max: 10 };
    recommendedOfferCategories = ['bfl'];
    calcSegment = totalDebt >= BFL_CONSTANTS.COURT_OBLIGATION_THRESHOLD_RUB ? 'court_high_debt' : 'court_mid_debt';
  } else if (courtEligible) {
    verdict = 'court_possible_low_margin';
    verdictTitle = 'Есть основание для обращения в суд. Оцените затраты и долги, которые сохранятся';
    estimatedDurationMonths = { min: 6, max: 10 };
    recommendedOfferCategories = courtFilingRequired ? ['bfl'] : ['bfl', 'refinance'];
    calcSegment = 'court_borderline';
  } else {
    verdict = 'restructure_or_negotiate';
    verdictTitle = courtEligible === null
      ? 'Для оценки права на обращение в суд нужны сведения о платёжеспособности'
      : 'По указанным данным нет основания для самостоятельного обращения';
    estimatedDurationMonths = { min: 1, max: 3 };
    recommendedOfferCategories = ['refinance'];
    calcSegment = 'refinance_only';
  }

  return {
    verdict,
    verdictTitle,
    mfcEligible,
    mfcMissingReasons,
    courtEligible,
    courtHasVoluntaryGround,
    courtFilingRequired,
    canRepayIn36Months,
    estimatedCourtMandatoryCostsRub: mandatoryCosts,
    estimatedDurationMonths,
    protectedMonthlyIncomeRub,
    riskFlags,
    recommendedOfferCategories,
    calcSegment,
  };
}
