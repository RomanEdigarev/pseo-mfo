import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { GscAuthConfig } from '@/lib/env';
import { normalizeCanonicalPath } from './canonical-url';
import { AnalyticsAuthError, AnalyticsHttpClient, AnalyticsHttpError, redactSecrets, type FetchFn } from './http-client';
import { mergeSearchDailyRows, type IndexSnapshotRow, type SearchDailyRow } from './types';

const oauthTokenResponseSchema = z.object({
  access_token: z.string().min(1),
});

const serviceAccountSchema = z.object({
  client_email: z.string().email(),
  private_key: z.string().min(1),
  token_uri: z.string().url().optional(),
});

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export async function resolveGscAccessToken(
  config: GscAuthConfig,
  options: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<{ accessToken: string; secrets: string[] }> {
  if (config.mode === 'access_token') {
    return { accessToken: config.accessToken, secrets: [config.accessToken] };
  }

  if (config.mode === 'refresh_token') {
    const secrets = [config.clientSecret, config.refreshToken];
    const client = new AnalyticsHttpClient({
      source: 'gsc-oauth',
      fetchFn: options.fetchFn,
      timeoutMs: options.timeoutMs,
      maxRetries: 2,
      secrets,
    });

    const body = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: 'refresh_token',
    });

    try {
      const tokenResponse = await client.requestJson(
        'https://oauth2.googleapis.com/token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        },
        oauthTokenResponseSchema,
      );
      return {
        accessToken: tokenResponse.access_token,
        secrets: [...secrets, tokenResponse.access_token],
      };
    } catch (error) {
      if (error instanceof AnalyticsHttpError && (error.status === 400 || error.status === 401 || error.status === 403)) {
        throw new AnalyticsAuthError(
          'gsc-oauth',
          error.status,
          redactSecrets(`gsc-oauth: token exchange failed with HTTP ${error.status}`, secrets),
        );
      }
      throw error;
    }
  }

  // Mode B: Service Account RS256 JWT
  const rawSaJson = config.serviceAccountJson ?? (config.keyPath ? readFileSync(config.keyPath, 'utf8') : '');
  const sa = serviceAccountSchema.parse(JSON.parse(rawSaJson));
  const secrets = [sa.private_key];
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenUri = sa.token_uri ?? 'https://oauth2.googleapis.com/token';

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/webmasters.readonly',
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${unsigned}.${signature}`;

  const client = new AnalyticsHttpClient({
    source: 'gsc-sa-oauth',
    fetchFn: options.fetchFn,
    timeoutMs: options.timeoutMs,
    maxRetries: 2,
    secrets,
  });

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const tokenResponse = await client.requestJson(
    tokenUri,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    },
    oauthTokenResponseSchema,
  );

  return {
    accessToken: tokenResponse.access_token,
    secrets: [...secrets, tokenResponse.access_token],
  };
}

const GSC_ROW_LIMIT = 25_000;
const GSC_DAILY_ROW_CAP = 50_000;
const GSC_INSPECTION_MAX_URLS = 500;

const gscSearchRowSchema = z.object({
  keys: z.array(z.string()).min(2),
  clicks: z.number().nonnegative(),
  impressions: z.number().nonnegative(),
  ctr: z.number().nonnegative(),
  position: z.number().nonnegative(),
});

const gscSearchResponseSchema = z.object({
  rows: z.array(gscSearchRowSchema).optional().default([]),
});

const gscInspectionResponseSchema = z.object({
  inspectionResult: z.object({
    indexStatusResult: z.object({
      verdict: z.string().min(1),
      coverageState: z.string().optional(),
      googleCanonical: z.string().optional(),
      userCanonical: z.string().optional(),
      lastCrawlTime: z.string().optional(),
    }),
  }),
});

export function formatDatePacific(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function computeGscWindow(options: {
  watermarkDate?: string | null;
  from?: string;
  to?: string;
  now?: Date;
}): { startDate: string; endDate: string } {
  const todayPt = formatDatePacific(options.now ?? new Date());
  const defaultEnd = shiftIsoDate(todayPt, -3);
  const endDate = options.to && options.to <= defaultEnd ? options.to : defaultEnd;

  if (options.from) {
    return { startDate: options.from <= endDate ? options.from : endDate, endDate };
  }
  if (options.watermarkDate) {
    const rolledBack = shiftIsoDate(options.watermarkDate, -4);
    return { startDate: rolledBack <= endDate ? rolledBack : endDate, endDate };
  }
  return { startDate: shiftIsoDate(endDate, -7), endDate };
}

async function fetchPaginatedGscRows(
  client: AnalyticsHttpClient,
  siteUrl: string,
  accessToken: string,
  body: {
    startDate: string;
    endDate: string;
    dimensions: readonly string[];
  },
): Promise<Array<z.infer<typeof gscSearchRowSchema>>> {
  const encodedSite = encodeURIComponent(siteUrl);
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;
  const allRows: Array<z.infer<typeof gscSearchRowSchema>> = [];
  let startRow = 0;

  while (allRows.length < GSC_DAILY_ROW_CAP) {
    const response = await client.requestJson(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          startDate: body.startDate,
          endDate: body.endDate,
          dimensions: body.dimensions,
          rowLimit: GSC_ROW_LIMIT,
          startRow,
          dataState: 'final',
        }),
      },
      gscSearchResponseSchema,
    );

    const rows = response.rows ?? [];
    if (rows.length === 0) break;
    const remaining = GSC_DAILY_ROW_CAP - allRows.length;
    allRows.push(...rows.slice(0, remaining));
    if (rows.length < GSC_ROW_LIMIT) break;
    startRow += GSC_ROW_LIMIT;
  }

  return allRows;
}

export async function fetchGscSearchAnalytics(
  client: AnalyticsHttpClient,
  options: {
    siteUrl: string;
    accessToken: string;
    startDate: string;
    endDate: string;
  },
): Promise<SearchDailyRow[]> {
  const pageTotalRows = await fetchPaginatedGscRows(client, options.siteUrl, options.accessToken, {
    startDate: options.startDate,
    endDate: options.endDate,
    dimensions: ['date', 'page'],
  });

  const queryRows = await fetchPaginatedGscRows(client, options.siteUrl, options.accessToken, {
    startDate: options.startDate,
    endDate: options.endDate,
    dimensions: ['date', 'query', 'page', 'device'],
  });

  const normalizedTotals: SearchDailyRow[] = pageTotalRows.map((row) => ({
    date: row.keys[0] ?? options.startDate,
    engine: 'google',
    canonicalPath: normalizeCanonicalPath(row.keys[1] ?? '/'),
    query: null,
    device: 'ALL',
    impressions: Math.round(row.impressions),
    clicks: Math.round(row.clicks),
    ctr: row.ctr,
    position: row.position,
  }));

  const normalizedQueries: SearchDailyRow[] = queryRows.map((row) => ({
    date: row.keys[0] ?? options.startDate,
    engine: 'google',
    canonicalPath: normalizeCanonicalPath(row.keys[2] ?? '/'),
    query: row.keys[1] ?? '',
    device: (row.keys[3] ?? 'DESKTOP').toUpperCase(),
    impressions: Math.round(row.impressions),
    clicks: Math.round(row.clicks),
    ctr: row.ctr,
    position: row.position,
  }));

  return mergeSearchDailyRows([...normalizedTotals, ...normalizedQueries]);
}

export async function fetchGscUrlInspection(
  client: AnalyticsHttpClient,
  urls: readonly string[],
  options: {
    siteUrl: string;
    accessToken: string;
    checkedAt?: string;
    maxUrls?: number;
  },
): Promise<IndexSnapshotRow[]> {
  const cap = Math.min(options.maxUrls ?? GSC_INSPECTION_MAX_URLS, GSC_INSPECTION_MAX_URLS);
  const targets = urls.slice(0, cap);
  const checkedAt = options.checkedAt ?? new Date().toISOString();
  const endpoint = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';

  const snapshots: IndexSnapshotRow[] = [];
  for (const inspectionUrl of targets) {
    const result = await client.requestJson(
      endpoint,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${options.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inspectionUrl,
          siteUrl: options.siteUrl,
        }),
      },
      gscInspectionResponseSchema,
    );

    const status = result.inspectionResult.indexStatusResult;
    snapshots.push({
      checkedAt,
      engine: 'google',
      canonicalPath: normalizeCanonicalPath(inspectionUrl),
      verdict: status.verdict,
      excludedReason: status.coverageState ?? null,
      canonicalDeclared: status.userCanonical ? normalizeCanonicalPath(status.userCanonical) : null,
      canonicalSelected: status.googleCanonical ? normalizeCanonicalPath(status.googleCanonical) : null,
      lastCrawlAt: status.lastCrawlTime ?? null,
    });
  }

  return snapshots;
}
