import { z } from 'zod';

/**
 * 353-ФЗ: ст. 5 ч. 21, 23 и 24, ст. 6.2, ст. 7.
 * 613-ФЗ снизил дневную ставку до 0,8% и потолок до 130% с 01.07.2023.
 * 545-ФЗ снизил потолок начислений по новым договорам до 100% с 01.04.2026.
 */
export const MFO_LEGAL_LIMITS = {
  MAX_DAILY_RATE_PCT: 0.8,
  STANDARD_RATE_START_DATE: '2023-07-01',
  PREVIOUS_ACCRUAL_CAP_RATIO: 1.3,
  CURRENT_ACCRUAL_CAP_RATIO: 1,
  CURRENT_ACCRUAL_CAP_START_DATE: '2026-04-01',
  MAX_PENALTY_APR_WITH_INTEREST: 0.2,
  MAX_PENALTY_DAILY_WITHOUT_INTEREST: 0.001,
  COOLING_OFF_DAYS: 30,
  COOLING_OFF_START_DATE: '2024-01-21',
  PREVIOUS_COOLING_OFF_DAYS: 14,
} as const;

const money = z.number().finite().min(0).max(Number.MAX_SAFE_INTEGER / 100);
const days = z.number().int().nonnegative();
const loanInput = z.object({
  contractDate: z.string().date(), // YYYY-MM-DD, дата заключения договора
  product: z.enum(['standard', 'special_article_6_2', 'credit_line']).optional(),
  principalRub: money.positive(),
  termDays: days.positive(), // первоначальный срок, без просрочки и продлений
  dailyRatePct: z.number().finite().nonnegative(),
  overdueDays: days,
  overduePrincipalRub: money.optional(), // просроченное тело, по умолчанию всё тело
  interestAccruesDuringOverdue: z.boolean().optional(),
  imposedAddonsRub: money,
  creditorAddonsRub: money.optional(), // часть допуслуг, оказанных самим кредитором
  daysSinceAddonConsent: days.optional(),
  // Сумма за весь срок: тело и учитываемые ч. 24 ст. 5 начисления, включая уже уплаченные.
  creditorDemandedTotalRub: money.optional(),
});

export type MfoLoanInput = z.input<typeof loanInput>;

export interface MfoViolation {
  code: 'RATE_EXCEEDS_0_8' | 'TOTAL_EXCEEDS_CAP' | 'ADDONS_COOLING_OFF_AVAILABLE' | 'ADDONS_DETECTED';
  severity: 'high' | 'medium';
  title: string;
  detail: string;
}

interface MfoCapCalculation {
  status: 'calculated';
  principalRub: number;
  legalMaxDailyRatePct: number;
  appliedDailyRatePct: number;
  legalCapMultiplier: number | null;
  maxLegalAccrualsRub: number | null;
  maxLegalTotalPayableRub: number | null;
  contractInterestRub: number;
  overdueInterestRub: number;
  overduePenaltyRub: number;
  rawUncappedAccrualsRub: number;
  cappedLegalAccrualsRub: number;
  cappedLegalTotalRub: number;
  capReached: boolean;
  estimatedIllegalOverchargeRub: number | null;
  coolingOffDaysLeft: number | null;
  coolingOffAvailable: boolean; // базовое календарное окно, без переноса последнего дня
  violations: MfoViolation[];
}

export type MfoCapResult = MfoCapCalculation | {
  status: 'unavailable';
  reason: 'invalid_input' | 'unsupported_contract_date' | 'unsupported_product';
};

const DAY_MS = 86_400_000;

function roundRub(amount: number): number {
  return Math.round(amount * 100) / 100;
}

function capAccruals(principalRub: number, capRatio: number): number {
  return roundRub(principalRub * capRatio);
}

function interestRub(principalRub: number, dailyRatePct: number, termDays: number): number {
  return roundRub((principalRub * termDays * dailyRatePct) / 100);
}

/** Пример для новых обычных потребительских займов сроком до года, с одним платежом в срок. */
export function estimateNewStandardMfoRepayment(
  principalRub: number,
  termDays: number,
  dailyRatePct: number = MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT
) {
  const maxAccruals = capAccruals(principalRub, MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_RATIO);
  const appliedRate = Math.max(0, Math.min(dailyRatePct, MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT));
  const interest = interestRub(principalRub, appliedRate, termDays);
  return {
    estimatedReturnRub: roundRub(principalRub + Math.min(interest, maxAccruals)),
    legalMaxCapTotalRub: roundRub(principalRub + maxAccruals),
  };
}

