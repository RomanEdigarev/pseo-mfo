import { describe, expect, it } from 'vitest';
import {
  calculateMfoLegalCap, estimateNewStandardMfoRepayment, type MfoLoanInput,
} from '../mfo-cap';

const base: MfoLoanInput = {
  contractDate: '2026-04-01',
  principalRub: 10_000,
  termDays: 30,
  dailyRatePct: 0.8,
  overdueDays: 0,
  imposedAddonsRub: 0,
};

function calculate(changes: Partial<MfoLoanInput> = {}) {
  const result = calculateMfoLegalCap({ ...base, ...changes });
  if (result.status === 'unavailable') {
    throw new Error(result.reason);
  }
  return result;
}

describe('Потолок начислений по ч. 24 ст. 5 353-ФЗ', () => {
  it.each([
    ['2023-07-01', 1.3, 23_000, 0],
    ['2026-03-31', 1.3, 23_000, 0],
    ['2026-04-01', 1, 20_000, 2_500],
    ['2026-04-02', 1, 20_000, 2_500],
  ])('аудит: при договоре от %s рассчитывает потолок %s и проверяет требование 22 500 ₽', (contractDate, ratio, maximum, overcharge) => {
    const result = calculate({ contractDate, creditorDemandedTotalRub: 22_500 });
    expect(result).toMatchObject({
      contractInterestRub: 2_400,
      legalCapMultiplier: ratio,
      maxLegalTotalPayableRub: maximum,
      estimatedIllegalOverchargeRub: overcharge,
    });
    expect(result.violations.some(({ code }) => code === 'TOTAL_EXCEEDS_CAP')).toBe(overcharge > 0);
  });

  it.each([
    [19_999.99, 0], [20_000, 0], [20_000.01, 0.01],
  ])('проверяет сумму требования %s ₽ с точностью до копейки', (demanded, excess) => {
    const result = calculate({ creditorDemandedTotalRub: demanded });
    expect(result.estimatedIllegalOverchargeRub).toBe(excess);
    expect(result.violations).toHaveLength(excess > 0 ? 1 : 0);
  });

  it.each([
    ['2026-04-01', 365, true], ['2026-04-01', 366, false],
    ['2023-07-01', 366, true], ['2023-07-01', 367, false],
    ['2024-02-29', 365, true], ['2024-02-29', 366, false],
  ])('проверяет календарный год на дату %s при сроке %s дней', (contractDate, termDays, applies) => {
    const result = calculate({ contractDate, termDays, creditorDemandedTotalRub: 65_000 });
    expect(result.maxLegalAccrualsRub !== null).toBe(applies);
    if (!applies) {
      expect(result).toMatchObject({
        maxLegalTotalPayableRub: null, legalCapMultiplier: null, capReached: false,
        estimatedIllegalOverchargeRub: null, violations: [],
      });
      expect(result.cappedLegalAccrualsRub).toBe(result.rawUncappedAccrualsRub);
    }
  });

  it('выбирает лимит по дате заключения, невзирая на срок просрочки', () => {
    const result = calculate({
      contractDate: '2026-03-31', principalRub: 20_000, overdueDays: 200, creditorDemandedTotalRub: 65_000,
    });
    expect(result).toMatchObject({
      maxLegalAccrualsRub: 26_000, maxLegalTotalPayableRub: 46_000,
      capReached: true, cappedLegalTotalRub: 46_000, estimatedIllegalOverchargeRub: 19_000,
    });
  });

  it.each([
    [7_599.99, 9_999.99, false], [7_600, 10_000, true], [7_600.01, 10_000, true],
  ])('суммирует платные услуги кредитора на %s ₽ и проценты', (creditorAddonsRub, capped, capReached) => {
    const result = calculate({ imposedAddonsRub: 15_000, creditorAddonsRub });
    expect(result).toMatchObject({ cappedLegalAccrualsRub: capped, capReached });
    expect(result.estimatedIllegalOverchargeRub).toBeNull();
  });

  it('передаёт одинаковый лимит для новых займов калькулятору, скорингу и примерам', () => {
    const result = calculate({ termDays: 126 });
    expect(estimateNewStandardMfoRepayment(10_000, 126)).toEqual({
      estimatedReturnRub: result.cappedLegalTotalRub,
      legalMaxCapTotalRub: result.maxLegalTotalPayableRub,
    });
    expect(result.cappedLegalTotalRub).toBe(20_000);
    expect(estimateNewStandardMfoRepayment(10_000, 125, 0)).toMatchObject({ estimatedReturnRub: 10_000 });
  });

  it('считает обычный заём на 10 000 ₽ на 15 дней по общим правилам', () => {
    expect(calculate({ termDays: 15, product: 'standard' })).toMatchObject({ maxLegalTotalPayableRub: 20_000 });
  });

  it.each(['special_article_6_2', 'credit_line'] as const)('явно исключает продукт %s', (product) => {
    expect(calculateMfoLegalCap({ ...base, termDays: 15, product })).toEqual({
      status: 'unavailable', reason: 'unsupported_product',
    });
  });

  it('явно исключает договоры до июля 2023 года', () => {
    expect(calculateMfoLegalCap({ ...base, contractDate: '2023-06-30' })).toEqual({
      status: 'unavailable', reason: 'unsupported_contract_date',
    });
  });
});

