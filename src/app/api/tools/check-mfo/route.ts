import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runMfoCheck } from '@/lib/cbr/check-mfo';
import { createRateLimiter, extractClientIp } from '@/lib/rate-limit';

const querySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, 'Введите минимум 2 символа (ИНН, ОГРН, регномер, сайт или название)')
    .max(120, 'Запрос слишком длинный (максимум 120 символов)'),
});

const rateLimiter = createRateLimiter({
  maxRequests: 30,
  windowMs: 60_000,
  maxTrackedIps: 5_000,
});

export async function GET(request: Request) {
  const ip = extractClientIp(request);
  const rate = rateLimiter.check(ip);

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
