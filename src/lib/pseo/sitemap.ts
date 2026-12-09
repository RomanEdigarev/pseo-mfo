import { desc, eq } from 'drizzle-orm';
import { offers, seoIndexnowEvents } from '@/db/schema';
import { getSiteOrigin, hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { computePseoPageContentHash, resolveHonestLastmod } from '@/lib/seo/content-hash';
import { matchPageActiveOffers, toContentHashOffers } from '@/lib/seo/url-inventory';
import { listPublishedPages } from './load-page';
import { calculatorPaths, clusterPaths, pseoPath, sitePaths } from './urls';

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
  offerUpdatedAtById: Map<number, Date>;
  lastIndexNowByPath: Map<string, { contentHash: string; lastmod: string }>;
}

async function loadSitemapLastmodContext(): Promise<SitemapLastmodContext> {
  if (!hasDatabaseUrl()) {
    return { catalog: [], offerUpdatedAtById: new Map(), lastIndexNowByPath: new Map() };
  }

  const { db } = await import('@/db');
  const activeOffersRows = await db.select().from(offers).where(eq(offers.isActive, true));
  const offerUpdatedAtById = new Map<number, Date>();
  const catalog: PublicMfoOffer[] = [];

  for (const o of activeOffersRows) {
    if (isBlockedBrandText(o.slug) || o.category !== 'mfo') continue;
    offerUpdatedAtById.set(o.id, o.updatedAt);
    catalog.push({
      id: o.id,
      slug: o.slug,
      isActive: o.isActive,
      category: 'mfo',
      title: o.title,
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
      hasSbp: o.payoutMethods.includes('sbp'),
      epcRub: Number(o.epcRub),
      priorityWeight: o.priorityWeight,
      intentTags: o.intentTags,
    });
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

  return { catalog, offerUpdatedAtById, lastIndexNowByPath };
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
  }
  if (cluster === 'bfl_city' || cluster === 'mfo_intent' || cluster === 'calculator' || (cluster === 'scenario' && published.length > 0)) {
    const hub = clusterPaths[cluster];
    byPath.set(hub, { path: hub });
  }
  for (const { slug, page } of published) {
    const path = pseoPath(cluster, slug);
    const matchedOffers = matchPageActiveOffers(cluster, slug, page.filterRulesJson, context.catalog);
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

export async function getAllSitemapPaths(): Promise<string[]> {
  const sections = await Promise.all(sitemaps.map(({ cluster }) => getSitemapEntries(cluster)));
  return [...new Set(sections.flat().map((entry) => entry.path))].sort();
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
  const sections = await Promise.all(
    sitemaps.map(async ({ cluster, path }) => ({ path, entries: await getSitemapEntries(cluster) })),
  );
  return xmlResponse('sitemapindex', sections.filter(({ entries }) => entries.length > 0).map(({ path }) => ({ path })));
}

export async function serveSitemap(cluster: SitemapCluster) {
  const entries = await getSitemapEntries(cluster);
  return entries.length ? xmlResponse('urlset', entries) : new Response(null, { status: 404 });
}
