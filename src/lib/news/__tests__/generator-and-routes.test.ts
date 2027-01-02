import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateMetadata as generateNewsHubMetadata } from '@/app/novosti/page';
import { GET as getRobotsTxt } from '@/app/robots.txt/route';
import { getAllSitemapPaths, serveSitemapIndex } from '@/lib/pseo/sitemap';
import { OFFICIAL_FEED_FIXTURES } from '../__fixtures__/official-feeds';
import { buildNewsRssXml, buildNewsSitemapXml } from '../feeds-xml';
import { generateOfficialNewsDraft } from '../generator';
import { runNewsQualityGates } from '../quality-gates';
import * as newsStore from '../store';
import { triageRawNewsItem } from '../triage';

const samplePublishedArticle: newsStore.PublishedNewsRecord = {
  id: 1,
  slug: 'cb-isklyuchil-mfo-iz-reestra-2026-w53',
  stream: 'cbr_diff',
  category: 'reestr-cb',
  title: 'ЦБ исключил 21 МФО из реестра | Опора',
  description:
    'Список 21 МФО, исключённых из реестра ЦБ РФ. Что делать заёмщикам с действующим договором и как проверить кредитора.',
  h1: 'Банк России исключил 21 МФО из госреестра',
  lead: 'Регулярная сводка по данным Государственного реестра МФО Банка России.',
  contentJson: {
    keyFacts: [
      'Из реестра исключена 21 организация.',
      'Действующие договоры займа продолжают действовать.',
      'Лимиты 353-ФЗ сохраняются.',
    ],
    sections: [
      { heading: 'Список компаний', paragraphs: ['Полный перечень организаций по данным ЦБ РФ.'] },
      { heading: 'Права заёмщиков', paragraphs: ['Обязательства по договору сохраняются на прежних условиях.'] },
    ],
    borrowerActions: ['Проверьте статус МФО в реестре ЦБ.', 'Сохраняйте квитанции об оплате.'],
    faq: [],
    sources: [{ label: 'Банк России', url: 'https://www.cbr.ru/microfinance/registry/' }],
  },
  effectiveDate: '2026-12-31',
  readingTimeMin: 3,
  linkedMfoSlugs: [],
  linkedToolPaths: ['/kalkulyator/proverit-mfo'],
  linkedIntentSlugs: [],
  evidenceFactIds: [],
  sourceLabel: 'Банк России',
  sourceUrl: 'https://www.cbr.ru/microfinance/registry/',
  contentHash: 'hash-1',
  publishedAt: '2026-12-31T18:00:00.000Z',
  updatedAt: '2026-12-31T18:00:00.000Z',
};

