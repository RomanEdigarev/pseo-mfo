import { normalizeCanonicalPath } from '@/lib/analytics/canonical-url';
import { getSiteOrigin } from '@/lib/env';
import type { IndexHealthStatus, InventoryCluster, InventoryWave, UrlInventoryItem } from './url-inventory';

export interface SitemapConsistencyAudit {
  isExactMatch: boolean;
  publishedCount: number;
  sitemapCount: number;
  missingInSitemap: string[];
  extraInSitemap: string[];
}

export interface RobotsTxtAudit {
  ok: boolean;
  hasCleanParam: boolean;
  allowsRoot: boolean;
  allowsDatasets: boolean;
  disallowsApi: boolean;
  hasSitemapDirective: boolean;
  blocksAll: boolean;
  issues: string[];
}

export interface QueryCanonicalAudit {
  ok: boolean;
  checkedCount: number;
  failedPaths: string[];
}

export interface WaveSummary {
  wave: InventoryWave;
  total: number;
  emptyShowcaseCount: number;
  byStatus: Partial<Record<IndexHealthStatus, number>>;
}

export interface CrawlAuditReport {
  generatedAt: string;
  totalUrls: number;
  byCluster: Partial<Record<InventoryCluster, number>>;
  byStatus: Partial<Record<IndexHealthStatus, number>>;
  waves: WaveSummary[];
  emptyShowcase: {
    total: number;
    byCluster: Partial<Record<InventoryCluster, number>>;
    paths: string[];
  };
  sitemapAudit: SitemapConsistencyAudit;
  robotsAudit: RobotsTxtAudit;
  queryCanonicalAudit: QueryCanonicalAudit;
}

export function auditSitemapConsistency(
  publishedPaths: readonly string[],
  sitemapPaths: readonly string[],
): SitemapConsistencyAudit {
  const publishedSet = new Set(publishedPaths.map((p) => normalizeCanonicalPath(p)));
  const sitemapSet = new Set(sitemapPaths.map((p) => normalizeCanonicalPath(p)));

  const missingInSitemap = [...publishedSet].filter((p) => !sitemapSet.has(p)).sort();
  const extraInSitemap = [...sitemapSet].filter((p) => !publishedSet.has(p)).sort();

  return {
    isExactMatch: missingInSitemap.length === 0 && extraInSitemap.length === 0,
    publishedCount: publishedSet.size,
    sitemapCount: sitemapSet.size,
    missingInSitemap,
    extraInSitemap,
  };
}

export function auditRobotsTxt(
  robotsTxtBody: string,
  expectedOrigin = getSiteOrigin(),
): RobotsTxtAudit {
  const lines = robotsTxtBody
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const hasCleanParam = lines.some((line) => /^Clean-param:\s*ysclid&utm&etext$/i.test(line));
  const allowsRoot = lines.some((line) => /^Allow:\s*\/$/i.test(line));
  const allowsDatasets = lines.some((line) => /^Allow:\s*\/api\/datasets\/$/i.test(line));
  const disallowsApi = lines.some((line) => /^Disallow:\s*\/api\/$/i.test(line));
  const expectedSitemap = `Sitemap: ${new URL('/sitemap.xml', expectedOrigin).href}`;
  const hasSitemapDirective = lines.some((line) => line === expectedSitemap);
  const blocksAll = lines.some((line) => /^Disallow:\s*\/$/i.test(line));

  const issues: string[] = [];
  if (!hasCleanParam) issues.push('Missing Clean-param: ysclid&utm&etext');
  if (!allowsRoot) issues.push('Missing Allow: /');
  if (!allowsDatasets) issues.push('Missing Allow: /api/datasets/');
  if (!disallowsApi) issues.push('Missing Disallow: /api/');
  if (!hasSitemapDirective) issues.push(`Missing ${expectedSitemap}`);
  if (blocksAll) issues.push('Contains global Disallow: /');

  return {
    ok: issues.length === 0,
    hasCleanParam,
    allowsRoot,
    allowsDatasets,
    disallowsApi,
    hasSitemapDirective,
    blocksAll,
    issues,
  };
}

export function auditQueryParamCanonicalization(
  canonicalPaths: readonly string[],
  origin = getSiteOrigin(),
): QueryCanonicalAudit {
  const failedPaths: string[] = [];

  for (const canonicalPath of canonicalPaths) {
    const clean = normalizeCanonicalPath(canonicalPath);
    const withParams = new URL(clean, origin);
    withParams.searchParams.set('ysclid', '1');
    withParams.searchParams.set('utm_source', 'yandex');
    const normalized = normalizeCanonicalPath(withParams.href);
    if (normalized !== clean) {
      failedPaths.push(canonicalPath);
    }
  }

  return {
    ok: failedPaths.length === 0,
    checkedCount: canonicalPaths.length,
    failedPaths,
  };
}

