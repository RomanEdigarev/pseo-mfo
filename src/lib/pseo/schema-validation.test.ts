import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CardPrescoring } from '@/components/calculators/card-prescoring';
import { FsspPmCalculator } from '@/components/calculators/fssp-pm-calculator';
import { LoanPrescoring } from '@/components/calculators/loan-prescoring';
import { MfoChecker } from '@/components/calculators/mfo-checker';
import { LegalDocumentBuilder } from '@/components/documents/document-builder';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { LoanCollectionSchema } from '@/components/pseo/commercial-extras';
import { PseoPage } from '@/components/pseo/pseo-page';
import { SchemaArticle, SchemaBreadcrumbs, SchemaPage, SchemaSiteRoot, SchemaWebApplication } from '@/components/pseo/schema-page';
import { calculatorPaths, documentBuilderPaths } from '@/lib/pseo/urls';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { PublishedPage } from '@/lib/pseo/page-record';

function extractJsonLdScripts(html: string): Array<Record<string, unknown>> {
  const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  return matches.map(([, raw = '{}']) => JSON.parse(raw.replace(/\\u003c/g, '<')) as Record<string, unknown>);
}

const mfoOffer: PublicMfoOffer = {
  id: 25,
  slug: 'verified-mfo',
  category: 'mfo',
  title: 'Проверенный Займ',
  legalEntity: 'ООО МКК «Проверенный Займ»',
  inn: '1215150103',
  erid: 'erid-25',
  minAmountRub: 3000,
  maxAmountRub: 30000,
  minTermDays: 7,
  maxTermDays: 30,
  dailyRatePct: 0.8,
  rateText: 'до 0,8% в день',
  pskText: 'ПСК 0–292% годовых',
  officialTermsUrl: 'https://example-mfo.ru/terms',
  firstLoanPromotion: undefined,
  isZeroPercentFirstLoan: false,
  acceptsBadCredit: true,
  isRoundTheClock: true,
  noPhoneCalls: false,
  ageMin: 18,
  ageMax: 70,
  approvalRatePct: 80,
  payoutMethods: ['card_mir', 'sbp'],
  hasSbp: true,
  epcRub: 120,
  priorityWeight: 100,
  isActive: true,
  cbrRegistryNumber: '2103045002222',
  termsVerifiedAt: '2026-12-07',
};

const mfoPage: PublishedPage = {
  slug: 'na-30-dney',
  title: 'Займы на 30 дней — сравнение условий',
  description: 'Подбор займов на 30 дней с полной стоимостью кредита.',
  h1: 'Займы на 30 дней',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
  filterRulesJson: {
    categories: ['mfo'],
    targetAmountRub: 15000,
    targetTermDays: 30,
    defaultCalculator: 'mfo_scoring',
  },
  contentJson: {
    kind: 'mfo_intent',
    introLead: 'Краткий ориентир по займам на 30 дней.',
    selectionCriteria: ['Проверяйте ПСК и срок возврата'],
    borrowingPitfalls: ['Просрочка увеличивает начисления'],
    costExample: {
      amountRub: 15000,
      termDays: 30,
      zeroPercentReturnRub: 15000,
      standardRateReturnRub: 18600,
      legalMaxCapTotalRub: 30000,
    },
    faq: [
      { question: 'Какой максимальный процент в день?', answer: 'До 0,8% в день по 353-ФЗ.' },
    ],
  },
  city: null,
};

const scenarioPage: PublishedPage = {
  slug: 'kak-otkazatsya-ot-dopuslug',
  title: 'Как отказаться от допуслуг МФО',
  description: 'Порядок отказа от платных допуслуг по 353-ФЗ.',
  h1: 'Отказ от допуслуг МФО',
  createdAt: '2026-12-02T09:00:00.000Z',
  updatedAt: '2026-12-07T12:00:00.000Z',
  filterRulesJson: {
    categories: ['mfo'],
    defaultCalculator: 'mfo_cap',
  },
  contentJson: {
    kind: 'scenario',
    introLead: 'Отказ от допуслуг возможен в период охлаждения.',
    steps: ['Проверьте дату согласия', 'Направьте заявление кредитору'],
    cautions: ['Сохраните подтверждение отправки'],
    relatedCalculator: 'pereplata-mfo',
    faq: [
      { question: 'Сколько дней даётся на отказ?', answer: '30 календарных дней со дня согласия.' },
    ],
  },
  city: null,
};

