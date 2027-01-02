import { and, desc, eq, inArray } from 'drizzle-orm';
import { offers } from '@/db/schema';
import { normalizeInn } from '@/lib/cbr/normalize';
import { getOfferPartners, hasDatabaseUrl } from '@/lib/env';
import { getPublicMfoOffer } from '@/lib/mfo/catalog';
import { loadCbrProfilesByInns } from '@/lib/mfo/cbr-enrichment';
import { computeBayesianProfitRankScore } from '@/lib/mfo/epc-rotator';
import { loadOffer30dPerformanceStats } from '@/lib/mfo/load-epc-stats';
import { loadOfferFeedbackBySlugs } from '@/lib/mfo/offer-feedback';
import { getOfferForPublication } from '@/lib/offer-publication';
import type { PrescoringOfferDto } from './prescoring-offers';

export async function loadPrescoringOfferCatalog(): Promise<PrescoringOfferDto[]> {
  if (!hasDatabaseUrl()) return [];
  const partners = getOfferPartners();
  if (partners.size === 0) return [];

  try {
    const { db } = await import('@/db');
    const rows = await db
      .select()
      .from(offers)
      .where(
        and(
          inArray(offers.category, ['mfo', 'credit_card', 'refinance', 'debit_card', 'bfl']),
          eq(offers.isActive, true),
        ),
      )
      .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

    const mfoInns = rows.filter((r) => r.category === 'mfo').map((r) => r.inn);
    const [cbrProfiles, feedbackMap, perfMap] = await Promise.all([
      loadCbrProfilesByInns(mfoInns),
      loadOfferFeedbackBySlugs(rows.map((r) => r.slug)),
      loadOffer30dPerformanceStats(rows.map((r) => r.id)),
    ]);

    const result: PrescoringOfferDto[] = [];

    for (const row of rows) {
      const partner = partners.get(row.slug);
      if (!partner) continue;

      const feedbackSummary = feedbackMap.get(row.slug) ?? null;
      const perf = perfMap.get(row.id);
      const expectedPayoutRub = Number.parseFloat(row.expectedPayoutRub);
      const safeExpectedPayout = Number.isFinite(expectedPayoutRub)
        ? Math.max(0, expectedPayoutRub)
        : 0;
      const safeEpcRub = Number(row.epcRub) || 0;
      const hasBayesianSignals = safeExpectedPayout > 0 || (perf?.real30dClicks ?? 0) > 0;
      const bayesianRankScore = hasBayesianSignals
        ? computeBayesianProfitRankScore({
            expectedPayoutRub: safeExpectedPayout,
            approvalRatePct: row.approvalRatePct,
            priorityWeight: row.priorityWeight,
            isZeroPercentFirstLoan: row.isZeroPercentFirstLoan,
            epcRub: safeEpcRub,
            real30dClicks: perf?.real30dClicks ?? 0,
            real30dApprovedRub: perf?.real30dApprovedRub ?? 0,
          })
        : undefined;

      if (row.category === 'mfo') {
        const mfo = getPublicMfoOffer(row, partner);
        if (!mfo) continue;
        const inn = normalizeInn(mfo.inn);
        const cbrProfile = inn ? (cbrProfiles.get(inn) ?? null) : null;
        result.push({
          ...mfo,
          ...(cbrProfile ? { cbrProfile } : {}),
          ...(feedbackSummary ? { feedbackSummary } : {}),
          ...(bayesianRankScore !== undefined ? { bayesianRankScore } : {}),
          slug: mfo.slug,
          isActive: mfo.isActive,
          priorityWeight: mfo.priorityWeight,
          epcRub: mfo.epcRub,
          features: row.features ?? [],
        });
      } else {
        const pub = getOfferForPublication(row, partner);
        if (!pub) continue;
        result.push({
          ...pub.offer,
          ...(feedbackSummary ? { feedbackSummary } : {}),
          ...(bayesianRankScore !== undefined ? { bayesianRankScore } : {}),
          slug: row.slug,
          isActive: row.isActive,
          priorityWeight: row.priorityWeight,
          epcRub: safeEpcRub,
          minTermDays: row.minTermDays,
          maxTermDays: row.maxTermDays,
          acceptsBadCredit: row.acceptsBadCredit,
          isZeroPercentFirstLoan: row.isZeroPercentFirstLoan,
          payoutMethods: row.payoutMethods,
          features: row.features ?? [],
        });
      }
    }

    return result;
  } catch {
    return [];
  }
}
