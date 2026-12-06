import { describe, expect, it } from 'vitest';
import { estimateMfoOfferRepayment } from '../mfo-offer-repayment';

const offer = { minAmountRub: 1_000, maxAmountRub: 30_000, minTermDays: 7, maxTermDays: 365 };
const selected = { amountRub: 20_000, termDays: 30 };

describe('Расчёт суммы к возврату в карточке МФО', () => {
  it('использует дневную ставку оффера в процентах', () => {
    expect(estimateMfoOfferRepayment({ ...offer, dailyRatePct: 0.5 }, selected)).toEqual({
      ...selected, dailyRatePct: 0.5, overpaymentRub: 3_000, totalReturnRub: 23_000, adjusted: false,
    });
    expect(estimateMfoOfferRepayment({ ...offer, dailyRatePct: 0 }, selected)).toMatchObject({
      dailyRatePct: 0, overpaymentRub: 0, totalReturnRub: 20_000,
    });
    expect(estimateMfoOfferRepayment({ ...offer, dailyRatePct: 0.547 }, selected)).toMatchObject({
      dailyRatePct: 0.547, overpaymentRub: 3_282, totalReturnRub: 23_282,
    });
  });

  it.each([undefined, null, NaN, -1, 1])('применяет предел дневной ставки при значении %s', (dailyRatePct) => {
    expect(estimateMfoOfferRepayment({ ...offer, dailyRatePct }, selected)).toMatchObject({
      dailyRatePct: 0.8, overpaymentRub: 4_800, totalReturnRub: 24_800,
    });
  });

  it('ограничивает выбранные сумму и срок диапазоном оффера', () => {
    expect(estimateMfoOfferRepayment({ ...offer, maxTermDays: 30 }, { amountRub: 50_000, termDays: 60 })).toMatchObject({
      amountRub: 30_000, termDays: 30, overpaymentRub: 7_200, totalReturnRub: 37_200, adjusted: true,
    });
    expect(estimateMfoOfferRepayment(offer, { amountRub: 500, termDays: 1 })).toMatchObject({
      amountRub: 1_000, termDays: 7, overpaymentRub: 56, totalReturnRub: 1_056, adjusted: true,
    });
  });

  it('округляет проценты до рубля и соблюдает общий потолок начислений', () => {
    expect(estimateMfoOfferRepayment({ ...offer, dailyRatePct: 0.05 }, { amountRub: 1_500, termDays: 10 })).toMatchObject({
      overpaymentRub: 8, totalReturnRub: 1_508,
    });
    expect(estimateMfoOfferRepayment(offer, { amountRub: 10_000, termDays: 126 })).toMatchObject({
      overpaymentRub: 10_000, totalReturnRub: 20_000,
    });
    expect(estimateMfoOfferRepayment(offer, { amountRub: 10_000.75, termDays: 126 })).toMatchObject({
      overpaymentRub: 10_000, totalReturnRub: 20_000.75,
    });
  });
});
