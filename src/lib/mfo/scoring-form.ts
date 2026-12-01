import { z } from 'zod';
import { MFO_LEGAL_LIMITS } from '../finance/mfo-cap';
import { getExpensiveCreditThreshold, type MfoScoringInput } from '../finance/mfo-scoring';
import { rubInput } from '../form-values';
import type { MfoIntentPreset } from './intent';

const countInput = z.string().regex(/^\d+$/, 'Укажите целое неотрицательное число.')
  .transform(Number).pipe(z.number().int().safe().nonnegative());

export const creditHistoryLabels = {
  good: 'Без просрочек',
  average: 'Были небольшие просрочки',
  bad_closed: 'Были длительные просрочки, уже погашены',
  active_overdue: 'Есть текущая просрочка',
} satisfies Record<MfoScoringInput['creditHistory'], string>;

export const incomeStabilityLabels = {
  official: 'Официальная зарплата',
  self_employed: 'Доход ИП или самозанятого',
  informal: 'Неофициальный доход',
  pension: 'Пенсия',
  none: 'Сейчас дохода нет',
} satisfies Record<MfoScoringInput['incomeStability'], string>;

const scoringFields = z.object({
  applicationDate: z.string().date('Проверьте дату нового договора.').refine(
    (value) => value >= MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_START_DATE,
    'Укажите дату нового договора начиная с 1 апреля 2026 года.'
  ),
  amountRub: rubInput.pipe(z.number().positive('Сумма займа должна быть больше нуля.')),
  termDays: countInput.pipe(z.number().min(1, 'Укажите срок от 1 до 365 дней.').max(365, 'Укажите срок от 1 до 365 дней.')),
  age: countInput.pipe(z.number().min(1, 'Проверьте возраст.').max(120, 'Проверьте возраст.')),
  creditHistory: z.enum(['good', 'average', 'bad_closed', 'active_overdue'], {
    errorMap: () => ({ message: 'Укажите состояние кредитной истории.' }),
  }),
  incomeStability: z.enum(['official', 'self_employed', 'informal', 'pension', 'none'], {
    errorMap: () => ({ message: 'Укажите вид дохода.' }),
  }),
  existingMfoCount: countInput,
  overdueMfoCount: countInput,
  totalExistingDebtRub: rubInput,
  expensiveCount: countInput.or(z.literal('').transform(() => undefined)),
  lastExpensiveSettlement: z.enum(['', 'within_three_days', 'at_least_four_days', 'none']),
  zeroPercent: z.boolean(),
  sbp: z.boolean(),
  noCalls: z.boolean(),
  firstLoanEligibleOfferIds: z.array(countInput.pipe(z.number().positive())),
}).refine((data) => data.overdueMfoCount <= data.existingMfoCount, {
  message: 'Просроченных займов не может быть больше, чем действующих займов в МФО.',
  path: ['overdueMfoCount'],
}).transform((data): MfoScoringInput => {
  const threshold = getExpensiveCreditThreshold(data.applicationDate);
  const settlementDays = { '': undefined, within_three_days: 0, at_least_four_days: 4, none: null };
  return {
    applicationDate: data.applicationDate,
    amountRub: data.amountRub,
    termDays: data.termDays,
    age: data.age,
    creditHistory: data.creditHistory,
    incomeStability: data.incomeStability,
    existingMfoCount: data.existingMfoCount,
    overdueMfoCount: data.overdueMfoCount,
    totalExistingDebtRub: data.totalExistingDebtRub,
    outstandingOver200PskCount: threshold === 200 ? data.expensiveCount : undefined,
    outstandingOver100PskCount: threshold === 100 ? data.expensiveCount : undefined,
    daysSinceOver100PskSettlement: threshold === 100 ? settlementDays[data.lastExpensiveSettlement] : undefined,
    wantZeroPercent: data.zeroPercent,
    firstLoanEligibleOfferIds: data.zeroPercent ? data.firstLoanEligibleOfferIds : [],
    preferredPayout: data.sbp ? 'sbp' : undefined,
    needNoCalls: data.noCalls,
  };
});

export function parseMfoScoringForm(data: FormData, preset?: MfoIntentPreset) {
  const parsed = scoringFields.safeParse({
    ...Object.fromEntries(data),
    expensiveCount: data.get('expensiveCount') ?? '',
    lastExpensiveSettlement: data.get('lastExpensiveSettlement') ?? '',
    zeroPercent: preset?.zeroPercentOnly || data.has('zeroPercent'),
    sbp: data.has('sbp'),
    noCalls: preset?.noPhoneCallsOnly || data.has('noCalls'),
    firstLoanEligibleOfferIds: data.getAll('firstLoanOffer'),
  });
  if (!parsed.success || !preset) return parsed;

  const { minAmountRub = 0, maxAmountRub = Infinity } = preset;
  const amount = parsed.data.amountRub;
  if (amount < minAmountRub || amount > maxAmountRub) {
    return {
      success: false as const,
      error: new z.ZodError([{
        code: 'custom', path: ['amountRub'], message: 'Укажите сумму в пределах диапазона на этой странице.',
      }]),
    };
  }
  parsed.data.preferredPayout = preset.payoutMethod ?? parsed.data.preferredPayout;
  parsed.data.needRoundTheClock = preset.roundTheClockOnly;
  return parsed;
}
