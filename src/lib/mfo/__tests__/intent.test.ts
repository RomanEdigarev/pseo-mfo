import { describe, expect, it } from 'vitest';
import type { PublicMfoOffer } from '../catalog';
import { filterIntentCatalog, getIntentPreview, isPresetZeroPercentEligible, usesPaymentSchedule, type MfoIntentPreset } from '../intent';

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
  it('sorts by EPC, then priority weight, then id', () => {
    const catalog = [
      offer(3, { priorityWeight: 150, epcRub: 10 }),
      offer(1, { priorityWeight: 150, epcRub: 20 }),
      offer(2, { priorityWeight: 150, epcRub: 20 }),
      offer(4, { priorityWeight: 110, epcRub: 90 }),
    ];
    expect(getIntentPreview(catalog, preset).map(({ id }) => id)).toEqual([4, 1, 2, 3]);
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

  it.each(['zaimy-novye-mfo-2026', 'maloizvestnye-mfo', 'zaimy-30000-novye-mfo'])('первые три позиции %s отводит под новые МФО', (slug) => {
    const catalog = [
      offer(1, { epcRub: 90 }), offer(2, { epcRub: 20, intentTags: ['new_mfo'] }),
      offer(3, { epcRub: 30, intentTags: ['new_mfo'] }), offer(4, { epcRub: 40, intentTags: ['new_mfo'] }),
      offer(5, { epcRub: 10, intentTags: ['new_mfo'] }),
    ];
    expect(getIntentPreview(catalog, preset, undefined, slug).map(({ id }) => id)).toEqual([4, 3, 2, 1, 5]);
  });

  it('соблюдает условия маршрута при отборе суммы, 0% и займов для нерезидентов', () => {
    const catalog = [
      offer(1, { maxAmountRub: 55_000 }), offer(2, { intentTags: ['non_resident'] }),
      offer(3, { firstLoanPromotion: promotion }),
      offer(4, { firstLoanPromotion: { ...promotion, maxTermDays: 14 }, intentTags: ['zero_pct'] }),
    ];
    expect(getIntentPreview(catalog, preset, undefined, 'zaimy-do-50000').map(({ id }) => id)).toEqual([1]);
    expect(getIntentPreview(catalog, preset, undefined, 'zaimy-pod-0-procentov').map(({ id }) => id)).toEqual([3]);
    expect(getIntentPreview(catalog, preset, undefined, 'zaimy-nerezidentam-uz').map(({ id }) => id)).toEqual([2]);
    expect(getIntentPreview(catalog, { ...preset, nonResidentOnly: true }, undefined, 'zaimy-uzbekistan')
      .map(({ id }) => id)).toEqual([2]);
  });

  it('показывает офферы только для нерезидентов на целевых страницах', () => {
    const catalog = [offer(1), offer(2, { intentTags: ['non_resident'] }), offer(3, { intentTags: ['non_resident_only'] })];
    expect(getIntentPreview(catalog, preset, undefined, 'zaimy-na-30-dney').map(({ id }) => id)).toEqual([1, 2]);
    expect(getIntentPreview(catalog, preset, undefined, 'zaimy-nerezidentam-uz').map(({ id }) => id)).toEqual([2, 3]);
    expect(getIntentPreview(catalog, { ...preset, nonResidentOnly: true }, undefined, 'zaimy-uzbekistan')
      .map(({ id }) => id)).toEqual([2, 3]);
  });

  it('подбирает займы по графику отдельно и учитывает гражданство', () => {
    const catalog = [
      offer(1, { intentTags: ['non_resident_only'] }),
      offer(2, { intentTags: ['non_resident_only', 'installment_il', 'citizenship_kg_tj_uz'] }),
    ];
    const residentsPreset = { ...preset, nonResidentOnly: true };
    expect(filterIntentCatalog(catalog, residentsPreset, 'zaimy-uzbekistan').filter(usesPaymentSchedule)
      .map(({ id }) => id)).toEqual([2]);
    expect(getIntentPreview(catalog, residentsPreset, undefined, 'zaimy-uzbekistan').map(({ id }) => id)).toEqual([1]);
    for (const slug of ['zaimy-grazhdanam-belarusi', 'zaimy-grazhdanam-kazahstana']) {
      expect(filterIntentCatalog(catalog, residentsPreset, slug).map(({ id }) => id)).toEqual([1]);
    }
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
