import { describe, expect, it } from 'vitest';
import bflPreview from '../../../db/generated-pages-preview.json';
import mfoPreview from '../../../db/generated-mfo-pages-preview.json';
import t518 from '../../../db/generated-t5-18-pages.json';
import { groupLoanIntents } from '../../mfo/intent-directory';
import { parsePublishedPage } from '../../pseo/page-record';
import { clusterPaths, pseoPath } from '../../pseo/urls';
import { auditHtmlLinkGraph, type LinkEdge } from '../link-graph-audit';

describe('link-graph-audit', () => {
  it('verifies 0 orphan URLs and depth <= 3 across all 180 published pSEO pages', () => {
    const mfoEntries = [...mfoPreview, ...t518.intents].map(({ slug, data, filterRules }) => {
      const { title, description, h1, ...contentJson } = data;
      const page = parsePublishedPage(
        { slug, title, description, h1, contentJson, filterRulesJson: filterRules, city: null },
        'mfo_intent',
      );
      if (!page) throw new Error(`Invalid mfo fixture: ${slug}`);
      return { slug: slug.replace(/^zaimy-/, ''), page };
    });

    const bflUrls = bflPreview.map((row) => pseoPath('bfl_city', row.slug.replace(/^bankrotstvo-/, '')));
    const mfoUrls = mfoEntries.map((e) => pseoPath('mfo_intent', e.slug));
    const guideUrls = t518.guides.map((row) => {
      const prefix = row.cluster === 'scenario' ? /^scenarii-/ : /^kalkulyator-/;
      return pseoPath(row.cluster as 'scenario' | 'calculator', row.slug.replace(prefix, ''));
    });

    const allPublishedUrls = [
      '/',
      clusterPaths.mfo_intent,
      clusterPaths.bfl_city,
      clusterPaths.scenario,
      clusterPaths.calculator,
      ...bflUrls,
      ...mfoUrls,
      ...guideUrls,
    ];

    const edges: LinkEdge[] = [
      { from: '/', to: clusterPaths.mfo_intent, anchorText: 'Займы онлайн' },
      { from: '/', to: clusterPaths.bfl_city, anchorText: 'Банкротство по городам' },
      { from: '/', to: clusterPaths.scenario, anchorText: 'Сценарии по долгам' },
      { from: '/', to: clusterPaths.calculator, anchorText: 'Калькуляторы' },
    ];

    for (const group of groupLoanIntents(mfoEntries)) {
      for (const item of group.items) {
        edges.push({
          from: clusterPaths.mfo_intent,
          to: pseoPath('mfo_intent', item.slug),
          anchorText: item.label,
        });
      }
    }

    for (const url of bflUrls) {
      edges.push({ from: clusterPaths.bfl_city, to: url, anchorText: `Банкротство ${url}` });
    }
    for (const url of guideUrls) {
      const hub = url.startsWith('/scenarii/') ? clusterPaths.scenario : clusterPaths.calculator;
      edges.push({ from: hub, to: url, anchorText: `Гайд ${url}` });
    }

    const result = auditHtmlLinkGraph({ allPublishedUrls, edges });
    expect(result.totalNodes).toBe(185);
    expect(result.orphanUrls).toEqual([]);
    expect(result.maxDepth).toBeLessThanOrEqual(3);
    expect(result.excessiveDepthUrls).toEqual([]);
    expect(result.anchorDiversity.repeatedExactMatchAnchors).toEqual([]);
  });

  it('detects orphan URLs and repetitive exact-match anchor spam', () => {
    const result = auditHtmlLinkGraph({
      allPublishedUrls: ['/', '/zaimy', '/zaimy/a', '/zaimy/orphan'],
      edges: [
        { from: '/', to: '/zaimy', anchorText: 'Займы' },
        { from: '/zaimy', to: '/zaimy/a', anchorText: 'займ без отказа' },
        { from: '/', to: '/zaimy/a', anchorText: 'займ без отказа' },
        { from: '/zaimy', to: '/zaimy', anchorText: 'займ без отказа' },
        { from: '/zaimy/a', to: '/zaimy', anchorText: 'займ без отказа' },
        { from: '/zaimy/a', to: '/', anchorText: 'займ без отказа' },
      ],
    });

    expect(result.orphanUrls).toEqual(['/zaimy/orphan']);
    expect(result.anchorDiversity.repeatedExactMatchAnchors).toHaveLength(1);
    expect(result.anchorDiversity.repeatedExactMatchAnchors[0]?.anchorText).toBe('займ без отказа');
  });
});
