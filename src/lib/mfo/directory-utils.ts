import type {
  ComplaintsTier,
  MfoEntity,
  MfoSearchIndexItem,
  MfoStatus,
  MfoType,
  MfoWave,
} from './types';

const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

const RESERVED_MFO_SLUGS = new Set([
  'mfk',
  'mkk',
  'bez-zhalob',
  's-ebs',
  'page',
  'sitemap',
  'api',
]);

const LEGAL_FORM_CLEANUP_RE: readonly RegExp[] = [
  /общество\s+с\s+ограниченной\s+ответственностью/giu,
  /публичное\s+акционерное\s+общество/giu,
  /непубличное\s+акционерное\s+общество/giu,
  /закрытое\s+акционерное\s+общество/giu,
  /открытое\s+акционерное\s+общество/giu,
  /акционерное\s+общество/giu,
  /микрофинансовая\s+компания/giu,
  /микрокредитная\s+компания/giu,
  /микрофинансовая\s+организация/giu,
  /автономная\s+некоммерческая\s+организация/giu,
  /некоммерческая\s+организация/giu,
  /фонд\s+микрофинансирования/giu,
  /(?:^|[^\p{L}\p{N}])(?:ооо|ао|пао|зао|оао|мкк|мфк|мфо|ано|нко|фм)(?=$|[^\p{L}\p{N}])/giu,
];

