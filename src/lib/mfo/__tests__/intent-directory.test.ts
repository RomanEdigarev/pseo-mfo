import { describe, expect, it } from 'vitest';
import preview from '../../../db/generated-mfo-pages-preview.json';
import t518 from '../../../db/generated-t5-18-pages.json';
import { parsePublishedPage } from '../../pseo/page-record';
import { groupLoanIntents } from '../intent-directory';

function parseMfoEntries(rows: typeof preview) {
  return rows.map(({ slug, data, filterRules }) => {
    const { title, description, h1, ...contentJson } = data;
    const page = parsePublishedPage(
      { slug, title, description, h1, contentJson, filterRulesJson: filterRules, city: null },
      'mfo_intent',
    );
    if (!page) throw new Error(`Invalid loan page fixture: ${slug}`);
    return { slug: slug.replace(/^zaimy-/, ''), page };
  });
}

const baselineEntries = parseMfoEntries(preview);
const allPublishedMfoEntries = [...baselineEntries, ...parseMfoEntries(t518.intents)];

describe('loan directory (8 semantic groups)', () => {
  it('groups all 110 published mfo_intent pages into <= 8 groups without duplicates and with <= 25 links per section', () => {
    const groups = groupLoanIntents([...allPublishedMfoEntries].reverse());
    expect(groups).toHaveLength(8);

    const allGroupedSlugs = groups.flatMap(({ items }) => items.map(({ slug }) => slug));
    expect(allGroupedSlugs).toHaveLength(allPublishedMfoEntries.length);
    expect(new Set(allGroupedSlugs)).toEqual(new Set(allPublishedMfoEntries.map(({ slug }) => slug)));

    for (const group of groups) {
      expect(group.items.length).toBeLessThanOrEqual(25);
      expect(group.items.length).toBeGreaterThan(0);
    }

    const cisGroup = groups.find((g) => g.key === 'cis');
    expect(cisGroup?.items.some((item) => item.locale === 'uz')).toBe(true);
    expect(cisGroup?.items.some((item) => item.locale === 'tg')).toBe(true);
    expect(cisGroup?.items.some((item) => item.locale === 'ky')).toBe(true);
  });

  it('orders amount and term groups numerically', () => {
    const groups = groupLoanIntents(baselineEntries);
    const slugs = (key: (typeof groups)[number]['key']) =>
      groups.find((group) => group.key === key)?.items.map(({ slug }) => slug);

    expect(slugs('amount')?.slice(0, 4)).toEqual(['3000-rubley', '5000-rubley', '7000-rubley', '10000-rubley']);
    expect(slugs('term')).toEqual(['na-7-dney', 'na-14-dney', 'na-30-dney', 'dolgosrochnye-na-mesyacy']);
    expect(slugs('zero_new')).toEqual(expect.arrayContaining(['pod-0-procentov', 'novye-mfo-2026']));
    expect(slugs('payout')).toEqual(expect.arrayContaining(['po-sbp', 'na-kartu-mir', 'na-yoomoney']));
  });
});
