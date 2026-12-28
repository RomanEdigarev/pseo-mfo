import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { normalizeCanonicalPath } from '../canonical-url';
import { computeGscWindow, fetchGscSearchAnalytics, fetchGscUrlInspection, resolveGscAccessToken } from '../gsc';
import { AnalyticsAuthError, AnalyticsHttpClient, AnalyticsSchemaError } from '../http-client';
import { fetchMetrikaDaily } from '../metrika-reporting';
import { checkYandexRetentionGap, fetchYandexIndexSamples, fetchYandexQueryAnalytics, SITE_WIDE_CANONICAL_PATH } from '../yandex-webmaster';
import { parseSyncArgs, runSeoSync } from '../../../../scripts/seo/sync';

describe('canonical-url normalization', () => {
  it('normalizes opora-dolg.ru URLs with http/https, www, trailing slash, ysclid, utm and hash', () => {
    expect(normalizeCanonicalPath('https://www.opora-dolg.ru/zaimy/na-30-dney/?ysclid=123&utm_source=ya#top')).toBe(
      '/zaimy/na-30-dney',
    );
    expect(normalizeCanonicalPath('http://opora-dolg.ru/kalkulyator/proverka-545-fz/')).toBe(
      '/kalkulyator/proverka-545-fz',
    );
    expect(normalizeCanonicalPath('https://opora-dolg.ru/')).toBe('/');
    expect(normalizeCanonicalPath('/zaimy//po-sbp/?utm_medium=cpc')).toBe('/zaimy/po-sbp');
  });
});

