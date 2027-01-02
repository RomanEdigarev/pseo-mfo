import { estimateMfoOfferRepayment, type MfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getCbrComplaintIndicator } from '@/lib/mfo/cbr-complaints';
import {
  sortHybridReferenceMfo,
  type HybridReferenceMfoItem,
} from '@/lib/mfo/hybrid-types';
import { isPresetZeroPercentEligible } from '@/lib/mfo/intent';
import {
  computeOfferProfitScore,
  MFO_SORT_OPTIONS,
  parsePskBounds,
  resolveOfferComplaintsSortWeight,
  type MfoSortKey,
} from '@/lib/mfo/offer-sorting';
import type { CreditOffer } from '@/lib/offer-publication';

export type VitrinaSortKey = MfoSortKey;

export interface VitrinaQuickFilters {
  mkkNoEbs: boolean;
  zeroFirstLoan: boolean;
  cbrGreenOnly: boolean;
  onlinePartnersOnly: boolean;
}

export interface VitrinaFilterState {
  amount: number | null;
  termDays: number | null;
  sort: VitrinaSortKey;
  quick: VitrinaQuickFilters;
}

export const VITRINA_SORT_OPTIONS: ReadonlyArray<{ key: VitrinaSortKey; label: string }> =
  MFO_SORT_OPTIONS;

export const DEFAULT_CALC_AMOUNT_RUB = 10_000;
export const DEFAULT_CALC_TERM_DAYS = 14;
export const FALLBACK_MAX_PARTNERS = 6;

export const DEFAULT_VITRINA_FILTER_STATE: VitrinaFilterState = {
  amount: null,
  termDays: null,
  sort: 'recommended',
  quick: {
    mkkNoEbs: false,
    zeroFirstLoan: false,
    cbrGreenOnly: false,
    onlinePartnersOnly: false,
  },
};

export function createDefaultVitrinaFilterState(
  overrides: Partial<Omit<VitrinaFilterState, 'quick'>> & {
    quick?: Partial<VitrinaQuickFilters>;
  } = {},
): VitrinaFilterState {
  return {
    amount: overrides.amount ?? null,
    termDays: overrides.termDays ?? null,
    sort: overrides.sort ?? 'recommended',
    quick: {
      mkkNoEbs: overrides.quick?.mkkNoEbs ?? false,
      zeroFirstLoan: overrides.quick?.zeroFirstLoan ?? false,
      cbrGreenOnly: overrides.quick?.cbrGreenOnly ?? false,
      onlinePartnersOnly: overrides.quick?.onlinePartnersOnly ?? false,
    },
  };
}

export function countActiveVitrinaFilters(
  state: VitrinaFilterState,
  hasReferences = false,
): number {
  let count = 0;
  if (state.amount !== null) count += 1;
  if (state.termDays !== null) count += 1;
  if (state.quick.mkkNoEbs) count += 1;
  if (state.quick.zeroFirstLoan) count += 1;
  if (state.quick.cbrGreenOnly) count += 1;
  if (hasReferences && state.quick.onlinePartnersOnly) count += 1;
  return count;
}

export interface FilterablePartnerItem {
  offer: PublicMfoOffer;
  position: number;
  zeroPercentApplied: boolean;
  repayment?: MfoOfferRepayment | null;
}

/**
 * Определяет, относится ли партнёрская организация к МКК без обязательной ЕБС сейчас.
 * - По данным `cbrProfile` (из `cbr-enrichment.ts`): `mkk` без фазы `mandatory_active` -> true, `mfk` -> false.
 * - Если тип в `cbrProfile` не сматчен или отсутствует: проверяет `legalEntity` (явное МФК -> false, явное МКК -> true),
 *   а для совсем неразмеченных устаревших записей не отбрасывает молча без оснований (true).
 */
export function matchesMkkNoEbs(offer: PublicMfoOffer): boolean {
  const cbr = offer.cbrProfile;
  if (cbr) {
    if (cbr.mfoType === 'mfk') return false;
    if (cbr.mfoType === 'mkk') return cbr.ebsPhase !== 'mandatory_active';
  }
  if (/\bМФК\b/iu.test(offer.legalEntity)) return false;
  if (/\bМКК\b/iu.test(offer.legalEntity)) return true;
  return true;
}

/**
 * Проверяет, относится ли компания к зелёному уровню жалоб ЦБ РФ (`unranked` или `indexValue <= 1.0`).
 */
