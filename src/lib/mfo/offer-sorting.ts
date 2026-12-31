import { getCbrComplaintIndicator } from './cbr-complaints';
import type { OfferCbrProfile } from './cbr-enrichment';

export const MAX_COMPARE_OFFERS = 3;

export const MFO_SORT_OPTIONS = [
  { key: 'complaints_asc', label: 'Минимум жалоб ЦБ' },
  { key: 'overpayment_asc', label: 'Минимум переплаты' },
  { key: 'psk_asc', label: 'Минимальная ПСК' },
  { key: 'rate_asc', label: 'Ставка от 0%' },
  { key: 'amount_desc', label: 'Максимальная сумма' },
  { key: 'term_desc', label: 'Максимальный срок' },
] as const;

export type MfoSortKey = (typeof MFO_SORT_OPTIONS)[number]['key'];

export interface SortableMfoOfferItem {
  offer: {
    inn?: string;
    legalEntity?: string;
    dailyRatePct: number;
    maxAmountRub: number;
    maxTermDays: number;
    isZeroPercentFirstLoan: boolean;
    pskText?: string;
    termsVerifiedAt?: string | null;
    firstLoanPromotion?: unknown;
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

/**
 * Вес жалоб ЦБ РФ для сортировки по возрастанию:
 * unranked (отсутствует в антирэнкинге ЦБ) -> -1, далее по возрастанию indexValue.
 * Если данные по ИНН отсутствуют в обоих источниках, организация уходит в конец (Infinity).
 */
export function resolveOfferComplaintsSortWeight(
  offer: Pick<SortableMfoOfferItem['offer'], 'inn' | 'cbrProfile'>,
): number {
  if (offer.cbrProfile && 'complaintsIndexValue' in offer.cbrProfile) {
    const val = offer.cbrProfile.complaintsIndexValue;
    if (val === null) return -1;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  }

  if (offer.inn) {
    const indicator = getCbrComplaintIndicator(offer.inn);
    if (indicator !== null) {
      return indicator.value === null ? -1 : indicator.value;
    }
  }

  return Number.POSITIVE_INFINITY;
}

function computeCompletenessScore(offer: SortableMfoOfferItem['offer']): number {
  let score = 0;
  if (offer.cbrProfile) score += 2;
  if (offer.termsVerifiedAt) score += 1;
  if (offer.firstLoanPromotion) score += 1;
  if (offer.pskText) score += 1;
  return score;
}

function getEffectiveOverpayment(item: SortableMfoOfferItem): number | null {
  if (item.zeroPercentApplied) return 0;
  if (!item.repayment) return null;
  return Math.max(0, item.repayment.totalReturnRub - item.repayment.amountRub);
}

/**
 * Извлекает нижнюю и верхнюю границы ПСК из строки вида «ПСК 0–292% годовых»
 * или «ПСК 29,9–292,000% годовых».
 */
export function parsePskBounds(
  pskText: string | undefined,
  zeroPercentApplied = false,
): { min: number; max: number } {
  if (!pskText) {
    return zeroPercentApplied
      ? { min: 0, max: Number.POSITIVE_INFINITY }
      : { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY };
  }

  const matches = pskText.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const nums = matches
    .map((raw) => Number.parseFloat(raw.replace(',', '.')))
    .filter((num) => Number.isFinite(num) && num >= 0);

  if (nums.length === 0) {
    return zeroPercentApplied
      ? { min: 0, max: Number.POSITIVE_INFINITY }
      : { min: Number.POSITIVE_INFINITY, max: Number.POSITIVE_INFINITY };
  }

  const minRaw = Math.min(...nums);
  const maxRaw = Math.max(...nums);
  return {
    min: zeroPercentApplied ? 0 : minRaw,
    max: maxRaw,
  };
}

/**
 * Возвращает true, если партнёрская организация является МКК без обязательной ЕБС сейчас
 * (переход для МКК — 1 марта 2027 года).
 */
export function isPartnerMkkNoEbsNow(
  offer: Pick<SortableMfoOfferItem['offer'], 'cbrProfile' | 'legalEntity'>,
): boolean {
  if (offer.cbrProfile) {
    return (
      offer.cbrProfile.mfoType === 'mkk' &&
      offer.cbrProfile.ebsPhase !== 'mandatory_active'
    );
  }
  return Boolean(offer.legalEntity && /\bМКК\b/iu.test(offer.legalEntity));
}

export function sortMfoOfferItems<T extends SortableMfoOfferItem>(
  items: readonly T[],
  sortKey: MfoSortKey,
): T[] {
  const indexed = items.map((item, idx) => ({ item, idx }));

  return indexed
    .sort((a, b) => {
      let diff = 0;

      switch (sortKey) {
        case 'complaints_asc': {
          const aWeight = resolveOfferComplaintsSortWeight(a.item.offer);
          const bWeight = resolveOfferComplaintsSortWeight(b.item.offer);
          diff = aWeight - bWeight;
          if (diff === 0) {
            diff = computeCompletenessScore(b.item.offer) - computeCompletenessScore(a.item.offer);
          }
          if (diff === 0) {
            const aDate = a.item.offer.cbrProfile?.registeredAt ?? null;
            const bDate = b.item.offer.cbrProfile?.registeredAt ?? null;
            if (aDate && bDate) {
              diff = aDate.localeCompare(bDate);
            } else if (aDate && !bDate) {
              diff = -1;
            } else if (!aDate && bDate) {
              diff = 1;
            }
          }
          break;
        }

        case 'overpayment_asc': {
          const aOver = getEffectiveOverpayment(a.item);
          const bOver = getEffectiveOverpayment(b.item);
          if (aOver !== null && bOver !== null) {
            diff = aOver - bOver;
          } else if (aOver !== null) {
            diff = -1;
          } else if (bOver !== null) {
            diff = 1;
          }
          if (diff === 0) {
            diff = a.item.offer.dailyRatePct - b.item.offer.dailyRatePct;
          }
          break;
        }

        case 'psk_asc': {
          const aPsk = parsePskBounds(a.item.offer.pskText, a.item.zeroPercentApplied);
          const bPsk = parsePskBounds(b.item.offer.pskText, b.item.zeroPercentApplied);
          diff = aPsk.min - bPsk.min;
          if (diff === 0) {
            diff = aPsk.max - bPsk.max;
          }
          if (diff === 0) {
            diff = a.item.offer.dailyRatePct - b.item.offer.dailyRatePct;
          }
          break;
        }

        case 'rate_asc': {
          const aPromoRank = a.item.zeroPercentApplied
            ? 0
            : a.item.offer.isZeroPercentFirstLoan
              ? 1
              : 2;
          const bPromoRank = b.item.zeroPercentApplied
            ? 0
            : b.item.offer.isZeroPercentFirstLoan
              ? 1
              : 2;
          diff = aPromoRank - bPromoRank;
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

        case 'amount_desc': {
          diff = b.item.offer.maxAmountRub - a.item.offer.maxAmountRub;
          break;
        }

        case 'term_desc': {
          diff = b.item.offer.maxTermDays - a.item.offer.maxTermDays;
          break;
        }
      }

      if (diff !== 0) return diff;
      return compareStablePosition(a.item.position, b.item.position, a.idx, b.idx);
    })
    .map((entry) => entry.item);
}
