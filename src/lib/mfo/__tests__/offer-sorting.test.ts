import { describe, expect, it } from 'vitest';
import type { OfferCbrProfile } from '../cbr-enrichment';
import {
  computeOfferProfitScore,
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
      id: 1,
      inn: '5262390614',
      legalEntity: 'ООО МКК «А»',
      dailyRatePct: 0.8,
      maxAmountRub: 30_000,
      maxTermDays: 30,
      isZeroPercentFirstLoan: false,
      pskText: 'ПСК 292% годовых',
      priorityWeight: 135,
      approvalRatePct: 6,
      epcRub: 0,
      cbrProfile: makeCbr('2019-06-01', 1.51761, 'mkk'),
    },
  },
  {
    id: 'B',
    position: 2,
    zeroPercentApplied: true,
    repayment: { amountRub: 10_000, totalReturnRub: 10_000 },
    offer: {
      id: 2,
      inn: '5408292849',
      legalEntity: 'ООО МКК «Б»',
      dailyRatePct: 0.8,
      maxAmountRub: 100_000,
      maxTermDays: 21,
      isZeroPercentFirstLoan: true,
      pskText: 'ПСК 0–292% годовых',
      priorityWeight: 120,
      approvalRatePct: 86,
      epcRub: 0,
      cbrProfile: makeCbr('2012-03-22', 0.13963, 'mkk'),
    },
  },
  {
    id: 'C',
    position: 3,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 10_840 },
    offer: {
      id: 3,
      inn: '1215150103',
      legalEntity: 'ООО МФК «С»',
      dailyRatePct: 0.6,
      maxAmountRub: 50_000,
      maxTermDays: 180,
      isZeroPercentFirstLoan: true,
      pskText: 'ПСК 120,5–219% годовых',
      priorityWeight: 160,
      approvalRatePct: 53,
      epcRub: 0,
      cbrProfile: makeCbr('2013-02-10', null, 'mfk'),
    },
  },
  {
    id: 'D',
    position: 4,
    zeroPercentApplied: false,
    repayment: { amountRub: 10_000, totalReturnRub: 11_120 },
    offer: {
      id: 4,
      inn: '3812169006',
      legalEntity: 'ООО МКК «Д»',
      dailyRatePct: 0.8,
      maxAmountRub: 50_000,
      maxTermDays: 30,
      isZeroPercentFirstLoan: false,
      pskText: 'ПСК 219–292% годовых',
      priorityWeight: 140,
      approvalRatePct: 75,
      epcRub: 0,
      cbrProfile: makeCbr('2023-11-15', null, 'mkk'),
    },
  },
];

describe('sortMfoOfferItems (7 sorting modes, profit-first recommended default)', () => {
  it('exports MAX_COMPARE_OFFERS = 3, exactly 7 sort modes with recommended first, and never mutates input', () => {
    expect(MAX_COMPARE_OFFERS).toBe(3);
    expect(MFO_SORT_OPTIONS.map((o) => o.key)).toEqual([
      'recommended',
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

  it('computes profit score from priorityWeight, approvalRatePct, 0% promo, and smoothed epcRub', () => {
    const dobrozaim = computeOfferProfitScore({
      priorityWeight: 160, approvalRatePct: 53, isZeroPercentFirstLoan: true, epcRub: 0,
    });
    const ekapusta = computeOfferProfitScore({
      priorityWeight: 120, approvalRatePct: 86, isZeroPercentFirstLoan: true, epcRub: 0,
    });
    const pigi = computeOfferProfitScore({
      priorityWeight: 140, approvalRatePct: 75, isZeroPercentFirstLoan: false, epcRub: 0,
    });
    const zaymovik = computeOfferProfitScore({
      priorityWeight: 135, approvalRatePct: 6, isZeroPercentFirstLoan: false, epcRub: 0,
    });

    expect(dobrozaim).toBeCloseTo(129.88, 2);
    expect(ekapusta).toBeCloseTo(124.92, 2);
    expect(pigi).toBeCloseTo(119, 2);
    expect(zaymovik).toBeCloseTo(58.86, 2);

    // Real confirmed EPC lifts a proven moneymaker above unconfirmed peers, yet stays bounded
    const provenEpc = computeOfferProfitScore({
      priorityWeight: 100, approvalRatePct: 70, isZeroPercentFirstLoan: false, epcRub: 80,
    });
    const outlierEpc = computeOfferProfitScore({
      priorityWeight: 100, approvalRatePct: 70, isZeroPercentFirstLoan: false, epcRub: 5000,
    });
    expect(provenEpc).toBeGreaterThan(dobrozaim);
    expect(outlierEpc).toBeGreaterThan(provenEpc);
    expect(outlierEpc).toBeLessThan(300);
  });

  it('sorts recommended by profit score descending and pins pinnedOfferId at #1 only in recommended mode', () => {
    // C (129.88) > B (124.92) > D (119.0) > A (58.86)
    expect(sortMfoOfferItems(sampleItems, 'recommended').map((i) => i.id)).toEqual([
      'C',
      'B',
      'D',
      'A',
    ]);

    // Pinning A (id=1) keeps A at #1 under recommended, while preserving profit order below
    expect(
      sortMfoOfferItems(sampleItems, 'recommended', { pinnedOfferId: 1 }).map((i) => i.id),
    ).toEqual(['A', 'C', 'B', 'D']);

    // Explicit non-recommended sort does not pin
    expect(
      sortMfoOfferItems(sampleItems, 'complaints_asc', { pinnedOfferId: 1 }).map((i) => i.id),
    ).toEqual(['C', 'D', 'B', 'A']);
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
