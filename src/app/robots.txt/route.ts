import { getSiteOrigin } from '@/lib/env';
import { newsSitemapPath, sitemapIndexPath } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  const origin = getSiteOrigin();
  const sitemap = new URL(sitemapIndexPath, origin).href;
  const mfoSitemap = new URL('/sitemap-mfo.xml', origin).href;
  const newsSitemap = new URL(newsSitemapPath, origin).href;
  return new Response([
    'User-agent: *',
    'Allow: /',
    'Allow: /api/datasets/',
    'Disallow: /api/',
    'Disallow: /api/go/',
    'Clean-param: ysclid&utm&etext',
    '',
    `Sitemap: ${sitemap}`,
    `Sitemap: ${mfoSitemap}`,
    `Sitemap: ${newsSitemap}`,
    '',
  ].join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
