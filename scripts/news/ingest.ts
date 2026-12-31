import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { desc, gte } from 'drizzle-orm';
import { cbrMfoRegistry, cbrRegistryEvents, cbrWarningList, newsSourcesRaw } from '@/db/schema';
import { isIllegalLenderWarning } from '@/lib/cbr/registry-diff';
import { getEnv, getNewsPipelineConfig, hasDatabaseUrl, resolveLlmProvider } from '@/lib/env';
import { getAllMfoEntities } from '@/lib/mfo/directory-store';
import {
  CBR_MFO_REGISTRY_PAGE_URL,
  CBR_WARNING_LIST_PAGE_URL,
  type CbrExcludedCompanyInput,
  type CbrWarningCompanyInput,
} from '@/lib/news/cbr-digest-builder';
import { fetchOfficialArticleBody, fetchOfficialFeedItems } from '@/lib/news/sources';
import { triageRawNewsItem, type ExistingNewsRef } from '@/lib/news/triage';
import { computeSha256, getIsoWeekKey } from '@/lib/news/utils';
import { discoverOfficialNewsViaWebSearch } from '@/lib/news/web-search-discovery';

export type IngestStreamOption = 'all' | 'cbr-diff' | 'official-feeds' | 'web-search';

export interface IngestCliArgs {
  stream: IngestStreamOption;
  dryRun: boolean;
  fixtures: boolean;
  days: number;
  fetchBodies: boolean;
}

export function parseIngestArgs(argv: readonly string[]): IngestCliArgs {
  let stream: IngestStreamOption = 'all';
  let dryRun = false;
  let fixtures = false;
  let days = 7;
  let fetchBodies = true;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--fixtures') {
      fixtures = true;
    } else if (arg === '--no-bodies') {
      fetchBodies = false;
    } else if (arg === '--stream' && argv[i + 1]) {
      const val = argv[i + 1];
      if (val !== 'all' && val !== 'cbr-diff' && val !== 'official-feeds' && val !== 'web-search') {
        throw new Error(`Invalid --stream value: ${val}`);
      }
      stream = val;
      i += 1;
    } else if (arg === '--days' && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1] ?? '', 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 90) {
        throw new Error(`Invalid --days value: ${argv[i + 1]}`);
      }
      days = parsed;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { stream, dryRun, fixtures, days, fetchBodies };
}

function buildFixtureCbrDiffItems(now: Date): Array<{
  sourceKey: 'cbr_mfo_diff' | 'cbr_warning_diff';
  externalId: string;
  externalUrl: string;
  titleRaw: string;
  summaryRaw: string;
  bodyRaw: string;
  sourcePublishedAt: Date;
}> {
  const periodEnd = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime() - 6 * 86_400_000);
  const periodStart = start.toISOString().slice(0, 10);
  const weekKey = getIsoWeekKey(now);

  const sampleExcluded: CbrExcludedCompanyInput[] = [
    {
      name: 'ООО МКК «ФинПример»',
      regNumber: '2103045009991',
      inn: '7701234567',
      mfoType: 'mkk',
      excludedAt: periodEnd,
      mfoSlug: null,
      region: 'г. Москва',
    },
    {
      name: 'ООО МКК «ЗаймСфера»',
      regNumber: '2103045009992',
      inn: '7801234568',
      mfoType: 'mkk',
      excludedAt: periodStart,
      mfoSlug: null,
      region: 'г. Санкт-Петербург',
    },
  ];

  const sampleWarnings: CbrWarningCompanyInput[] = [
    {
      name: 'Проект «БыстроДеньги-Онлайн (нелегал)»',
      inn: null,
      region: 'Московская область',
      addedAt: periodEnd,
      signs: ['Признаки нелегального кредитора'],
    },
    {
      name: 'Сервис «КэшБезРеестра»',
      inn: null,
      region: 'Свердловская область',
      addedAt: periodEnd,
      signs: ['Признаки нелегального кредитора'],
    },
    {
      name: 'Клуб «ЗаймМессенджер»',
      inn: null,
      region: 'Краснодарский край',
      addedAt: periodStart,
      signs: ['Признаки нелегального кредитора'],
    },
  ];

  return [
    {
      sourceKey: 'cbr_mfo_diff',
      externalId: `cbr-mfo-excluded:${weekKey}`,
      externalUrl: CBR_MFO_REGISTRY_PAGE_URL,
      titleRaw: `Сводка исключённых МФО из реестра ЦБ (${periodStart}..${periodEnd})`,
      summaryRaw: `Исключено ${sampleExcluded.length} МФО за период ${periodStart}..${periodEnd}`,
      bodyRaw: JSON.stringify({
        kind: 'mfo_excluded',
        periodStart,
        periodEnd,
        periodKey: weekKey,
        companies: sampleExcluded,
      }),
      sourcePublishedAt: now,
    },
    {
      sourceKey: 'cbr_warning_diff',
      externalId: `cbr-warning-added:${weekKey}`,
      externalUrl: CBR_WARNING_LIST_PAGE_URL,
      titleRaw: `Сводка чёрного списка ЦБ по нелегальным кредиторам (${periodStart}..${periodEnd})`,
      summaryRaw: `Добавлено ${sampleWarnings.length} организаций за период ${periodStart}..${periodEnd}`,
      bodyRaw: JSON.stringify({
        kind: 'warning_added',
        periodStart,
        periodEnd,
        periodKey: weekKey,
        companies: sampleWarnings,
      }),
      sourcePublishedAt: now,
    },
  ];
}

