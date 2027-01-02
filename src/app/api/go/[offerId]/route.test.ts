import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mfoPilotCampaign, mfoPilotCookie } from '@/lib/mfo/pilot-attribution';
import {
  calcSegments,
  clickAttribution,
  isBotUserAgent,
  toCompareCalcSegment,
  trackingUrl,
} from '@/lib/partner-tracking';
import {
  isAllowedStaticOrPrefixedPageSlug,
  recordPartnerClick,
} from '@/lib/partner-tracking-store';
import { resetAllRateLimitersForTests } from '@/lib/rate-limit';
import { GET, HEAD } from './route';

vi.mock('@/lib/partner-tracking-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/partner-tracking-store')>();
  return { ...actual, recordPartnerClick: vi.fn() };
});
const recordClick = vi.mocked(recordPartnerClick);
const clickId = '9d285c8b-a07f-4904-a5e5-b9648b1430f4';
const BROWSER_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  resetAllRateLimitersForTests();
});

function go(
  id: string,
  query = '',
  cookie = '',
  requestId = '',
  options: { userAgent?: string | null; ip?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    cookie,
    'x-request-id': requestId,
    'x-forwarded-for': options.ip ?? '198.51.100.10',
  };
  if (options.userAgent !== null) {
    headers['user-agent'] = options.userAgent ?? BROWSER_UA;
  }
  return GET(new NextRequest(`https://opora.invalid/api/go/${id}?${query}`, { headers }), {
    params: Promise.resolve({ offerId: id }),
  });
}

function walkTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === '__tests__' || entry === 'node_modules') continue;
      out.push(...walkTsxFiles(full));
    } else if (entry.endsWith('.tsx') && !entry.endsWith('.test.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('GET /api/go/[offerId]', () => {
  it('waits for the recorded click and returns a non-cacheable 302 with the original tracking labels', async () => {
    recordClick.mockImplementation(async (_, attribution) => ({
      clickId,
      destination: trackingUrl('https://cpa.invalid/out?campaign=14&sub4=old&aff_sub=old&aff_sub4=old#details', clickId, attribution, true),
    }));

    const response = await go('17', 'pageSlug=podbor-zaima&calcSegment=mfo_standard&pos=3&sub4=foreign');
    expect(recordClick).toHaveBeenCalledTimes(1);
    expect(recordClick).toHaveBeenCalledWith(17, {
      pageSlug: 'podbor-zaima', calcSegment: 'mfo_standard', position: 3,
    }, undefined);
    expect(response.status).toBe(302);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.origin).toBe('https://cpa.invalid');
    expect(location.hash).toBe('#details');
    expect(Object.fromEntries(location.searchParams)).toEqual({
      campaign: '14', sub1: 'podbor-zaima', sub2: 'mfo_standard', sub3: '3', sub4: clickId,
      aff_sub: clickId, aff_sub2: 'mfo_standard', aff_sub3: '3', aff_sub4: clickId,
    });
  });

  it('accepts the comparison calculator segment', async () => {
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });
    const response = await go('17', 'pageSlug=kalkulyator-mfo-ili-kreditnaya-karta&calcSegment=comparison&pos=1');
    expect(response.status).toBe(302);
    expect(recordClick).toHaveBeenCalledWith(17, {
      pageSlug: 'kalkulyator-mfo-ili-kreditnaya-karta', calcSegment: 'comparison', position: 1,
    }, undefined);
  });

  it.each([
    ['home', 'home_showcase'],
    ['home', 'home_showcase_compare'],
    ['home', 'home_cards'],
    ['home', 'home_cards_compare'],
    ['mfo-ekapusta', 'mfo_directory'],
    ['mfo-ekapusta', 'mfo_directory_compare'],
    ['fssp-pm', 'fssp_tool'],
    ['proverit-mfo', 'mfo_checker'],
    ['doc-vozvrat-strahovki-mfo', 'doc_builder'],
    ['news-cbr-update', 'news_article'],
    ['scenarii-dolg', 'scenario_guide'],
    ['otpiska-broker', 'otpiska'],
    ['tg-bot', 'tg_bot'],
    ['podbor-zaima', 'debit_fallback'],
  ])('returns 302 for Stage 1+ attribution (%s, %s)', async (pageSlug, calcSegment) => {
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });
    const response = await go('37', `pageSlug=${pageSlug}&calcSegment=${calcSegment}&pos=1`);
    expect(response.status).toBe(302);
    expect(recordClick).toHaveBeenCalledWith(37, { pageSlug, calcSegment, position: 1 }, undefined);
  });

  it('blocks empty, short, and bot User-Agents with 403 without recording a click', async () => {
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });

    const botAgents: Array<string | null> = [
      null,
      '',
      'short',
      'curl/8.7.1',
      'Wget/1.21.4',
      'python-requests/2.32.3',
      'Go-http-client/2.0',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)',
      'Mozilla/5.0 (compatible; YandexMetrika/2.0)',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/120.0.0.0 Safari/537.36',
      'TelegramBot (like TwitterBot)',
      'WhatsApp/2.24.10 A',
      'AhrefsBot/7.0',
      'Mozilla/5.0 (compatible; CustomScraperBot/1.0)',
    ];

    for (const ua of botAgents) {
      const response = await go('37', 'pageSlug=home&calcSegment=home_showcase&pos=1', '', '', {
        userAgent: ua,
      });
      expect(response.status).toBe(403);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(recordClick).not.toHaveBeenCalled();
  });

  it('allows legitimate browsers including YandexSearch App, YaBrowser, and Cubot Android devices', async () => {
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });

    const humanAgents = [
      BROWSER_UA,
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 YaBrowser/24.10.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 14; Redmi Note 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36 YandexSearch/24.11',
      'Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    ];

    for (const ua of humanAgents) {
      expect(isBotUserAgent(ua)).toBe(false);
      const response = await go('37', 'pageSlug=home&calcSegment=home_showcase&pos=1', '', '', {
        userAgent: ua,
      });
      expect(response.status).toBe(302);
    }
  });

  it('enforces per-IP rate limit (20 req/60s) returning 429 without recording clicks', async () => {
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });
    const ip = '203.0.113.77';

    for (let i = 0; i < 20; i += 1) {
      const res = await go('37', 'pageSlug=home&calcSegment=home_showcase&pos=1', '', '', { ip });
      expect(res.status).toBe(302);
    }

    const blocked = await go('37', 'pageSlug=home&calcSegment=home_showcase&pos=1', '', '', { ip });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('cache-control')).toBe('no-store');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(recordClick).toHaveBeenCalledTimes(20);

    // Different IP is unaffected
    const otherIp = await go('37', 'pageSlug=home&calcSegment=home_showcase&pos=1', '', '', {
      ip: '203.0.113.78',
    });
    expect(otherIp.status).toBe(302);
  });

  it('uses direct attribution defaults and returns 404 for an unavailable offer', async () => {
    recordClick.mockResolvedValue(null);
    expect((await go('17')).status).toBe(404);
    expect(recordClick).toHaveBeenCalledTimes(1);
    expect(recordClick).toHaveBeenCalledWith(17, { pageSlug: 'direct', calcSegment: 'direct', position: 1 }, undefined);
  });

  it('passes the known campaign from the cookie without trusting query parameters', async () => {
    recordClick.mockResolvedValue(null);
    await go('17', 'pageSlug=zaimy-po-sbp', `${mfoPilotCookie}=${mfoPilotCampaign}`);
    await go('17', `pageSlug=zaimy-po-sbp&campaign=${mfoPilotCampaign}`, `${mfoPilotCookie}=other`);
    const attribution = { pageSlug: 'zaimy-po-sbp', calcSegment: 'direct', position: 1 };
    expect(recordClick).toHaveBeenNthCalledWith(1, 17, attribution, mfoPilotCampaign);
    expect(recordClick).toHaveBeenNthCalledWith(2, 17, attribution, undefined);
  });

  it.each([
    ['0', ''], ['2147483648', ''], ['7abc', ''], ['7', 'pos=0'], ['7', 'pos=2&pos=3'],
    ['7', 'pageSlug=%2Fprivate'], ['7', 'calcSegment=arbitrary-private-data'],
  ])('rejects invalid identifiers or attribution (%s, %s)', async (id, query) => {
    expect((await go(id, query)).status).toBe(400);
    expect(recordClick).not.toHaveBeenCalled();
  });

  it('does not redirect when the click cannot be saved', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    recordClick.mockRejectedValue(new Error('database error'));
    const response = await go('1', '', '', 'ab'.repeat(16));
    expect(response.status).toBe(503);
    expect(response.headers.has('location')).toBe(false);
    expect(log).not.toHaveBeenCalled();
  });

  it('correlates a committed click with the proxy request ID using only whitelisted fields', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const requestId = 'ab'.repeat(16);
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });

    const response = await go('17', 'utm_content=private', 'private=value', requestId);
    expect(response.status).toBe(302);
    expect(response.headers.has('x-request-id')).toBe(false);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(JSON.stringify({
      event: 'partner_click_recorded', request_id: requestId, offer_id: 17, click_id: clickId,
    }));
  });

  it('ignores a request ID outside the Nginx format', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    recordClick.mockResolvedValue({ clickId, destination: new URL('https://cpa.invalid/out') });
    expect((await go('17', '', '', 'private:value')).status).toBe(302);
    expect(log).not.toHaveBeenCalled();
  });

  it('does not log HEAD probes as clicks', () => {
    expect(HEAD().status).toBe(405);
    expect(recordClick).not.toHaveBeenCalled();
  });

  it('allows static and dynamic-prefixed pageSlugs while rejecting bare prefixes and unknown slugs', () => {
    for (const slug of [
      'home', 'fssp-pm', 'proverit-mfo', 'konstruktor-zayavleniy', 'novosti',
      'otpiska', 'tg-bot', 'proverka-545-fz',
      'mfo-ekapusta', 'doc-vozvrat-strahovki-mfo', 'news-cbr-2027', 'otpiska-broker-1',
    ]) {
      expect(isAllowedStaticOrPrefixedPageSlug(slug)).toBe(true);
    }
    for (const invalid of ['mfo-', 'doc-', 'news-', 'otpiska-', 'unknown-random-slug']) {
      expect(isAllowedStaticOrPrefixedPageSlug(invalid)).toBe(false);
    }
  });

  it('validates every literal calcSegment prop across src/components and src/app against clickAttribution', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files = [
      ...walkTsxFiles(path.join(srcRoot, 'components')),
      ...walkTsxFiles(path.join(srcRoot, 'app')),
    ];
    const foundSegments = new Set<string>();
    const propRegex = /calcSegment=["']([^"']+)["']/g;

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      for (const match of content.matchAll(propRegex)) {
        if (match[1]) foundSegments.add(match[1]);
      }
    }

    expect(foundSegments.size).toBeGreaterThan(0);
    for (const segment of foundSegments) {
      const parsed = clickAttribution.safeParse({ pageSlug: 'home', calcSegment: segment, pos: '1' });
      expect(parsed.success, `calcSegment="${segment}" failed clickAttribution validation`).toBe(true);
    }

    // Verify compare segments resolve to valid calcSegments
    for (const segment of calcSegments) {
      const compare = toCompareCalcSegment(segment);
      expect(clickAttribution.safeParse({ pageSlug: 'home', calcSegment: compare, pos: '1' }).success).toBe(true);
    }
  });
});
