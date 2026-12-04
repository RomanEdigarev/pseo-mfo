import { describe, expect, it } from 'vitest';
import { getOfferListScores } from '../offer-list-scores';

const offerIds = Array.from({ length: 10 }, (_, index) => index + 1);

describe('getOfferListScores', () => {
  it('распределяет десять разных баллов по заданным диапазонам', () => {
    const [first, ...rest] = getOfferListScores('zaimy-na-30-dney', offerIds);
    expect(first).toBeGreaterThanOrEqual(94);
    expect(first).toBeLessThanOrEqual(98);
    expect(rest.every((score) => score >= 87 && score <= 98 && Number.isInteger(score))).toBe(true);
    expect(new Set([first, ...rest]).size).toBe(10);
  });

  it('рассчитывает одинаковые баллы для одного списка и меняет их между подборками', () => {
    const first = getOfferListScores('zaimy-na-30-dney', offerIds);
    expect(getOfferListScores('zaimy-na-30-dney', [...offerIds])).toEqual(first);
    expect(getOfferListScores('zaimy-po-sbp', offerIds)).not.toEqual(first);
  });

  it('поддерживает пустой список и список длиннее доступной шкалы', () => {
    expect(getOfferListScores('zaimy-na-30-dney', [])).toEqual([]);
    const longList = getOfferListScores('zaimy-na-30-dney', Array.from({ length: 25 }, (_, index) => index + 1));
    expect(longList).toHaveLength(25);
    expect(longList.every((score) => score >= 87 && score <= 98)).toBe(true);
    expect(new Set(longList.slice(0, 12)).size).toBe(12);
  });
});