export function matchesCbrGreenComplaints(offer: PublicMfoOffer): boolean {
  if (offer.cbrProfile && 'complaintsIndexValue' in offer.cbrProfile) {
    const val = offer.cbrProfile.complaintsIndexValue;
    if (val === null || val === undefined) return true;
    return val <= 1.0;
  }
  const indicator = getCbrComplaintIndicator(offer.inn);
  if (indicator === null) return false;
  return indicator.value === null || indicator.value <= 1.0;
}

/**
 * Проверяет наличие акции 0% на первый заём (с учётом выбранных суммы/срока, если заданы).
 */
export function matchesZeroFirstLoan(
  offer: PublicMfoOffer,
  state: Pick<VitrinaFilterState, 'amount' | 'termDays'>,
): boolean {
  if (!offer.isZeroPercentFirstLoan) return false;
  if (state.amount !== null && state.termDays !== null && offer.firstLoanPromotion) {
    return isPresetZeroPercentEligible(offer, {
      amountRub: state.amount,
      termDays: state.termDays,
    });
  }
  return true;
}

export function matchesAmountAndTerm(
  offer: PublicMfoOffer,
  amount: number | null,
  termDays: number | null,
): boolean {
  if (amount !== null && (amount < offer.minAmountRub || amount > offer.maxAmountRub)) {
    return false;
  }
  if (termDays !== null && (termDays < offer.minTermDays || termDays > offer.maxTermDays)) {
    return false;
  }
  return true;
}

function computeOverpaymentForSort(
  item: FilterablePartnerItem,
  calcAmount: number,
  calcTerm: number,
): number {
  const clampedAmount = Math.min(Math.max(calcAmount, item.offer.minAmountRub), item.offer.maxAmountRub);
  const clampedTerm = Math.min(Math.max(calcTerm, item.offer.minTermDays), item.offer.maxTermDays);
  const effectiveTerms = { amountRub: clampedAmount, termDays: clampedTerm };

  if (isPresetZeroPercentEligible(item.offer, effectiveTerms)) {
    return 0;
  }

  const estimate = estimateMfoOfferRepayment(item.offer, effectiveTerms);
  if (estimate) {
    return Math.max(0, estimate.totalReturnRub - estimate.amountRub);
  }

  if (item.zeroPercentApplied) return 0;
  if (item.repayment) {
    return Math.max(0, item.repayment.totalReturnRub - item.repayment.amountRub);
  }

  return Math.round(calcAmount * (item.offer.dailyRatePct / 100) * calcTerm * 100) / 100;
}

