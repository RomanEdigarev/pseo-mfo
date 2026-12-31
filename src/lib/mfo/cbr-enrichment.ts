import { inArray } from 'drizzle-orm';
import { cbrMfoRegistry } from '@/db/schema';
import { resolveEbsStatus } from '@/lib/cbr/check-mfo';
import { normalizeInn, toUnicodeDomain } from '@/lib/cbr/normalize';
import type { MfoStatus, MfoType } from '@/lib/cbr/parse-mfo-xlsx';
import { hasDatabaseUrl } from '@/lib/env';
import { getMfoEntityByInn, getPartnerMfoSlugByInn } from './directory-store';

export interface OfferCbrProfile {
  regNumber: string;
  mfoType: 'mfk' | 'mkk' | 'unknown';
  mfoTypeLabel: 'МФК' | 'МКК' | 'МФО';
  status: 'active' | 'excluded';
  registeredAt: string | null;
  tenureYears: number | null;
  tenureLabel: string | null;
  phone: string | null;
  officialDomain: string | null;
  cbrSyncedAt: string;
  ebsPhase: 'mandatory_active' | 'transition_countdown' | 'unknown';
  ebsBadge: string;
  dossierSlug?: string | null;
  complaintsIndexValue?: number | null;
  complaintsPeriodLabel?: string;
}

export interface CbrRegistryRowInput {
  regNumber: string;
  status: string;
  mfoType: string;
  inn?: string | null;
  officialDomains?: readonly string[] | null;
  phone?: string | null;
  registeredAt?: string | Date | null;
  syncedAt?: string | Date | null;
}

const PHONE_PLACEHOLDER_RE = /^(?:[-—–]+|нет|отсутствует|не\s+указан)$/iu;

function toIsoDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? null;
}

function getMoscowYmd(date: Date): { year: number; month: number; day: number } {
  const msk = new Date(date.getTime() + 3 * 3_600_000);
  return {
    year: msk.getUTCFullYear(),
    month: msk.getUTCMonth() + 1,
    day: msk.getUTCDate(),
  };
}

function pluralizeRussianYears(years: number): string {
  const mod100 = years % 100;
  const mod10 = years % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'лет';
  if (mod10 === 1) return 'год';
  if (mod10 >= 2 && mod10 <= 4) return 'года';
  return 'лет';
}

export function calculateRegistryTenure(
  registeredAtIso: string | null | undefined,
  referenceDate: Date = new Date(),
): { tenureYears: number; tenureLabel: string } | null {
  const iso = toIsoDate(registeredAtIso);
  if (!iso) return null;

  const [yStr, mStr, dStr] = iso.split('-');
  const regYear = Number(yStr);
  const regMonth = Number(mStr);
  const regDay = Number(dStr);
  if (!Number.isFinite(regYear) || !Number.isFinite(regMonth) || !Number.isFinite(regDay)) {
    return null;
  }

  const ref = getMoscowYmd(referenceDate);
  if (
    regYear > ref.year ||
    (regYear === ref.year && regMonth > ref.month) ||
    (regYear === ref.year && regMonth === ref.month && regDay > ref.day)
  ) {
    return null;
  }

  let years = ref.year - regYear;
  if (ref.month < regMonth || (ref.month === regMonth && ref.day < regDay)) {
    years -= 1;
  }

  if (years < 0) return null;
  if (years === 0) {
    return { tenureYears: 0, tenureLabel: 'в реестре менее года' };
  }

  return {
    tenureYears: years,
    tenureLabel: `в реестре ${years} ${pluralizeRussianYears(years)}`,
  };
}

function normalizeMfoType(raw: string): MfoType {
  if (raw === 'mfk' || raw === 'mkk') return raw;
  return 'unknown';
}

function mfoTypeToLabel(mfoType: MfoType): 'МФК' | 'МКК' | 'МФО' {
  if (mfoType === 'mfk') return 'МФК';
  if (mfoType === 'mkk') return 'МКК';
  return 'МФО';
}

function normalizeStatus(raw: string): MfoStatus {
  return raw === 'active' ? 'active' : 'excluded';
}

export function pickBestRegistryMatch<
  T extends Pick<CbrRegistryRowInput, 'status' | 'registeredAt' | 'regNumber'>,
>(rowsForInn: readonly T[]): T | null {
  if (rowsForInn.length === 0) return null;

  return [...rowsForInn].sort((a, b) => {
    const aActive = a.status === 'active' ? 1 : 0;
    const bActive = b.status === 'active' ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;

    const aDate = toIsoDate(a.registeredAt);
    const bDate = toIsoDate(b.registeredAt);
    if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
    if (aDate && !bDate) return -1;
    if (!aDate && bDate) return 1;

    return a.regNumber.localeCompare(b.regNumber);
  })[0] ?? null;
}