function anniversary(date: Date): number {
  const nextYear = new Date(date);
  nextYear.setUTCFullYear(date.getUTCFullYear() + 1);
  if (nextYear.getUTCMonth() !== date.getUTCMonth()) {
    nextYear.setUTCDate(0); // 29 февраля → последний день февраля следующего года
  }
  return nextYear.getTime();
}

function estimateAnnualPenalty(start: number, end: number, principal: number): number {
  let penalty = 0;
  for (let day = start; day < end;) {
    const year = new Date(day).getUTCFullYear();
    const yearStart = Date.UTC(year, 0, 1);
    const nextYearStart = Date.UTC(year + 1, 0, 1);
    const segmentEnd = Math.min(end, nextYearStart);
    penalty += principal * MFO_LEGAL_LIMITS.MAX_PENALTY_APR_WITH_INTEREST *
      (segmentEnd - day) / (nextYearStart - yearStart);
    day = segmentEnd;
  }
  return roundRub(penalty);
}

/** Оценка займа с одним платежом в конце срока, без графика и капитализации. */
export function calculateMfoLegalCap(input: MfoLoanInput): MfoCapResult {
  const parsed = loanInput.safeParse(input);
  if (!parsed.success) {
    return { status: 'unavailable', reason: 'invalid_input' };
  }

  const {
    contractDate, product = 'standard', principalRub, termDays, dailyRatePct, overdueDays,
    overduePrincipalRub = principalRub, interestAccruesDuringOverdue = dailyRatePct > 0,
    imposedAddonsRub, creditorAddonsRub = 0, daysSinceAddonConsent, creditorDemandedTotalRub,
  } = parsed.data;
  if (contractDate < MFO_LEGAL_LIMITS.STANDARD_RATE_START_DATE) {
    return { status: 'unavailable', reason: 'unsupported_contract_date' };
  }
  if (product !== 'standard') {
    return { status: 'unavailable', reason: 'unsupported_product' };
  }

  const signedAt = new Date(contractDate);
  const dueAt = signedAt.getTime() + termDays * DAY_MS;
  const firstOverdueDay = dueAt + DAY_MS;
  const overdueEnd = firstOverdueDay + overdueDays * DAY_MS;
  // Date.UTC следующего года используется при расчёте ставки неустойки.
  if (new Date(overdueEnd).getUTCFullYear() > 9999 || !Number.isFinite(new Date(overdueEnd).getTime()) ||
    overduePrincipalRub > principalRub || creditorAddonsRub > imposedAddonsRub) {
    return { status: 'unavailable', reason: 'invalid_input' };
  }

  const legalMaxDailyRatePct = MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT;
  const appliedDailyRatePct = Math.min(dailyRatePct, legalMaxDailyRatePct);
  const accrualCapApplies = dueAt <= anniversary(signedAt);
  const dateCapMultiplier = contractDate >= MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_START_DATE
    ? MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_RATIO
    : MFO_LEGAL_LIMITS.PREVIOUS_ACCRUAL_CAP_RATIO;
  const legalCapMultiplier = accrualCapApplies ? dateCapMultiplier : null;

  const maxLegalAccrualsRub = legalCapMultiplier === null ? null : capAccruals(principalRub, legalCapMultiplier);
  const maxLegalTotalPayableRub = maxLegalAccrualsRub === null ? null : roundRub(principalRub + maxLegalAccrualsRub);
  const contractInterestRub = interestRub(principalRub, appliedDailyRatePct, termDays);
  const overdueInterestRub = interestAccruesDuringOverdue
    ? interestRub(overduePrincipalRub, appliedDailyRatePct, overdueDays)
    : 0;
  const overduePenaltyRub = interestAccruesDuringOverdue
    ? estimateAnnualPenalty(firstOverdueDay, overdueEnd, overduePrincipalRub)
    : roundRub(overduePrincipalRub * MFO_LEGAL_LIMITS.MAX_PENALTY_DAILY_WITHOUT_INTEREST * overdueDays);
  const rawUncappedAccrualsRub = roundRub(contractInterestRub + overdueInterestRub + overduePenaltyRub + creditorAddonsRub);
  const capReached = maxLegalAccrualsRub !== null && rawUncappedAccrualsRub >= maxLegalAccrualsRub;
  const cappedLegalAccrualsRub = maxLegalAccrualsRub === null
    ? rawUncappedAccrualsRub
    : Math.min(rawUncappedAccrualsRub, maxLegalAccrualsRub);
  const cappedLegalTotalRub = roundRub(principalRub + cappedLegalAccrualsRub);
  const estimatedIllegalOverchargeRub = maxLegalTotalPayableRub === null || creditorDemandedTotalRub === undefined
    ? null
    : roundRub(Math.max(0, creditorDemandedTotalRub - maxLegalTotalPayableRub));

  const violations: MfoViolation[] = [];
  if (dailyRatePct > legalMaxDailyRatePct) {
    violations.push({
      code: 'RATE_EXCEEDS_0_8',
      severity: 'high',
      title: 'Процентная ставка выше законного предела',
      detail: `Указана ставка ${dailyRatePct}% в день при максимуме ${legalMaxDailyRatePct}% в день по ч. 23 ст. 5 353-ФЗ.`,
    });
  }
  if (estimatedIllegalOverchargeRub !== null && estimatedIllegalOverchargeRub > 0) {
    violations.push({
      code: 'TOTAL_EXCEEDS_CAP',
      severity: 'high',
      title: `Превышен потолок начислений ${dateCapMultiplier * 100}%`,
      detail: `Сумма превышения лимита по договору составляет ${estimatedIllegalOverchargeRub.toLocaleString('ru-RU')} ₽.`,
    });
  }

  const coolingOffDays = contractDate >= MFO_LEGAL_LIMITS.COOLING_OFF_START_DATE
    ? MFO_LEGAL_LIMITS.COOLING_OFF_DAYS
    : MFO_LEGAL_LIMITS.PREVIOUS_COOLING_OFF_DAYS;
  const coolingOffDaysLeft = imposedAddonsRub > 0 && daysSinceAddonConsent !== undefined
    ? Math.max(0, coolingOffDays - daysSinceAddonConsent)
    : null;
  const coolingOffAvailable = imposedAddonsRub > 0 && daysSinceAddonConsent !== undefined &&
    daysSinceAddonConsent <= coolingOffDays;
  if (coolingOffAvailable) {
    violations.push({
      code: 'ADDONS_COOLING_OFF_AVAILABLE',
      severity: 'high',
      title: 'Можно подать заявление об отказе от допуслуги',
      detail: coolingOffDaysLeft === 0
        ? `Сегодня последний день ${coolingOffDays}-дневного календарного срока по ст. 7 353-ФЗ.`
        : `До конца ${coolingOffDays}-дневного календарного срока осталось ${coolingOffDaysLeft} дн. Сумма возврата зависит от вида услуги и объёма её оказания.`,
    });
  } else if (imposedAddonsRub > 0) {
    violations.push({
      code: 'ADDONS_DETECTED',
      severity: 'medium',
      title: 'Обнаружены платные допуслуги',
      detail: 'Уточните дату согласия и условия возврата. В общий потолок начислений входят платные услуги самого кредитора.',
    });
  }

  return {
    status: 'calculated',
    principalRub,
    legalMaxDailyRatePct,
    appliedDailyRatePct,
    legalCapMultiplier,
    maxLegalAccrualsRub,
    maxLegalTotalPayableRub,
    contractInterestRub,
    overdueInterestRub,
    overduePenaltyRub,
    rawUncappedAccrualsRub,
    cappedLegalAccrualsRub,
    cappedLegalTotalRub,
    capReached,
    estimatedIllegalOverchargeRub,
    coolingOffDaysLeft,
    coolingOffAvailable,
    violations,
  };
}

