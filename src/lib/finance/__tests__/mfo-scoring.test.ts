import { describe, expect, it } from 'vitest';
import seedOffers from '../../../db/seed-offers.json';
import { blockedBrandExamples } from '../../__tests__/fixtures/blocked-brand-examples';
import {
  scoreAndMatchMfoOffers,
  type CatalogMfoOffer,
  type MfoScoringInput,
} from '../mfo-scoring';

const application: MfoScoringInput = {
  applicationDate: '2026-11-30',
  amountRub: 10_000,
  termDays: 14,
  age: 28,
  creditHistory: 'good',
  incomeStability: 'official',
  existingMfoCount: 0,
  outstandingOver200PskCount: 0,
  totalExistingDebtRub: 0,
  wantZeroPercent: false,
};

const standardOffer: CatalogMfoOffer = {
  id: 1,
  slug: 'test-standard',
  title: 'Тестовый заём',
  legalEntity: 'Тестовое юрлицо',
  inn: '0000000000',
  erid: 'test-erid',
  affiliateUrl: 'https://partner.example/standard',
  minAmountRub: 1_000,
  maxAmountRub: 30_000,
  minTermDays: 7,
  maxTermDays: 30,
  dailyRatePct: 0.8,
  standardPskPct: 292,
  isZeroPercentFirstLoan: false,
  acceptsBadCredit: true,
  isRoundTheClock: true,
  noPhoneCalls: true,
  ageMin: 18,
  ageMax: 75,
  approvalRatePct: 80,
  payoutMethods: ['card_mir', 'sbp'],
  epcRub: 20,
  isActive: true,
};

const promotion = {
  minAmountRub: 5_000,
  maxAmountRub: 15_000,
  minTermDays: 10,
  maxTermDays: 21,
  pskPct: 0,
};
const promoOffer: CatalogMfoOffer = {
  ...standardOffer,
  id: 2,
  isZeroPercentFirstLoan: true,
  firstLoanPromotion: promotion,
};

const auditCatalog: CatalogMfoOffer[] = seedOffers
  .filter((offer) => offer.category === 'mfo')
  .map((offer, index) => ({
    ...offer,
    id: index + 1,
    affiliateUrl: standardOffer.affiliateUrl,
    dailyRatePct: Number(offer.dailyRatePct),
    epcRub: Number(offer.epcRub),
    payoutMethods: offer.payoutMethods as CatalogMfoOffer['payoutMethods'],
    isActive: true, // В аудите проверялись условия выдачи у активных офферов.
  }));

function score(input: Partial<MfoScoringInput> = {}, catalog = [standardOffer]) {
  return scoreAndMatchMfoOffers({ ...application, ...input }, catalog);
}

