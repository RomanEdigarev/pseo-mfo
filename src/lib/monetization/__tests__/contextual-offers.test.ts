import { describe, expect, it } from 'vitest';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import {
  getContextualOfferCopy,
  pickCheckerResultOffers,
  resolveDocumentOfferPreset,
  resolveNewsOfferPreset,
  resolveScenarioOfferPreset,
  selectContextualOffers,
  toSafeAttributionPageSlug,
  type ContextualOfferPool,
} from '@/lib/monetization/contextual-offers';
import type { PublicOffer } from '@/lib/offer-publication';
import { clickAttribution } from '@/lib/partner-tracking';

function makeMfo(overrides: Partial<PublicMfoOffer> & { id: number; slug: string }): PublicMfoOffer {
  return {
    category: 'mfo',
    title: `МФО ${overrides.id}`,
    legalEntity: `ООО МКК «Тест ${overrides.id}»`,
    inn: `77010000${String(overrides.id).padStart(2, '0')}`,
    erid: `eridMfo${overrides.id}XYZ`,
    minAmountRub: 1000,
    maxAmountRub: 30000,
    minTermDays: 7,
    maxTermDays: 30,
    dailyRatePct: 0.8,
    rateText: 'от 0% до 0,8% в день',
    pskText: 'ПСК 0–292% годовых',
    officialTermsUrl: `https://mfo-${overrides.id}.ru/terms`,
    isZeroPercentFirstLoan: false,
    acceptsBadCredit: true,
    isRoundTheClock: true,
    noPhoneCalls: true,
    ageMin: 18,
    ageMax: 75,
    approvalRatePct: 50,
    payoutMethods: ['card_mir', 'sbp'],
    hasSbp: true,
    epcRub: 0,
    priorityWeight: 100,
    isActive: true,
    ...overrides,
  };
}

function makePartnerOffer(
  overrides: Partial<PublicOffer> & { id: number; category: 'bfl' | 'refinance' | 'credit_card' },
): PublicOffer {
  const base = {
    id: overrides.id,
    slug: `offer-${overrides.id}`,
    title: `Продукт ${overrides.id}`,
    legalEntity: `ПАО «Банк ${overrides.id}»`,
    inn: `77020000${String(overrides.id).padStart(2, '0')}`,
    erid: `eridBank${overrides.id}ABC`,
    rateText: 'от 19,9% годовых',
    pskText: 'ПСК 19,9–39,9% годовых',
    minAmountRub: 10_000,
    maxAmountRub: 500_000,
    hasSbp: true,
    isRoundTheClock: true,
  };

  if (overrides.category === 'bfl') {
    return { ...base, ...overrides, category: 'bfl' };
  }
  return {
    ...base,
    officialTermsUrl: `https://bank-${overrides.id}.ru/terms`,
    ...overrides,
    category: overrides.category,
  };
}

