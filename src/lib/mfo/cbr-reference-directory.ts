import { and, asc, eq, isNull, notInArray, or, sql } from 'drizzle-orm';
import { cbrMfoRegistry } from '@/db/schema';
import { normalizeInn } from '@/lib/cbr/normalize';
import { hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { buildOfferCbrProfile } from './cbr-enrichment';

export interface CbrReferenceMfoItem {
  regNumber: string;
  name: string;
  mfoTypeLabel: 'МФК' | 'МКК' | 'МФО';
  inn: string | null;
  registeredAt: string | null;
  tenureLabel: string | null;
  officialDomain: string | null;
  ebsBadge: string;
}

export interface CbrReferenceDirectoryData {
  totalActiveMfo: number;
  syncedAt: string | null;
  items: CbrReferenceMfoItem[];
}

export async function loadCbrReferenceDirectory({
  excludeInns = [],
  limit = 24,
  referenceDate = new Date(),
}: {
  excludeInns?: readonly string[];
  limit?: number;
  referenceDate?: Date;
} = {}): Promise<CbrReferenceDirectoryData | null> {
  if (!hasDatabaseUrl() || limit <= 0) return null;

  const normalizedExcluded = [
    ...new Set(
      excludeInns
        .map((inn) => normalizeInn(inn))
        .filter((inn): inn is string => inn !== null),
    ),
  ];

  try {
    const { db } = await import('@/db');

    const [stats] = await db
      .select({
        totalActiveMfo: sql<number>`count(*)::int`,
        maxSyncedAt: sql<Date | string | null>`max(${cbrMfoRegistry.syncedAt})`,
      })
      .from(cbrMfoRegistry)
      .where(eq(cbrMfoRegistry.status, 'active'));

    const totalActiveMfo = Number(stats?.totalActiveMfo ?? 0);
    if (totalActiveMfo === 0) return null;

    const whereClause =
      normalizedExcluded.length > 0
        ? and(
            eq(cbrMfoRegistry.status, 'active'),
            or(
              isNull(cbrMfoRegistry.inn),
              notInArray(cbrMfoRegistry.inn, normalizedExcluded),
            ),
          )
        : eq(cbrMfoRegistry.status, 'active');

    const rows = await db
      .select({
        regNumber: cbrMfoRegistry.regNumber,
        status: cbrMfoRegistry.status,
        mfoType: cbrMfoRegistry.mfoType,
        inn: cbrMfoRegistry.inn,
        shortName: cbrMfoRegistry.shortName,
        fullName: cbrMfoRegistry.fullName,
        officialDomains: cbrMfoRegistry.officialDomains,
        phone: cbrMfoRegistry.phone,
        registeredAt: cbrMfoRegistry.registeredAt,
        syncedAt: cbrMfoRegistry.syncedAt,
      })
      .from(cbrMfoRegistry)
      .where(whereClause)
      .orderBy(sql`${cbrMfoRegistry.registeredAt} ASC NULLS LAST`, asc(cbrMfoRegistry.id))
      .limit(limit + 12);

    const items: CbrReferenceMfoItem[] = [];
    for (const row of rows) {
      if (items.length >= limit) break;
      const displayName = (row.shortName?.trim() || row.fullName.trim()).trim();
      if (!displayName) continue;
      if (isBlockedBrandText(displayName) || isBlockedBrandText(row.fullName)) {
        continue;
      }

      const profile = buildOfferCbrProfile(row, referenceDate);
      if (profile.officialDomain && isBlockedBrandText(profile.officialDomain)) {
        continue;
      }

      items.push({
        regNumber: profile.regNumber,
        name: displayName,
        mfoTypeLabel: profile.mfoTypeLabel,
        inn: row.inn ?? null,
        registeredAt: profile.registeredAt,
        tenureLabel: profile.tenureLabel,
        officialDomain: profile.officialDomain,
        ebsBadge: profile.ebsBadge,
      });
    }

    if (items.length === 0) return null;

    const rawSynced = stats?.maxSyncedAt;
    const syncedAt =
      rawSynced instanceof Date
        ? rawSynced.toISOString().slice(0, 10)
        : typeof rawSynced === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawSynced)
          ? rawSynced.slice(0, 10)
          : null;

    return {
      totalActiveMfo,
      syncedAt,
      items,
    };
  } catch {
    return null;
  }
}
