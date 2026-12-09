import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { gte } from 'drizzle-orm';
import { seoSearchDaily } from '@/db/schema';
import type { SearchDailyRow } from '@/lib/analytics/types';
import { hasDatabaseUrl } from '@/lib/env';
import { pseoPath } from '@/lib/pseo/urls';
import { analyzeQueryUrlGraph } from '@/lib/seo/cannibalization';
import { rankOpportunities, type OpportunityScoreInput, type ScoredOpportunity } from '@/lib/seo/opportunity-score';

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

export async function runBuildOpportunities(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseOpportunityArgs(argv);
  const rootDir = process.cwd();

  let searchRows: SearchDailyRow[] = [];
  if (hasDatabaseUrl() && !args.fixtures) {
    const { db } = await import('@/db');
    try {
      const since = new Date();
      since.setUTCDate(since.getUTCDate() - 60);
      const sinceDate = since.toISOString().slice(0, 10);
      const rows = await db.select().from(seoSearchDaily).where(gte(seoSearchDaily.date, sinceDate));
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
    } finally {
      await db.$client.end();
    }
  }

  const seedIntents = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-mfo-intents.json'), 'utf8')) as Array<{
    slug: string;
    wsExactSum?: number;
  }>;
  const matrixCandidates = seedIntents.map((item) => ({
    canonicalPath: pseoPath('mfo_intent', item.slug),
    slug: item.slug,
    cluster: 'mfo_intent',
    wsExactSum: item.wsExactSum ?? 0,
  }));

  const report = analyzeQueryUrlGraph({
    searchRows,
    matrixCandidates,
  });

  const cannibalizedPaths = new Set(
    report.cannibalization.flatMap((c) => [c.primaryUrl.canonicalPath, ...c.secondaryUrls.map((s) => s.canonicalPath)]),
  );

  const inputsMap = new Map<string, OpportunityScoreInput>();
  for (const edge of report.strikingDistance) {
    const existing = inputsMap.get(edge.canonicalPath);
    if (!existing || edge.impressions > existing.impressions) {
      inputsMap.set(edge.canonicalPath, {
        canonicalPath: edge.canonicalPath,
        action: cannibalizedPaths.has(edge.canonicalPath) ? 'MERGE' : 'IMPROVE',
        impressions: edge.impressions,
        position: edge.position,
        actualCtr: edge.impressions > 0 ? edge.clicks / edge.impressions : 0,
        clusterRevenuePerSessionRub: null,
        hasEmptyShowcase: false,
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
