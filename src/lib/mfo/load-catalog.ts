import { and, desc, eq } from 'drizzle-orm';
import { offers } from '../../db/schema';
import { normalizeInn } from '../cbr/normalize';
import { getOfferPartners, hasDatabaseUrl } from '../env';
import { getPublicMfoOffer, type PublicMfoOffer } from './catalog';
import { loadCbrProfilesByInns } from './cbr-enrichment';
import { loadOfferFeedbackBySlugs } from './offer-feedback';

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
      return offer && (includeNonResidentOnly || !offer.intentTags?.includes('non_resident_only')) ? [offer] : [];
    });

    if (parsed.length === 0) return [];

    const [cbrProfiles, feedbackMap] = await Promise.all([
      loadCbrProfilesByInns(parsed.map((o) => o.inn)),
      loadOfferFeedbackBySlugs(parsed.map((o) => o.slug)),
    ]);

    return parsed.map((offer) => {
      const inn = normalizeInn(offer.inn);
      const cbrProfile = inn ? (cbrProfiles.get(inn) ?? null) : null;
      const feedbackSummary = feedbackMap.get(offer.slug) ?? null;
      return {
        ...offer,
        ...(cbrProfile ? { cbrProfile } : {}),
        ...(feedbackSummary ? { feedbackSummary } : {}),
      };
    });
  } catch {
    return null;
  }
}
