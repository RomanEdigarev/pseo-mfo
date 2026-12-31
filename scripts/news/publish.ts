import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, desc, eq } from 'drizzle-orm';
import { newsArticles, newsSourcesRaw, seoIndexnowEvents } from '@/db/schema';
import {
  getIndexNowKey,
  getNewsPipelineConfig,
  getRevalidateSecret,
  getSiteOrigin,
  hasDatabaseUrl,
} from '@/lib/env';
import { flattenNewsArticleText, runNewsQualityGates } from '@/lib/news/quality-gates';
import { NewsCategorySchema, type NewsCategory } from '@/lib/news/types';
import { newsArticlePath, newsCategoryPath, newsHubPath } from '@/lib/pseo/urls';
import { computeStaticPageContentHash } from '@/lib/seo/content-hash';
import { submitIndexNowQueue, type QueuedIndexNowEvent } from '@/lib/seo/indexnow-queue';

export interface PublishCliArgs {
  id?: number;
  autoCbrDigest: boolean;
  dryRun: boolean;
  revalidate: boolean;
  submitIndexNow: boolean;
}

export function parsePublishArgs(argv: readonly string[]): PublishCliArgs {
  let id: number | undefined;
  let autoCbrDigest = false;
  let dryRun = false;
  let revalidate = false;
  let submitIndexNow = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--auto-cbr-digest') {
      autoCbrDigest = true;
    } else if (arg === '--revalidate') {
      revalidate = true;
    } else if (arg === '--submit-indexnow') {
      submitIndexNow = true;
    } else if (arg === '--id' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --id value: ${argv[i + 1]}`);
      }
      id = parsed;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { id, autoCbrDigest, dryRun, revalidate, submitIndexNow };
}

async function triggerRevalidateNews(slugs: readonly string[], categories: readonly string[]) {
  const secret = getRevalidateSecret();
  if (!secret) return { called: false, reason: 'REVALIDATE_SECRET not configured' };
  const origin = getSiteOrigin();
  const res = await fetch(`${origin}/api/revalidate-news`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ slugs: [...slugs], categories: [...categories] }),
    signal: AbortSignal.timeout(10_000),
  });
  return { called: true, status: res.status };
}

export async function runNewsPublish(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parsePublishArgs(argv);
  const config = getNewsPipelineConfig();

  if (args.id === undefined && !args.autoCbrDigest) {
    throw new Error('Specify --id <articleId> or --auto-cbr-digest');
  }
  if (args.autoCbrDigest && !config.autoPublishCbrDigest && !args.dryRun) {
    throw new Error(
      'Refusing --auto-cbr-digest without NEWS_AUTO_PUBLISH_CBR_DIGEST=true (use --dry-run to preview)',
    );
  }
  if (!hasDatabaseUrl()) {
    throw new Error('DATABASE_URL is required for news:publish');
  }

  const { db } = await import('@/db');
  try {
    const targetRows =
      args.id !== undefined
        ? await db.select().from(newsArticles).where(eq(newsArticles.id, args.id)).limit(1)
        : await db
            .select()
            .from(newsArticles)
            .where(and(eq(newsArticles.status, 'draft'), eq(newsArticles.stream, 'cbr_diff')))
            .orderBy(desc(newsArticles.createdAt))
            .limit(10);

    const publishedPeers = await db
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.status, 'published'))
      .orderBy(desc(newsArticles.publishedAt))
      .limit(100);

    const existingForCheck = publishedPeers.map((a) => ({
      slug: a.slug,
      title: a.title,
      description: a.description,
      bodyText: flattenNewsArticleText({
        title: a.title,
        description: a.description,
        h1: a.h1,
        lead: a.lead,
        contentJson: a.contentJson,
      }),
    }));

    const results: Array<{
      id: number;
      slug: string;
      published: boolean;
      reason?: string;
    }> = [];
    const publishedSlugs: string[] = [];
    const publishedCategories = new Set<NewsCategory>();
    const indexNowEvents: QueuedIndexNowEvent[] = [];

    for (const row of targetRows) {
      let rawText = row.lead;
      if (row.sourceRawId) {
        const [rawRow] = await db
          .select({ titleRaw: newsSourcesRaw.titleRaw, summaryRaw: newsSourcesRaw.summaryRaw, bodyRaw: newsSourcesRaw.bodyRaw })
          .from(newsSourcesRaw)
          .where(eq(newsSourcesRaw.id, row.sourceRawId))
          .limit(1);
        if (rawRow) {
          rawText = `${rawRow.titleRaw}\n${rawRow.summaryRaw}\n${rawRow.bodyRaw}`;
        }
      }

      const catParsed = NewsCategorySchema.safeParse(row.category);
      if (!catParsed.success) {
        results.push({ id: row.id, slug: row.slug, published: false, reason: `Invalid category: ${row.category}` });
        continue;
      }

      const gate = runNewsQualityGates({
        slug: row.slug,
        category: catParsed.data,
        title: row.title,
        description: row.description,
        h1: row.h1,
        lead: row.lead,
        contentJson: row.contentJson,
        sourceUrl: row.sourceUrl,
        referenceFactText: rawText,
        existingNews: existingForCheck.filter((p) => p.slug !== row.slug),
      });

      if (gate.firewallBlocked || gate.errors.length > 0) {
        results.push({
          id: row.id,
          slug: row.slug,
          published: false,
          reason: [...gate.errors, ...gate.citationViolations].join('; '),
        });
        continue;
      }

      // Для автоматического режима Потока A блокируем публикацию даже при любых citationViolations.
      if (args.autoCbrDigest && gate.citationViolations.length > 0) {
        results.push({
          id: row.id,
          slug: row.slug,
          published: false,
          reason: `Citation violations: ${gate.citationViolations.join('; ')}`,
        });
        continue;
      }

      if (!args.dryRun) {
        const now = new Date();
        await db
          .update(newsArticles)
          .set({
            status: 'published',
            publishedAt: row.publishedAt ?? now,
            updatedAt: now,
            qualityReportJson: gate,
          })
          .where(eq(newsArticles.id, row.id));
      }

      publishedSlugs.push(row.slug);
      publishedCategories.add(catParsed.data);
      const articleCanonical = newsArticlePath(row.slug);
      indexNowEvents.push({
        canonicalPath: articleCanonical,
        eventType: row.publishedAt ? 'UPDATED' : 'NEW',
        contentHash: row.contentHash,
      });
      for (const mfoSlug of row.linkedMfoSlugs) {
        indexNowEvents.push({
          canonicalPath: `/mfo/${mfoSlug}`,
          eventType: 'UPDATED',
          contentHash: computeStaticPageContentHash(`/mfo/${mfoSlug}`, `${mfoSlug}:${row.slug}`),
        });
      }

      results.push({ id: row.id, slug: row.slug, published: true });
    }

    let revalidateResult: unknown = null;
    let indexNowResult: unknown = null;

    if (!args.dryRun && publishedSlugs.length > 0) {
      if (args.revalidate) {
        revalidateResult = await triggerRevalidateNews(publishedSlugs, [...publishedCategories]);
      }

      if (args.submitIndexNow) {
        const origin = getSiteOrigin();
        const key = getIndexNowKey();
        const uniqueEvents = new Map<string, QueuedIndexNowEvent>();
        uniqueEvents.set(newsHubPath, {
          canonicalPath: newsHubPath,
          eventType: 'UPDATED',
          contentHash: computeStaticPageContentHash(newsHubPath, publishedSlugs.join(',')),
        });
        for (const cat of publishedCategories) {
          const catPath = newsCategoryPath(cat);
          uniqueEvents.set(catPath, {
            canonicalPath: catPath,
            eventType: 'UPDATED',
            contentHash: computeStaticPageContentHash(catPath, publishedSlugs.join(',')),
          });
        }
        for (const ev of indexNowEvents) {
          uniqueEvents.set(ev.canonicalPath, ev);
        }

        indexNowResult = await submitIndexNowQueue({
          events: [...uniqueEvents.values()],
          origin,
          key,
          execute: Boolean(key),
          humanApproval: 'true',
          recordEvents: async (batchId, events, httpStatus) => {
            await db.insert(seoIndexnowEvents).values(
              events.map((ev) => ({
                canonicalPath: ev.canonicalPath,
                eventType: ev.eventType,
                contentHash: ev.contentHash,
                batchId,
                httpStatus,
              })),
            );
          },
        });
      }
    }

    console.log(
      JSON.stringify(
        {
          mode: args.dryRun ? 'dry-run' : 'live',
          results,
          revalidate: revalidateResult,
          indexNow: indexNowResult,
        },
        null,
        2,
      ),
    );
    return results;
  } finally {
    await db.$client.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runNewsPublish().catch((err: unknown) => {
    console.error('[news:publish] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
