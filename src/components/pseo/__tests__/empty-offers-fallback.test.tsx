import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LoanCardComparison } from '@/components/tools/loan-card-comparison';
import { IntentOffers } from '@/components/pseo/intent-offers';
import { LoanCollectionSchema, visibleIntentOffers } from '@/components/pseo/commercial-extras';
import { EmptyOffersFallback, type EmptyOffersLocale } from '@/components/pseo/empty-offers-fallback';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, type MfoIntentPreset } from '@/lib/mfo/intent';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { calculatorPaths, comparisonPath, documentBuilderPath } from '@/lib/pseo/urls';

const preset: MfoIntentPreset = { amountRub: 10_000, termDays: 14, nonResidentOnly: true };

function offer(id: number, intentTags: string[]): PublicMfoOffer {
  return {
    id,
    priorityWeight: 10,
    epcRub: 20,
    minAmountRub: 1_000,
    maxAmountRub: 100_000,
    minTermDays: 1,
    maxTermDays: 365,
    dailyRatePct: 0.8,
    intentTags,
    payoutMethods: ['sbp'],
  } as PublicMfoOffer;
}

const residentMfo = offer(1, ['zero_pct']);
const nonResidentMfo = offer(2, ['non_resident']);

function page(): PublishedPage {
  return {
    slug: 'zaimy-uzbekistan',
    title: 'Займы нерезидентам',
    description: 'Условия для нерезидентов без обещания одобрения.',
    h1: 'Займы нерезидентам',
    city: null,
    filterRulesJson: {
      categories: ['mfo'],
      nonResidentOnly: true,
      targetAmountRub: 10_000,
      targetTermDays: 14,
      defaultCalculator: 'mfo_scoring',
    },
    contentJson: {
      kind: 'mfo_intent',
      locale: 'uz',
      introLead: 'x'.repeat(120),
      selectionCriteria: ['a'.repeat(20), 'b'.repeat(20), 'c'.repeat(20)],
      borrowingPitfalls: ['d'.repeat(25), 'e'.repeat(25), 'f'.repeat(25)],
      faq: [{ question: 'q'.repeat(15), answer: 'a'.repeat(50) }],
      costExample: {
        amountRub: 10_000,
        termDays: 14,
        zeroPercentReturnRub: 10_000,
        standardRateReturnRub: 11_120,
        legalMaxCapTotalRub: 20_000,
      },
    },
  };
}

describe('EmptyOffersFallback', () => {
  it('показывает честные сценарии для карт, рефинансирования и банкротства', () => {
    const card = renderToStaticMarkup(<EmptyOffersFallback context="credit_card" />);
    expect(card).toContain(comparisonPath);
    expect(card).toContain(calculatorPaths.mfo_cap);
    expect(card).toContain('не обещаем одобрение');
    expect(card).not.toContain('nofollow');
    expect(card).not.toContain('/api/go/');

    const refinance = renderToStaticMarkup(<EmptyOffersFallback context="refinance" />);
    expect(refinance).toContain(calculatorPaths.mfo_cap);
    expect(refinance).toContain(documentBuilderPath);
    expect(refinance).toContain('353-ФЗ');
    expect(refinance).toContain('100%');
    expect(refinance).not.toContain('/api/go/');

    const bfl = renderToStaticMarkup(<EmptyOffersFallback context="bfl" />);
    expect(bfl).toContain(calculatorPaths.bfl);
    expect(bfl).toContain('127-ФЗ');
    expect(bfl).toContain('Паспорт.');
    expect(bfl).not.toContain('AggregateOffer');
    expect(bfl).not.toContain('noindex');
  });

  it.each<[EmptyOffersLocale, string, string]>([
    ['ru', 'Проверенных предложений для нерезидентов', 'РКЛ'],
    ['uz', 'tekshirilgan takliflar', 'RKL'],
    ['tg', 'санҷидашуда', 'РКЛ'],
    ['ky', 'текшерилген сунуштар', 'РКЛ'],
  ])('локализует пустую витрину нерезидентов: %s', (locale, marker, registry) => {
    const html = renderToStaticMarkup(<EmptyOffersFallback context="non_resident" locale={locale} />);
    expect(html).toContain(`lang="${locale}"`);
    expect(html).toContain(marker);
    expect(html).toContain(calculatorPaths.mfo_eligibility);
    expect(html).toContain(registry);
    expect(html).not.toContain('/api/go/');
    expect(html).not.toContain('AggregateOffer');
  });

  it('не подставляет МФО для граждан РФ на страницу nonResidentOnly', () => {
    expect(getIntentPreview([residentMfo], preset, undefined, 'zaimy-uzbekistan')).toEqual([]);
    expect(getIntentPreview([nonResidentMfo], preset, undefined, 'zaimy-uzbekistan').map(({ id }) => id)).toEqual([2]);

    const html = renderToStaticMarkup(
      <IntentOffers catalog={[residentMfo]} preset={preset} pageSlug="zaimy-uzbekistan" emptyContext="non_resident" locale="uz" />,
    );
    expect(html).toContain('tekshirilgan takliflar');
    expect(html).not.toContain('/api/go/');
    expect(html).not.toContain('AggregateOffer');
  });

  it('не называет сбой каталога в сравнителе пустой витриной', () => {
    const html = renderToStaticMarkup(
      <LoanCardComparison mfoOffers={null} creditCards={null} pageSlug="kalkulyator-mfo-ili-kreditnaya-karta" />,
    );
    expect(html).toContain('Каталог займов временно недоступен.');
    expect(html).toContain('Подборка карт временно недоступна.');
    expect(html).not.toContain('data-empty-offers');
    expect(html).not.toContain('Подходящих проверенных предложений сейчас нет.');
  });

  it('не рисует пустой ItemList или AggregateOffer, если видимых предложений нет', async () => {
    const published = page();
    expect(visibleIntentOffers(published, [residentMfo])).toEqual([]);
    expect(visibleIntentOffers(published, [nonResidentMfo])).toHaveLength(1);
    const html = renderToStaticMarkup(<>{await LoanCollectionSchema({ page: published, catalog: [residentMfo] })}</>);
    expect(html).not.toContain('AggregateOffer');
    expect(html).not.toContain('ItemList');
    expect(html).not.toContain('noindex');
  });
});

describe('docker build context', () => {
  it('не копирует docs и tmp в контекст сборки', () => {
    const ignore = readFileSync(new URL('../../../../.dockerignore', import.meta.url), 'utf8');
    expect(ignore).toMatch(/^docs\/$/m);
    expect(ignore).toMatch(/^tmp\/$/m);
  });
});
