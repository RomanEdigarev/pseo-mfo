import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { and, desc, eq } from 'drizzle-orm';
import { offers } from '../src/db/schema';
import { resolveEbsStatus } from '../src/lib/cbr/check-mfo';
import {
  normalizeInn,
  normalizeOgrn,
  normalizeRegNumber,
  toUnicodeDomain,
} from '../src/lib/cbr/normalize';
import { parseBlacklistXmlBuffer, type ParsedWarningListRow } from '../src/lib/cbr/parse-blacklist-xml';
import { parseMfoXlsxBuffer, type ParsedMfoRegistryRow } from '../src/lib/cbr/parse-mfo-xlsx';
import { getMfoDirMaxWave, hasDatabaseUrl } from '../src/lib/env';
import { isBlockedBrandText } from '../src/lib/firewall-guard';
import { getCbrComplaintsDataset, complaintsReport } from '../src/lib/mfo/cbr-complaints';
import {
  assignWavesAndIndexability,
  calculateMfoQualityScore,
  classifyComplaintsTier,
  computeMarketAgeYears,
  computeMarketMedianAgeYears,
  extractRegionFromLegalAddress,
  resolveMfoSlug,
  sortEntitiesForDirectory,
  toSearchIndexItem,
} from '../src/lib/mfo/directory-utils';
import {
  FALLBACK_PARTNER_MFO_RECORDS,
  type PartnerMfoDirectoryRecord,
} from '../src/lib/mfo/partner-directory-catalog';
import type { MfoEntity, MfoStatus, MfoType } from '../src/lib/mfo/types';

const CBR_MFO_XLSX_URL = 'https://cbr.ru/vfs/finmarkets/files/supervision/list_MFO.xlsx';
const CBR_BLACKLIST_XML_URL = 'https://www.cbr.ru/ref/blacklist/BlackList.xml';
const CBR_RANKINGS_URL = 'https://www.cbr.ru/microfinance/rankings_mfo/';
const FETCH_TIMEOUT_MS = 45_000;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SLUG_MAP_PATH = path.join(DATA_DIR, 'mfo-slug-map.json');
const ENTITIES_PATH = path.join(DATA_DIR, 'mfo-entities.json');
const SEARCH_INDEX_PATH = path.join(DATA_DIR, 'mfo-search-index.json');

const MAX_OVERPAYMENT_RULE =
  'Не более 0,8% в день; предел всех начислений — 100% от суммы займа (до 2x с основным долгом с 01.04.2026 по 353-ФЗ / 545-ФЗ)';

interface ComplaintEntry {
  ogrn: string | null;
  inn: string | null;
  indexValue: number | null;
  rankPosition: number | null;
  periodLabel: string;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/&#8470;/g, '№')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function parseCbrRankingsHtml(html: string): ComplaintEntry[] {
  const entries: ComplaintEntry[] = [];
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];

  for (const table of tables) {
    const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
    for (const row of rows) {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
        decodeHtmlEntities(m[1] ?? ''),
      );
      if (cells.length < 5) continue;

      const rankNum = Number.parseInt((cells[0] ?? '').replace(/\D+/g, ''), 10);
      const inn = normalizeInn(cells[2] ?? null);
      const ogrn = normalizeOgrn(cells[3] ?? null);
      const rawIndicator = (cells[4] ?? '').replace(/\s+/g, '').replace(',', '.');
      const indicator = Number.parseFloat(rawIndicator);

      if ((!inn && !ogrn) || !Number.isFinite(indicator)) continue;

      entries.push({
        ogrn,
        inn,
        indexValue: indicator,
        rankPosition: Number.isFinite(rankNum) && rankNum > 0 ? rankNum : null,
        periodLabel: String(complaintsReport.year),
      });
    }
  }

  return entries;
}

