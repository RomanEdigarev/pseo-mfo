import { getSiteOrigin } from '@/lib/env';
import { listPublishedPages } from './load-page';
import { calculatorPaths, clusterPaths, pseoPath, sitePaths } from './urls';

const sitemaps = [
  { cluster: 'site', path: '/sitemap-site.xml' },
  { cluster: 'calculator', path: '/sitemap-kalkulyator.xml' },
  { cluster: 'bfl_city', path: '/sitemap-bankrotstvo.xml' },
  { cluster: 'scenario', path: '/sitemap-scenarii.xml' },
  { cluster: 'mfo_intent', path: '/sitemap-zaimy.xml' },
] as const;
type SitemapCluster = (typeof sitemaps)[number]['cluster'];

async function getPaths(cluster: SitemapCluster) {
  if (cluster === 'site') return Object.values(sitePaths);
  const published = await listPublishedPages(cluster);
  const paths = new Set<string>(cluster === 'calculator' ? Object.values(calculatorPaths) : []);
  if (cluster === 'bfl_city' || cluster === 'mfo_intent' || cluster === 'calculator' || (cluster === 'scenario' && published.length > 0)) paths.add(clusterPaths[cluster]);
  for (const { slug } of published) paths.add(pseoPath(cluster, slug));
  return [...paths].sort();
}

function xmlResponse(root: 'sitemapindex' | 'urlset', paths: string[]) {
  const origin = getSiteOrigin();
  const element = root === 'sitemapindex' ? 'sitemap' : 'url';
  const entries = paths.map((path) => {
    const url = new URL(path, origin).href.replaceAll('&', '&amp;').replaceAll("'", '&apos;')
      .replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `  <${element}><loc>${url}</loc></${element}>`;
  });
  return new Response([
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...entries,
    `</${root}>`,
    '',
  ].join('\n'), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function serveSitemapIndex() {
  const sections = await Promise.all(
    sitemaps.map(async ({ cluster, path }) => ({ path, urls: await getPaths(cluster) })),
  );
  return xmlResponse('sitemapindex', sections.filter(({ urls }) => urls.length > 0).map(({ path }) => path));
}

export async function serveSitemap(cluster: SitemapCluster) {
  const paths = await getPaths(cluster);
  return paths.length ? xmlResponse('urlset', paths) : new Response(null, { status: 404 });
}
