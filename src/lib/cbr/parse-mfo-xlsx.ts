import ExcelJS from 'exceljs';
import {
  normalizeDomainList,
  normalizeInn,
  normalizeOgrn,
  normalizeRegNumber,
  normalizeSearchText,
  parseCbrDate,
  toUnicodeDomain,
} from './normalize';

export type MfoStatus = 'active' | 'excluded';
export type MfoType = 'mfk' | 'mkk' | 'unknown';

export interface ParsedMfoRegistryRow {
  regNumber: string;
  status: MfoStatus;
  mfoType: MfoType;
  inn: string | null;
  ogrn: string | null;
  fullName: string;
  shortName: string | null;
  officialDomains: string[];
  officialEtld1: string[];
  address: string | null;
  phone: string | null;
  email: string | null;
  registeredAt: string | null;
  excludedAt: string | null;
  searchText: string;
}

export interface ParsedMfoWorkbookResult {
  rows: ParsedMfoRegistryRow[];
  activeCount: number;
  activeMfkCount: number;
  activeMkkCount: number;
  excludedCount: number;
  sheetsProcessed: string[];
}

interface ColumnMap {
  regNumber: number;
  registeredAt?: number;
  excludedAt?: number;
  mfoType?: number;
  ogrn?: number;
  inn?: number;
  fullName: number;
  shortName?: number;
  address?: number;
  websites?: number;
  phone?: number;
  email?: number;
}

function extractCellRaw(value: ExcelJS.CellValue): string | number | Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || value instanceof Date) {
    return value;
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    if ('hyperlink' in value && typeof value.hyperlink === 'string') {
      return value.hyperlink;
    }
    if ('result' in value && value.result !== undefined) {
      return extractCellRaw(value.result as ExcelJS.CellValue);
    }
  }
  return null;
}

