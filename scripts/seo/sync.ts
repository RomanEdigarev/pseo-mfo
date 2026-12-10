import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { eq } from 'drizzle-orm';
import { seoIndexSnapshots } from '@/db/schema';
import {
  buildAffiliateAttribution,
  type AffiliateAttributionReport,
  type AttributionClickInput,
  type AttributionPostbackInput,
} from '@/lib/analytics/affiliate-attribution';
import { computeGscWindow, fetchGscSearchAnalytics, fetchGscUrlInspection, resolveGscAccessToken } from '@/lib/analytics/gsc';
import { AnalyticsAuthError, AnalyticsHttpClient, AnalyticsSchemaError, type FetchFn } from '@/lib/analytics/http-client';
import { fetchMetrikaDaily } from '@/lib/analytics/metrika-reporting';
import type { IndexSnapshotRow, MetrikaDailyRow, SearchDailyRow, SyncRunStatus, SyncSourceName } from '@/lib/analytics/types';
import {
  getLastSyncWatermark,
  loadAffiliateDataFromDb,
  recordSyncRun,
  upsertIndexSnapshots,
  upsertMetrikaDailyRows,
  upsertSearchDailyRows,
} from '@/lib/analytics/warehouse-store';
import { fetchYandexIndexSamples, fetchYandexQueryAnalytics } from '@/lib/analytics/yandex-webmaster';
import { getSeoAnalyticsConfig, getSiteOrigin, hasDatabaseUrl, type SeoAnalyticsConfig } from '@/lib/env';
import { getAllSitemapPaths } from '@/lib/pseo/sitemap';

const ALL_SOURCES: readonly SyncSourceName[] = ['gsc', 'yandex', 'metrika', 'affiliate'];

export type SyncCliArgs = {
  sources: SyncSourceName[];
  from: string;
  to: string;
  dryRun: boolean;
  fixtures: boolean;
  reportOut: string | null;
};

function defaultDateRange(): { from: string; to: string } {
  const now = new Date();
  const to = new Date(now);
  to.setUTCDate(to.getUTCDate() - 1);
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - 6);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

export function parseSyncArgs(argv: readonly string[]): SyncCliArgs {
  const defaults = defaultDateRange();
  let sources: SyncSourceName[] = [...ALL_SOURCES];
  let from = defaults.from;
  let to = defaults.to;
  let dryRun = false;
  let fixtures = false;
  let reportOut: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--fixtures') {
      fixtures = true;
    } else if (arg === '--sources') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--sources requires a comma-separated list');
      const parsed = value.split(',').map((s) => s.trim()).filter(Boolean) as SyncSourceName[];
      for (const s of parsed) {
        if (!ALL_SOURCES.includes(s)) throw new Error(`Unknown source: ${s}`);
      }
      sources = parsed;
      i += 1;
    } else if (arg === '--from') {
      const value = argv[i + 1];
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('--from requires YYYY-MM-DD');
      from = value;
      i += 1;
    } else if (arg === '--to') {
      const value = argv[i + 1];
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('--to requires YYYY-MM-DD');
      to = value;
      i += 1;
    } else if (arg === '--report-out') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--report-out requires a file path');
      reportOut = value;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { sources, from, to, dryRun, fixtures, reportOut };
}

export type SourceExecutionResult = {
  source: SyncSourceName;
  status: SyncRunStatus;
  rowsFetched: number;
  rowsUpserted: number;
  warning: string | null;
  error: string | null;
};

export type SeoSyncReport = {
  generatedAt: string;
  dryRun: boolean;
  from: string;
  to: string;
  sources: SourceExecutionResult[];
  searchDailyCount: number;
  indexSnapshotCount: number;
  metrikaDailyCount: number;
  attribution: AffiliateAttributionReport | null;
};

