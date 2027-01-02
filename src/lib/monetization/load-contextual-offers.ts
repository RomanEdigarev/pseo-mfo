import type { OfferCardOffer } from '@/components/offer-card';
import { hasDatabaseUrl } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import {
  selectContextualOffers,
  type ContextualOfferPool,
  type ContextualOfferPreset,
} from './contextual-offers';

/**
 * Серверный загрузчик общего пула активных офферов для контекстных витрин.
 * Безопасно возвращает пустые массивы при отсутствии `DATABASE_URL` (например, на `next build`).
 */
export async function loadContextualOfferPool(): Promise<ContextualOfferPool> {
  if (!hasDatabaseUrl()) {
    return { mfoOffers: [], partnerOffers: [] };
  }

  const [mfoCatalog, partnerOffers] = await Promise.all([
    loadMfoCatalog(false),
    loadPartnerOffers(['bfl', 'refinance', 'credit_card']),
  ]);

  return {
    mfoOffers: mfoCatalog ?? [],
    partnerOffers: partnerOffers ?? [],
  };
}

export async function loadContextualOffers(
  preset: ContextualOfferPreset,
  limit = 3,
): Promise<OfferCardOffer[]> {
  const pool = await loadContextualOfferPool();
  return selectContextualOffers(pool, preset, limit);
}
