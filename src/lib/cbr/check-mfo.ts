import { desc, eq, or, sql } from 'drizzle-orm';
import { cbrMfoRegistry, cbrSyncRuns, cbrWarningList } from '@/db/schema';
import {
  normalizeSearchText,
  normalizeSingleWebTarget,
  toUnicodeDomain,
} from './normalize';
import type { MfoStatus, MfoType } from './parse-mfo-xlsx';

export type QueryKind = 'inn' | 'ogrn' | 'reg_number' | 'domain' | 'social' | 'name';

export type MfoCheckVerdict =
  | 'ACTIVE_OFFICIAL'
  | 'BLACKLIST_WARNING'
  | 'EXCLUDED_FROM_REGISTRY'
  | 'DOMAIN_MISMATCH_CLONE'
  | 'NOT_FOUND';

export interface ParsedCheckQuery {
  raw: string;
  kind: QueryKind;
  digits: string | null;
  domain: string | null;
  displayDomain: string | null;
  etld1: string | null;
  socialHandle: string | null;
  searchText: string;
  domainCandidateHosts: string[];
}

export interface EbsStatusBlock {
  mfoType: MfoType;
  phase: 'mandatory_active' | 'transition_countdown' | 'general_notice';
  effectiveDate: '2026-03-01' | '2027-03-01';
  daysUntilMandatory: number;
  badge: string;
  headline: string;
  detail: string;
}

export interface MfoRegistryCandidate {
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
}

export interface WarningListCandidate {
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
}

export interface MfoCheckCard {
  cardType: 'ACTIVE_OFFICIAL' | 'BLACKLIST_WARNING' | 'EXCLUDED_FROM_REGISTRY';
  title: string;
  subtitle: string | null;
  regNumber: string | null;
  inn: string | null;
  ogrn: string | null;
  mfoType: MfoType | null;
  domains: Array<{ punycode: string; unicode: string }>;
  socialHandles: string[];
  signs: string[];
  address: string | null;
  region: string | null;
  phone: string | null;
  email: string | null;
  registeredAt: string | null;
  excludedAt: string | null;
  addedAt: string | null;
  isLiquidated: boolean;
  ebsStatus: EbsStatusBlock | null;
}

export interface MfoCheckResponse {
  query: string;
  queryKind: QueryKind;
  verdict: MfoCheckVerdict;
  summaryTitle: string;
  summaryDetail: string;
  matchedDomain: string | null;
  cloneHint: {
    queriedDomain: string;
    hasSuspiciousKeyword: boolean;
    similarActiveMfo: Array<{
      name: string;
      regNumber: string;
      officialDomains: string[];
    }>;
  } | null;
  cards: MfoCheckCard[];
  syncedAt: string | null;
  checkedAt: string;
}

export interface CbrMarketSummary {
  activeTotalCount: number;
  activeMfkCount: number;
  activeMkkCount: number;
  excludedCount: number;
  warningListCount: number;
  syncedAt: string | null;
}

const SUSPICIOUS_DOMAIN_RE =
  /(?:zaim|zaym|credit|kredit|money|dengi|broker|podbor|займ|кредит|деньги|брокер|подбор)/iu;

const EBS_MKK_MANDATORY_UTC_MS = Date.UTC(2027, 2, 1); // 2027-03-01
const MAX_CARDS = 10;

export function buildDomainAncestors(host: string, etld1: string | null): string[] {
  const result = new Set<string>();
  const clean = host.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (!clean) return [];
  result.add(clean);

  const labels = clean.split('.');
  for (let i = 1; i <= labels.length - 2; i += 1) {
    const parent = labels.slice(i).join('.');
    if (!etld1 || parent === etld1 || parent.endsWith(`.${etld1}`)) {
      result.add(parent);
    }
  }
  if (etld1) {
    result.add(etld1);
  }
  return [...result];
}

