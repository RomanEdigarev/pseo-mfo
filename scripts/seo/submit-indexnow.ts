import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { desc, eq } from 'drizzle-orm';
import { offers, pages, seoIndexnowEvents } from '@/db/schema';
import { getIndexNowKey, getSiteOrigin, hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { clusterPaths, pseoPath } from '@/lib/pseo/urls';
import { pseoSlug } from '@/lib/pseo/page-record';
import { computePseoPageContentHash, computeStaticPageContentHash } from '@/lib/seo/content-hash';
import {
  computeIndexNowQueue,
  submitIndexNowQueue,
  type IndexNowEventType,
  type IndexNowPageState,
  type LastSuccessfulIndexNowEvent,
} from '@/lib/seo/indexnow-queue';
import { getStaticInventoryPaths, matchPageActiveOffers, toContentHashOffers } from '@/lib/seo/url-inventory';

export function parseSubmitIndexNowArgs(argv: readonly string[]): { execute: boolean } {
  let execute = false;
  for (const arg of argv) {
    if (arg === '--dry-run') {
      execute = false;
    } else if (arg === '--execute') {
      execute = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { execute };
}

export async function runSubmitIndexNow(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseSubmitIndexNowArgs(argv);
  const origin = getSiteOrigin();
  const key = getIndexNowKey();

  if (args.execute && process.env.HUMAN_APPROVAL !== 'true') {
    throw new Error('Refusing --execute without HUMAN_APPROVAL=true');
  }

  const currentPagesMap = new Map<string, IndexNowPageState>();
  const lastHttp200 = new Map<string, LastSuccessfulIndexNowEvent>();

  for (const entry of getStaticInventoryPaths()) {
    currentPagesMap.set(entry.canonicalPath, {
      canonicalPath: entry.canonicalPath,
      contentHash: computeStaticPageContentHash(entry.canonicalPath, entry.canonicalPath),
      isPublished: true,
    });
  }

  if (hasDatabaseUrl()) {
    const { db } = await import('@/db');
    try {
      const activeOffersRows = await db.select().from(offers).where(eq(offers.isActive, true));
      const catalog: PublicMfoOffer[] = activeOffersRows
        .filter((o) => !isBlockedBrandText(o.slug) && o.category === 'mfo')
        .map((o) => ({
          id: o.id,
          slug: o.slug,
          isActive: o.isActive,
          category: 'mfo',
          title: o.title,
          legalEntity: o.legalEntity,
          inn: o.inn,
          erid: o.erid,
          rateText: o.rateText,
          pskText: o.pskText,
          officialTermsUrl: '',
          minAmountRub: o.minAmountRub,
          maxAmountRub: o.maxAmountRub,
          minTermDays: o.minTermDays,
          maxTermDays: o.maxTermDays,
          dailyRatePct: Number(o.dailyRatePct),
          isZeroPercentFirstLoan: o.isZeroPercentFirstLoan,
          acceptsBadCredit: o.acceptsBadCredit,
          isRoundTheClock: o.isRoundTheClock,
          noPhoneCalls: o.noPhoneCalls,
          ageMin: o.ageMin,
          ageMax: o.ageMax,
          approvalRatePct: o.approvalRatePct,
          payoutMethods: o.payoutMethods,
          hasSbp: o.payoutMethods.includes('sbp'),
          epcRub: Number(o.epcRub),
          priorityWeight: o.priorityWeight,
          intentTags: o.intentTags,
        }));

      const dbPages = await db.select().from(pages).orderBy(desc(pages.isPublished), pages.id);
      const seenDbPaths = new Set<string>();
      for (const row of dbPages) {
        const prefix = `${clusterPaths[row.cluster].slice(1)}-`;
        const routeSlug = row.cluster === 'bfl_city'
          ? (row.geoSlug ?? row.slug)
          : (row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug);
        if (!pseoSlug.safeParse(routeSlug).success || isBlockedBrandText(routeSlug)) continue;

        const canonicalPath = pseoPath(row.cluster, routeSlug);
        if (seenDbPaths.has(canonicalPath)) continue;
        seenDbPaths.add(canonicalPath);

        const matchedOffers = matchPageActiveOffers(row.cluster, routeSlug, row.filterRulesJson, catalog);

        currentPagesMap.set(canonicalPath, {
          canonicalPath,
          contentHash: computePseoPageContentHash({
            canonicalPath,
            title: row.title,
            description: row.description,
            h1: row.h1,
            contentJson: row.contentJson,
            filterRulesJson: row.filterRulesJson,
            activeOffers: toContentHashOffers(matchedOffers),
          }),
          isPublished: row.isPublished,
        });
      }

      const prevEvents = await db
        .select()
        .from(seoIndexnowEvents)
        .where(eq(seoIndexnowEvents.httpStatus, 200))
        .orderBy(desc(seoIndexnowEvents.submittedAt));

      for (const ev of prevEvents) {
        if (!lastHttp200.has(ev.canonicalPath)) {
          lastHttp200.set(ev.canonicalPath, {
            canonicalPath: ev.canonicalPath,
            eventType: ev.eventType as IndexNowEventType,
            contentHash: ev.contentHash,
          });
        }
      }

      const queue = computeIndexNowQueue([...currentPagesMap.values()], lastHttp200);
      const result = await submitIndexNowQueue({
        events: queue,
        origin,
        key,
        execute: args.execute,
        humanApproval: process.env.HUMAN_APPROVAL,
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

      console.log(
        `IndexNow queue (${result.dryRun ? 'dry-run' : 'execute'}): ${result.totalQueued} URLs across ${result.batches.length} batches.`,
      );
      return result;
    } finally {
      await db.$client.end();
    }
  }

  const queue = computeIndexNowQueue([...currentPagesMap.values()], lastHttp200);
  const result = await submitIndexNowQueue({
    events: queue,
    origin,
    key,
    execute: args.execute,
    humanApproval: process.env.HUMAN_APPROVAL,
  });

  console.log(
    `IndexNow queue (${result.dryRun ? 'dry-run' : 'execute'}, no DB): ${result.totalQueued} URLs across ${result.batches.length} batches.`,
  );
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runSubmitIndexNow().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'seo:submit-indexnow failed');
    process.exitCode = 1;
  });
}
