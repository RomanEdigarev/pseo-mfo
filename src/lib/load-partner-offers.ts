import { and, desc, eq, inArray } from 'drizzle-orm';
import { offers } from '../db/schema';
import { getOfferPartners, hasDatabaseUrl } from './env';
import { computeBayesianBlendedEpcRub } from './mfo/epc-rotator';
import { loadOffer30dPerformanceStats } from './mfo/load-epc-stats';
import { loadOfferFeedbackBySlugs } from './mfo/offer-feedback';
import { getOfferForPublication, type PublicOffer } from './offer-publication';

export async function loadPartnerOffers(
  categories: readonly Exclude<PublicOffer['category'], 'mfo'>[],
): Promise<PublicOffer[] | null> {
  if (categories.length === 0 || !hasDatabaseUrl()) return [];
  const partners = getOfferPartners();
  if (partners.size === 0) return [];

  try {
    const { db } = await import('../db');
    const rows = await db
      .select()
      .from(offers)
      .where(and(inArray(offers.category, [...categories]), eq(offers.isActive, true)))
      .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

    const published = rows.flatMap((row) => {
      const publication = getOfferForPublication(row, partners.get(row.slug));
      if (!publication) return [];
      const expectedPayoutRub = Number.parseFloat(row.expectedPayoutRub);
      const epcRub = Number.parseFloat(row.epcRub);
      return [
        {
          slug: row.slug,
          offer: publication.offer,
          priorityWeight: row.priorityWeight,
          approvalRatePct: row.approvalRatePct,
          epcRub: Number.isFinite(epcRub) ? Math.max(0, epcRub) : 0,
          expectedPayoutRub: Number.isFinite(expectedPayoutRub) ? Math.max(0, expectedPayoutRub) : 0,
        },
      ];
    });

    if (published.length === 0) return [];

    const [feedbackMap, perfMap] = await Promise.all([
      loadOfferFeedbackBySlugs(published.map((item) => item.slug)),
      loadOffer30dPerformanceStats(published.map((item) => item.offer.id)),
    ]);

    return published
      .map((entry) => {
        const perf = perfMap.get(entry.offer.id);
        const blendedEpc = computeBayesianBlendedEpcRub({
          expectedPayoutRub: entry.expectedPayoutRub,
          approvalRatePct: entry.approvalRatePct,
          priorityWeight: entry.priorityWeight,
          epcRub: entry.epcRub,
          real30dClicks: perf?.real30dClicks ?? 0,
          real30dApprovedRub: perf?.real30dApprovedRub ?? 0,
        });
        const feedbackSummary = feedbackMap.get(entry.slug) ?? null;
        return {
          blendedEpc,
          priorityWeight: entry.priorityWeight,
          offer: {
            ...entry.offer,
            slug: entry.slug,
            ...(feedbackSummary ? { feedbackSummary } : {}),
          },
        };
      })
      .sort(
        (a, b) =>
          b.blendedEpc - a.blendedEpc ||
          b.priorityWeight - a.priorityWeight ||
          a.offer.id - b.offer.id,
      )
      .map((entry) => entry.offer);
  } catch {
    return null;
  }
}
