import type { MetadataRoute } from 'next';
import { getSiteOrigin } from '@/lib/env';
import { sitemapIndexPath } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: '/api/' },
    sitemap: new URL(sitemapIndexPath, getSiteOrigin()).href,
  };
}
