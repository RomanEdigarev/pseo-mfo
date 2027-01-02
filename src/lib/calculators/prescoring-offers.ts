import type { PayoutMethod } from '@/db/schema';
import type { OfferCbrProfile } from '@/lib/mfo/cbr-enrichment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { PublicOffer } from '@/lib/offer-publication';
import type {
  ParsedPrescoringInput,
  PrescoringResult,
  PrescoringRouteCode,
} from './loan-prescoring';

export const PRESCORING_OFFER_ROUTES = [
  'mfo_and_cards',
  'credit_cards_no_ebs',
  'cis_showcase',
  'refinance_and_545fz',
  'improve_ch_and_tools',
] as const;

export type PrescoringOfferRouteCode = (typeof PRESCORING_OFFER_ROUTES)[number];
export type PrescoringPlacement = `podbor_prescoring_${PrescoringOfferRouteCode}`;

export type PrescoringOfferDto = PublicOffer & {
  slug: string;
  isActive: boolean;
  priorityWeight: number;
  epcRub: number;
  officialTermsUrl?: string;
  bayesianRankScore?: number;
  minTermDays?: number;
  maxTermDays?: number;
  dailyRatePct?: number;
  isZeroPercentFirstLoan?: boolean;
  acceptsBadCredit?: boolean;
  ageMin?: number;
  ageMax?: number;
  payoutMethods?: PayoutMethod[];
  features?: string[];
  firstLoanPromotion?: PublicMfoOffer['firstLoanPromotion'];
  cbrProfile?: OfferCbrProfile | null;
};

export interface PrescoringSelectedOffer {
  offer: PrescoringOfferDto;
  placement: PrescoringPlacement;
  position: number;
  zeroPercentApplied: boolean;
}

const BLOCKED_ROUTES = new Set<PrescoringRouteCode>([
  'self_ban_guide',
  'fz161_guide',
  'fssp_or_bankruptcy',
]);

const MKK_OR_COLLATERAL_RE = /(?:мкк|мфк|залог|пТС|zalog|pts)/iu;
const REFINANCE_NAME_RE = /(?:рефинанс|refinans)/iu;

export function prescoringPlacement(route: PrescoringOfferRouteCode): PrescoringPlacement {
  return `podbor_prescoring_${route}`;
}

function isValidPublishableOffer(offer: PrescoringOfferDto): boolean {
  if (
    !offer.isActive ||
    !offer.slug ||
    !offer.legalEntity ||
    !offer.inn ||
    !offer.erid ||
    !offer.pskText ||
    !offer.rateText
  ) {
    return false;
  }
  if (offer.category === 'bfl' || offer.category === 'debit_card') return false;
  return Boolean(offer.officialTermsUrl);
}

function isZeroPercentForTerms(
  offer: PrescoringOfferDto,
  amountRub: number,
  termDays: number,
): boolean {
  if (offer.category !== 'mfo') return false;
  const promo = offer.firstLoanPromotion;
  if (promo && promo.pskPct === 0) {
    return (
      amountRub >= promo.minAmountRub &&
      amountRub <= promo.maxAmountRub &&
      termDays >= promo.minTermDays &&
      termDays <= promo.maxTermDays
    );
  }
  return Boolean(offer.isZeroPercentFirstLoan || offer.intentTags?.includes('zero_pct'));
}

function fitsAmountAndTerm(
  offer: PrescoringOfferDto,
  amountRub: number,
  termDays: number,
): boolean {
  const amountOk = amountRub >= offer.minAmountRub && amountRub <= offer.maxAmountRub;
  if (offer.category !== 'mfo') return amountOk;
  const minTerm = offer.minTermDays ?? 1;
  const maxTerm = offer.maxTermDays ?? 365;
  return amountOk && termDays >= minTerm && termDays <= maxTerm;
}

function compareByRank(a: PrescoringOfferDto, b: PrescoringOfferDto): number {
  const aScore = a.bayesianRankScore ?? 0;
  const bScore = b.bayesianRankScore ?? 0;
  if (aScore > 0 || bScore > 0) {
    const diff = bScore - aScore;
    if (Math.abs(diff) > 1e-6) return diff;
  }
  return (
    b.priorityWeight - a.priorityWeight ||
    b.epcRub - a.epcRub ||
    a.id - b.id
  );
}

function selectWithCategoryFallback(
  pool: readonly PrescoringOfferDto[],
  predicate: (offer: PrescoringOfferDto) => boolean,
  sorter: (a: PrescoringOfferDto, b: PrescoringOfferDto) => number,
  limit: number,
  minDesired = 2,
): PrescoringOfferDto[] {
  if (pool.length === 0 || limit <= 0) return [];
  const exact = [...pool].filter(predicate).sort(sorter);
  if (exact.length >= minDesired || exact.length >= limit) {
    return exact.slice(0, limit);
  }
  // Safe fallback strictly inside the SAME product category
  const seen = new Set(exact.map((o) => o.id));
  const relaxed = [...pool].filter((o) => !seen.has(o.id)).sort(sorter);
  return [...exact, ...relaxed].slice(0, limit);
}

function toSelectedList(
  picked: readonly PrescoringOfferDto[],
  route: PrescoringOfferRouteCode,
  amountRub: number,
  termDays: number,
): PrescoringSelectedOffer[] {
  const placement = prescoringPlacement(route);
  const seen = new Set<number>();
  const deduped: PrescoringOfferDto[] = [];
  for (const offer of picked) {
    if (!seen.has(offer.id)) {
      seen.add(offer.id);
      deduped.push(offer);
    }
  }
  return deduped.map((offer, idx) => ({
    offer,
    placement,
    position: idx + 1,
    zeroPercentApplied: isZeroPercentForTerms(offer, amountRub, termDays),
  }));
}

