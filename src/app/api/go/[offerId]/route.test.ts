import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mfoPilotCampaign, mfoPilotCookie } from '@/lib/mfo/pilot-attribution';
import { recordPartnerClick } from '@/lib/partner-tracking-store';
import { trackingUrl } from '@/lib/partner-tracking';
import { GET, HEAD } from './route';

vi.mock('@/lib/partner-tracking-store', () => ({ recordPartnerClick: vi.fn() }));
const recordClick = vi.mocked(recordPartnerClick);
const clickId = '9d285c8b-a07f-4904-a5e5-b9648b1430f4';

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

function go(id: string, query = '', cookie = '', requestId = ''): Promise<Response> {
  const headers = { cookie, 'x-request-id': requestId };
  return GET(new NextRequest(`https://opora.invalid/api/go/${id}?${query}`, { headers }), {
    params: Promise.resolve({ offerId: id }),
  });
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
});
