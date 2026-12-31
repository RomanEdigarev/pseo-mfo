import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { normalizeInn } from '@/lib/cbr/normalize';
import { getMfoDirMaxWave } from '@/lib/env';
import {
  computeEntityIndexable,
  computeMarketMedianAgeYears,
  sortEntitiesForDirectory,
} from './directory-utils';
import type { MfoEntity, MfoSearchIndexItem, MfoSliceKey } from './types';

interface DirectoryCache {
  entitiesMtimeMs: number | null;
  searchIndexMtimeMs: number | null;
  entities: MfoEntity[];
  searchIndex: MfoSearchIndexItem[];
  bySlug: Map<string, MfoEntity>;
  byInn: Map<string, MfoEntity>;
  byOgrn: Map<string, MfoEntity>;
  marketMedianAgeYears: number;
  lastVerifiedAt: string;
}

let cache: DirectoryCache | null = null;

function resolveDataFile(filename: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'data', filename),
    path.resolve(process.cwd(), '..', '..', 'data', filename),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function readFileMtimeMs(filePath: string | null): number | null {
  if (!filePath) return null;
  try {
    return statSync(filePath).mtimeMs;
  } catch {
    return null;
  }
}

function loadRawEntities(filePath: string | null): MfoEntity[] {
  if (!filePath) return [];
  try {
    const raw = readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MfoEntity[]) : [];
  } catch {
    return [];
  }
}

function loadRawSearchIndex(
  filePath: string | null,
  fallbackEntities: readonly MfoEntity[],
): MfoSearchIndexItem[] {
  if (filePath) {
    try {
      const raw = readFileSync(filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as MfoSearchIndexItem[];
      }
    } catch {
      // Fallback below
    }
  }
  return fallbackEntities.map((e) => ({
    slug: e.slug,
    brandName: e.brandName,
    legalName: e.legalName,
    inn: e.inn,
    ogrn: e.ogrn,
    regNumber: e.regNumber,
    type: e.type,
    status: e.status,
    tier: e.complaints.tier,
    isPartner: e.commercial.isPartner,
    indexable: e.indexable,
    marketAgeYears: e.marketAgeYears,
    region: e.region,
  }));
}

function ensureCache(): DirectoryCache {
  const entitiesPath = resolveDataFile('mfo-entities.json');
  const searchIndexPath = resolveDataFile('mfo-search-index.json');
  const entitiesMtimeMs = readFileMtimeMs(entitiesPath);
  const searchIndexMtimeMs = readFileMtimeMs(searchIndexPath);

  if (
    cache &&
    cache.entitiesMtimeMs === entitiesMtimeMs &&
    cache.searchIndexMtimeMs === searchIndexMtimeMs
  ) {
    return cache;
  }

  const entities = sortEntitiesForDirectory(loadRawEntities(entitiesPath));
  const searchIndex = loadRawSearchIndex(searchIndexPath, entities);
  const bySlug = new Map<string, MfoEntity>();
  const byInn = new Map<string, MfoEntity>();
  const byOgrn = new Map<string, MfoEntity>();

  for (const entity of entities) {
    bySlug.set(entity.slug, entity);
    if (entity.ogrn) {
      byOgrn.set(entity.ogrn, entity);
    }
    const normInn = normalizeInn(entity.inn);
    if (normInn) {
      const prev = byInn.get(normInn);
      if (!prev || (prev.status !== 'active' && entity.status === 'active')) {
        byInn.set(normInn, entity);
      }
    }
  }

  const marketMedianAgeYears = computeMarketMedianAgeYears(entities);
  const lastVerifiedAt = entities[0]?.lastVerifiedAt ?? '2026-12-30';

  cache = {
    entitiesMtimeMs,
    searchIndexMtimeMs,
    entities,
    searchIndex,
    bySlug,
    byInn,
    byOgrn,
    marketMedianAgeYears,
    lastVerifiedAt,
  };
  return cache;
}

export function invalidateMfoDirectoryCache(): void {
  cache = null;
}

function applyDynamicIndexability(entity: MfoEntity): MfoEntity {
  const maxWave = getMfoDirMaxWave();
  const indexable = computeEntityIndexable(entity, maxWave);
  if (entity.indexable === indexable) return entity;
  return { ...entity, indexable };
}

export function getAllMfoEntities(): MfoEntity[] {
  const maxWave = getMfoDirMaxWave();
  return ensureCache().entities.map((e) => {
    const indexable = computeEntityIndexable(e, maxWave);
    return e.indexable === indexable ? e : { ...e, indexable };
  });
}

export function getIndexableMfoEntities(): MfoEntity[] {
  const maxWave = getMfoDirMaxWave();
  return ensureCache()
    .entities.filter((e) => computeEntityIndexable(e, maxWave))
    .map((e) => (e.indexable ? e : { ...e, indexable: true }));
}

export function getStaticMfoParamSlugs(): string[] {
  return ensureCache()
    .entities.filter((e) => e.wave <= 2)
    .map((e) => e.slug);
}

export function getMfoEntityBySlug(slug: string): MfoEntity | null {
  const found = ensureCache().bySlug.get(slug);
  return found ? applyDynamicIndexability(found) : null;
}

export function getMfoEntityByInn(inn: string): MfoEntity | null {
  const norm = normalizeInn(inn);
  if (!norm) return null;
  const found = ensureCache().byInn.get(norm);
  return found ? applyDynamicIndexability(found) : null;
}

export function getPartnerMfoSlugByInn(inn: string): string | null {
  const found = getMfoEntityByInn(inn);
  if (!found || found.status !== 'active') return null;
  return found.slug;
}