describe('AnalyticsHttpClient', () => {
  it('retries 429 with bounded backoff and succeeds', async () => {
    let calls = 0;
    const sleepFn = vi.fn(async () => {});
    const client = new AnalyticsHttpClient({
      source: 'gsc',
      maxRetries: 2,
      baseDelayMs: 10,
      sleepFn,
      randomFn: () => 0.5,
      fetchFn: async () => {
        calls += 1;
        if (calls < 3) return new Response('rate limited', { status: 429 });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    });

    const data = await client.requestJson('https://example.test/api', { method: 'GET' }, z.object({ ok: z.boolean() }));
    expect(data).toEqual({ ok: true });
    expect(calls).toBe(3);
    expect(sleepFn).toHaveBeenCalledTimes(2);
  });

  it('aborts immediately on 401/403 without retrying and masks secrets', async () => {
    let calls = 0;
    const secret = 'super-secret-oauth-token-999';
    const client = new AnalyticsHttpClient({
      source: 'yandex',
      maxRetries: 3,
      secrets: [secret],
      fetchFn: async () => {
        calls += 1;
        return new Response('forbidden', { status: 403 });
      },
    });

    let caughtError: unknown;
    try {
      await client.requestJson(
        `https://example.test/api?token=${secret}`,
        { method: 'GET' },
        z.object({ ok: z.boolean() }),
      );
    } catch (error) {
      caughtError = error;
    }
    expect(caughtError).toBeInstanceOf(AnalyticsAuthError);
    expect((caughtError as Error).message).not.toContain(secret);
    expect(calls).toBe(1);
  });

  it('throws AnalyticsSchemaError on malformed JSON or Zod mismatch', async () => {
    const badJsonClient = new AnalyticsHttpClient({
      source: 'metrika',
      fetchFn: async () => new Response('{not-json', { status: 200 }),
    });
    await expect(
      badJsonClient.requestJson('https://example.test/api', { method: 'GET' }, z.object({ data: z.array(z.unknown()) })),
    ).rejects.toBeInstanceOf(AnalyticsSchemaError);

    const badSchemaClient = new AnalyticsHttpClient({
      source: 'metrika',
      fetchFn: async () => new Response(JSON.stringify({ wrong: 123 }), { status: 200 }),
    });
    await expect(
      badSchemaClient.requestJson('https://example.test/api', { method: 'GET' }, z.object({ data: z.array(z.unknown()) })),
    ).rejects.toBeInstanceOf(AnalyticsSchemaError);
  });
});

describe('SEO-04 adapters and seo:sync CLI', () => {
  it('computes GSC Pacific Time window [watermark - 4d .. today - 3d] and parses fixtures', async () => {
    const win = computeGscWindow({ watermarkDate: '2026-12-05', now: new Date('2026-12-09T12:00:00Z') });
    expect(win).toEqual({ startDate: '2026-12-01', endDate: '2026-12-06' });

    const fixture = JSON.parse(
      readFileSync(path.join(process.cwd(), 'src/lib/analytics/__fixtures__/gsc.json'), 'utf8'),
    ) as { pageTotals: unknown; queries: unknown; inspection: unknown };

    const client = new AnalyticsHttpClient({
      source: 'gsc',
      fetchFn: async (input, init) => {
        const url = String(input);
        if (url.includes('urlInspection')) return new Response(JSON.stringify(fixture.inspection), { status: 200 });
        const body = JSON.parse(String(init?.body)) as { dimensions: string[] };
        return new Response(JSON.stringify(body.dimensions.includes('query') ? fixture.queries : fixture.pageTotals), {
          status: 200,
        });
      },
    });

    const rows = await fetchGscSearchAnalytics(client, {
      siteUrl: 'https://opora-dolg.ru/',
      accessToken: 'tok',
      startDate: '2026-12-06',
      endDate: '2026-12-06',
    });
    expect(rows).toHaveLength(4);
    expect(rows.filter((r) => r.query === null).map((r) => r.canonicalPath)).toEqual([
      '/zaimy/na-30-dney',
      '/kalkulyator/proverka-545-fz',
    ]);

    // Verify deduplication when two raw URLs normalize to the same canonicalPath
    const dupClient = new AnalyticsHttpClient({
      source: 'gsc',
      fetchFn: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { dimensions: string[] };
        if (body.dimensions.includes('query')) {
          return new Response(JSON.stringify({ rows: [] }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            rows: [
              { keys: ['2026-12-06', 'https://www.opora-dolg.ru/zaimy/na-30-dney/?ysclid=1'], clicks: 10, impressions: 100, ctr: 0.1, position: 5 },
              { keys: ['2026-12-06', 'https://opora-dolg.ru/zaimy/na-30-dney'], clicks: 5, impressions: 100, ctr: 0.05, position: 7 },
            ],
          }),
          { status: 200 },
        );
      },
    });
    const mergedRows = await fetchGscSearchAnalytics(dupClient, {
      siteUrl: 'https://opora-dolg.ru/',
      accessToken: 'tok',
      startDate: '2026-12-06',
      endDate: '2026-12-06',
    });
    expect(mergedRows).toHaveLength(1);
    expect(mergedRows[0]).toMatchObject({ canonicalPath: '/zaimy/na-30-dney', impressions: 200, clicks: 15, position: 6 });

    const inspections = await fetchGscUrlInspection(client, ['https://opora-dolg.ru/zaimy/na-30-dney'], {
      siteUrl: 'https://opora-dolg.ru/',
      accessToken: 'tok',
      checkedAt: '2026-12-09T00:00:00Z',
    });
    expect(inspections[0]?.verdict).toBe('PASS');
  });

  it('resolves GSC access token via refresh_token and masks secrets on 400/401 errors', async () => {
    const clientSecret = 'gsc-client-secret-999';
    const refreshToken = '1//0gsc-refresh-token-888';
    const okResult = await resolveGscAccessToken(
      {
        mode: 'refresh_token',
        siteUrl: 'sc-domain:opora-dolg.ru',
        clientId: 'cid-1',
        clientSecret,
        refreshToken,
      },
      {
        fetchFn: async () =>
          new Response(JSON.stringify({ access_token: 'fresh-access-tok', expires_in: 3600 }), { status: 200 }),
      },
    );
    expect(okResult.accessToken).toBe('fresh-access-tok');
    expect(okResult.secrets).toContain(clientSecret);
    expect(okResult.secrets).toContain(refreshToken);

    let err400: unknown;
    try {
      await resolveGscAccessToken(
        {
          mode: 'refresh_token',
          siteUrl: 'sc-domain:opora-dolg.ru',
          clientId: 'cid-1',
          clientSecret,
          refreshToken,
        },
        {
          fetchFn: async () => new Response('invalid_grant', { status: 400 }),
        },
      );
    } catch (err) {
      err400 = err;
    }
    expect(err400).toBeInstanceOf(AnalyticsAuthError);
    expect((err400 as Error).message).not.toContain(clientSecret);
    expect((err400 as Error).message).not.toContain(refreshToken);

    const direct = await resolveGscAccessToken({
      mode: 'access_token',
      siteUrl: 'sc-domain:opora-dolg.ru',
      accessToken: 'direct-tok',
    });
    expect(direct.accessToken).toBe('direct-tok');
  });

  it('detects Yandex Webmaster 14-day retention gap warning and parses URL/QUERY passes', async () => {
    expect(checkYandexRetentionGap('2026-11-20T00:00:00Z', new Date('2026-12-09T00:00:00Z'))).toContain(
      'RETENTION_GAP_WARNING',
    );
    expect(checkYandexRetentionGap('2026-12-05T00:00:00Z', new Date('2026-12-09T00:00:00Z'))).toBeNull();

    const fixture = JSON.parse(
      readFileSync(path.join(process.cwd(), 'src/lib/analytics/__fixtures__/yandex-webmaster.json'), 'utf8'),
    ) as Record<string, unknown>;

    const client = new AnalyticsHttpClient({
      source: 'yandex',
      fetchFn: async (input, init) => {
        const url = String(input);
        if (url.includes('query-analytics/list')) {
          const body = JSON.parse(String(init?.body)) as { text_indicator: string };
          return new Response(
            JSON.stringify(body.text_indicator === 'QUERY' ? fixture.queryAnalytics : fixture.urlAnalytics),
            { status: 200 },
          );
        }
        if (url.includes('in-search/samples')) return new Response(JSON.stringify(fixture.inSearchSamples), { status: 200 });
        if (url.includes('events/samples')) return new Response(JSON.stringify(fixture.eventsSamples), { status: 200 });
        if (url.includes('diagnostics')) return new Response(JSON.stringify(fixture.diagnostics), { status: 200 });
        return new Response(JSON.stringify(fixture.sitemaps), { status: 200 });
      },
    });

    const { rows, warning } = await fetchYandexQueryAnalytics(client, {
      token: 'tok',
      userId: '1',
      hostId: 'h1',
      dateFrom: '2026-12-06',
      dateTo: '2026-12-06',
      lastRunAt: '2026-11-20T00:00:00Z',
      now: new Date('2026-12-09T00:00:00Z'),
    });
    expect(warning).toContain('RETENTION_GAP_WARNING');
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.query === null)?.canonicalPath).toBe('/zaimy/na-30-dney');
    expect(rows.find((r) => r.query !== null)?.canonicalPath).toBe(SITE_WIDE_CANONICAL_PATH);

    const samples = await fetchYandexIndexSamples(client, { token: 'tok', userId: '1', hostId: 'h1' });
    expect(samples.snapshots).toHaveLength(2);
    expect(samples.snapshots.find((s) => s.canonicalPath === '/zaimy/pod-0-procentov')).toMatchObject({
      verdict: 'APPEARED_IN_SEARCH',
      excludedReason: null,
    });
    expect(samples.sitemapsCount).toBe(1);
  });

  it('accepts nullable optional fields in Yandex Webmaster events/in-search samples and sitemaps', async () => {
    const client = new AnalyticsHttpClient({
      source: 'yandex',
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes('in-search/samples')) {
          return new Response(
            JSON.stringify({
              count: 1,
              samples: [{ url: 'https://opora-dolg.ru/zaimy/pensioneram', last_access: null, title: null }],
            }),
            { status: 200 },
          );
        }
        if (url.includes('events/samples')) {
          return new Response(
            JSON.stringify({
              count: 2,
              samples: [
                {
                  url: 'https://opora-dolg.ru/issledovaniya/reforma-mfo-2026-2027',
                  title: 'Реформа МФО',
                  event_date: '2026-12-11T00:00:00.000+03:00',
                  last_access: '2026-12-10T00:00:00.000+03:00',
                  event: 'APPEARED_IN_SEARCH',
                  excluded_url_status: null,
                  bad_http_status: null,
                  target_url: null,
                },
                {
                  url: 'https://opora-dolg.ru/zaimy/removed-page',
                  title: null,
                  event_date: null,
                  last_access: null,
                  event: 'REMOVED_FROM_SEARCH',
                  excluded_url_status: 'HTTP_4XX',
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('diagnostics')) return new Response(JSON.stringify({ problems: null }), { status: 200 });
        return new Response(
          JSON.stringify({
            sitemaps: [{ sitemap_id: 'sm-2', sitemap_url: 'https://opora-dolg.ru/sitemap.xml', urls_count: null }],
          }),
          { status: 200 },
        );
      },
    });

    const result = await fetchYandexIndexSamples(client, { token: 'tok', userId: '1', hostId: 'h1' });
    expect(result.snapshots).toHaveLength(3);
    expect(result.snapshots.find((s) => s.canonicalPath === '/issledovaniya/reforma-mfo-2026-2027')).toMatchObject({
      verdict: 'APPEARED_IN_SEARCH',
      excludedReason: null,
    });
    expect(result.snapshots.find((s) => s.canonicalPath === '/zaimy/removed-page')).toMatchObject({
      verdict: 'REMOVED_FROM_SEARCH',
      excludedReason: 'HTTP_4XX',
      lastCrawlAt: null,
    });
    expect(result.diagnosticsProblemCount).toBe(0);
    expect(result.sitemapsCount).toBe(1);
  });

  it('selects strictly newest Yandex Webmaster event per URL and clears stale excludedReason on re-appearance', async () => {
    const client = new AnalyticsHttpClient({
      source: 'yandex',
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes('in-search/samples')) {
          return new Response(
            JSON.stringify({
              count: 1,
              samples: [{ url: 'https://opora-dolg.ru/zaimy/still-in-search', last_access: '2026-12-26T10:00:00+03:00' }],
            }),
            { status: 200 },
          );
        }
        if (url.includes('events/samples')) {
          return new Response(
            JSON.stringify({
              count: 7,
              samples: [
                // Case 1 (newest-first): REMOVED_FROM_SEARCH on Dec 25, older APPEARED_IN_SEARCH on Dec 07
                {
                  url: 'https://opora-dolg.ru/zaimy/dropped-page',
                  event: 'REMOVED_FROM_SEARCH',
                  excluded_url_status: 'LOW_QUALITY',
                  event_date: '2026-12-25T00:00:00+03:00',
                  last_access: '2026-12-24T00:00:00+03:00',
                },
                {
                  url: 'https://opora-dolg.ru/zaimy/dropped-page',
                  event: 'APPEARED_IN_SEARCH',
                  excluded_url_status: null,
                  event_date: '2026-12-07T00:00:00+03:00',
                  last_access: '2026-12-07T00:00:00+03:00',
                },
                // Case 2 (re-appeared): older REMOVED_FROM_SEARCH first, then strictly newer APPEARED_IN_SEARCH
                {
                  url: 'https://opora-dolg.ru/zaimy/recovered-page',
                  event: 'REMOVED_FROM_SEARCH',
                  excluded_url_status: 'LOW_QUALITY',
                  event_date: '2026-12-20T00:00:00+03:00',
                  last_access: '2026-12-19T00:00:00+03:00',
                },
                {
                  url: 'https://opora-dolg.ru/zaimy/recovered-page',
                  event: 'APPEARED_IN_SEARCH',
                  excluded_url_status: null,
                  event_date: '2026-12-27T00:00:00+03:00',
                  last_access: '2026-12-27T00:00:00+03:00',
                },
                // Case 3 (equal event_date): preserve first event in newest-first feed
                {
                  url: 'https://opora-dolg.ru/zaimy/same-day-events',
                  event: 'REMOVED_FROM_SEARCH',
                  excluded_url_status: 'LOW_QUALITY',
                  event_date: '2026-12-25T00:00:00+03:00',
                },
                {
                  url: 'https://opora-dolg.ru/zaimy/same-day-events',
                  event: 'APPEARED_IN_SEARCH',
                  excluded_url_status: null,
                  event_date: '2026-12-25T00:00:00+03:00',
                },
                // Case 4 (currently in-search): historical LOW_QUALITY event must not taint IN_SEARCH
                {
                  url: 'https://opora-dolg.ru/zaimy/still-in-search',
                  event: 'REMOVED_FROM_SEARCH',
                  excluded_url_status: 'LOW_QUALITY',
                  event_date: '2026-12-20T00:00:00+03:00',
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('diagnostics')) return new Response(JSON.stringify({ problems: {} }), { status: 200 });
        return new Response(JSON.stringify({ sitemaps: [] }), { status: 200 });
      },
    });

    const result = await fetchYandexIndexSamples(client, { token: 'tok', userId: '1', hostId: 'h1' });
    const byPath = new Map(result.snapshots.map((s) => [s.canonicalPath, s]));

    expect(byPath.get('/zaimy/dropped-page')).toMatchObject({
      verdict: 'REMOVED_FROM_SEARCH',
      excludedReason: 'LOW_QUALITY',
      lastCrawlAt: '2026-12-24T00:00:00+03:00',
    });
    expect(byPath.get('/zaimy/recovered-page')).toMatchObject({
      verdict: 'APPEARED_IN_SEARCH',
      excludedReason: null,
      lastCrawlAt: '2026-12-27T00:00:00+03:00',
    });
    expect(byPath.get('/zaimy/same-day-events')).toMatchObject({
      verdict: 'REMOVED_FROM_SEARCH',
      excludedReason: 'LOW_QUALITY',
    });
    expect(byPath.get('/zaimy/still-in-search')).toMatchObject({
      verdict: 'IN_SEARCH',
      excludedReason: null,
    });
  });

  it('fetches Metrika Reporting organic + summary slices and normalizes URLs', async () => {
    const fixture = JSON.parse(
      readFileSync(path.join(process.cwd(), 'src/lib/analytics/__fixtures__/metrika.json'), 'utf8'),
    ) as { organic: unknown; summary: unknown };

    const client = new AnalyticsHttpClient({
      source: 'metrika',
      fetchFn: async (input) => {
        const url = String(input);
        return new Response(JSON.stringify(url.includes('filters=') ? fixture.organic : fixture.summary), { status: 200 });
      },
    });

    const result = await fetchMetrikaDaily(client, {
      token: 'tok',
      counterId: 105411145,
      offerClickGoalId: 1,
      date1: '2026-12-06',
      date2: '2026-12-06',
    });
    expect(result.organicRows).toHaveLength(1);
    expect(result.organicRows[0]?.canonicalPath).toBe('/zaimy/na-30-dney');
    expect(result.combinedRows).toHaveLength(2);
  });

  it('runs seo:sync --dry-run --fixtures without DB writes and skips missing credentials gracefully', async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'seo-sync-test-'));
    try {
      const reportPath = path.join(tmpDir, 'baseline.md');
      const args = parseSyncArgs([
        '--sources',
        'gsc,yandex,metrika,affiliate',
        '--from',
        '2026-12-01',
        '--to',
        '2026-12-06',
        '--dry-run',
        '--fixtures',
        '--report-out',
        reportPath,
      ]);
      const report = await runSeoSync(args, { dbAvailable: false });
      expect(report.dryRun).toBe(true);
      expect(report.sources.every((s) => s.status === 'SUCCESS' && s.rowsUpserted === 0)).toBe(true);
      expect(report.searchDailyCount).toBe(6);
      expect(report.metrikaDailyCount).toBe(2);
      expect(report.attribution?.totals.uniqueOutboundSessions).toBe(1);
      expect(readFileSync(reportPath, 'utf8')).toContain('# SEO & Revenue Baseline Report');

      // Missing credentials -> SKIPPED_NO_CREDENTIALS without crashing
      const noCredsReport = await runSeoSync(
        parseSyncArgs(['--sources', 'gsc,yandex,metrika', '--dry-run']),
        {
          dbAvailable: false,
          config: { gsc: null, yandexWebmaster: null, metrika: null },
        },
      );
      expect(noCredsReport.sources.every((s) => s.status === 'SKIPPED_NO_CREDENTIALS')).toBe(true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
