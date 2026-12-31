import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { newsArticles, newsSourcesRaw } from '@/db/schema';
import { hasDatabaseUrl } from '@/lib/env';
import { OFFICIAL_FEED_FIXTURES } from '@/lib/news/__fixtures__/official-feeds';
import {
  buildMfoExcludedDigest,
  buildWarningListDigest,
  type BuiltNewsArticleDraft,
  type CbrExcludedCompanyInput,
  type CbrWarningCompanyInput,
} from '@/lib/news/cbr-digest-builder';
import { generateOfficialNewsDraft } from '@/lib/news/generator';
import { flattenNewsArticleText, runNewsQualityGates } from '@/lib/news/quality-gates';
import { notifyTelegramDraft } from '@/lib/news/telegram-notify';
import { triageRawNewsItem } from '@/lib/news/triage';
import { NewsCategorySchema, type NewsCategory, type NewsMatchedMetadata } from '@/lib/news/types';

export interface DraftCliArgs {
  limit: number;
  rawId?: number;
  stream: 'all' | 'cbr-diff' | 'official-feeds';
  dryRun: boolean;
  fixtures: boolean;
  webSearch?: boolean;
}

export function parseDraftArgs(argv: readonly string[]): DraftCliArgs {
  let limit = 5;
  let rawId: number | undefined;
  let stream: 'all' | 'cbr-diff' | 'official-feeds' = 'all';
  let dryRun = false;
  let fixtures = false;
  let webSearch: boolean | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--fixtures') {
      fixtures = true;
    } else if (arg === '--web-search') {
      webSearch = true;
    } else if (arg === '--no-web-search') {
      webSearch = false;
    } else if (arg === '--limit' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 50) {
        throw new Error(`Invalid --limit value: ${argv[i + 1]}`);
      }
      limit = parsed;
      i += 1;
    } else if (arg === '--id' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 1) {
        throw new Error(`Invalid --id value: ${argv[i + 1]}`);
      }
      rawId = parsed;
      i += 1;
    } else if (arg === '--stream' && argv[i + 1]) {
      const val = argv[i + 1];
      if (val !== 'all' && val !== 'cbr-diff' && val !== 'official-feeds') {
        throw new Error(`Invalid --stream value: ${val}`);
      }
      stream = val;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { limit, rawId, stream, dryRun, fixtures, webSearch };
}

const CbrDiffPayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('mfo_excluded'),
    periodStart: z.string(),
    periodEnd: z.string(),
    periodKey: z.string().optional(),
    companies: z.array(z.unknown()),
  }),
  z.object({
    kind: z.literal('warning_added'),
    periodStart: z.string(),
    periodEnd: z.string(),
    periodKey: z.string().optional(),
    companies: z.array(z.unknown()),
  }),
]);

