import { describe, expect, it } from 'vitest';
import type { OfferCbrProfile } from '../cbr-enrichment';
import {
  isPartnerMkkNoEbsNow,
  MAX_COMPARE_OFFERS,
  MFO_SORT_OPTIONS,
  parsePskBounds,
  sortMfoOfferItems,
  type SortableMfoOfferItem,
} from '../offer-sorting';

type TestItem = SortableMfoOfferItem & { id: string };

function makeCbr(
  registeredAt: string | null,
  complaintsIndexValue: number | null,
  mfoType: 'mfk' | 'mkk' = 'mkk',
): OfferCbrProfile {
  return {
    regNumber: '2100000000001',
    mfoType,
    mfoTypeLabel: mfoType === 'mfk' ? 'МФК' : 'МКК',
    status: 'active',
    registeredAt,
    tenureYears: registeredAt ? 5 : null,
    tenureLabel: registeredAt ? 'в реестре 5 лет' : null,
    phone: null,
    officialDomain: 'demo.ru',
    cbrSyncedAt: '2026-12-30',
    ebsPhase: mfoType === 'mfk' ? 'mandatory_active' : 'transition_countdown',
    ebsBadge: mfoType === 'mfk' ? 'ЕБС обязательна (МФК)' : 'ЕБС для МКК с 01.03.2027',
    complaintsIndexValue,
    complaintsPeriodLabel: '2025',
  };
}

const sampleItems: readonly TestItem[] = [
  {
    id: 'A',
    position: 1,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 11_120 },
    offer: {
      inn: '5262390614',
      legalEntity: 'ООО МКК «А»',
      dailyRatePct: 0.8,
      maxAmountRub: 30_000,
      maxTermDays: 30,
      isZeroPercentFirstLoan: false,
      pskText: 'ПСК 292% годовых',
      cbrProfile: makeCbr('2019-06-01', 1.51761, 'mkk'),
    },
  },
  {
    id: 'B',
    position: 2,
    zeroPercentApplied: true,
    repayment: { amountRub: 10_000, totalReturnRub: 10_000 },
    offer: {
      inn: '5408292849',
      legalEntity: 'ООО МКК «Б»',
      dailyRatePct: 0.8,
      maxAmountRub: 100_000,
      maxTermDays: 21,
      isZeroPercentFirstLoan: true,
      pskText: 'ПСК 0–292% годовых',
      cbrProfile: makeCbr('2012-03-22', 0.13963, 'mkk'),
    },
  },
  {
    id: 'C',
    position: 3,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 10_840 },
    offer: {
      inn: '1215150103',
      legalEntity: 'ООО МФК «С»',
      dailyRatePct: 0.6,
      maxAmountRub: 50_000,
      maxTermDays: 180,
      isZeroPercentFirstLoan: true,
      pskText: 'ПСК 120,5–219% годовых',
      cbrProfile: makeCbr('2013-02-10', null, 'mfk'),
    },
  },
  {
    id: 'D',
    position: 4,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 11_120 },
    offer: {
      inn: '3812169006',
      legalEntity: 'ООО МКК «Д»',
      dailyRatePct: 0.8,
      maxAmountRub: 50_000,
      maxTermDays: 30,
      isZeroPercentFirstLoan: false,
      pskText: 'ПСК 219–292% годовых',
      cbrProfile: makeCbr('2023-11-15', null, 'mkk'),
    },
  },
];

describe('sortMfoOfferItems (6 sorting modes)', () => {
  it('exports MAX_COMPARE_OFFERS = 3, exactly 6 sort modes, and never mutates the input array', () => {
    expect(MAX_COMPARE_OFFERS).toBe(3);
    expect(MFO_SORT_OPTIONS.map((o) => o.key)).toEqual([
      'complaints_asc',
      'overpayment_asc',
      'psk_asc',
      'rate_asc',
      'amount_desc',
      'term_desc',
    ]);
    const snapshot = sampleItems.map((i) => i.id);
    const sorted = sortMfoOfferItems(sampleItems, 'amount_desc');
    expect(sampleItems.map((i) => i.id)).toEqual(snapshot);
    expect(sorted).not.toBe(sampleItems);
  });

  it('sorts complaints_asc: unranked (-1) first (longer tenure ahead), then ascending indexValue', () => {
    expect(sortMfoOfferItems(sampleItems, 'complaints_asc').map((i) => i.id)).toEqual([
      'C',
      'D',
      'B',
      'A',
    ]);
  });

  it('sorts overpayment_asc: 0% promo -> lowest overpayment -> tie-break by position', () => {
    expect(sortMfoOfferItems(sampleItems, 'overpayment_asc').map((i) => i.id)).toEqual([
      'B',
      'C',
      'A',
      'D',
    ]);
  });

  it('sorts psk_asc by lower PSK bound then upper bound', () => {
    expect(parsePskBounds('ПСК 120,5–219% годовых')).toEqual({ min: 120.5, max: 219 });
    expect(sortMfoOfferItems(sampleItems, 'psk_asc').map((i) => i.id)).toEqual([
      'B',
      'C',
      'D',
      'A',
    ]);
  });

  it('sorts rate_asc: applied 0% -> promo available -> ascending dailyRatePct', () => {
    expect(sortMfoOfferItems(sampleItems, 'rate_asc').map((i) => i.id)).toEqual([
      'B',
      'C',
      'A',
      'D',
    ]);
  });

  it('sorts amount_desc stably on equal maxAmountRub', () => {
    expect(sortMfoOfferItems(sampleItems, 'amount_desc').map((i) => i.id)).toEqual([
      'B',
      'C',
      'D',
      'A',
    ]);
  });

  it('sorts term_desc stably on equal maxTermDays', () => {
    expect(sortMfoOfferItems(sampleItems, 'term_desc').map((i) => i.id)).toEqual([
      'C',
      'A',
      'D',
      'B',
    ]);
  });

  it('detects MKK without mandatory EBS via isPartnerMkkNoEbsNow', () => {
    expect(isPartnerMkkNoEbsNow(sampleItems[0]!.offer)).toBe(true);
    expect(isPartnerMkkNoEbsNow(sampleItems[2]!.offer)).toBe(false);
  });
});
