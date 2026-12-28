import { z } from 'zod';
import { normalizeCanonicalPath } from './canonical-url';
import { AnalyticsHttpError, type AnalyticsHttpClient } from './http-client';
import { mergeSearchDailyRows, type IndexSnapshotRow, type SearchDailyRow } from './types';

const WEBMASTER_QUERY_LIMIT = 500;
const WEBMASTER_SAMPLES_LIMIT = 100;
const RETENTION_WINDOW_WARNING_DAYS = 12;
export const SITE_WIDE_CANONICAL_PATH = '__SITE_WIDE__';

const indicatorStatSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  value: z.number().nonnegative(),
});

const queryAnalyticsItemSchema = z.object({
  text_indicator: z.object({
    type: z.enum(['URL', 'QUERY']),
    value: z.string(),
  }),
  statistics: z.array(
    z.object({
      field: z.string().min(1),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
      value: z.number().nonnegative().nullish(),
      points: z.array(indicatorStatSchema).nullish(),
    }),
  ),
});

const queryAnalyticsResponseSchema = z.object({
  text_indicator_to_statistics: z.array(queryAnalyticsItemSchema).nullish(),
});

const samplesResponseSchema = z.object({
  count: z.number().int().nonnegative().nullish(),
  samples: z
    .array(
      z.object({
        url: z.string(),
        last_access: z.string().nullish(),
        title: z.string().nullish(),
        excluded_url_status: z.string().nullish(),
        event: z.string().nullish(),
        event_date: z.string().nullish(),
      }),
    )
    .nullish(),
});

const diagnosticsResponseSchema = z.object({
  problems: z.record(z.unknown()).nullish(),
});

const sitemapsResponseSchema = z.object({
  sitemaps: z
    .array(
      z.object({
        sitemap_id: z.string(),
        sitemap_url: z.string(),
        urls_count: z.number().int().nonnegative().nullish(),
      }),
    )
    .nullish(),
});

export function checkYandexRetentionGap(lastRunAt?: Date | string | null, now = new Date()): string | null {
  if (!lastRunAt) return null;
  const previous = lastRunAt instanceof Date ? lastRunAt : new Date(lastRunAt);
  if (Number.isNaN(previous.getTime())) return null;
  const diffDays = (now.getTime() - previous.getTime()) / 86_400_000;
  if (diffDays > RETENTION_WINDOW_WARNING_DAYS) {
    return `RETENTION_GAP_WARNING: ${diffDays.toFixed(1)} days elapsed since last Yandex Webmaster run (API retention window is 14 days)`;
  }
  return null;
}

function aggregateItemByDate(
  item: z.infer<typeof queryAnalyticsItemSchema>,
  fallbackDate: string,
): Array<{ date: string; impressions: number; clicks: number; ctr: number; position: number }> {
  const byDate = new Map<string, { impressions: number; clicks: number; ctr: number; position: number }>();

  for (const stat of item.statistics) {
    const points = stat.points && stat.points.length > 0
      ? stat.points
      : stat.date != null && stat.value != null
        ? [{ date: stat.date, value: stat.value }]
        : stat.value != null
          ? [{ date: fallbackDate, value: stat.value }]
          : [];

    for (const point of points) {
      const current = byDate.get(point.date) ?? { impressions: 0, clicks: 0, ctr: 0, position: 0 };
      if (stat.field === 'IMPRESSIONS') current.impressions = Math.round(point.value);
      if (stat.field === 'CLICKS') current.clicks = Math.round(point.value);
      if (stat.field === 'CTR') current.ctr = point.value;
      if (stat.field === 'POSITION') current.position = point.value;
      byDate.set(point.date, current);
    }
  }

  return [...byDate.entries()].map(([date, values]) => ({ date, ...values }));
}

