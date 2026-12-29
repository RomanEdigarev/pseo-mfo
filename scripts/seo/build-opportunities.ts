import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { eq, gte } from 'drizzle-orm';
import { pages, seoSearchDaily } from '@/db/schema';
import { buildAffiliateAttribution } from '@/lib/analytics/affiliate-attribution';
import type { SearchDailyRow } from '@/lib/analytics/types';
import { loadAffiliateDataFromDb } from '@/lib/analytics/warehouse-store';
import { hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { pseoSlug } from '@/lib/pseo/page-record';
import { calculatorPaths, clusterPaths, documentBuilderPaths, pseoPath } from '@/lib/pseo/urls';
import { analyzeQueryUrlGraph } from '@/lib/seo/cannibalization';
import { rankOpportunities, type OpportunityScoreInput, type ScoredOpportunity } from '@/lib/seo/opportunity-score';
import {
  extractCostExample,
  getStaticInventoryPaths,
  isIndexablePseoPage,
  loadPublicOfferCatalogs,
  matchPageActiveOffers,
} from '@/lib/seo/url-inventory';
import { loadLocalPreviewPages } from './audit-index';

const MERGED_REDIRECT_PATHS = new Set<string>([
  '/zaimy/refinansirovanie-kreditnyh-kart',
]);

function classifyPathCluster(canonicalPath: string): string {
  if (canonicalPath.startsWith('/zaimy/')) return 'mfo_intent';
  if (canonicalPath.startsWith('/bankrotstvo/')) return 'bfl_city';
  if (canonicalPath.startsWith('/scenarii/')) return 'scenario';
  if (canonicalPath.startsWith('/kalkulyator/')) return 'calculator';
  return 'other';
}

export function parseOpportunityArgs(argv: readonly string[]): { out: string; top: number; fixtures: boolean } {
  let out = 'tmp/opportunity-queue.md';
  let top = 30;
  let fixtures = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--out requires a file path');
      out = val;
      i += 1;
    } else if (arg === '--top') {
      const val = Number(argv[i + 1]);
      if (!Number.isInteger(val) || val <= 0) throw new Error('--top requires a positive integer');
      top = val;
      i += 1;
    } else if (arg === '--fixtures') {
      fixtures = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { out, top, fixtures };
}

export function formatOpportunityMarkdown(
  ranked: readonly ScoredOpportunity[],
  summary: {
    cannibalizationCount: number;
    multiIntentCount: number;
    strikingDistanceCount: number;
    ctrGapCount: number;
    unprovenMatrixCount: number;
  },
  top: number,
): string {
  const topItems = ranked.slice(0, top);
  const lines = [
    '# SEO Opportunity Queue (Deterministic Scoring)',
    '',
    `- **Formula:** \`max(0, (impressions + positionHeadroom + ctrGap + revenuePerSession - emptyShowcasePenalty - cannibalizationPenalty) * evidenceMultiplier)\``,
    `- **Cannibalization pairs:** ${summary.cannibalizationCount}`,
    `- **Multi-intent URLs:** ${summary.multiIntentCount}`,
    `- **Striking distance edges:** ${summary.strikingDistanceCount}`,
    `- **CTR gap edges:** ${summary.ctrGapCount}`,
    `- **Unproven matrix candidates:** ${summary.unprovenMatrixCount}`,
    '',
    `## Top ${topItems.length} Opportunities`,
    '',
    '| # | Action | URL | Score | Evidence | Impr | Headroom | CTR Gap | Rev/Sess | Penalties |',
    '| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |',
    ...topItems.map((item, idx) => {
      const c = item.contributions;
      const penalties = c.activeOffersPenalty + c.cannibalizationPenalty;
      const revLabel = `${c.revenuePerSession}${item.isEstimate ? ' (est)' : ''}`;
      return `| ${idx + 1} | ${item.action} | ${item.canonicalPath} | ${item.score} | ${item.evidenceConfidence} | ${c.impressions} | ${c.positionHeadroom} | ${c.ctrGap} | ${revLabel} | ${penalties} |`;
    }),
    '',
  ];
  return lines.join('\n');
}

export function includeStaticCalculatorPages(
  publishedPages: Array<{ canonicalPath: string; publishedAt: string | null }>,
): Array<{ canonicalPath: string; publishedAt: string | null }> {
  const seen = new Set(publishedPages.map((p) => p.canonicalPath));
  const result = [...publishedPages];
  for (const calcPath of [...Object.values(calculatorPaths), ...Object.values(documentBuilderPaths)]) {
    if (!seen.has(calcPath)) {
      seen.add(calcPath);
      result.push({ canonicalPath: calcPath, publishedAt: null });
    }
  }
  return result;
}

export async function runBuildOpportunities(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseOpportunityArgs(argv);
  const rootDir = process.cwd();

  let searchRows: SearchDailyRow[] = [];
  let publishedPages: Array<{ canonicalPath: string; publishedAt: string | null }> = [];
  const emptyShowcasePaths = new Set<string>();
  const clusterRevenueByCluster = new Map<string, number | null>();

  if (hasDatabaseUrl() && !args.fixtures) {
    const { db } = await import('@/db');
    try {
      const since = new Date();
      since.setUTCDate(since.getUTCDate() - 60);
      const sinceDate = since.toISOString().slice(0, 10);
      const todayStr = new Date().toISOString().slice(0, 10);

      const [rows, dbPages, catalogs, affiliateData] = await Promise.all([
        db.select().from(seoSearchDaily).where(gte(seoSearchDaily.date, sinceDate)),
        db.select().from(pages).where(eq(pages.isPublished, true)).orderBy(pages.id),
        loadPublicOfferCatalogs(),
        loadAffiliateDataFromDb(sinceDate, todayStr),
      ]);

      searchRows = rows.map((r) => ({
        date: r.date,
        engine: r.engine === 'google' ? 'google' : 'yandex',
        canonicalPath: r.canonicalPath,
        query: r.query,
        device: r.device,
        impressions: r.impressions,
        clicks: r.clicks,
        ctr: r.ctr,
        position: r.position,
      }));

      const seenPaths = new Set<string>();
      for (const row of dbPages) {
        const prefix = `${clusterPaths[row.cluster].slice(1)}-`;
        const routeSlug = row.cluster === 'bfl_city'
          ? (row.geoSlug ?? row.slug)
          : (row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug);
        if (!pseoSlug.safeParse(routeSlug).success || isBlockedBrandText(routeSlug)) continue;
        const canonicalPath = pseoPath(row.cluster, routeSlug);
        if (seenPaths.has(canonicalPath)) continue;
        const matched = matchPageActiveOffers(row.cluster, routeSlug, row.filterRulesJson, catalogs.mfoCatalog, {
          partnerOffers: catalogs.partnerOffers,
          costExample: extractCostExample(row.contentJson),
        });
        if (!isIndexablePseoPage(row.cluster, matched.length)) continue;
        seenPaths.add(canonicalPath);
        publishedPages.push({
          canonicalPath,
          publishedAt: row.createdAt.toISOString(),
        });
        if ((row.cluster === 'mfo_intent' || row.cluster === 'bfl_city') && matched.length === 0) {
          emptyShowcasePaths.add(canonicalPath);
        }
      }

      const attribution = buildAffiliateAttribution(affiliateData);
      for (const [cluster, bucket] of Object.entries(attribution.byCluster)) {
        clusterRevenueByCluster.set(cluster, bucket.approvedRevenuePerSession);
      }
    } finally {
      await db.$client.end();
    }
  } else {
    const localPages = loadLocalPreviewPages(rootDir);
    publishedPages = localPages.map((p) => ({
      canonicalPath: p.canonicalPath,
      publishedAt: null,
    }));
  }

  publishedPages = includeStaticCalculatorPages(publishedPages);

  const indexablePaths = new Set<string>([
    ...publishedPages.map((p) => p.canonicalPath),
    ...getStaticInventoryPaths().map((s) => s.canonicalPath),
  ]);

  const seedIntents = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-mfo-intents.json'), 'utf8')) as Array<{
    slug: string;
    wsExactSum?: number;
    wsBaseSum?: number;
  }>;
  const seedScenarios = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-scenarios.json'), 'utf8')) as Array<{
    slug: string;
    wsExactSum?: number;
    wsBaseSum?: number;
  }>;
  const seedCalculators = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-calculators.json'), 'utf8')) as Array<{
    slug: string;
    wsExactSum?: number;
    wsBaseSum?: number;
  }>;

  const matrixCandidates = [
    ...seedIntents.map((item) => ({
      canonicalPath: pseoPath('mfo_intent', item.slug),
      slug: item.slug,
      cluster: 'mfo_intent',
      wsExactSum: Math.max(item.wsExactSum ?? 0, item.wsBaseSum ?? 0),
    })),
    ...seedScenarios.map((item) => ({
      canonicalPath: pseoPath('scenario', item.slug),
      slug: item.slug,
      cluster: 'scenario',
      wsExactSum: Math.max(item.wsExactSum ?? 0, item.wsBaseSum ?? 0),
    })),
    ...seedCalculators.map((item) => ({
      canonicalPath: pseoPath('calculator', item.slug),
      slug: item.slug,
      cluster: 'calculator',
      wsExactSum: Math.max(item.wsExactSum ?? 0, item.wsBaseSum ?? 0),
    })),
  ].filter((cand) => !MERGED_REDIRECT_PATHS.has(cand.canonicalPath));

  const report = analyzeQueryUrlGraph({
    searchRows,
    publishedPages,
    indexablePaths,
    matrixCandidates,
  });

  const cannibalizedPaths = new Set(
    report.cannibalization.flatMap((c) => [c.primaryUrl.canonicalPath, ...c.secondaryUrls.map((s) => s.canonicalPath)]),
  );

  const inputsMap = new Map<string, OpportunityScoreInput>();
  for (const edge of report.strikingDistance) {
    const existing = inputsMap.get(edge.canonicalPath);
    if (!existing || edge.impressions > existing.impressions) {
      const pathCluster = classifyPathCluster(edge.canonicalPath);
      inputsMap.set(edge.canonicalPath, {
        canonicalPath: edge.canonicalPath,
        action: cannibalizedPaths.has(edge.canonicalPath) ? 'MERGE' : 'IMPROVE',
        impressions: edge.impressions,
        position: edge.position,
        actualCtr: edge.impressions > 0 ? edge.clicks / edge.impressions : 0,
        clusterRevenuePerSessionRub: clusterRevenueByCluster.get(pathCluster) ?? null,
        hasEmptyShowcase: emptyShowcasePaths.has(edge.canonicalPath),
        hasCannibalization: cannibalizedPaths.has(edge.canonicalPath),
        evidenceConfidence: 'search_verified',
      });
    }
  }

  for (const cand of report.unprovenMatrix.slice(0, 100)) {
    if (inputsMap.has(cand.canonicalPath)) continue;
    inputsMap.set(cand.canonicalPath, {
      canonicalPath: cand.canonicalPath,
      action: 'CREATE',
      impressions: cand.wsExactSum,
      position: null,
      actualCtr: null,
      clusterRevenuePerSessionRub: null,
      hasEmptyShowcase: false,
      hasCannibalization: false,
      evidenceConfidence: 'matrix_only',
    });
  }

  const ranked = rankOpportunities([...inputsMap.values()]);
  const summary = {
    cannibalizationCount: report.cannibalization.length,
    multiIntentCount: report.multiIntent.length,
    strikingDistanceCount: report.strikingDistance.length,
    ctrGapCount: report.ctrGap.length,
    unprovenMatrixCount: report.unprovenMatrix.length,
  };

  const mdOut = path.resolve(rootDir, args.out);
  const jsonOut = mdOut.replace(/\.md$/i, '.json');
  mkdirSync(path.dirname(mdOut), { recursive: true });
  writeFileSync(mdOut, formatOpportunityMarkdown(ranked, summary, args.top), 'utf8');
  writeFileSync(jsonOut, JSON.stringify({ summary, ranked }, null, 2), 'utf8');

  console.log(`Opportunity queue built: ${ranked.length} items. Written to ${args.out}`);
  return { summary, ranked };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runBuildOpportunities().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'seo:opportunities failed');
    process.exitCode = 1;
  });
}
