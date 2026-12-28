import type { SearchDailyRow, SearchEngine } from '@/lib/analytics/types';
import { SITE_WIDE_CANONICAL_PATH } from '@/lib/analytics/yandex-webmaster';

export type OpportunityCategory =
  | 'CANNIBALIZATION'
  | 'MULTI_INTENT_PAGE'
  | 'STRIKING_DISTANCE'
  | 'CTR_GAP'
  | 'ZERO_IMPRESSIONS'
  | 'UNPROVEN_MATRIX';

export type EvidenceConfidence = 'search_verified' | 'external_export' | 'matrix_only';

export interface CannibalizationUrlShare {
  canonicalPath: string;
  impressions: number;
  clicks: number;
  position: number;
  share: number;
}

export interface CannibalizationFinding {
  category: 'CANNIBALIZATION';
  engine: SearchEngine;
  normalizedQuery: string;
  totalImpressions: number;
  primaryUrl: CannibalizationUrlShare;
  secondaryUrls: CannibalizationUrlShare[];
}

export interface MultiIntentFinding {
  category: 'MULTI_INTENT_PAGE';
  engine: SearchEngine;
  canonicalPath: string;
  intents: string[];
  totalImpressions: number;
}

export interface StrikingDistanceFinding {
  category: 'STRIKING_DISTANCE';
  engine: SearchEngine;
  normalizedQuery: string;
  canonicalPath: string;
  impressions: number;
  clicks: number;
  position: number;
}

export interface CtrGapFinding {
  category: 'CTR_GAP';
  engine: SearchEngine;
  normalizedQuery: string;
  canonicalPath: string;
  impressions: number;
  clicks: number;
  position: number;
  actualCtr: number;
  expectedCtr: number;
}

export interface ZeroImpressionsFinding {
  category: 'ZERO_IMPRESSIONS';
  canonicalPath: string;
  daysSincePublished: number;
}

export interface UnprovenMatrixFinding {
  category: 'UNPROVEN_MATRIX';
  canonicalPath: string;
  slug: string;
  cluster: string;
  evidence: 'matrix_only';
  wsExactSum: number;
}

export interface BipartiteEdge {
  engine: SearchEngine;
  normalizedQuery: string;
  canonicalPath: string;
  impressions: number;
  clicks: number;
  ctr: number;
  position: number;
}

export interface CannibalizationReport {
  graphs: Record<SearchEngine, BipartiteEdge[]>;
  cannibalization: CannibalizationFinding[];
  multiIntent: MultiIntentFinding[];
  strikingDistance: StrikingDistanceFinding[];
  ctrGap: CtrGapFinding[];
  zeroImpressions: ZeroImpressionsFinding[];
  unprovenMatrix: UnprovenMatrixFinding[];
}