export function detectQueryKind(rawQuery: string): ParsedCheckQuery {
  const raw = rawQuery.trim().replace(/\s+/gu, ' ');

  // 1. Optional "рег. № ..." prefix before numeric reg number
  const regPrefixStripped = raw.replace(/^(?:рег\.?\s*)?(?:№|#)\s*/iu, '');
  if (/^[\d\s-]+$/.test(regPrefixStripped)) {
    const digits = regPrefixStripped.replace(/\D+/g, '');
    if (digits.length === 10 || digits.length === 12) {
      return {
        raw,
        kind: 'inn',
        digits,
        domain: null,
        displayDomain: null,
        etld1: null,
        socialHandle: null,
        searchText: digits,
        domainCandidateHosts: [],
      };
    }
    if (digits.length === 13) {
      const looksLikeOgrn = /^[15]/.test(digits);
      return {
        raw,
        kind: looksLikeOgrn ? 'ogrn' : 'reg_number',
        digits,
        domain: null,
        displayDomain: null,
        etld1: null,
        socialHandle: null,
        searchText: digits,
        domainCandidateHosts: [],
      };
    }
    if (digits.length === 14 || digits.length === 15) {
      const looksLikeOgrnip = digits.length === 15 && /^3/.test(digits);
      return {
        raw,
        kind: looksLikeOgrnip ? 'ogrn' : 'reg_number',
        digits,
        domain: null,
        displayDomain: null,
        etld1: null,
        socialHandle: null,
        searchText: digits,
        domainCandidateHosts: [],
      };
    }
    if (digits.length >= 6) {
      return {
        raw,
        kind: 'reg_number',
        digits,
        domain: null,
        displayDomain: null,
        etld1: null,
        socialHandle: null,
        searchText: digits,
        domainCandidateHosts: [],
      };
    }
  }

  // 2. Social handle or URL/domain (single token without whitespace)
  if (!/\s/.test(raw)) {
    const web = normalizeSingleWebTarget(raw);
    if (web.socialHandle) {
      return {
        raw,
        kind: 'social',
        digits: null,
        domain: null,
        displayDomain: null,
        etld1: null,
        socialHandle: web.socialHandle,
        searchText: normalizeSearchText(web.socialHandle),
        domainCandidateHosts: [],
      };
    }
    if (web.domain) {
      return {
        raw,
        kind: 'domain',
        digits: null,
        domain: web.domain,
        displayDomain: toUnicodeDomain(web.domain),
        etld1: web.etld1,
        socialHandle: null,
        searchText: normalizeSearchText(web.domain, toUnicodeDomain(web.domain)),
        domainCandidateHosts: buildDomainAncestors(web.domain, web.etld1),
      };
    }
  }

  // 3. Fallback: organization/brand name text search
  return {
    raw,
    kind: 'name',
    digits: null,
    domain: null,
    displayDomain: null,
    etld1: null,
    socialHandle: null,
    searchText: normalizeSearchText(raw),
    domainCandidateHosts: [],
  };
}

function getMoscowCalendarUtcMs(referenceDate: Date): number {
  const msk = new Date(referenceDate.getTime() + 3 * 3_600_000);
  return Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate());
}

export function resolveEbsStatus(
  mfoType: MfoType,
  referenceDate: Date = new Date(),
): EbsStatusBlock {
  const refDayMs = getMoscowCalendarUtcMs(referenceDate);
  const daysUntilMkk = Math.max(
    0,
    Math.ceil((EBS_MKK_MANDATORY_UTC_MS - refDayMs) / 86_400_000),
  );

  if (mfoType === 'mfk') {
    return {
      mfoType: 'mfk',
      phase: 'mandatory_active',
      effectiveDate: '2026-03-01',
      daysUntilMandatory: 0,
      badge: 'ЕБС обязательна с 01.03.2026',
      headline: 'Для МФК биометрия ЕБС уже обязательна для онлайн-займов',
      detail:
        'С 1 марта 2026 года микрофинансовые компании (МФК) обязаны идентифицировать заёмщика через Единую биометрическую систему (ЕБС) при дистанционной выдаче. Без биометрии оформление возможно только очно в офисе.',
    };
  }

  if (mfoType === 'mkk') {
    if (daysUntilMkk > 0) {
      return {
        mfoType: 'mkk',
        phase: 'transition_countdown',
        effectiveDate: '2027-03-01',
        daysUntilMandatory: daysUntilMkk,
        badge: `ЕБС для МКК через ${daysUntilMkk} дн. (с 01.03.2027)`,
        headline: `С 1 марта 2027 года онлайн-выдача в МКК без ЕБС запрещена (осталось ${daysUntilMkk} дн.)`,
        detail:
          'Микрокредитные компании (МКК) переходят на обязательную биометрию ЕБС с 1 марта 2027 года. После этой даты оформить займ без ЕБС можно будет только очно в офисе; обещания «онлайн без биометрии» станут признаком нелегала или брокера.',
      };
    }

    return {
      mfoType: 'mkk',
      phase: 'mandatory_active',
      effectiveDate: '2027-03-01',
      daysUntilMandatory: 0,
      badge: 'ЕБС обязательна с 01.03.2027',
      headline: 'Для МКК обязательна биометрия ЕБС при выдаче онлайн-займов',
      detail:
        'С 1 марта 2027 года дистанционная выдача займов в МКК без подтверждённой биометрии в ЕБС запрещена. Обещания «онлайн без ЕБС» — признак нелегального кредитора или платного брокера. Без ЕБС займ выдаётся только очно в офисе.',
    };
  }

  return {
    mfoType: 'unknown',
    phase: daysUntilMkk > 0 ? 'general_notice' : 'mandatory_active',
    effectiveDate: '2027-03-01',
    daysUntilMandatory: daysUntilMkk,
    badge: daysUntilMkk > 0 ? 'Переход на ЕБС до 01.03.2027' : 'ЕБС обязательна для всех МФО',
    headline:
      daysUntilMkk > 0
        ? 'Проверьте вид МФО (МФК или МКК) для требований по биометрии ЕБС'
        : 'Для всех легальных МФО (МФК и МКК) онлайн-выдача требует ЕБС',
    detail:
      daysUntilMkk > 0
        ? `Для МФК биометрия ЕБС действует с 1 марта 2026 года, для МКК становится обязательной с 1 марта 2027 года (через ${daysUntilMkk} дн.). Без ЕБС доступно только очное оформление в офисе.`
        : 'С 1 марта 2027 года все легальные МФО обязаны применять ЕБС при дистанционной выдаче займов.',
  };
}

export function extractDomainStemTokens(punycodeHost: string): string[] {
  const unicode = toUnicodeDomain(punycodeHost);
  const baseLabel = unicode.split('.')[0] ?? '';
  const parts = baseLabel
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .split(/[^a-zа-я0-9]+/u)
    .filter((token) => token.length >= 4);
  return [...new Set(parts)];
}

export function hasSuspiciousDomainMarker(punycodeHost: string): boolean {
  const unicode = toUnicodeDomain(punycodeHost);
  return SUSPICIOUS_DOMAIN_RE.test(punycodeHost) || SUSPICIOUS_DOMAIN_RE.test(unicode);
}

function toMfoCard(row: MfoRegistryCandidate, referenceDate: Date): MfoCheckCard {
  const isActive = row.status === 'active';
  return {
    cardType: isActive ? 'ACTIVE_OFFICIAL' : 'EXCLUDED_FROM_REGISTRY',
    title: row.shortName || row.fullName,
    subtitle: row.shortName && row.shortName !== row.fullName ? row.fullName : null,
    regNumber: row.regNumber,
    inn: row.inn,
    ogrn: row.ogrn,
    mfoType: row.mfoType,
    domains: row.officialDomains.map((d) => ({ punycode: d, unicode: toUnicodeDomain(d) })),
    socialHandles: [],
    signs: [],
    address: row.address,
    region: null,
    phone: row.phone,
    email: row.email,
    registeredAt: row.registeredAt,
    excludedAt: row.excludedAt,
    addedAt: null,
    isLiquidated: false,
    ebsStatus: isActive ? resolveEbsStatus(row.mfoType, referenceDate) : null,
  };
}

function toWarningCard(row: WarningListCandidate): MfoCheckCard {
  return {
    cardType: 'BLACKLIST_WARNING',
    title: row.name,
    subtitle: row.isLiquidated
      ? 'Запись в списке ЦБ РФ с признаками нелегальной деятельности (отмечена как закрытая/ликвидированная, риск сохраняется)'
      : 'Выявлены признаки нелегальной деятельности на финансовом рынке (список ЦБ РФ)',
    regNumber: null,
    inn: row.inn,
    ogrn: null,
    mfoType: null,
    domains: row.domains.map((d) => ({ punycode: d, unicode: toUnicodeDomain(d) })),
    socialHandles: row.socialHandles,
    signs: row.signs,
    address: row.address,
    region: row.region,
    phone: null,
    email: null,
    registeredAt: null,
    excludedAt: null,
    addedAt: row.addedAt,
    isLiquidated: row.isLiquidated,
    ebsStatus: null,
  };
}

export function evaluateMfoCheckMatches(params: {
  parsedQuery: ParsedCheckQuery;
  registryMatches: MfoRegistryCandidate[];
  warningMatches: WarningListCandidate[];
  similarActiveForDomain?: MfoRegistryCandidate[];
  syncedAt: string | null;
  referenceDate?: Date;
}): MfoCheckResponse {
  const referenceDate = params.referenceDate ?? new Date();
  const { parsedQuery, registryMatches, warningMatches, syncedAt } = params;
  const similarActive = params.similarActiveForDomain ?? [];

  const activeRows = registryMatches.filter((r) => r.status === 'active');
  const excludedRows = registryMatches.filter((r) => r.status === 'excluded');

  const activeCards = activeRows.map((r) => toMfoCard(r, referenceDate));
  const warningCards = warningMatches.map((r) => toWarningCard(r));
  const excludedCards = excludedRows.map((r) => toMfoCard(r, referenceDate));

  // Priority order per spec: ACTIVE_OFFICIAL -> BLACKLIST_WARNING -> EXCLUDED_FROM_REGISTRY (up to 10)
  const orderedCards = [...activeCards, ...warningCards, ...excludedCards].slice(0, MAX_CARDS);

  // Determine overall verdict
  if (parsedQuery.kind === 'domain' || parsedQuery.kind === 'social') {
    if (warningCards.length > 0) {
      return {
        query: parsedQuery.raw,
        queryKind: parsedQuery.kind,
        verdict: 'BLACKLIST_WARNING',
        summaryTitle: 'Опасно: ресурс найден в чёрном списке Банка России',
        summaryDetail:
          'Домен или аккаунт фигурирует в списке компаний с выявленными признаками нелегальной деятельности ЦБ РФ. Не переводите деньги, не вводите данные карты и не отправляйте фото паспорта.',
        matchedDomain: parsedQuery.displayDomain ?? parsedQuery.socialHandle,
        cloneHint: null,
        cards: orderedCards,
        syncedAt,
        checkedAt: referenceDate.toISOString(),
      };
    }

    if (activeCards.length > 0) {
      return {
        query: parsedQuery.raw,
        queryKind: parsedQuery.kind,
        verdict: 'ACTIVE_OFFICIAL',
        summaryTitle: 'Подтверждено: официальный сайт действующей МФО из реестра ЦБ РФ',
        summaryDetail:
          'Домен указан в Государственном реестре микрофинансовых организаций Банка России. Перед оформлением сверьте реквизиты (ИНН, ОГРН и регномер) в договоре и проверьте требования по ЕБС.',
        matchedDomain: parsedQuery.displayDomain,
        cloneHint: null,
        cards: orderedCards,
        syncedAt,
        checkedAt: referenceDate.toISOString(),
      };
    }

    if (excludedCards.length > 0) {
      return {
        query: parsedQuery.raw,
        queryKind: parsedQuery.kind,
        verdict: 'EXCLUDED_FROM_REGISTRY',
        summaryTitle: 'Организация исключена из реестра МФО Банка России',
        summaryDetail:
          'Домен связан с компанией, исключённой из Государственного реестра МФО Банка России. Выдача новых займов от её имени запрещена.',
        matchedDomain: parsedQuery.displayDomain,
        cloneHint: null,
        cards: orderedCards,
        syncedAt,
        checkedAt: referenceDate.toISOString(),
      };
    }

    if (parsedQuery.kind === 'domain' && parsedQuery.domain) {
      const suspiciousKeyword = hasSuspiciousDomainMarker(parsedQuery.domain);
      if (suspiciousKeyword || similarActive.length > 0) {
        return {
          query: parsedQuery.raw,
          queryKind: parsedQuery.kind,
          verdict: 'DOMAIN_MISMATCH_CLONE',
          summaryTitle: 'Внимание: домен не найден в реестре ЦБ — возможен клон или платный брокер',
          summaryDetail:
            similarActive.length > 0
              ? `Домен ${parsedQuery.displayDomain ?? parsedQuery.domain} отсутствует среди официальных сайтов действующих МФО, но напоминает название существующей организации. Это частый признак сайта-клона или платного сервиса подбора займов с подпиской.`
              : `Домен ${parsedQuery.displayDomain ?? parsedQuery.domain} содержит кредитную тематику, но не числится в списке официальных сайтов действующих МФО ЦБ РФ. Проверьте ИНН и регномер в подвале сайта — возможно, это платный брокер подбора займов или нелегальный кредитор.`,
          matchedDomain: parsedQuery.displayDomain,
          cloneHint: {
            queriedDomain: parsedQuery.displayDomain ?? parsedQuery.domain,
            hasSuspiciousKeyword: suspiciousKeyword,
            similarActiveMfo: similarActive.slice(0, 3).map((mfo) => ({
              name: mfo.shortName || mfo.fullName,
              regNumber: mfo.regNumber,
              officialDomains: mfo.officialDomains.map((d) => toUnicodeDomain(d)),
            })),
          },
          cards: [],
          syncedAt,
          checkedAt: referenceDate.toISOString(),
        };
      }
    }

    return {
      query: parsedQuery.raw,
      queryKind: parsedQuery.kind,
      verdict: 'NOT_FOUND',
      summaryTitle: 'Совпадений в реестре МФО и списке нелегалов ЦБ РФ не найдено',
      summaryDetail:
        'Ресурс отсутствует среди официальных сайтов действующих МФО и в списке нелегальных кредиторов ЦБ РФ. Попробуйте проверить организацию по ИНН (10/12 цифр) или ОГРН (13 цифр) из подвала сайта.',
      matchedDomain: parsedQuery.displayDomain ?? parsedQuery.socialHandle,
      cloneHint: null,
      cards: [],
      syncedAt,
      checkedAt: referenceDate.toISOString(),
    };
  }

  // Non-domain queries: INN, OGRN, reg_number, name
  if (activeCards.length > 0) {
    return {
      query: parsedQuery.raw,
      queryKind: parsedQuery.kind,
      verdict: 'ACTIVE_OFFICIAL',
      summaryTitle:
        warningCards.length > 0
          ? 'Найдена действующая МФО из реестра ЦБ (есть похожие записи в чёрном списке)'
          : 'Организация найдена среди действующих МФО в реестре ЦБ РФ',
      summaryDetail:
        warningCards.length > 0
          ? 'Среди результатов есть действующая МФО из реестра ЦБ РФ, но также обнаружены похожие названия в списке нелегалов. Обязательно сверьте точный ИНН, регномер и официальный домен.'
          : 'Организация имеет действующий статус в Государственном реестре МФО Банка России. Оформляйте заявку только на официальных доменах из карточки ниже.',
      matchedDomain: null,
      cloneHint: null,
      cards: orderedCards,
      syncedAt,
      checkedAt: referenceDate.toISOString(),
    };
  }

  if (warningCards.length > 0) {
    return {
      query: parsedQuery.raw,
      queryKind: parsedQuery.kind,
      verdict: 'BLACKLIST_WARNING',
      summaryTitle: 'Опасно: найдено совпадение в чёрном списке Банка России',
      summaryDetail:
        'Организация или бренд включены в предупредительный список Банка России с признаками нелегальной деятельности. Взаимодействие с ней несёт высокий финансовый риск.',
      matchedDomain: null,
      cloneHint: null,
      cards: orderedCards,
      syncedAt,
      checkedAt: referenceDate.toISOString(),
    };
  }

  if (excludedCards.length > 0) {
    return {
      query: parsedQuery.raw,
      queryKind: parsedQuery.kind,
      verdict: 'EXCLUDED_FROM_REGISTRY',
      summaryTitle: 'Организация исключена из реестра МФО Банка России',
      summaryDetail:
        'Компания утратила статус микрофинансовой организации и не вправе выдавать новые займы. Обязательства по ранее заключённым договорам при этом не аннулируются автоматически — уточняйте статус долга у правопреемника или по реквизитам договора.',
      matchedDomain: null,
      cloneHint: null,
      cards: orderedCards,
      syncedAt,
      checkedAt: referenceDate.toISOString(),
    };
  }

  return {
    query: parsedQuery.raw,
    queryKind: parsedQuery.kind,
    verdict: 'NOT_FOUND',
    summaryTitle: 'Организация не найдена в реестре МФО и списке нелегалов ЦБ РФ',
    summaryDetail:
      'По запросу нет совпадений ни в реестре микрофинансовых организаций, ни в предупредительном списке ЦБ РФ. Проверьте точность ИНН/ОГРН или введите название без организационно-правовой формы (например, без «ООО» и «МКК»).',
    matchedDomain: null,
    cloneHint: null,
    cards: [],
    syncedAt,
    checkedAt: referenceDate.toISOString(),
  };
}

function mapDbMfoRow(row: typeof cbrMfoRegistry.$inferSelect): MfoRegistryCandidate {
  const status: MfoStatus = row.status === 'active' ? 'active' : 'excluded';
  const mfoType: MfoType =
    row.mfoType === 'mfk' || row.mfoType === 'mkk' ? row.mfoType : 'unknown';
  return {
    regNumber: row.regNumber,
    status,
    mfoType,
    inn: row.inn,
    ogrn: row.ogrn,
    fullName: row.fullName,
    shortName: row.shortName,
    officialDomains: row.officialDomains ?? [],
    officialEtld1: row.officialEtld1 ?? [],
    address: row.address,
    phone: row.phone,
    email: row.email,
    registeredAt: row.registeredAt,
    excludedAt: row.excludedAt,
  };
}

function mapDbWarningRow(row: typeof cbrWarningList.$inferSelect): WarningListCandidate {
  return {
    externalId: row.externalId,
    name: row.name,
    inn: row.inn,
    domains: row.domains ?? [],
    socialHandles: row.socialHandles ?? [],
    signs: row.signs ?? [],
    region: row.region,
    address: row.address,
    isLiquidated: row.isLiquidated,
    addedAt: row.addedAt,
    sourceUpdatedAt: row.sourceUpdatedAt,
  };
}

function escapeSqlLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export async function runMfoCheck(
  rawQuery: string,
  referenceDate: Date = new Date(),
): Promise<MfoCheckResponse> {
  const parsed = detectQueryKind(rawQuery);
  const { db } = await import('@/db');

  let registryRows: MfoRegistryCandidate[] = [];
  let warningRows: WarningListCandidate[] = [];
  let similarActiveForDomain: MfoRegistryCandidate[] = [];

  if (parsed.kind === 'inn' && parsed.digits) {
    const [mfoDb, warnDb] = await Promise.all([
      db.select().from(cbrMfoRegistry).where(eq(cbrMfoRegistry.inn, parsed.digits)).limit(10),
      db.select().from(cbrWarningList).where(eq(cbrWarningList.inn, parsed.digits)).limit(10),
    ]);
    registryRows = mfoDb.map(mapDbMfoRow);
    warningRows = warnDb.map(mapDbWarningRow);
  } else if ((parsed.kind === 'ogrn' || parsed.kind === 'reg_number') && parsed.digits) {
    const mfoDb = await db
      .select()
      .from(cbrMfoRegistry)
      .where(or(eq(cbrMfoRegistry.regNumber, parsed.digits), eq(cbrMfoRegistry.ogrn, parsed.digits)))
      .limit(10);
    registryRows = mfoDb.map(mapDbMfoRow);
  } else if (parsed.kind === 'social' && parsed.socialHandle) {
    const handle = parsed.socialHandle;
    const warnDb = await db
      .select()
      .from(cbrWarningList)
      .where(sql`${cbrWarningList.socialHandles} @> ARRAY[${handle}]::text[]`)
      .limit(10);
    warningRows = warnDb.map(mapDbWarningRow);
  } else if (parsed.kind === 'domain' && parsed.domain) {
    const candidates = parsed.domainCandidateHosts;
    const candidatesSql = sql`ARRAY[${sql.join(
      candidates.map((c) => sql`${c}`),
      sql`, `,
    )}]::text[]`;

    const mfoDomainCond = parsed.etld1
      ? sql`(${cbrMfoRegistry.officialDomains} && ${candidatesSql} OR ${cbrMfoRegistry.officialEtld1} @> ARRAY[${parsed.etld1}]::text[])`
      : sql`${cbrMfoRegistry.officialDomains} && ${candidatesSql}`;

    const [mfoDb, warnDb] = await Promise.all([
      db.select().from(cbrMfoRegistry).where(mfoDomainCond).limit(10),
      db
        .select()
        .from(cbrWarningList)
        .where(sql`${cbrWarningList.domains} && ${candidatesSql}`)
        .limit(10),
    ]);
    registryRows = mfoDb.map(mapDbMfoRow);
    warningRows = warnDb.map(mapDbWarningRow);

    // If neither active MFO nor blacklist matched, check if domain stem mimics an active MFO brand
    if (registryRows.filter((r) => r.status === 'active').length === 0 && warningRows.length === 0) {
      const stemTokens = extractDomainStemTokens(parsed.domain).filter(
        (token) => !SUSPICIOUS_DOMAIN_RE.test(token),
      );
      if (stemTokens.length > 0) {
        const stemQuery = stemTokens.join(' ');
        const stemLike = `%${escapeSqlLike(stemTokens[0] ?? '')}%`;
        const simDb = await db
          .select()
          .from(cbrMfoRegistry)
          .where(
            sql`${cbrMfoRegistry.status} = 'active' AND (
              ${cbrMfoRegistry.searchText} ILIKE ${stemLike}
              OR similarity(${cbrMfoRegistry.searchText}, ${stemQuery}) > 0.35
            )`,
          )
          .orderBy(sql`similarity(${cbrMfoRegistry.searchText}, ${stemQuery}) DESC`)
          .limit(3);
        similarActiveForDomain = simDb.map(mapDbMfoRow);
      }
    }
  } else if (parsed.searchText.length >= 2) {
    const normalized = parsed.searchText;
    const likePattern = `%${escapeSqlLike(normalized)}%`;
    const minSim = normalized.length <= 4 ? 0.45 : 0.3;

    const [mfoDb, warnDb] = await Promise.all([
      db
        .select()
        .from(cbrMfoRegistry)
        .where(
          sql`${cbrMfoRegistry.searchText} ILIKE ${likePattern} OR similarity(${cbrMfoRegistry.searchText}, ${normalized}) >= ${minSim}`,
        )
        .orderBy(
          sql`CASE WHEN ${cbrMfoRegistry.status} = 'active' THEN 0 ELSE 1 END ASC`,
          sql`CASE WHEN ${cbrMfoRegistry.searchText} = ${normalized} THEN 0 WHEN ${cbrMfoRegistry.searchText} ILIKE ${likePattern} THEN 1 ELSE 2 END ASC`,
          sql`similarity(${cbrMfoRegistry.searchText}, ${normalized}) DESC`,
        )
        .limit(10),
      db
        .select()
        .from(cbrWarningList)
        .where(
          sql`${cbrWarningList.searchText} ILIKE ${likePattern} OR similarity(${cbrWarningList.searchText}, ${normalized}) >= ${minSim}`,
        )
        .orderBy(
          sql`CASE WHEN ${cbrWarningList.searchText} = ${normalized} THEN 0 WHEN ${cbrWarningList.searchText} ILIKE ${likePattern} THEN 1 ELSE 2 END ASC`,
          sql`similarity(${cbrWarningList.searchText}, ${normalized}) DESC`,
        )
        .limit(10),
    ]);
    registryRows = mfoDb.map(mapDbMfoRow);
    warningRows = warnDb.map(mapDbWarningRow);
  }

  const latestSync = await db
    .select({ finishedAt: cbrSyncRuns.finishedAt })
    .from(cbrSyncRuns)
    .where(eq(cbrSyncRuns.status, 'SUCCESS'))
    .orderBy(desc(cbrSyncRuns.finishedAt))
    .limit(1);

  const syncedAt = latestSync[0]?.finishedAt ? latestSync[0].finishedAt.toISOString() : null;

  return evaluateMfoCheckMatches({
    parsedQuery: parsed,
    registryMatches: registryRows,
    warningMatches: warningRows,
    similarActiveForDomain,
    syncedAt,
    referenceDate,
  });
}

export async function getCbrMarketSummary(): Promise<CbrMarketSummary | null> {
  try {
    const { db } = await import('@/db');
    const [mfoCounts, warnCounts, latestSync] = await Promise.all([
      db
        .select({
          activeTotal: sql<number>`COUNT(*) FILTER (WHERE ${cbrMfoRegistry.status} = 'active')::int`,
          activeMfk: sql<number>`COUNT(*) FILTER (WHERE ${cbrMfoRegistry.status} = 'active' AND ${cbrMfoRegistry.mfoType} = 'mfk')::int`,
          activeMkk: sql<number>`COUNT(*) FILTER (WHERE ${cbrMfoRegistry.status} = 'active' AND ${cbrMfoRegistry.mfoType} = 'mkk')::int`,
          excluded: sql<number>`COUNT(*) FILTER (WHERE ${cbrMfoRegistry.status} = 'excluded')::int`,
        })
        .from(cbrMfoRegistry),
      db
        .select({
          total: sql<number>`COUNT(*)::int`,
        })
        .from(cbrWarningList),
      db
        .select({ finishedAt: cbrSyncRuns.finishedAt })
        .from(cbrSyncRuns)
        .where(eq(cbrSyncRuns.status, 'SUCCESS'))
        .orderBy(desc(cbrSyncRuns.finishedAt))
        .limit(1),
    ]);

    const activeTotalCount = mfoCounts[0]?.activeTotal ?? 0;
    const warningListCount = warnCounts[0]?.total ?? 0;
    if (activeTotalCount === 0 && warningListCount === 0) {
      return null;
    }

    return {
      activeTotalCount,
      activeMfkCount: mfoCounts[0]?.activeMfk ?? 0,
      activeMkkCount: mfoCounts[0]?.activeMkk ?? 0,
      excludedCount: mfoCounts[0]?.excluded ?? 0,
      warningListCount,
      syncedAt: latestSync[0]?.finishedAt ? latestSync[0].finishedAt.toISOString() : null,
    };
  } catch {
    return null;
  }
}