describe('contextual-offers', () => {
  const highMfoZero = makeMfo({
    id: 1,
    slug: 'ekapusta-mfo',
    inn: '5408292849',
    priorityWeight: 120,
    approvalRatePct: 86,
    isZeroPercentFirstLoan: true,
  });
  const topMfoStandard = makeMfo({
    id: 19,
    slug: 'pigi-mfo',
    inn: '7715825027',
    priorityWeight: 140,
    approvalRatePct: 75,
    isZeroPercentFirstLoan: false,
  });
  const midMfoZero = makeMfo({
    id: 24,
    slug: 'dobrozaim-mfo',
    inn: '7704493556',
    priorityWeight: 160,
    approvalRatePct: 53,
    isZeroPercentFirstLoan: true,
  });
  const cisOnlyMfo = makeMfo({
    id: 39,
    slug: 'baibol-mfo',
    inn: '7810444350',
    priorityWeight: 200,
    approvalRatePct: 95,
    isZeroPercentFirstLoan: true,
    intentTags: ['non_resident_only'],
  });

  const refi1 = makePartnerOffer({ id: 44, category: 'refinance' });
  const refi2 = makePartnerOffer({ id: 48, category: 'refinance' });
  const card1 = makePartnerOffer({ id: 45, category: 'credit_card' });
  const card2 = makePartnerOffer({ id: 47, category: 'credit_card' });
  const bfl1 = makePartnerOffer({ id: 90, category: 'bfl' });

  const poolNoBfl: ContextualOfferPool = {
    mfoOffers: [cisOnlyMfo, topMfoStandard, highMfoZero, midMfoZero],
    partnerOffers: [refi1, refi2, card1, card2],
  };

  it('sanitizes page slugs safely and passes clickAttribution Zod schema', () => {
    const longNewsSlug = `news-${'cb-isklyuchil-mfo-iz-reestra-'.repeat(6)}2027`;
    const safeLong = toSafeAttributionPageSlug(longNewsSlug);
    expect(safeLong.length).toBeLessThanOrEqual(100);
    expect(safeLong.endsWith('-')).toBe(false);
    expect(
      clickAttribution.safeParse({
        pageSlug: safeLong,
        calcSegment: 'news_article',
        pos: '1',
      }).success,
    ).toBe(true);

    expect(toSafeAttributionPageSlug('doc-vozvrat-podpiski-brokera')).toBe(
      'doc-vozvrat-podpiski-brokera',
    );
    expect(toSafeAttributionPageSlug('123-bad-start')).toBe('direct');
    expect(toSafeAttributionPageSlug('   ')).toBe('direct');
  });

  it('resolves contextual presets accurately for documents, news, and scenarios', () => {
    expect(resolveDocumentOfferPreset('vozvrat-podpiski-brokera')).toBe('anti_broker');
    expect(resolveDocumentOfferPreset('vozvrat-strahovki-mfo')).toBe('anti_broker');
    expect(resolveDocumentOfferPreset('otmena-sudebnogo-prikaza')).toBe('fssp');
    expect(resolveDocumentOfferPreset('sohranenie-pm-cherez-sud')).toBe('fssp');
    expect(resolveDocumentOfferPreset('otkaz-ot-zvonkov-kollektorov')).toBe('fssp');

    expect(resolveNewsOfferPreset('dolgi', 'novye-pravila-fssp-2027')).toBe('fssp');
    expect(resolveNewsOfferPreset('reestr-cb', 'chernyj-spisok-cb-2026-w53')).toBe('anti_broker');
    expect(resolveNewsOfferPreset('zakony', 'cb-isklyuchil-mfo-2026-w53')).toBe('mfo_alternative');
    expect(resolveNewsOfferPreset('karty', 'greys-period-2027')).toBe('credit_cards');

    expect(resolveScenarioOfferPreset('zadolzhennost-po-id-u-pristavov')).toBe('fssp');
    expect(resolveScenarioOfferPreset('st-46-ch-1-p-4-chto-znachit')).toBe('fssp');
    expect(resolveScenarioOfferPreset('spisali-dengi-za-podpisku-brokera')).toBe('anti_broker');
    expect(resolveScenarioOfferPreset('greys-period-kreditnoy-karty')).toBe('credit_cards');
    expect(resolveScenarioOfferPreset('otkaz-po-ebs-prichiny-i-reshenie')).toBe('mfo_alternative');
  });

  it('selects profit-first offers, excludes CIS-only MFOs, and respects preset priorities', () => {
    // fssp without BFL -> 2 refinance + 1 credit card
    expect(selectContextualOffers(poolNoBfl, 'fssp', 3).map((o) => o.id)).toEqual([44, 48, 45]);

    // fssp with BFL -> BFL first, then refinance
    const poolWithBfl: ContextualOfferPool = {
      ...poolNoBfl,
      partnerOffers: [bfl1, ...poolNoBfl.partnerOffers],
    };
    expect(selectContextualOffers(poolWithBfl, 'fssp', 3).map((o) => o.id)).toEqual([90, 44, 48]);

    // anti_broker -> 2 highest-profit 0% RF MFOs (excluding baibol-mfo!) + 1 credit card
    expect(selectContextualOffers(poolNoBfl, 'anti_broker', 3).map((o) => o.id)).toEqual([
      24, 1, 45,
    ]);

    // mfo_alternative -> 2 highest-profit RF MFOs + 1 credit card
    expect(selectContextualOffers(poolNoBfl, 'mfo_alternative', 3).map((o) => o.id)).toEqual([
      24, 1, 45,
    ]);

    // credit_cards -> all credit cards, then refinance
    expect(selectContextualOffers(poolNoBfl, 'credit_cards', 3).map((o) => o.id)).toEqual([
      45, 47, 44,
    ]);
  });

  it('pins matched active partner MFO first in checker results without duplicates', () => {
    const fallback = selectContextualOffers(poolNoBfl, 'mfo_alternative', 3); // [24, 1, 45]
    const matched = pickCheckerResultOffers({
      allPartnerMfo: [topMfoStandard, highMfoZero, midMfoZero],
      fallbackOffers: fallback,
      queriedInns: ['7715825027'], // matches pigi-mfo (id 19)
      limit: 3,
    });
    expect(matched.map((o) => o.id)).toEqual([19, 24, 1]);

    // Non-partner or excluded INN -> fallback unchanged
    const unmatched = pickCheckerResultOffers({
      allPartnerMfo: [topMfoStandard, highMfoZero, midMfoZero],
      fallbackOffers: fallback,
      queriedInns: ['9999999999', null],
      limit: 3,
    });
    expect(unmatched.map((o) => o.id)).toEqual([24, 1, 45]);
  });

  it('returns non-empty copy metadata for every preset', () => {
    for (const preset of ['fssp', 'anti_broker', 'mfo_alternative', 'credit_cards'] as const) {
      const copy = getContextualOfferCopy(preset);
      expect(copy.heading.length).toBeGreaterThan(10);
      expect(copy.ctaHref.startsWith('/')).toBe(true);
    }
  });
});
