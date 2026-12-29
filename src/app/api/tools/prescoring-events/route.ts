import { NextResponse } from 'next/server';
import { prescoringEvents } from '@/db/schema';
import { prescoringEventSchema } from '@/lib/calculators/prescoring-events';
import { createRateLimiter, extractClientIp } from '@/lib/rate-limit';

const rateLimiter = createRateLimiter({
  maxRequests: 60,
  windowMs: 60_000,
  maxTrackedIps: 5_000,
});

export async function POST(request: Request) {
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const parsed = prescoringEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid prescoring event payload' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const { db } = await import('@/db');
    await db.insert(prescoringEvents).values({
      pagePath: parsed.data.page_path,
      eventType: parsed.data.event_type,
      scoreBand: parsed.data.score_band,
      routeCode: parsed.data.route_code,
      stopFactorCode: parsed.data.stop_factor_code ?? null,
      offerSlug: parsed.data.offer_slug ?? null,
    });
    return new Response(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[api/tools/prescoring-events] Failed to persist event:', err);
    return NextResponse.json(
      { error: 'Unable to record event' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
