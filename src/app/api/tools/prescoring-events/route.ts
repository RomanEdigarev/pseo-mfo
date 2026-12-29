import { NextResponse } from 'next/server';
import { prescoringEvents } from '@/db/schema';
import { prescoringEventSchema } from '@/lib/calculators/prescoring-events';

const RATE_LIMIT_MAX_REQUESTS = 60;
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

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const rate = checkRateLimit(ip, Date.now());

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
