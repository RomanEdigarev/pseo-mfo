import { describe, expect, it } from 'vitest';
import {
  createRateLimiter,
  extractClientIp,
  resetAllRateLimitersForTests,
} from '../rate-limit';

describe('extractClientIp', () => {
  it('takes the first non-empty IP from x-forwarded-for', () => {
    const req = new Request('https://opora-dolg.ru/api/tools/check-mfo', {
      headers: {
        'x-forwarded-for': '  198.51.100.42 , 10.0.0.1 , 127.0.0.1 ',
        'x-real-ip': '203.0.113.9',
      },
    });
    expect(extractClientIp(req)).toBe('198.51.100.42');
  });

  it('falls back to x-real-ip when x-forwarded-for is absent or blank', () => {
    const req = new Request('https://opora-dolg.ru/api/tools/check-mfo', {
      headers: {
        'x-forwarded-for': ' ,  ',
        'x-real-ip': ' 203.0.113.77 ',
      },
    });
    expect(extractClientIp(req)).toBe('203.0.113.77');
  });

  it('falls back to unknown when no client IP headers exist', () => {
    const req = new Request('https://opora-dolg.ru/api/tools/check-mfo');
    expect(extractClientIp(req)).toBe('unknown');
  });
});

describe('createRateLimiter', () => {
  it('isolates different IPs and returns accurate retryAfterSec on limit hit', () => {
    const limiter = createRateLimiter({ maxRequests: 2, windowMs: 60_000 });
    const t0 = 1_700_000_000_000;

    expect(limiter.check('198.51.100.1', t0)).toEqual({ allowed: true, retryAfterSec: 0 });
    expect(limiter.check('198.51.100.1', t0 + 5_000)).toEqual({ allowed: true, retryAfterSec: 0 });

    // Third request from IP A at t0 + 10s should be blocked with retryAfterSec = ceil((60000 - 10000)/1000) = 50
    expect(limiter.check('198.51.100.1', t0 + 10_000)).toEqual({
      allowed: false,
      retryAfterSec: 50,
    });

    // IP B must remain unaffected
    expect(limiter.check('198.51.100.2', t0 + 10_000)).toEqual({
      allowed: true,
      retryAfterSec: 0,
    });
  });

  it('recovers automatically once the sliding window expires', () => {
    const limiter = createRateLimiter({ maxRequests: 2, windowMs: 10_000 });
    const t0 = 1_700_000_000_000;

    expect(limiter.check('203.0.113.10', t0).allowed).toBe(true);
    expect(limiter.check('203.0.113.10', t0 + 2_000).allowed).toBe(true);
    expect(limiter.check('203.0.113.10', t0 + 3_000).allowed).toBe(false);

    // At t0 + 10_001ms, the first request expired -> slot opens up
    expect(limiter.check('203.0.113.10', t0 + 10_001)).toEqual({
      allowed: true,
      retryAfterSec: 0,
    });
  });

  it('prunes stale entries and bounds tracked IPs when exceeding maxTrackedIps', () => {
    const limiter = createRateLimiter({
      maxRequests: 5,
      windowMs: 10_000,
      maxTrackedIps: 3,
    });
    const t0 = 1_700_000_000_000;

    limiter.check('10.0.0.1', t0);
    limiter.check('10.0.0.2', t0);
    limiter.check('10.0.0.3', t0);
    expect(limiter.size()).toBe(3);

    // Within same window, inserting a 4th IP evicts oldest to stay within maxTrackedIps
    limiter.check('10.0.0.4', t0 + 1_000);
    expect(limiter.size()).toBeLessThanOrEqual(3);

    // After window expires, stale IPs are purged cleanly
    limiter.check('10.0.0.5', t0 + 20_000);
    expect(limiter.size()).toBe(1);

    resetAllRateLimitersForTests();
    expect(limiter.size()).toBe(0);
  });
});