describe('Schema.org JSON-LD validation (SEO-02)', () => {
  it('исключает Product, AggregateOffer, AggregateRating и Review на /zaimy/* и строит CollectionPage/ItemList', async () => {
    const collectionEl = await LoanCollectionSchema({ page: mfoPage, catalog: [mfoOffer], routeSlug: 'na-30-dney' });
    const html = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        createElement(SchemaPage, { title: mfoPage.title, description: mfoPage.description, faq: mfoPage.contentJson.faq }),
        createElement(SchemaBreadcrumbs, { items: [{ name: 'Главная', path: '/' }, { name: 'Займы', path: '/zaimy' }] }),
        collectionEl,
      ),
    );

    expect(html).not.toContain('AggregateOffer');
    expect(html).not.toContain('AggregateRating');
    expect(html).not.toContain('"Review"');
    expect(html).not.toContain('"@type":"Product"');

    const schemas = extractJsonLdScripts(html);
    expect(schemas.map((s) => s['@type'])).toEqual(['FAQPage', 'BreadcrumbList', 'CollectionPage']);

    const collection = schemas[2];
    expect(collection).toBeDefined();
    const itemList = collection?.mainEntity as { '@type': string; numberOfItems: number; itemListElement: Array<{ item: Record<string, unknown> }> };
    expect(itemList['@type']).toBe('ItemList');
    expect(itemList.numberOfItems).toBe(1);
    expect(itemList.itemListElement[0]?.item['@type']).toBe('LoanOrCredit');
  });

  it('обеспечивает 100% совпадение видимого FAQ и FAQPage JSON-LD', async () => {
    const html = renderToStaticMarkup(await PseoPage({ page: scenarioPage, routeSlug: 'kak-otkazatsya-ot-dopuslug' }));
    const schemas = extractJsonLdScripts(html);
    const faqSchema = schemas.find((s) => s['@type'] === 'FAQPage');
    expect(faqSchema).toBeDefined();

    const mainEntity = faqSchema?.mainEntity as Array<{ name: string; acceptedAnswer: { text: string } }>;
    expect(mainEntity).toHaveLength(scenarioPage.contentJson.faq.length);
    for (const [index, faq] of scenarioPage.contentJson.faq.entries()) {
      expect(mainEntity[index]?.name).toBe(faq.question);
      expect(mainEntity[index]?.acceptedAnswer.text).toBe(faq.answer);
      expect(html).toContain(faq.question);
      expect(html).toContain(faq.answer);
    }

    const articleSchema = schemas.find((s) => s['@type'] === 'Article');
    expect(articleSchema?.datePublished).toBe('2026-12-02T09:00:00.000Z');
    expect(articleSchema?.dateModified).toBe('2026-12-07T12:00:00.000Z');
  });

  it('рендерит Organization и WebSite в корне и честную дату в ProvenanceBadge без подстановки текущей даты', () => {
    const rootHtml = renderToStaticMarkup(createElement(SchemaSiteRoot));
    const [rootSchema] = extractJsonLdScripts(rootHtml);
    expect(rootSchema).toBeDefined();
    const graph = rootSchema?.['@graph'] as Array<{ '@type': string }>;
    expect(graph.map((node) => node['@type'])).toEqual(['Organization', 'WebSite']);

    const articleNoDatesHtml = renderToStaticMarkup(
      createElement(SchemaArticle, { headline: 'Заголовок', description: 'Описание', path: '/scenarii/test' }),
    );
    const [articleNoDates] = extractJsonLdScripts(articleNoDatesHtml);
    expect(articleNoDates).toBeDefined();
    expect(articleNoDates?.datePublished).toBeUndefined();
    expect(articleNoDates?.dateModified).toBeUndefined();

    const provenanceWithDate = renderToStaticMarkup(createElement(ProvenanceBadge, { verifiedAt: '2026-12-07' }));
    expect(provenanceWithDate).toContain('Свежие данные от 07.12.2026');
    expect(provenanceWithDate).toContain('/metodologiya');

    const provenanceWithoutDate = renderToStaticMarkup(createElement(ProvenanceBadge, { verifiedAt: null }));
    expect(provenanceWithoutDate).toContain('Дата сверки не указана');
    expect(provenanceWithoutDate).not.toMatch(/\d{2}\.\d{2}\.\d{4}/);
  });

  it('рендерит WebApplication JSON-LD и SSR-разметку калькулятора ФССП ПМ-2027', () => {
    const schemaHtml = renderToStaticMarkup(
      createElement(SchemaWebApplication, {
        name: 'Калькулятор удержаний ФССП и ПМ 2027',
        description: 'Расчёт удержаний по ст. 99 ФЗ-229',
        path: calculatorPaths.fssp_pm,
      }),
    );
    const [webApp] = extractJsonLdScripts(schemaHtml);
    expect(webApp?.['@type']).toBe('WebApplication');
    expect(webApp?.isAccessibleForFree).toBe(true);
    expect(webApp?.url).toContain(calculatorPaths.fssp_pm);

    const calcHtml = renderToStaticMarkup(createElement(FsspPmCalculator));
    expect(calcHtml).toContain('22');
    expect(calcHtml).toContain('047');
    expect(calcHtml).toContain('/kalkulyator/konstruktor-zayavleniy');
    expect(calcHtml).toContain('/kalkulyator/bankrotstvo');
  });

  it('рендерит WebApplication JSON-LD и SSR-разметку проверки МФО по реестру ЦБ РФ', () => {
    const schemaHtml = renderToStaticMarkup(
      createElement(SchemaWebApplication, {
        name: 'Проверка МФО по реестру и чёрному списку ЦБ РФ',
        description: 'Проверка МФО по ИНН, ОГРН, сайту и названию с учётом ЕБС-2027',
        path: calculatorPaths.mfo_checker,
      }),
    );
    const [webApp] = extractJsonLdScripts(schemaHtml);
    expect(webApp?.['@type']).toBe('WebApplication');
    expect(webApp?.isAccessibleForFree).toBe(true);
    expect(webApp?.url).toContain(calculatorPaths.mfo_checker);

    const checkerHtml = renderToStaticMarkup(createElement(MfoChecker));
    expect(checkerHtml).toContain('Проверить в ЦБ');
    expect(checkerHtml).toContain('/kalkulyator/proverka-545-fz');
    expect(checkerHtml).toContain('/kalkulyator/konstruktor-zayavleniy');
    expect(checkerHtml).toContain('/zaimy/bez-biometrii');
  });

  it('рендерит WebApplication JSON-LD и SSR-разметку конструктора документов (Word / PDF)', () => {
    const schemaHtml = renderToStaticMarkup(
      createElement(SchemaWebApplication, {
        name: 'Возражение об отмене судебного приказа',
        description: 'Бесплатный конструктор возражения по ст. 128–129 ГПК РФ',
        path: documentBuilderPaths['otmena-sudebnogo-prikaza'],
      }),
    );
    const [webApp] = extractJsonLdScripts(schemaHtml);
    expect(webApp?.['@type']).toBe('WebApplication');
    expect(webApp?.url).toContain(documentBuilderPaths['otmena-sudebnogo-prikaza']);

    const builderHtml = renderToStaticMarkup(
      createElement(LegalDocumentBuilder, {
        slug: 'otmena-sudebnogo-prikaza',
        metrikaCounterId: null,
        todayIso: '2026-12-29',
      }),
    );
    expect(builderHtml).toContain('Скачать Word (.docx)');
    expect(builderHtml).toContain('Скачать PDF (.pdf)');
    expect(builderHtml).toContain('не отправляются на сервер');
    expect(builderHtml).toContain('ВОЗРАЖЕНИЯ');
  });

  it('рендерит WebApplication JSON-LD и SSR-разметку прескоринга /kalkulyator/podbor-zaima с дисклеймером 38-ФЗ', () => {
    const schemaHtml = renderToStaticMarkup(
      createElement(SchemaWebApplication, {
        name: 'Подбор займа и онлайн-оценка шансов на одобрение (прескоринг)',
        description: 'Бесплатный прескоринг без паспорта и запросов в БКИ',
        path: calculatorPaths.mfo_scoring,
      }),
    );
    const [webApp] = extractJsonLdScripts(schemaHtml);
    expect(webApp?.['@type']).toBe('WebApplication');
    expect(webApp?.url).toContain(calculatorPaths.mfo_scoring);

    const prescoreHtml = renderToStaticMarkup(
      createElement(LoanPrescoring, {
        todayIso: '2026-12-29',
        metrikaCounterId: null,
        offers: [
          {
            id: 77,
            slug: 'ekapusta',
            category: 'mfo',
            title: 'Екапуста',
            legalEntity: 'ООО МКК «Русинтерфинанс»',
            inn: '5408292849',
            erid: 'erid-77',
            rateText: 'от 0% до 0,8% в день',
            pskText: 'ПСК 0–292% годовых',
            minAmountRub: 1000,
            maxAmountRub: 30000,
            minTermDays: 7,
            maxTermDays: 30,
            officialTermsUrl: 'https://ekapusta.com/docs',
            hasSbp: true,
            isRoundTheClock: true,
            isZeroPercentFirstLoan: true,
            acceptsBadCredit: true,
            intentTags: [],
            priorityWeight: 100,
            epcRub: 120,
            isActive: true,
          },
        ],
      }),
    );
    expect(prescoreHtml).toContain('Без ФИО, паспорта и запросов в БКИ');
    expect(prescoreHtml).toContain('оценивает исключительно сама МФО, МКК или банк');
    expect(prescoreHtml).toContain('Двойная шкала: Онлайн-МФО vs Кредитные карты банков');
    expect(prescoreHtml).toContain('What-if');

    const detailsIdx = prescoreHtml.indexOf('Детализация по онлайн-МФО');
    const offersIdx = prescoreHtml.indexOf('data-prescoring-offers');
    const whatIfIdx = prescoreHtml.indexOf('Подберите комфортные параметры');
    expect(detailsIdx).toBeGreaterThan(-1);
    expect(offersIdx).toBeGreaterThan(detailsIdx);
    expect(whatIfIdx).toBeGreaterThan(offersIdx);
  });

  it('рендерит SSR-разметку прескоринга кредитных карт с двойной шкалой и дисклеймером 38-ФЗ', () => {
    const cardHtml = renderToStaticMarkup(
      createElement(CardPrescoring, {
        todayIso: '2026-12-29',
        metrikaCounterId: null,
      }),
    );
    expect(cardHtml).toContain('без паспорта и БКИ');
    expect(cardHtml).toContain('оценивает исключительно сама МФО, МКК или банк');
    expect(cardHtml).toContain('Двойная шкала: Онлайн-МФО vs Кредитные карты банков');
    expect(cardHtml).toContain('карты «на полке»');
  });
});
