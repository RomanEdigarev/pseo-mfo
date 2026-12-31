import type { ComplaintsTier, MfoType } from './types';

export const SSR_INITIAL_REFERENCE_CARDS = 15;

/**
 * Справочная карточка МФО из реестра ЦБ РФ (строго без рекламы, erid, /api/go/ и выдуманных ставок).
 */
export interface HybridReferenceMfoItem {
  kind: 'reference';
  slug: string;
  ogrn: string;
  inn: string;
  regNumber: string;
  displayName: string;
  legalName: string;
  type: MfoType;
  wave: 1 | 2 | 3;
  marketAgeYears: number | null;
  registeredAt: string | null;
  region: string | null;
  complaints: {
    indexValue: number | null;
    tier: ComplaintsTier;
    periodLabel: string;
  };
  ebsRequiredNow: boolean;
  ebsDeadline: string;
  lastVerifiedAt: string;
  /** Явный инвариант 38-ФЗ: справочные карточки никогда не являются рекламой. */
  erid: null;
}

export function getComplaintsSortWeight(indexValue: number | null): number {
  return indexValue === null ? -1 : indexValue;
}

/**
 * Сортирует справочные МФО по минимуму жалоб ЦБ РФ (unranked -> green -> yellow -> red),
 * при равенстве — сначала Wave 1 и больший стаж в реестре ЦБ.
 */
export function sortHybridReferenceMfo(
  items: readonly HybridReferenceMfoItem[],
): HybridReferenceMfoItem[] {
  return [...items].sort((a, b) => {
    const aWeight = getComplaintsSortWeight(a.complaints.indexValue);
    const bWeight = getComplaintsSortWeight(b.complaints.indexValue);
    if (aWeight !== bWeight) return aWeight - bWeight;
    if (a.wave !== b.wave) return a.wave - b.wave;
    const aAge = a.marketAgeYears ?? -1;
    const bAge = b.marketAgeYears ?? -1;
    if (aAge !== bAge) return bAge - aAge;
    return a.slug.localeCompare(b.slug);
  });
}
