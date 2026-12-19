import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CommercialChips, LoanCollectionSchema, visiblePartnerOffers } from '@/components/pseo/commercial-extras';
import { LoanIntentLinks } from '@/components/pseo/loan-intent-links';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { CreditOffer } from '@/lib/offer-publication';
import type { PageFilters, PublishedPage } from '@/lib/pseo/page-record';
import { calculatorPaths, comparisonPath, documentBuilderPath } from '@/lib/pseo/urls';

function extractJsonLd(html: string): Array<Record<string, unknown>> {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  return matches.map(([, raw = '{}']) => JSON.parse(raw.replace(/\\u003c/g, '<')) as Record<string, unknown>);
}

function makePage(slug: string, h1: string, filterRulesJson: PageFilters): PublishedPage {
  return {
    slug: `zaimy-${slug}`,
    title: h1,
    description: `Описание ${h1}`,
    h1,
    city: null,
    filterRulesJson,
    contentJson: {
      kind: 'mfo_intent',
      introLead: 'Краткий ориентир.',
      selectionCriteria: ['Критерий 1'],
      borrowingPitfalls: ['Риск 1'],
      costExample: {
        amountRub: filterRulesJson.targetAmountRub ?? 10_000,
        termDays: filterRulesJson.targetTermDays ?? 14,
        zeroPercentReturnRub: filterRulesJson.targetAmountRub ?? 10_000,
        standardRateReturnRub: (filterRulesJson.targetAmountRub ?? 10_000) * 1.112,
        legalMaxCapTotalRub: (filterRulesJson.targetAmountRub ?? 10_000) * 2,
      },
      faq: [{ question: 'Вопрос?', answer: 'Ответ.' }],
    },
  };
}

const creditCardOffer: CreditOffer = {
  id: 31,
  category: 'credit_card',
  title: 'Кредитная карта 120 дней',
  legalEntity: 'ПАО Банк «Зенит»',
  inn: '7729405872',
  erid: 'LjN8K7nrk',
  rateText: 'от 29,9% годовых',
  pskText: 'ПСК 29,9–49,9% годовых',
  minAmountRub: 25_000,
  maxAmountRub: 2_000_000,
  officialTermsUrl: 'https://www.zenit.ru/personal/cards/credit/',
  hasSbp: true,
  isRoundTheClock: true,
};

const refinanceOffer: CreditOffer = {
  id: 44,
  category: 'refinance',
  title: 'Кредит наличными / рефинансирование',
  legalEntity: 'ПАО Банк «Зенит»',
  inn: '7729405872',
  erid: 'LjN8K7nrk',
  rateText: 'от 21,9% годовых',
  pskText: 'ПСК 21,9–39,9% годовых',
  minAmountRub: 100_000,
  maxAmountRub: 5_000_000,
  officialTermsUrl: 'https://www.zenit.ru/personal/credits/cash/',
  hasSbp: false,
  isRoundTheClock: true,
};

const mfoOffer: PublicMfoOffer = {
  id: 28,
  slug: 'finmi-nerezidentam',
  category: 'mfo',
  title: 'Финми',
  legalEntity: 'ООО МКК «Финми»',
  inn: '7701234567',
  erid: 'erid2800',
  minAmountRub: 1_000,
  maxAmountRub: 30_000,
  minTermDays: 7,
  maxTermDays: 30,
  dailyRatePct: 0.8,
  rateText: 'до 0,8% в день',
  pskText: 'ПСК 0–292% годовых',
  officialTermsUrl: 'https://finmi.ru/docs/',
  isZeroPercentFirstLoan: false,
  acceptsBadCredit: true,
  isRoundTheClock: true,
  noPhoneCalls: false,
  ageMin: 18,
  ageMax: 75,
  approvalRatePct: 80,
  payoutMethods: ['card_mir', 'sbp'],
  hasSbp: true,
  epcRub: 90,
  priorityWeight: 100,
  isActive: true,
  intentTags: ['non_resident_only', 'sbp'],
};

