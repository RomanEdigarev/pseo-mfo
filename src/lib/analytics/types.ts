export type SearchEngine = 'google' | 'yandex';

export type SearchDailyRow = {
  date: string;
  engine: SearchEngine;
  canonicalPath: string;
  query: string | null;
  device: string;
  impressions: number;
  clicks: number;
  ctr: number;
  position: number;
};

export type IndexSnapshotRow = {
  checkedAt: string;
  engine: SearchEngine;
  canonicalPath: string;
  verdict: string;
  excludedReason: string | null;
  canonicalDeclared: string | null;
  canonicalSelected: string | null;
  lastCrawlAt: string | null;
};

export type MetrikaDailyRow = {
  date: string;
  canonicalPath: string;
  trafficSource: string;
  device: string;
  visits: number;
  users: number;
  offerClickReaches: number;
  bounceRate: number;
};

export type SyncSourceName = 'gsc' | 'yandex' | 'metrika' | 'affiliate';

export type SyncRunStatus = 'SUCCESS' | 'SKIPPED_NO_CREDENTIALS' | 'AUTH_ERROR' | 'SCHEMA_ERROR' | 'FAILED';

export function mergeSearchDailyRows(rows: readonly SearchDailyRow[]): SearchDailyRow[] {
  const byKey = new Map<string, SearchDailyRow & { weightedPosSum: number }>();

  for (const row of rows) {
    const key = `${row.date}|${row.engine}|${row.canonicalPath}|${row.query ?? '\u0000'}|${row.device}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...row,
        weightedPosSum: row.position * Math.max(1, row.impressions),
      });
    } else {
      existing.impressions += row.impressions;
      existing.clicks += row.clicks;
      existing.weightedPosSum += row.position * Math.max(1, row.impressions);
      const totalWeight = existing.impressions > 0 ? existing.impressions : 1;
      existing.position = Math.round((existing.weightedPosSum / totalWeight) * 100) / 100;
      existing.ctr = existing.impressions > 0 ? Math.round((existing.clicks / existing.impressions) * 10_000) / 10_000 : 0;
    }
  }

  return [...byKey.values()].map(({ date, engine, canonicalPath, query, device, impressions, clicks, ctr, position }) => ({
    date,
    engine,
    canonicalPath,
    query,
    device,
    impressions,
    clicks,
    ctr,
    position,
  }));
}
