import { getSiteOrigin } from '@/lib/env';
import { getIndexableMfoEntities, getMfoDirectoryStats } from '@/lib/mfo/directory-store';

export const dynamic = 'force-dynamic';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll("'", '&apos;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

const STATIC_MFO_HUB_PATHS = [
  '/mfo',
  '/mfo/mfk',
  '/mfo/mkk',
  '/mfo/bez-zhalob',
  '/mfo/s-ebs',
] as const;

export function GET(): Response {
  const origin = getSiteOrigin();
  const stats = getMfoDirectoryStats();
  const indexableEntities = getIndexableMfoEntities();

  const entries: Array<{ loc: string; lastmod: string }> = [
    ...STATIC_MFO_HUB_PATHS.map((p) => ({
      loc: new URL(p, origin).href,
      lastmod: stats.lastVerifiedAt,
    })),
    ...indexableEntities.map((entity) => ({
      loc: new URL(`/mfo/${entity.slug}`, origin).href,
      lastmod: entity.lastVerifiedAt,
    })),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map(
      ({ loc, lastmod }) =>
        `  <url><loc>${escapeXml(loc)}</loc><lastmod>${escapeXml(lastmod)}</lastmod></url>`,
    ),
    '</urlset>',
    '',
  ].join('\n');

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
