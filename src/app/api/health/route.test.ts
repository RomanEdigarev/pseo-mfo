import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

describe('GET /api/health', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns HTTP 200 with Cache-Control: no-store and release metadata without leaking secrets', async () => {
    vi.stubEnv('APP_RELEASE_SHA', 'abc1234');
    vi.stubEnv('APP_BUILD_TIME', '2026-12-09T15:00:00Z');
    vi.stubEnv('DATABASE_URL', 'postgresql://secret-user:secret-pass@db:5432/app_db');
    vi.stubEnv('POSTBACK_SECRET', 'super-secret-postback-token-value-123456');

    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');

    const raw = await response.text();
    const json = JSON.parse(raw) as Record<string, unknown>;
    expect(json).toEqual({
      status: 'ok',
      releaseSha: 'abc1234',
      buildTime: '2026-12-09T15:00:00Z',
    });
    expect(raw).not.toContain('secret-pass');
    expect(raw).not.toContain('super-secret-postback-token');
    expect(raw).not.toContain('DATABASE_URL');
    expect(raw).not.toContain('POSTBACK_SECRET');
  });

  it('falls back to unknown when release env vars are unset', async () => {
    vi.stubEnv('APP_RELEASE_SHA', '');
    vi.stubEnv('APP_BUILD_TIME', '');

    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      releaseSha: 'unknown',
      buildTime: 'unknown',
    });
  });
});
