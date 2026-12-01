import { and, desc, eq, inArray } from 'drizzle-orm';
import { offers } from '../db/schema';
import { getOfferPartners, hasDatabaseUrl } from './env';
import { getOfferForPublication, type PublicOffer } from './offer-publication';

export async function loadPartnerOffers(categories: readonly Exclude<PublicOffer['category'], 'mfo'>[]): Promise<PublicOffer[] | null> {
  if (categories.length === 0 || !hasDatabaseUrl()) return [];
  const partners = getOfferPartners();
  if (partners.size === 0) return [];

  try {
    const { db } = await import('../db');
    const rows = await db.select().from(offers)
      .where(and(inArray(offers.category, [...categories]), eq(offers.isActive, true)))
      .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

    return rows.flatMap((row) => {
      const publication = getOfferForPublication(row, partners.get(row.slug));
      return publication ? [publication.offer] : [];
    });
  } catch {
    return null;
  }
}