describe('Дневная ставка и неустойка по ч. 21 и 23 ст. 5 353-ФЗ', () => {
  it.each([
    [0, 0, false], [0.7999, 0.7999, false], [0.8, 0.8, false], [0.8001, 0.8, true],
  ])('исходная ставка %s%%, расчётная ставка %s%%, превышение %s', (dailyRatePct, applied, flagged) => {
    const result = calculate({ dailyRatePct });
    expect(result.appliedDailyRatePct).toBe(applied);
    expect(result.violations.some(({ code }) => code === 'RATE_EXCEEDS_0_8')).toBe(flagged);
  });

  it('при начислении процентов берёт неустойку до 20% годовых от просроченного тела', () => {
    expect(calculate({ overdueDays: 10, overduePrincipalRub: 5_000 })).toMatchObject({
      overdueInterestRub: 400, overduePenaltyRub: 27.4,
    });
  });

  it('делит годовую ставку на 366 в високосном году', () => {
    expect(calculate({ contractDate: '2024-03-31', overdueDays: 10, overduePrincipalRub: 5_000 }))
      .toMatchObject({ overduePenaltyRub: 27.32 });
  });

  it('учитывает оба календарных года, если дни просрочки пересекают их границу', () => {
    expect(calculate({ contractDate: '2024-12-29', termDays: 1, overdueDays: 2 }))
      .toMatchObject({ overduePenaltyRub: 10.94 });
  });

  it.each([0, 0.8])('без процентов в просрочке применяет 0,1%% в день при ставке договора %s%%', (dailyRatePct) => {
    expect(calculate({
      dailyRatePct, interestAccruesDuringOverdue: false, overdueDays: 10, overduePrincipalRub: 5_000,
    })).toMatchObject({
      overdueInterestRub: 0, overduePenaltyRub: 50,
    });
  });

  it('не начисляет проценты и неустойку в просрочке на погашенное тело', () => {
    expect(calculate({ overdueDays: 10, overduePrincipalRub: 0 })).toMatchObject({
      overdueInterestRub: 0, overduePenaltyRub: 0,
    });
  });
});

describe('Отказ от допуслуг по ст. 7 353-ФЗ', () => {
  it.each([
    ['2024-01-20', 14, true, 0], ['2024-01-20', 15, false, 0],
    ['2024-01-21', 0, true, 30], ['2026-04-01', 29, true, 1],
    ['2026-04-01', 30, true, 0], ['2026-04-01', 31, false, 0],
  ])('договор от %s, со дня согласия прошло %s дн., окно открыто %s', (contractDate, daysSinceAddonConsent, available, daysLeft) => {
    const result = calculate({ contractDate, daysSinceAddonConsent, imposedAddonsRub: 3_500 });
    expect(result).toMatchObject({ coolingOffAvailable: available, coolingOffDaysLeft: daysLeft });
    expect(result.violations.map(({ code }) => code))
      .toEqual([available ? 'ADDONS_COOLING_OFF_AVAILABLE' : 'ADDONS_DETECTED']);
  });

  it('не рассчитывает окно без даты согласия или без допуслуг', () => {
    expect(calculate({ imposedAddonsRub: 1 })).toMatchObject({
      coolingOffDaysLeft: null, coolingOffAvailable: false, violations: [{ code: 'ADDONS_DETECTED' }],
    });
    expect(calculate({ daysSinceAddonConsent: 0 })).toMatchObject({
      coolingOffDaysLeft: null, coolingOffAvailable: false, violations: [],
    });
  });
});

describe('Входные данные калькулятора', () => {
  it.each([
    { contractDate: '2026-02-29' }, { contractDate: '' }, { principalRub: NaN },
    { principalRub: 0 }, { termDays: 0 }, { overdueDays: -1 }, { overdueDays: 0.5 },
    { dailyRatePct: -0.1 }, { overduePrincipalRub: 10_001 }, { creditorAddonsRub: 0.01 },
  ])('помечает некорректный ввод %o', (changes) => {
    expect(calculateMfoLegalCap({ ...base, ...changes })).toEqual({
      status: 'unavailable', reason: 'invalid_input',
    });
  });

  it('сохраняет суммы до тысячи рублей и копейки', () => {
    expect(calculate({ principalRub: 999.5, termDays: 1 })).toMatchObject({
      principalRub: 999.5, contractInterestRub: 8, cappedLegalTotalRub: 1_007.5,
      maxLegalTotalPayableRub: 1_999,
    });
  });
});
