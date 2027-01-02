import { desc, eq } from 'drizzle-orm';
import { offers, seoIndexnowEvents } from '@/db/schema';
import { getSiteOrigin, hasDatabaseUrl } from '@/lib/env';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { PublicOffer } from '@/lib/offer-publication';
import { computePseoPageContentHash, resolveHonestLastmod } from '@/lib/seo/content-hash';
import {
  extractCostExample,
  isIndexablePseoPage,
  loadPublicOfferCatalogs,
  matchPageActiveOffers,
  toContentHashOffers,
} from '@/lib/seo/url-inventory';
import { listPublishedPages } from './load-page';
import { getIndexableMfoEntities } from '@/lib/mfo/directory-store';
import {
  calculatorPaths,
  clusterPaths,
  documentBuilderPath,
  documentBuilderPaths,
  mfoDirectorySitemapPath,
  mfoDirectoryStaticPaths,
  mfoEntityPath,
  newsArticlePath,
  newsCategoryPath,
  newsHubPath,
  newsSitemapPath,
  pseoPath,
  sitePaths,
} from './urls';
import { getNewsCategoryStats, listAllPublishedNewsForIndex } from '@/lib/news/store';

export const sitemaps = [
  { cluster: 'site', path: '/sitemap-site.xml' },
  { cluster: 'calculator', path: '/sitemap-kalkulyator.xml' },
  { cluster: 'bfl_city', path: '/sitemap-bankrotstvo.xml' },
  { cluster: 'scenario', path: '/sitemap-scenarii.xml' },
  { cluster: 'mfo_intent', path: '/sitemap-zaimy.xml' },
] as const;
export type SitemapCluster = (typeof sitemaps)[number]['cluster'];