export function transliterateToSlug(raw: string): string {
  const lower = raw.toLowerCase();
  let out = '';
  for (const ch of lower) {
    if (ch in CYRILLIC_TO_LATIN) {
      out += CYRILLIC_TO_LATIN[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      out += ch;
    } else {
      out += '-';
    }
  }
  return out
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
}

export function cleanMfoDisplayName(rawName: string): string {
  let cleaned = rawName.replace(/[«»"'„“”()[\]]+/gu, ' ');
  for (const rx of LEGAL_FORM_CLEANUP_RE) {
    cleaned = cleaned.replace(rx, ' ');
  }
  return cleaned.replace(/\s+/gu, ' ').trim();
}

export function resolveMfoSlug(params: {
  key: string;
  inn: string;
  ogrn: string;
  brandName: string | null;
  legalName: string;
  preferredSlug?: string | null;
  existingMap: Readonly<Record<string, string>>;
  usedSlugs: Set<string>;
}): { slug: string; collided: boolean } {
  const existing = params.existingMap[params.key];
  if (existing && /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/.test(existing)) {
    params.usedSlugs.add(existing);
    return { slug: existing, collided: false };
  }

  let base = '';
  if (params.preferredSlug) {
    base = transliterateToSlug(params.preferredSlug);
  }
  if (!base && params.brandName) {
    base = transliterateToSlug(params.brandName);
  }
  if (!base) {
    const cleaned = cleanMfoDisplayName(params.legalName);
    base = transliterateToSlug(cleaned || params.legalName);
  }
  if (!base) {
    base = `mfo-${(params.inn || params.ogrn).slice(-6) || 'org'}`;
  }
  if (RESERVED_MFO_SLUGS.has(base)) {
    base = `${base}-mfo`;
  }

  if (!params.usedSlugs.has(base)) {
    params.usedSlugs.add(base);
    return { slug: base, collided: false };
  }

  const innSuffix = params.inn.replace(/\D+/g, '').slice(-4);
  if (innSuffix) {
    const withInn = `${base}-${innSuffix}`;
    if (!params.usedSlugs.has(withInn) && !RESERVED_MFO_SLUGS.has(withInn)) {
      params.usedSlugs.add(withInn);
      return { slug: withInn, collided: true };
    }
  }

  const ogrnSuffix = params.ogrn.replace(/\D+/g, '').slice(-4);
  if (ogrnSuffix) {
    const withOgrn = `${base}-${ogrnSuffix}`;
    if (!params.usedSlugs.has(withOgrn) && !RESERVED_MFO_SLUGS.has(withOgrn)) {
      params.usedSlugs.add(withOgrn);
      return { slug: withOgrn, collided: true };
    }
  }

  let counter = 2;
  while (params.usedSlugs.has(`${base}-${counter}`)) {
    counter += 1;
  }
  const fallback = `${base}-${counter}`;
  params.usedSlugs.add(fallback);
  return { slug: fallback, collided: true };
}

function titleCaseRussianRegion(raw: string): string {
  const cleaned = raw
    .replace(/\s+/gu, ' ')
    .replace(/^Г\.?\s*О\.?\s+/iu, '')
    .replace(/^ГОРОД\s+ФЕДЕРАЛЬНОГО\s+ЗНАЧЕНИЯ\s+/iu, '')
    .trim();

  if (/^(?:Г\.?\s*)?МОСКВА$/iu.test(cleaned) || /^ГОРОД\s+МОСКВА$/iu.test(cleaned)) {
    return 'Москва';
  }
  if (/^(?:Г\.?\s*)?САНКТ-ПЕТЕРБУРГ$/iu.test(cleaned) || /^ГОРОД\s+САНКТ-ПЕТЕРБУРГ$/iu.test(cleaned)) {
    return 'Санкт-Петербург';
  }
  if (/^(?:Г\.?\s*)?СЕВАСТОПОЛЬ$/iu.test(cleaned) || /^ГОРОД\s+СЕВАСТОПОЛЬ$/iu.test(cleaned)) {
    return 'Севастополь';
  }

  const lowerWords = new Set(['область', 'край', 'автономный', 'округ', 'автономная', 'республика', 'и', 'на', 'в']);
  return cleaned
    .toLowerCase()
    .split(/(\s+|-)/u)
    .map((part, idx) => {
      if (!part || /^[\s-]+$/.test(part)) return part;
      if (idx > 0 && lowerWords.has(part)) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join('');
}

const REGION_SEGMENT_RE =
  /(?:область|обл\.|край|республика|респ\.|автономный\s+округ|ао\b|автономная\s+область|москва|санкт-петербург|севастополь|югра|чувашия|удмурт|татарстан|башкортостан|крым|якутия|тыва|коми|карелия|бурятия|алтай|хакасия|мордовия|марий|калмыкия|ингушетия|дагестан|чечен|осетия|кабардино|карачаево|адыгея)/iu;

export function extractRegionFromLegalAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !/^\d{6}$/.test(p));

  for (const part of parts.slice(0, 3)) {
    if (REGION_SEGMENT_RE.test(part)) {
      return titleCaseRussianRegion(part);
    }
  }
  return null;
}

export function classifyComplaintsTier(indexValue: number | null): ComplaintsTier {
  if (indexValue === null || !Number.isFinite(indexValue)) return 'unranked';
  if (indexValue <= 1.0) return 'green';
  if (indexValue <= 3.0) return 'yellow';
  return 'red';
}

export function calculateMfoQualityScore(input: {
  ogrn: string | null;
  inn: string | null;
  regNumber: string | null;
  registeredAt: string | null;
  type: MfoType | null;
  website: string | null;
  sroName: string | null;
  legalAddress: string | null;
}): number {
  let score = 0;
  if (input.ogrn && /^\d{13,15}$/.test(input.ogrn)) score += 1;
  if (input.inn && /^\d{10}(?:\d{2})?$/.test(input.inn)) score += 1;
  if (input.regNumber && input.regNumber.trim().length >= 6) score += 1;
  if (input.registeredAt && /^\d{4}-\d{2}-\d{2}$/.test(input.registeredAt)) score += 1;
  if (input.type === 'MFK' || input.type === 'MKK') score += 1;
  if (input.website && /^https?:\/\/[a-z0-9.-]+\.[a-z0-9-]+/i.test(input.website)) score += 1;
  if (input.sroName && input.sroName.trim().length > 0) score += 1;
  if (input.legalAddress && input.legalAddress.trim().length > 5) score += 1;
  return score;
}

export function computeEntityIndexable(
  entity: Pick<MfoEntity, 'wave' | 'qualityScore' | 'status'>,
  maxWave: MfoWave,
): boolean {
  return entity.wave <= maxWave && entity.qualityScore >= 6 && entity.status === 'active';
}

export function computeMarketAgeYears(
  registeredAtIso: string | null,
  referenceDate: Date = new Date(),
): number | null {
  if (!registeredAtIso || !/^\d{4}-\d{2}-\d{2}$/.test(registeredAtIso)) return null;
  const [yStr, mStr, dStr] = registeredAtIso.split('-');
  const regY = Number(yStr);
  const regM = Number(mStr);
  const regD = Number(dStr);
  if (!Number.isFinite(regY) || !Number.isFinite(regM) || !Number.isFinite(regD)) return null;

  const msk = new Date(referenceDate.getTime() + 3 * 3_600_000);
  const refY = msk.getUTCFullYear();
  const refM = msk.getUTCMonth() + 1;
  const refD = msk.getUTCDate();

  let years = refY - regY;
  if (refM < regM || (refM === regM && refD < regD)) years -= 1;
  return years >= 0 ? years : null;
}

export function computeMarketMedianAgeYears(entities: readonly Pick<MfoEntity, 'status' | 'marketAgeYears'>[]): number {
  const ages = entities
    .filter((e) => e.status === 'active' && typeof e.marketAgeYears === 'number')
    .map((e) => e.marketAgeYears as number)
    .sort((a, b) => a - b);

  if (ages.length === 0) return 5;
  const mid = Math.floor(ages.length / 2);
  if (ages.length % 2 === 1) {
    return ages[mid] ?? 5;
  }
  const left = ages[mid - 1] ?? 5;
  const right = ages[mid] ?? 5;
  return Math.round(((left + right) / 2) * 10) / 10;
}

export function assignWavesAndIndexability(
  entities: MfoEntity[],
  maxWave: MfoWave,
  options: {
    wave1TargetMin?: number;
    wave1TargetMax?: number;
    wave2MaxCount?: number;
  } = {},
): void {
  const wave1TargetMin = options.wave1TargetMin ?? 80;
  const wave1TargetMax = options.wave1TargetMax ?? 100;
  const wave2MaxCount = options.wave2MaxCount ?? 320;
  const hasAnySroData = entities.some((e) => Boolean(e.sroName));

  // Reset all to Wave 3 first
  for (const e of entities) {
    e.wave = 3;
  }

  const wave1Picked = new Set<string>();

  // 1a. All active partner MFOs with qualityScore >= 6 (partners always prioritized into Wave 1)
  const activePartners = entities
    .filter((e) => e.commercial.isPartner && e.status === 'active' && e.qualityScore >= 6)
    .sort((a, b) => (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) || a.ogrn.localeCompare(b.ogrn));
  for (const e of activePartners) {
    e.wave = 1;
    wave1Picked.add(e.slug);
  }

  // 1b. All active MFKs with qualityScore >= 6
  const activeMfks = entities
    .filter((e) => !wave1Picked.has(e.slug) && e.status === 'active' && e.type === 'MFK' && e.qualityScore >= 6)
    .sort((a, b) => (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) || a.ogrn.localeCompare(b.ogrn));
  for (const e of activeMfks) {
    if (wave1Picked.size >= wave1TargetMax) break;
    e.wave = 1;
    wave1Picked.add(e.slug);
  }

  // 1c. Active companies in CBR complaints table with qualityScore >= 6
  const rankedActive = entities
    .filter(
      (e) =>
        !wave1Picked.has(e.slug) &&
        e.status === 'active' &&
        e.complaints.indexValue !== null &&
        e.qualityScore >= 6,
    )
    .sort(
      (a, b) =>
        Number(Boolean(b.website)) - Number(Boolean(a.website)) ||
        b.qualityScore - a.qualityScore ||
        (a.complaints.rankPosition ?? 9999) - (b.complaints.rankPosition ?? 9999) ||
        a.ogrn.localeCompare(b.ogrn),
    );
  for (const e of rankedActive) {
    if (wave1Picked.size >= wave1TargetMax) break;
    e.wave = 1;
    wave1Picked.add(e.slug);
  }

  // 1d. If total Wave 1 < wave1TargetMin, fill up to ~90 oldest active online MKKs (website !== null && qualityScore >= 7)
  if (wave1Picked.size < wave1TargetMin) {
    const fillTarget = Math.min(wave1TargetMax, Math.max(wave1TargetMin, 90));
    const oldestOnlineMkk = entities
      .filter(
        (e) =>
          !wave1Picked.has(e.slug) &&
          e.status === 'active' &&
          e.type === 'MKK' &&
          e.website !== null &&
          e.qualityScore >= 7,
      )
      .sort(
        (a, b) =>
          (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) ||
          (a.registeredAt ?? '9999-99-99').localeCompare(b.registeredAt ?? '9999-99-99') ||
          a.ogrn.localeCompare(b.ogrn),
      );

    for (const e of oldestOnlineMkk) {
      if (wave1Picked.size >= fillTarget) break;
      e.wave = 1;
      wave1Picked.add(e.slug);
    }
  }

  // 2. Wave 2: remaining active online companies with qualityScore >= 6, region !== null (and sroName !== null if source provides SRO)
  const wave2Candidates = entities
    .filter(
      (e) =>
        !wave1Picked.has(e.slug) &&
        e.status === 'active' &&
        e.website !== null &&
        e.qualityScore >= 6 &&
        e.region !== null &&
        (!hasAnySroData || e.sroName !== null),
    )
    .sort(
      (a, b) =>
        b.qualityScore - a.qualityScore ||
        (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) ||
        (a.registeredAt ?? '9999-99-99').localeCompare(b.registeredAt ?? '9999-99-99') ||
        a.ogrn.localeCompare(b.ogrn),
    )
    .slice(0, wave2MaxCount);

  for (const e of wave2Candidates) {
    e.wave = 2;
  }

  // Compute indexable flag
  for (const e of entities) {
    e.indexable = computeEntityIndexable(e, maxWave);
  }
}

export function toSearchIndexItem(entity: MfoEntity): MfoSearchIndexItem {
  return {
    slug: entity.slug,
    brandName: entity.brandName,
    legalName: entity.legalName,
    inn: entity.inn,
    ogrn: entity.ogrn,
    regNumber: entity.regNumber,
    type: entity.type,
    status: entity.status,
    tier: entity.complaints.tier,
    isPartner: entity.commercial.isPartner,
    indexable: entity.indexable,
    marketAgeYears: entity.marketAgeYears,
    region: entity.region,
  };
}

export function sortEntitiesForDirectory(entities: readonly MfoEntity[]): MfoEntity[] {
  const statusRank: Record<MfoStatus, number> = { active: 0, excluded: 1, blacklist: 2 };
  const tierRank: Record<ComplaintsTier, number> = { unranked: 0, green: 1, yellow: 2, red: 3 };

  return [...entities].sort(
    (a, b) =>
      Number(b.commercial.isPartner) - Number(a.commercial.isPartner) ||
      statusRank[a.status] - statusRank[b.status] ||
      a.wave - b.wave ||
      tierRank[a.complaints.tier] - tierRank[b.complaints.tier] ||
      (b.marketAgeYears ?? -1) - (a.marketAgeYears ?? -1) ||
      a.slug.localeCompare(b.slug),
  );
}
