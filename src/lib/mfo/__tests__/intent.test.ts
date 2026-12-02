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