describe('LoanCollectionSchema & CommercialChips (SEO-LINK-01)', () => {
  it('renders CollectionPage/ItemList with CreditCard for credit_card pages and LoanOrCredit for refinance and mfo', async () => {
    const cardPage = makePage('kreditnye-karty-s-besplatnymi-perevodami', 'Кредитные карты с бесплатными переводами', {
      categories: ['credit_card'],
      targetAmountRub: 30_000,
      targetTermDays: 90,
      defaultCalculator: 'mfo_scoring',
    });
    const cardHtml = renderToStaticMarkup(
      <>{await LoanCollectionSchema({ page: cardPage, partnerOffers: [creditCardOffer, refinanceOffer], routeSlug: 'kreditnye-karty-s-besplatnymi-perevodami' })}</>,
    );
    const [cardSchema] = extractJsonLd(cardHtml);
    expect(cardSchema?.['@type']).toBe('CollectionPage');
    const cardList = cardSchema?.mainEntity as { '@type': string; numberOfItems: number; itemListElement: Array<{ item: Record<string, unknown> }> };
    expect(cardList['@type']).toBe('ItemList');
    expect(cardList.numberOfItems).toBe(1);
    expect(cardList.itemListElement[0]?.item['@type']).toBe('CreditCard');
    expect(cardList.itemListElement[0]?.item.url).toBe(creditCardOffer.officialTermsUrl);

    const refPage = makePage('refinansirovanie-bez-vizita-v-bank', 'Рефинансирование без визита в банк', {
      categories: ['refinance'],
      targetAmountRub: 150_000,
      targetTermDays: 90,
      defaultCalculator: 'mfo_scoring',
    });
    const refHtml = renderToStaticMarkup(
      <>{await LoanCollectionSchema({ page: refPage, partnerOffers: [creditCardOffer, refinanceOffer], routeSlug: 'refinansirovanie-bez-vizita-v-bank' })}</>,
    );
    const [refSchema] = extractJsonLd(refHtml);
    const refList = refSchema?.mainEntity as { numberOfItems: number; itemListElement: Array<{ item: Record<string, unknown> }> };
    expect(refList.numberOfItems).toBe(1);
    expect(refList.itemListElement[0]?.item['@type']).toBe('LoanOrCredit');

    const cisPage = makePage('grazhdanam-sng', 'Займы гражданам СНГ', {
      categories: ['mfo'],
      nonResidentOnly: true,
      targetAmountRub: 10_000,
      targetTermDays: 14,
      defaultCalculator: 'mfo_scoring',
    });
    const cisHtml = renderToStaticMarkup(
      <>{await LoanCollectionSchema({ page: cisPage, catalog: [mfoOffer], routeSlug: 'grazhdanam-sng' })}</>,
    );
    const [cisSchema] = extractJsonLd(cisHtml);
    const cisList = cisSchema?.mainEntity as { numberOfItems: number; itemListElement: Array<{ item: Record<string, unknown> }> };
    expect(cisList.numberOfItems).toBe(1);
    expect(cisList.itemListElement[0]?.item['@type']).toBe('LoanOrCredit');
  });

  it('returns null when bank showcase has 0 matching active offers', async () => {
    const cardPage = makePage('kreditnye-karty-s-besplatnymi-perevodami', 'Кредитные карты', {
      categories: ['credit_card'],
      targetAmountRub: 5_000,
      targetTermDays: 90,
      defaultCalculator: 'mfo_scoring',
    });
    expect(visiblePartnerOffers(cardPage, [creditCardOffer])).toEqual([]);
    const emptyHtml = renderToStaticMarkup(
      <>{await LoanCollectionSchema({ page: cardPage, partnerOffers: [creditCardOffer], routeSlug: 'kreditnye-karty-s-besplatnymi-perevodami' })}</>,
    );
    expect(emptyHtml).toBe('');
  });

  it('renders cohort-specific CommercialChips filtered by published slugs', async () => {
    const published = new Set([
      'grazhdanam-sng',
      'nerezidentam',
      'grazhdanam-kazahstana',
      'kirgiziya',
      'tadzhikistan',
      'kreditnye-karty-s-lgotnym-periodom',
      'kreditnye-karty-s-besplatnymi-perevodami',
      'refinansirovanie-kreditnyh-kart-drugih-bankov',
      'refinansirovanie-mikrozaymov',
      'refinansirovanie-bez-vizita-v-bank',
      'pensioneram',
      'pensioneram-do-80-let',
      'pod-0-procentov',
      'onlayn-na-kartu',
    ]);

    const cisPage = makePage('grazhdanam-sng', 'СНГ', { categories: ['mfo'], nonResidentOnly: true, defaultCalculator: 'mfo_scoring' });
    const cisChipsHtml = renderToStaticMarkup(
      <>{await CommercialChips({ current: 'grazhdanam-sng', page: cisPage, publishedSlugs: published })}</>,
    );
    expect(cisChipsHtml).toContain('/zaimy/grazhdanam-kazahstana');
    expect(cisChipsHtml).toContain('/zaimy/kirgiziya');
    expect(cisChipsHtml).not.toContain('/zaimy/pod-0-procentov');

    const cardPage = makePage('kreditnye-karty-s-besplatnymi-perevodami', 'Карты', { categories: ['credit_card'], defaultCalculator: 'mfo_scoring' });
    const cardChipsHtml = renderToStaticMarkup(
      <>{await CommercialChips({ current: 'kreditnye-karty-s-besplatnymi-perevodami', page: cardPage, publishedSlugs: published })}</>,
    );
    expect(cardChipsHtml).toContain('/zaimy/kreditnye-karty-s-lgotnym-periodom');
    expect(cardChipsHtml).toContain('/zaimy/refinansirovanie-kreditnyh-kart-drugih-bankov');
    expect(cardChipsHtml).not.toContain('/zaimy/grazhdanam-sng');

    const pensionerPage = makePage('pensioneram', 'Пенсионерам', { categories: ['mfo'], payoutMethod: 'card_mir', defaultCalculator: 'mfo_scoring' });
    const pensionerChipsHtml = renderToStaticMarkup(
      <>{await CommercialChips({ current: 'pensioneram', page: pensionerPage, publishedSlugs: published })}</>,
    );
    expect(pensionerChipsHtml).toContain('Пенсионерам');
    expect(pensionerChipsHtml).toContain('/zaimy/pensioneram-do-80-let');
    expect(pensionerChipsHtml).toContain('/zaimy/kreditnye-karty-s-lgotnym-periodom');
    expect(pensionerChipsHtml).toContain('/zaimy/refinansirovanie-mikrozaymov');
  });

  it('renders LoanIntentLinks with F1 545-FZ, document builder, cohort heading, and bank comparison link', async () => {
    const sngPage = makePage('grazhdanam-sng', 'Займы гражданам СНГ', { categories: ['mfo'], nonResidentOnly: true, defaultCalculator: 'mfo_scoring' });
    const kzPage = makePage('grazhdanam-kazahstana', 'Займы гражданам Казахстана', { categories: ['mfo'], nonResidentOnly: true, defaultCalculator: 'mfo_scoring' });
    const cardPage = makePage('kreditnye-karty-s-besplatnymi-perevodami', 'Кредитные карты с бесплатными переводами', { categories: ['credit_card'], defaultCalculator: 'mfo_scoring' });
    const card2Page = makePage('kreditnye-karty-120-dney', 'Кредитные карты 120 дней', { categories: ['credit_card'], defaultCalculator: 'mfo_scoring' });

    const candidates = [
      { slug: 'grazhdanam-sng', page: sngPage },
      { slug: 'grazhdanam-kazahstana', page: kzPage },
      { slug: 'kreditnye-karty-s-besplatnymi-perevodami', page: cardPage },
      { slug: 'kreditnye-karty-120-dney', page: card2Page },
    ];

    const sngHtml = renderToStaticMarkup(
      <>{await LoanIntentLinks({ page: sngPage, slug: 'grazhdanam-sng', candidates })}</>,
    );
    expect(sngHtml).toContain('Другие подборки для граждан СНГ');
    expect(sngHtml).toContain('/zaimy/grazhdanam-kazahstana');
    expect(sngHtml).not.toContain('/zaimy/kreditnye-karty-120-dney');
    expect(sngHtml).toContain(calculatorPaths.mfo_eligibility);
    expect(sngHtml).toContain(documentBuilderPath);
    expect(sngHtml).not.toContain(comparisonPath);

    const cardHtml = renderToStaticMarkup(
      <>{await LoanIntentLinks({ page: cardPage, slug: 'kreditnye-karty-s-besplatnymi-perevodami', candidates })}</>,
    );
    expect(cardHtml).toContain('Другие подборки кредитных карт');
    expect(cardHtml).toContain('/zaimy/kreditnye-karty-120-dney');
    expect(cardHtml).not.toContain('/zaimy/grazhdanam-sng');
    expect(cardHtml).toContain(calculatorPaths.mfo_eligibility);
    expect(cardHtml).toContain(documentBuilderPath);
    expect(cardHtml).toContain(comparisonPath);
  });
});
