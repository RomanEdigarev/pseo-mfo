import { describe, expect, it } from 'vitest';
import type { OfferCbrProfile } from '../cbr-enrichment';
import {
  MAX_COMPARE_OFFERS,
  sortMfoOfferItems,
  type SortableMfoOfferItem,
} from '../offer-sorting';

type TestItem = SortableMfoOfferItem & { id: string };

function makeCbr(registeredAt: string | null): OfferCbrProfile {
  return {
    regNumber: '2100000000001',
    mfoType: 'mkk',
    mfoTypeLabel: 'МКК',
    status: 'active',
    registeredAt,
    tenureYears: registeredAt ? 5 : null,
    tenureLabel: registeredAt ? 'в реестре 5 лет' : null,
    phone: null,
    officialDomain: 'demo.ru',
    cbrSyncedAt: '2026-12-29',
    ebsPhase: 'transition_countdown',
    ebsBadge: 'ЕБС для МКК через 62 дн. (с 01.03.2027)',
  };
}

const sampleItems: readonly TestItem[] = [
  {
    id: 'A',
    position: 1,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 11_120 },
    offer: {
      dailyRatePct: 0.8,
      maxAmountRub: 30_000,
      maxTermDays: 30,
      isZeroPercentFirstLoan: false,
      cbrProfile: makeCbr('2019-06-01'),
    },
  },
  {
    id: 'B',
    position: 2,
    zeroPercentApplied: true,
    repayment: { amountRub: 10_000, totalReturnRub: 10_000 },
    offer: {
      dailyRatePct: 0.8,
      maxAmountRub: 100_000,
      maxTermDays: 21,
      isZeroPercentFirstLoan: true,
      cbrProfile: null,
    },
  },
  {
    id: 'C',
    position: 3,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 10_840 },
    offer: {
      dailyRatePct: 0.6,
      maxAmountRub: 50_000,
      maxTermDays: 180,
      isZeroPercentFirstLoan: true,
      cbrProfile: makeCbr('2013-02-10'),
    },
  },
  {
    id: 'D',
    position: 4,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 11_120 },
    offer: {
      dailyRatePct: 0.8,
      maxAmountRub: 50_000,
      maxTermDays: 30,
      isZeroPercentFirstLoan: false,
      cbrProfile: makeCbr('2023-11-15'),
    },
  },
];

describe('sortMfoOfferItems', () => {
  it('exports MAX_COMPARE_OFFERS = 3 and never mutates the input array', () => {
    expect(MAX_COMPARE_OFFERS).toBe(3);
    const snapshot = sampleItems.map((i) => i.id);
    const sorted = sortMfoOfferItems(sampleItems, 'max_amount_desc');
    expect(sampleItems.map((i) => i.id)).toEqual(snapshot);
    expect(sorted).not.toBe(sampleItems);
  });

  it('supports default order (preserves position)', () => {
    expect(sortMfoOfferItems(sampleItems, 'default').map((i) => i.id)).toEqual([
      'A',
      'B',
      'C',
      'D',
    ]);
  });

  it('sorts rate_asc: applied 0% first, then ascending dailyRatePct, stable on ties', () => {
    expect(sortMfoOfferItems(sampleItems, 'rate_asc').map((i) => i.id)).toEqual([
      'B',
      'C',
      'A',
      'D',
    ]);
  });

  it('sorts max_amount_desc stably on equal maxAmountRub (C position 3 before D position 4)', () => {
    expect(sortMfoOfferItems(sampleItems, 'max_amount_desc').map((i) => i.id)).toEqual([
      'B',
      'C',
      'D',
      'A',
    ]);
  });

  it('sorts max_term_desc stably on equal maxTermDays (A position 1 before D position 4)', () => {
    expect(sortMfoOfferItems(sampleItems, 'max_term_desc').map((i) => i.id)).toEqual([
      'C',
      'A',
      'D',
      'B',
    ]);
  });

  it('sorts zero_pct_first: applied 0% -> promo available -> none, stable on ties', () => {
    expect(sortMfoOfferItems(sampleItems, 'zero_pct_first').map((i) => i.id)).toEqual([
      'B',
      'C',
      'A',
      'D',
    ]);
  });

  it('sorts cbr_tenure_desc: earliest registeredAt first, entries without date last', () => {
    expect(sortMfoOfferItems(sampleItems, 'cbr_tenure_desc').map((i) => i.id)).toEqual([
      'C',
      'A',
      'D',
      'B',
    ]);
  });
});
