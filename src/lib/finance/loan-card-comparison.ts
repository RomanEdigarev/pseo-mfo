import { z } from 'zod';
import { estimateNewStandardMfoRepayment, MFO_LEGAL_LIMITS } from './mfo-cap';

const inputSchema = z.object({
  amountRub: z.number().int().min(1).max(5_000_000),
  mfoDailyRatePct: z.number().min(0).max(MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT),
  cardAnnualRatePct: z.number().min(0).max(365),
  cardGraceDays: z.number().int().min(0).max(365),
  cardFeeRub: z.number().min(0).max(100_000),
  cardInterestFrom: z.enum(['purchase', 'grace_end']),
});

export type LoanCardInput = z.infer<typeof inputSchema>;
export const comparisonTerms = [15, 30, 60, 90] as const;

export function compareLoanAndCard(input: LoanCardInput) {
  const result = inputSchema.safeParse(input);
  if (!result.success) return null;
  const { amountRub, mfoDailyRatePct, cardAnnualRatePct, cardGraceDays, cardFeeRub, cardInterestFrom } = result.data;
  const kopecks = (rubles: number) => Math.round(rubles * 100);
  return comparisonTerms.map((days) => {
    const mfo = estimateNewStandardMfoRepayment(amountRub, days, mfoDailyRatePct);
    const interestDays = days <= cardGraceDays ? 0 : cardInterestFrom === 'purchase' ? days : days - cardGraceDays;
    const cardInterest = amountRub * cardAnnualRatePct / 100 * interestDays / 365;
    return {
      days,
      mfoOverpaymentRub: (kopecks(mfo.estimatedReturnRub) - kopecks(amountRub)) / 100,
      cardOverpaymentRub: (kopecks(cardInterest) + kopecks(cardFeeRub)) / 100,
    };
  });
}
