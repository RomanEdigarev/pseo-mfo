import { describe, expect, it } from 'vitest';
import { SITE_WIDE_CANONICAL_PATH } from '@/lib/analytics/yandex-webmaster';
import { calculatorPaths, documentBuilderPaths } from '@/lib/pseo/urls';
import { includeStaticCalculatorPages } from '../../../../scripts/seo/build-opportunities';
import { analyzeQueryUrlGraph } from '../cannibalization';
import { rankOpportunities, scoreOpportunity } from '../opportunity-score';
import { runFunctionalValueAudit } from '../value-audit';

describe('cannibalization, value-audit, and OpportunityScore', () => {
  it('detects CANNIBALIZATION for 2 competing URLs and matrix_only for unpublished candidates', () => {
    const report = analyzeQueryUrlGraph({
      searchRows: [
        {
          date: '2026-12-01',
          engine: 'yandex',
          canonicalPath: '/zaimy/na-30-dney',
          query: 'займ на 30 дней',
          device: 'ALL',
          impressions: 700,
          clicks: 20,
          ctr: 0.028,
          position: 8,
        },
        {
          date: '2026-12-01',
          engine: 'yandex',
          canonicalPath: '/zaimy/srochno',
          query: 'займ на 30 дней',
          device: 'ALL',
          impressions: 300,
          clicks: 5,
          ctr: 0.016,
          position: 12,
        },
      ],
      publishedPages: [
        { canonicalPath: '/zaimy/na-30-dney', publishedAt: '2026-11-01T00:00:00Z', isIndexed: true },
        { canonicalPath: '/zaimy/srochno', publishedAt: '2026-11-01T00:00:00Z', isIndexed: true },
        { canonicalPath: '/zaimy/zero-impr', publishedAt: '2026-10-01T00:00:00Z', isIndexed: true },
      ],
      matrixCandidates: [
        { canonicalPath: '/zaimy/matrix-candidate', slug: 'matrix-candidate', cluster: 'mfo_intent', wsExactSum: 450 },
      ],
      now: new Date('2026-12-09T00:00:00Z'),
    });

    expect(report.cannibalization).toHaveLength(1);
    expect(report.cannibalization[0]?.primaryUrl.canonicalPath).toBe('/zaimy/na-30-dney');
    expect(report.cannibalization[0]?.secondaryUrls[0]?.canonicalPath).toBe('/zaimy/srochno');
    expect(report.strikingDistance.length).toBeGreaterThanOrEqual(2);
    expect(report.zeroImpressions.map((z) => z.canonicalPath)).toEqual(['/zaimy/zero-impr']);
    expect(report.unprovenMatrix[0]?.evidence).toBe('matrix_only');
  });

  it('produces deterministic OpportunityScore and distinguishes evidence levels', () => {
    const input = {
      canonicalPath: '/zaimy/na-30-dney',
      action: 'IMPROVE' as const,
      impressions: 1200,
      position: 8,
      actualCtr: 0.01,
      clusterRevenuePerSessionRub: null,
      proxyOutboundClicks: 10,
      proxyClusterEpcRub: 5,
      hasEmptyShowcase: false,
      hasCannibalization: false,
      evidenceConfidence: 'search_verified' as const,
    };

    const run1 = scoreOpportunity(input);
    const run2 = scoreOpportunity(input);
    expect(run1).toEqual(run2);
    expect(run1.isEstimate).toBe(true);

    const matrixRun = scoreOpportunity({ ...input, evidenceConfidence: 'matrix_only' });
    expect(run1.score).toBeGreaterThan(matrixRun.score);

    const ranked = rankOpportunities([matrixRun, input].map((item) => ({
      ...input,
      evidenceConfidence: item.evidenceConfidence,
      canonicalPath: item.evidenceConfidence === 'matrix_only' ? '/zaimy/m' : '/zaimy/s',
    })));
    expect(ranked[0]?.canonicalPath).toBe('/zaimy/s');
  });

  it('evaluates functional uniqueness without auto-editing', () => {
    const audit = runFunctionalValueAudit([
      {
        canonicalPath: '/zaimy/a',
        slug: 'a',
        cluster: 'mfo_intent',
        title: 'Займ на 15000 рублей онлайн на карту',
        h1: 'Займ на 15000 рублей онлайн',
        contentJson: { introLead: 'Текст страницы А для расчёта займа' },
        activeOfferIds: [1, 2, 3],
        defaultCalcState: { amountRub: 15000, days: 14, ilMode: false },
        utilityBlocks: ['MfoScoringShowcase'],
      },
      {
        canonicalPath: '/zaimy/b',
        slug: 'b',
        cluster: 'mfo_intent',
        title: 'Займ на 15000 рублей онлайн срочно',
        h1: 'Займ на 15000 рублей онлайн',
        contentJson: { introLead: 'Другой текст страницы Б' },
        activeOfferIds: [1, 2, 3],
        defaultCalcState: { amountRub: 15000, days: 14, ilMode: false },
        utilityBlocks: ['MfoScoringShowcase'],
      },
      {
        canonicalPath: '/zaimy/empty-no-util',
        slug: 'empty-no-util',
        cluster: 'mfo_intent',
        title: 'Пустая страница без утилиты',
        h1: 'Пустая страница',
        contentJson: { introLead: 'Уникальный текст про условия' },
        activeOfferIds: [],
        utilityBlocks: [],
      },
    ]);

    expect(audit.highOverlapPairs).toHaveLength(1);
    expect(audit.pages.find((p) => p.canonicalPath === '/zaimy/b')?.recommendation).toBe('MERGE_CANDIDATE');
    expect(audit.pages.find((p) => p.canonicalPath === '/zaimy/empty-no-util')?.recommendation).toBe('NOINDEX_CANDIDATE');
    expect(audit.pages.every((p) => p.declaredValueProposition.length > 0)).toBe(true);
  });

  it('ignores __SITE_WIDE__ rows in analyzeQueryUrlGraph', () => {
    const report = analyzeQueryUrlGraph({
      searchRows: [
        {
          date: '2026-12-01',
          engine: 'yandex',
          canonicalPath: SITE_WIDE_CANONICAL_PATH,
          query: 'займ без отказа',
          device: 'ALL',
          impressions: 500,
          clicks: 10,
          ctr: 0.02,
          position: 7,
        },
        {
          date: '2026-12-01',
          engine: 'yandex',
          canonicalPath: SITE_WIDE_CANONICAL_PATH,
          query: 'банкротство физлиц',
          device: 'ALL',
          impressions: 400,
          clicks: 8,
          ctr: 0.02,
          position: 9,
        },
        {
          date: '2026-12-01',
          engine: 'yandex',
          canonicalPath: SITE_WIDE_CANONICAL_PATH,
          query: 'кредитные карты',
          device: 'ALL',
          impressions: 300,
          clicks: 6,
          ctr: 0.02,
          position: 10,
        },
      ],
    });

    expect(report.graphs.yandex).toHaveLength(0);
    expect(report.multiIntent).toHaveLength(0);
    expect(report.strikingDistance).toHaveLength(0);
  });

  it('excludes static calculatorPages and documentBuilderPaths from unprovenMatrix CREATE candidates', () => {
    const publishedPages = includeStaticCalculatorPages([]);
    const calcValues = [...Object.values(calculatorPaths), ...Object.values(documentBuilderPaths)];
    expect(publishedPages.map((p) => p.canonicalPath)).toEqual(calcValues);

    const report = analyzeQueryUrlGraph({
      searchRows: [],
      publishedPages,
      matrixCandidates: calcValues.map((canonicalPath) => ({
        canonicalPath,
        slug: canonicalPath.replace(/^\/kalkulyator\//, ''),
        cluster: 'calculator',
        wsExactSum: 500,
      })),
    });

    expect(report.unprovenMatrix).toHaveLength(0);
  });

  it('ignores historical search rows of unpublished/redirected donors outside indexablePaths', () => {
    const report = analyzeQueryUrlGraph({
      searchRows: [
        {
          date: '2026-12-20',
          engine: 'google',
          canonicalPath: '/zaimy/refinansirovanie-kreditnyh-kart-drugih-bankov',
          query: 'рефинансирование кредитных карт',
          device: 'ALL',
          impressions: 60,
          clicks: 0,
          ctr: 0,
          position: 11,
        },
        {
          date: '2026-12-20',
          engine: 'google',
          canonicalPath: '/zaimy/refinansirovanie-kreditnyh-kart',
          query: 'рефинансирование кредитных карт',
          device: 'ALL',
          impressions: 50,
          clicks: 0,
          ctr: 0,
          position: 13,
        },
      ],
      publishedPages: [
        { canonicalPath: '/zaimy/refinansirovanie-kreditnyh-kart-drugih-bankov', publishedAt: '2026-12-08T00:00:00Z' },
      ],
      indexablePaths: new Set(['/zaimy/refinansirovanie-kreditnyh-kart-drugih-bankov']),
    });

    expect(report.cannibalization).toHaveLength(0);
    expect(report.strikingDistance.map((e) => e.canonicalPath)).toEqual([
      '/zaimy/refinansirovanie-kreditnyh-kart-drugih-bankov',
    ]);
  });
});
