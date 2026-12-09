import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import type { AffiliateAttributionReport } from '@/lib/analytics/affiliate-attribution';
import type { ScoredOpportunity } from '@/lib/seo/opportunity-score';
import type { IndexHealthStatus, InventoryWave } from '@/lib/seo/url-inventory';
import type { GateDecision } from '@/lib/seo/wave-gate';

export type ConfidenceLevel = 'none' | 'low' | 'medium' | 'high';

export interface MetricEnvelope<T> {
  current: T | 'UNKNOWN';
  prevComparablePeriod: T | 'UNKNOWN';
  cohort: string;
  sampleSize: number;
  confidence: ConfidenceLevel;
  sourceFreshness: string | 'UNKNOWN';
}

export interface WeeklyReportInput {
  reportDate: string;
  acquisition: {
    gscImpressions: MetricEnvelope<number>;
    gscClicks: MetricEnvelope<number>;
    yandexImpressions: MetricEnvelope<number>;
    yandexClicks: MetricEnvelope<number>;
    metrikaOrganicVisits: MetricEnvelope<number>;
  };
  indexation: {
    totalUrls: number;
    byStatus: Partial<Record<IndexHealthStatus, number>>;
    byWave: Record<InventoryWave, { total: number; byStatus: Partial<Record<IndexHealthStatus, number>> }>;
    sourceFreshness: string | 'UNKNOWN';
  };
  emptyShowcases: {
    emptyCount: number;
    brokenTermsUrls: string[];
    staleVerifiedOffers: string[];
  };
  contentQuality: {
    refreshQueueCount: number;
    triggers: Record<string, number>;
  };
  cannibalizationAlerts: Array<{
    engine: string;
    normalizedQuery: string;
    primaryUrl: string;
    secondaryUrls: string[];
    totalImpressions: number;
  }>;
  affiliateRevenue: {
    attribution: AffiliateAttributionReport | null;
    sourceFreshness: string | 'UNKNOWN';
  };
  topOpportunities: ScoredOpportunity[];
  aliceAiLastEntry: {
    date: string;
    sovPct: string;
    tier: string;
    citedUrls: string;
  } | null;
  spendLedger: {
    totalSpendRub: number | 'UNKNOWN';
    period: string;
  };
  decisionFlags: Array<{
    flag: GateDecision;
    scope: string;
    reason: string;
    metricRef: string;
  }>;
}

export interface WeeklyExecutiveReport extends WeeklyReportInput {
  generatedAt: string;
  revenueSummary: {
    paidRevenueRub: number | 'UNKNOWN';
    approvedRevenueRub: number | 'UNKNOWN';
    pendingRevenueRub: number | 'UNKNOWN';
    sampleSize: number;
    confidence: ConfidenceLevel;
  };
}

export function parseLastAliceAiEntry(markdownPath: string): WeeklyReportInput['aliceAiLastEntry'] {
  if (!existsSync(markdownPath)) return null;
  const content = readFileSync(markdownPath, 'utf8');
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|') && !l.startsWith('| ---') && !l.startsWith('| Дата'));
  const lastLine = lines.at(-1);
  if (!lastLine) return null;
  const cells = lastLine
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim());
  if (cells.length < 4) return null;
  return {
    date: cells[0] ?? '',
    sovPct: cells[1] ?? '',
    tier: cells[2] ?? '',
    citedUrls: cells[3] ?? '',
  };
}

export function buildWeeklyExecutiveReport(input: WeeklyReportInput): WeeklyExecutiveReport {
  const attr = input.affiliateRevenue.attribution;
  const paidRevenueRub = attr ? attr.totals.paidRevenueRub : 'UNKNOWN';
  const approvedRevenueRub = attr ? attr.totals.approvedRevenueRub : 'UNKNOWN';
  const pendingRevenueRub = attr ? attr.totals.pendingRevenueRub : 'UNKNOWN';

  return {
    ...input,
    generatedAt: new Date().toISOString(),
    revenueSummary: {
      paidRevenueRub,
      approvedRevenueRub,
      pendingRevenueRub,
      sampleSize: attr ? attr.totals.sampleSize : 0,
      confidence: attr ? attr.totals.confidence : 'none',
    },
  };
}

