import { describe, expect, it } from 'vitest';
import {
  buildUrlInventory,
  classifyIndexHealth,
  INDEX_HEALTH_STATUSES,
  isIndexablePseoPage,
  parseYandexExcludedReason,
  YANDEX_EXCLUDED_REASONS,
  type UrlInventoryInputItem,
} from '../url-inventory';

function makeBaseItem(overrides: Partial<UrlInventoryInputItem> = {}): UrlInventoryInputItem {
  return {
    canonicalPath: '/zaimy/na-30-dney',
    cluster: 'mfo_intent',
    wave: 'existing_55',
    publishedAt: '2026-12-01T00:00:00.000Z',
    contentHash: 'abc123',
    activeOffersCount: 5,
    hasEmptyShowcase: false,
    inSitemap: true,
    declaredCanonical: 'https://opora-dolg.ru/zaimy/na-30-dney',
    httpStatus: 200,
    redirectChain: [],
    robotsAllowed: true,
    yandexInSearch: true,
    yandexExcludedReason: null,
    googleVerdict: 'PASS',
    googleCanonical: 'https://opora-dolg.ru/zaimy/na-30-dney',
    googleExcludedReason: null,
    lastCrawlAt: '2026-12-08T10:00:00.000Z',
    impressions28d: 120,
    clicks28d: 14,
    apiError: false,
    ...overrides,
  };
}

describe('url-inventory classification', () => {
  it('covers all 8 deterministic indexHealthStatus values', () => {
    const statuses = new Set<string>();

    // 1. HEALTHY
    statuses.add(classifyIndexHealth(makeBaseItem()));

    // 2. NO_DEMAND_YET (indexed with real 0 impressions)
    statuses.add(classifyIndexHealth(makeBaseItem({ impressions28d: 0, clicks28d: 0 })));

    // 3. DISCOVERED_NOT_CRAWLED
    statuses.add(classifyIndexHealth(makeBaseItem({
      yandexInSearch: false,
      yandexExcludedReason: 'NOT_INDEXED',
      googleVerdict: 'NEUTRAL',
      googleExcludedReason: 'Discovered - currently not indexed',
      lastCrawlAt: null,
    })));

    // 4. CRAWLED_NOT_INDEXED
    statuses.add(classifyIndexHealth(makeBaseItem({
      yandexInSearch: false,
      yandexExcludedReason: 'NOT_INDEXED',
      googleVerdict: 'NEUTRAL',
      googleExcludedReason: 'Crawled - currently not indexed',
      lastCrawlAt: '2026-12-07T00:00:00.000Z',
    })));

    // 5. DUPLICATE_CANONICAL
    statuses.add(classifyIndexHealth(makeBaseItem({
      yandexInSearch: false,
      yandexExcludedReason: 'DUPLICATE',
    })));

    // 6. LOW_QUALITY_SIGNAL
    statuses.add(classifyIndexHealth(makeBaseItem({
      yandexInSearch: false,
      yandexExcludedReason: 'LOW_QUALITY',
    })));

    // 7. TECHNICAL_BLOCK (301 redirect in sitemap)
    statuses.add(classifyIndexHealth(makeBaseItem({
      httpStatus: 301,
      redirectChain: ['/zaimy/na-30-dney', '/zaimy/30-dney'],
    })));

    // 8. UNKNOWN (API failure or missing engine data)
    statuses.add(classifyIndexHealth(makeBaseItem({
      yandexInSearch: null,
      googleVerdict: null,
      impressions28d: null,
      clicks28d: null,
      apiError: true,
    })));

    expect([...statuses].sort()).toEqual([...INDEX_HEALTH_STATUSES].sort());
  });

  it('always returns UNKNOWN on API failure or missing API data without coercing to 0 or not indexed', () => {
    const items = buildUrlInventory([
      makeBaseItem({
        yandexInSearch: null,
        googleVerdict: null,
        impressions28d: null,
        clicks28d: null,
        apiError: true,
      }),
    ]);

    expect(items).toHaveLength(1);
    expect(items[0]?.indexHealthStatus).toBe('UNKNOWN');
    expect(items[0]?.impressions28d).toBeNull();
    expect(items[0]?.clicks28d).toBeNull();
    expect(items[0]?.yandexInSearch).toBeNull();
  });

  it('blocks HEALTHY when URL is missing from sitemap, has 301, or robots mismatch', () => {
    expect(classifyIndexHealth(makeBaseItem({ inSitemap: false }))).toBe('TECHNICAL_BLOCK');
    expect(classifyIndexHealth(makeBaseItem({ httpStatus: 301 }))).toBe('TECHNICAL_BLOCK');
    expect(classifyIndexHealth(makeBaseItem({ robotsAllowed: false }))).toBe('TECHNICAL_BLOCK');
  });

  it('detects DUPLICATE_CANONICAL when declaredCanonical or googleCanonical differs', () => {
    expect(classifyIndexHealth(makeBaseItem({
      googleCanonical: 'https://opora-dolg.ru/zaimy/other-slug',
    }))).toBe('DUPLICATE_CANONICAL');
  });

  it('recognizes all 14 Yandex Webmaster excluded reason codes', () => {
    expect(YANDEX_EXCLUDED_REASONS).toHaveLength(14);
    for (const reason of YANDEX_EXCLUDED_REASONS) {
      expect(parseYandexExcludedReason(reason)).toBe(reason);
    }
    expect(parseYandexExcludedReason('UNKNOWN_CODE')).toBeNull();
  });

  it('marks bfl_city non-indexable only when activeOffersCount is 0 and restores indexability once offers exist', () => {
    expect(isIndexablePseoPage('bfl_city', 0)).toBe(false);
    expect(isIndexablePseoPage('bfl_city', 1)).toBe(true);
    expect(isIndexablePseoPage('mfo_intent', 0)).toBe(true);
    expect(isIndexablePseoPage('scenario', 0)).toBe(true);
    expect(isIndexablePseoPage('calculator', 0)).toBe(true);
  });
});
