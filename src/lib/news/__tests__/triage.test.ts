import { describe, expect, it } from 'vitest';
import { blockedBrandExamples } from '@/lib/__tests__/fixtures/blocked-brand-examples';
import { OFFICIAL_FEED_FIXTURES } from '../__fixtures__/official-feeds';
import { triageRawNewsItem } from '../triage';

describe('news triage engine', () => {
  it('queues high-signal regulatory news and skips commemorative coin noise', () => {
    const antifraud = triageRawNewsItem(OFFICIAL_FEED_FIXTURES[0]!);
    expect(antifraud.status).toBe('queued');
    expect(antifraud.category).toBe('bki');
    expect(antifraud.score).toBeGreaterThanOrEqual(30);
    expect(antifraud.matchedMetadata.evidenceFactIds).toContain('law_161fz_fincert_fields');
    expect(antifraud.matchedMetadata.toolPaths.length).toBeGreaterThan(0);

    const law545 = triageRawNewsItem(OFFICIAL_FEED_FIXTURES[2]!);
    expect(law545.status).toBe('queued');
    expect(law545.documentNumber).toBe('545-ФЗ');
    expect(law545.matchedMetadata.evidenceFactIds).toContain('law_545fz_cap_100');

    const coinNoise = triageRawNewsItem(OFFICIAL_FEED_FIXTURES[3]!);
    expect(coinNoise.status).toBe('skipped_low_score');
  });

  it('rejects any raw news item mentioning blocked employer brands', () => {
    const blocked = blockedBrandExamples[0] ?? 'blocked';
    const result = triageRawNewsItem({
      externalUrl: 'https://www.cbr.ru/press/event/?id=999',
      titleRaw: `Банк России обновил правила МФО для ${blocked}`,
      summaryRaw: 'Новые требования 353-ФЗ и 545-ФЗ для микрозаймов.',
      bodyRaw: 'Подробности изменений.',
    });
    expect(result.status).toBe('rejected_firewall');
  });

  it('deduplicates cross-source items by URL, title similarity, or same law + topic overlap', () => {
    const first = OFFICIAL_FEED_FIXTURES[0]!;
    const dupUrl = triageRawNewsItem(first, [
      {
        externalUrl: first.externalUrl,
        titleRaw: 'Другой заголовок',
        documentNumber: null,
      },
    ]);
    expect(dupUrl.status).toBe('skipped_duplicate');

    const dupTitle = triageRawNewsItem(
      {
        externalUrl: 'http://publication.pravo.gov.ru/document/999',
        titleRaw: 'ЦБ подготовил новый порядок антифрод-обмена для банков и МФО',
        summaryRaw: first.summaryRaw,
        bodyRaw: first.bodyRaw,
      },
      [
        {
          externalUrl: first.externalUrl,
          titleRaw: first.titleRaw,
          documentNumber: '161-ФЗ',
        },
      ],
    );
    expect(dupTitle.status).toBe('skipped_duplicate');
  });
});
