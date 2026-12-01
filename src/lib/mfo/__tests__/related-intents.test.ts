import { describe, expect, it } from 'vitest';
import type { PageFilters } from '../../pseo/page-record';
import { getRelatedIntents } from '../related-intents';

function intent(slug: string, amountRub: number, payoutMethod?: PageFilters['payoutMethod']) {
  return {
    slug,
    page: {
      h1: slug,
      filterRulesJson: { categories: ['mfo'], defaultCalculator: 'mfo_scoring', payoutMethod } satisfies PageFilters,
      contentJson: {
        kind: 'mfo_intent' as const,
        costExample: {
          amountRub, termDays: 10, zeroPercentReturnRub: amountRub,
          standardRateReturnRub: amountRub * 1.08, legalMaxCapTotalRub: amountRub * 2,
        },
        introLead: '',
        selectionCriteria: [],
        borrowingPitfalls: [],
        faq: [],
      },
    },
  };
}

describe('related loan intents', () => {
  it('ranks both groups from the applied presets without repeating a link or including the current page', () => {
    const current = intent('current', 10_000, 'sbp');
    const { amounts, methods } = getRelatedIntents(current, [
      current, intent('far', 50_000), intent('same', 10_000), intent('higher', 12_000),
      intent('lower', 9_000), intent('mir', 10_000, 'card_mir'),
      intent('sbp', 30_000, 'sbp'), intent('wallet', 8_000, 'yoomoney'),
    ]);
    expect(amounts.map(({ slug }) => slug)).toEqual(['lower', 'higher', 'far']);
    expect(methods.map(({ slug }) => slug)).toEqual(['sbp', 'mir', 'wallet']);
  });

  it('includes alternative ways to receive a loan when the current method is unique', () => {
    const current = intent('current', 10_000, 'sbp');
    const { amounts, methods } = getRelatedIntents(current, [current, intent('mir', 10_000, 'card_mir')]);
    expect(amounts).toEqual([]);
    expect(methods.map(({ slug }) => slug)).toEqual(['mir']);
    expect(getRelatedIntents(current, [current])).toEqual({ amounts: [], methods: [] });
  });
});
