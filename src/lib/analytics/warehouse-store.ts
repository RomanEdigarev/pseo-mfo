import { and, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  clickLogs,
  leadgidConversions,
  offers,
  seoIndexSnapshots,
  seoMetrikaDaily,
  seoSearchDaily,
  seoSyncRuns,
} from '@/db/schema';
import type { AttributionClickInput, AttributionPostbackInput } from './affiliate-attribution';
import type { IndexSnapshotRow, MetrikaDailyRow, SearchDailyRow, SyncRunStatus, SyncSourceName } from './types';

export async function getLastSyncWatermark(source: SyncSourceName): Promise<{
  watermarkDate: string | null;
  startedAt: Date | null;
}> {
  const { db } = await import('@/db');
  const [row] = await db
    .select({
      watermarkDate: seoSyncRuns.watermarkDate,
      startedAt: seoSyncRuns.startedAt,
    })
    .from(seoSyncRuns)
    .where(and(eq(seoSyncRuns.source, source), eq(seoSyncRuns.status, 'SUCCESS')))
    .orderBy(desc(seoSyncRuns.startedAt))
    .limit(1);

  return {
    watermarkDate: row?.watermarkDate ?? null,
    startedAt: row?.startedAt ?? null,
  };
}

export async function recordSyncRun(entry: {
  runId: string;
  source: SyncSourceName;
  status: SyncRunStatus;
  watermarkDate?: string | null;
  rowsUpserted: number;
  errorCode?: string | null;
  startedAt: Date;
  finishedAt: Date;
}): Promise<void> {
  const { db } = await import('@/db');
  await db
    .insert(seoSyncRuns)
    .values({
      runId: entry.runId,
      source: entry.source,
      status: entry.status,
      watermarkDate: entry.watermarkDate ?? null,
      rowsUpserted: entry.rowsUpserted,
      errorCode: entry.errorCode ?? null,
      startedAt: entry.startedAt,
      finishedAt: entry.finishedAt,
    })
    .onConflictDoUpdate({
      target: [seoSyncRuns.runId],
      set: {
        status: entry.status,
        watermarkDate: entry.watermarkDate ?? null,
        rowsUpserted: entry.rowsUpserted,
        errorCode: entry.errorCode ?? null,
        finishedAt: entry.finishedAt,
      },
    });
}

export async function upsertSearchDailyRows(rows: readonly SearchDailyRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const { db } = await import('@/db');

  let upserted = 0;
  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await db
      .insert(seoSearchDaily)
      .values(
        chunk.map((row) => ({
          date: row.date,
          engine: row.engine,
          canonicalPath: row.canonicalPath,
          query: row.query,
          device: row.device,
          impressions: row.impressions,
          clicks: row.clicks,
          ctr: row.ctr,
          position: row.position,
        })),
      )
      .onConflictDoUpdate({
        target: [
          seoSearchDaily.date,
          seoSearchDaily.engine,
          seoSearchDaily.canonicalPath,
          seoSearchDaily.query,
          seoSearchDaily.device,
        ],
        set: {
          impressions: sql`excluded.impressions`,
          clicks: sql`excluded.clicks`,
          ctr: sql`excluded.ctr`,
          position: sql`excluded.position`,
        },
      });
    upserted += chunk.length;
  }
  return upserted;
}

export async function upsertIndexSnapshots(rows: readonly IndexSnapshotRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const { db } = await import('@/db');

  let upserted = 0;
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await db
      .insert(seoIndexSnapshots)
      .values(
        chunk.map((row) => ({
          checkedAt: new Date(row.checkedAt),
          engine: row.engine,
          canonicalPath: row.canonicalPath,
          verdict: row.verdict,
          excludedReason: row.excludedReason,
          canonicalDeclared: row.canonicalDeclared,
          canonicalSelected: row.canonicalSelected,
          lastCrawlAt: row.lastCrawlAt ? new Date(row.lastCrawlAt) : null,
        })),
      )
      .onConflictDoUpdate({
        target: [seoIndexSnapshots.checkedAt, seoIndexSnapshots.engine, seoIndexSnapshots.canonicalPath],
        set: {
          verdict: sql`excluded.verdict`,
          excludedReason: sql`excluded.excluded_reason`,
          canonicalDeclared: sql`excluded.canonical_declared`,
          canonicalSelected: sql`excluded.canonical_selected`,
          lastCrawlAt: sql`excluded.last_crawl_at`,
        },
      });
    upserted += chunk.length;
  }
  return upserted;
}

export async function upsertMetrikaDailyRows(rows: readonly MetrikaDailyRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const { db } = await import('@/db');

  let upserted = 0;
  const chunkSize = 250;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    await db
      .insert(seoMetrikaDaily)
      .values(
        chunk.map((row) => ({
          date: row.date,
          canonicalPath: row.canonicalPath,
          trafficSource: row.trafficSource,
          device: row.device,
          visits: row.visits,
          users: row.users,
          offerClickReaches: row.offerClickReaches,
          bounceRate: row.bounceRate,
        })),
      )
      .onConflictDoUpdate({
        target: [
          seoMetrikaDaily.date,
          seoMetrikaDaily.canonicalPath,
          seoMetrikaDaily.trafficSource,
          seoMetrikaDaily.device,
        ],
        set: {
          visits: sql`excluded.visits`,
          users: sql`excluded.users`,
          offerClickReaches: sql`excluded.offer_click_reaches`,
          bounceRate: sql`excluded.bounce_rate`,
        },
      });
    upserted += chunk.length;
  }
  return upserted;
}

export async function loadAffiliateDataFromDb(fromDate: string, toDate: string): Promise<{
  clicks: AttributionClickInput[];
  postbacks: AttributionPostbackInput[];
}> {
  const { db } = await import('@/db');
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T23:59:59.999Z`);

  const clickRows = await db
    .select({
      clickId: clickLogs.clickId,
      offerId: clickLogs.offerId,
      offerSlug: offers.slug,
      network: clickLogs.network,
      pageSlug: clickLogs.pageSlug,
      campaign: clickLogs.campaign,
      status: clickLogs.status,
      payoutRub: clickLogs.payoutRub,
      createdAt: clickLogs.createdAt,
      updatedAt: clickLogs.updatedAt,
    })
    .from(clickLogs)
    .leftJoin(offers, eq(clickLogs.offerId, offers.id))
    .where(and(gte(clickLogs.createdAt, start), lte(clickLogs.createdAt, end)));

  const clickIds = clickRows.map((row) => row.clickId);
  const conversionRows = clickIds.length === 0
    ? []
    : await db
        .select({
          leadId: leadgidConversions.leadId,
          goalId: leadgidConversions.goalId,
          network: leadgidConversions.network,
          clickId: leadgidConversions.clickId,
          status: leadgidConversions.status,
          payoutRub: leadgidConversions.payoutRub,
        })
        .from(leadgidConversions)
        .where(inArray(leadgidConversions.clickId, clickIds));

  return {
    clicks: clickRows.map((row) => ({
      clickId: row.clickId,
      offerId: row.offerId,
      offerSlug: row.offerSlug ?? undefined,
      network: row.network,
      pageSlug: row.pageSlug,
      campaign: row.campaign,
      status: row.status,
      payoutRub: Number(row.payoutRub),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    })),
    postbacks: conversionRows
      .filter((row): row is typeof row & { status: 'pending' | 'approved' | 'rejected' } => row.status !== 'clicked')
      .map((row) => ({
        leadId: row.leadId,
        goalId: row.goalId,
        network: row.network,
        clickId: row.clickId,
        status: row.status,
        payoutRub: Number(row.payoutRub),
      })),
  };
}