export function getMfoMarketMedianAgeYears(): number {
  return ensureCache().marketMedianAgeYears;
}

export function getMfoDirectoryLastVerifiedAt(): string {
  return ensureCache().lastVerifiedAt;
}

export interface MfoDirectoryStats {
  totalEntities: number;
  activeTotal: number;
  activeMfk: number;
  activeMkk: number;
  indexableTotal: number;
  excludedOrBlacklist: number;
  marketMedianAgeYears: number;
  lastVerifiedAt: string;
}

export function getMfoDirectoryStats(): MfoDirectoryStats {
  const c = ensureCache();
  const maxWave = getMfoDirMaxWave();
  let activeTotal = 0;
  let activeMfk = 0;
  let activeMkk = 0;
  let indexableTotal = 0;

  for (const e of c.entities) {
    if (e.status === 'active') {
      activeTotal += 1;
      if (e.type === 'MFK') activeMfk += 1;
      else activeMkk += 1;
    }
    if (computeEntityIndexable(e, maxWave)) {
      indexableTotal += 1;
    }
  }

  return {
    totalEntities: c.entities.length,
    activeTotal,
    activeMfk,
    activeMkk,
    indexableTotal,
    excludedOrBlacklist: c.entities.length - activeTotal,
    marketMedianAgeYears: c.marketMedianAgeYears,
    lastVerifiedAt: c.lastVerifiedAt,
  };
}

export function getMfoEntitiesForSlice(slice: MfoSliceKey): MfoEntity[] {
  const indexable = getIndexableMfoEntities();
  switch (slice) {
    case 'mfk':
      return indexable.filter((e) => e.type === 'MFK');
    case 'mkk':
      return indexable.filter((e) => e.type === 'MKK');
    case 'bez-zhalob':
      return indexable.filter(
        (e) => e.complaints.tier === 'unranked' || e.complaints.tier === 'green',
      );
    case 's-ebs':
      return indexable.filter((e) => e.regulation.ebsRequiredNow);
  }
}

export function getRelatedMfoEntities(entity: MfoEntity, limit = 6): MfoEntity[] {
  const candidates = getIndexableMfoEntities().filter((e) => e.slug !== entity.slug);
  if (candidates.length === 0) return [];

  const picked: MfoEntity[] = [];
  const seen = new Set<string>();

  // 1. Same SRO or same region (deterministic order)
  const sameContext = candidates
    .filter(
      (c) =>
        (entity.sroName && c.sroName === entity.sroName) ||
        (entity.region && c.region === entity.region),
    )
    .sort(
      (a, b) =>
        Number(b.commercial.isPartner) - Number(a.commercial.isPartner) ||
        Number(b.type === entity.type) - Number(a.type === entity.type) ||
        (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) ||
        a.slug.localeCompare(b.slug),
    );

  for (const item of sameContext) {
    if (picked.length >= limit) break;
    picked.push(item);
    seen.add(item.slug);
  }

  // 2. Deterministic fallback: same MFO type, closest age
  if (picked.length < limit) {
    const rest = candidates
      .filter((c) => !seen.has(c.slug))
      .sort(
        (a, b) =>
          Number(b.type === entity.type) - Number(a.type === entity.type) ||
          Number(b.commercial.isPartner) - Number(a.commercial.isPartner) ||
          (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) ||
          a.slug.localeCompare(b.slug),
      );

    for (const item of rest) {
      if (picked.length >= limit) break;
      picked.push(item);
      seen.add(item.slug);
    }
  }

  return picked;
}

export function searchMfoDirectory(rawQuery: string, limit = 25): MfoSearchIndexItem[] {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2) return [];

  const lower = trimmed.toLowerCase().replace(/ё/gu, 'е');
  const digitsOnly = trimmed.replace(/\D+/g, '');
  const isDigitsQuery = digitsOnly.length >= 4 && digitsOnly.length === trimmed.replace(/[\s-]+/g, '').length;

  const index = ensureCache().searchIndex;
  const scored: Array<{ item: MfoSearchIndexItem; score: number }> = [];

  for (const item of index) {
    let score = 0;

    if (isDigitsQuery) {
      if (item.inn === digitsOnly || item.ogrn === digitsOnly || item.regNumber === digitsOnly) {
        score = 100;
      } else if (
        item.inn.startsWith(digitsOnly) ||
        item.ogrn.startsWith(digitsOnly) ||
        item.regNumber.startsWith(digitsOnly)
      ) {
        score = 70;
      } else if (
        item.inn.includes(digitsOnly) ||
        item.ogrn.includes(digitsOnly) ||
        item.regNumber.includes(digitsOnly)
      ) {
        score = 40;
      }
    } else {
      const brand = (item.brandName ?? '').toLowerCase().replace(/ё/gu, 'е');
      const legal = item.legalName.toLowerCase().replace(/ё/gu, 'е');
      const slug = item.slug.toLowerCase();

      if (brand === lower || slug === lower) {
        score = 100;
      } else if (brand.startsWith(lower) || slug.startsWith(lower)) {
        score = 80;
      } else if (brand.includes(lower)) {
        score = 65;
      } else if (legal.includes(lower)) {
        score = 45;
      } else if (
        digitsOnly.length >= 4 &&
        (item.inn.includes(digitsOnly) || item.ogrn.includes(digitsOnly) || item.regNumber.includes(digitsOnly))
      ) {
        score = 50;
      }
    }

    if (score > 0) {
      if (item.status === 'active') score += 12;
      if (item.isPartner) score += 8;
      if (item.indexable) score += 4;
      scored.push({ item, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.item.slug.localeCompare(b.item.slug))
    .slice(0, limit)
    .map((s) => s.item);
}