describe('News LLM generator, XML feeds, index threshold, and /novosti robots', () => {
  const originalMock = process.env.LLM_MOCK_MODE;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalMock === undefined) delete process.env.LLM_MOCK_MODE;
    else process.env.LLM_MOCK_MODE = originalMock;
  });

  it('generates structured official news draft in LLM_MOCK_MODE=true that passes all quality gates', async () => {
    process.env.LLM_MOCK_MODE = 'true';
    const fixture = OFFICIAL_FEED_FIXTURES[0]!;
    const triage = triageRawNewsItem(fixture);
    expect(triage.status).toBe('queued');

    const draft = await generateOfficialNewsDraft({
      sourceLabel: fixture.sourceLabel,
      sourceUrl: fixture.externalUrl,
      titleRaw: fixture.titleRaw,
      summaryRaw: fixture.summaryRaw,
      bodyRaw: fixture.bodyRaw,
      documentNumber: triage.documentNumber,
      sourcePublishedAt: fixture.sourcePublishedAt,
      category: triage.category!,
      matchedMetadata: triage.matchedMetadata,
    });

    expect(draft.slug).toMatch(/^[a-z0-9-]+$/);
    expect(draft.readingTimeMin).toBeGreaterThanOrEqual(1);
    expect(draft.contentJson.keyFacts.length).toBeGreaterThanOrEqual(3);

    const gate = runNewsQualityGates({
      slug: draft.slug,
      category: draft.category,
      title: draft.title,
      description: draft.description,
      h1: draft.h1,
      lead: draft.lead,
      contentJson: draft.contentJson,
      sourceUrl: draft.sourceUrl,
      referenceFactText: draft.referenceFactText,
      commercialTitles: [],
    });
    expect(gate.passed).toBe(true);
    expect(gate.errors).toEqual([]);
    expect(gate.citationViolations).toEqual([]);
  });

  it('enforces >= 5 articles threshold for category indexability', () => {
    expect(newsStore.isNewsCategoryIndexable(0, 5)).toBe(false);
    expect(newsStore.isNewsCategoryIndexable(4, 5)).toBe(false);
    expect(newsStore.isNewsCategoryIndexable(5, 5)).toBe(true);
  });

  it('sets noindex on /novosti and omits /novosti from sitemaps when 0 news articles are published', async () => {
    vi.spyOn(newsStore, 'listPublishedNews').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 1,
      totalPages: 1,
    });
    vi.spyOn(newsStore, 'listAllPublishedNewsForIndex').mockResolvedValue([]);
    vi.spyOn(newsStore, 'getNewsCategoryStats').mockResolvedValue([]);

    const [metadata, sitemapXml, sitemapIndexRes, allPaths, rssXml, robotsTxt] = await Promise.all([
      generateNewsHubMetadata(),
      buildNewsSitemapXml(),
      serveSitemapIndex(),
      getAllSitemapPaths(),
      buildNewsRssXml(),
      getRobotsTxt().text(),
    ]);
    const sitemapIndexXml = await sitemapIndexRes.text();

    expect(metadata.robots).toMatchObject({ index: false, follow: true });
    expect(sitemapXml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemapXml).not.toContain('/novosti</loc>');
    expect(sitemapIndexXml).not.toContain('/sitemap-novosti.xml');
    expect(allPaths).not.toContain('/novosti');
    expect(rssXml).toContain('<rss version="2.0"');
    expect(rssXml).toContain('/novosti/rss.xml');
    expect(robotsTxt).toContain('Sitemap: http://localhost:3000/sitemap-novosti.xml');
  });

  it('sets index: true on /novosti and includes /novosti + articles in sitemaps when >= 1 article is published', async () => {
    vi.spyOn(newsStore, 'listPublishedNews').mockResolvedValue({
      items: [samplePublishedArticle],
      total: 1,
      page: 1,
      pageSize: 1,
      totalPages: 1,
    });
    vi.spyOn(newsStore, 'listAllPublishedNewsForIndex').mockResolvedValue([samplePublishedArticle]);
    vi.spyOn(newsStore, 'getNewsCategoryStats').mockResolvedValue([
      {
        category: 'reestr-cb',
        count: 1,
        indexable: false,
        latestPublishedAt: samplePublishedArticle.publishedAt,
      },
    ]);

    const [metadata, sitemapXml, sitemapIndexRes, allPaths] = await Promise.all([
      generateNewsHubMetadata(),
      buildNewsSitemapXml(),
      serveSitemapIndex(),
      getAllSitemapPaths(),
    ]);
    const sitemapIndexXml = await sitemapIndexRes.text();

    expect(metadata.robots).toMatchObject({ index: true, follow: true });
    expect(sitemapXml).toContain('/novosti</loc>');
    expect(sitemapXml).toContain(`/novosti/${samplePublishedArticle.slug}</loc>`);
    expect(sitemapXml).not.toContain('/novosti/rubrika/reestr-cb</loc>');
    expect(sitemapIndexXml).toContain('/sitemap-novosti.xml');
    expect(sitemapIndexXml).toContain('/sitemap-mfo.xml');
    expect(allPaths).toContain('/novosti');
    expect(allPaths).toContain(`/novosti/${samplePublishedArticle.slug}`);
    expect(allPaths).toContain('/mfo');
  });
});