function createFixtureFetch(rootDir: string): FetchFn {
  const gscFixture = JSON.parse(readFileSync(path.join(rootDir, 'src/lib/analytics/__fixtures__/gsc.json'), 'utf8')) as {
    pageTotals: { rows: unknown[] };
    queries: { rows: unknown[] };
    inspection: unknown;
  };
  const yandexFixture = JSON.parse(readFileSync(path.join(rootDir, 'src/lib/analytics/__fixtures__/yandex-webmaster.json'), 'utf8')) as {
    urlAnalytics: unknown;
    queryAnalytics: unknown;
    inSearchSamples: unknown;
    eventsSamples: unknown;
    diagnostics: unknown;
    sitemaps: unknown;
  };
  const metrikaFixture = JSON.parse(readFileSync(path.join(rootDir, 'src/lib/analytics/__fixtures__/metrika.json'), 'utf8')) as {
    organic: unknown;
    summary: unknown;
  };

  return async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const jsonResponse = (data: unknown) =>
      new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });

    if (url.includes('googleapis.com/webmasters/v3')) {
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as { dimensions?: string[] }) : {};
      if (body.dimensions?.includes('query')) return jsonResponse(gscFixture.queries);
      return jsonResponse(gscFixture.pageTotals);
    }
    if (url.includes('searchconsole.googleapis.com/v1/urlInspection')) {
      return jsonResponse(gscFixture.inspection);
    }
    if (url.includes('api.webmaster.yandex.net') && url.includes('query-analytics/list')) {
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as { text_indicator?: string }) : {};
      return jsonResponse(body.text_indicator === 'QUERY' ? yandexFixture.queryAnalytics : yandexFixture.urlAnalytics);
    }
    if (url.includes('search-urls/in-search/samples')) return jsonResponse(yandexFixture.inSearchSamples);
    if (url.includes('search-urls/events/samples')) return jsonResponse(yandexFixture.eventsSamples);
    if (url.includes('/diagnostics/')) return jsonResponse(yandexFixture.diagnostics);
    if (url.includes('/sitemaps/')) return jsonResponse(yandexFixture.sitemaps);
    if (url.includes('api-metrika.yandex.net/stat/v1/data')) {
      return jsonResponse(url.includes('filters=') ? metrikaFixture.organic : metrikaFixture.summary);
    }
    return new Response('Not Found', { status: 404 });
  };
}

export function renderBaselineMarkdown(report: SeoSyncReport): string {
  const lines: string[] = [
    '# SEO & Revenue Baseline Report',
    '',
    `- **Generated at (UTC):** ${report.generatedAt}`,
    `- **Window:** ${report.from} .. ${report.to}`,
    `- **Mode:** ${report.dryRun ? 'dry-run (no DB writes)' : 'execute'}`,
    '',
    '## Sync Sources',
    '',
    '| Source | Status | Fetched | Upserted | Warning / Error |',
    '| --- | --- | ---: | ---: | --- |',
    ...report.sources.map(
      (s) => `| ${s.source} | ${s.status} | ${s.rowsFetched} | ${s.rowsUpserted} | ${s.warning ?? s.error ?? '—'} |`,
    ),
    '',
    '## Warehouse Summary',
    '',
    `- \`seo_search_daily\` rows: **${report.searchDailyCount}**`,
    `- \`seo_index_snapshots\` rows: **${report.indexSnapshotCount}**`,
    `- \`seo_metrika_daily\` rows: **${report.metrikaDailyCount}**`,
  ];

  if (report.attribution) {
    const t = report.attribution.totals;
    lines.push(
      '',
      '## Affiliate & Revenue Attribution',
      '',
      `- Outbound clicks: **${t.outboundClicks}** (unique sessions: **${t.uniqueOutboundSessions}**)`,
      `- Metrika organic visits: **${t.metrikaVisits}** (outboundRate: **${t.outboundRate ?? 'n/a'}**)`,
      `- Approved: **${t.approvedCount}** (${t.approvedRevenueRub} ₽) · Paid: **${t.paidRevenueRub} ₽** · Pending: **${t.pendingCount}** (${t.pendingRevenueRub} ₽)`,
      `- Approved revenue / session: **${t.approvedRevenuePerSession ?? 'n/a'} ₽** · Paid revenue / session: **${t.paidRevenuePerSession ?? 'n/a'} ₽**`,
      `- Hold median (days): **${t.holdDaysMedian ?? 'n/a'}** · Rejection rate: **${t.rejectionRate}** · Confidence: **${t.confidence}**`,
      `- Unmatched postbacks queue: **${report.attribution.unmatchedReconciliationQueue.length}**`,
    );
  }

  return `${lines.join('\n')}\n`;
}

