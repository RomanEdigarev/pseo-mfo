import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as revalidateNews } from '@/app/api/revalidate-news/route';
import { GET as getRobotsTxt } from '@/app/robots.txt/route';
import { OFFICIAL_FEED_FIXTURES } from '../__fixtures__/official-feeds';
import { buildNewsRssXml, buildNewsSitemapXml } from '../feeds-xml';
import { generateOfficialNewsDraft } from '../generator';
import { runNewsQualityGates } from '../quality-gates';
import { isNewsCategoryIndexable } from '../store';
import { triageRawNewsItem } from '../triage';

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

describe('News LLM generator, XML feeds, index threshold, and revalidation route', () => {
  const originalMock = process.env.LLM_MOCK_MODE;
  const originalSecret = process.env.REVALIDATE_SECRET;

  afterEach(() => {
    if (originalMock === undefined) delete process.env.LLM_MOCK_MODE;
    else process.env.LLM_MOCK_MODE = originalMock;

    if (originalSecret === undefined) delete process.env.REVALIDATE_SECRET;
    else process.env.REVALIDATE_SECRET = originalSecret;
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
    expect(isNewsCategoryIndexable(0, 5)).toBe(false);
    expect(isNewsCategoryIndexable(4, 5)).toBe(false);
    expect(isNewsCategoryIndexable(5, 5)).toBe(true);
  });

  it('produces valid sitemap-novosti.xml, rss.xml, and registers sitemap in robots.txt', async () => {
    const [sitemapXml, rssXml, robotsTxt] = await Promise.all([
      buildNewsSitemapXml(),
      buildNewsRssXml(),
      getRobotsTxt().text(),
    ]);

    expect(sitemapXml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(sitemapXml).toContain('/novosti</loc>');
    expect(rssXml).toContain('<rss version="2.0"');
    expect(rssXml).toContain('/novosti/rss.xml');
    expect(robotsTxt).toContain('Sitemap: http://localhost:3000/sitemap-novosti.xml');
  });

  it('protects POST /api/revalidate-news with Bearer REVALIDATE_SECRET', async () => {
    delete process.env.REVALIDATE_SECRET;
    const res503 = await revalidateNews(new Request('http://localhost/api/revalidate-news', { method: 'POST' }));
    expect(res503.status).toBe(503);

    process.env.REVALIDATE_SECRET = 'super-secret-news-token-123456';
    const res401 = await revalidateNews(
      new Request('http://localhost/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
      }),
    );
    expect(res401.status).toBe(401);

    const res200 = await revalidateNews(
      new Request('http://localhost/api/revalidate-news', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-secret-news-token-123456',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          slugs: ['cb-isklyuchil-mfo-iz-reestra-2026-w52'],
          categories: ['reestr-cb'],
        }),
      }),
    );
    expect(res200.status).toBe(200);
    const body = (await res200.json()) as { revalidated: boolean; slugsCount: number };
    expect(body.revalidated).toBe(true);
    expect(body.slugsCount).toBe(1);
  });
});
