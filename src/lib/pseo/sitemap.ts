import { getSiteOrigin } from '@/lib/env';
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

function toValidIsoDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export async function getSitemapEntries(cluster: SitemapCluster): Promise<SitemapEntry[]> {
  if (cluster === 'site') {
    return Object.values(sitePaths).sort().map((path) => ({ path }));
  }

  const published = await listPublishedPages(cluster);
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
    byPath.set(path, { path, lastmod: toValidIsoDate(page.updatedAt) });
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
