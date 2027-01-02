import { z } from 'zod';
import type { OfferPartner } from '../env';
import { MFO_LEGAL_LIMITS } from '../finance/mfo-cap';
import { prepareMfoOffer, type PreparedMfoOffer } from '../finance/mfo-scoring';
import { getOfferForPublication, type CreditOffer } from '../offer-publication';
import type { OfferCbrProfile } from './cbr-enrichment';
import type { OfferFeedbackSummary } from './offer-feedback';

const termDays = z.number().int().min(1).max(365);
const promotion = z.object({
  minAmountRub: z.number().int().positive(),
  maxAmountRub: z.number().int().positive(),
  minTermDays: termDays,
  maxTermDays: termDays,
  pskPct: z.literal(0),
  availableForRepeat: z.boolean().optional(),
});

export const mfoScoringTerms = z.object({
  officialTermsUrl: z.string().url(),
  // Заполняется только если подтверждена для всего диапазона сумм и сроков.
  standardPskPct: z.number().min(0).max(292).optional(),
  firstLoanPromotion: promotion.optional(),
});

const catalogRow = z.object({
  slug: z.string().min(1),
  isActive: z.literal(true),
  minTermDays: termDays,
  maxTermDays: termDays,
  dailyRatePct: z.string().regex(/^\d+(\.\d+)?$/).transform(Number)
    .pipe(z.number().min(0).max(MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT)),
  isZeroPercentFirstLoan: z.boolean(),
  acceptsBadCredit: z.boolean(),
  isRoundTheClock: z.boolean(),
  noPhoneCalls: z.boolean(),
  ageMin: z.number().int().nonnegative(),
  ageMax: z.number().int().min(18),
  approvalRatePct: z.number().min(0).max(100),
  payoutMethods: z.array(z.enum(['card_mir', 'card_visa_mc', 'sbp', 'yoomoney', 'bank_account'])).nonempty(),
  epcRub: z.string().regex(/^\d+(\.\d+)?$/).transform(Number).pipe(z.number().finite()),
  priorityWeight: z.number().int().default(100),
  mfoScoringTerms,
});

export type PublicMfoOffer = PreparedMfoOffer & CreditOffer & {
  category: 'mfo';
  priorityWeight: number;
  bayesianRankScore?: number;
  cbrProfile?: OfferCbrProfile | null;
  feedbackSummary?: OfferFeedbackSummary | null;
};

export function getPublicMfoOffer(row: unknown, partner: OfferPartner | undefined): PublicMfoOffer | null {
  const parsed = catalogRow.safeParse(row);
  if (!parsed.success) return null;

  const { mfoScoringTerms: terms, priorityWeight, ...scoring } = parsed.data;
  const publication = getOfferForPublication(row, partner, terms.officialTermsUrl);
  if (publication?.offer.category !== 'mfo' || scoring.minTermDays > scoring.maxTermDays || scoring.ageMin > scoring.ageMax) return null;

  const { offer, affiliateUrl } = publication;
  const promo = terms.firstLoanPromotion;
  const firstLoanPromotion = scoring.isZeroPercentFirstLoan && promo &&
    promo.minAmountRub >= offer.minAmountRub && promo.minAmountRub <= promo.maxAmountRub &&
    promo.maxAmountRub <= offer.maxAmountRub && promo.minTermDays >= scoring.minTermDays &&
    promo.minTermDays <= promo.maxTermDays && promo.maxTermDays <= scoring.maxTermDays
    ? promo : undefined;
  const prepared = prepareMfoOffer({ ...offer, ...scoring, affiliateUrl, standardPskPct: terms.standardPskPct, firstLoanPromotion });
  return prepared ? { ...prepared, ...offer, category: 'mfo', priorityWeight } : null;
}
