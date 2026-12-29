import { and, desc, eq, inArray } from 'drizzle-orm';
import { offers } from '@/db/schema';
import { normalizeInn } from '@/lib/cbr/normalize';
import { getOfferPartners, hasDatabaseUrl } from '@/lib/env';
import { getPublicMfoOffer } from '@/lib/mfo/catalog';
import { loadCbrProfilesByInns } from '@/lib/mfo/cbr-enrichment';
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
          inArray(offers.category, ['mfo', 'credit_card', 'refinance']),
          eq(offers.isActive, true),
        ),
      )
      .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

    const mfoInns = rows.filter((r) => r.category === 'mfo').map((r) => r.inn);
    const [cbrProfiles, feedbackMap] = await Promise.all([
      loadCbrProfilesByInns(mfoInns),
      loadOfferFeedbackBySlugs(rows.map((r) => r.slug)),
    ]);

    const result: PrescoringOfferDto[] = [];

    for (const row of rows) {
      const partner = partners.get(row.slug);
      if (!partner) continue;

      const feedbackSummary = feedbackMap.get(row.slug) ?? null;

      if (row.category === 'mfo') {
        const mfo = getPublicMfoOffer(row, partner);
        if (!mfo) continue;
        const inn = normalizeInn(mfo.inn);
        const cbrProfile = inn ? (cbrProfiles.get(inn) ?? null) : null;
        result.push({
          ...mfo,
          ...(cbrProfile ? { cbrProfile } : {}),
          ...(feedbackSummary ? { feedbackSummary } : {}),
          slug: mfo.slug,
          isActive: mfo.isActive,
          priorityWeight: mfo.priorityWeight,
          epcRub: mfo.epcRub,
          features: row.features ?? [],
        });
      } else {
        const pub = getOfferForPublication(row, partner);
        if (!pub || pub.offer.category === 'bfl') continue;
        result.push({
          ...pub.offer,
          ...(feedbackSummary ? { feedbackSummary } : {}),
          slug: row.slug,
          isActive: row.isActive,
          priorityWeight: row.priorityWeight,
          epcRub: Number(row.epcRub) || 0,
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
