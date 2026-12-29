import { XMLParser } from 'fast-xml-parser';
import {
  normalizeDomainList,
  normalizeInn,
  normalizeSearchText,
  parseCbrDate,
  toUnicodeDomain,
} from './normalize';

export interface ParsedWarningListRow {
  externalId: string;
  name: string;
  inn: string | null;
  domains: string[];
  socialHandles: string[];
  signs: string[];
  region: string | null;
  address: string | null;
  isLiquidated: boolean;
  addedAt: string | null;
  sourceUpdatedAt: string | null;
  searchText: string;
}

export interface ParsedBlacklistResult {
  rows: ParsedWarningListRow[];
  encoding: string;
  liquidatedCount: number;
}

function detectXmlEncoding(bytes: Uint8Array): 'windows-1251' | 'utf-8' {
  const headLen = Math.min(bytes.byteLength, 256);
  let header = '';
  for (let i = 0; i < headLen; i += 1) {
    header += String.fromCharCode(bytes[i] ?? 0);
  }
  const match = /encoding\s*=\s*["']([^"']+)["']/i.exec(header);
  if (match && /1251/i.test(match[1] ?? '')) {
    return 'windows-1251';
  }
  return 'utf-8';
}

function asTrimmedString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/gu, ' ').trim();
  return text.length > 0 ? text : null;
}

function parseBoolFlag(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  const str = asTrimmedString(value)?.toLowerCase();
  if (!str) return false;
  return str === 'true' || str === '1' || str === 'yes' || str === 'да';
}

function parseSigns(raw: unknown): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : [raw];
  const result = new Set<string>();
  for (const item of items) {
    const str = asTrimmedString(item);
    if (!str) continue;
    for (const part of str.split(/[;\n]+/u)) {
      const clean = part.trim();
      if (clean) result.add(clean);
    }
  }
  return [...result];
}

function extractRegionFromAddress(address: string | null): string | null {
  if (!address) return null;
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts.slice(0, 3)) {
    if (/(?:область|обл\.|край|республика|респ\.|округ|москва|санкт-петербург|севастополь)/iu.test(part)) {
      return part;
    }
  }
  return null;
}

export function parseBlacklistXmlBuffer(input: Uint8Array): ParsedBlacklistResult {
  const encoding = detectXmlEncoding(input);
  const decoded = new TextDecoder(encoding).decode(input).replace(/^\uFEFF/, '');

  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
    isArray: (tagName) => tagName === 'RC' || tagName === 'Sign',
  });

  const parsed = parser.parse(decoded) as Record<string, unknown>;
  const root = (parsed.BlackList ?? parsed.blacklist ?? parsed) as Record<string, unknown> | undefined;
  const rawRecords = root?.RC;
  const records = Array.isArray(rawRecords) ? rawRecords : [];

  const byId = new Map<string, ParsedWarningListRow>();

  for (const entry of records) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;

    const name = asTrimmedString(rec.Name ?? rec.name);
    const externalId = asTrimmedString(rec.Id ?? rec.id ?? rec.ID);
    if (!externalId || !name) continue;

    const inn = normalizeInn(rec.INN ?? rec.Inn ?? rec.inn);
    const address = asTrimmedString(rec.ADDR ?? rec.Addr ?? rec.Address ?? rec.address);
    const region =
      asTrimmedString(rec.Region ?? rec.region) ?? extractRegionFromAddress(address);

    // Support both <Closed> (live CBR XML) and <isLikvid>/<IsLikvid>
    const isLiquidated = parseBoolFlag(
      rec.Closed ?? rec.closed ?? rec.isLikvid ?? rec.IsLikvid ?? rec.is_likvid,
    );

    const rawSites = Array.isArray(rec.Site)
      ? rec.Site.map((s) => asTrimmedString(s) ?? '').join(', ')
      : asTrimmedString(rec.Site ?? rec.site);
    const web = normalizeDomainList(rawSites);

    const signs = parseSigns(rec.Sign ?? rec.sign);
    const addedAt = parseCbrDate(rec.DT ?? rec.Date ?? rec.dt);
    const sourceUpdatedAt = parseCbrDate(rec.DateUpdate ?? rec.dateUpdate);

    const domainTerms = web.domains.flatMap((d) => {
      const unicode = toUnicodeDomain(d);
      return unicode !== d ? [d, unicode] : [d];
    });
    const searchText = normalizeSearchText(name, ...domainTerms, ...web.socialHandles);

    byId.set(externalId, {
      externalId,
      name,
      inn,
      domains: web.domains,
      socialHandles: web.socialHandles,
      signs,
      region,
      address,
      isLiquidated,
      addedAt,
      sourceUpdatedAt,
      searchText,
    });
  }

  const rows = [...byId.values()];
  const liquidatedCount = rows.filter((r) => r.isLiquidated).length;

  return {
    rows,
    encoding,
    liquidatedCount,
  };
}