export async function runNewsIngest(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseIngestArgs(argv);
  const now = new Date();
  const cutoffDate = new Date(now.getTime() - args.days * 86_400_000);
  const cutoffIsoDate = cutoffDate.toISOString().slice(0, 10);
  const todayIsoDate = now.toISOString().slice(0, 10);
  const weekKey = getIsoWeekKey(now);

  const summary = {
    mode: args.dryRun ? 'dry-run' : 'live',
    stream: args.stream,
    fixtures: args.fixtures,
    cbrDiffQueued: 0,
    officialFeedsFetched: 0,
    officialFeedsQueued: 0,
    officialFeedsSkipped: 0,
    officialFeedsFirewallBlocked: 0,
    webSearchFound: 0,
    webSearchQueued: 0,
    webSearchSkipped: 0,
    webSearchFirewallBlocked: 0,
    webSearchErrors: [] as Array<{ topicId: string; error: string }>,
    feedErrors: [] as Array<{ sourceKey: string; error: string }>,
  };

  const canUseDb = !args.dryRun && hasDatabaseUrl();
  const dbModule = hasDatabaseUrl() ? await import('@/db') : null;

  try {
    const existingRefs: ExistingNewsRef[] = [];
    if (dbModule) {
      const recentRaw = await dbModule.db
        .select({
          externalUrl: newsSourcesRaw.externalUrl,
          titleRaw: newsSourcesRaw.titleRaw,
          documentNumber: newsSourcesRaw.documentNumber,
        })
        .from(newsSourcesRaw)
        .orderBy(desc(newsSourcesRaw.fetchedAt))
        .limit(300);
      existingRefs.push(...recentRaw);
    }

    // 1. Поток A: дифф реестров ЦБ РФ
    if (args.stream === 'all' || args.stream === 'cbr-diff') {
      const cbrDigestRawItems: Array<{
        sourceKey: 'cbr_mfo_diff' | 'cbr_warning_diff';
        externalId: string;
        externalUrl: string;
        titleRaw: string;
        summaryRaw: string;
        bodyRaw: string;
        sourcePublishedAt: Date;
      }> = [];

      if (args.fixtures) {
        cbrDigestRawItems.push(...buildFixtureCbrDiffItems(now));
      } else if (dbModule) {
        const entities = getAllMfoEntities();
        const slugByReg = new Map<string, string>();
        const slugByInn = new Map<string, string>();
        for (const e of entities) {
          if (e.regNumber) slugByReg.set(e.regNumber, e.slug);
          if (e.inn) slugByInn.set(e.inn, e.slug);
        }

        // Сначала смотрим точный журнал событий cbr_registry_events, при отсутствии — fallback по окну дат.
        const diffEvents = await dbModule.db
          .select()
          .from(cbrRegistryEvents)
          .where(gte(cbrRegistryEvents.detectedAt, cutoffDate))
          .orderBy(desc(cbrRegistryEvents.detectedAt));

        let excludedCompanies: CbrExcludedCompanyInput[] = diffEvents
          .filter((ev) => ev.source === 'mfo_registry' && ev.eventType === 'mfo_excluded')
          .map((ev) => ({
            name: ev.entityName,
            regNumber: ev.entityKey,
            inn: ev.inn,
            excludedAt: ev.eventDate,
            mfoSlug: ev.mfoSlug ?? slugByReg.get(ev.entityKey) ?? (ev.inn ? slugByInn.get(ev.inn) ?? null : null),
          }));

        if (excludedCompanies.length === 0) {
          const byDateRows = await dbModule.db
            .select()
            .from(cbrMfoRegistry)
            .where(gte(cbrMfoRegistry.excludedAt, cutoffIsoDate))
            .limit(40);
          excludedCompanies = byDateRows
            .filter((r) => r.status === 'excluded')
            .map((r) => ({
              name: r.shortName || r.fullName,
              regNumber: r.regNumber,
              inn: r.inn,
              mfoType: r.mfoType,
              excludedAt: r.excludedAt,
              mfoSlug: slugByReg.get(r.regNumber) ?? (r.inn ? slugByInn.get(r.inn) ?? null : null),
            }));
        }

        if (excludedCompanies.length > 0) {
          cbrDigestRawItems.push({
            sourceKey: 'cbr_mfo_diff',
            externalId: `cbr-mfo-excluded:${weekKey}`,
            externalUrl: CBR_MFO_REGISTRY_PAGE_URL,
            titleRaw: `Сводка исключённых МФО из реестра ЦБ (${cutoffIsoDate}..${todayIsoDate})`,
            summaryRaw: `Исключено ${excludedCompanies.length} МФО за период ${cutoffIsoDate}..${todayIsoDate}`,
            bodyRaw: JSON.stringify({
              kind: 'mfo_excluded',
              periodStart: cutoffIsoDate,
              periodEnd: todayIsoDate,
              periodKey: weekKey,
              companies: excludedCompanies,
            }),
            sourcePublishedAt: now,
          });
        }

        let warningCompanies: CbrWarningCompanyInput[] = diffEvents
          .filter((ev) => ev.source === 'warning_list' && ev.eventType === 'warning_added')
          .map((ev) => {
            const payload = (ev.payloadJson ?? {}) as Record<string, unknown>;
            return {
              name: ev.entityName,
              inn: ev.inn,
              region: typeof payload.region === 'string' ? payload.region : null,
              addedAt: ev.eventDate,
              signs: Array.isArray(payload.signs) ? payload.signs.map(String) : ['Признаки нелегального кредитора'],
            };
          });

        if (warningCompanies.length === 0) {
          const recentWarnings = await dbModule.db
            .select()
            .from(cbrWarningList)
            .where(gte(cbrWarningList.addedAt, cutoffIsoDate))
            .limit(40);
          warningCompanies = recentWarnings
            .filter((r) => !r.isLiquidated && isIllegalLenderWarning(r.signs))
            .map((r) => ({
              name: r.name,
              inn: r.inn,
              region: r.region,
              addedAt: r.addedAt,
              signs: r.signs,
            }));
        }

        if (warningCompanies.length >= 3) {
          cbrDigestRawItems.push({
            sourceKey: 'cbr_warning_diff',
            externalId: `cbr-warning-added:${weekKey}`,
            externalUrl: CBR_WARNING_LIST_PAGE_URL,
            titleRaw: `Сводка чёрного списка ЦБ по нелегальным кредиторам (${cutoffIsoDate}..${todayIsoDate})`,
            summaryRaw: `Добавлено ${warningCompanies.length} организаций за период ${cutoffIsoDate}..${todayIsoDate}`,
            bodyRaw: JSON.stringify({
              kind: 'warning_added',
              periodStart: cutoffIsoDate,
              periodEnd: todayIsoDate,
              periodKey: weekKey,
              companies: warningCompanies,
            }),
            sourcePublishedAt: now,
          });
        }
      }

      for (const item of cbrDigestRawItems) {
        summary.cbrDiffQueued += 1;
        if (canUseDb && dbModule) {
          await dbModule.db
            .insert(newsSourcesRaw)
            .values({
              stream: 'cbr_diff',
              sourceKey: item.sourceKey,
              externalId: item.externalId,
              externalUrl: item.externalUrl,
              titleRaw: item.titleRaw,
              summaryRaw: item.summaryRaw,
              bodyRaw: item.bodyRaw,
              documentNumber: null,
              sourcePublishedAt: item.sourcePublishedAt,
              contentHash: computeSha256(item.bodyRaw),
              triageScore: 100,
              triageCategory: 'reestr-cb',
              triageStatus: 'queued',
              triageReason: 'Deterministic CBR registry diff digest',
              matchedMetadataJson: null,
            })
            .onConflictDoNothing();
        }
      }
    }

    // 2. Поток B: официальные ленты (ЦБ RSS + publication.pravo.gov.ru)
    if (args.stream === 'all' || args.stream === 'official-feeds') {
      const fetched = await fetchOfficialFeedItems({ useFixtures: args.fixtures, now });
      summary.officialFeedsFetched = fetched.items.length;
      summary.feedErrors = fetched.errors;

      for (const item of fetched.items) {
        const triage = triageRawNewsItem(
          {
            externalUrl: item.externalUrl,
            titleRaw: item.titleRaw,
            summaryRaw: item.summaryRaw,
            bodyRaw: item.bodyRaw,
          },
          existingRefs,
        );

        let enrichedBody = item.bodyRaw;
        if (
          triage.status === 'queued' &&
          !args.fixtures &&
          args.fetchBodies &&
          enrichedBody.length < 400
        ) {
          const downloaded = await fetchOfficialArticleBody(item.externalUrl);
          if (downloaded) enrichedBody = downloaded;
        }

        if (triage.status === 'queued') {
          summary.officialFeedsQueued += 1;
          existingRefs.push({
            externalUrl: item.externalUrl,
            titleRaw: item.titleRaw,
            documentNumber: triage.documentNumber,
          });
        } else if (triage.status === 'rejected_firewall') {
          summary.officialFeedsFirewallBlocked += 1;
        } else {
          summary.officialFeedsSkipped += 1;
        }

        if (canUseDb && dbModule) {
          await dbModule.db
            .insert(newsSourcesRaw)
            .values({
              stream: 'official_feed',
              sourceKey: item.sourceKey,
              externalId: item.externalId,
              externalUrl: item.externalUrl,
              titleRaw: item.titleRaw,
              summaryRaw: item.summaryRaw,
              bodyRaw: enrichedBody,
              documentNumber: triage.documentNumber,
              sourcePublishedAt: item.sourcePublishedAt,
              contentHash: computeSha256(`${item.titleRaw}\n${enrichedBody}`),
              triageScore: triage.score,
              triageCategory: triage.category,
              triageStatus: triage.status,
              triageReason: triage.reason,
              matchedMetadataJson: triage.matchedMetadata,
            })
            .onConflictDoNothing();
        }
      }
    }

    // 3. Веб-поиск Google Search Grounding (Google AI Studio / Gemini)
    const pipelineConfig = getNewsPipelineConfig();
    const env = getEnv();
    const canRunWebSearch =
      args.stream === 'web-search' ||
      (args.stream === 'all' &&
        pipelineConfig.webSearchEnabled &&
        (args.fixtures || (env.LLM_MOCK_MODE === 'false' && resolveLlmProvider(env) === 'gemini')));

    if (canRunWebSearch) {
      const discovered = await discoverOfficialNewsViaWebSearch({
        days: args.days,
        now,
      });
      summary.webSearchFound = discovered.items.length;
      summary.webSearchErrors = discovered.errors;

      for (const item of discovered.items) {
        const triage = triageRawNewsItem(
          {
            externalUrl: item.externalUrl,
            titleRaw: item.titleRaw,
            summaryRaw: item.summaryRaw,
            bodyRaw: item.bodyRaw,
          },
          existingRefs,
        );

        if (triage.status === 'queued') {
          summary.webSearchQueued += 1;
          existingRefs.push({
            externalUrl: item.externalUrl,
            titleRaw: item.titleRaw,
            documentNumber: triage.documentNumber,
          });
        } else if (triage.status === 'rejected_firewall') {
          summary.webSearchFirewallBlocked += 1;
        } else {
          summary.webSearchSkipped += 1;
        }

        if (canUseDb && dbModule) {
          await dbModule.db
            .insert(newsSourcesRaw)
            .values({
              stream: 'official_feed',
              sourceKey: 'gemini_web_search',
              externalId: item.externalId,
              externalUrl: item.externalUrl,
              titleRaw: item.titleRaw,
              summaryRaw: item.summaryRaw,
              bodyRaw: item.bodyRaw,
              documentNumber: triage.documentNumber,
              sourcePublishedAt: item.sourcePublishedAt,
              contentHash: computeSha256(`${item.titleRaw}\n${item.bodyRaw}`),
              triageScore: triage.score,
              triageCategory: triage.category,
              triageStatus: triage.status,
              triageReason: triage.reason,
              matchedMetadataJson: triage.matchedMetadata,
            })
            .onConflictDoNothing();
        }
      }
    }

    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    if (dbModule) {
      await dbModule.db.$client.end();
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runNewsIngest().catch((err: unknown) => {
    console.error('[news:ingest] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
