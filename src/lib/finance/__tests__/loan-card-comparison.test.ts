import { describe, expect, it } from 'vitest';
import { compareLoanAndCard } from '../loan-card-comparison';

const input = {
  amountRub: 10_000,
  mfoDailyRatePct: 0.8,
  cardAnnualRatePct: 36.5,
  cardGraceDays: 30,
  cardFeeRub: 99,
  cardInterestFrom: 'purchase' as const,
};

describe('compareLoanAndCard', () => {
  it('includes each horizon, gives the card the whole grace period and includes the fee', () => {
    expect(compareLoanAndCard(input)).toEqual([
      { days: 15, mfoOverpaymentRub: 1200, cardOverpaymentRub: 99 },
      { days: 30, mfoOverpaymentRub: 2400, cardOverpaymentRub: 99 },
      { days: 60, mfoOverpaymentRub: 4800, cardOverpaymentRub: 699 },
      { days: 90, mfoOverpaymentRub: 7200, cardOverpaymentRub: 999 },
    ]);
  });

  it('can count card interest starting the day after grace and allows a zero-rate loan', () => {
    expect(compareLoanAndCard({ ...input, mfoDailyRatePct: 0, cardInterestFrom: 'grace_end' })?.[2])
      .toEqual({ days: 60, mfoOverpaymentRub: 0, cardOverpaymentRub: 399 });
  });

  it('rejects a daily rate above the ceiling and non-finite fees', () => {
    expect(compareLoanAndCard({ ...input, mfoDailyRatePct: 0.81 })).toBeNull();
    expect(compareLoanAndCard({ ...input, cardFeeRub: Infinity })).toBeNull();
  });
});