export async function fetchYandexQueryAnalytics(
  client: AnalyticsHttpClient,
  options: {
    token: string;
    userId: string;
    hostId: string;
    dateFrom: string;
    dateTo: string;
    lastRunAt?: Date | string | null;
    now?: Date;
  },
): Promise<{ rows: SearchDailyRow[]; warning: string | null }> {
  const warning = checkYandexRetentionGap(options.lastRunAt, options.now);
  const endpoint = `https://api.webmaster.yandex.net/v4/user/${encodeURIComponent(options.userId)}/hosts/${encodeURIComponent(options.hostId)}/query-analytics/list`;

  const rows: SearchDailyRow[] = [];

  for (const textIndicator of ['URL', 'QUERY'] as const) {
    let offset = 0;
    while (true) {
      const response = await client.requestJson(
        endpoint,
        {
          method: 'POST',
          headers: {
            Authorization: `OAuth ${options.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            offset,
            limit: WEBMASTER_QUERY_LIMIT,
            device_type_indicator: 'ALL',
            text_indicator: textIndicator,
            search_location: 'WEB_LOCATION',
            date_from: options.dateFrom,
            date_to: options.dateTo,
          }),
        },
        queryAnalyticsResponseSchema,
      );

      const items = response.text_indicator_to_statistics ?? [];
      for (const item of items) {
        const daily = aggregateItemByDate(item, options.dateTo);
        for (const metrics of daily) {
          rows.push({
            engine: 'yandex',
            canonicalPath: textIndicator === 'URL' ? normalizeCanonicalPath(item.text_indicator.value) : SITE_WIDE_CANONICAL_PATH,
            query: textIndicator === 'QUERY' ? item.text_indicator.value : null,
            device: 'ALL',
            ...metrics,
          });
        }
      }

      if (items.length < WEBMASTER_QUERY_LIMIT) break;
      offset += WEBMASTER_QUERY_LIMIT;
    }
  }

  return { rows: mergeSearchDailyRows(rows), warning };
}

function parseEventTimestampMs(raw: string | null | undefined): number {
  if (!raw) return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

export async function fetchYandexIndexSamples(
  client: AnalyticsHttpClient,
  options: {
    token: string;
    userId: string;
    hostId: string;
    checkedAt?: string;
  },
): Promise<{
  snapshots: IndexSnapshotRow[];
  diagnosticsProblemCount: number;
  sitemapsCount: number;
}> {
  const baseUrl = `https://api.webmaster.yandex.net/v4/user/${encodeURIComponent(options.userId)}/hosts/${encodeURIComponent(options.hostId)}`;
  const headers = { Authorization: `OAuth ${options.token}` };
  const checkedAt = options.checkedAt ?? new Date().toISOString();

  const inSearchByPath = new Map<string, { lastAccess: string | null }>();
  const latestEventByPath = new Map<
    string,
    {
      verdict: string;
      excludedReason: string | null;
      lastCrawlAt: string | null;
      timestampMs: number;
    }
  >();

  for (const kind of ['in-search', 'events'] as const) {
    let offset = 0;
    while (true) {
      const url = `${baseUrl}/search-urls/${kind}/samples?offset=${offset}&limit=${WEBMASTER_SAMPLES_LIMIT}`;
      let response: z.infer<typeof samplesResponseSchema>;
      try {
        response = await client.requestJson(url, { method: 'GET', headers }, samplesResponseSchema);
      } catch (error) {
        // Fresh sites in Yandex Webmaster return 404 HOST_NOT_LOADED until samples are populated.
        if (error instanceof AnalyticsHttpError && error.status === 404) {
          break;
        }
        throw error;
      }

      const samples = response.samples ?? [];
      for (const sample of samples) {
        const canonicalPath = normalizeCanonicalPath(sample.url);
        if (kind === 'in-search') {
          if (!inSearchByPath.has(canonicalPath)) {
            inSearchByPath.set(canonicalPath, {
              lastAccess: sample.last_access ?? null,
            });
          }
          continue;
        }

        const timestampMs = parseEventTimestampMs(sample.event_date ?? sample.last_access);
        const existing = latestEventByPath.get(canonicalPath);
        // API returns events newest-first; replace only when a strictly newer timestamp arrives,
        // preserving the first event on equal timestamps and never carrying over stale excludedReason.
        if (!existing || timestampMs > existing.timestampMs) {
          latestEventByPath.set(canonicalPath, {
            verdict: sample.event ?? sample.excluded_url_status ?? 'EVENT',
            excludedReason: sample.excluded_url_status ?? null,
            lastCrawlAt: sample.last_access ?? sample.event_date ?? null,
            timestampMs,
          });
        }
      }

      if (samples.length < WEBMASTER_SAMPLES_LIMIT) break;
      offset += WEBMASTER_SAMPLES_LIMIT;
    }
  }

  const allPaths = new Set<string>([...inSearchByPath.keys(), ...latestEventByPath.keys()]);
  const snapshots: IndexSnapshotRow[] = [];
  for (const canonicalPath of allPaths) {
    const inSearch = inSearchByPath.get(canonicalPath);
    const latestEvent = latestEventByPath.get(canonicalPath);
    if (inSearch) {
      snapshots.push({
        checkedAt,
        engine: 'yandex',
        canonicalPath,
        verdict: 'IN_SEARCH',
        excludedReason: null,
        canonicalDeclared: null,
        canonicalSelected: null,
        lastCrawlAt: inSearch.lastAccess ?? latestEvent?.lastCrawlAt ?? null,
      });
    } else if (latestEvent) {
      snapshots.push({
        checkedAt,
        engine: 'yandex',
        canonicalPath,
        verdict: latestEvent.verdict,
        excludedReason: latestEvent.excludedReason,
        canonicalDeclared: null,
        canonicalSelected: null,
        lastCrawlAt: latestEvent.lastCrawlAt,
      });
    }
  }

  const diagnostics = await client.requestJson(`${baseUrl}/diagnostics/`, { method: 'GET', headers }, diagnosticsResponseSchema);
  const sitemaps = await client.requestJson(`${baseUrl}/sitemaps/`, { method: 'GET', headers }, sitemapsResponseSchema);

  return {
    snapshots,
    diagnosticsProblemCount: Object.keys(diagnostics.problems ?? {}).length,
    sitemapsCount: (sitemaps.sitemaps ?? []).length,
  };
}
