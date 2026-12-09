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
