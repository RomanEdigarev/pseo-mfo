import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRevalidatePath, mockInvalidateMfoDirectoryCache } = vi.hoisted(() => ({
  mockRevalidatePath: vi.fn(),
  mockInvalidateMfoDirectoryCache: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('@/lib/mfo/directory-store', () => ({
  invalidateMfoDirectoryCache: mockInvalidateMfoDirectoryCache,
}));

import { POST } from './route';

describe('POST /api/revalidate-mfo', () => {
  const secret = 'test-revalidate-mfo-secret-123456';

  beforeEach(() => {
    vi.stubEnv('REVALIDATE_SECRET', undefined);
    mockRevalidatePath.mockReset();
    mockInvalidateMfoDirectoryCache.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns 503 with Cache-Control: no-store when REVALIDATE_SECRET is not configured', async () => {
    const res = await POST(new Request('https://opora-dolg.ru/api/revalidate-mfo', { method: 'POST' }));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInvalidateMfoDirectoryCache).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('returns 401 when Authorization header is missing or has an invalid Bearer token', async () => {
    vi.stubEnv('REVALIDATE_SECRET', secret);

    const missingRes = await POST(new Request('https://opora-dolg.ru/api/revalidate-mfo', { method: 'POST' }));
    expect(missingRes.status).toBe(401);
    expect(missingRes.headers.get('Cache-Control')).toBe('no-store');

    const wrongRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token-value-1234567890' },
      }),
    );
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.headers.get('Cache-Control')).toBe('no-store');
    expect(mockInvalidateMfoDirectoryCache).not.toHaveBeenCalled();
  });

  it('returns 400 on malformed JSON, invalid slugs, or unknown extra properties (.strict())', async () => {
    vi.stubEnv('REVALIDATE_SECRET', secret);

    const badJsonRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: '{invalid-json',
      }),
    );
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get('Cache-Control')).toBe('no-store');

    const badSlugRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs: ['INVALID_SLUG!'] }),
      }),
    );
    expect(badSlugRes.status).toBe(400);

    const extraFieldRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs: ['ekapusta'], unexpected: true }),
      }),
    );
    expect(extraFieldRes.status).toBe(400);
    expect(mockInvalidateMfoDirectoryCache).not.toHaveBeenCalled();
  });

  it('returns 200 with Cache-Control: no-store and invalidates cache + revalidates paths and slugs', async () => {
    vi.stubEnv('REVALIDATE_SECRET', secret);

    const res = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs: ['ekapusta', 'greenmoney'] }),
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as { revalidated: boolean; paths: string[]; slugsCount: number };
    expect(body.revalidated).toBe(true);
    expect(body.slugsCount).toBe(2);
    expect(body.paths).toEqual(['/mfo', '/mfo/mfk', '/mfo/mkk', '/mfo/bez-zhalob', '/mfo/s-ebs', '/sitemap-mfo.xml']);

    expect(mockInvalidateMfoDirectoryCache).toHaveBeenCalledTimes(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/sitemap-mfo.xml');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo/[slug]', 'page');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo/page/[page]', 'page');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo/ekapusta');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo/greenmoney');
  });
});
