import { NextResponse } from 'next/server';
import { z } from 'zod';
import { searchMfoDirectory } from '@/lib/mfo/directory-store';
import { createRateLimiter, extractClientIp } from '@/lib/rate-limit';

const querySchema = z.object({
  q: z.string().trim().min(2).max(120),
});

const rateLimiter = createRateLimiter({
  maxRequests: 60,
  windowMs: 60_000,
  maxTrackedIps: 5_000,
});

export async function GET(request: Request) {
  const ip = extractClientIp(request);
  const rate = rateLimiter.check(ip);

  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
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
    return NextResponse.json(
      { error: 'Введите минимум 2 символа' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const items = searchMfoDirectory(parsed.data.q, 20);
  return NextResponse.json(
    { query: parsed.data.q, items },
    {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
