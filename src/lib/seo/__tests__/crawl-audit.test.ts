import { describe, expect, it } from 'vitest';
import { GET as getRobotsTxt } from '@/app/robots.txt/route';
import { computePageContentHash, resolveHonestLastmod } from '../content-hash';
import {
  auditQueryParamCanonicalization,
  auditRobotsTxt,
  auditSitemapConsistency,
  buildCrawlAuditReport,
  formatCrawlAuditMarkdown,
} from '../crawl-audit';
import { buildUrlInventory } from '../url-inventory';

describe('contentHash and honest lastmod', () => {
  const baseInput = {
    canonicalPath: '/zaimy/na-30-dney',
    title: 'Займы на 30 дней',
    description: 'Подбор займов на 30 дней',
    h1: 'Займы на 30 дней онлайн',
    contentJson: {
      kind: 'mfo_intent',
      intro: 'Краткое введение',
      faq: [{ q: 'Какая ставка?', a: 'До 0,8% в день.' }],
    },
    filterRulesJson: { categories: ['mfo'], targetTermDays: 30 },
    activeOffers: [
      {
        slug: 'offer-a',
        title: 'МФО А',
        dailyRatePct: '0.8000',
        pskText: '292% годовых',
        rateText: '0.8% в день',
        erid: 'erid123456',
      },
    ],
  };

  it('keeps contentHash and lastmod identical on cosmetic/reordered metadata changes', () => {
    const hash1 = computePageContentHash(baseInput);
    const hash2 = computePageContentHash({
      ...baseInput,
      contentJson: {
        faq: [{ a: 'До 0,8% в день.', q: 'Какая ставка?' }],
        intro: 'Краткое введение',
        kind: 'mfo_intent',
      },
    });

    expect(hash1).toBe(hash2);

    const previousLastmod = '2026-12-01T12:00:00.000Z';
    const resolved = resolveHonestLastmod(
      { contentHash: hash1, lastmod: previousLastmod },
      hash2,
      new Date('2026-12-09T22:00:00.000Z'),
    );
    expect(resolved).toBe(previousLastmod);
  });

  it('updates contentHash and lastmod when FAQ or offer dailyRatePct changes', () => {
    const baseHash = computePageContentHash(baseInput);

    const faqChangedHash = computePageContentHash({
      ...baseInput,
      contentJson: {
        kind: 'mfo_intent',
        intro: 'Краткое введение',
        faq: [{ q: 'Какая ставка?', a: 'Первый заём 0% при возврате в срок.' }],
      },
    });
    expect(faqChangedHash).not.toBe(baseHash);

    const baseOffer = {
      slug: 'offer-a',
      title: 'МФО А',
      dailyRatePct: '0.8000',
      pskText: '292% годовых',
      rateText: '0.8% в день',
      erid: 'erid123456',
    };
    const rateChangedHash = computePageContentHash({
      ...baseInput,
      activeOffers: [
        {
          ...baseOffer,
          dailyRatePct: '0.5000',
        },
      ],
    });
    expect(rateChangedHash).not.toBe(baseHash);

    const deployTime = new Date('2026-12-09T22:00:00.000Z');
    const resolved = resolveHonestLastmod(
      { contentHash: baseHash, lastmod: '2026-12-01T12:00:00.000Z' },
      rateChangedHash,
      deployTime,
    );
    expect(resolved).toBe(deployTime.toISOString());
  });
});

describe('crawl-surface audit', () => {
  it('validates sitemap consistency, robots.txt, and query-param canonicalization', async () => {
    const paths = ['/', '/zaimy', '/zaimy/na-30-dney', '/bankrotstvo/kazan'];
    const sitemapAudit = auditSitemapConsistency(paths, [...paths]);
    expect(sitemapAudit.isExactMatch).toBe(true);

    const mismatch = auditSitemapConsistency(paths, ['/', '/zaimy', '/draft-page']);
    expect(mismatch.isExactMatch).toBe(false);
    expect(mismatch.missingInSitemap).toEqual(['/bankrotstvo/kazan', '/zaimy/na-30-dney']);
    expect(mismatch.extraInSitemap).toEqual(['/draft-page']);

    const robotsBody = await getRobotsTxt().text();
    const robotsAudit = auditRobotsTxt(robotsBody);
    expect(robotsAudit.ok).toBe(true);
    expect(robotsAudit.hasCleanParam).toBe(true);
    expect(robotsAudit.allowsDatasets).toBe(true);

    const missingDatasetsAudit = auditRobotsTxt('User-agent: *\nAllow: /\nDisallow: /api/\nClean-param: ysclid&utm&etext\nSitemap: https://opora-dolg.ru/sitemap.xml\n');
    expect(missingDatasetsAudit.ok).toBe(false);
    expect(missingDatasetsAudit.allowsDatasets).toBe(false);

    const queryAudit = auditQueryParamCanonicalization(paths);
    expect(queryAudit.ok).toBe(true);
  });

  it('builds wave and emptyShowcase slices in report', async () => {
    const inventory = buildUrlInventory([
      {
        canonicalPath: '/zaimy/na-30-dney',
        cluster: 'mfo_intent',
        wave: 'existing_55',
        publishedAt: null,
        contentHash: 'h1',
        activeOffersCount: 5,
        hasEmptyShowcase: false,
        inSitemap: true,
        declaredCanonical: 'https://opora-dolg.ru/zaimy/na-30-dney',
        httpStatus: 200,
        redirectChain: [],
        yandexInSearch: null,
        yandexExcludedReason: null,
        googleVerdict: null,
        googleCanonical: null,
        lastCrawlAt: null,
        impressions28d: null,
        clicks28d: null,
      },
      {
        canonicalPath: '/zaimy/nerezidentam',
        cluster: 'mfo_intent',
        wave: 'T5-18',
        publishedAt: null,
        contentHash: 'h2',
        activeOffersCount: 0,
        hasEmptyShowcase: true,
        inSitemap: true,
        declaredCanonical: 'https://opora-dolg.ru/zaimy/nerezidentam',
        httpStatus: 200,
        redirectChain: [],
        yandexInSearch: null,
        yandexExcludedReason: null,
        googleVerdict: null,
        googleCanonical: null,
        lastCrawlAt: null,
        impressions28d: null,
        clicks28d: null,
      },
    ]);

    const robotsBody = await getRobotsTxt().text();
    const report = buildCrawlAuditReport({
      inventory,
      sitemapPaths: ['/zaimy/na-30-dney', '/zaimy/nerezidentam'],
      robotsTxtBody: robotsBody,
      generatedAt: '2026-12-09T20:00:00.000Z',
    });

    expect(report.emptyShowcase.total).toBe(1);
    expect(report.waves.map((w) => w.wave)).toEqual(['existing_55', 'T5-18']);
    const md = formatCrawlAuditMarkdown(report);
    expect(md).toContain('existing_55');
    expect(md).toContain('T5-18');
    expect(md).toContain('Empty Showcase Pages (1)');
  });
});
