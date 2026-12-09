import { describe, expect, it } from 'vitest';
import { evaluateRefreshQueue } from '../../../../scripts/seo/check-freshness';
import { loadPreviewMetadataItems, validateMetadataBatch } from '../../../../scripts/seo/check-metadata';

describe('check-freshness and check-metadata', () => {
  it('returns 0 diff and does not change lastmod on repeat run with unchanged inputs', () => {
    const input = {
      offers: [
        { slug: 'offer-a', termsVerifiedAt: '2026-12-01', officialTermsUrl: 'https://example.ru/terms' },
        { slug: 'offer-stale', termsVerifiedAt: '2026-10-01', officialTermsUrl: 'https://example.ru/old' },
      ],
      urlCheckResults: new Map<string, number | 'timeout' | 'error'>([
        ['offer-a', 200],
        ['offer-stale', 404],
      ]),
      trafficComparisons: [
        { canonicalPath: '/zaimy/na-30-dney', curr28dImpressions: 50, prev28dImpressions: 100 },
      ],
      uncoveredQueries: [
        { canonicalPath: '/zaimy/na-30-dney', query: 'займ 30 дней без звонков', impressions: 80, coveredInFaqOrH1: false },
      ],
      now: new Date('2026-12-09T00:00:00.000Z'),
    };

    const first = evaluateRefreshQueue(input);
    expect(first.items.map((i) => i.trigger)).toEqual(
      expect.arrayContaining(['STALE_TERMS', 'BROKEN_TERMS_URL', 'TRAFFIC_DECAY', 'UNCOVERED_QUERY']),
    );
    expect(first.requiresHumanApproval).toBe(true);

    const repeat = evaluateRefreshQueue({ ...input, previousStateHash: first.stateHash });
    expect(repeat.diffCount).toBe(0);
    expect(repeat.lastmodChanged).toBe(false);
  });

  it('fails metadata QA on duplicate title or 100% approval claim, and passes all 180 preview pages', () => {
    const bad = validateMetadataBatch([
      {
        slug: 'page-1',
        title: 'Займ онлайн на карту без отказа — 100% одобрение',
        description: 'Сравните предложения МФО на карту онлайн с быстрым решением и проверкой условий по 353-ФЗ.',
      },
      {
        slug: 'page-2',
        title: 'Займ онлайн на карту без отказа — 100% одобрение',
        description: 'Уникальное описание для второй страницы с достаточной длиной для прохождения проверки метаданных.',
      },
    ]);

    expect(bad.ok).toBe(false);
    expect(bad.errors.some((e) => e.includes('duplicate title'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('38-FZ promise'))).toBe(true);

    const cyrillicBad = validateMetadataBatch([
      {
        slug: 'page-best',
        title: 'Лучший заём на карту онлайн — подайте заявку сейчас',
        description: 'Оформление гарантированно и быстро с проверкой условий по 353-ФЗ для всех заёмщиков.',
      },
    ]);
    expect(cyrillicBad.ok).toBe(false);
    expect(cyrillicBad.errors.some((e) => e.includes('38-FZ promise'))).toBe(true);

    const previewItems = loadPreviewMetadataItems();
    expect(previewItems).toHaveLength(180);
    const previewQa = validateMetadataBatch(previewItems);
    expect(previewQa.ok).toBe(true);
    expect(previewQa.errors).toEqual([]);
  });
});
