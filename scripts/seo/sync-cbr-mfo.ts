import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { cbrMfoRegistry, cbrRegistryEvents, cbrSyncRuns, cbrWarningList } from '../../src/db/schema';
import { parseBlacklistXmlBuffer } from '../../src/lib/cbr/parse-blacklist-xml';
import { parseMfoXlsxBuffer } from '../../src/lib/cbr/parse-mfo-xlsx';
import { computeMfoRegistryDiff, computeWarningListDiff } from '../../src/lib/cbr/registry-diff';
import { getAllMfoEntities } from '../../src/lib/mfo/directory-store';

export const CBR_MFO_XLSX_URL = 'https://cbr.ru/vfs/finmarkets/files/supervision/list_MFO.xlsx';
export const CBR_BLACKLIST_XML_URL = 'https://www.cbr.ru/ref/blacklist/BlackList.xml';
export const MIN_MFO_ROWS_THRESHOLD = 500;
export const MIN_BLACKLIST_ROWS_THRESHOLD = 1000;
const INSERT_BATCH_SIZE = 500;
const FETCH_TIMEOUT_MS = 60_000;

export interface SyncThresholdCheckResult {
  ok: boolean;
  reason?: string;
}

export function validateSyncThresholds(
  mfoRowsTotal: number,
  warningRowsTotal: number,
): SyncThresholdCheckResult {
  if (mfoRowsTotal < MIN_MFO_ROWS_THRESHOLD) {
    return {
      ok: false,
      reason: `MFO registry rows (${mfoRowsTotal}) below safety threshold (${MIN_MFO_ROWS_THRESHOLD})`,
    };
  }
  if (warningRowsTotal < MIN_BLACKLIST_ROWS_THRESHOLD) {
    return {
      ok: false,
      reason: `CBR warning list rows (${warningRowsTotal}) below safety threshold (${MIN_BLACKLIST_ROWS_THRESHOLD})`,
    };
  }
  return { ok: true };
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function loadFeedBytes(url: string, localPath?: string): Promise<Uint8Array> {
  if (localPath) {
    const fileBuf = await readFile(localPath);
    return new Uint8Array(fileBuf.buffer, fileBuf.byteOffset, fileBuf.byteLength);
  }
  const res = await fetch(url, {
    headers: {
      'user-agent': 'Opora-CBR-Registry-Sync/1.0 (+https://opora-dolg.ru)',
      accept: '*/*',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const ab = await res.arrayBuffer();
  return new Uint8Array(ab);
}

function parseCliArgs(argv: string[]): {
  dryRun: boolean;
  mfoFile?: string;
  blacklistFile?: string;
} {
  let dryRun = false;
  let mfoFile: string | undefined;
  let blacklistFile: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--mfo-file' && argv[i + 1]) {
      mfoFile = argv[i + 1];
      i += 1;
    } else if (arg === '--blacklist-file' && argv[i + 1]) {
      blacklistFile = argv[i + 1];
      i += 1;
    }
  }
  return { dryRun, mfoFile, blacklistFile };
}

async function recordFailedRun(
  source: 'mfo_registry' | 'warning_list' | 'cbr_all',
  startedAt: Date,
  errorMessage: string,
  rowsTotal = 0,
  checksum: string | null = null,
  closeClient = false,
) {
  let dbModule: typeof import('../../src/db') | null = null;
  try {
    dbModule = await import('../../src/db');
    await dbModule.db.insert(cbrSyncRuns).values({
      source,
      status: 'FAILED',
      rowsTotal,
      rowsActive: 0,
      rowsExcluded: 0,
      checksum,
      startedAt,
      finishedAt: new Date(),
      errorMessage: errorMessage.slice(0, 1000),
    });
  } catch (logErr) {
    console.error('[sync-cbr-mfo] Failed to persist FAILED run log:', logErr);
  } finally {
    if (closeClient && dbModule) {
      await dbModule.db.$client.end().catch(() => {});
    }
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const startedAt = new Date();

  let mfoBytes: Uint8Array;
  let blacklistBytes: Uint8Array;

  try {
    [mfoBytes, blacklistBytes] = await Promise.all([
      loadFeedBytes(CBR_MFO_XLSX_URL, args.mfoFile),
      loadFeedBytes(CBR_BLACKLIST_XML_URL, args.blacklistFile),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[sync-cbr-mfo] Feed download error: ${msg}`);
    if (!args.dryRun) {
      await recordFailedRun('cbr_all', startedAt, msg, 0, null, true);
    }
    process.exitCode = 1;
    return;
  }

  const mfoChecksum = sha256Hex(mfoBytes);
  const blacklistChecksum = sha256Hex(blacklistBytes);

  let parsedMfo;
  let parsedBlacklist;
  try {
    parsedMfo = await parseMfoXlsxBuffer(mfoBytes);
    parsedBlacklist = parseBlacklistXmlBuffer(blacklistBytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[sync-cbr-mfo] Feed parse error: ${msg}`);
    if (!args.dryRun) {
      await recordFailedRun('cbr_all', startedAt, msg, 0, null, true);
    }
    process.exitCode = 1;
    return;
  }

  const check = validateSyncThresholds(parsedMfo.rows.length, parsedBlacklist.rows.length);
  if (!check.ok) {
    console.error(`[sync-cbr-mfo] Guardrail triggered: ${check.reason}`);
    if (!args.dryRun) {
      await recordFailedRun(
        'cbr_all',
        startedAt,
        check.reason ?? 'Safety threshold violation',
        parsedMfo.rows.length + parsedBlacklist.rows.length,
        `${mfoChecksum.slice(0, 16)}:${blacklistChecksum.slice(0, 16)}`,
        true,
      );
    }
    process.exitCode = 1;
    return;
  }

  if (args.dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          mfo: {
            total: parsedMfo.rows.length,
            active: parsedMfo.activeCount,
            activeMfk: parsedMfo.activeMfkCount,
            activeMkk: parsedMfo.activeMkkCount,
            excluded: parsedMfo.excludedCount,
            sheets: parsedMfo.sheetsProcessed,
            checksum: mfoChecksum,
          },
          warningList: {
            total: parsedBlacklist.rows.length,
            liquidated: parsedBlacklist.liquidatedCount,
            encoding: parsedBlacklist.encoding,
            checksum: blacklistChecksum,
          },
        },
        null,
        2,
      ),
    );
    return;
  }

  const { db } = await import('../../src/db');
  const syncedAt = new Date();
  let detectedMfoEvents = 0;
  let detectedWarningEvents = 0;

  try {
    await db.transaction(async (tx) => {
      const [prevMfoRows, prevWarningRows] = await Promise.all([
        tx
          .select({
            regNumber: cbrMfoRegistry.regNumber,
            status: cbrMfoRegistry.status,
            mfoType: cbrMfoRegistry.mfoType,
            inn: cbrMfoRegistry.inn,
            fullName: cbrMfoRegistry.fullName,
            shortName: cbrMfoRegistry.shortName,
            registeredAt: cbrMfoRegistry.registeredAt,
            excludedAt: cbrMfoRegistry.excludedAt,
          })
          .from(cbrMfoRegistry),
        tx
          .select({
            externalId: cbrWarningList.externalId,
            name: cbrWarningList.name,
            inn: cbrWarningList.inn,
            signs: cbrWarningList.signs,
            region: cbrWarningList.region,
            isLiquidated: cbrWarningList.isLiquidated,
            addedAt: cbrWarningList.addedAt,
          })
          .from(cbrWarningList),
      ]);

      const mfoDiffEvents = computeMfoRegistryDiff(prevMfoRows, parsedMfo.rows);
      const warningDiffEvents = computeWarningListDiff(prevWarningRows, parsedBlacklist.rows);

      await tx.delete(cbrMfoRegistry);
      for (let i = 0; i < parsedMfo.rows.length; i += INSERT_BATCH_SIZE) {
        const chunk = parsedMfo.rows.slice(i, i + INSERT_BATCH_SIZE);
        await tx.insert(cbrMfoRegistry).values(
          chunk.map((row) => ({
            regNumber: row.regNumber,
            status: row.status,
            mfoType: row.mfoType,
            inn: row.inn,
            ogrn: row.ogrn,
            fullName: row.fullName,
            shortName: row.shortName,
            officialDomains: row.officialDomains,
            officialEtld1: row.officialEtld1,
            address: row.address,
            phone: row.phone,
            email: row.email,
            registeredAt: row.registeredAt,
            excludedAt: row.excludedAt,
            searchText: row.searchText,
            syncedAt,
          })),
        );
      }

      await tx.delete(cbrWarningList);
      for (let i = 0; i < parsedBlacklist.rows.length; i += INSERT_BATCH_SIZE) {
        const chunk = parsedBlacklist.rows.slice(i, i + INSERT_BATCH_SIZE);
        await tx.insert(cbrWarningList).values(
          chunk.map((row) => ({
            externalId: row.externalId,
            name: row.name,
            inn: row.inn,
            domains: row.domains,
            socialHandles: row.socialHandles,
            signs: row.signs,
            region: row.region,
            address: row.address,
            isLiquidated: row.isLiquidated,
            addedAt: row.addedAt,
            sourceUpdatedAt: row.sourceUpdatedAt,
            searchText: row.searchText,
            syncedAt,
          })),
        );
      }

      const finishedAt = new Date();
      const insertedRuns = await tx
        .insert(cbrSyncRuns)
        .values([
          {
            source: 'mfo_registry',
            status: 'SUCCESS',
            rowsTotal: parsedMfo.rows.length,
            rowsActive: parsedMfo.activeCount,
            rowsExcluded: parsedMfo.excludedCount,
            checksum: mfoChecksum,
            startedAt,
            finishedAt,
            errorMessage: null,
          },
          {
            source: 'warning_list',
            status: 'SUCCESS',
            rowsTotal: parsedBlacklist.rows.length,
            rowsActive: 0,
            rowsExcluded: parsedBlacklist.liquidatedCount,
            checksum: blacklistChecksum,
            startedAt,
            finishedAt,
            errorMessage: null,
          },
        ])
        .returning({ id: cbrSyncRuns.id, source: cbrSyncRuns.source });

      const mfoRunId = insertedRuns.find((r) => r.source === 'mfo_registry')?.id ?? null;
      const warningRunId = insertedRuns.find((r) => r.source === 'warning_list')?.id ?? null;

      const allDiffs = [...mfoDiffEvents, ...warningDiffEvents];
      if (allDiffs.length > 0) {
        const entities = getAllMfoEntities();
        const slugByReg = new Map<string, string>();
        const slugByInn = new Map<string, string>();
        for (const entity of entities) {
          if (entity.regNumber) slugByReg.set(entity.regNumber, entity.slug);
          if (entity.inn) slugByInn.set(entity.inn, entity.slug);
        }

        for (let i = 0; i < allDiffs.length; i += INSERT_BATCH_SIZE) {
          const chunk = allDiffs.slice(i, i + INSERT_BATCH_SIZE);
          await tx
            .insert(cbrRegistryEvents)
            .values(
              chunk.map((ev) => ({
                syncRunId: ev.source === 'mfo_registry' ? mfoRunId : warningRunId,
                source: ev.source,
                eventType: ev.eventType,
                entityKey: ev.entityKey,
                inn: ev.inn,
                entityName: ev.entityName,
                mfoSlug:
                  ev.source === 'mfo_registry'
                    ? (slugByReg.get(ev.entityKey) ?? (ev.inn ? slugByInn.get(ev.inn) ?? null : null))
                    : null,
                eventDate: ev.eventDate,
                payloadJson: ev.payloadJson,
                detectedAt: finishedAt,
              })),
            )
            .onConflictDoNothing();
        }
        detectedMfoEvents = mfoDiffEvents.length;
        detectedWarningEvents = warningDiffEvents.length;
      }
    });

    console.log(
      JSON.stringify(
        {
          status: 'SUCCESS',
          syncedAt: syncedAt.toISOString(),
          mfo: {
            total: parsedMfo.rows.length,
            active: parsedMfo.activeCount,
            activeMfk: parsedMfo.activeMfkCount,
            activeMkk: parsedMfo.activeMkkCount,
            excluded: parsedMfo.excludedCount,
            checksum: mfoChecksum.slice(0, 16),
            diffEventsDetected: detectedMfoEvents,
          },
          warningList: {
            total: parsedBlacklist.rows.length,
            liquidated: parsedBlacklist.liquidatedCount,
            checksum: blacklistChecksum.slice(0, 16),
            diffEventsDetected: detectedWarningEvents,
          },
        },
        null,
        2,
      ),
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[sync-cbr-mfo] DB transaction failed: ${msg}`);
    await recordFailedRun('cbr_all', startedAt, msg);
    process.exitCode = 1;
  } finally {
    await db.$client.end();
  }
}

const isEntrypoint =
  typeof process.argv[1] === 'string' && process.argv[1].endsWith('sync-cbr-mfo.ts');

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[sync-cbr-mfo] Unhandled error:', err);
    process.exitCode = 1;
  });
}
