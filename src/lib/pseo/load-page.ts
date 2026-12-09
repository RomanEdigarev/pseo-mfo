import type { Metadata } from 'next';
import { and, desc, eq, sql } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { cache } from 'react';
import { geoEntities, pages } from '@/db/schema';
import { getSiteOrigin, hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { parsePublishedPage, pseoSlug, type PageCluster } from './page-record';
import { canonicalMetadata, clusterPaths, pseoPath } from './urls';

function isPublicSlug(slug: string | null): slug is string {
  return slug !== null && pseoSlug.safeParse(slug).success && !isBlockedBrandText(slug);
}

async function selectPublishedRows(cluster: PageCluster, slug?: string) {
  if (!hasDatabaseUrl()) return [];
  const prefix = `${clusterPaths[cluster].slice(1)}-`;
  const routeSlug = cluster === 'bfl_city' ? pages.geoSlug : sql<string>`
    case when starts_with(${pages.slug}, ${prefix})
      then substring(${pages.slug} from ${prefix.length + 1}::int) else ${pages.slug} end
  `;
  const { db } = await import('@/db');
  const query = db.select({
    routeSlug,
    slug: pages.slug,
    title: pages.title,
    description: pages.description,
    h1: pages.h1,
    contentJson: pages.contentJson,
    filterRulesJson: pages.filterRulesJson,
    createdAt: pages.createdAt,
    updatedAt: pages.updatedAt,
    city: {
      cityName: geoEntities.cityName,
      regionName: geoEntities.regionName,
      arbitrationCourtName: geoEntities.arbitrationCourtName,
      arbitrationCourtAddress: geoEntities.arbitrationCourtAddress,
      livingWageRub: geoEntities.livingWageRub,
    },
  }).from(pages)
    .leftJoin(geoEntities, eq(pages.geoSlug, geoEntities.slug))
    .where(and(
      eq(pages.cluster, cluster),
      eq(pages.isPublished, true),
      slug === undefined ? undefined : sql`${routeSlug} = ${slug}`,
    ))
    .orderBy(desc(eq(pages.slug, sql<string>`${prefix}::text || ${routeSlug}`)), pages.id);
  return slug === undefined ? query : query.limit(1);
}

export const loadPublishedPage = cache(async (cluster: PageCluster, slug: string) => {
  await connection();
  if (!isPublicSlug(slug)) notFound();
  const [row] = await selectPublishedRows(cluster, slug);
  const page = parsePublishedPage(row, cluster);
  if (!page) notFound();
  return page;
});

export const listPublishedPages = cache(async (cluster: PageCluster) => {
  const rows = await selectPublishedRows(cluster);
  const seen = new Set<string>();

  return rows.flatMap((row) => {
    const { routeSlug: slug } = row;
    if (!isPublicSlug(slug) || seen.has(slug)) return [];
    // Apply the same row precedence as the route, even if the winning row is invalid.
    seen.add(slug);
    const page = parsePublishedPage(row, cluster);
    return page ? [{ slug, page }] : [];
  });
});

export async function getPseoMetadata(cluster: PageCluster, slug: string): Promise<Metadata> {
  const { title, description, contentJson, filterRulesJson } = await loadPublishedPage(cluster, slug);
  const canonical = canonicalMetadata(pseoPath(cluster, slug));
  if (contentJson.kind !== 'mfo_intent' || !filterRulesJson.nonResidentOnly) return { title, description, ...canonical };

  const root = contentJson.translationOf ?? slug;
  const related = (await listPublishedPages('mfo_intent')).filter(({ slug, page }) =>
    page.contentJson.kind === 'mfo_intent' && (slug === root || page.contentJson.translationOf === root));
  if (related.length < 2 || !related.some(({ slug }) => slug === root)) return { title, description, ...canonical };
  const languages = Object.fromEntries(related.map(({ slug, page }) => [
    page.contentJson.kind === 'mfo_intent' ? page.contentJson.locale ?? 'ru' : 'ru',
    new URL(pseoPath(cluster, slug), getSiteOrigin()).href,
  ]));
  return { title, description, alternates: { ...canonical.alternates, languages } };
}