export async function runSeoSync(
  args: SyncCliArgs,
  deps: {
    config?: SeoAnalyticsConfig;
    fetchFn?: FetchFn;
    rootDir?: string;
    dbAvailable?: boolean;
  } = {},
): Promise<SeoSyncReport> {
  const rootDir = deps.rootDir ?? process.cwd();
  const dbAvailable = deps.dbAvailable ?? hasDatabaseUrl();
  const config = deps.config ?? getSeoAnalyticsConfig();
  const fixtureFetch = args.fixtures ? createFixtureFetch(rootDir) : deps.fetchFn;

  const effectiveConfig: SeoAnalyticsConfig = args.fixtures
    ? {
        gsc: config.gsc ?? { mode: 'access_token', siteUrl: 'https://opora-dolg.ru/', accessToken: 'fixture-gsc-token' },
        yandexWebmaster: config.yandexWebmaster ?? {
          token: 'fixture-wm-token',
          userId: '1001',
          hostId: 'https:opora-dolg.ru:443',
        },
        metrika: config.metrika ?? { token: 'fixture-metrika-token', counterId: 105411145, offerClickGoalId: 1 },
      }
    : config;

  const searchRows: SearchDailyRow[] = [];
  const snapshotRows: IndexSnapshotRow[] = [];
  const metrikaRows: MetrikaDailyRow[] = [];
  const sourceResults: SourceExecutionResult[] = [];
  let attribution: AffiliateAttributionReport | null = null;

  for (const source of args.sources) {
    const startedAt = new Date();
    const runId = `${source}-${startedAt.toISOString()}-${randomUUID().slice(0, 8)}`;

    if (source === 'gsc') {
      if (!effectiveConfig.gsc) {
        sourceResults.push({ source, status: 'SKIPPED_NO_CREDENTIALS', rowsFetched: 0, rowsUpserted: 0, warning: null, error: null });
        continue;
      }
      try {
        const { accessToken, secrets } = await resolveGscAccessToken(effectiveConfig.gsc, { fetchFn: fixtureFetch });
        const client = new AnalyticsHttpClient({
          source: 'gsc',
          fetchFn: fixtureFetch,
          minIntervalMs: args.fixtures ? 0 : 120,
          secrets,
        });
        const watermark = !args.dryRun && dbAvailable ? (await getLastSyncWatermark('gsc')).watermarkDate : null;
        const window = computeGscWindow({ watermarkDate: watermark, from: args.from, to: args.to });
        const rows = await fetchGscSearchAnalytics(client, {
          siteUrl: effectiveConfig.gsc.siteUrl,
          accessToken,
          ...window,
        });
        const basePaths = new Set(rows.filter((r) => r.query === null).map((r) => r.canonicalPath));
        if (dbAvailable && !args.fixtures) {
          const { db } = await import('@/db');
          const [sitemapPaths, googleSnaps] = await Promise.all([
            getAllSitemapPaths(),
            db
              .select({
                canonicalPath: seoIndexSnapshots.canonicalPath,
                checkedAt: seoIndexSnapshots.checkedAt,
              })
              .from(seoIndexSnapshots)
              .where(eq(seoIndexSnapshots.engine, 'google')),
          ]);
          const latestCheckedByPath = new Map<string, number>();
          for (const snap of googleSnaps) {
            const ts = snap.checkedAt.getTime();
            const prev = latestCheckedByPath.get(snap.canonicalPath) ?? 0;
            if (ts > prev) latestCheckedByPath.set(snap.canonicalPath, ts);
          }
          const sevenDaysAgoMs = Date.now() - 7 * 86_400_000;
          const staleOrMissing = sitemapPaths
            .filter((p) => !basePaths.has(p) && (latestCheckedByPath.get(p) ?? 0) < sevenDaysAgoMs)
            .sort((a, b) => (latestCheckedByPath.get(a) ?? 0) - (latestCheckedByPath.get(b) ?? 0))
            .slice(0, 40);
          for (const p of staleOrMissing) basePaths.add(p);
        }
        const siteOrigin = getSiteOrigin();
        const inspectionUrls = [...basePaths].map((p) => `${siteOrigin}${p}`);
        const snapshots = await fetchGscUrlInspection(client, inspectionUrls, {
          siteUrl: effectiveConfig.gsc.siteUrl,
          accessToken,
        });

        let upserted = 0;
        if (!args.dryRun && dbAvailable) {
          upserted += await upsertSearchDailyRows(rows);
          upserted += await upsertIndexSnapshots(snapshots);
          await recordSyncRun({
            runId,
            source,
            status: 'SUCCESS',
            watermarkDate: window.endDate,
            rowsUpserted: upserted,
            startedAt,
            finishedAt: new Date(),
          });
        }
        searchRows.push(...rows);
        snapshotRows.push(...snapshots);
        sourceResults.push({
          source,
          status: 'SUCCESS',
          rowsFetched: rows.length + snapshots.length,
          rowsUpserted: upserted,
          warning: null,
          error: null,
        });
      } catch (err) {
        const status: SyncRunStatus =
          err instanceof AnalyticsAuthError ? 'AUTH_ERROR' : err instanceof AnalyticsSchemaError ? 'SCHEMA_ERROR' : 'FAILED';
        const message = err instanceof Error ? err.message : String(err);
        if (!args.dryRun && dbAvailable) {
          await recordSyncRun({
            runId,
            source,
            status,
            rowsUpserted: 0,
            errorCode: status,
            startedAt,
            finishedAt: new Date(),
          });
        }
        sourceResults.push({ source, status, rowsFetched: 0, rowsUpserted: 0, warning: null, error: message });
      }
    }

    if (source === 'yandex') {
      if (!effectiveConfig.yandexWebmaster) {
        sourceResults.push({ source, status: 'SKIPPED_NO_CREDENTIALS', rowsFetched: 0, rowsUpserted: 0, warning: null, error: null });
        continue;
      }
      try {
        const client = new AnalyticsHttpClient({
          source: 'yandex',
          fetchFn: fixtureFetch,
          minIntervalMs: args.fixtures ? 0 : 250,
          secrets: [effectiveConfig.yandexWebmaster.token],
        });
        const prev = !args.dryRun && dbAvailable ? await getLastSyncWatermark('yandex') : { startedAt: null };
        const { rows, warning } = await fetchYandexQueryAnalytics(client, {
          ...effectiveConfig.yandexWebmaster,
          dateFrom: args.from,
          dateTo: args.to,
          lastRunAt: prev.startedAt,
        });
        const { snapshots } = await fetchYandexIndexSamples(client, effectiveConfig.yandexWebmaster);

        let upserted = 0;
        if (!args.dryRun && dbAvailable) {
          upserted += await upsertSearchDailyRows(rows);
          upserted += await upsertIndexSnapshots(snapshots);
          await recordSyncRun({
            runId,
            source,
            status: 'SUCCESS',
            watermarkDate: args.to,
            rowsUpserted: upserted,
            startedAt,
            finishedAt: new Date(),
          });
        }
        searchRows.push(...rows);
        snapshotRows.push(...snapshots);
        sourceResults.push({
          source,
          status: 'SUCCESS',
          rowsFetched: rows.length + snapshots.length,
          rowsUpserted: upserted,
          warning,
          error: null,
        });
      } catch (err) {
        const status: SyncRunStatus =
          err instanceof AnalyticsAuthError ? 'AUTH_ERROR' : err instanceof AnalyticsSchemaError ? 'SCHEMA_ERROR' : 'FAILED';
        const message = err instanceof Error ? err.message : String(err);
        if (!args.dryRun && dbAvailable) {
          await recordSyncRun({
            runId,
            source,
            status,
            rowsUpserted: 0,
            errorCode: status,
            startedAt,
            finishedAt: new Date(),
          });
        }
        sourceResults.push({ source, status, rowsFetched: 0, rowsUpserted: 0, warning: null, error: message });
      }
    }

    if (source === 'metrika') {
      if (!effectiveConfig.metrika) {
        sourceResults.push({ source, status: 'SKIPPED_NO_CREDENTIALS', rowsFetched: 0, rowsUpserted: 0, warning: null, error: null });
        continue;
      }
      try {
        // <= 30 req/min => min 2000ms interval in production
        const client = new AnalyticsHttpClient({
          source: 'metrika',
          fetchFn: fixtureFetch,
          minIntervalMs: args.fixtures ? 0 : 2_000,
          secrets: [effectiveConfig.metrika.token],
        });
        const { combinedRows } = await fetchMetrikaDaily(client, {
          ...effectiveConfig.metrika,
          date1: args.from,
          date2: args.to,
        });
        let upserted = 0;
        if (!args.dryRun && dbAvailable) {
          upserted = await upsertMetrikaDailyRows(combinedRows);
          await recordSyncRun({
            runId,
            source,
            status: 'SUCCESS',
            watermarkDate: args.to,
            rowsUpserted: upserted,
            startedAt,
            finishedAt: new Date(),
          });
        }
        metrikaRows.push(...combinedRows);
        sourceResults.push({
          source,
          status: 'SUCCESS',
          rowsFetched: combinedRows.length,
          rowsUpserted: upserted,
          warning: null,
          error: null,
        });
      } catch (err) {
        const status: SyncRunStatus =
          err instanceof AnalyticsAuthError ? 'AUTH_ERROR' : err instanceof AnalyticsSchemaError ? 'SCHEMA_ERROR' : 'FAILED';
        const message = err instanceof Error ? err.message : String(err);
        if (!args.dryRun && dbAvailable) {
          await recordSyncRun({
            runId,
            source,
            status,
            rowsUpserted: 0,
            errorCode: status,
            startedAt,
            finishedAt: new Date(),
          });
        }
        sourceResults.push({ source, status, rowsFetched: 0, rowsUpserted: 0, warning: null, error: message });
      }
    }

    if (source === 'affiliate') {
      let clicks: AttributionClickInput[] = [];
      let postbacks: AttributionPostbackInput[] = [];
      if (args.fixtures) {
        const raw = JSON.parse(readFileSync(path.join(rootDir, 'src/lib/analytics/__fixtures__/affiliate.json'), 'utf8')) as {
          clicks: AttributionClickInput[];
          postbacks: AttributionPostbackInput[];
        };
        clicks = raw.clicks;
        postbacks = raw.postbacks;
      } else if (dbAvailable) {
        const dbData = await loadAffiliateDataFromDb(args.from, args.to);
        clicks = dbData.clicks;
        postbacks = dbData.postbacks;
      } else {
        sourceResults.push({
          source,
          status: 'SKIPPED_NO_CREDENTIALS',
          rowsFetched: 0,
          rowsUpserted: 0,
          warning: 'DATABASE_URL not configured',
          error: null,
        });
        continue;
      }

      const organicSessions = metrikaRows
        .filter((row) => row.trafficSource === 'organic')
        .map((row) => ({ date: row.date, canonicalPath: row.canonicalPath, visits: row.visits }));

      attribution = buildAffiliateAttribution({
        clicks,
        postbacks,
        metrikaSessions: organicSessions,
        trafficScope: 'organic_only',
      });

      if (!args.dryRun && dbAvailable) {
        await recordSyncRun({
          runId,
          source,
          status: 'SUCCESS',
          watermarkDate: args.to,
          rowsUpserted: clicks.length,
          startedAt,
          finishedAt: new Date(),
        });
      }

      sourceResults.push({
        source,
        status: 'SUCCESS',
        rowsFetched: clicks.length + postbacks.length,
        rowsUpserted: args.dryRun ? 0 : clicks.length,
        warning: null,
        error: null,
      });
    }
  }

  const report: SeoSyncReport = {
    generatedAt: new Date().toISOString(),
    dryRun: args.dryRun,
    from: args.from,
    to: args.to,
    sources: sourceResults,
    searchDailyCount: searchRows.length,
    indexSnapshotCount: snapshotRows.length,
    metrikaDailyCount: metrikaRows.length,
    attribution,
  };

  if (args.reportOut) {
    const absMd = path.isAbsolute(args.reportOut) ? args.reportOut : path.join(rootDir, args.reportOut);
    const absJson = absMd.replace(/\.md$/i, '.json');
    mkdirSync(path.dirname(absMd), { recursive: true });
    writeFileSync(absMd, renderBaselineMarkdown(report), 'utf8');
    writeFileSync(absJson === absMd ? `${absMd}.json` : absJson, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }

  return report;
}

async function main() {
  loadEnvConfig(process.cwd());
  const args = parseSyncArgs(process.argv.slice(2));
  try {
    const report = await runSeoSync(args);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.sources.some((s) => s.status === 'AUTH_ERROR' || s.status === 'SCHEMA_ERROR' || s.status === 'FAILED')) {
      process.exitCode = 1;
    }
  } finally {
    if (hasDatabaseUrl() && !args.fixtures) {
      const { db } = await import('@/db');
      await db.$client.end();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
