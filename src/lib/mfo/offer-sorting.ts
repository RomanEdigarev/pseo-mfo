import type { OfferCbrProfile } from './cbr-enrichment';

export const MAX_COMPARE_OFFERS = 3;

export const MFO_SORT_OPTIONS = [
  { key: 'default', label: 'По умолчанию' },
  { key: 'rate_asc', label: 'Ставка / ПСК' },
  { key: 'max_amount_desc', label: 'Макс. сумма' },
  { key: 'max_term_desc', label: 'Срок' },
  { key: 'zero_pct_first', label: 'Первый 0%' },
  { key: 'cbr_tenure_desc', label: 'Стаж в ЦБ' },
] as const;

export type MfoSortKey = (typeof MFO_SORT_OPTIONS)[number]['key'];

export interface SortableMfoOfferItem {
  offer: {
    dailyRatePct: number;
    maxAmountRub: number;
    maxTermDays: number;
    isZeroPercentFirstLoan: boolean;
    cbrProfile?: OfferCbrProfile | null;
  };
  position: number;
  zeroPercentApplied: boolean;
  repayment?: {
    amountRub: number;
    totalReturnRub: number;
  } | null;
}

function compareStablePosition(
  aPos: number,
  bPos: number,
  aIdx: number,
  bIdx: number,
): number {
  return aPos - bPos || aIdx - bIdx;
}

function getEffectiveOverpayment(item: SortableMfoOfferItem): number | null {
  if (!item.repayment) return null;
  if (item.zeroPercentApplied) return 0;
  return item.repayment.totalReturnRub - item.repayment.amountRub;
}

export function sortMfoOfferItems<T extends SortableMfoOfferItem>(
  items: readonly T[],
  sortKey: MfoSortKey,
): T[] {
  const indexed = items.map((item, idx) => ({ item, idx }));

  if (sortKey === 'default') {
    return indexed
      .sort((a, b) => compareStablePosition(a.item.position, b.item.position, a.idx, b.idx))
      .map((entry) => entry.item);
  }

  return indexed
    .sort((a, b) => {
      let diff = 0;

      switch (sortKey) {
        case 'rate_asc': {
          const aZero = a.item.zeroPercentApplied ? 0 : 1;
          const bZero = b.item.zeroPercentApplied ? 0 : 1;
          diff = aZero - bZero;
          if (diff === 0) {
            diff = a.item.offer.dailyRatePct - b.item.offer.dailyRatePct;
          }
          if (diff === 0) {
            const aOver = getEffectiveOverpayment(a.item);
            const bOver = getEffectiveOverpayment(b.item);
            if (aOver !== null && bOver !== null) {
              diff = aOver - bOver;
            }
          }
          break;
        }

        case 'max_amount_desc': {
          diff = b.item.offer.maxAmountRub - a.item.offer.maxAmountRub;
          break;
        }

        case 'max_term_desc': {
          diff = b.item.offer.maxTermDays - a.item.offer.maxTermDays;
          break;
        }

        case 'zero_pct_first': {
          const aRank = a.item.zeroPercentApplied
            ? 2
            : a.item.offer.isZeroPercentFirstLoan
              ? 1
              : 0;
          const bRank = b.item.zeroPercentApplied
            ? 2
            : b.item.offer.isZeroPercentFirstLoan
              ? 1
              : 0;
          diff = bRank - aRank;
          break;
        }

        case 'cbr_tenure_desc': {
          const aDate = a.item.offer.cbrProfile?.registeredAt ?? null;
          const bDate = b.item.offer.cbrProfile?.registeredAt ?? null;
          if (aDate && bDate) {
            diff = aDate.localeCompare(bDate);
          } else if (aDate && !bDate) {
            diff = -1;
          } else if (!aDate && bDate) {
            diff = 1;
          }
          break;
        }
      }

      if (diff !== 0) return diff;
      return compareStablePosition(a.item.position, b.item.position, a.idx, b.idx);
    })
    .map((entry) => entry.item);
}