describe('scoreAndMatchMfoOffers', () => {
  it('excludes paid offers on a 10,000 RUB, 90 day, zero-percent request from the audit', () => {
    const input = {
      termDays: 90,
      wantZeroPercent: true,
      firstLoanEligibleOfferIds: auditCatalog.map((offer) => offer.id),
    };
    expect(score(input, auditCatalog).matches).toEqual([]);
    expect(
      score({ ...input, wantZeroPercent: false }, auditCatalog).matches.map(
        ({ offer, estimatedReturnRub }) => [offer.slug, estimatedReturnRub]
      )
    ).toEqual([
      ['moneyman-mfo', 17_200],
      ['lime-zaim-mfo', 17_200],
    ]);
  });

  it('returns zero approval and no offers at age 17 in the audit catalog', () => {
    expect(score({ age: 17 }, auditCatalog)).toMatchObject({
      approvalIndexPct: 0,
      matches: [],
    });
    expect(score({ age: 17 }, [{ ...standardOffer, ageMin: 16 }]).matches).toEqual([]);
  });

  it.each([
    ['minimum amount', { amountRub: 1_000 }],
    ['maximum amount', { amountRub: 30_000 }],
    ['minimum term', { termDays: 7 }],
    ['maximum term', { termDays: 30 }],
    ['minimum age', { age: 18 }],
    ['maximum age', { age: 75 }],
  ] satisfies Array<[string, Partial<MfoScoringInput>]>)('includes the %s boundary', (_, input) => {
    expect(score(input).matches).toHaveLength(1);
  });

  it.each([
    ['below the minimum amount', { amountRub: 999.99 }],
    ['above the maximum amount', { amountRub: 30_000.01 }],
    ['below the minimum term', { termDays: 6 }],
    ['above the maximum term', { termDays: 31 }],
    ['above the maximum age', { age: 76 }],
  ] satisfies Array<[string, Partial<MfoScoringInput>]>)('excludes requests %s', (_, input) => {
    expect(score(input).matches).toEqual([]);
  });

  it('respects an offer-specific minimum age above 18', () => {
    const catalog = [{ ...standardOffer, ageMin: 21 }];
    expect(score({ age: 20 }, catalog).matches).toEqual([]);
    expect(score({ age: 21 }, catalog).matches).toHaveLength(1);
  });

  it('filters for SBP, 24/7, no calls and active status independently', () => {
    const result = score({ preferredPayout: 'sbp', needRoundTheClock: true, needNoCalls: true }, [
      { ...standardOffer, id: 2, payoutMethods: ['card_mir'] },
      { ...standardOffer, id: 3, isRoundTheClock: false },
      { ...standardOffer, id: 4, noPhoneCalls: false },
      { ...standardOffer, id: 5, isActive: false },
      standardOffer,
    ]);
    expect(result.matches.map(({ offer }) => offer.id)).toEqual([1]);
    expect(result.matches[0]?.matchReasons).toContain('Перевод по СБП');
  });

  it.each(['bad_closed', 'active_overdue'] as const)(
    'excludes offers that reject borrowers with %s credit history', (creditHistory) => {
      const stricterOffer = { ...standardOffer, id: 2, acceptsBadCredit: false, epcRub: 120 };
      const result = score({ creditHistory }, [stricterOffer, standardOffer]);
      expect(result.calcSegment).toBe('mfo_bad_ki');
      expect(result.matches.map(({ offer }) => offer.id)).toEqual([1]);
      expect(result.matches[0]?.matchReasons).toContain('Лояльный скоринг при сложной КИ');
      expect(score({}, [stricterOffer, standardOffer]).matches).toHaveLength(2);
    }
  );

  it('ranks once filtered by combined approval and EPC, with the EPC contribution capped', () => {
    const result = score({}, [
      standardOffer,
      { ...standardOffer, id: 2, epcRub: 80 },
      { ...standardOffer, id: 3, epcRub: 160 },
      { ...standardOffer, id: 4, epcRub: 24, approvalRatePct: 60 },
    ]);
    expect(result.matches.map(({ offer, rankScore }) => [offer.id, rankScore])).toEqual([
      [3, 97.5], [2, 87.5], [1, 72.5], [4, 67.5],
    ]);
  });

  it('uses the shared repayment estimate and the accrual cap for a long standard loan', () => {
    const result = score({ termDays: 168 }, [{ ...standardOffer, maxTermDays: 168 }]);
    expect(result.estimatedStandardReturnRub).toBe(20_000);
    expect(result.legalMaxCapTotalRub).toBe(20_000);
    expect(result.matches[0]?.estimatedReturnRub).toBe(20_000);
  });

  describe('first-loan promotions', () => {
    it.each([
      { termDays: 10, amountRub: 5_000 },
      { termDays: 21, amountRub: 15_000 },
    ])('includes the verified promotion boundary %# and returns principal', (input) => {
      const result = score({
        ...input, wantZeroPercent: true, firstLoanEligibleOfferIds: [promoOffer.id],
      }, [standardOffer, promoOffer]);
      expect(result.calcSegment).toBe('mfo_zero_pct');
      expect(result.matches).toHaveLength(1);
      expect(result.matches[0]).toMatchObject({
        offer: { id: promoOffer.id },
        zeroPercentApplied: true,
        appliedPskPct: 0,
        estimatedReturnRub: input.amountRub,
      });
    });

    it('uses the terms of each promotion, including confirmed terms longer than 21 days', () => {
      const longerPromotion = {
        ...promoOffer, firstLoanPromotion: { ...promotion, maxTermDays: 25 },
      };
      expect(score({
        termDays: 25, wantZeroPercent: true, firstLoanEligibleOfferIds: [promoOffer.id],
      }, [longerPromotion]).matches[0]?.zeroPercentApplied).toBe(true);
    });

    it.each([
      ['missing program terms', { firstLoanPromotion: undefined }, {}],
      ['no promotion', { isZeroPercentFirstLoan: false }, {}],
      ['no first-loan confirmation', {}, { firstLoanEligibleOfferIds: undefined }],
      ['first loan confirmed with a different lender', {}, { firstLoanEligibleOfferIds: [1] }],
      ['amount below the promotion', {}, { amountRub: 4_999.99 }],
      ['amount above the promotion', {}, { amountRub: 15_000.01 }],
      ['term below the promotion', {}, { termDays: 9 }],
      ['term above the promotion', {}, { termDays: 22 }],
    ] satisfies Array<[string, Partial<CatalogMfoOffer>, Partial<MfoScoringInput>]>)(
      'uses only standard terms with %s', (_, offerOverrides, inputOverrides) => {
        const catalog = [{ ...promoOffer, ...offerOverrides }];
        const input = { firstLoanEligibleOfferIds: [promoOffer.id], ...inputOverrides };
        expect(score({ ...input, wantZeroPercent: true }, catalog).matches).toEqual([]);
        expect(score(input, catalog).matches[0]).toMatchObject({
          zeroPercentApplied: false,
          appliedPskPct: 292,
        });
      }
    );
  });

  describe('BFL cross-sell', () => {
    it.each([
      [3, undefined, 'active_overdue', 100_000, false],
      [3, 1, 'active_overdue', 100_000, false],
      [5, 2, 'active_overdue', 249_999.99, false],
      [5, 3, 'active_overdue', 249_999.99, true],
      [0, 0, 'good', 249_999.99, false],
      [2, 0, 'good', 250_000, true],
    ] satisfies Array<[number, number | undefined, MfoScoringInput['creditHistory'], number, boolean]>)(
      'with %i active, %s overdue, %s credit and %s RUB of debt, cross-sell is %s',
      (existingMfoCount, overdueMfoCount, creditHistory, totalExistingDebtRub, shouldCrossSellBfl) => {
        const result = score({ existingMfoCount, overdueMfoCount, creditHistory, totalExistingDebtRub });
        expect(result.shouldCrossSellBfl).toBe(shouldCrossSellBfl);
        if (shouldCrossSellBfl) {
          expect(result.riskTier).toBe('overindebted_switch_to_bfl');
          expect(result.calcSegment).toBe('mfo_cross_bfl');
          expect(result.bflCrossSellMessage).toContain('127-ФЗ');
        } else {
          expect(result.bflCrossSellMessage).toBeNull();
        }
      }
    );
  });

  describe('limits on expensive consumer credit', () => {
    it.each([
      ['2026-09-30', 2, 292, true],
      ['2026-10-01', 1, 292, true],
      ['2026-10-01', 2, 200, true],
      ['2026-10-01', 2, 200.001, false],
      ['2026-11-30', 3, 292, false],
      ['2027-03-31', 2, 292, false],
    ] as const)(
      'on %s with %i expensive contracts and an offer at %s%%, match is %s',
      (applicationDate, outstandingOver200PskCount, standardPskPct, matches) => {
        const result = score({ applicationDate, outstandingOver200PskCount }, [
          { ...standardOffer, standardPskPct },
        ]);
        expect(result.matches).toHaveLength(matches ? 1 : 0);
        if (matches) expect(result.matches[0]?.creditLimitWarning).toBeNull();
      }
    );

    it('checks the PSK for the actual terms, using neither the daily rate nor the other variant', () => {
      const result = score({
        firstLoanEligibleOfferIds: [promoOffer.id],
        outstandingOver200PskCount: 2,
      }, [standardOffer, promoOffer]);
      expect(result.matches).toHaveLength(1);
      expect(result.matches[0]).toMatchObject({
        offer: { id: promoOffer.id },
        appliedPskPct: 0,
        estimatedReturnRub: 10_000,
        creditLimitWarning: null,
      });
    });

    it('flags unknown PSK or borrower obligations even with a displayed range and daily rate', () => {
      const unknownPsk = { ...standardOffer, standardPskPct: undefined, pskText: 'ПСК 0–292%' };
      expect(score({ outstandingOver200PskCount: 2 }, [unknownPsk]).matches[0]).toMatchObject({
        appliedPskPct: null,
        creditLimitWarning: expect.stringContaining('200%'),
      });
      expect(score({ outstandingOver200PskCount: undefined }).matches[0]?.creditLimitWarning)
        .toContain('200%');
      expect(score({ outstandingOver200PskCount: undefined }, [
        { ...standardOffer, standardPskPct: 200 },
      ]).matches[0]?.creditLimitWarning).toBeNull();
    });

    it.each([
      [1, null, 100.001, false],
      [1, null, 100, true],
      [0, 0, 120, false],
      [0, 3, 120, false],
      [0, 4, 120, true],
      [0, null, 120, true],
    ] as const)(
      'from 1 April 2027, with %i expensive contracts, %s days since repayment and %s%% PSK, match is %s',
      (outstandingOver100PskCount, daysSinceOver100PskSettlement, standardPskPct, matches) => {
        const result = score({
          applicationDate: '2027-04-01',
          outstandingOver100PskCount,
          daysSinceOver100PskSettlement,
        }, [{ ...standardOffer, standardPskPct }]);
        expect(result.matches).toHaveLength(matches ? 1 : 0);
        if (matches) expect(result.matches[0]?.creditLimitWarning).toBeNull();
      }
    );

    it('warns when the applicable waiting period cannot be checked', () => {
      const result = score({ applicationDate: '2027-04-01', outstandingOver100PskCount: 0 });
      expect(result.matches[0]?.creditLimitWarning).toContain('недавних погашениях');
    });
  });

  describe('runtime firewall', () => {
    it.each(blockedBrandExamples)('rejects each blocked pattern in offer metadata or URL (%#)', (value) => {
      const cleanOffer = { ...standardOffer, id: 10 };
      const offerWithBlockedFeature = { ...standardOffer, id: 6, features: [value] };
      const result = score({}, [
        { ...standardOffer, id: 2, title: value },
        { ...standardOffer, id: 3, slug: value },
        { ...standardOffer, id: 4, legalEntity: value },
        { ...standardOffer, id: 5, affiliateUrl: `https://partner.example/${value}` },
        offerWithBlockedFeature,
        cleanOffer,
      ]);
      expect(result.matches.map(({ offer }) => offer.id)).toEqual([cleanOffer.id]);
      expect(result.matches[0]?.offer).not.toHaveProperty('affiliateUrl');
    });

    it('checks the destination host and decoded URL', () => {
      const blockedHost = 'https://\u0061lfa-bank.ru/path';
      const encodedBrand = '%61' + '\u0061dengi'.slice(1);
      expect(score({}, [
        { ...standardOffer, id: 2, affiliateUrl: blockedHost },
        { ...standardOffer, id: 3, affiliateUrl: `https://partner.example/${encodedBrand}` },
        { ...standardOffer, id: 4, affiliateUrl: '' },
        standardOffer,
      ]).matches.map(({ offer }) => offer.id)).toEqual([standardOffer.id]);
    });
  });

  it('rejects malformed amounts, terms or application dates before matching', () => {
    expect(() => score({ amountRub: NaN })).toThrow();
    expect(() => score({ termDays: 366 })).toThrow();
    expect(() => score({ applicationDate: '2026-02-30' })).toThrow();
  });
});
