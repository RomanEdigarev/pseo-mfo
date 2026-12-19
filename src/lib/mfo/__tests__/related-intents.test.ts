import { describe, expect, it } from 'vitest';
import type { PageFilters } from '../../pseo/page-record';
import { classifyIntentCohort, getRelatedIntents } from '../related-intents';

function intent(
  slug: string,
  amountRub: number,
  options?: {
    payoutMethod?: PageFilters['payoutMethod'];
    categories?: PageFilters['categories'];
    nonResidentOnly?: boolean;
    locale?: 'ru' | 'uz' | 'tg' | 'ky';
  },
) {
  return {
    slug,
    page: {
      h1: slug,
      filterRulesJson: {
        categories: options?.categories ?? ['mfo'],
        defaultCalculator: 'mfo_scoring',
        payoutMethod: options?.payoutMethod,
        nonResidentOnly: options?.nonResidentOnly,
      } satisfies PageFilters,
      contentJson: {
        kind: 'mfo_intent' as const,
        locale: options?.locale,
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
  it('classifies cohorts deterministically from filterRulesJson and slug', () => {
    expect(classifyIntentCohort({ categories: ['mfo'], nonResidentOnly: true }, 'grazhdanam-sng')).toBe('cis');
    expect(classifyIntentCohort({ categories: ['mfo'] }, 'nerezidentam')).toBe('cis');
    expect(classifyIntentCohort({ categories: ['credit_card'] }, 'kreditnye-karty-120-dney')).toBe('credit_card');
    expect(classifyIntentCohort({ categories: ['refinance'] }, 'refinansirovanie-bez-vizita-v-bank')).toBe('refinance');
    expect(classifyIntentCohort({ categories: ['refinance', 'bfl'] }, 'refinansirovanie-mikrozaymov')).toBe('refinance');
    expect(classifyIntentCohort({ categories: ['mfo'] }, 'pensioneram')).toBe('pensioner');
    expect(classifyIntentCohort({ categories: ['mfo'] }, 'zaimy-pensioneram-do-80-let')).toBe('pensioner');
    expect(classifyIntentCohort({ categories: ['mfo', 'credit_card'] }, '30000-rubley')).toBe('mfo_core');
    expect(classifyIntentCohort({ categories: ['mfo'] }, 'na-30-dney')).toBe('mfo_core');
  });

  it('ranks both groups from the applied presets without repeating a link or including the current page', () => {
    const current = intent('current', 10_000, { payoutMethod: 'sbp' });
    const { amounts, methods } = getRelatedIntents(current, [
      current,
      intent('far', 50_000),
      intent('same', 10_000),
      intent('higher', 12_000),
      intent('lower', 9_000),
      intent('mir', 10_000, { payoutMethod: 'card_mir' }),
      intent('sbp', 30_000, { payoutMethod: 'sbp' }),
      intent('wallet', 8_000, { payoutMethod: 'yoomoney' }),
      intent('grazhdanam-sng', 10_000, { nonResidentOnly: true }),
      intent('kreditnye-karty-120-dney', 30_000, { categories: ['credit_card'] }),
      intent('refinansirovanie-mikrozaymov', 150_000, { categories: ['refinance'] }),
    ]);
    expect(amounts.map(({ slug }) => slug)).toEqual(['lower', 'higher', 'far']);
    expect(methods.map(({ slug }) => slug)).toEqual(['sbp', 'mir', 'wallet']);
  });

  it('includes alternative ways to receive a loan when the current method is unique', () => {
    const current = intent('current', 10_000, { payoutMethod: 'sbp' });
    const { amounts, methods } = getRelatedIntents(current, [current, intent('mir', 10_000, { payoutMethod: 'card_mir' })]);
    expect(amounts).toEqual([]);
    expect(methods.map(({ slug }) => slug)).toEqual(['mir']);
    expect(getRelatedIntents(current, [current])).toEqual({ amounts: [], methods: [] });
  });

  it('isolates cis cohort, prioritizes Russian CIS pages, and bounds localized translations', () => {
    const pool = [
      intent('grazhdanam-sng', 10_000, { nonResidentOnly: true }),
      intent('nerezidentam', 10_000, { nonResidentOnly: true }),
      intent('grazhdanam-kazahstana', 10_000, { nonResidentOnly: true }),
      intent('kirgiziya', 10_000, { nonResidentOnly: true }),
      intent('tadzhikistan', 10_000, { nonResidentOnly: true }),
      intent('uzbekistan', 10_000, { nonResidentOnly: true }),
      intent('grazhdanam-belarusi', 10_000, { nonResidentOnly: true }),
      intent('uz-rossiyada-onlayn-qarz', 10_000, { nonResidentOnly: true, locale: 'uz' }),
      intent('uz-karta-orqali-qarz-rossiya', 10_000, { nonResidentOnly: true, locale: 'uz' }),
      intent('tj-qarzi-onlayn-ba-kort-rossiya', 10_000, { nonResidentOnly: true, locale: 'tg' }),
      intent('kg-rossiyada-onlayn-nasya', 10_000, { nonResidentOnly: true, locale: 'ky' }),
      intent('na-30-dney', 20_000),
      intent('kreditnye-karty-120-dney', 30_000, { categories: ['credit_card'] }),
    ];

    const sngResult = getRelatedIntents(pool[0]!, pool);
    expect(sngResult.methods).toEqual([]);
    expect(sngResult.amounts).toHaveLength(6);
    expect(sngResult.amounts.map(({ slug }) => slug)).toEqual([
      'nerezidentam',
      'grazhdanam-kazahstana',
      'kirgiziya',
      'tadzhikistan',
      'uzbekistan',
      'kg-rossiyada-onlayn-nasya',
    ]);
    expect(sngResult.amounts.some(({ slug }) => slug === 'na-30-dney' || slug === 'kreditnye-karty-120-dney')).toBe(false);

    // Uzbekistan Russian page gets up to 2 Uzbek translations + 4 RU CIS pages
    const uzRuResult = getRelatedIntents(pool[5]!, pool);
    expect(uzRuResult.amounts).toHaveLength(6);
    expect(uzRuResult.amounts.filter(({ slug }) => slug.startsWith('uz-'))).toHaveLength(2);
    expect(uzRuResult.amounts.some(({ slug }) => slug.startsWith('tj-') || slug.startsWith('kg-'))).toBe(false);

    // Deterministic output regardless of input order
    const reversed = getRelatedIntents(pool[0]!, [...pool].reverse());
    expect(reversed).toEqual(sngResult);
  });

  it('isolates credit_card and refinance cohorts strictly within their cohort', () => {
    const cc1 = intent('kreditnye-karty-s-besplatnymi-perevodami', 30_000, { categories: ['credit_card'] });
    const cc2 = intent('kreditnye-karty-120-dney', 30_000, { categories: ['credit_card'] });
    const cc3 = intent('virtualnye-kreditnye-karty', 30_000, { categories: ['credit_card'] });
    const ref1 = intent('refinansirovanie-bez-vizita-v-bank', 150_000, { categories: ['refinance'] });
    const ref2 = intent('refinansirovanie-mikrozaymov', 150_000, { categories: ['refinance', 'bfl'] });
    const mfo = intent('10000-rubley', 10_000);
    const all = [cc1, cc2, cc3, ref1, ref2, mfo];

    const ccRelated = getRelatedIntents(cc1, all);
    expect(ccRelated.methods).toEqual([]);
    expect(ccRelated.amounts.map(({ slug }) => slug)).toEqual(['kreditnye-karty-120-dney', 'virtualnye-kreditnye-karty']);

    const refRelated = getRelatedIntents(ref1, all);
    expect(refRelated.methods).toEqual([]);
    expect(refRelated.amounts.map(({ slug }) => slug)).toEqual(['refinansirovanie-mikrozaymov']);
  });

  it('links pensioner pages to each other first and fills remaining slots with card_mir and close RF MFOs', () => {
    const p1 = intent('pensioneram', 15_000, { payoutMethod: 'card_mir' });
    const p2 = intent('pensioneram-do-80-let', 10_000);
    const mir = intent('na-kartu-mir', 15_000, { payoutMethod: 'card_mir' });
    const sbp = intent('po-sbp', 10_000, { payoutMethod: 'sbp' });
    const mfoClose = intent('15000-rubley', 15_000);
    const cis = intent('grazhdanam-sng', 10_000, { nonResidentOnly: true });
    const cc = intent('kreditnye-karty-120-dney', 30_000, { categories: ['credit_card'] });

    const res = getRelatedIntents(p1, [p1, p2, mir, sbp, mfoClose, cis, cc]);
    expect(res.methods).toEqual([]);
    expect(res.amounts.map(({ slug }) => slug)).toEqual([
      'pensioneram-do-80-let',
      'na-kartu-mir',
      'po-sbp',
      '15000-rubley',
    ]);
  });
});