async function fetchBytes(url: string, localPath?: string): Promise<Uint8Array> {
  if (localPath) {
    const buf = await readFile(localPath);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const res = await fetch(url, {
    headers: {
      'user-agent': 'Opora-MFO-Directory-Builder/1.0 (+https://opora-dolg.ru)',
      accept: '*/*',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function fetchComplaintsLive(): Promise<{ entries: ComplaintEntry[]; warning: string | null }> {
  try {
    const bytes = await fetchBytes(CBR_RANKINGS_URL);
    const html = new TextDecoder('utf-8').decode(bytes);
    const live = parseCbrRankingsHtml(html);
    if (live.length > 0) {
      return { entries: live, warning: null };
    }
    return {
      entries: [],
      warning: 'Live CBR rankings_mfo HTML returned 0 table rows; falling back to local cbr-complaints.ts',
    };
  } catch (err) {
    return {
      entries: [],
      warning: `Could not fetch live CBR rankings_mfo (${err instanceof Error ? err.message : String(err)}); using local cbr-complaints.ts`,
    };
  }
}

async function loadExistingSlugMap(): Promise<Record<string, string>> {
  try {
    const raw = await readFile(SLUG_MAP_PATH, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'string' && val.trim().length > 0) {
        out[key] = val.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

async function loadPartnerMfoRecords(): Promise<{
  records: PartnerMfoDirectoryRecord[];
  source: 'postgres' | 'fallback_catalog';
}> {
  if (hasDatabaseUrl()) {
    try {
      const { db } = await import('../src/db');
      try {
        const rows = await db
          .select()
          .from(offers)
          .where(and(eq(offers.category, 'mfo'), eq(offers.isActive, true)))
          .orderBy(desc(offers.priorityWeight), desc(offers.epcRub), offers.id);

        if (rows.length > 0) {
          const fallbackBySlug = new Map(
            FALLBACK_PARTNER_MFO_RECORDS.map((r) => [r.offerSlug, r.preferredSlug]),
          );
          const records: PartnerMfoDirectoryRecord[] = rows.map((row) => ({
            offerId: String(row.id),
            offerSlug: row.slug,
            preferredSlug:
              fallbackBySlug.get(row.slug) ??
              row.slug.replace(/-mfo$/, '').replace(/-nerezidentam$/, ''),
            brandName: row.title,
            inn: normalizeInn(row.inn) ?? row.inn,
            regNumber: normalizeRegNumber(row.cbrRegistryNumber),
            minAmount: row.minAmountRub,
            maxAmount: row.maxAmountRub,
            pskRange: row.pskText.replace(/^ПСК\s*/i, ''),
            rateFrom: row.isZeroPercentFirstLoan ? 0 : Number(row.dailyRatePct) || 0.8,
            erid: row.erid,
          }));
          return { records, source: 'postgres' };
        }
      } finally {
        await db.$client.end().catch(() => {});
      }
    } catch {
      // Fall back to checked-in public metadata catalog when DB is unreachable locally
    }
  }

  return { records: [...FALLBACK_PARTNER_MFO_RECORDS], source: 'fallback_catalog' };
}

function parseCliArgs(argv: readonly string[]): {
  mfoFile?: string;
  blacklistFile?: string;
} {
  let mfoFile: string | undefined;
  let blacklistFile: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mfo-file' && argv[i + 1]) {
      mfoFile = argv[i + 1];
      i += 1;
    } else if (arg === '--blacklist-file' && argv[i + 1]) {
      blacklistFile = argv[i + 1];
      i += 1;
    }
  }
  return { mfoFile, blacklistFile };
}

function normalizeWebsiteUrl(domains: readonly string[]): string | null {
  const first = domains.find((d) => d.trim().length > 0);
  if (!first) return null;
  const unicode = toUnicodeDomain(first);
  if (!unicode || !unicode.includes('.')) return null;
  return `https://${unicode}`;
}

function resolveEntityType(row: ParsedMfoRegistryRow): MfoType {
  if (row.mfoType === 'mfk') return 'MFK';
  if (row.mfoType === 'mkk') return 'MKK';
  if (/микрофинансов.*компан|(?:^|\s)мфк(?:\s|$)/iu.test(`${row.fullName} ${row.shortName ?? ''}`)) {
    return 'MFK';
  }
  return 'MKK';
}

function isEntityFirewallSafe(fields: Array<string | null | undefined>): boolean {
  return !fields.some((val) => typeof val === 'string' && val.length > 0 && isBlockedBrandText(val));
}

async function main() {
  loadEnvConfig(process.cwd());
  const args = parseCliArgs(process.argv.slice(2));
  const now = new Date();
  const todayIso = new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
  const maxWave = getMfoDirMaxWave();
  const warnings: string[] = [];

  const [mfoBytes, blacklistBytes, complaintsLive, partnerInfo, existingSlugMap] = await Promise.all([
    fetchBytes(CBR_MFO_XLSX_URL, args.mfoFile),
    fetchBytes(CBR_BLACKLIST_XML_URL, args.blacklistFile),
    fetchComplaintsLive(),
    loadPartnerMfoRecords(),
    loadExistingSlugMap(),
  ]);

  if (complaintsLive.warning) warnings.push(complaintsLive.warning);

  const parsedMfo = await parseMfoXlsxBuffer(mfoBytes);
  const parsedBlacklist = parseBlacklistXmlBuffer(blacklistBytes);

  // Warning for missing SRO column in official CBR list_MFO.xlsx (transparent audit)
  warnings.push(
    'Source list_MFO.xlsx does not publish SRO column (СРО) -> sroName is set to null safely for CBR registry records.',
  );

  // Index complaints by OGRN (primary) and INN (fallback)
  const complaintsByOgrn = new Map<string, ComplaintEntry>();
  const complaintsByInn = new Map<string, ComplaintEntry>();

  for (const entry of complaintsLive.entries) {
    if (entry.ogrn && !complaintsByOgrn.has(entry.ogrn)) {
      complaintsByOgrn.set(entry.ogrn, entry);
    }
    if (entry.inn && !complaintsByInn.has(entry.inn)) {
      complaintsByInn.set(entry.inn, entry);
    }
  }
  for (const local of getCbrComplaintsDataset()) {
    const inn = normalizeInn(local.inn);
    if (inn && !complaintsByInn.has(inn) && local.complaintsPer100k !== null) {
      complaintsByInn.set(inn, {
        ogrn: null,
        inn,
        indexValue: local.complaintsPer100k,
        rankPosition: null,
        periodLabel: String(local.reportYear),
      });
    }
  }

  // Index BlackList by INN and domain
  const blacklistByInn = new Map<string, ParsedWarningListRow>();
  const blacklistByDomain = new Map<string, ParsedWarningListRow>();
  for (const bl of parsedBlacklist.rows) {
    if (bl.inn && !blacklistByInn.has(bl.inn)) {
      blacklistByInn.set(bl.inn, bl);
    }
    for (const domain of bl.domains) {
      if (!blacklistByDomain.has(domain)) {
        blacklistByDomain.set(domain, bl);
      }
    }
  }

  // Index partner offers by INN (primary) and regNumber (fallback), preserving all co-branded offers on the same legal entity
  const partnersByInn = new Map<string, PartnerMfoDirectoryRecord[]>();
  const partnersByReg = new Map<string, PartnerMfoDirectoryRecord[]>();
  let duplicatePartnerInns = 0;
  for (const partner of partnerInfo.records) {
    const inn = normalizeInn(partner.inn);
    if (inn) {
      const list = partnersByInn.get(inn) ?? [];
      if (list.length > 0) duplicatePartnerInns += 1;
      if (!list.some((existing) => existing.offerId === partner.offerId)) {
        list.push(partner);
      }
      partnersByInn.set(inn, list);
    }
    const reg = normalizeRegNumber(partner.regNumber);
    if (reg) {
      const list = partnersByReg.get(reg) ?? [];
      if (!list.some((existing) => existing.offerId === partner.offerId)) {
        list.push(partner);
      }
      partnersByReg.set(reg, list);
    }
  }

  // Deduplicate CBR registry rows by primary key OGRN (fallback INN, then regNumber),
  // strictly preferring active over excluded and earliest registration date among actives.
  const dedupedRegistry = new Map<string, ParsedMfoRegistryRow>();
  let skippedNoIdentifier = 0;

  for (const row of parsedMfo.rows) {
    const ogrn = normalizeOgrn(row.ogrn);
    const inn = normalizeInn(row.inn);
    const key = ogrn ?? (inn ? `inn:${inn}` : row.regNumber ? `reg:${row.regNumber}` : null);
    if (!key) {
      skippedNoIdentifier += 1;
      continue;
    }

    const prev = dedupedRegistry.get(key);
    if (!prev) {
      dedupedRegistry.set(key, row);
      continue;
    }
    if (prev.status !== 'active' && row.status === 'active') {
      dedupedRegistry.set(key, row);
    } else if (prev.status === row.status) {
      const prevDate = prev.registeredAt ?? '9999-99-99';
      const curDate = row.registeredAt ?? '9999-99-99';
      if (curDate < prevDate) {
        dedupedRegistry.set(key, row);
      }
    }
  }

  const nextSlugMap: Record<string, string> = { ...existingSlugMap };
  const usedSlugs = new Set<string>(Object.values(existingSlugMap));
  const entities: MfoEntity[] = [];

  let firewallExcluded = 0;
  let slugCollisions = 0;
  const matchedPartnerOfferIds = new Set<string>();
  let matchedComplaintsCount = 0;
  let matchedBlacklistCount = 0;

  // Stable deterministic ordering before slug resolution so brand-new collisions never fluctuate
  const sortedRegistryEntries = [...dedupedRegistry.entries()].sort(([a], [b]) => a.localeCompare(b));

  for (const [primaryKey, row] of sortedRegistryEntries) {
    const ogrn = normalizeOgrn(row.ogrn) ?? '';
    const inn = normalizeInn(row.inn) ?? '';
    const regNumber = normalizeRegNumber(row.regNumber) ?? row.regNumber;
    const website = normalizeWebsiteUrl(row.officialDomains);

    const matchedPartners: PartnerMfoDirectoryRecord[] = [];
    const seenPartnerIds = new Set<string>();
    for (const candidate of [
      ...(inn ? partnersByInn.get(inn) ?? [] : []),
      ...(regNumber ? partnersByReg.get(regNumber) ?? [] : []),
    ]) {
      if (!seenPartnerIds.has(candidate.offerId)) {
        seenPartnerIds.add(candidate.offerId);
        matchedPartners.push(candidate);
      }
    }

    const partner = matchedPartners[0] ?? null;
    const distinctBrandNames = [
      ...new Set(matchedPartners.map((p) => p.brandName.trim()).filter(Boolean)),
    ];
    const brandName = distinctBrandNames.length > 0 ? distinctBrandNames.join(' / ') : null;
    const legalName = row.fullName.trim();
    const shortName = row.shortName?.trim() || null;

    if (
      !isEntityFirewallSafe([
        legalName,
        shortName,
        brandName,
        website,
        ...matchedPartners.map((p) => p.preferredSlug),
      ])
    ) {
      firewallExcluded += 1;
      continue;
    }

    const complaint =
      (ogrn ? complaintsByOgrn.get(ogrn) : undefined) ??
      (inn ? complaintsByInn.get(inn) : undefined) ??
      null;
    if (complaint && complaint.indexValue !== null) {
      matchedComplaintsCount += 1;
    }

    const blHit =
      (inn ? blacklistByInn.get(inn) : undefined) ??
      row.officialDomains.map((d) => blacklistByDomain.get(d)).find(Boolean) ??
      null;
    const inBlacklist = Boolean(blHit);
    if (inBlacklist) matchedBlacklistCount += 1;

    const status: MfoStatus =
      row.status === 'active'
        ? inBlacklist
          ? 'blacklist'
          : 'active'
        : inBlacklist
          ? 'blacklist'
          : 'excluded';

    const type = resolveEntityType(row);
    const ebs = resolveEbsStatus(type === 'MFK' ? 'mfk' : 'mkk', now);
    const ebsRequiredNow = ebs.phase === 'mandatory_active';
    const ebsDeadline =
      type === 'MFK'
        ? 'Уже действует (МФК)'
        : ebsRequiredNow
          ? 'Уже действует (МКК с 1 марта 2027 года)'
          : 'С 1 марта 2027 года (МКК)';

    const region = extractRegionFromLegalAddress(row.address);
    const marketAgeYears = computeMarketAgeYears(row.registeredAt, now);

    const qualityScore = calculateMfoQualityScore({
      ogrn: ogrn || null,
      inn: inn || null,
      regNumber: regNumber || null,
      registeredAt: row.registeredAt,
      type,
      website,
      sroName: null,
      legalAddress: row.address,
    });

    const slugKey = ogrn || primaryKey;
    const { slug, collided } = resolveMfoSlug({
      key: slugKey,
      inn,
      ogrn: ogrn || regNumber,
      brandName,
      legalName,
      preferredSlug: partner?.preferredSlug ?? null,
      existingMap: existingSlugMap,
      usedSlugs,
    });

    if (collided) slugCollisions += 1;
    if (!isEntityFirewallSafe([slug])) {
      firewallExcluded += 1;
      continue;
    }
    if (!nextSlugMap[slugKey]) {
      nextSlugMap[slugKey] = slug;
    }

    const isPartnerActive = Boolean(partner && status === 'active');
    if (isPartnerActive) {
      for (const matched of matchedPartners) {
        matchedPartnerOfferIds.add(matched.offerId);
      }
    }

    const additionalOffers =
      isPartnerActive && matchedPartners.length > 1
        ? matchedPartners.slice(1).map((extra) => ({
            offerId: extra.offerId,
            offerSlug: extra.offerSlug,
            brandName: extra.brandName,
            minAmount: extra.minAmount,
            maxAmount: extra.maxAmount,
            pskRange: extra.pskRange,
            rateFrom: extra.rateFrom,
            erid: extra.erid,
          }))
        : undefined;

    entities.push({
      ogrn: ogrn || primaryKey,
      inn,
      slug,
      wave: 3,
      indexable: false,
      qualityScore,
      regNumber,
      legalName,
      shortName,
      brandName,
      type,
      status,
      registeredAt: row.registeredAt,
      marketAgeYears,
      excludedAt: row.excludedAt,
      website,
      sroName: null,
      region,
      legalAddress: row.address,
      complaints: {
        indexValue: complaint?.indexValue ?? null,
        tier: classifyComplaintsTier(complaint?.indexValue ?? null),
        rankPosition: complaint?.rankPosition ?? null,
        periodLabel: complaint?.periodLabel ?? String(complaintsReport.year),
      },
      regulation: {
        ebsRequiredNow,
        ebsDeadline,
        inBlacklist,
        maxOverpaymentRule: MAX_OVERPAYMENT_RULE,
      },
      commercial: isPartnerActive && partner
        ? {
            isPartner: true,
            offerId: partner.offerId,
            offerSlug: partner.offerSlug,
            minAmount: partner.minAmount,
            maxAmount: partner.maxAmount,
            pskRange: partner.pskRange,
            rateFrom: partner.rateFrom,
            erid: partner.erid,
            ...(additionalOffers ? { additionalOffers } : {}),
          }
        : {
            isPartner: false,
            offerId: null,
            offerSlug: null,
            minAmount: null,
            maxAmount: null,
            pskRange: null,
            rateFrom: null,
            erid: null,
          },
      lastVerifiedAt: todayIso,
    });
  }

  // Assign waves and compute indexability cleanly
  assignWavesAndIndexability(entities, maxWave);
  const sortedEntities = sortEntitiesForDirectory(entities);
  const searchIndex = sortedEntities.map(toSearchIndexItem);

  // Sort slug map deterministically by key for clean git diffs
  const sortedSlugMap: Record<string, string> = {};
  for (const key of Object.keys(nextSlugMap).sort()) {
    const val = nextSlugMap[key];
    if (val) sortedSlugMap[key] = val;
  }

  // Final firewall sanity check before writing JSON artifacts
  for (const [label, payload] of [
    ['mfo-slug-map.json', JSON.stringify(sortedSlugMap)],
    ['mfo-entities.json', JSON.stringify(sortedEntities)],
    ['mfo-search-index.json', JSON.stringify(searchIndex)],
  ] as const) {
    if (isBlockedBrandText(payload)) {
      throw new Error(`Firewall check failed before writing ${label}`);
    }
  }

  await mkdir(DATA_DIR, { recursive: true });
  await Promise.all([
    writeFile(SLUG_MAP_PATH, `${JSON.stringify(sortedSlugMap, null, 2)}\n`, 'utf8'),
    writeFile(ENTITIES_PATH, `${JSON.stringify(sortedEntities)}\n`, 'utf8'),
    writeFile(SEARCH_INDEX_PATH, `${JSON.stringify(searchIndex)}\n`, 'utf8'),
  ]);

  const wave1Count = sortedEntities.filter((e) => e.wave === 1).length;
  const wave2Count = sortedEntities.filter((e) => e.wave === 2).length;
  const wave3Count = sortedEntities.filter((e) => e.wave === 3).length;
  const indexableCount = sortedEntities.filter((e) => e.indexable).length;
  const activeCount = sortedEntities.filter((e) => e.status === 'active').length;
  const activeMfkCount = sortedEntities.filter((e) => e.status === 'active' && e.type === 'MFK').length;
  const activeMkkCount = sortedEntities.filter((e) => e.status === 'active' && e.type === 'MKK').length;
  const medianAge = computeMarketMedianAgeYears(sortedEntities);

  const unmatchedPartners = partnerInfo.records
    .filter((p) => !matchedPartnerOfferIds.has(p.offerId))
    .map((p) => `${p.offerSlug} (inn=${p.inn})`);

  console.log(
    JSON.stringify(
      {
        status: 'OK',
        lastVerifiedAt: todayIso,
        maxWave,
        partnerSource: partnerInfo.source,
        totals: {
          entities: sortedEntities.length,
          active: activeCount,
          activeMfk: activeMfkCount,
          activeMkk: activeMkkCount,
          excludedOrBlacklist: sortedEntities.length - activeCount,
          marketMedianAgeYears: medianAge,
        },
        waves: {
          wave1: wave1Count,
          wave2: wave2Count,
          wave3: wave3Count,
          indexable: indexableCount,
        },
        matching: {
          partnersMatched: matchedPartnerOfferIds.size,
          partnersConfigured: partnerInfo.records.length,
          duplicatePartnerInns,
          unmatchedPartners,
          complaintsMatched: matchedComplaintsCount,
          complaintsLiveParsed: complaintsLive.entries.length,
          blacklistMatchedInRegistry: matchedBlacklistCount,
          blacklistTotalRows: parsedBlacklist.rows.length,
        },
        hygiene: {
          slugMapEntries: Object.keys(sortedSlugMap).length,
          slugCollisions,
          skippedNoIdentifier,
          firewallExcluded,
        },
        warnings,
      },
      null,
      2,
    ),
  );
}

main().catch((err: unknown) => {
  console.error('[build-mfo-directory] Fatal error:', err);
  process.exitCode = 1;
});