function sourceLabelFromRow(sourceKey: string, externalUrl: string): string {
  if (sourceKey === 'pravo_gov_api') return 'Официальный портал правовой информации';
  if (sourceKey.startsWith('cbr_')) return 'Банк России';
  try {
    const host = new URL(externalUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (host.endsWith('cbr.ru')) return 'Банк России';
    if (host.endsWith('pravo.gov.ru')) return 'Официальный портал правовой информации';
    if (host.endsWith('duma.gov.ru')) return 'Государственная Дума РФ';
    if (host.endsWith('government.ru')) return 'Правительство РФ';
    if (host.endsWith('fssp.gov.ru')) return 'ФССП России';
    if (host.endsWith('nalog.gov.ru')) return 'ФНС России';
    if (host.endsWith('fedresurs.ru')) return 'Федресурс';
    if (host.endsWith('vsrf.ru')) return 'Верховный Суд РФ';
    if (host.endsWith('rospotrebnadzor.ru')) return 'Роспотребнадзор';
    if (host.endsWith('gosuslugi.ru')) return 'Госуслуги';
    if (host.endsWith('consultant.ru')) return 'КонсультантПлюс';
    if (host.endsWith('garant.ru')) return 'ГАРАНТ';
    if (host.endsWith('interfax.ru')) return 'Интерфакс';
    if (host.endsWith('tass.ru')) return 'ТАСС';
    if (host.endsWith('ria.ru')) return 'РИА Новости';
    if (host.endsWith('rbc.ru')) return 'РБК';
    if (host.endsWith('kommersant.ru')) return 'Коммерсантъ';
    if (host.endsWith('vedomosti.ru')) return 'Ведомости';
  } catch {
    // Fallback below
  }
  return 'Официальный источник';
}

export async function runNewsDraft(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseDraftArgs(argv);

  // Офлайн-режим на фикстурах для локальной/CI проверки без PostgreSQL
  if (args.fixtures || !hasDatabaseUrl()) {
    const results: Array<{
      slug: string;
      stream: string;
      category: string;
      passed: boolean;
      errors: string[];
      citationViolations: string[];
      cannibalizationWarnings: string[];
    }> = [];

    const existingForCheck: Array<{ slug: string; title: string; description: string; bodyText: string }> = [];

    if (args.stream === 'all' || args.stream === 'cbr-diff') {
      const digest = buildMfoExcludedDigest({
        periodStart: '2026-12-22',
        periodEnd: '2026-12-28',
        periodKey: '2026-W52',
        companies: [
          {
            name: 'ООО МКК «ФинПример»',
            regNumber: '2103045009991',
            inn: '7701234567',
            excludedAt: '2026-12-28',
          },
        ],
      });
      if (digest) {
        const report = runNewsQualityGates({
          slug: digest.slug,
          category: digest.category,
          title: digest.title,
          description: digest.description,
          h1: digest.h1,
          lead: digest.lead,
          contentJson: digest.contentJson,
          sourceUrl: digest.sourceUrl,
          referenceFactText: digest.referenceFactText,
          existingNews: existingForCheck,
        });
        results.push({
          slug: digest.slug,
          stream: digest.stream,
          category: digest.category,
          passed: report.passed,
          errors: report.errors,
          citationViolations: report.citationViolations,
          cannibalizationWarnings: report.cannibalizationWarnings,
        });
        existingForCheck.push({
          slug: digest.slug,
          title: digest.title,
          description: digest.description,
          bodyText: flattenNewsArticleText(digest),
        });
      }
    }

    if (args.stream === 'all' || args.stream === 'official-feeds') {
      let generatedCount = 0;
      for (const fixture of OFFICIAL_FEED_FIXTURES) {
        if (generatedCount >= args.limit) break;
        const triage = triageRawNewsItem(fixture);
        if (triage.status !== 'queued' || !triage.category) continue;
        const draft = await generateOfficialNewsDraft({
          sourceLabel: fixture.sourceLabel,
          sourceUrl: fixture.externalUrl,
          titleRaw: fixture.titleRaw,
          summaryRaw: fixture.summaryRaw,
          bodyRaw: fixture.bodyRaw,
          documentNumber: triage.documentNumber,
          sourcePublishedAt: fixture.sourcePublishedAt,
          category: triage.category,
          matchedMetadata: triage.matchedMetadata,
        });
        const report = runNewsQualityGates({
          slug: draft.slug,
          category: draft.category,
          title: draft.title,
          description: draft.description,
          h1: draft.h1,
          lead: draft.lead,
          contentJson: draft.contentJson,
          sourceUrl: draft.sourceUrl,
          referenceFactText: draft.referenceFactText,
          existingNews: existingForCheck,
        });
        results.push({
          slug: draft.slug,
          stream: draft.stream,
          category: draft.category,
          passed: report.passed,
          errors: report.errors,
          citationViolations: report.citationViolations,
          cannibalizationWarnings: report.cannibalizationWarnings,
        });
        existingForCheck.push({
          slug: draft.slug,
          title: draft.title,
          description: draft.description,
          bodyText: flattenNewsArticleText(draft),
        });
        generatedCount += 1;
      }
    }

    console.log(JSON.stringify({ mode: 'dry-run-offline', count: results.length, results }, null, 2));
    return results;
  }

  const { db } = await import('@/db');
  try {
    const conditions = [eq(newsSourcesRaw.triageStatus, 'queued')];
    if (args.rawId !== undefined) {
      conditions.push(eq(newsSourcesRaw.id, args.rawId));
    }
    if (args.stream === 'cbr-diff') {
      conditions.push(eq(newsSourcesRaw.stream, 'cbr_diff'));
    } else if (args.stream === 'official-feeds') {
      conditions.push(eq(newsSourcesRaw.stream, 'official_feed'));
    }

    const queuedRows = await db
      .select()
      .from(newsSourcesRaw)
      .where(and(...conditions))
      .orderBy(desc(newsSourcesRaw.triageScore), desc(newsSourcesRaw.sourcePublishedAt))
      .limit(args.limit);

    const recentArticles = await db
      .select()
      .from(newsArticles)
      .orderBy(desc(newsArticles.createdAt))
      .limit(100);

    const existingForCheck = recentArticles.map((a) => ({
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

    const output: Array<{
      rawId: number;
      articleId: number | null;
      slug: string;
      status: string;
      passed: boolean;
      errors: string[];
      citationViolations: string[];
    }> = [];

    for (const row of queuedRows) {
      let draft: BuiltNewsArticleDraft | null = null;

      if (row.stream === 'cbr_diff') {
        const parsedJson: unknown = JSON.parse(row.bodyRaw);
        const payload = CbrDiffPayloadSchema.parse(parsedJson);
        if (payload.kind === 'mfo_excluded') {
          draft = buildMfoExcludedDigest({
            periodStart: payload.periodStart,
            periodEnd: payload.periodEnd,
            periodKey: payload.periodKey,
            companies: payload.companies as CbrExcludedCompanyInput[],
          });
        } else {
          draft = buildWarningListDigest({
            periodStart: payload.periodStart,
            periodEnd: payload.periodEnd,
            periodKey: payload.periodKey,
            companies: payload.companies as CbrWarningCompanyInput[],
          });
        }
      } else {
        const catParsed = NewsCategorySchema.safeParse(row.triageCategory ?? 'mfo');
        const category: NewsCategory = catParsed.success ? catParsed.data : 'mfo';
        const matched: NewsMatchedMetadata = row.matchedMetadataJson ?? {
          matchedMfoSlugs: [],
          evidenceFactIds: [],
          toolPaths: [],
          intentSlugs: [],
          extractedLaws: [],
        };
        draft = await generateOfficialNewsDraft({
          sourceLabel: sourceLabelFromRow(row.sourceKey, row.externalUrl),
          sourceUrl: row.externalUrl,
          titleRaw: row.titleRaw,
          summaryRaw: row.summaryRaw,
          bodyRaw: row.bodyRaw,
          documentNumber: row.documentNumber,
          sourcePublishedAt: row.sourcePublishedAt,
          category,
          matchedMetadata: matched,
          webSearch: args.webSearch,
        });
      }

      if (!draft) {
        if (!args.dryRun) {
          await db
            .update(newsSourcesRaw)
            .set({ triageStatus: 'skipped_low_score', triageReason: 'Empty digest after filtering' })
            .where(eq(newsSourcesRaw.id, row.id));
        }
        continue;
      }

      const report = runNewsQualityGates({
        slug: draft.slug,
        category: draft.category,
        title: draft.title,
        description: draft.description,
        h1: draft.h1,
        lead: draft.lead,
        contentJson: draft.contentJson,
        sourceUrl: draft.sourceUrl,
        referenceFactText: draft.referenceFactText,
        existingNews: existingForCheck,
      });

      const targetStatus = report.firewallBlocked ? 'rejected' : 'draft';
      let articleId: number | null = null;

      if (!args.dryRun) {
        const [inserted] = await db
          .insert(newsArticles)
          .values({
            slug: draft.slug,
            stream: draft.stream,
            category: draft.category,
            title: draft.title,
            description: draft.description,
            h1: draft.h1,
            lead: draft.lead,
            contentJson: draft.contentJson,
            effectiveDate: draft.effectiveDate,
            readingTimeMin: draft.readingTimeMin,
            linkedMfoSlugs: draft.linkedMfoSlugs,
            linkedToolPaths: draft.linkedToolPaths,
            linkedIntentSlugs: draft.linkedIntentSlugs,
            evidenceFactIds: draft.evidenceFactIds,
            sourceRawId: row.id,
            sourceLabel: draft.sourceLabel,
            sourceUrl: draft.sourceUrl,
            qualityReportJson: report,
            contentHash: draft.contentHash,
            status: targetStatus,
            publishedAt: null,
          })
          .onConflictDoNothing()
          .returning({ id: newsArticles.id });

        articleId = inserted?.id ?? null;

        await db
          .update(newsSourcesRaw)
          .set({
            triageStatus: report.firewallBlocked ? 'rejected_firewall' : 'drafted',
            triageReason: report.firewallBlocked ? 'Rejected by firewall during draft generation' : 'Draft created',
          })
          .where(eq(newsSourcesRaw.id, row.id));

        if (articleId !== null && targetStatus === 'draft') {
          await notifyTelegramDraft({
            articleId,
            slug: draft.slug,
            category: draft.category,
            stream: draft.stream,
            h1: draft.h1,
            sourceLabel: draft.sourceLabel,
            qualityReport: report,
          });
        }
      }

      existingForCheck.push({
        slug: draft.slug,
        title: draft.title,
        description: draft.description,
        bodyText: flattenNewsArticleText(draft),
      });

      output.push({
        rawId: row.id,
        articleId,
        slug: draft.slug,
        status: targetStatus,
        passed: report.passed,
        errors: report.errors,
        citationViolations: report.citationViolations,
      });
    }

    console.log(JSON.stringify({ mode: args.dryRun ? 'dry-run' : 'live', processed: output.length, output }, null, 2));
    return output;
  } finally {
    await db.$client.end();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runNewsDraft().catch((err: unknown) => {
    console.error('[news:draft] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