export function normalizeSearchQuery(query: string): string {
  return query
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

export function expectedCtrForPosition(position: number): number {
  if (position <= 1) return 0.28;
  if (position <= 2) return 0.15;
  if (position <= 3) return 0.1;
  if (position <= 5) return 0.06;
  if (position <= 10) return 0.03;
  if (position <= 20) return 0.012;
  return 0.005;
}

export function classifyQueryIntentBucket(normalizedQuery: string): string {
  if (/(?:^|\s)(?:0%|под 0|без процентов)(?:\s|$)/.test(normalizedQuery)) return 'zero_percent';
  if (/(?:^|\s)(?:сбп|мир|юмани|qiwi|карт[ауы])(?:\s|$)/.test(normalizedQuery)) return 'payout';
  if (/(?:^|\s)(?:плох\w*\s+ки|просроч|должник|без\s+проверок|без\s+отказа)(?:\s|$)/.test(normalizedQuery)) return 'bad_credit';
  if (/(?:^|\s)(?:нерезидент|снг|узбекистан|таджикистан|кыргызстан|иностранц)(?:\s|$)/.test(normalizedQuery)) return 'cis';
  if (/(?:^|\s)(?:кредитн\w*\s+карт|грейс)(?:\s|$)/.test(normalizedQuery)) return 'credit_card';
  if (/(?:^|\s)(?:рефинанс|перекредит|консолидац)(?:\s|$)/.test(normalizedQuery)) return 'refinance';
  if (/(?:^|\s)(?:банкротств|127-фз|мфц|списан)(?:\s|$)/.test(normalizedQuery)) return 'bfl';
  if (/\b\d{3,6}\s*(?:р|руб|тыс)?\b/.test(normalizedQuery)) return 'amount_term';
  return 'general_mfo';
}

export function analyzeQueryUrlGraph(input: {
  searchRows: readonly SearchDailyRow[];
  publishedPages?: readonly { canonicalPath: string; publishedAt: string | null; isIndexed?: boolean }[];
  indexablePaths?: ReadonlySet<string>;
  matrixCandidates?: readonly { canonicalPath: string; slug: string; cluster: string; wsExactSum?: number }[];
  now?: Date;
  minCannibalizationImpressions?: number;
  minCtrGapImpressions?: number;
}): CannibalizationReport {
  const now = input.now ?? new Date();
  const minCannibalImpr = input.minCannibalizationImpressions ?? 10;
  const minCtrImpr = input.minCtrGapImpressions ?? 50;

  const edgeMap = new Map<string, BipartiteEdge & { weightedPos: number }>();
  const pageTotalImpressions = new Map<string, number>();

  for (const row of input.searchRows) {
    if (row.canonicalPath === SITE_WIDE_CANONICAL_PATH) continue;
    if (input.indexablePaths && !input.indexablePaths.has(row.canonicalPath)) continue;
    if (row.query === null) {
      pageTotalImpressions.set(
        row.canonicalPath,
        (pageTotalImpressions.get(row.canonicalPath) ?? 0) + row.impressions,
      );
      continue;
    }

    const normalizedQuery = normalizeSearchQuery(row.query);
    if (!normalizedQuery) continue;

    pageTotalImpressions.set(
      row.canonicalPath,
      (pageTotalImpressions.get(row.canonicalPath) ?? 0) + row.impressions,
    );

    const key = `${row.engine}|${normalizedQuery}|${row.canonicalPath}`;
    const existing = edgeMap.get(key);
    if (!existing) {
      edgeMap.set(key, {
        engine: row.engine,
        normalizedQuery,
        canonicalPath: row.canonicalPath,
        impressions: row.impressions,
        clicks: row.clicks,
        ctr: row.impressions > 0 ? row.clicks / row.impressions : 0,
        position: row.position,
        weightedPos: row.position * Math.max(1, row.impressions),
      });
    } else {
      existing.impressions += row.impressions;
      existing.clicks += row.clicks;
      existing.weightedPos += row.position * Math.max(1, row.impressions);
      const weight = Math.max(1, existing.impressions);
      existing.position = Math.round((existing.weightedPos / weight) * 100) / 100;
      existing.ctr = existing.impressions > 0 ? Math.round((existing.clicks / existing.impressions) * 10_000) / 10_000 : 0;
    }
  }

  const graphs: Record<SearchEngine, BipartiteEdge[]> = { google: [], yandex: [] };
  for (const edge of edgeMap.values()) {
    graphs[edge.engine].push({
      engine: edge.engine,
      normalizedQuery: edge.normalizedQuery,
      canonicalPath: edge.canonicalPath,
      impressions: edge.impressions,
      clicks: edge.clicks,
      ctr: edge.ctr,
      position: edge.position,
    });
  }

  const cannibalization: CannibalizationFinding[] = [];
  const multiIntent: MultiIntentFinding[] = [];
  const strikingDistance: StrikingDistanceFinding[] = [];
  const ctrGap: CtrGapFinding[] = [];

  for (const engine of ['google', 'yandex'] as const) {
    const byQuery = new Map<string, BipartiteEdge[]>();
    const byUrl = new Map<string, BipartiteEdge[]>();

    for (const edge of graphs[engine]) {
      const qList = byQuery.get(edge.normalizedQuery) ?? [];
      qList.push(edge);
      byQuery.set(edge.normalizedQuery, qList);

      const uList = byUrl.get(edge.canonicalPath) ?? [];
      uList.push(edge);
      byUrl.set(edge.canonicalPath, uList);

      if (edge.impressions > 0 && edge.position >= 4 && edge.position <= 20) {
        strikingDistance.push({
          category: 'STRIKING_DISTANCE',
          engine,
          normalizedQuery: edge.normalizedQuery,
          canonicalPath: edge.canonicalPath,
          impressions: edge.impressions,
          clicks: edge.clicks,
          position: edge.position,
        });
      }

      const expectedCtr = expectedCtrForPosition(edge.position);
      if (edge.impressions >= minCtrImpr && edge.ctr < expectedCtr * 0.7) {
        ctrGap.push({
          category: 'CTR_GAP',
          engine,
          normalizedQuery: edge.normalizedQuery,
          canonicalPath: edge.canonicalPath,
          impressions: edge.impressions,
          clicks: edge.clicks,
          position: edge.position,
          actualCtr: edge.ctr,
          expectedCtr,
        });
      }
    }

    for (const [normalizedQuery, edges] of byQuery.entries()) {
      if (edges.length < 2) continue;
      const totalImpressions = edges.reduce((sum, e) => sum + e.impressions, 0);
      if (totalImpressions < minCannibalImpr) continue;

      const sorted = [...edges]
        .map((e) => ({
          canonicalPath: e.canonicalPath,
          impressions: e.impressions,
          clicks: e.clicks,
          position: e.position,
          share: totalImpressions > 0 ? e.impressions / totalImpressions : 0,
        }))
        .sort((a, b) => b.impressions - a.impressions || a.canonicalPath.localeCompare(b.canonicalPath));

      const primaryUrl = sorted[0];
      const secondaryUrls = sorted.slice(1).filter((u) => u.share >= 0.15);
      if (primaryUrl && secondaryUrls.length > 0) {
        cannibalization.push({
          category: 'CANNIBALIZATION',
          engine,
          normalizedQuery,
          totalImpressions,
          primaryUrl,
          secondaryUrls,
        });
      }
    }

    for (const [canonicalPath, edges] of byUrl.entries()) {
      const buckets = new Set<string>();
      let totalImpr = 0;
      for (const edge of edges) {
        if (edge.impressions <= 0) continue;
        totalImpr += edge.impressions;
        const bucket = classifyQueryIntentBucket(edge.normalizedQuery);
        if (bucket !== 'general_mfo') buckets.add(bucket);
      }
      if (buckets.size >= 2) {
        multiIntent.push({
          category: 'MULTI_INTENT_PAGE',
          engine,
          canonicalPath,
          intents: [...buckets].sort(),
          totalImpressions: totalImpr,
        });
      }
    }
  }

  const publishedSet = new Set<string>();
  const zeroImpressions: ZeroImpressionsFinding[] = [];
  for (const page of input.publishedPages ?? []) {
    publishedSet.add(page.canonicalPath);
    const impr = pageTotalImpressions.get(page.canonicalPath) ?? 0;
    if (impr > 0 || page.isIndexed === false) continue;

    const publishedDate = page.publishedAt ? new Date(page.publishedAt) : null;
    if (!publishedDate || Number.isNaN(publishedDate.getTime())) continue;
    const daysSincePublished = Math.floor((now.getTime() - publishedDate.getTime()) / 86_400_000);
    if (daysSincePublished > 30) {
      zeroImpressions.push({
        category: 'ZERO_IMPRESSIONS',
        canonicalPath: page.canonicalPath,
        daysSincePublished,
      });
    }
  }

  const unprovenMatrix: UnprovenMatrixFinding[] = [];
  for (const cand of input.matrixCandidates ?? []) {
    if (publishedSet.has(cand.canonicalPath)) continue;
    unprovenMatrix.push({
      category: 'UNPROVEN_MATRIX',
      canonicalPath: cand.canonicalPath,
      slug: cand.slug,
      cluster: cand.cluster,
      evidence: 'matrix_only',
      wsExactSum: cand.wsExactSum ?? 0,
    });
  }

  return {
    graphs,
    cannibalization: cannibalization.sort((a, b) => b.totalImpressions - a.totalImpressions),
    multiIntent: multiIntent.sort((a, b) => b.totalImpressions - a.totalImpressions),
    strikingDistance: strikingDistance.sort((a, b) => b.impressions - a.impressions),
    ctrGap: ctrGap.sort((a, b) => b.impressions - a.impressions),
    zeroImpressions: zeroImpressions.sort((a, b) => b.daysSincePublished - a.daysSincePublished),
    unprovenMatrix: unprovenMatrix.sort((a, b) => b.wsExactSum - a.wsExactSum || a.canonicalPath.localeCompare(b.canonicalPath)),
  };
}
