import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runMfoCheck } from '@/lib/cbr/check-mfo';

const querySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, 'Введите минимум 2 символа (ИНН, ОГРН, регномер, сайт или название)')
    .max(120, 'Запрос слишком длинный (максимум 120 символов)'),
});

const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_TRACKED_IPS = 5_000;

const requestLogByIp = new Map<string, number[]>();

function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function checkRateLimit(ip: string, nowMs: number): { allowed: boolean; retryAfterSec: number } {
  const windowStart = nowMs - RATE_LIMIT_WINDOW_MS;

  if (requestLogByIp.size > MAX_TRACKED_IPS) {
    for (const [key, timestamps] of requestLogByIp.entries()) {
      const recent = timestamps.filter((ts) => ts > windowStart);
      if (recent.length === 0) {
        requestLogByIp.delete(key);
      } else {
        requestLogByIp.set(key, recent);
      }
    }
  }

  const existing = requestLogByIp.get(ip) ?? [];
  const recent = existing.filter((ts) => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    requestLogByIp.set(ip, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(nowMs);
  requestLogByIp.set(ip, recent);
  return { allowed: true, retryAfterSec: 0 };
}

export async function GET(request: Request) {
  const ip = extractClientIp(request);
  const rate = checkRateLimit(ip, Date.now());

  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Слишком много запросов. Повторите проверку через минуту.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.retryAfterSec),
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({ q: searchParams.get('q') ?? '' });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Некорректный параметр запроса';
    return NextResponse.json(
      { error: message },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const result = await runMfoCheck(parsed.data.q);
    return NextResponse.json(result, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch (err) {
    console.error('[api/tools/check-mfo] Lookup error:', err);
    return NextResponse.json(
      { error: 'База реестра ЦБ РФ временно недоступна. Попробуйте повторить проверку чуть позже.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
