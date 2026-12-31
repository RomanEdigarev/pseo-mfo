import { inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { offerFeedbackEvents } from '@/db/schema';
import { hasDatabaseUrl } from '@/lib/env';

export const MIN_FEEDBACK_DISPLAY_COUNT = 5;

export const offerFeedbackOutcomes = [
  'approved',
  'rejected',
  'approved_after_bfl',
  'upsell_imposed',
] as const;
export type OfferFeedbackOutcome = (typeof offerFeedbackOutcomes)[number];

export const offerFeedbackEventSchema = z
  .object({
    offer_slug: z.string().regex(/^[a-z0-9-]{2,80}$/),
    page_slug: z.string().regex(/^[a-z0-9-]{1,120}$/),
    outcome: z.enum(offerFeedbackOutcomes),
  })
  .strict();

export type OfferFeedbackEventPayload = z.infer<typeof offerFeedbackEventSchema>;

export interface OfferFeedbackSummary {
  approvedCount: number;
  rejectedCount: number;
  approvedAfterBflCount: number;
  upsellImposedCount: number;
  totalCount: number;
  showCounts: boolean;
}

export function buildOfferFeedbackSummary(
  approvedCount: number,
  rejectedCount: number,
  approvedAfterBflCount = 0,
  upsellImposedCount = 0,
): OfferFeedbackSummary {
  const safeApproved = Number.isFinite(approvedCount) ? Math.max(0, Math.trunc(approvedCount)) : 0;
  const safeRejected = Number.isFinite(rejectedCount) ? Math.max(0, Math.trunc(rejectedCount)) : 0;
  const safeBfl = Number.isFinite(approvedAfterBflCount)
    ? Math.max(0, Math.trunc(approvedAfterBflCount))
    : 0;
  const safeUpsell = Number.isFinite(upsellImposedCount)
    ? Math.max(0, Math.trunc(upsellImposedCount))
    : 0;
  const totalCount = safeApproved + safeRejected + safeBfl + safeUpsell;

  return {
    approvedCount: safeApproved,
    rejectedCount: safeRejected,
    approvedAfterBflCount: safeBfl,
    upsellImposedCount: safeUpsell,
    totalCount,
    showCounts: totalCount >= MIN_FEEDBACK_DISPLAY_COUNT,
  };
}

export async function loadOfferFeedbackBySlugs(
  slugs: readonly string[],
): Promise<Map<string, OfferFeedbackSummary>> {
  const result = new Map<string, OfferFeedbackSummary>();
  if (slugs.length === 0 || !hasDatabaseUrl()) return result;

  const uniqueSlugs = [
    ...new Set(slugs.map((s) => s.trim()).filter((s) => s.length > 0)),
  ];
  if (uniqueSlugs.length === 0) return result;

  try {
    const { db } = await import('@/db');
    const rows = await db
      .select({
        offerSlug: offerFeedbackEvents.offerSlug,
        outcome: offerFeedbackEvents.outcome,
        cnt: sql<number>`count(*)::int`,
      })
      .from(offerFeedbackEvents)
      .where(inArray(offerFeedbackEvents.offerSlug, uniqueSlugs))
      .groupBy(offerFeedbackEvents.offerSlug, offerFeedbackEvents.outcome);

    const counts = new Map<
      string,
      { approved: number; rejected: number; approvedAfterBfl: number; upsellImposed: number }
    >();
    for (const row of rows) {
      const bucket = counts.get(row.offerSlug) ?? {
        approved: 0,
        rejected: 0,
        approvedAfterBfl: 0,
        upsellImposed: 0,
      };
      const value = Number(row.cnt) || 0;
      if (row.outcome === 'approved') {
        bucket.approved += value;
      } else if (row.outcome === 'rejected') {
        bucket.rejected += value;
      } else if (row.outcome === 'approved_after_bfl') {
        bucket.approvedAfterBfl += value;
      } else if (row.outcome === 'upsell_imposed') {
        bucket.upsellImposed += value;
      }
      counts.set(row.offerSlug, bucket);
    }

    for (const [slug, bucket] of counts.entries()) {
      result.set(
        slug,
        buildOfferFeedbackSummary(
          bucket.approved,
          bucket.rejected,
          bucket.approvedAfterBfl,
          bucket.upsellImposed,
        ),
      );
    }
  } catch {
    // Graceful fallback during static build or when feedback table is unavailable
    return new Map();
  }

  return result;
}