/** Минимальное время передачи денег для стандартного договора, на который распространяется ст. 7 ч. 9.3. */
export function loanDisbursementDelayHours(amountRub: number): 0 | 4 | 48 {
  if (amountRub > 200_000) return 48;
  return amountRub >= 50_000 ? 4 : 0;
}

const simulationInput = z.object({
  contractDate: z.string().date().refine((date) => date >= MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_START_DATE && date <= '9998-12-31'),
  principalRub: z.number().int().min(1).max(1_000_000),
  termDays: days.min(1).max(365),
  overdueDays: days.max(365),
  startsAtZero: z.boolean(),
  schedule: z.enum(['single', 'fortnight', 'monthly']),
});

export type MfoSimulationInput = z.input<typeof simulationInput>;

function installmentDates(contractDate: string, termDays: number, schedule: 'fortnight' | 'monthly') {
  const dates: number[] = [];
  const signed = new Date(contractDate);
  for (let index = 1; ; index++) {
    let offset = index * 14;
    if (schedule === 'monthly') {
      const due = new Date(signed);
      due.setUTCDate(1);
      due.setUTCMonth(due.getUTCMonth() + index + 1);
      due.setUTCDate(0);
      due.setUTCDate(Math.min(signed.getUTCDate(), due.getUTCDate()));
      offset = (due.getTime() - signed.getTime()) / DAY_MS;
    }
    dates.push(Math.min(offset, termDays));
    if (offset >= termDays) return dates;
  }
}

