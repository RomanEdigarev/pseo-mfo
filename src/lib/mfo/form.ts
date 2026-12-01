import { z } from 'zod';
import type { MfoLoanInput } from '../finance/mfo-cap';
import { rubInput } from '../form-values';

export const daysInputPattern = '[0-9]{1,7}';
export const rateInputPattern = '[0-9]{1,6}([,.][0-9]{1,12})?';

const dateInput = z.string().date('Введите календарную дату.');
const daysInput = z.string().regex(new RegExp(`^${daysInputPattern}$`), 'Введите целое число дней.').transform(Number);
const rateInput = z.string().regex(new RegExp(`^${rateInputPattern}$`), 'Введите дневную ставку в процентах.')
  .transform((value) => Number(value.replace(',', '.')));
const optionalRub = z.union([z.literal('').transform(() => undefined), rubInput]);

const fields = z.object({
  product: z.enum(['standard', 'special_article_6_2', 'credit_line']),
  contractDate: dateInput,
  principalRub: rubInput.pipe(z.number().positive('Введите сумму займа больше 0 ₽.')),
  termDays: daysInput.pipe(z.number().positive('Срок займа должен быть не меньше одного дня.')),
  dailyRatePct: rateInput,
  overdueDays: daysInput,
  overduePrincipalRub: optionalRub.optional(),
  interestAccruesDuringOverdue: z.enum(['yes', 'no']).optional(),
  creditorDemandedTotalRub: optionalRub,
  imposedAddonsRub: optionalRub,
  creditorAddonsRub: optionalRub,
  addonConsentDate: z.union([z.literal('').transform(() => undefined), dateInput]),
});

const dayMs = 86_400_000;

export function parseMfoForm(entries: unknown, today: Date) {
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());

  return fields.transform(({ addonConsentDate, ...values }, context): MfoLoanInput => {
    const overduePrincipalRub = values.overdueDays > 0 ? values.overduePrincipalRub : undefined;
    if (overduePrincipalRub !== undefined && overduePrincipalRub > values.principalRub) {
      context.addIssue({ code: 'custom', message: 'Просроченный основной долг не может быть больше суммы займа.' });
    }

    const imposedAddonsRub = values.imposedAddonsRub ?? 0;
    if ((values.creditorAddonsRub ?? 0) > imposedAddonsRub || (addonConsentDate && imposedAddonsRub === 0)) {
      context.addIssue({ code: 'custom', message: 'Укажите общую стоимость допуслуг. Она должна включать услуги самой МФО.' });
    }

    // Compare calendar days without using elapsed hours in the user's time zone.
    const daysSinceAddonConsent = addonConsentDate === undefined ? undefined : (todayUtc - Date.parse(addonConsentDate)) / dayMs;
    if (daysSinceAddonConsent !== undefined && daysSinceAddonConsent < 0) {
      context.addIssue({ code: 'custom', message: 'Дата согласия на допуслуги должна быть не позднее сегодняшней.' });
    }

    return {
      ...values,
      imposedAddonsRub,
      daysSinceAddonConsent,
      overduePrincipalRub,
      interestAccruesDuringOverdue: values.overdueDays === 0 || values.interestAccruesDuringOverdue === undefined
        ? undefined
        : values.interestAccruesDuringOverdue === 'yes',
    };
  }).safeParse(entries);
}
