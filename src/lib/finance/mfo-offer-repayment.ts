import { MFO_LEGAL_LIMITS } from './mfo-cap';
import type { PreparedMfoOffer } from './mfo-scoring';

export type MfoLoanTerms = { amountRub: number; termDays: number };

type MfoRepaymentOffer = Pick<PreparedMfoOffer, 'minAmountRub' | 'maxAmountRub' | 'minTermDays' | 'maxTermDays'> & {
  dailyRatePct?: number | null;
};

export function estimateMfoOfferRepayment(offer: MfoRepaymentOffer, selected: MfoLoanTerms) {
  const amountRub = Math.min(offer.maxAmountRub, Math.max(offer.minAmountRub, selected.amountRub));
  const termDays = Math.min(offer.maxTermDays, Math.max(offer.minTermDays, selected.termDays));
  const maxDailyRatePct = MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT;
  const rate = offer.dailyRatePct ?? maxDailyRatePct;
  const dailyRatePct = Number.isFinite(rate) && rate >= 0 ? Math.min(rate, maxDailyRatePct) : maxDailyRatePct;
  const interestRub = (amountRub * termDays * dailyRatePct) / 100;
  const maxAccrualsRub = Math.floor(amountRub * MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_RATIO);
  const overpaymentRub = Math.min(Math.round(interestRub), maxAccrualsRub);

  return {
    amountRub,
    termDays,
    dailyRatePct,
    overpaymentRub,
    totalReturnRub: amountRub + overpaymentRub,
    adjusted: amountRub !== selected.amountRub || termDays !== selected.termDays,
  };
}

export type MfoOfferRepayment = ReturnType<typeof estimateMfoOfferRepayment>;
