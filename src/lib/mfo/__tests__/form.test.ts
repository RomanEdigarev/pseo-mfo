import { describe, expect, it } from 'vitest';
import { calculateMfoLegalCap } from '../../finance/mfo-cap';
import { parseMfoForm } from '../form';

const form = {
  product: 'standard',
  contractDate: '2026-04-01',
  principalRub: '10 000',
  termDays: '30',
  dailyRatePct: '0,8',
  overdueDays: '0',
  creditorDemandedTotalRub: '',
  imposedAddonsRub: '',
  creditorAddonsRub: '',
  addonConsentDate: '',
};

function readForm(changes: Partial<typeof form> & { overduePrincipalRub?: string; interestAccruesDuringOverdue?: string } = {},
  today = new Date(2026, 4, 1, 23, 55)) {
  const parsed = parseMfoForm({ ...form, ...changes }, today);
  if (!parsed.success) throw new Error(parsed.error.message);
  return parsed.data;
}

describe('Ввод калькулятора переплаты МФО', () => {
  it.each([
    ['2026-03-31', 23_000, 0],
    ['2026-04-01', 20_000, 2_500],
  ])('передаёт дату %s и сумму требования с десятичной запятой в движок', (contractDate, max, excess) => {
    const input = readForm({ contractDate, creditorDemandedTotalRub: '22 500,00' });
    expect(calculateMfoLegalCap(input)).toMatchObject({
      status: 'calculated', maxLegalTotalPayableRub: max, estimatedIllegalOverchargeRub: excess,
    });
  });

  it('сохраняет отсутствие требования и просрочки', () => {
    expect(readForm({ overduePrincipalRub: '500', interestAccruesDuringOverdue: 'yes' })).toMatchObject({
      overdueDays: 0, overduePrincipalRub: undefined, interestAccruesDuringOverdue: undefined,
      creditorDemandedTotalRub: undefined, imposedAddonsRub: 0, daysSinceAddonConsent: undefined,
    });
  });

  it('передаёт просроченную часть долга и режим без процентов', () => {
    const input = readForm({ overdueDays: '10', overduePrincipalRub: '5 000,50', interestAccruesDuringOverdue: 'no' });
    expect(input.overduePrincipalRub).toBe(5_000.5);
    expect(calculateMfoLegalCap(input)).toMatchObject({ overdueInterestRub: 0, overduePenaltyRub: 50.01 });
  });

  it.each([[30, true], [31, false]])('проверяет срок отказа на %s-й календарный день', (day, available) => {
    const input = readForm({
      imposedAddonsRub: '3500', creditorAddonsRub: '500,50', addonConsentDate: '2026-04-01',
    }, new Date(2026, 4, day - 29, 0, 5));
    expect(input.daysSinceAddonConsent).toBe(day);
    expect(calculateMfoLegalCap(input)).toMatchObject({
      rawUncappedAccrualsRub: 2_900.5, coolingOffDaysLeft: 0, coolingOffAvailable: available,
    });
  });

  it('считает дни с даты согласия до выдачи займа и учитывает 29 февраля', () => {
    const input = readForm({ contractDate: '2024-03-01', imposedAddonsRub: '100', addonConsentDate: '2024-02-28' },
      new Date(2024, 2, 1, 0, 5));
    expect(input.daysSinceAddonConsent).toBe(2);
  });

  it.each([
    { principalRub: '0' }, { termDays: '0' }, { overdueDays: '-1' }, { dailyRatePct: '0.8%' },
    { overdueDays: '1', overduePrincipalRub: '10 000,01' },
    { imposedAddonsRub: '100', creditorAddonsRub: '101' },
    { addonConsentDate: '2026-04-01' }, { imposedAddonsRub: '100', addonConsentDate: '2026-05-02' },
  ])('отклоняет некорректный ввод %o', (changes) => {
    expect(parseMfoForm({ ...form, ...changes }, new Date(2026, 4, 1)).success).toBe(false);
  });
});
