import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, eq, gte, lte } from 'drizzle-orm';
import { offers, pages, seoMetrikaDaily, seoSearchDaily } from '@/db/schema';
import { buildAffiliateAttribution, type AffiliateAttributionReport } from '@/lib/analytics/affiliate-attribution';
import type { SearchDailyRow } from '@/lib/analytics/types';
import { loadAffiliateDataFromDb } from '@/lib/analytics/warehouse-store';
import { hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { pseoSlug } from '@/lib/pseo/page-record';
import { clusterPaths, pseoPath } from '@/lib/pseo/urls';
import { analyzeQueryUrlGraph } from '@/lib/seo/cannibalization';
import type { ScoredOpportunity } from '@/lib/seo/opportunity-score';
import {
  extractCostExample,
  getStaticInventoryPaths,
  isIndexablePseoPage,
  loadPublicOfferCatalogs,
  matchPageActiveOffers,
  type IndexHealthStatus,
  type InventoryWave,
} from '@/lib/seo/url-inventory';
import { evaluatePreviousWaveGate, type GateDecision, type PreviousWaveMetrics } from '@/lib/seo/wave-gate';
import { DEFAULT_WAVE_GATE_CONFIG } from '@/lib/seo/wave-gate-config';

export type ConfidenceLevel = 'none' | 'low' | 'medium' | 'high';

export interface MetricEnvelope<T> {
  current: T | 'UNKNOWN';
  prevComparablePeriod: T | 'UNKNOWN';
  cohort: string;
  sampleSize: number;
  confidence: ConfidenceLevel;
  sourceFreshness: string | 'UNKNOWN';
  currWindow?: string;
  prevWindow?: string;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function computeAlignedWindowTotals<T extends { date: string }>(
  rows: readonly T[],
  valueFn: (row: T) => number,
  cohort: string,
  windowDays = 7,
): MetricEnvelope<number> {
  if (rows.length === 0) {
    return unknownMetric(cohort);
  }
  let maxDate = '';
  for (const row of rows) {
    if (row.date > maxDate) maxDate = row.date;
  }
  if (!maxDate) {
    return unknownMetric(cohort);
  }

  const currStart = shiftIsoDate(maxDate, -(windowDays - 1));
  const prevEnd = shiftIsoDate(maxDate, -windowDays);
  const prevStart = shiftIsoDate(maxDate, -(windowDays * 2 - 1));

  let currSum = 0;
  let prevSum = 0;
  let currRows = 0;
  let prevRows = 0;

  for (const row of rows) {
    if (row.date >= currStart && row.date <= maxDate) {
      currRows += 1;
      currSum += valueFn(row);
    } else if (row.date >= prevStart && row.date <= prevEnd) {
      prevRows += 1;
      prevSum += valueFn(row);
    }
  }

  if (currRows === 0 && prevRows === 0) {
    return unknownMetric(cohort);
  }

  return {
    current: currRows > 0 ? currSum : 'UNKNOWN',
    prevComparablePeriod: prevRows > 0 ? prevSum : 'UNKNOWN',
    cohort,
    sampleSize: currRows + prevRows,
    confidence: currRows > 0 && prevRows > 0 ? 'high' : 'low',
    sourceFreshness: maxDate,
    currWindow: `${currStart}..${maxDate}`,
    prevWindow: `${prevStart}..${prevEnd}`,
  };
}

export function evaluateIndexQualityFlags(
  indexation: WeeklyReportInput['indexation'],
): WeeklyReportInput['decisionFlags'] {
  if (indexation.totalUrls === 'UNKNOWN') {
    return [
      {
        flag: 'HOLD',
        scope: 'Indexation',
        reason: 'Indexation audit data unavailable (indexation.totalUrls=UNKNOWN)',
        metricRef: 'indexation.totalUrls',
      },
    ];
  }
  if (typeof indexation.totalUrls !== 'number' || indexation.totalUrls <= 0) {
    return [];
  }

  const unknownCount = indexation.byStatus.UNKNOWN ?? 0;
  const evaluatedUrls = Math.max(0, indexation.totalUrls - unknownCount);
  if (evaluatedUrls === 0) {
    return [];
  }

  const flags: WeeklyReportInput['decisionFlags'] = [];
  const lowQ = indexation.byStatus.LOW_QUALITY_SIGNAL ?? 0;
  const techB = indexation.byStatus.TECHNICAL_BLOCK ?? 0;
  const lowQRate = lowQ / evaluatedUrls;
  const techRate = techB / evaluatedUrls;

  if (lowQRate >= DEFAULT_WAVE_GATE_CONFIG.stopLowQualityRate) {
    flags.push({
      flag: 'STOP',
      scope: 'IndexQuality',
      reason: `LOW_QUALITY_SIGNAL rate ${(lowQRate * 100).toFixed(1)}% (${lowQ}/${evaluatedUrls} evaluated) >= 15%`,
      metricRef: 'indexation.byStatus.LOW_QUALITY_SIGNAL',
    });
  } else if (lowQRate >= DEFAULT_WAVE_GATE_CONFIG.maxLowQualityRate) {
    flags.push({
      flag: 'HOLD',
      scope: 'IndexQuality',
      reason: `LOW_QUALITY_SIGNAL rate ${(lowQRate * 100).toFixed(1)}% (${lowQ}/${evaluatedUrls} evaluated) >= 5%`,
      metricRef: 'indexation.byStatus.LOW_QUALITY_SIGNAL',
    });
  }

  if (techRate >= DEFAULT_WAVE_GATE_CONFIG.stopTechnicalFailureRate) {
    flags.push({
      flag: 'STOP',
      scope: 'CrawlSurface',
      reason: `TECHNICAL_BLOCK rate ${(techRate * 100).toFixed(1)}% (${techB}/${evaluatedUrls} evaluated) >= 15%`,
      metricRef: 'indexation.byStatus.TECHNICAL_BLOCK',
    });
  } else if (techRate >= DEFAULT_WAVE_GATE_CONFIG.maxTechnicalFailureRate) {
    flags.push({
      flag: 'HOLD',
      scope: 'CrawlSurface',
      reason: `TECHNICAL_BLOCK rate ${(techRate * 100).toFixed(1)}% (${techB}/${evaluatedUrls} evaluated) >= 5%`,
      metricRef: 'indexation.byStatus.TECHNICAL_BLOCK',
    });
  }

  return flags;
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
    totalUrls: number | 'UNKNOWN';
    byStatus: Partial<Record<IndexHealthStatus, number>>;
    byWave: Partial<Record<InventoryWave, { total: number | 'UNKNOWN'; byStatus: Partial<Record<IndexHealthStatus, number>> }>> & {
      existing_55: { total: number | 'UNKNOWN'; byStatus: Partial<Record<IndexHealthStatus, number>> };
      'T5-18': { total: number | 'UNKNOWN'; byStatus: Partial<Record<IndexHealthStatus, number>> };
      static: { total: number | 'UNKNOWN'; byStatus: Partial<Record<IndexHealthStatus, number>> };
      other: { total: number | 'UNKNOWN'; byStatus: Partial<Record<IndexHealthStatus, number>> };
    };
    sourceFreshness: string | 'UNKNOWN';
  };
  emptyShowcases: {
    emptyCount: number | 'UNKNOWN';
    brokenTermsUrls: string[] | 'UNKNOWN';
    staleVerifiedOffers: string[] | 'UNKNOWN';
  };
  contentQuality: {
    refreshQueueCount: number | 'UNKNOWN';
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
  const fmtMetric = <T>(label: string, m: MetricEnvelope<T>) => {
    const windowInfo = m.currWindow && m.prevWindow ? `, window=\`${m.currWindow}\` vs \`${m.prevWindow}\`` : '';
    return `- **${label}:** current=\`${m.current}\`, prev=\`${m.prevComparablePeriod}\`, cohort=\`${m.cohort}\`, n=${m.sampleSize}, confidence=\`${m.confidence}\`, freshness=\`${m.sourceFreshness}\`${windowInfo}`;
  };

  const brokenCount = report.emptyShowcases.brokenTermsUrls === 'UNKNOWN'
    ? 'UNKNOWN'
    : report.emptyShowcases.brokenTermsUrls.length;
  const staleCount = report.emptyShowcases.staleVerifiedOffers === 'UNKNOWN'
    ? 'UNKNOWN'
    : report.emptyShowcases.staleVerifiedOffers.length;

  const waveLines = (['existing_55', 'T5-18', 'mfo_dir'] as const)
    .map((wave) => {
      const entry = report.indexation.byWave[wave];
      if (!entry || (wave === 'mfo_dir' && entry.total === 'UNKNOWN')) return null;
      const statuses = Object.entries(entry.byStatus)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      return `- **Wave ${wave}:** total=${entry.total}${statuses ? ` (${statuses})` : ''}`;
    })
    .filter((line): line is string => line !== null);

  const clusterRevenueLines = report.affiliateRevenue.attribution
    ? Object.entries(report.affiliateRevenue.attribution.byCluster).map(([cluster, bucket]) =>
        `- **${cluster}:** epc=${bucket.epcRub} RUB, paid=${bucket.paidRevenueRub}, approved=${bucket.approvedRevenueRub}, pending=${bucket.pendingRevenueRub}, n=${bucket.sampleSize} (${bucket.confidence})`,
      )
    : [];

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
    ...waveLines,
    '',
    '## 3. Empty Showcases & Offer Health',
    `- **Empty Showcase Pages:** ${report.emptyShowcases.emptyCount}`,
    `- **Broken officialTermsUrl:** ${brokenCount}`,
    `- **Stale termsVerifiedAt (>30d):** ${staleCount}`,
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
    ...clusterRevenueLines,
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
  refreshInputs: boolean;
} {
  let date = new Date().toISOString().slice(0, 10);
  let outDir = 'reports/weekly';
  let spendFile: string | null = null;
  let refreshInputs = false;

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
    } else if (arg === '--refresh-inputs') {
      refreshInputs = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { date, outDir, spendFile, refreshInputs };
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

export function buildWave1DecisionFlag(
  metrics: PreviousWaveMetrics,
): WeeklyReportInput['decisionFlags'][number] {
  const gate = evaluatePreviousWaveGate(metrics);
  if (gate.decision === 'GO') {
    return {
      flag: 'GO',
      scope: 'Wave_1',
      reason: `T5-18 gate passed (${metrics.urlsWithImpressions}/${metrics.totalUrls} URLs with impressions)`,
      metricRef: 'waveGate.T5-18',
    };
  }
  const failing = gate.checks.filter((c) => c.status !== 'GO');
  const reasons = failing.map((c) => {
    if (c.criterion === 'impressionCoverage' && typeof c.actual === 'number') {
      return `T5-18 impressionCoverage ${(c.actual * 100).toFixed(1)}% < ${(DEFAULT_WAVE_GATE_CONFIG.minImpressionCoverage * 100).toFixed(0)}% (${c.note})`;
    }
    return `${c.criterion}=${c.actual} (${c.note})`;
  });
  return {
    flag: gate.decision,
    scope: 'Wave_1',
    reason: reasons.join('; '),
    metricRef: 'waveGate.T5-18',
  };
}

export async function runWeeklyReport(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseWeeklyReportArgs(argv);
  const rootDir = process.cwd();

  if (args.refreshInputs) {
    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    for (const script of [
      'scripts/seo/audit-index.ts',
      'scripts/seo/check-freshness.ts',
      'scripts/seo/build-opportunities.ts',
    ]) {
      execFileSync(npxBin, ['tsx', script], { cwd: rootDir, stdio: 'inherit' });
    }
  }

  const staleArtifacts: string[] = [];
  const staleCutoffMs = Date.now() - 24 * 3_600_000;
  for (const rel of ['tmp/index-audit.json', 'tmp/freshness-report.json', 'tmp/opportunity-queue.json']) {
    const abs = path.resolve(rootDir, rel);
    if (existsSync(abs) && statSync(abs).mtimeMs < staleCutoffMs) {
      staleArtifacts.push(rel);
    }
  }

  const aliceAiLastEntry =
    parseLastAliceAiEntry(path.join(rootDir, 'docs/ALICE_AI_LOG.md')) ??
    parseLastAliceAiEntry(path.join(rootDir, 'data/alice-ai-log.md'));
  let spendLedger: WeeklyReportInput['spendLedger'] = { totalSpendRub: 'UNKNOWN', period: 'N/A' };
  const resolvedSpendPath = args.spendFile
    ? path.resolve(rootDir, args.spendFile)
    : path.resolve(rootDir, 'data/spend-ledger.json');
  if (existsSync(resolvedSpendPath)) {
    try {
      const parsed = JSON.parse(readFileSync(resolvedSpendPath, 'utf8')) as {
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

  let topOpportunities: ScoredOpportunity[] = [];
  const oppPath = path.resolve(rootDir, 'tmp/opportunity-queue.json');
  if (existsSync(oppPath)) {
    try {
      const oppData = JSON.parse(readFileSync(oppPath, 'utf8')) as { ranked?: ScoredOpportunity[] };
      topOpportunities = oppData.ranked ?? [];
    } catch {
      topOpportunities = [];
    }
  }

  let indexation: WeeklyReportInput['indexation'] = {
    totalUrls: 'UNKNOWN',
    byStatus: {},
    byWave: {
      existing_55: { total: 'UNKNOWN', byStatus: {} },
      'T5-18': { total: 'UNKNOWN', byStatus: {} },
      mfo_dir: { total: 'UNKNOWN', byStatus: {} },
      static: { total: 'UNKNOWN', byStatus: {} },
      other: { total: 'UNKNOWN', byStatus: {} },
    },
    sourceFreshness: 'UNKNOWN',
  };

  let emptyShowcases: WeeklyReportInput['emptyShowcases'] = {
    emptyCount: 'UNKNOWN',
    brokenTermsUrls: 'UNKNOWN',
    staleVerifiedOffers: 'UNKNOWN',
  };

  const t518Paths = new Set<string>();
  const auditInventoryPaths = new Set<string>();
  let t518TechnicalBlock = 0;
  let t518LowQuality = 0;

  const auditPath = path.resolve(rootDir, 'tmp/index-audit.json');
  if (existsSync(auditPath)) {
    try {
      const auditData = JSON.parse(readFileSync(auditPath, 'utf8')) as {
        report?: {
          generatedAt?: string;
          totalUrls?: number;
          byStatus?: Partial<Record<IndexHealthStatus, number>>;
          waves?: Array<{ wave: InventoryWave; total: number; byStatus: Partial<Record<IndexHealthStatus, number>> }>;
          emptyShowcase?: { total: number };
        };
        inventory?: Array<{
          canonicalPath?: string;
          wave?: InventoryWave;
          status?: IndexHealthStatus;
          indexHealthStatus?: IndexHealthStatus;
        }>;
      };
      for (const item of auditData.inventory ?? []) {
        if (typeof item.canonicalPath === 'string') {
          auditInventoryPaths.add(item.canonicalPath);
        }
        const health = item.indexHealthStatus ?? item.status;
        if (item.wave === 'T5-18' && typeof item.canonicalPath === 'string') {
          t518Paths.add(item.canonicalPath);
          if (health === 'TECHNICAL_BLOCK') t518TechnicalBlock += 1;
          if (health === 'LOW_QUALITY_SIGNAL') t518LowQuality += 1;
        }
      }
      if (auditData.report && typeof auditData.report.totalUrls === 'number') {
        const byWave: WeeklyReportInput['indexation']['byWave'] = {
          existing_55: { total: 'UNKNOWN', byStatus: {} },
          'T5-18': { total: 'UNKNOWN', byStatus: {} },
          mfo_dir: { total: 'UNKNOWN', byStatus: {} },
          static: { total: 'UNKNOWN', byStatus: {} },
          other: { total: 'UNKNOWN', byStatus: {} },
        };
        for (const w of auditData.report.waves ?? []) {
          byWave[w.wave] = { total: w.total, byStatus: w.byStatus };
        }
        indexation = {
          totalUrls: auditData.report.totalUrls,
          byStatus: auditData.report.byStatus ?? {},
          byWave,
          sourceFreshness: auditData.report.generatedAt ?? args.date,
        };
        if (auditData.report.emptyShowcase) {
          emptyShowcases.emptyCount = auditData.report.emptyShowcase.total;
        }
      }
    } catch {
      // Keep UNKNOWN
    }
  }

  let contentQuality: WeeklyReportInput['contentQuality'] = {
    refreshQueueCount: 'UNKNOWN',
    triggers: {},
  };
  const freshnessPath = path.resolve(rootDir, 'tmp/freshness-report.json');
  if (existsSync(freshnessPath)) {
    try {
      const fresh = JSON.parse(readFileSync(freshnessPath, 'utf8')) as {
        items?: Array<{ trigger: string; target: string }>;
      };
      if (Array.isArray(fresh.items)) {
        const triggers: Record<string, number> = {};
        const broken: string[] = [];
        const stale: string[] = [];
        for (const item of fresh.items) {
          triggers[item.trigger] = (triggers[item.trigger] ?? 0) + 1;
          if (item.trigger === 'BROKEN_TERMS_URL') broken.push(item.target);
          if (item.trigger === 'STALE_TERMS') stale.push(item.target);
        }
        contentQuality = { refreshQueueCount: fresh.items.length, triggers };
        emptyShowcases = {
          ...emptyShowcases,
          brokenTermsUrls: broken,
          staleVerifiedOffers: stale,
        };
      }
    } catch {
      // Keep UNKNOWN
    }
  }

  const acquisition: WeeklyReportInput['acquisition'] = {
    gscImpressions: unknownMetric('all_published'),
    gscClicks: unknownMetric('all_published'),
    yandexImpressions: unknownMetric('all_published'),
    yandexClicks: unknownMetric('all_published'),
    metrikaOrganicVisits: unknownMetric('all_published'),
  };
  let cannibalizationAlerts: WeeklyReportInput['cannibalizationAlerts'] = [];
  let affiliateAttribution: AffiliateAttributionReport | null = null;
  let affiliateFreshness: string | 'UNKNOWN' = 'UNKNOWN';
  const t518ImpressionsSet = new Set<string>();
  let activeMfoOffers = 0;

  if (hasDatabaseUrl()) {
    const { db } = await import('@/db');
    try {
      const now = new Date(`${args.date}T00:00:00.000Z`);
      const d21 = new Date(now);
      d21.setUTCDate(d21.getUTCDate() - 21);
      const d14 = new Date(now);
      d14.setUTCDate(d14.getUTCDate() - 14);
      const d21Str = d21.toISOString().slice(0, 10);
      const d14Str = d14.toISOString().slice(0, 10);

      const dbSearchRows = await db
        .select()
        .from(seoSearchDaily)
        .where(and(gte(seoSearchDaily.date, d21Str), lte(seoSearchDaily.date, args.date)));
      const allSearchRows: SearchDailyRow[] = dbSearchRows.map((r) => ({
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
      const searchRows = allSearchRows.filter((r) => r.date >= d14Str);

      let indexablePaths: Set<string>;
      if (auditInventoryPaths.size > 0) {
        indexablePaths = new Set(auditInventoryPaths);
      } else {
        const [dbPages, catalogs] = await Promise.all([
          db.select().from(pages).where(eq(pages.isPublished, true)).orderBy(pages.id),
          loadPublicOfferCatalogs(),
        ]);
        indexablePaths = new Set<string>(getStaticInventoryPaths().map((s) => s.canonicalPath));
        for (const row of dbPages) {
          const prefix = `${clusterPaths[row.cluster].slice(1)}-`;
          const routeSlug = row.cluster === 'bfl_city'
            ? (row.geoSlug ?? row.slug)
            : (row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug);
          if (!pseoSlug.safeParse(routeSlug).success || isBlockedBrandText(routeSlug)) continue;
          const matched = matchPageActiveOffers(row.cluster, routeSlug, row.filterRulesJson, catalogs.mfoCatalog, {
            partnerOffers: catalogs.partnerOffers,
            costExample: extractCostExample(row.contentJson),
          });
          if (!isIndexablePseoPage(row.cluster, matched.length)) continue;
          indexablePaths.add(pseoPath(row.cluster, routeSlug));
        }
      }

      const cannibal = analyzeQueryUrlGraph({ searchRows, indexablePaths });
      cannibalizationAlerts = cannibal.cannibalization.map((c) => ({
        engine: c.engine,
        normalizedQuery: c.normalizedQuery,
        primaryUrl: c.primaryUrl.canonicalPath,
        secondaryUrls: c.secondaryUrls.map((s) => s.canonicalPath),
        totalImpressions: c.totalImpressions,
      }));

      for (const r of searchRows) {
        if (r.impressions > 0 && t518Paths.has(r.canonicalPath)) {
          t518ImpressionsSet.add(r.canonicalPath);
        }
      }

      const googlePageRows = allSearchRows.filter((r) => r.engine === 'google' && r.query === null);
      const yandexPageRows = allSearchRows.filter((r) => r.engine === 'yandex' && r.query === null);

      if (googlePageRows.length > 0) {
        acquisition.gscImpressions = computeAlignedWindowTotals(googlePageRows, (r) => r.impressions, 'all_published');
        acquisition.gscClicks = computeAlignedWindowTotals(googlePageRows, (r) => r.clicks, 'all_published');
      }
      if (yandexPageRows.length > 0) {
        acquisition.yandexImpressions = computeAlignedWindowTotals(yandexPageRows, (r) => r.impressions, 'all_published');
        acquisition.yandexClicks = computeAlignedWindowTotals(yandexPageRows, (r) => r.clicks, 'all_published');
      }

      const metrikaRows = await db
        .select()
        .from(seoMetrikaDaily)
        .where(and(gte(seoMetrikaDaily.date, d21Str), lte(seoMetrikaDaily.date, args.date)));
      const organicMetrikaRows = metrikaRows.filter((m) => m.trafficSource === 'organic');
      if (organicMetrikaRows.length > 0) {
        acquisition.metrikaOrganicVisits = computeAlignedWindowTotals(organicMetrikaRows, (m) => m.visits, 'organic');
      }

      const affiliateData = await loadAffiliateDataFromDb(d14Str, args.date);
      if (affiliateData.clicks.length > 0 || affiliateData.postbacks.length > 0) {
        affiliateAttribution = buildAffiliateAttribution(affiliateData);
        affiliateFreshness = args.date;
      }

      const activeMfoRows = await db
        .select({ id: offers.id })
        .from(offers)
        .where(and(eq(offers.isActive, true), eq(offers.category, 'mfo')));
      activeMfoOffers = activeMfoRows.length;
    } finally {
      await db.$client.end();
    }
  }

  const decisionFlags: WeeklyReportInput['decisionFlags'] = [];
  if (t518Paths.size > 0) {
    const outboundSessions = affiliateAttribution?.totals.sampleSize ?? 0;
    const approvedPerSession =
      affiliateAttribution && outboundSessions > 0
        ? affiliateAttribution.totals.approvedRevenueRub / outboundSessions
        : null;
    const proxyPerSession =
      affiliateAttribution && outboundSessions > 0
        ? (affiliateAttribution.totals.approvedRevenueRub + affiliateAttribution.totals.pendingRevenueRub) / outboundSessions
        : null;
    decisionFlags.push(
      buildWave1DecisionFlag({
        waveName: 'T5-18',
        totalUrls: t518Paths.size,
        urlsWithImpressions: t518ImpressionsSet.size,
        technicalBlockCount: t518TechnicalBlock,
        lowQualityCount: t518LowQuality,
        unresolvedCannibalizationCount: cannibalizationAlerts.length,
        commercialCategoriesActiveOffers: { mfo: activeMfoOffers },
        organicOutboundSessions: outboundSessions,
        approvedRevenuePerSessionRub: approvedPerSession,
        proxyRevenuePerSessionRub: proxyPerSession,
      }),
    );
  } else if (acquisition.gscImpressions.current === 'UNKNOWN' && acquisition.yandexImpressions.current === 'UNKNOWN') {
    decisionFlags.push({
      flag: 'HOLD',
      scope: 'Wave_1',
      reason: 'Awaiting live GSC/Yandex/Metrika sync baseline data',
      metricRef: 'acquisition.gscImpressions',
    });
  }

  decisionFlags.push(...evaluateIndexQualityFlags(indexation));

  for (const staleRel of staleArtifacts) {
    decisionFlags.push({
      flag: 'HOLD',
      scope: 'InputFreshness',
      reason: `STALE_INPUT_ARTIFACT: ${staleRel} is older than 24h (run with --refresh-inputs)`,
      metricRef: staleRel,
    });
  }

  if (decisionFlags.length === 0) {
    decisionFlags.push({
      flag: 'GO',
      scope: 'Wave_1',
      reason: 'Telemetry and indexation thresholds within operational bounds',
      metricRef: 'indexation.byStatus',
    });
  }

  const report = buildWeeklyExecutiveReport({
    reportDate: args.date,
    acquisition,
    indexation,
    emptyShowcases,
    contentQuality,
    cannibalizationAlerts,
    affiliateRevenue: {
      attribution: affiliateAttribution,
      sourceFreshness: affiliateFreshness,
    },
    topOpportunities,
    aliceAiLastEntry,
    spendLedger,
    decisionFlags,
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