export interface SitemapEntry {
  path: string;
  lastmod?: string;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll("'", '&apos;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function toValidDate(raw?: string): Date | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

interface SitemapLastmodContext {
  catalog: PublicMfoOffer[];
  partnerOffers: PublicOffer[];
  offerUpdatedAtById: Map<number, Date>;
  lastIndexNowByPath: Map<string, { contentHash: string; lastmod: string }>;
}

async function loadSitemapLastmodContext(): Promise<SitemapLastmodContext> {
  if (!hasDatabaseUrl()) {
    return { catalog: [], partnerOffers: [], offerUpdatedAtById: new Map(), lastIndexNowByPath: new Map() };
  }

  const { db } = await import('@/db');
  const [{ mfoCatalog: catalog, partnerOffers }, activeOffersDates] = await Promise.all([
    loadPublicOfferCatalogs(),
    db.select({ id: offers.id, updatedAt: offers.updatedAt }).from(offers).where(eq(offers.isActive, true)),
  ]);
  const offerUpdatedAtById = new Map<number, Date>();
  for (const o of activeOffersDates) {
    offerUpdatedAtById.set(o.id, o.updatedAt);
  }

  const lastIndexNowByPath = new Map<string, { contentHash: string; lastmod: string }>();
  try {
    const events = await db
      .select()
      .from(seoIndexnowEvents)
      .where(eq(seoIndexnowEvents.httpStatus, 200))
      .orderBy(desc(seoIndexnowEvents.submittedAt));
    for (const ev of events) {
      if (!lastIndexNowByPath.has(ev.canonicalPath)) {
        lastIndexNowByPath.set(ev.canonicalPath, {
          contentHash: ev.contentHash,
          lastmod: ev.submittedAt.toISOString(),
        });
      }
    }
  } catch {
    // Table may not exist yet before migration 0007 is applied
  }

  return { catalog, partnerOffers, offerUpdatedAtById, lastIndexNowByPath };
}

export async function getSitemapEntries(cluster: SitemapCluster): Promise<SitemapEntry[]> {
  if (cluster === 'site') {
    return Object.values(sitePaths).sort().map((path) => ({ path }));
  }

  const [published, context] = await Promise.all([
    listPublishedPages(cluster),
    loadSitemapLastmodContext(),
  ]);
  const byPath = new Map<string, SitemapEntry>();

  if (cluster === 'calculator') {
    for (const path of Object.values(calculatorPaths)) {
      byPath.set(path, { path });
    }
    byPath.set(documentBuilderPath, { path: documentBuilderPath });
    for (const path of Object.values(documentBuilderPaths)) {
      byPath.set(path, { path });
    }
  }
  if (cluster === 'bfl_city' || cluster === 'mfo_intent' || cluster === 'calculator' || (cluster === 'scenario' && published.length > 0)) {
    const hub = clusterPaths[cluster];
    byPath.set(hub, { path: hub });
  }
  for (const { slug, page } of published) {
    const path = pseoPath(cluster, slug);
    const matchedOffers = matchPageActiveOffers(cluster, slug, page.filterRulesJson, context.catalog, {
      partnerOffers: context.partnerOffers,
      costExample: extractCostExample(page.contentJson),
    });
    if (!isIndexablePseoPage(cluster, matchedOffers.length)) continue;
    const contentHash = computePseoPageContentHash({
      canonicalPath: path,
      title: page.title,
      description: page.description,
      h1: page.h1,
      contentJson: page.contentJson,
      filterRulesJson: page.filterRulesJson,
      activeOffers: toContentHashOffers(matchedOffers),
    });

    const pageDate = toValidDate(page.updatedAt);
    let latestContentDate = pageDate;
    for (const offer of matchedOffers) {
      const offerDate = context.offerUpdatedAtById.get(offer.id);
      if (offerDate && (!latestContentDate || offerDate > latestContentDate)) {
        latestContentDate = offerDate;
      }
    }

    const previous = context.lastIndexNowByPath.get(path);
    const lastmod = previous || latestContentDate
      ? resolveHonestLastmod(previous, contentHash, latestContentDate)
      : undefined;

    byPath.set(path, { path, lastmod });
  }

  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function getMfoDirectorySitemapPaths(): string[] {
  const entities = getIndexableMfoEntities();
  if (entities.length === 0) return [];
  return [
    ...mfoDirectoryStaticPaths,
    ...entities.map((entity) => mfoEntityPath(entity.slug)),
  ];
}

export async function getAllSitemapPaths(): Promise<string[]> {
  const [sections, newsArticlesList, newsCategoryStats] = await Promise.all([
    Promise.all(sitemaps.map(({ cluster }) => getSitemapEntries(cluster))),
    listAllPublishedNewsForIndex(500),
    getNewsCategoryStats(),
  ]);
  const newsPaths =
    newsArticlesList.length > 0
      ? [
          newsHubPath,
          ...newsCategoryStats.filter((c) => c.indexable).map((c) => newsCategoryPath(c.category)),
          ...newsArticlesList.map((a) => newsArticlePath(a.slug)),
        ]
      : [];
  const mfoDirectoryPaths = getMfoDirectorySitemapPaths();
  return [...new Set([...sections.flat().map((entry) => entry.path), ...newsPaths, ...mfoDirectoryPaths])].sort();
}

function xmlResponse(root: 'sitemapindex' | 'urlset', entries: SitemapEntry[]) {
  const origin = getSiteOrigin();
  const element = root === 'sitemapindex' ? 'sitemap' : 'url';
  const lines = entries.map(({ path, lastmod }) => {
    const url = escapeXml(new URL(path, origin).href);
    const lastmodTag = lastmod ? `<lastmod>${escapeXml(lastmod)}</lastmod>` : '';
    return `  <${element}><loc>${url}</loc>${lastmodTag}</${element}>`;
  });
  return new Response([
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...lines,
    `</${root}>`,
    '',
  ].join('\n'), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function serveSitemapIndex() {
  const [sections, publishedNewsSample] = await Promise.all([
    Promise.all(sitemaps.map(async ({ cluster, path }) => ({ path, entries: await getSitemapEntries(cluster) }))),
    listAllPublishedNewsForIndex(1),
  ]);
  const hasMfoDirectory = getMfoDirectorySitemapPaths().length > 0;
  const indexEntries: SitemapEntry[] = [
    ...sections.filter(({ entries }) => entries.length > 0).map(({ path }) => ({ path })),
    ...(hasMfoDirectory ? [{ path: mfoDirectorySitemapPath }] : []),
    ...(publishedNewsSample.length > 0 ? [{ path: newsSitemapPath }] : []),
  ];
  return xmlResponse('sitemapindex', indexEntries);
}

export async function serveSitemap(cluster: SitemapCluster) {
  const entries = await getSitemapEntries(cluster);
  return entries.length ? xmlResponse('urlset', entries) : new Response(null, { status: 404 });
}