export function buildCrawlAuditReport(input: {
  inventory: readonly UrlInventoryItem[];
  sitemapPaths: readonly string[];
  robotsTxtBody: string;
  origin?: string;
  generatedAt?: string;
}): CrawlAuditReport {
  const byCluster: Partial<Record<InventoryCluster, number>> = {};
  const byStatus: Partial<Record<IndexHealthStatus, number>> = {};
  const waveMap = new Map<InventoryWave, WaveSummary>();
  const emptyByCluster: Partial<Record<InventoryCluster, number>> = {};
  const emptyPaths: string[] = [];

  for (const item of input.inventory) {
    byCluster[item.cluster] = (byCluster[item.cluster] ?? 0) + 1;
    byStatus[item.indexHealthStatus] = (byStatus[item.indexHealthStatus] ?? 0) + 1;

    let waveEntry = waveMap.get(item.wave);
    if (!waveEntry) {
      waveEntry = { wave: item.wave, total: 0, emptyShowcaseCount: 0, byStatus: {} };
      waveMap.set(item.wave, waveEntry);
    }
    waveEntry.total += 1;
    if (item.hasEmptyShowcase) {
      waveEntry.emptyShowcaseCount += 1;
    }
    waveEntry.byStatus[item.indexHealthStatus] = (waveEntry.byStatus[item.indexHealthStatus] ?? 0) + 1;

    if (item.hasEmptyShowcase) {
      emptyPaths.push(item.canonicalPath);
      emptyByCluster[item.cluster] = (emptyByCluster[item.cluster] ?? 0) + 1;
    }
  }

  const publishedPaths = input.inventory.map((item) => item.canonicalPath);
  const sitemapAudit = auditSitemapConsistency(publishedPaths, input.sitemapPaths);
  const robotsAudit = auditRobotsTxt(input.robotsTxtBody, input.origin);
  const queryCanonicalAudit = auditQueryParamCanonicalization(publishedPaths, input.origin);

  const waveOrder: InventoryWave[] = ['existing_55', 'T5-18', 'mfo_dir', 'static', 'other'];
  const waves = waveOrder
    .map((w) => waveMap.get(w))
    .filter((entry): entry is WaveSummary => entry !== undefined);

  return {
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    totalUrls: input.inventory.length,
    byCluster,
    byStatus,
    waves,
    emptyShowcase: {
      total: emptyPaths.length,
      byCluster: emptyByCluster,
      paths: emptyPaths.sort(),
    },
    sitemapAudit,
    robotsAudit,
    queryCanonicalAudit,
  };
}

export function formatCrawlAuditMarkdown(report: CrawlAuditReport): string {
  const lines: string[] = [
    '# Crawl-Surface & Index Audit',
    '',
    `- **Generated at (UTC):** ${report.generatedAt}`,
    `- **Total URLs in inventory:** ${report.totalUrls}`,
    `- **Sitemap exact match:** ${report.sitemapAudit.isExactMatch ? 'PASS' : 'FAIL'} (published=${report.sitemapAudit.publishedCount}, sitemap=${report.sitemapAudit.sitemapCount})`,
    `- **robots.txt audit:** ${report.robotsAudit.ok ? 'PASS' : `FAIL (${report.robotsAudit.issues.join('; ')})`}`,
    `- **Query-param canonicalization:** ${report.queryCanonicalAudit.ok ? 'PASS' : `FAIL (${report.queryCanonicalAudit.failedPaths.length})`}`,
    '',
    '## Index Health Status Breakdown',
    '',
    '| Status | Count |',
    '| --- | ---: |',
    ...Object.entries(report.byStatus).map(([status, count]) => `| ${status} | ${count} |`),
    '',
    '## Waves Breakdown (`existing_55` vs `T5-18`)',
    '',
    '| Wave | Total | Empty Showcase | Statuses |',
    '| --- | ---: | ---: | --- |',
    ...report.waves.map((w) => {
      const statuses = Object.entries(w.byStatus)
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      return `| ${w.wave} | ${w.total} | ${w.emptyShowcaseCount} | ${statuses || '-'} |`;
    }),
    '',
    `## Empty Showcase Pages (${report.emptyShowcase.total})`,
    '',
    ...Object.entries(report.emptyShowcase.byCluster).map(([cluster, count]) => `- **${cluster}:** ${count}`),
    '',
  ];

  if (report.sitemapAudit.missingInSitemap.length > 0) {
    lines.push('### Missing in Sitemap', '');
    for (const p of report.sitemapAudit.missingInSitemap.slice(0, 50)) {
      lines.push(`- ${p}`);
    }
    lines.push('');
  }
  if (report.sitemapAudit.extraInSitemap.length > 0) {
    lines.push('### Extra in Sitemap', '');
    for (const p of report.sitemapAudit.extraInSitemap.slice(0, 50)) {
      lines.push(`- ${p}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
