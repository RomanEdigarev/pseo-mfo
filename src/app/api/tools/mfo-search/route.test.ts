import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MfoSearchIndexItem } from '@/lib/mfo/types';
import { resetAllRateLimitersForTests } from '@/lib/rate-limit';

const mockSearchMfoDirectory = vi.hoisted(() =>
  vi.fn<(query: string, limit?: number) => MfoSearchIndexItem[]>(),
);

vi.mock('@/lib/mfo/directory-store', () => ({
  searchMfoDirectory: mockSearchMfoDirectory,
}));

import { GET } from './route';

const sampleItems: MfoSearchIndexItem[] = [
  {
    slug: 'ekapusta',
    brandName: 'Екапуста',
    legalName: 'ООО МКК «Русинтерфинанс»',
    inn: '5408292849',
    ogrn: '1125476023298',
    regNumber: '2120754001243',
    type: 'MKK',
    status: 'active',
    tier: 'green',
    isPartner: true,
    indexable: true,
    marketAgeYears: 14,
    region: 'Новосибирская область',
  },
];

describe('GET /api/tools/mfo-search', () => {
  beforeEach(() => {
    resetAllRateLimitersForTests();
    mockSearchMfoDirectory.mockReset();
    mockSearchMfoDirectory.mockReturnValue(sampleItems);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetAllRateLimitersForTests();
  });

  it('returns 400 with Cache-Control: no-store when q is shorter than 2 or longer than 120 chars', async () => {
    const shortRes = await GET(
      new Request('https://opora-dolg.ru/api/tools/mfo-search?q=a', {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      }),
    );
    expect(shortRes.status).toBe(400);
    expect(shortRes.headers.get('Cache-Control')).toBe('no-store');

    const longQuery = 'z'.repeat(121);
    const longRes = await GET(
      new Request(`https://opora-dolg.ru/api/tools/mfo-search?q=${longQuery}`, {
        headers: { 'x-forwarded-for': '203.0.113.10' },
      }),
    );
    expect(longRes.status).toBe(400);
    expect(longRes.headers.get('Cache-Control')).toBe('no-store');
    expect(mockSearchMfoDirectory).not.toHaveBeenCalled();
  });

  it('returns 200 with Cache-Control: public, max-age=300 on valid query', async () => {
    const res = await GET(
      new Request('https://opora-dolg.ru/api/tools/mfo-search?q=%D0%95%D0%BA%D0%B0%D0%BF%D1%83%D1%81%D1%82%D0%B0', {
        headers: { 'x-forwarded-for': '203.0.113.11' },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await res.json()).toEqual({ query: 'Екапуста', items: sampleItems });
    expect(mockSearchMfoDirectory).toHaveBeenCalledWith('Екапуста', 20);
  });

  it('enforces 60 req/min rate limit per x-forwarded-for IP while keeping distinct IPs open', async () => {
    for (let i = 0; i < 60; i += 1) {
      const res = await GET(
        new Request('https://opora-dolg.ru/api/tools/mfo-search?q=ekapusta', {
          headers: { 'x-forwarded-for': '203.0.113.50, 10.0.0.1' },
        }),
      );
      expect(res.status).toBe(200);
    }

    const blockedRes = await GET(
      new Request('https://opora-dolg.ru/api/tools/mfo-search?q=ekapusta', {
        headers: { 'x-forwarded-for': '203.0.113.50, 10.0.0.1' },
      }),
    );
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    const otherIpRes = await GET(
      new Request('https://opora-dolg.ru/api/tools/mfo-search?q=ekapusta', {
        headers: { 'x-forwarded-for': '203.0.113.51' },
      }),
    );
    expect(otherIpRes.status).toBe(200);
  });
});
