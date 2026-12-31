import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { newsArticles } from '@/db/schema';
import { getNewsPipelineConfig, hasDatabaseUrl } from '@/lib/env';
import {
  NEWS_CATEGORIES,
  NewsCategorySchema,
  type NewsArticleContent,
  type NewsCategory,
  type NewsStream,
} from './types';

export interface PublishedNewsRecord {
  id: number;
  slug: string;
  stream: NewsStream;
  category: NewsCategory;
  title: string;
  description: string;
  h1: string;
  lead: string;
  contentJson: NewsArticleContent;
  effectiveDate: string | null;
  readingTimeMin: number;
  linkedMfoSlugs: string[];
  linkedToolPaths: string[];
  linkedIntentSlugs: string[];
  evidenceFactIds: string[];
  sourceLabel: string;
  sourceUrl: string;
  contentHash: string;
  publishedAt: string;
  updatedAt: string;
}

export interface NewsCategoryStat {
  category: NewsCategory;
  count: number;
  indexable: boolean;
  latestPublishedAt: string | null;
}

export interface NewsListResult {
  items: PublishedNewsRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function toPublishedRecord(row: typeof newsArticles.$inferSelect): PublishedNewsRecord | null {
  const cat = NewsCategorySchema.safeParse(row.category);
  if (!cat.success) return null;
  const publishedDate = row.publishedAt ?? row.createdAt;
  return {
    id: row.id,
    slug: row.slug,
    stream: row.stream,
    category: cat.data,
    title: row.title,
    description: row.description,
    h1: row.h1,
    lead: row.lead,
    contentJson: row.contentJson,
    effectiveDate: row.effectiveDate,
    readingTimeMin: row.readingTimeMin,
    linkedMfoSlugs: row.linkedMfoSlugs,
    linkedToolPaths: row.linkedToolPaths,
    linkedIntentSlugs: row.linkedIntentSlugs,
    evidenceFactIds: row.evidenceFactIds,
    sourceLabel: row.sourceLabel,
    sourceUrl: row.sourceUrl,
    contentHash: row.contentHash,
    publishedAt: publishedDate.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function isNewsCategoryIndexable(count: number, minThreshold?: number): boolean {
  const threshold = minThreshold ?? getNewsPipelineConfig().minCategoryIndexCount;
  return count >= threshold;
}

export async function listPublishedNews(options: {
  page?: number;
  pageSize?: number;
  category?: NewsCategory;
} = {}): Promise<NewsListResult> {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.max(1, Math.min(50, options.pageSize ?? 12));

  if (!hasDatabaseUrl()) {
    return { items: [], total: 0, page, pageSize, totalPages: 1 };
  }

  try {
    const { db } = await import('@/db');
    const whereClause = options.category
      ? and(eq(newsArticles.status, 'published'), eq(newsArticles.category, options.category))
      : eq(newsArticles.status, 'published');

    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(newsArticles)
        .where(whereClause),
      db
        .select()
        .from(newsArticles)
        .where(whereClause)
        .orderBy(desc(newsArticles.publishedAt), desc(newsArticles.id))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
    ]);

    const total = countRows[0]?.count ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const items = rows
      .map(toPublishedRecord)
      .filter((r): r is PublishedNewsRecord => r !== null);

    return { items, total, page, pageSize, totalPages };
  } catch {
    return { items: [], total: 0, page, pageSize, totalPages: 1 };
  }
}

export async function getPublishedNewsBySlug(slug: string): Promise<PublishedNewsRecord | null> {
  if (!hasDatabaseUrl()) return null;
  try {
    const { db } = await import('@/db');
    const [row] = await db
      .select()
      .from(newsArticles)
      .where(and(eq(newsArticles.slug, slug), eq(newsArticles.status, 'published')))
      .limit(1);
    return row ? toPublishedRecord(row) : null;
  } catch {
    return null;
  }
}

export async function listRelatedNews(
  article: Pick<PublishedNewsRecord, 'slug' | 'category'>,
  limit = 4,
): Promise<PublishedNewsRecord[]> {
  if (!hasDatabaseUrl()) return [];
  try {
    const { db } = await import('@/db');
    const sameCategory = await db
      .select()
      .from(newsArticles)
      .where(
        and(
          eq(newsArticles.status, 'published'),
          eq(newsArticles.category, article.category),
          ne(newsArticles.slug, article.slug),
        ),
      )
      .orderBy(desc(newsArticles.publishedAt))
      .limit(limit);

    const mapped = sameCategory
      .map(toPublishedRecord)
      .filter((r): r is PublishedNewsRecord => r !== null);

    if (mapped.length >= limit) return mapped;

    const fallback = await db
      .select()
      .from(newsArticles)
      .where(and(eq(newsArticles.status, 'published'), ne(newsArticles.slug, article.slug)))
      .orderBy(desc(newsArticles.publishedAt))
      .limit(limit + mapped.length);

    const seen = new Set(mapped.map((m) => m.slug));
    for (const row of fallback) {
      if (mapped.length >= limit) break;
      const rec = toPublishedRecord(row);
      if (rec && !seen.has(rec.slug)) {
        mapped.push(rec);
        seen.add(rec.slug);
      }
    }
    return mapped;
  } catch {
    return [];
  }
}

export async function listNewsForMfoSlug(
  mfoSlug: string,
  limit = 3,
): Promise<PublishedNewsRecord[]> {
  if (!hasDatabaseUrl() || !mfoSlug) return [];
  try {
    const { db } = await import('@/db');
    const rows = await db
      .select()
      .from(newsArticles)
      .where(
        and(
          eq(newsArticles.status, 'published'),
          sql`${newsArticles.linkedMfoSlugs} @> ARRAY[${mfoSlug}]::text[]`,
        ),
      )
      .orderBy(desc(newsArticles.publishedAt))
      .limit(limit);

    return rows.map(toPublishedRecord).filter((r): r is PublishedNewsRecord => r !== null);
  } catch {
    return [];
  }
}

export async function getNewsCategoryStats(): Promise<NewsCategoryStat[]> {
  const minThreshold = getNewsPipelineConfig().minCategoryIndexCount;
  const emptyStats: NewsCategoryStat[] = NEWS_CATEGORIES.map((category) => ({
    category,
    count: 0,
    indexable: false,
    latestPublishedAt: null,
  }));

  if (!hasDatabaseUrl()) return emptyStats;
  try {
    const { db } = await import('@/db');
    const rows = await db
      .select({
        category: newsArticles.category,
        count: sql<number>`count(*)::int`,
        latest: sql<Date | null>`max(${newsArticles.publishedAt})`,
      })
      .from(newsArticles)
      .where(eq(newsArticles.status, 'published'))
      .groupBy(newsArticles.category);

    const byCat = new Map<string, { count: number; latest: string | null }>();
    for (const r of rows) {
      byCat.set(r.category, {
        count: r.count,
        latest: r.latest ? new Date(r.latest).toISOString() : null,
      });
    }

    return NEWS_CATEGORIES.map((category) => {
      const entry = byCat.get(category);
      const count = entry?.count ?? 0;
      return {
        category,
        count,
        indexable: isNewsCategoryIndexable(count, minThreshold),
        latestPublishedAt: entry?.latest ?? null,
      };
    });
  } catch {
    return emptyStats;
  }
}

export async function listAllPublishedNewsForIndex(limit = 500): Promise<PublishedNewsRecord[]> {
  if (!hasDatabaseUrl()) return [];
  try {
    const { db } = await import('@/db');
    const rows = await db
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.status, 'published'))
      .orderBy(desc(newsArticles.publishedAt), desc(newsArticles.id))
      .limit(limit);
    return rows.map(toPublishedRecord).filter((r): r is PublishedNewsRecord => r !== null);
  } catch {
    return [];
  }
}
