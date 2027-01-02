import { and, desc, eq } from 'drizzle-orm';
import { offers } from '../../db/schema';
import { normalizeInn } from '../cbr/normalize';
import { getOfferPartners, hasDatabaseUrl } from '../env';
import { getPublicMfoOffer, type PublicMfoOffer } from './catalog';
import { loadCbrProfilesByInns } from './cbr-enrichment';
import { computeBayesianProfitRankScore } from './epc-rotator';
import { loadOffer30dPerformanceStats } from './load-epc-stats';
import { loadOfferFeedbackBySlugs } from './offer-feedback';
import { computeOfferProfitScore } from './offer-sorting';

export async function loadMfoCatalog(includeNonResidentOnly = false): Promise<PublicMfoOffer[] | null> {
  if (!hasDatabaseUrl()) return [];
  const partners = getOfferPartners();
  if (partners.size === 0) return [];

  try {
    const { db } = await import('../../db');
    const rows = await db.select().from(offers)
      .where(and(eq(offers.category, 'mfo'), eq(offers.isActive, true)))
      .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

    const parsed = rows.flatMap((row) => {
      const offer = getPublicMfoOffer(row, partners.get(row.slug));
      if (!offer || (!includeNonResidentOnly && offer.intentTags?.includes('non_resident_only'))) {
        return [];
      }
      const expectedPayoutRub = Number.parseFloat(row.expectedPayoutRub);
      return [
        {
          offer,
          expectedPayoutRub: Number.isFinite(expectedPayoutRub) ? Math.max(0, expectedPayoutRub) : 0,
        },
      ];
    });

    if (parsed.length === 0) return [];

    const [cbrProfiles, feedbackMap, perfMap] = await Promise.all([
      loadCbrProfilesByInns(parsed.map(({ offer }) => offer.inn)),
      loadOfferFeedbackBySlugs(parsed.map(({ offer }) => offer.slug)),
      loadOffer30dPerformanceStats(parsed.map(({ offer }) => offer.id)),
    ]);

    return parsed
      .map(({ offer, expectedPayoutRub }) => {
        const inn = normalizeInn(offer.inn);
        const cbrProfile = inn ? (cbrProfiles.get(inn) ?? null) : null;
        const feedbackSummary = feedbackMap.get(offer.slug) ?? null;
        const perf = perfMap.get(offer.id);
        const hasBayesianSignals = expectedPayoutRub > 0 || (perf?.real30dClicks ?? 0) > 0;
        const bayesianRankScore = hasBayesianSignals
          ? computeBayesianProfitRankScore({
              expectedPayoutRub,
              approvalRatePct: offer.approvalRatePct,
              priorityWeight: offer.priorityWeight,
              isZeroPercentFirstLoan: offer.isZeroPercentFirstLoan,
              epcRub: offer.epcRub,
              real30dClicks: perf?.real30dClicks ?? 0,
              real30dApprovedRub: perf?.real30dApprovedRub ?? 0,
            })
          : undefined;

        return {
          ...offer,
          ...(cbrProfile ? { cbrProfile } : {}),
          ...(feedbackSummary ? { feedbackSummary } : {}),
          ...(bayesianRankScore !== undefined ? { bayesianRankScore } : {}),
        };
      })
      .sort((a, b) => {
        const scoreDiff = computeOfferProfitScore(b) - computeOfferProfitScore(a);
        if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
        return b.priorityWeight - a.priorityWeight || a.id - b.id;
      });
  } catch {
    return null;
  }
}
