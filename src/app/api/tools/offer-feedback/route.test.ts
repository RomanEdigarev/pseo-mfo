import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAllRateLimitersForTests } from '@/lib/rate-limit';

const mockLimit = vi.hoisted(() => vi.fn<() => Promise<Array<{ id: number }>>>());
const mockWhere = vi.hoisted(() => vi.fn(() => ({ limit: mockLimit })));
const mockFrom = vi.hoisted(() => vi.fn(() => ({ where: mockWhere })));
const mockSelect = vi.hoisted(() => vi.fn(() => ({ from: mockFrom })));

const mockValues = vi.hoisted(() => vi.fn<(row: Record<string, unknown>) => Promise<void>>());
const mockInsert = vi.hoisted(() => vi.fn(() => ({ values: mockValues })));

vi.mock('@/db', () => ({
  db: {
    select: mockSelect,
    insert: mockInsert,
  },
}));

import { POST } from './route';

function makePost(body: string, ip = '198.51.100.70') {
  return new Request('https://opora-dolg.ru/api/tools/offer-feedback', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body,
  });
}

describe('POST /api/tools/offer-feedback', () => {
  beforeEach(() => {
    resetAllRateLimitersForTests();
    mockLimit.mockReset();
    mockValues.mockReset();
    mockInsert.mockClear();
    mockSelect.mockClear();
    mockLimit.mockResolvedValue([{ id: 1 }]);
    mockValues.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetAllRateLimitersForTests();
  });

  it('returns 400 with Cache-Control: no-store on malformed JSON and extra PII fields', async () => {
    const badJson = await POST(makePost('{not-json'));
    expect(badJson.status).toBe(400);
    expect(badJson.headers.get('Cache-Control')).toBe('no-store');

    const withPii = await POST(
      makePost(
        JSON.stringify({
          offer_slug: 'ekapusta-mfo',
          page_slug: 'posle-bankrotstva',
          outcome: 'approved',
          phone: '+79990000000',
        }),
      ),
    );
    expect(withPii.status).toBe(400);
    expect(withPii.headers.get('Cache-Control')).toBe('no-store');
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('returns 404 with Cache-Control: no-store for unknown or inactive offer_slug', async () => {
    mockLimit.mockResolvedValueOnce([]);

    const res = await POST(
      makePost(
        JSON.stringify({
          offer_slug: 'non-existent-mfo',
          page_slug: 'posle-bankrotstva',
          outcome: 'rejected',
        }),
      ),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('returns 204 with Cache-Control: no-store and persists anonymous feedback', async () => {
    const res = await POST(
      makePost(
        JSON.stringify({
          offer_slug: 'ekapusta-mfo',
          page_slug: 'posle-bankrotstva',
          outcome: 'approved',
        }),
      ),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInsert).toHaveBeenCalledTimes(1);
    expect(mockValues).toHaveBeenCalledWith({
      offerSlug: 'ekapusta-mfo',
      pageSlug: 'posle-bankrotstva',
      outcome: 'approved',
    });
  });

  it('returns 503 with Cache-Control: no-store on DB failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockValues.mockRejectedValueOnce(new Error('db write error'));

    const res = await POST(
      makePost(
        JSON.stringify({
          offer_slug: 'ekapusta-mfo',
          page_slug: 'posle-bankrotstva',
          outcome: 'approved',
        }),
      ),
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('enforces 30 req/min rate limit per x-forwarded-for IP while allowing another IP', async () => {
    const payload = JSON.stringify({
      offer_slug: 'ekapusta-mfo',
      page_slug: 'posle-bankrotstva',
      outcome: 'approved',
    });

    for (let i = 0; i < 30; i += 1) {
      const res = await POST(makePost(payload, '198.51.100.80, 10.0.0.1'));
      expect(res.status).toBe(204);
    }

    const blocked = await POST(makePost(payload, '198.51.100.80, 10.0.0.1'));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    const otherIp = await POST(makePost(payload, '198.51.100.81'));
    expect(otherIp.status).toBe(204);
  });
});
