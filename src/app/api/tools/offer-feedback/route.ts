import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { offerFeedbackEvents, offers } from '@/db/schema';
import { getMfoEntityBySlug } from '@/lib/mfo/directory-store';
import { offerFeedbackEventSchema } from '@/lib/mfo/offer-feedback';
import { createRateLimiter, extractClientIp } from '@/lib/rate-limit';

const rateLimiter = createRateLimiter({
  maxRequests: 30,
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

  const parsed = offerFeedbackEventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid feedback payload' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const { db } = await import('@/db');
    const [existing] = await db
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.slug, parsed.data.offer_slug), eq(offers.isActive, true)))
      .limit(1);

    const directoryEntity = existing ? null : getMfoEntityBySlug(parsed.data.offer_slug);
    if (!existing && !directoryEntity) {
      return NextResponse.json(
        { error: 'Offer not found' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    await db.insert(offerFeedbackEvents).values({
      offerSlug: parsed.data.offer_slug,
      pageSlug: parsed.data.page_slug,
      outcome: parsed.data.outcome,
    });

    return new Response(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[api/tools/offer-feedback] Failed to persist feedback:', err);
    return NextResponse.json(
      { error: 'Unable to record feedback' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