function extractCellString(value: ExcelJS.CellValue): string | null {
  const raw = extractCellRaw(value);
  if (raw === null) return null;
  if (raw instanceof Date) return parseCbrDate(raw);
  const trimmed = String(raw).replace(/\s+/gu, ' ').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function detectSheetMeta(sheetName: string): { status: MfoStatus; defaultType: MfoType } | null {
  const normalized = sheetName.toLowerCase().trim();
  if (/исключ/u.test(normalized)) {
    return { status: 'excluded', defaultType: 'unknown' };
  }
  if (/действующ/u.test(normalized)) {
    if (/мфк/u.test(normalized)) {
      return { status: 'active', defaultType: 'mfk' };
    }
    if (/мкк/u.test(normalized)) {
      return { status: 'active', defaultType: 'mkk' };
    }
    return { status: 'active', defaultType: 'unknown' };
  }
  return null;
}

function resolveMfoType(
  rawType: string | null,
  defaultType: MfoType,
  fullName: string,
  shortName: string | null,
): MfoType {
  const mfkRe = /микрофинансов.*компан|(?:^|[^\p{L}\p{N}])мфк(?:$|[^\p{L}\p{N}])/u;
  const mkkRe = /микрокредитн.*компан|(?:^|[^\p{L}\p{N}])мкк(?:$|[^\p{L}\p{N}])/u;
  if (rawType) {
    const lower = rawType.toLowerCase();
    if (mfkRe.test(lower)) return 'mfk';
    if (mkkRe.test(lower)) return 'mkk';
  }
  if (defaultType !== 'unknown') return defaultType;

  const combined = `${fullName} ${shortName ?? ''}`.toLowerCase();
  if (mfkRe.test(combined)) return 'mfk';
  if (mkkRe.test(combined)) return 'mkk';
  return 'unknown';
}

function locateHeaderRow(sheet: ExcelJS.Worksheet): { headerRowNumber: number; columns: ColumnMap } | null {
  const maxScan = Math.min(sheet.rowCount, 20);
  for (let rowNum = 1; rowNum <= maxScan; rowNum += 1) {
    const row = sheet.getRow(rowNum);
    const headers = new Map<number, string>();
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = extractCellString(cell.value);
      if (text) {
        headers.set(colNumber, text.toLowerCase());
      }
    });

    let regNumberCol: number | undefined;
    let fullNameCol: number | undefined;
    const partial: Partial<ColumnMap> = {};

    for (const [col, h] of headers.entries()) {
      if (regNumberCol === undefined && /регистрационн.*номер/u.test(h) && !/основной/u.test(h)) {
        regNumberCol = col;
      } else if (partial.excludedAt === undefined && /дат.*исключен/u.test(h)) {
        partial.excludedAt = col;
      } else if (partial.registeredAt === undefined && /дат.*внесен/u.test(h) && !/исключен/u.test(h)) {
        partial.registeredAt = col;
      } else if (partial.mfoType === undefined && /вид\s+микрофинансов/u.test(h)) {
        partial.mfoType = col;
      } else if (partial.ogrn === undefined && (/огрн/u.test(h) || /основной\s+государственн/u.test(h))) {
        partial.ogrn = col;
      } else if (partial.inn === undefined && (/инн/u.test(h) || /идентификационн.*налогоплательщик/u.test(h))) {
        partial.inn = col;
      } else if (fullNameCol === undefined && /полное\s+наименован/u.test(h)) {
        fullNameCol = col;
      } else if (partial.shortName === undefined && /сокращенн.*наименован/u.test(h)) {
        partial.shortName = col;
      } else if (partial.websites === undefined && (/сайт/u.test(h) || /интернет/u.test(h))) {
        partial.websites = col;
      } else if (partial.email === undefined && (/электронн.*почт/u.test(h) || /e-?mail/u.test(h))) {
        partial.email = col;
      } else if (partial.phone === undefined && /телефон/u.test(h)) {
        partial.phone = col;
      } else if (partial.address === undefined && /адрес|место\s+нахожден/u.test(h)) {
        partial.address = col;
      }
    }

    if (regNumberCol !== undefined && fullNameCol !== undefined) {
      return {
        headerRowNumber: rowNum,
        columns: {
          ...partial,
          regNumber: regNumberCol,
          fullName: fullNameCol,
        },
      };
    }
  }
  return null;
}

function buildMfoSearchText(
  fullName: string,
  shortName: string | null,
  officialDomains: string[],
): string {
  const domainKeywords = officialDomains.flatMap((domain) => {
    const unicode = toUnicodeDomain(domain);
    return unicode !== domain ? [domain, unicode] : [domain];
  });
  return normalizeSearchText(fullName, shortName, ...domainKeywords);
}

function mergeMfoRows(existing: ParsedMfoRegistryRow, incoming: ParsedMfoRegistryRow): ParsedMfoRegistryRow {
  // Active strictly takes priority over excluded
  if (existing.status === 'active' && incoming.status === 'excluded') {
    return existing;
  }
  if (existing.status === 'excluded' && incoming.status === 'active') {
    return incoming;
  }

  const mergedDomains = [...new Set([...existing.officialDomains, ...incoming.officialDomains])].sort();
  const mergedEtld1 = [...new Set([...existing.officialEtld1, ...incoming.officialEtld1])].sort();
  const mfoType: MfoType =
    existing.mfoType !== 'unknown' ? existing.mfoType : incoming.mfoType;
  const fullName = existing.fullName || incoming.fullName;
  const shortName = existing.shortName ?? incoming.shortName;

  return {
    regNumber: existing.regNumber,
    status: existing.status,
    mfoType,
    inn: existing.inn ?? incoming.inn,
    ogrn: existing.ogrn ?? incoming.ogrn,
    fullName,
    shortName,
    officialDomains: mergedDomains,
    officialEtld1: mergedEtld1,
    address: existing.address ?? incoming.address,
    phone: existing.phone ?? incoming.phone,
    email: existing.email ?? incoming.email,
    registeredAt: existing.registeredAt ?? incoming.registeredAt,
    excludedAt: existing.status === 'active' ? null : (existing.excludedAt ?? incoming.excludedAt),
    searchText: buildMfoSearchText(fullName, shortName, mergedDomains),
  };
}

