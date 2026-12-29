import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MfoCheckResponse } from '@/lib/cbr/check-mfo';
import { resetAllRateLimitersForTests } from '@/lib/rate-limit';

const mockRunMfoCheck = vi.hoisted(() => vi.fn<(query: string) => Promise<MfoCheckResponse>>());

vi.mock('@/lib/cbr/check-mfo', () => ({
  runMfoCheck: mockRunMfoCheck,
}));

import { GET } from './route';

const sampleCheckResponse: MfoCheckResponse = {
  query: '7701234567',
  queryKind: 'inn',
  verdict: 'ACTIVE_OFFICIAL',
  summaryTitle: 'Действующая МФО в реестре ЦБ РФ',
  summaryDetail: 'Организация найдена в Государственном реестре МФО.',
  matchedDomain: null,
  cloneHint: null,
  cards: [],
  syncedAt: '2026-12-29T06:00:00.000Z',
  checkedAt: '2026-12-29T10:00:00.000Z',
};

describe('GET /api/tools/check-mfo', () => {
  beforeEach(() => {
    resetAllRateLimitersForTests();
    mockRunMfoCheck.mockReset();
    mockRunMfoCheck.mockResolvedValue(sampleCheckResponse);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetAllRateLimitersForTests();
  });

  it('returns 400 with Cache-Control: no-store on too-short or too-long query', async () => {
    const shortReq = new Request('https://opora-dolg.ru/api/tools/check-mfo?q=a', {
      headers: { 'x-forwarded-for': '198.51.100.10' },
    });
    const shortRes = await GET(shortReq);
    expect(shortRes.status).toBe(400);
    expect(shortRes.headers.get('Cache-Control')).toBe('no-store');

    const longQuery = 'x'.repeat(121);
    const longReq = new Request(`https://opora-dolg.ru/api/tools/check-mfo?q=${longQuery}`, {
      headers: { 'x-forwarded-for': '198.51.100.10' },
    });
    const longRes = await GET(longReq);
    expect(longRes.status).toBe(400);
    expect(longRes.headers.get('Cache-Control')).toBe('no-store');
    expect(mockRunMfoCheck).not.toHaveBeenCalled();
  });

  it('returns 200 with Cache-Control: public, max-age=300 on valid lookup', async () => {
    const req = new Request('https://opora-dolg.ru/api/tools/check-mfo?q=7701234567', {
      headers: { 'x-forwarded-for': '198.51.100.11' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await res.json()).toEqual(sampleCheckResponse);
    expect(mockRunMfoCheck).toHaveBeenCalledWith('7701234567');
  });

  it('returns 503 with Cache-Control: no-store when DB lookup fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockRunMfoCheck.mockRejectedValueOnce(new Error('pg connection refused'));

    const req = new Request('https://opora-dolg.ru/api/tools/check-mfo?q=7701234567', {
      headers: { 'x-forwarded-for': '198.51.100.12' },
    });
    const res = await GET(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('enforces 30 req/min rate limit per x-forwarded-for IP while keeping other IPs open', async () => {
    for (let i = 0; i < 30; i += 1) {
      const req = new Request('https://opora-dolg.ru/api/tools/check-mfo?q=7701234567', {
        headers: { 'x-forwarded-for': '198.51.100.50, 10.0.0.1' },
      });
      const res = await GET(req);
      expect(res.status).toBe(200);
    }

    const blockedReq = new Request('https://opora-dolg.ru/api/tools/check-mfo?q=7701234567', {
      headers: { 'x-forwarded-for': '198.51.100.50, 10.0.0.1' },
    });
    const blockedRes = await GET(blockedReq);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    // Distinct client IP must still succeed immediately
    const otherIpReq = new Request('https://opora-dolg.ru/api/tools/check-mfo?q=7701234567', {
      headers: { 'x-forwarded-for': '198.51.100.51' },
    });
    const otherIpRes = await GET(otherIpReq);
    expect(otherIpRes.status).toBe(200);
  });
});
