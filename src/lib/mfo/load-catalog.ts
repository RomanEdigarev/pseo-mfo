import { and, desc, eq } from 'drizzle-orm';
import { offers } from '../../db/schema';
import { getOfferPartners, hasDatabaseUrl } from '../env';
import { getPublicMfoOffer, type PublicMfoOffer } from './catalog';

export async function loadMfoCatalog(includeNonResidentOnly = false): Promise<PublicMfoOffer[] | null> {
  if (!hasDatabaseUrl()) return [];
  const partners = getOfferPartners();
  if (partners.size === 0) return [];

  try {
    const { db } = await import('../../db');
    const rows = await db.select().from(offers)
      .where(and(eq(offers.category, 'mfo'), eq(offers.isActive, true)))
      .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

    return rows.flatMap((row) => {
      const offer = getPublicMfoOffer(row, partners.get(row.slug));
      return offer && (includeNonResidentOnly || !offer.intentTags?.includes('non_resident_only')) ? [offer] : [];
    });
  } catch {
    return null;
  }
}