function sortPartnersByKey<T extends FilterablePartnerItem>(
  items: readonly T[],
  sortKey: VitrinaSortKey,
  calcAmount: number,
  calcTerm: number,
  pinnedOfferId?: number,
): T[] {
  const indexed = items.map((item, idx) => ({ item, idx }));

  return indexed
    .sort((a, b) => {
      if (sortKey === 'recommended' && pinnedOfferId !== undefined) {
        const aPinned = a.item.offer.id === pinnedOfferId;
        const bPinned = b.item.offer.id === pinnedOfferId;
        if (aPinned && !bPinned) return -1;
        if (!aPinned && bPinned) return 1;
      }

      let diff = 0;

      switch (sortKey) {
        case 'recommended': {
          diff = computeOfferProfitScore(b.item.offer) - computeOfferProfitScore(a.item.offer);
          if (diff === 0) {
            diff =
              resolveOfferComplaintsSortWeight(a.item.offer) -
              resolveOfferComplaintsSortWeight(b.item.offer);
          }
          break;
        }

        case 'complaints_asc': {
          const aWeight = resolveOfferComplaintsSortWeight(a.item.offer);
          const bWeight = resolveOfferComplaintsSortWeight(b.item.offer);
          diff = aWeight - bWeight;
          if (diff === 0) {
            const aZero = a.item.zeroPercentApplied || a.item.offer.isZeroPercentFirstLoan ? 0 : 1;
            const bZero = b.item.zeroPercentApplied || b.item.offer.isZeroPercentFirstLoan ? 0 : 1;
            diff = aZero - bZero;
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
          const aOver = computeOverpaymentForSort(a.item, calcAmount, calcTerm);
          const bOver = computeOverpaymentForSort(b.item, calcAmount, calcTerm);
          diff = aOver - bOver;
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
          const aPromo = a.item.zeroPercentApplied
            ? 0
            : a.item.offer.isZeroPercentFirstLoan
              ? 1
              : 2;
          const bPromo = b.item.zeroPercentApplied
            ? 0
            : b.item.offer.isZeroPercentFirstLoan
              ? 1
              : 2;
          diff = aPromo - bPromo;
          if (diff === 0) {
            diff = a.item.offer.dailyRatePct - b.item.offer.dailyRatePct;
          }
          if (diff === 0) {
            diff =
              computeOverpaymentForSort(a.item, calcAmount, calcTerm) -
              computeOverpaymentForSort(b.item, calcAmount, calcTerm);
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
      return a.item.position - b.item.position || a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

function normalizedRangeDeviation(value: number | null, min: number, max: number): number {
  if (value === null || value <= 0) return 0;
  if (value >= min && value <= max) return 0;
  const dist = value < min ? min - value : value - max;
  return dist / value;
}

function pickNearestFallbackPartners<T extends FilterablePartnerItem>(
  partners: readonly T[],
  state: VitrinaFilterState,
  limit = FALLBACK_MAX_PARTNERS,
): T[] {
  return [...partners]
    .map((item, idx) => {
      let penalty = 0;
      if (state.quick.mkkNoEbs && !matchesMkkNoEbs(item.offer)) penalty += 100;
      if (state.quick.cbrGreenOnly && !matchesCbrGreenComplaints(item.offer)) penalty += 80;
      if (state.quick.zeroFirstLoan && !item.offer.isZeroPercentFirstLoan) penalty += 40;

      const amountDev = normalizedRangeDeviation(
        state.amount,
        item.offer.minAmountRub,
        item.offer.maxAmountRub,
      );
      const termDev = normalizedRangeDeviation(
        state.termDays,
        item.offer.minTermDays,
        item.offer.maxTermDays,
      );
      penalty += amountDev * 25 + termDev * 15;

      const complaintsWeight = resolveOfferComplaintsSortWeight(item.offer);
      const complaintPenalty = Number.isFinite(complaintsWeight) ? complaintsWeight + 1 : 10;

      return { item, idx, penalty, complaintPenalty };
    })
    .sort((a, b) => {
      if (a.penalty !== b.penalty) return a.penalty - b.penalty;
      if (a.complaintPenalty !== b.complaintPenalty) return a.complaintPenalty - b.complaintPenalty;
      return a.item.position - b.item.position || a.idx - b.idx;
    })
    .slice(0, Math.min(limit, partners.length))
    .map((entry) => entry.item);
}

export interface VitrinaFilterResult<T extends FilterablePartnerItem> {
  partners: T[];
  references: HybridReferenceMfoItem[];
  isFallback: boolean;
  exactMatchCount: number;
  totalMatchedCount: number;
  activeFilterCount: number;
  effectiveTerms: { amountRub: number; termDays: number };
}

/**
 * Основной чистый движок фильтрации, сортировки и Zero-Results Fallback для витрин МФО.
 */
export function applyVitrinaFiltersAndSort<T extends FilterablePartnerItem>({
  partners,
  references = [],
  state,
  defaultCalcAmountRub = DEFAULT_CALC_AMOUNT_RUB,
  defaultCalcTermDays = DEFAULT_CALC_TERM_DAYS,
  pinnedOfferId,
}: {
  partners: readonly T[];
  references?: readonly HybridReferenceMfoItem[];
  state: VitrinaFilterState;
  defaultCalcAmountRub?: number;
  defaultCalcTermDays?: number;
  pinnedOfferId?: number;
}): VitrinaFilterResult<T> {
  const calcAmount = state.amount ?? defaultCalcAmountRub;
  const calcTerm = state.termDays ?? defaultCalcTermDays;
  const hasReferences = references.length > 0;
  const activeFilterCount = countActiveVitrinaFilters(state, hasReferences);

  const exactPartners = partners.filter(({ offer }) => {
    if (state.quick.mkkNoEbs && !matchesMkkNoEbs(offer)) return false;
    if (state.quick.zeroFirstLoan && !matchesZeroFirstLoan(offer, state)) return false;
    if (state.quick.cbrGreenOnly && !matchesCbrGreenComplaints(offer)) return false;
    if (!matchesAmountAndTerm(offer, state.amount, state.termDays)) return false;
    return true;
  });

  const filteredReferences =
    !hasReferences || state.quick.onlinePartnersOnly || state.quick.zeroFirstLoan
      ? []
      : sortHybridReferenceMfo(
          references.filter((ref) => {
            if (state.quick.mkkNoEbs && !(ref.type === 'MKK' && !ref.ebsRequiredNow)) {
              return false;
            }
            if (
              state.quick.cbrGreenOnly &&
              !(ref.complaints.tier === 'unranked' || ref.complaints.tier === 'green')
            ) {
              return false;
            }
            return true;
          }),
        );

  const isFallback = partners.length > 0 && exactPartners.length === 0;
  const chosenPartners = isFallback
    ? pickNearestFallbackPartners(partners, state)
    : exactPartners;

  const sortedPartners = sortPartnersByKey(
    chosenPartners,
    state.sort,
    calcAmount,
    calcTerm,
    pinnedOfferId,
  );

  return {
    partners: sortedPartners,
    references: filteredReferences,
    isFallback,
    exactMatchCount: exactPartners.length,
    totalMatchedCount: sortedPartners.length + filteredReferences.length,
    activeFilterCount,
    effectiveTerms: { amountRub: calcAmount, termDays: calcTerm },
  };
}

// --- Фильтрация и сортировка для витрин кредитных карт и рефинансирования ---

export type CardVitrinaSortKey = 'default' | 'psk_asc' | 'limit_desc';

export const CARD_VITRINA_SORT_OPTIONS: ReadonlyArray<{
  key: CardVitrinaSortKey;
  label: string;
}> = [
  { key: 'default', label: 'По релевантности' },
  { key: 'psk_asc', label: 'Минимальная ПСК' },
  { key: 'limit_desc', label: 'Максимальный лимит' },
];

export interface CardVitrinaFilterState {
  amount: number | null;
  sort: CardVitrinaSortKey;
  quick: {
    gracePeriod: boolean;
    freeService: boolean;
    sbp: boolean;
    roundTheClock: boolean;
  };
}

export const DEFAULT_CARD_VITRINA_FILTER_STATE: CardVitrinaFilterState = {
  amount: null,
  sort: 'default',
  quick: {
    gracePeriod: false,
    freeService: false,
    sbp: false,
    roundTheClock: false,
  },
};

function hasGracePeriodSignal(offer: CreditOffer): boolean {
  const combined = `${offer.title} ${offer.rateText} ${offer.pskText} ${(offer.intentTags ?? []).join(' ')}`;
  return /грейс|льгот|без\s*%|0%|дней/iu.test(combined);
}

function hasFreeServiceSignal(offer: CreditOffer): boolean {
  const combined = `${offer.title} ${offer.rateText} ${(offer.intentTags ?? []).join(' ')}`;
  return /бесплат|0\s*₽|free_service/iu.test(combined);
}

export function countActiveCardFilters(state: CardVitrinaFilterState): number {
  let count = 0;
  if (state.amount !== null) count += 1;
  if (state.quick.gracePeriod) count += 1;
  if (state.quick.freeService) count += 1;
  if (state.quick.sbp) count += 1;
  if (state.quick.roundTheClock) count += 1;
  return count;
}

export function applyCardFiltersAndSort(
  offers: readonly CreditOffer[],
  state: CardVitrinaFilterState,
): {
  offers: CreditOffer[];
  isFallback: boolean;
  exactMatchCount: number;
  activeFilterCount: number;
} {
  const activeFilterCount = countActiveCardFilters(state);
  const exact = offers.filter((offer) => {
    if (
      state.amount !== null &&
      (state.amount < offer.minAmountRub || state.amount > offer.maxAmountRub)
    ) {
      return false;
    }
    if (state.quick.gracePeriod && !hasGracePeriodSignal(offer)) return false;
    if (state.quick.freeService && !hasFreeServiceSignal(offer)) return false;
    if (state.quick.sbp && !offer.hasSbp) return false;
    if (state.quick.roundTheClock && !offer.isRoundTheClock) return false;
    return true;
  });

  const isFallback = offers.length > 0 && exact.length === 0;
  const base = isFallback ? [...offers].slice(0, Math.min(4, offers.length)) : [...exact];

  const sorted = base.sort((a, b) => {
    if (state.sort === 'psk_asc') {
      const aPsk = parsePskBounds(a.pskText, false);
      const bPsk = parsePskBounds(b.pskText, false);
      const diff = aPsk.min - bPsk.min || aPsk.max - bPsk.max;
      if (diff !== 0) return diff;
    } else if (state.sort === 'limit_desc') {
      const diff = b.maxAmountRub - a.maxAmountRub;
      if (diff !== 0) return diff;
    }
    return 0;
  });

  return {
    offers: sorted,
    isFallback,
    exactMatchCount: exact.length,
    activeFilterCount,
  };
}
