export interface RateLimiterOptions {
  maxRequests: number;
  windowMs: number;
  maxTrackedIps?: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface RateLimiter {
  check(ip: string, nowMs?: number): RateLimitCheckResult;
  reset(): void;
  size(): number;
}

const registeredLimiters = new Set<RateLimiter>();

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    for (const part of forwarded.split(',')) {
      const candidate = part.trim();
      if (candidate) return candidate;
    }
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const { maxRequests, windowMs } = options;
  const maxTrackedIps = options.maxTrackedIps ?? 5_000;
  const requestLogByIp = new Map<string, number[]>();

  const limiter: RateLimiter = {
    check(ip: string, nowMs: number = Date.now()): RateLimitCheckResult {
      const windowStart = nowMs - windowMs;

      if (requestLogByIp.size >= maxTrackedIps) {
        for (const [key, timestamps] of requestLogByIp.entries()) {
          const recentForKey = timestamps.filter((ts) => ts > windowStart);
          if (recentForKey.length === 0) {
            requestLogByIp.delete(key);
          } else {
            requestLogByIp.set(key, recentForKey);
          }
        }

        // If still over cap with active entries and tracking a brand-new IP, evict oldest keys
        if (!requestLogByIp.has(ip)) {
          while (requestLogByIp.size >= maxTrackedIps) {
            const oldestKey = requestLogByIp.keys().next().value;
            if (oldestKey === undefined) break;
            requestLogByIp.delete(oldestKey);
          }
        }
      }

      const existing = requestLogByIp.get(ip) ?? [];
      const recent = existing.filter((ts) => ts > windowStart);

      if (recent.length >= maxRequests) {
        const oldest = recent[0] ?? nowMs;
        const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
        requestLogByIp.set(ip, recent);
        return { allowed: false, retryAfterSec };
      }

      recent.push(nowMs);
      requestLogByIp.set(ip, recent);
      return { allowed: true, retryAfterSec: 0 };
    },

    reset(): void {
      requestLogByIp.clear();
    },

    size(): number {
      return requestLogByIp.size;
    },
  };

  registeredLimiters.add(limiter);
  return limiter;
}

export function resetAllRateLimitersForTests(): void {
  for (const limiter of registeredLimiters) {
    limiter.reset();
  }
}
