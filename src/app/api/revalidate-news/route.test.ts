import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRevalidatePath } = vi.hoisted(() => ({
  mockRevalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

import { POST } from './route';

describe('POST /api/revalidate-news', () => {
  const secret = 'test-revalidate-news-secret-123456';

  beforeEach(() => {
    vi.stubEnv('REVALIDATE_SECRET', undefined);
    mockRevalidatePath.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns 503 with Cache-Control: no-store when REVALIDATE_SECRET is not configured', async () => {
    const res = await POST(new Request('https://opora-dolg.ru/api/revalidate-news', { method: 'POST' }));
    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('returns 401 on missing or invalid Bearer token', async () => {
    vi.stubEnv('REVALIDATE_SECRET', secret);

    const missingRes = await POST(new Request('https://opora-dolg.ru/api/revalidate-news', { method: 'POST' }));
    expect(missingRes.status).toBe(401);

    const wrongRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: 'Bearer invalid-token-1234567890' },
      }),
    );
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.headers.get('Cache-Control')).toBe('no-store');
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('returns 400 on malformed JSON, invalid slugs/categories, or extra fields (.strict())', async () => {
    vi.stubEnv('REVALIDATE_SECRET', secret);

    const badJsonRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: '{broken',
      }),
    );
    expect(badJsonRes.status).toBe(400);

    const badCatRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ categories: ['unknown-rubric'] }),
      }),
    );
    expect(badCatRes.status).toBe(400);

    const badSlugRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ slugs: ['ab'] }),
      }),
    );
    expect(badSlugRes.status).toBe(400);

    const extraFieldRes = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ categories: ['mfo'], extra: 1 }),
      }),
    );
    expect(extraFieldRes.status).toBe(400);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('returns 200 with Cache-Control: no-store and revalidates hub, sitemap, RSS, categories, and slugs', async () => {
    vi.stubEnv('REVALIDATE_SECRET', secret);

    const res = await POST(
      new Request('https://opora-dolg.ru/api/revalidate-news', {
        method: 'POST',
        headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slugs: ['cb-isklyuchil-mfo-iz-reestra-2026-w53'],
          categories: ['reestr-cb', 'mfo'],
        }),
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = (await res.json()) as {
      revalidated: boolean;
      paths: string[];
      categoriesCount: number;
      slugsCount: number;
    };
    expect(body.revalidated).toBe(true);
    expect(body.paths).toEqual(['/', '/novosti', '/sitemap-novosti.xml', '/novosti/rss.xml']);
    expect(body.categoriesCount).toBe(2);
    expect(body.slugsCount).toBe(1);

    expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/novosti');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/sitemap-novosti.xml');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/novosti/rss.xml');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/novosti/rubrika/reestr-cb');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/novosti/rubrika/mfo');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/novosti/cb-isklyuchil-mfo-iz-reestra-2026-w53');
  });
});
