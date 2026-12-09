import { getSiteOrigin } from '@/lib/env';
import { sitemapIndexPath } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  const sitemap = new URL(sitemapIndexPath, getSiteOrigin()).href;
  return new Response([
    'User-agent: *',
    'Allow: /',
    'Allow: /api/datasets/',
    'Disallow: /api/',
    'Clean-param: ysclid&utm&etext',
    '',
    `Sitemap: ${sitemap}`,
    '',
  ].join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