export function simulateMfoOverdue(input: MfoSimulationInput) {
  const parsed = simulationInput.safeParse(input);
  if (!parsed.success) return null;
  const { contractDate, principalRub, termDays, overdueDays, startsAtZero, schedule } = parsed.data;
  const byInstallments = schedule !== 'single' && principalRub >= 30_000 && principalRub <= 100_000 && termDays > 30;
  const maxRate = MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT;
  const cap = capAccruals(principalRub, MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_RATIO);
  if (byInstallments) {
    const dates = installmentDates(contractDate, termDays, schedule);
    const usualPrincipal = Math.floor(principalRub * 100 / dates.length) / 100;
    let accrued = 0;
    let interestThroughDue = 0;
    let beforeLastPayment = principalRub;
    const payments = dates.map((day, index) => {
      const remaining = roundRub(principalRub - usualPrincipal * index);
      const principal = index === dates.length - 1 ? remaining : usualPrincipal;
      beforeLastPayment = remaining;
      const periodInterest = interestRub(remaining, maxRate, day - (dates[index - 1] ?? 0));
      interestThroughDue = roundRub(interestThroughDue + periodInterest);
      const charged = Math.min(periodInterest, roundRub(cap - accrued));
      accrued = roundRub(accrued + charged);
      return { day, paymentRub: roundRub(principal + charged) };
    });
    const lateOnly = calculateMfoLegalCap({ contractDate, principalRub, termDays, dailyRatePct: maxRate,
      overdueDays, overduePrincipalRub: beforeLastPayment, imposedAddonsRub: 0 });
    if (lateOnly.status !== 'calculated') return null;
    const total = roundRub(Math.min(cap, accrued + lateOnly.overdueInterestRub + lateOnly.overduePenaltyRub));
    return {
      totalRub: roundRub(principalRub + total), interestRub: interestThroughDue,
      overdueInterestRub: lateOnly.overdueInterestRub, penaltyRub: lateOnly.overduePenaltyRub,
      extraRub: roundRub(total - accrued), cappedLegalTotalRub: principalRub + cap,
      capReached: total >= cap, capOverdueDay: null, extensionRub: null, payments,
    };
  }

  const calc = (daysLate: number) => calculateMfoLegalCap({ contractDate, principalRub, termDays,
    dailyRatePct: startsAtZero && daysLate === 0 ? 0 : maxRate, overdueDays: daysLate, imposedAddonsRub: 0 });
  const result = calc(overdueDays);
  const onTime = calc(0);
  if (result.status !== 'calculated' || onTime.status !== 'calculated') return null;
  let earliest = 0;
  let latest = 365;
  while (earliest < latest) {
    const middle = Math.floor((earliest + latest) / 2);
    const check = calc(middle);
    if (check.status === 'calculated' && check.capReached) latest = middle;
    else earliest = middle + 1;
  }
  return {
    totalRub: result.cappedLegalTotalRub, interestRub: result.contractInterestRub,
    overdueInterestRub: result.overdueInterestRub, penaltyRub: result.overduePenaltyRub,
    extraRub: roundRub(result.cappedLegalTotalRub - onTime.cappedLegalTotalRub),
    cappedLegalTotalRub: principalRub + cap, capReached: result.capReached, capOverdueDay: earliest,
    extensionRub: overdueDays === 0 ? null : roundRub(principalRub + Math.min(cap, interestRub(principalRub, maxRate, termDays + overdueDays))),
    payments: [],
  };
}
