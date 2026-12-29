import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAllRateLimitersForTests } from '@/lib/rate-limit';

const mockValues = vi.hoisted(() => vi.fn<(row: Record<string, unknown>) => Promise<void>>());
const mockInsert = vi.hoisted(() => vi.fn(() => ({ values: mockValues })));

vi.mock('@/db', () => ({
  db: {
    insert: mockInsert,
  },
}));

import { POST } from './route';

function makePost(body: string, ip = '203.0.113.40') {
  return new Request('https://opora-dolg.ru/api/tools/prescoring-events', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body,
  });
}

describe('POST /api/tools/prescoring-events', () => {
  beforeEach(() => {
    resetAllRateLimitersForTests();
    mockValues.mockReset();
    mockInsert.mockClear();
    mockValues.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetAllRateLimitersForTests();
  });

  it('returns 400 on malformed JSON and rejects extra PII fields (.strict())', async () => {
    const badJson = await POST(makePost('not-json'));
    expect(badJson.status).toBe(400);
    expect(badJson.headers.get('Cache-Control')).toBe('no-store');

    const extraPii = await POST(
      makePost(
        JSON.stringify({
          page_path: '/kalkulyator/podbor-zaima',
          event_type: 'score_calculated',
          score_band: 'high',
          route_code: 'mfo_and_cards',
          phone: '+79990001122',
        }),
      ),
    );
    expect(extraPii.status).toBe(400);
    expect(extraPii.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('returns 204 with Cache-Control: no-store for score_calculated, offer_clicked, whatif_upgraded_to_green, and dual_scale_switched', async () => {
    const validPayloads = [
      {
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'score_calculated',
        score_band: 'medium',
        route_code: 'mfo_and_cards',
      },
      {
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'offer_clicked',
        score_band: 'high',
        route_code: 'mfo_and_cards',
        offer_slug: 'zaimix-mfo',
      },
      {
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'whatif_upgraded_to_green',
        score_band: 'high',
        route_code: 'mfo_and_cards',
      },
      {
        page_path: '/kalkulyator/kalkulyator-kreditnoy-karty',
        event_type: 'dual_scale_switched',
        score_band: 'medium',
        route_code: 'card_dual_mfo_bridge',
        stop_factor_code: 'non_rf_citizenship',
      },
    ];

    for (const payload of validPayloads) {
      const res = await POST(makePost(JSON.stringify(payload)));
      expect(res.status).toBe(204);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }

    expect(mockInsert).toHaveBeenCalledTimes(validPayloads.length);
  });

  it('returns 503 with Cache-Control: no-store when DB insert fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockValues.mockRejectedValueOnce(new Error('db unavailable'));

    const res = await POST(
      makePost(
        JSON.stringify({
          page_path: '/kalkulyator/podbor-zaima',
          event_type: 'score_calculated',
          score_band: 'high',
          route_code: 'mfo_and_cards',
        }),
      ),
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('enforces 60 req/min rate limit per IP without blocking another IP', async () => {
    const payload = JSON.stringify({
      page_path: '/kalkulyator/podbor-zaima',
      event_type: 'whatif_upgraded_to_green',
      score_band: 'high',
      route_code: 'mfo_and_cards',
    });

    for (let i = 0; i < 60; i += 1) {
      const res = await POST(makePost(payload, '203.0.113.60'));
      expect(res.status).toBe(204);
    }

    const blockedRes = await POST(makePost(payload, '203.0.113.60'));
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    const otherIpRes = await POST(makePost(payload, '203.0.113.61'));
    expect(otherIpRes.status).toBe(204);
  });
});