export async function parseMfoXlsxBuffer(input: Uint8Array | ArrayBuffer): Promise<ParsedMfoWorkbookResult> {
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer =
    input instanceof ArrayBuffer
      ? input
      : input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
  await workbook.xlsx.load(arrayBuffer as ArrayBuffer);

  const byRegNumber = new Map<string, ParsedMfoRegistryRow>();
  const sheetsProcessed: string[] = [];

  for (const sheet of workbook.worksheets) {
    const meta = detectSheetMeta(sheet.name);
    if (!meta) continue;

    const located = locateHeaderRow(sheet);
    if (!located) continue;
    sheetsProcessed.push(sheet.name);

    const { headerRowNumber, columns } = located;

    for (let rowNum = headerRowNumber + 1; rowNum <= sheet.rowCount; rowNum += 1) {
      const row = sheet.getRow(rowNum);
      const regNumber = normalizeRegNumber(extractCellRaw(row.getCell(columns.regNumber).value));
      const fullName = extractCellString(row.getCell(columns.fullName).value);
      if (!regNumber || !fullName) continue;

      const shortName = columns.shortName ? extractCellString(row.getCell(columns.shortName).value) : null;
      const rawType = columns.mfoType ? extractCellString(row.getCell(columns.mfoType).value) : null;
      const mfoType = resolveMfoType(rawType, meta.defaultType, fullName, shortName);

      const inn = columns.inn ? normalizeInn(extractCellRaw(row.getCell(columns.inn).value)) : null;
      const ogrn = columns.ogrn ? normalizeOgrn(extractCellRaw(row.getCell(columns.ogrn).value)) : null;
      const address = columns.address ? extractCellString(row.getCell(columns.address).value) : null;
      const phone = columns.phone ? extractCellString(row.getCell(columns.phone).value) : null;
      const email = columns.email ? extractCellString(row.getCell(columns.email).value) : null;
      const registeredAt = columns.registeredAt
        ? parseCbrDate(extractCellRaw(row.getCell(columns.registeredAt).value))
        : null;
      const excludedAt =
        meta.status === 'excluded' && columns.excludedAt
          ? parseCbrDate(extractCellRaw(row.getCell(columns.excludedAt).value))
          : null;

      const rawWebsites = columns.websites ? extractCellString(row.getCell(columns.websites).value) : null;
      const normalizedWeb = normalizeDomainList(rawWebsites);

      const parsedRow: ParsedMfoRegistryRow = {
        regNumber,
        status: meta.status,
        mfoType,
        inn,
        ogrn,
        fullName,
        shortName,
        officialDomains: normalizedWeb.domains,
        officialEtld1: normalizedWeb.etld1,
        address,
        phone,
        email,
        registeredAt,
        excludedAt,
        searchText: buildMfoSearchText(fullName, shortName, normalizedWeb.domains),
      };

      const existing = byRegNumber.get(regNumber);
      if (existing) {
        byRegNumber.set(regNumber, mergeMfoRows(existing, parsedRow));
      } else {
        byRegNumber.set(regNumber, parsedRow);
      }
    }
  }

  const rows = [...byRegNumber.values()];
  let activeCount = 0;
  let activeMfkCount = 0;
  let activeMkkCount = 0;
  let excludedCount = 0;

  for (const row of rows) {
    if (row.status === 'active') {
      activeCount += 1;
      if (row.mfoType === 'mfk') activeMfkCount += 1;
      else if (row.mfoType === 'mkk') activeMkkCount += 1;
    } else {
      excludedCount += 1;
    }
  }

  return {
    rows,
    activeCount,
    activeMfkCount,
    activeMkkCount,
    excludedCount,
    sheetsProcessed,
  };
}
