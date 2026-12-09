import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { GET as getRobotsTxt } from '@/app/robots.txt/route';
import { offers, pages, seoIndexSnapshots, seoSearchDaily } from '@/db/schema';
import { getSiteOrigin, hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { getIntentPreview, getMfoIntentPreset } from '@/lib/mfo/intent';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { PageCluster, PageFilters } from '@/lib/pseo/page-record';
import { getAllSitemapPaths } from '@/lib/pseo/sitemap';
import { calculatorPaths, clusterPaths, pseoPath, sitePaths } from '@/lib/pseo/urls';
import { buildCrawlAuditReport, formatCrawlAuditMarkdown } from '@/lib/seo/crawl-audit';
import {
  buildUrlInventory,
  computePseoPageContentHash,
  computeStaticPageContentHash,
  getStaticInventoryPaths,
  loadWavePathSets,
  parseYandexExcludedReason,
  resolveWave,
  type UrlInventoryInputItem,
} from '@/lib/seo/url-inventory';

export function parseAuditArgs(argv: readonly string[]): { out: string; fixtures: boolean } {
  let out = 'tmp/index-audit.md';
  let fixtures = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--out requires a file path');
      out = value;
      i += 1;
    } else if (arg === '--fixtures') {
      fixtures = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { out, fixtures };
}

function loadLocalPreviewPages(rootDir: string): Array<{
  canonicalPath: string;
  cluster: PageCluster;
  slug: string;
  title: string;
  description: string;
  h1: string;
  contentJson: unknown;
  filterRulesJson: PageFilters;
}> {
  const rows: Array<{
    canonicalPath: string;
    cluster: PageCluster;
    slug: string;
    title: string;
    description: string;
    h1: string;
    contentJson: unknown;
    filterRulesJson: PageFilters;
  }> = [];

  const readJson = <T>(relPath: string): T | null => {
    try {
      return JSON.parse(readFileSync(path.join(rootDir, relPath), 'utf8')) as T;
    } catch {
      return null;
    }
  };

  type RawPage = {
    slug: string;
    cluster?: PageCluster;
    title?: string;
    description?: string;
    h1?: string;
    contentJson?: unknown;
    filterRulesJson?: PageFilters;
    filterRules?: PageFilters;
    data?: {
      title?: string;
      description?: string;
      h1?: string;
      [key: string]: unknown;
    };
  };

  const toNormalized = (row: RawPage, cluster: PageCluster, prefixRegex: RegExp) => {
    const cleanSlug = row.slug.replace(prefixRegex, '');
    const filterRulesJson: PageFilters = row.filterRulesJson ?? row.filterRules ?? {
      categories: cluster === 'bfl_city' ? ['bfl'] : ['mfo'],
      defaultCalculator: cluster === 'bfl_city' ? 'bfl' : 'mfo_scoring',
    };
    return {
      slug: cleanSlug,
      cluster,
      canonicalPath: pseoPath(cluster, cleanSlug),
      title: row.title ?? row.data?.title ?? cleanSlug,
      description: row.description ?? row.data?.description ?? '',
      h1: row.h1 ?? row.data?.h1 ?? cleanSlug,
      contentJson: row.contentJson ?? row.data ?? {},
      filterRulesJson,
    };
  };

  const bfl = readJson<RawPage[]>('src/db/generated-pages-preview.json') ?? [];
  for (const row of bfl) {
    rows.push(toNormalized(row, 'bfl_city', /^bankrotstvo-/));
  }

  const mfo = readJson<RawPage[]>('src/db/generated-mfo-pages-preview.json') ?? [];
  for (const row of mfo) {
    rows.push(toNormalized(row, 'mfo_intent', /^zaimy-/));
  }

  const t518 = readJson<{ intents?: RawPage[]; guides?: RawPage[] }>('src/db/generated-t5-18-pages.json');
  for (const row of t518?.intents ?? []) {
    rows.push(toNormalized(row, 'mfo_intent', /^zaimy-/));
  }
  for (const row of t518?.guides ?? []) {
    const cluster = row.cluster ?? 'scenario';
    const prefix = cluster === 'scenario' ? /^scenarii-/ : /^kalkulyator-/;
    rows.push(toNormalized(row, cluster, prefix));
  }

  return rows;
}

function countMatchingOffers(
  cluster: PageCluster,
  slug: string,
  rules: PageFilters,
  catalog: PublicMfoOffer[],
): { activeOffersCount: number; hasEmptyShowcase: boolean } {
  if (cluster !== 'mfo_intent') {
    return { activeOffersCount: 0, hasEmptyShowcase: false };
  }
  const preset = getMfoIntentPreset(rules);
  const matched = getIntentPreview(catalog, preset, undefined, slug);
  return {
    activeOffersCount: matched.length,
    hasEmptyShowcase: matched.length === 0,
  };
}

export async function runAuditIndex(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseAuditArgs(argv);
  const rootDir = process.cwd();
  const origin = getSiteOrigin();
  const waveSets = loadWavePathSets(rootDir);
  const robotsTxtBody = await getRobotsTxt().text();

  const staticEntries = getStaticInventoryPaths();
  const inputMap = new Map<string, UrlInventoryInputItem>();

  let sitemapPaths: string[] = [];
  let catalog: PublicMfoOffer[] = [];
  const yandexLatest = new Map<string, { verdict: string; excludedReason: string | null; canonicalDeclared: string | null; lastCrawlAt: Date | null }>();
  const googleLatest = new Map<string, { verdict: string; excludedReason: string | null; canonicalDeclared: string | null; canonicalSelected: string | null; lastCrawlAt: Date | null }>();
  const search28d = new Map<string, { impressions: number; clicks: number }>();

  const useDb = hasDatabaseUrl() && !args.fixtures;
  if (useDb) {
    const { db } = await import('@/db');
    try {
      sitemapPaths = await getAllSitemapPaths();

      const activeOffersRows = await db.select().from(offers).where(eq(offers.isActive, true));
      catalog = activeOffersRows
        .filter((o) => !isBlockedBrandText(o.slug) && o.category === 'mfo')
        .map((o) => ({
          id: o.id,
          slug: o.slug,
          isActive: o.isActive,
          category: 'mfo' as const,
          title: o.title,
          badge: o.badge,
          legalEntity: o.legalEntity,
          inn: o.inn,
          erid: o.erid,
          rateText: o.rateText,
          pskText: o.pskText,
          officialTermsUrl: '',
          minAmountRub: o.minAmountRub,
          maxAmountRub: o.maxAmountRub,
          minTermDays: o.minTermDays,
          maxTermDays: o.maxTermDays,
          dailyRatePct: Number(o.dailyRatePct),
          isZeroPercentFirstLoan: o.isZeroPercentFirstLoan,
          acceptsBadCredit: o.acceptsBadCredit,
          isRoundTheClock: o.isRoundTheClock,
          noPhoneCalls: o.noPhoneCalls,
          ageMin: o.ageMin,
          ageMax: o.ageMax,
          approvalRatePct: o.approvalRatePct,
          payoutMethods: o.payoutMethods,
          features: o.features,
          hasSbp: o.payoutMethods.includes('sbp'),
          epcRub: Number(o.epcRub),
          priorityWeight: o.priorityWeight,
          intentTags: o.intentTags,
        }));

      const snapshots = await db
        .select()
        .from(seoIndexSnapshots)
        .orderBy(desc(seoIndexSnapshots.checkedAt));
      for (const snap of snapshots) {
        if (snap.engine === 'yandex' && !yandexLatest.has(snap.canonicalPath)) {
          yandexLatest.set(snap.canonicalPath, snap);
        } else if (snap.engine === 'google' && !googleLatest.has(snap.canonicalPath)) {
          googleLatest.set(snap.canonicalPath, snap);
        }
      }

      const since = new Date();
      since.setUTCDate(since.getUTCDate() - 28);
      const sinceDate = since.toISOString().slice(0, 10);
      const searchRows = await db
        .select({
          canonicalPath: seoSearchDaily.canonicalPath,
          impressions: sql<number>`coalesce(sum(${seoSearchDaily.impressions}), 0)::int`,
          clicks: sql<number>`coalesce(sum(${seoSearchDaily.clicks}), 0)::int`,
        })
        .from(seoSearchDaily)
        .where(and(gte(seoSearchDaily.date, sinceDate), sql`${seoSearchDaily.query} is null`))
        .groupBy(seoSearchDaily.canonicalPath);
      for (const r of searchRows) {
        search28d.set(r.canonicalPath, { impressions: r.impressions, clicks: r.clicks });
      }

      const dbPages = await db.select().from(pages).where(eq(pages.isPublished, true));
      const sitemapSet = new Set(sitemapPaths);

      for (const row of dbPages) {
        const prefix = `${clusterPaths[row.cluster].slice(1)}-`;
        const routeSlug = row.cluster === 'bfl_city'
          ? (row.geoSlug ?? row.slug)
          : (row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug);
        const canonicalPath = pseoPath(row.cluster, routeSlug);
        const offerStats = countMatchingOffers(row.cluster, routeSlug, row.filterRulesJson, catalog);
        const y = yandexLatest.get(canonicalPath);
        const g = googleLatest.get(canonicalPath);
        const s = search28d.get(canonicalPath);

        inputMap.set(canonicalPath, {
          canonicalPath,
          cluster: row.cluster,
          wave: resolveWave(canonicalPath, row.cluster, waveSets),
          publishedAt: row.createdAt.toISOString(),
          contentHash: computePseoPageContentHash({
            canonicalPath,
            title: row.title,
            description: row.description,
            h1: row.h1,
            contentJson: row.contentJson,
            filterRulesJson: row.filterRulesJson,
            activeOffers: [],
          }),
          activeOffersCount: offerStats.activeOffersCount,
          hasEmptyShowcase: offerStats.hasEmptyShowcase,
          inSitemap: sitemapSet.has(canonicalPath),
          declaredCanonical: new URL(canonicalPath, origin).href,
          httpStatus: null,
          redirectChain: [],
          yandexInSearch: y ? y.verdict === 'IN_SEARCH' : null,
          yandexExcludedReason: parseYandexExcludedReason(y?.excludedReason),
          googleVerdict: g?.verdict ?? null,
          googleCanonical: g?.canonicalSelected ?? null,
          googleExcludedReason: g?.excludedReason ?? null,
          lastCrawlAt: (g?.lastCrawlAt ?? y?.lastCrawlAt)?.toISOString() ?? null,
          impressions28d: s ? s.impressions : null,
          clicks28d: s ? s.clicks : null,
        });
      }
    } finally {
      await db.$client.end();
    }
  } else {
    const localPages = loadLocalPreviewPages(rootDir);
    const localSitemapSet = new Set<string>([
      ...Object.values(sitePaths),
      ...Object.values(clusterPaths),
      ...Object.values(calculatorPaths),
      ...localPages.map((p) => p.canonicalPath),
    ]);
    sitemapPaths = [...localSitemapSet].sort();

    for (const row of localPages) {
      const offerStats = countMatchingOffers(row.cluster, row.slug, row.filterRulesJson, catalog);
      inputMap.set(row.canonicalPath, {
        canonicalPath: row.canonicalPath,
        cluster: row.cluster,
        wave: resolveWave(row.canonicalPath, row.cluster, waveSets),
        publishedAt: null,
        contentHash: computePseoPageContentHash({
          canonicalPath: row.canonicalPath,
          title: row.title,
          description: row.description,
          h1: row.h1,
          contentJson: row.contentJson,
          filterRulesJson: row.filterRulesJson,
          activeOffers: [],
        }),
        activeOffersCount: offerStats.activeOffersCount,
        hasEmptyShowcase: offerStats.hasEmptyShowcase,
        inSitemap: localSitemapSet.has(row.canonicalPath),
        declaredCanonical: new URL(row.canonicalPath, origin).href,
        httpStatus: null,
        redirectChain: [],
        yandexInSearch: null,
        yandexExcludedReason: null,
        googleVerdict: null,
        googleCanonical: null,
        googleExcludedReason: null,
        lastCrawlAt: null,
        impressions28d: null,
        clicks28d: null,
      });
    }
  }

  const sitemapSet = new Set(sitemapPaths);
  for (const entry of staticEntries) {
    if (inputMap.has(entry.canonicalPath)) continue;
    const y = yandexLatest.get(entry.canonicalPath);
    const g = googleLatest.get(entry.canonicalPath);
    const s = search28d.get(entry.canonicalPath);
    inputMap.set(entry.canonicalPath, {
      canonicalPath: entry.canonicalPath,
      cluster: entry.cluster,
      wave: resolveWave(entry.canonicalPath, entry.cluster, waveSets),
      publishedAt: null,
      contentHash: computeStaticPageContentHash(entry.canonicalPath, entry.canonicalPath),
      activeOffersCount: 0,
      hasEmptyShowcase: false,
      inSitemap: sitemapSet.has(entry.canonicalPath),
      declaredCanonical: new URL(entry.canonicalPath, origin).href,
      httpStatus: null,
      redirectChain: [],
      yandexInSearch: y ? y.verdict === 'IN_SEARCH' : null,
      yandexExcludedReason: parseYandexExcludedReason(y?.excludedReason),
      googleVerdict: g?.verdict ?? null,
      googleCanonical: g?.canonicalSelected ?? null,
      googleExcludedReason: g?.excludedReason ?? null,
      lastCrawlAt: (g?.lastCrawlAt ?? y?.lastCrawlAt)?.toISOString() ?? null,
      impressions28d: s ? s.impressions : null,
      clicks28d: s ? s.clicks : null,
    });
  }

  const inventory = buildUrlInventory([...inputMap.values()]);
  const report = buildCrawlAuditReport({
    inventory,
    sitemapPaths,
    robotsTxtBody,
    origin,
  });

  const mdOut = path.resolve(rootDir, args.out);
  const jsonOut = mdOut.replace(/\.md$/i, '.json');
  mkdirSync(path.dirname(mdOut), { recursive: true });
  writeFileSync(mdOut, formatCrawlAuditMarkdown(report), 'utf8');
  writeFileSync(jsonOut, JSON.stringify({ report, inventory }, null, 2), 'utf8');

  console.log(`Audit complete: ${report.totalUrls} URLs. Report written to ${args.out}`);
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runAuditIndex().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'seo:audit-index failed');
    process.exitCode = 1;
  });
}
