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

function makePost(body: string, ip = '203.0.113.20') {
  return new Request('https://opora-dolg.ru/api/tools/doc-events', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body,
  });
}

describe('POST /api/tools/doc-events', () => {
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

  it('returns 400 with Cache-Control: no-store on malformed JSON or invalid/PII payload', async () => {
    const badJsonRes = await POST(makePost('{broken json'));
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get('Cache-Control')).toBe('no-store');

    const piiRes = await POST(
      makePost(
        JSON.stringify({
          template_slug: 'otmena-sudebnogo-prikaza',
          event_type: 'docx_downloaded',
          fio: 'Иванов Иван',
        }),
      ),
    );
    expect(piiRes.status).toBe(400);
    expect(piiRes.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('returns 204 with Cache-Control: no-store and persists valid anonymous event', async () => {
    const res = await POST(
      makePost(
        JSON.stringify({
          template_slug: 'vozvrat-podpiski-brokera',
          event_type: 'pdf_downloaded',
          meta_variant: 'broker_refund',
        }),
      ),
    );

    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInsert).toHaveBeenCalledTimes(1);
    expect(mockValues).toHaveBeenCalledWith({
      templateSlug: 'vozvrat-podpiski-brokera',
      eventType: 'pdf_downloaded',
      metaVariant: 'broker_refund',
    });
  });

  it('returns 503 with Cache-Control: no-store when DB insert throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockValues.mockRejectedValueOnce(new Error('db write error'));

    const res = await POST(
      makePost(
        JSON.stringify({
          template_slug: 'otmena-sudebnogo-prikaza',
          event_type: 'form_started',
        }),
      ),
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('enforces 60 req/min rate limit per IP without blocking a second IP', async () => {
    const payload = JSON.stringify({
      template_slug: 'otmena-sudebnogo-prikaza',
      event_type: 'text_copied',
    });

    for (let i = 0; i < 60; i += 1) {
      const res = await POST(makePost(payload, '203.0.113.30'));
      expect(res.status).toBe(204);
    }

    const blockedRes = await POST(makePost(payload, '203.0.113.30'));
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('Cache-Control')).toBe('no-store');
    expect(Number(blockedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);

    const otherIpRes = await POST(makePost(payload, '203.0.113.31'));
    expect(otherIpRes.status).toBe(204);
  });
});
