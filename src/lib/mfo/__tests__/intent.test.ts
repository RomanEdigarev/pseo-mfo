import { describe, expect, it } from 'vitest';
import type { PublicMfoOffer } from '../catalog';
import { getIntentPreview, isPresetZeroPercentEligible, type MfoIntentPreset } from '../intent';

const preset: MfoIntentPreset = { amountRub: 20_000, termDays: 30 };
const promotion = { minAmountRub: 5_000, maxAmountRub: 30_000, minTermDays: 1, maxTermDays: 30, pskPct: 0 as const };

function offer(id: number, patch: Partial<PublicMfoOffer> = {}): PublicMfoOffer {
  return {
    id,
    priorityWeight: 100,
    epcRub: 0,
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 1,
    maxTermDays: 30,
    ...patch,
  } as PublicMfoOffer;
}

describe('getIntentPreview', () => {
  it('sorts by priority weight, then EPC, then id', () => {
    const catalog = [
      offer(3, { priorityWeight: 150, epcRub: 10 }),
      offer(1, { priorityWeight: 150, epcRub: 20 }),
      offer(2, { priorityWeight: 150, epcRub: 20 }),
      offer(4, { priorityWeight: 110, epcRub: 90 }),
    ];
    expect(getIntentPreview(catalog, preset).map(({ id }) => id)).toEqual([1, 2, 3, 4]);
  });

  it('проверяет выбранную сумму и срок по ограничениям оффера и страницы', () => {
    const catalog = [offer(1), offer(2, { maxAmountRub: 15_000 }), offer(3, { maxTermDays: 14 })];
    expect(getIntentPreview(catalog, preset).map(({ id }) => id)).toEqual([1]);
    expect(getIntentPreview(catalog, { ...preset, amountRub: 15_000, termDays: 14 }).map(({ id }) => id)).toEqual([1, 2, 3]);
    expect(getIntentPreview(catalog, { ...preset, maxAmountRub: 10_000 })).toEqual([]);
  });

  it('сочетает чипсы с опубликованными условиями, включая границы акции 0%', () => {
    const catalog = [
      offer(1, { firstLoanPromotion: promotion, payoutMethods: ['sbp'], noPhoneCalls: true }),
      offer(2, { firstLoanPromotion: { ...promotion, maxTermDays: 14 }, payoutMethods: ['sbp'], noPhoneCalls: true }),
      offer(3, { firstLoanPromotion: promotion, payoutMethods: ['card_mir'], noPhoneCalls: true }),
      offer(4, { firstLoanPromotion: promotion, payoutMethods: ['sbp'], noPhoneCalls: false }),
    ];
    expect(getIntentPreview(catalog, preset, { zeroPercent: true, sbp: true, noCalls: true }).map(({ id }) => id)).toEqual([1]);
    expect(getIntentPreview(catalog, { ...preset, zeroPercentOnly: true }, { zeroPercent: false, sbp: true, noCalls: false })
      .map(({ id }) => id)).toEqual([1, 4]);
  });
});

describe('isPresetZeroPercentEligible', () => {
  it('accepts a preset inside the confirmed promotion', () => {
    expect(isPresetZeroPercentEligible(offer(1, { firstLoanPromotion: promotion }), preset)).toBe(true);
  });

  it('rejects a missing promotion and a preset outside its bounds', () => {
    expect(isPresetZeroPercentEligible(offer(1), preset)).toBe(false);
    expect(isPresetZeroPercentEligible(offer(1, {
      firstLoanPromotion: { ...promotion, maxAmountRub: 15_000 },
    }), preset)).toBe(false);
    expect(isPresetZeroPercentEligible(offer(1, {
      firstLoanPromotion: { ...promotion, maxTermDays: 21 },
    }), preset)).toBe(false);
  });
});
