import { describe, expect, it } from 'vitest';
import preview from '../../../db/generated-mfo-pages-preview.json';
import { parsePublishedPage } from '../../pseo/page-record';
import { groupLoanIntents } from '../intent-directory';

const entries = preview.map(({ slug, data, filterRules }) => {
  const { title, description, h1, ...contentJson } = data;
  const page = parsePublishedPage({ slug, title, description, h1, contentJson, filterRulesJson: filterRules, city: null }, 'mfo_intent');
  if (!page) throw new Error(`Invalid loan page fixture: ${slug}`);
  return { slug: slug.replace(/^zaimy-/, ''), page };
});

describe('loan directory', () => {
  it('links to the full catalog, with numeric ordering and dedicated 0% and SBP groups', () => {
    const groups = groupLoanIntents([...entries].reverse());
    const slugs = (key: (typeof groups)[number]['key']) => groups.find((group) => group.key === key)?.items.map(({ slug }) => slug);
    expect(new Set(groups.flatMap(({ items }) => items.map(({ slug }) => slug)))).toEqual(new Set(entries.map(({ slug }) => slug)));
    expect(slugs('amount')?.slice(0, 4)).toEqual(['3000-rubley', '5000-rubley', '7000-rubley', '10000-rubley']);
    expect(slugs('term')).toEqual(['na-7-dney', 'na-14-dney', 'na-30-dney', 'dolgosrochnye-na-mesyacy']);
    expect(slugs('zero')).toEqual(expect.arrayContaining(['pod-0-procentov', 'na-14-dney', '7000-rubley']));
    expect(slugs('sbp')).toEqual(['po-sbp']);
  });

  it('links to a newly published intent and omits empty categories', () => {
    const [entry] = entries;
    if (!entry) throw new Error('Missing loan page fixture');
    const page = { ...entry.page, filterRulesJson: { ...entry.page.filterRulesJson, zeroPercentOnly: false } };
    expect(groupLoanIntents([{ slug: 'new-intent', page }])).toEqual([
      { key: 'other', title: 'Другие условия', items: [{ slug: 'new-intent', label: page.h1 }] },
    ]);
  });
});