export function buildOfferCbrProfile(
  registryRow: CbrRegistryRowInput,
  referenceDate: Date = new Date(),
): OfferCbrProfile {
  const mfoType = normalizeMfoType(registryRow.mfoType);
  const status = normalizeStatus(registryRow.status);
  const registeredAt = toIsoDate(registryRow.registeredAt);
  const tenure = calculateRegistryTenure(registeredAt, referenceDate);

  const rawDomain = (registryRow.officialDomains ?? []).find(
    (d) => typeof d === 'string' && d.trim().length > 0,
  );
  const officialDomain = rawDomain ? toUnicodeDomain(rawDomain) || null : null;

  const trimmedPhone = registryRow.phone?.trim() ?? '';
  const phone =
    trimmedPhone.length > 0 && !PHONE_PLACEHOLDER_RE.test(trimmedPhone)
      ? trimmedPhone
      : null;

  const cbrSyncedAt =
    toIsoDate(registryRow.syncedAt) ??
    (() => {
      const msk = getMoscowYmd(referenceDate);
      return `${String(msk.year).padStart(4, '0')}-${String(msk.month).padStart(2, '0')}-${String(msk.day).padStart(2, '0')}`;
    })();

  const ebs = resolveEbsStatus(mfoType, referenceDate);
  const ebsPhase: OfferCbrProfile['ebsPhase'] =
    ebs.phase === 'mandatory_active'
      ? 'mandatory_active'
      : ebs.phase === 'transition_countdown'
        ? 'transition_countdown'
        : 'unknown';
  const normalizedInn = normalizeInn(registryRow.inn);
  const directoryEntity = normalizedInn ? getMfoEntityByInn(normalizedInn) : null;
  const dossierSlug = normalizedInn ? getPartnerMfoSlugByInn(normalizedInn) : null;

  return {
    regNumber: registryRow.regNumber.trim(),
    mfoType,
    mfoTypeLabel: mfoTypeToLabel(mfoType),
    status,
    registeredAt,
    tenureYears: tenure?.tenureYears ?? null,
    tenureLabel: tenure?.tenureLabel ?? null,
    phone,
    officialDomain,
    cbrSyncedAt,
    ebsPhase,
    ebsBadge: ebs.badge,
    ...(dossierSlug ? { dossierSlug } : {}),
    ...(directoryEntity
      ? {
          complaintsIndexValue: directoryEntity.complaints.indexValue,
          complaintsPeriodLabel: directoryEntity.complaints.periodLabel,
        }
      : {}),
  };
}

export async function loadCbrProfilesByInns(
  inns: readonly string[],
  referenceDate: Date = new Date(),
): Promise<Map<string, OfferCbrProfile>> {
  const result = new Map<string, OfferCbrProfile>();
  if (inns.length === 0 || !hasDatabaseUrl()) return result;

  const normalizedInns = [
    ...new Set(
      inns
        .map((raw) => normalizeInn(raw))
        .filter((inn): inn is string => inn !== null),
    ),
  ];
  if (normalizedInns.length === 0) return result;

  try {
    const { db } = await import('@/db');
    const rows = await db
      .select({
        regNumber: cbrMfoRegistry.regNumber,
        status: cbrMfoRegistry.status,
        mfoType: cbrMfoRegistry.mfoType,
        inn: cbrMfoRegistry.inn,
        officialDomains: cbrMfoRegistry.officialDomains,
        phone: cbrMfoRegistry.phone,
        registeredAt: cbrMfoRegistry.registeredAt,
        syncedAt: cbrMfoRegistry.syncedAt,
      })
      .from(cbrMfoRegistry)
      .where(inArray(cbrMfoRegistry.inn, normalizedInns));

    const grouped = new Map<string, typeof rows>();
    for (const row of rows) {
      const inn = normalizeInn(row.inn);
      if (!inn) continue;
      const bucket = grouped.get(inn) ?? [];
      bucket.push(row);
      grouped.set(inn, bucket);
    }

    for (const [inn, bucket] of grouped.entries()) {
      const best = pickBestRegistryMatch(bucket);
      if (best) {
        result.set(inn, buildOfferCbrProfile(best, referenceDate));
      }
    }
  } catch {
    // Graceful fallback during build or when CBR tables are unavailable
    return new Map();
  }

  return result;
}
