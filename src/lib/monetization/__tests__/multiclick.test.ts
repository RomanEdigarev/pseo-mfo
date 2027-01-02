import { describe, expect, it } from 'vitest';
import {
  formatMulticlickCtaLabel,
  getMulticlickHeading,
  pickNextMulticlickOffers,
  type MulticlickCandidate,
} from '@/lib/monetization/multiclick';

function makeCandidate(
  id: number,
  overrides: Partial<MulticlickCandidate['offer']> = {},
  extra: Partial<Omit<MulticlickCandidate, 'offer'>> = {},
): MulticlickCandidate {
  return {
    offer: {
      id,
      slug: `offer-${id}`,
      category: 'mfo',
      title: `Оффер ${id}`,
      legalEntity: `ООО МКК «Пример ${id}»`,
      erid: `2W5zFJ0000${id}`,
      maxAmountRub: 30_000,
      ...overrides,
    },
    position: id,
    zeroPercentApplied: id % 2 === 1,
    ...extra,
  };
}

describe('pickNextMulticlickOffers', () => {
  it('picks up to 2 unclicked offers in showcase order even without repayment', () => {
    const candidates = [makeCandidate(10), makeCandidate(20), makeCandidate(30), makeCandidate(40)];
    const picked = pickNextMulticlickOffers(candidates, [10], 2);
    expect(picked.map((item) => item.offer.id)).toEqual([20, 30]);
  });

  it('deduplicates repeated offer ids and returns empty when all offers are clicked', () => {
    const candidates = [makeCandidate(10), makeCandidate(10), makeCandidate(20)];
    expect(pickNextMulticlickOffers(candidates, [], 2).map((i) => i.offer.id)).toEqual([10, 20]);
    expect(pickNextMulticlickOffers(candidates, [10, 20], 2)).toEqual([]);
    expect(pickNextMulticlickOffers(candidates, [], 0)).toEqual([]);
  });

  it('respects limit=1 for mobile scroll preview', () => {
    const candidates = [makeCandidate(1), makeCandidate(2), makeCandidate(3)];
    expect(pickNextMulticlickOffers(candidates, [], 1).map((i) => i.offer.id)).toEqual([1]);
  });
});

describe('formatMulticlickCtaLabel & getMulticlickHeading', () => {
  it('formats CTA with repayment amount when available and falls back cleanly without repayment', () => {
    const withRepayment = makeCandidate(1, {}, { repaymentAmountRub: 15_000 });
    expect(formatMulticlickCtaLabel(withRepayment, false)).toContain('15');
    expect(formatMulticlickCtaLabel(withRepayment, false)).toContain('Забрать');

    const mfoNoRepayment = makeCandidate(2, { category: 'mfo', maxAmountRub: 50_000 });
    expect(formatMulticlickCtaLabel(mfoNoRepayment, false)).toContain('50');
    expect(formatMulticlickCtaLabel(mfoNoRepayment, true)).toBe('Подать заявку →');

    const card = makeCandidate(3, { category: 'credit_card', maxAmountRub: 500_000 });
    expect(formatMulticlickCtaLabel(card, false)).toBe('Оформить карту →');
    expect(formatMulticlickCtaLabel(card, true)).toBe('Оформить →');

    const refinance = makeCandidate(4, { category: 'refinance', maxAmountRub: 1_000_000 });
    expect(formatMulticlickCtaLabel(refinance, false)).toBe('Перейти к условиям →');
    expect(formatMulticlickCtaLabel(refinance, true)).toBe('Условия →');
  });

  it('adapts heading copy for return-to-tab and non-MFO categories without prohibited promises', () => {
    const mfoList = [makeCandidate(1), makeCandidate(2)];
    const cardList = [makeCandidate(3, { category: 'credit_card' })];

    const mfoDefault = getMulticlickHeading(mfoList, false);
    const mfoReturned = getMulticlickHeading(mfoList, true);
    const cardReturned = getMulticlickHeading(cardList, true);

    expect(mfoDefault).toContain('МФО из реестра ЦБ');
    expect(mfoReturned).toContain('Вернулись с анкеты?');
    expect(mfoReturned).toContain('МФО из реестра ЦБ');
    expect(cardReturned).toContain('Вернулись с анкеты?');
    expect(cardReturned).not.toContain('МФО');

    for (const text of [mfoDefault, mfoReturned, cardReturned]) {
      expect(text.toLowerCase()).not.toContain('100%');
      expect(text.toLowerCase()).not.toContain('без отказа');
      expect(text.toLowerCase()).not.toContain('гарантир');
    }
  });
});