export function formatWeeklyExecutiveMarkdown(report: WeeklyExecutiveReport): string {
  const fmtMetric = <T>(label: string, m: MetricEnvelope<T>) =>
    `- **${label}:** current=\`${m.current}\`, prev=\`${m.prevComparablePeriod}\`, cohort=\`${m.cohort}\`, n=${m.sampleSize}, confidence=\`${m.confidence}\`, freshness=\`${m.sourceFreshness}\``;

  const lines: string[] = [
    `# Weekly Executive SEO Report (${report.reportDate})`,
    '',
    `- **Generated at (UTC):** ${report.generatedAt}`,
    '',
    '## 1. Acquisition',
    fmtMetric('GSC Impressions', report.acquisition.gscImpressions),
    fmtMetric('GSC Clicks', report.acquisition.gscClicks),
    fmtMetric('Yandex Impressions', report.acquisition.yandexImpressions),
    fmtMetric('Yandex Clicks', report.acquisition.yandexClicks),
    fmtMetric('Metrika Organic Visits', report.acquisition.metrikaOrganicVisits),
    '',
    '## 2. Indexation (by status & wave)',
    `- **Total URLs:** ${report.indexation.totalUrls} (freshness: \`${report.indexation.sourceFreshness}\`)`,
    ...Object.entries(report.indexation.byStatus).map(([k, v]) => `- ${k}: ${v}`),
    '',
    '## 3. Empty Showcases & Offer Health',
    `- **Empty Showcase Pages:** ${report.emptyShowcases.emptyCount}`,
    `- **Broken officialTermsUrl:** ${report.emptyShowcases.brokenTermsUrls.length}`,
    `- **Stale termsVerifiedAt (>30d):** ${report.emptyShowcases.staleVerifiedOffers.length}`,
    '',
    '## 4. Content Quality & Refresh Queue',
    `- **Refresh Queue Items:** ${report.contentQuality.refreshQueueCount}`,
    '',
    '## 5. Cannibalization Alerts',
    `- **Active Conflicts:** ${report.cannibalizationAlerts.length}`,
    '',
    '## 6. Affiliate Revenue & EPC-by-Cluster',
    `- **Paid Revenue (RUB):** ${report.revenueSummary.paidRevenueRub}`,
    `- **Approved Revenue (RUB):** ${report.revenueSummary.approvedRevenueRub}`,
    `- **Pending Revenue (RUB, excluded from paid):** ${report.revenueSummary.pendingRevenueRub}`,
    `- **Sample Size / Confidence:** ${report.revenueSummary.sampleSize} / ${report.revenueSummary.confidence}`,
    '',
    '## 7. Top-10 Opportunities',
    ...report.topOpportunities.slice(0, 10).map((o, i) => `${i + 1}. [${o.action}] ${o.canonicalPath} — score=${o.score} (${o.evidenceConfidence})`),
    '',
    '## 8. Alice AI Manual Log',
    report.aliceAiLastEntry
      ? `- **Latest (${report.aliceAiLastEntry.date}):** SoV=${report.aliceAiLastEntry.sovPct}, Tier=${report.aliceAiLastEntry.tier}, URLs=${report.aliceAiLastEntry.citedUrls}`
      : '- No entries found in `docs/ALICE_AI_LOG.md`.',
    '',
    '## 9. Spend Ledger',
    `- **Total Spend (RUB):** ${report.spendLedger.totalSpendRub} (${report.spendLedger.period})`,
    '',
    '## 10. Stop / Go Decision Flags',
    ...report.decisionFlags.map((f) => `- **[${f.flag}] ${f.scope}:** ${f.reason} (\`${f.metricRef}\`)`),
    '',
  ];

  return lines.join('\n');
}

