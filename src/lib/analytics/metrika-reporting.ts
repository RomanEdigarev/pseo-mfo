import { z } from 'zod';
import { normalizeCanonicalPath } from './canonical-url';
import type { AnalyticsHttpClient } from './http-client';
import type { MetrikaDailyRow } from './types';

const metrikaRowSchema = z.object({
  dimensions: z
    .array(
      z.object({
        name: z.string().nullable().optional(),
        id: z.string().nullable().optional(),
      }),
    )
    .min(4),
  metrics: z.array(z.number().nonnegative()).min(6),
});

const metrikaResponseSchema = z.object({
  data: z.array(metrikaRowSchema).optional().default([]),
  total_rows: z.number().int().nonnegative().optional(),
});

async function fetchMetrikaSlice(
  client: AnalyticsHttpClient,
  options: {
    token: string;
    counterId: number;
    offerClickGoalId: number;
    date1: string;
    date2: string;
    filters?: string;
    forcedTrafficSource?: string;
  },
): Promise<MetrikaDailyRow[]> {
  const dimensions = 'ym:s:date,ym:s:startURL,ym:s:lastsignTrafficSource,ym:s:deviceCategory';
  const metrics = [
    'ym:s:visits',
    'ym:s:users',
    'ym:s:bounceRate',
    'ym:s:pageDepth',
    'ym:s:avgVisitDurationSeconds',
    `ym:s:goal${options.offerClickGoalId}reaches`,
  ].join(',');

  const rows: MetrikaDailyRow[] = [];
  let offset = 1;
  const limit = 1000;

  while (true) {
    const params = new URLSearchParams({
      ids: String(options.counterId),
      date1: options.date1,
      date2: options.date2,
      dimensions,
      metrics,
      limit: String(limit),
      offset: String(offset),
      accuracy: 'full',
    });
    if (options.filters) {
      params.set('filters', options.filters);
    }

    const url = `https://api-metrika.yandex.net/stat/v1/data?${params.toString()}`;
    const response = await client.requestJson(
      url,
      {
        method: 'GET',
        headers: {
          Authorization: `OAuth ${options.token}`,
        },
      },
      metrikaResponseSchema,
    );

    const items = response.data ?? [];
    for (const item of items) {
      const date = item.dimensions[0]?.name ?? options.date1;
      const startUrl = item.dimensions[1]?.name ?? '/';
      const source = options.forcedTrafficSource ?? (item.dimensions[2]?.id || item.dimensions[2]?.name || 'unknown');
      const device = (item.dimensions[3]?.id || item.dimensions[3]?.name || 'unknown').toLowerCase();

      rows.push({
        date,
        canonicalPath: normalizeCanonicalPath(startUrl),
        trafficSource: source,
        device,
        visits: Math.round(item.metrics[0] ?? 0),
        users: Math.round(item.metrics[1] ?? 0),
        bounceRate: item.metrics[2] ?? 0,
        offerClickReaches: Math.round(item.metrics[5] ?? 0),
      });
    }

    if (items.length < limit) break;
    offset += limit;
  }

  return rows;
}

export async function fetchMetrikaDaily(
  client: AnalyticsHttpClient,
  options: {
    token: string;
    counterId: number;
    offerClickGoalId: number;
    date1: string;
    date2: string;
  },
): Promise<{
  organicRows: MetrikaDailyRow[];
  summaryRows: MetrikaDailyRow[];
  combinedRows: MetrikaDailyRow[];
}> {
  const organicRows = await fetchMetrikaSlice(client, {
    ...options,
    filters: "ym:s:lastsignTrafficSource=='organic'",
    forcedTrafficSource: 'organic',
  });

  const summaryRows = await fetchMetrikaSlice(client, options);

  const merged = new Map<string, MetrikaDailyRow>();
  for (const row of [...summaryRows, ...organicRows]) {
    const key = `${row.date}|${row.canonicalPath}|${row.trafficSource}|${row.device}`;
    merged.set(key, row);
  }

  return {
    organicRows,
    summaryRows,
    combinedRows: [...merged.values()],
  };
}