export function selectPrescoringOffers(
  catalog: readonly PrescoringOfferDto[],
  input: ParsedPrescoringInput,
  result: PrescoringResult,
): PrescoringSelectedOffer[] {
  // 1. Strict hard-stop ban: NEVER show any offer cards
  if (
    !input.age18Plus ||
    input.selfBan ||
    input.fz161Block ||
    input.activeBankruptcy ||
    !input.hasPersonalCard ||
    result.combinedRisk ||
    result.offersBlockedByHardStop ||
    input.citizenship === 'other' ||
    BLOCKED_ROUTES.has(result.recommendedRoute)
  ) {
    return [];
  }

  const valid = catalog.filter(isValidPublishableOffer);
  if (valid.length === 0) return [];

  const { requestedAmountRub: amount, termDays: term } = input;
  const route = result.recommendedRoute as PrescoringOfferRouteCode;

  const rfMfoPool = valid.filter(
    (o) =>
      o.category === 'mfo' &&
      !o.intentTags?.includes('non_resident_only') &&
      !o.intentTags?.includes('installment_il'),
  );
  const cisMfoPool = valid.filter(
    (o) =>
      o.category === 'mfo' &&
      o.intentTags?.some((tag) => tag === 'non_resident' || tag === 'non_resident_only'),
  );
  const creditCardPool = valid.filter((o) => o.category === 'credit_card');
  const bankRefinancePool = valid.filter(
    (o) =>
      o.category === 'refinance' &&
      !MKK_OR_COLLATERAL_RE.test(`${o.legalEntity} ${o.slug} ${o.title}`),
  );

  // 2. Branch-specific selection (2-4 cards, zero cross-category pollution)
  switch (route) {
    case 'mfo_and_cards': {
      const mfoSorter = (a: PrescoringOfferDto, b: PrescoringOfferDto) => {
        const zDiff =
          Number(isZeroPercentForTerms(b, amount, term)) -
          Number(isZeroPercentForTerms(a, amount, term));
        return zDiff !== 0 ? zDiff : compareByRank(a, b);
      };
      const pickedMfos = selectWithCategoryFallback(
        rfMfoPool,
        (o) => fitsAmountAndTerm(o, amount, term),
        mfoSorter,
        2,
        2,
      );

      const cardSorter = (a: PrescoringOfferDto, b: PrescoringOfferDto) => {
        const zDiff =
          Number(Boolean(b.intentTags?.includes('zero_pct'))) -
          Number(Boolean(a.intentTags?.includes('zero_pct')));
        return zDiff !== 0 ? zDiff : compareByRank(a, b);
      };
      const pickedCards = selectWithCategoryFallback(
        creditCardPool,
        (o) => fitsAmountAndTerm(o, amount, term),
        cardSorter,
        2,
        1,
      );

      return toSelectedList([...pickedMfos, ...pickedCards].slice(0, 4), route, amount, term);
    }

    case 'credit_cards_no_ebs': {
      // Strictly 0 MFO/MKK — only bank credit cards
      const pickedCards = selectWithCategoryFallback(
        creditCardPool,
        (o) => fitsAmountAndTerm(o, amount, term),
        compareByRank,
        3,
        2,
      );
      return toSelectedList(pickedCards, route, amount, term);
    }

    case 'cis_showcase': {
      const pickedCis = selectWithCategoryFallback(
        cisMfoPool,
        (o) => fitsAmountAndTerm(o, amount, term),
        compareByRank,
        3,
        2,
      );
      return toSelectedList(pickedCis, route, amount, term);
    }

    case 'refinance_and_545fz': {
      // Strictly 0 PDL MFOs and 0 PTS MKK loans — bank refinance / bank cash loans only
      const refiSorter = (a: PrescoringOfferDto, b: PrescoringOfferDto) => {
        const refiDiff =
          Number(REFINANCE_NAME_RE.test(`${b.slug} ${b.title}`)) -
          Number(REFINANCE_NAME_RE.test(`${a.slug} ${a.title}`));
        return refiDiff !== 0 ? refiDiff : compareByRank(a, b);
      };
      const pickedRefi = selectWithCategoryFallback(
        bankRefinancePool,
        (o) => fitsAmountAndTerm(o, amount, term),
        refiSorter,
        3,
        2,
      );
      return toSelectedList(pickedRefi, route, amount, term);
    }

    case 'improve_ch_and_tools': {
      // Up to 2 loyal offers ONLY if no hard stop factors fired
      if (result.hasHardStop) return [];

      const loyalMfoPool = rfMfoPool.filter((o) => Boolean(o.acceptsBadCredit));
      const pickedMfo = selectWithCategoryFallback(
        loyalMfoPool,
        (o) => fitsAmountAndTerm(o, amount, term),
        compareByRank,
        1,
        1,
      );

      const loyalCardSorter = (a: PrescoringOfferDto, b: PrescoringOfferDto) => {
        const lowLimitDiff = a.minAmountRub - b.minAmountRub;
        return lowLimitDiff !== 0 ? lowLimitDiff : compareByRank(a, b);
      };
      const pickedCard = selectWithCategoryFallback(
        creditCardPool,
        (o) => fitsAmountAndTerm(o, amount, term),
        loyalCardSorter,
        pickedMfo.length > 0 ? 1 : 2,
        1,
      );

      return toSelectedList([...pickedMfo, ...pickedCard].slice(0, 2), route, amount, term);
    }
  }
}