export function parseWeeklyReportArgs(argv: readonly string[]): {
  date: string;
  outDir: string;
  spendFile: string | null;
} {
  let date = new Date().toISOString().slice(0, 10);
  let outDir = 'reports/weekly';
  let spendFile: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--date') {
      const val = argv[i + 1];
      if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) throw new Error('--date requires YYYY-MM-DD');
      date = val;
      i += 1;
    } else if (arg === '--out-dir') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--out-dir requires a directory');
      outDir = val;
      i += 1;
    } else if (arg === '--spend-file') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--spend-file requires a path');
      spendFile = val;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { date, outDir, spendFile };
}

function unknownMetric<T>(cohort: string): MetricEnvelope<T> {
  return {
    current: 'UNKNOWN',
    prevComparablePeriod: 'UNKNOWN',
    cohort,
    sampleSize: 0,
    confidence: 'none',
    sourceFreshness: 'UNKNOWN',
  };
}

export async function runWeeklyReport(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseWeeklyReportArgs(argv);
  const rootDir = process.cwd();

  const aliceAiLastEntry = parseLastAliceAiEntry(path.join(rootDir, 'docs/ALICE_AI_LOG.md'));
  let spendLedger: WeeklyReportInput['spendLedger'] = { totalSpendRub: 'UNKNOWN', period: 'N/A' };
  if (args.spendFile && existsSync(path.resolve(rootDir, args.spendFile))) {
    try {
      const parsed = JSON.parse(readFileSync(path.resolve(rootDir, args.spendFile), 'utf8')) as {
        totalSpendRub?: number;
        period?: string;
      };
      if (typeof parsed.totalSpendRub === 'number') {
        spendLedger = { totalSpendRub: parsed.totalSpendRub, period: parsed.period ?? args.date };
      }
    } catch {
      spendLedger = { totalSpendRub: 'UNKNOWN', period: 'error' };
    }
  }

  const report = buildWeeklyExecutiveReport({
    reportDate: args.date,
    acquisition: {
      gscImpressions: unknownMetric('all_published'),
      gscClicks: unknownMetric('all_published'),
      yandexImpressions: unknownMetric('all_published'),
      yandexClicks: unknownMetric('all_published'),
      metrikaOrganicVisits: unknownMetric('all_published'),
    },
    indexation: {
      totalUrls: 0,
      byStatus: {},
      byWave: {
        existing_55: { total: 0, byStatus: {} },
        'T5-18': { total: 0, byStatus: {} },
        static: { total: 0, byStatus: {} },
        other: { total: 0, byStatus: {} },
      },
      sourceFreshness: 'UNKNOWN',
    },
    emptyShowcases: {
      emptyCount: 0,
      brokenTermsUrls: [],
      staleVerifiedOffers: [],
    },
    contentQuality: {
      refreshQueueCount: 0,
      triggers: {},
    },
    cannibalizationAlerts: [],
    affiliateRevenue: {
      attribution: null,
      sourceFreshness: 'UNKNOWN',
    },
    topOpportunities: [],
    aliceAiLastEntry,
    spendLedger,
    decisionFlags: [
      {
        flag: 'HOLD',
        scope: 'Wave_1',
        reason: 'Awaiting live GSC/Yandex/Metrika sync baseline data',
        metricRef: 'acquisition.gscImpressions',
      },
    ],
  });

  const outDir = path.resolve(rootDir, args.outDir);
  mkdirSync(outDir, { recursive: true });
  const mdPath = path.join(outDir, `${args.date}.md`);
  const jsonPath = path.join(outDir, `${args.date}.json`);
  writeFileSync(mdPath, formatWeeklyExecutiveMarkdown(report), 'utf8');
  writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

  console.log(`Weekly Executive Report written to ${mdPath}`);
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runWeeklyReport().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'seo:report failed');
    process.exitCode = 1;
  });
}
