import { describe, expect, it } from 'vitest';
import { blockedBrandExamples } from '../../__tests__/fixtures/blocked-brand-examples';
import type { OfferPartner } from '../../env';
import { getPublicMfoOffer } from '../catalog';

const terms = {
  officialTermsUrl: 'https://lender.internal/terms',
  firstLoanPromotion: { minAmountRub: 5_000, maxAmountRub: 15_000, minTermDays: 10, maxTermDays: 21, pskPct: 0 },
};
const publicRow = {
  id: 2,
  slug: 'mock-mfo',
  category: 'mfo',
  title: 'Микрозаём',
  legalEntity: 'ООО «Микрозаём»',
  inn: '1234567890',
  erid: '2Vtzqw12',
  rateText: '0,8% в день',
  pskText: '0,000% – 292,000% годовых',
  mfoScoringTerms: terms,
  isActive: true,
  minAmountRub: 1_000,
  maxAmountRub: 30_000,
  minTermDays: 7,
  maxTermDays: 30,
  dailyRatePct: '0.80',
  epcRub: '30.00',
  isZeroPercentFirstLoan: true,
  acceptsBadCredit: false,
  isRoundTheClock: true,
  noPhoneCalls: true,
  ageMin: 18,
  ageMax: 75,
  approvalRatePct: 80,
  payoutMethods: ['card_mir', 'sbp'],
};
const partner = {
  affiliateUrl: 'https://partner.internal/click',
  erid: publicRow.erid,
  mfo: { trafficSources: ['SEO'], firstIssuance: 'За выдачу', repeatIssuance: 'Без оплаты', confirmationDays: 30 },
} satisfies OfferPartner;

describe('getPublicMfoOffer', () => {
  it('exposes verified terms without credentials and preserves missing exact PSK', () => {
    const match = getPublicMfoOffer(publicRow, partner);
    expect(match).toMatchObject({ firstLoanPromotion: terms.firstLoanPromotion, dailyRatePct: 0.8, epcRub: 30, priorityWeight: 100 });
    expect(match?.standardPskPct).toBeUndefined();
    expect(match).not.toHaveProperty('affiliateUrl');
    expect(match).not.toHaveProperty('mfo');
  });

  it('keeps an explicit priority weight', () => {
    expect(getPublicMfoOffer({ ...publicRow, priorityWeight: 150 }, partner)?.priorityWeight).toBe(150);
  });

  it('exposes confirmed eligibility for returning customers', () => {
    const firstLoanPromotion = { ...terms.firstLoanPromotion, availableForRepeat: true };
    expect(getPublicMfoOffer({ ...publicRow, mfoScoringTerms: { ...terms, firstLoanPromotion } }, partner))
      .toMatchObject({ firstLoanPromotion });
  });

  it('keeps a standard offer when the promotional terms are outside the product bounds', () => {
    expect(getPublicMfoOffer({
      ...publicRow, mfoScoringTerms: { ...terms, firstLoanPromotion: { ...terms.firstLoanPromotion, maxTermDays: 31 } },
    }, partner)).toMatchObject({ firstLoanPromotion: undefined });
  });

  it.each([
    { isActive: false },
    { erid: 'REPLACE_WITH_REAL_ERID' },
    { pskText: 'Уточняется' },
    { mfoScoringTerms: null },
    { mfoScoringTerms: { ...terms, officialTermsUrl: partner.affiliateUrl } },
  ])('excludes unpublishable rows (%#)', (changes) => {
    expect(getPublicMfoOffer({ ...publicRow, ...changes }, partner)).toBeNull();
  });

  it.each([
    undefined,
    { ...partner, mfo: undefined },
    { ...partner, mfo: { ...partner.mfo, firstIssuance: 'заглушка' } },
    { ...partner, affiliateUrl: 'https://partner.invalid/deal' },
    ...blockedBrandExamples.map((brand) => ({ ...partner, affiliateUrl: `https://partner.internal/${encodeURIComponent(brand)}` })),
  ])('requires verified partner configuration (%#)', (configuration) => {
    expect(getPublicMfoOffer(publicRow, configuration)).toBeNull();
  });
});
