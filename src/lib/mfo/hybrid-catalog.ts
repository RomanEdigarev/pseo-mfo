import { normalizeInn } from '@/lib/cbr/normalize';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { getMfoDisplayName } from './content';
import { getAllMfoEntities } from './directory-store';
import {
  getComplaintsSortWeight,
  sortHybridReferenceMfo,
  SSR_INITIAL_REFERENCE_CARDS,
  type HybridReferenceMfoItem,
} from './hybrid-types';
import type { ComplaintsTier, MfoEntity } from './types';

export {
  getComplaintsSortWeight,
  sortHybridReferenceMfo,
  SSR_INITIAL_REFERENCE_CARDS,
  type HybridReferenceMfoItem,
};

/**
 * Ключевые коммерческие витрины МФО (/zaimy/[slug]), подключённые к гибридному каталогу.
 * Исключительно реальные RU-слаги RF-МФО (без кредитных карт, рефинансирования и СНГ).
 */
export const HYBRID_CATALOG_SLUGS = [
  'posle-bankrotstva',
  's-vysokim-odobreniem',
  'bez-proverok',
  's-plohoy-ki',
  's-dolgami-fssp',
  'pod-0-procentov',
  'bez-otkaza',
  'onlayn-na-kartu',
  'novye-mfo-2026',
  'srochno',
  'kruglosutochno-nochyu',
  'po-pasportu',
  'po-sbp',
  'do-zarplaty-bystro',
  'bez-zvonkov',
  'do-100000',
  '50000-rubley',
  'dolgosrochnye-na-mesyacy',
  'top-mfo',
  'vse-mfo-rossii',
  '3000-rubley',
  '5000-rubley',
  '7000-rubley',
  'na-7-dney',
  'na-14-dney',
  'na-kartu-mir',
  'na-yoomoney',
  'cherez-gosuslugi',
  'bez-oficialnogo-dohoda',
  'bez-strahovki-i-podpisok',
  'dlya-ip',
  'samozanyatym',
  's-prosrochkami-proverka',
] as const;

export type HybridCatalogSlug = (typeof HYBRID_CATALOG_SLUGS)[number];

const HYBRID_CATALOG_SLUG_SET: ReadonlySet<string> = new Set(HYBRID_CATALOG_SLUGS);

const BANKRUPTCY_AND_RISK_SLUGS: ReadonlySet<string> = new Set([
  'posle-bankrotstva',
  's-dolgami-fssp',
  's-vysokim-odobreniem',
  'bez-proverok',
  's-plohoy-ki',
  'bez-otkaza',
  's-prosrochkami-proverka',
  'bez-oficialnogo-dohoda',
]);

const LARGE_AND_LONGTERM_SLUGS: ReadonlySet<string> = new Set([
  'do-100000',
  '50000-rubley',
  'dolgosrochnye-na-mesyacy',
]);

const SMALL_SHORT_SLUGS: ReadonlySet<string> = new Set([
  '3000-rubley',
  '5000-rubley',
  '7000-rubley',
  'na-7-dney',
  'na-14-dney',
]);

const CLEAN_TRANSPARENT_SLUGS: ReadonlySet<string> = new Set([
  'bez-strahovki-i-podpisok',
  'cherez-gosuslugi',
  'dlya-ip',
  'samozanyatym',
]);

const CATEGORY_SHORT_TITLES: Readonly<Record<HybridCatalogSlug, string>> = {
  'posle-bankrotstva': 'Займы после банкротства',
  's-vysokim-odobreniem': 'Займы с высоким одобрением',
  'bez-proverok': 'Займы с быстрой проверкой',
  's-plohoy-ki': 'Займы с плохой КИ',
  's-dolgami-fssp': 'Займы при долгах ФССП',
  'pod-0-procentov': 'Займы под 0%',
  'bez-otkaza': 'Займы онлайн на карту',
  'onlayn-na-kartu': 'Займы онлайн на карту',
  'novye-mfo-2026': 'Новые и малоизвестные МФО',
  srochno: 'Срочные займы на карту',
  'kruglosutochno-nochyu': 'Круглосуточные займы 24/7',
  'po-pasportu': 'Займы по паспорту',
  'po-sbp': 'Займы по СБП',
  'do-zarplaty-bystro': 'Займы до зарплаты',
  'bez-zvonkov': 'Займы без звонков',
  'do-100000': 'Займы до 100 000 ₽',
  '50000-rubley': 'Долгосрочные займы 50 000 ₽',
  'dolgosrochnye-na-mesyacy': 'Долгосрочные займы на месяцы',
  'top-mfo': 'Топ надёжных МФО по жалобам ЦБ',
  'vse-mfo-rossii': 'Все действующие МФО реестра ЦБ',
  '3000-rubley': 'Займы 3 000 ₽ на карту',
  '5000-rubley': 'Займы 5 000 ₽ до зарплаты',
  '7000-rubley': 'Займы 7 000 ₽ на карту',
  'na-7-dney': 'Займы на 7 дней до зарплаты',
  'na-14-dney': 'Займы на 14 дней онлайн',
  'na-kartu-mir': 'Займы на карту МИР',
  'na-yoomoney': 'Займы на ЮMoney',
  'cherez-gosuslugi': 'Займы через Госуслуги',
  'bez-oficialnogo-dohoda': 'Займы без справок о доходе',
  'bez-strahovki-i-podpisok': 'Займы без страховок и подписок',
  'dlya-ip': 'Займы для ИП онлайн',
  samozanyatym: 'Займы для самозанятых',
  's-prosrochkami-proverka': 'Займы при просрочках: проверка',
};

export interface HybridPartnerExclusionInput {
  inn?: string | null;
  ogrn?: string | null;
  slug?: string | null;
  cbrProfile?: {
    dossierSlug?: string | null;
  } | null;
}

export interface HybridCatalogOptions {
  /** Количество справочных МФО (по умолчанию 32; в пределах 25–40). */
  limit?: number;
  /** Максимально допустимый индекс жалоб ЦБ РФ (по умолчанию 5.0 по политике «Опоры»). */
  maxComplaintIndex?: number;
  /** Инъекция сущностей для детерминированных unit-тестов. */
  entities?: readonly MfoEntity[];
}

export const DEFAULT_HYBRID_REFERENCE_LIMIT = 32;
export const MIN_HYBRID_REFERENCE_LIMIT = 25;
export const MAX_HYBRID_REFERENCE_LIMIT = 40;
export const DEFAULT_MAX_COMPLAINT_INDEX = 5.0;

export function normalizeHybridSlug(rawSlug: string): string {
  return rawSlug.trim().replace(/^zaimy-/u, '');
}

export function isHybridCatalogSlug(rawSlug: string): boolean {
  return HYBRID_CATALOG_SLUG_SET.has(normalizeHybridSlug(rawSlug));
}

export function getHybridCategoryShortTitle(rawSlug: string, fallbackH1: string): string {
  const normalized = normalizeHybridSlug(rawSlug) as HybridCatalogSlug;
  return CATEGORY_SHORT_TITLES[normalized] ?? fallbackH1;
}

/**
 * Детерминированный 32-битный FNV-1a хеш для стабильного анти-клон ранжирования без Math.random().
 */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function getComplaintsBand(tier: ComplaintsTier): number {
  switch (tier) {
    case 'unranked':
      return 0;
    case 'green':
      return 1;
    case 'yellow':
      return 2;
    case 'red':
      return 3;
  }
}

function isEntityBlocked(entity: MfoEntity): boolean {
  if (isBlockedBrandText(entity.legalName)) return true;
  if (entity.brandName && isBlockedBrandText(entity.brandName)) return true;
  if (entity.shortName && isBlockedBrandText(entity.shortName)) return true;
  if (entity.website && isBlockedBrandText(entity.website)) return true;
  return false;
}

function toHybridReferenceItem(entity: MfoEntity): HybridReferenceMfoItem {
  return {
    kind: 'reference',
    slug: entity.slug,
    ogrn: entity.ogrn,
    inn: entity.inn,
    regNumber: entity.regNumber,
    displayName: getMfoDisplayName(entity),
    legalName: entity.legalName,
    type: entity.type,
    wave: entity.wave,
    marketAgeYears: entity.marketAgeYears,
    registeredAt: entity.registeredAt,
    region: entity.region,
    complaints: {
      indexValue: entity.complaints.indexValue,
      tier: entity.complaints.tier,
      periodLabel: entity.complaints.periodLabel,
    },
    ebsRequiredNow: entity.regulation.ebsRequiredNow,
    ebsDeadline: entity.regulation.ebsDeadline,
    lastVerifiedAt: entity.lastVerifiedAt,
    erid: null,
  };
}

function computeThemeBand(slug: string, entity: MfoEntity): number {
  const isClean = entity.complaints.tier === 'unranked' || entity.complaints.tier === 'green';
  const age = entity.marketAgeYears ?? 0;

  if (BANKRUPTCY_AND_RISK_SLUGS.has(slug)) {
    // Приоритет: действующие онлайн-МКК (без ЕБС до 01.03.2027) + низкие жалобы + стаж
    const isNoEbsMkk = entity.type === 'MKK' && !entity.regulation.ebsRequiredNow;
    if (isNoEbsMkk && isClean && entity.wave === 1) return 0;
    if (isNoEbsMkk && isClean && entity.wave === 2 && age >= 5) return 1;
    if (isNoEbsMkk && isClean && entity.wave === 2) return 2;
    if (isNoEbsMkk && entity.wave <= 2) return 3;
    if (isClean && entity.wave === 1) return 4;
    if (entity.wave <= 2) return 5;
    return 6;
  }

  if (LARGE_AND_LONGTERM_SLUGS.has(slug)) {
    // Приоритет: МФК (лимит до 1 млн ₽ по 151-ФЗ), затем опытные МКК с чистой репутацией
    if (entity.type === 'MFK' && isClean) return 0;
    if (entity.type === 'MFK') return 1;
    if (isClean && entity.wave === 1 && age >= 5) return 2;
    if (isClean && entity.wave === 2 && age >= 7) return 3;
    if (entity.wave <= 2) return 4;
    return 5;
  }

  if (SMALL_SHORT_SLUGS.has(slug)) {
    // Короткие займы до зарплаты: фокус на действующих МКК с чистой репутацией и без ЕБС до 2027
    if (entity.type === 'MKK' && isClean && entity.wave === 1) return 0;
    if (entity.type === 'MKK' && isClean && entity.wave === 2 && age >= 3) return 1;
    if (isClean && entity.wave === 1) return 2;
    if (isClean && entity.wave === 2) return 3;
    if (entity.wave <= 2) return 4;
    return 5;
  }

  if (CLEAN_TRANSPARENT_SLUGS.has(slug)) {
    // Прозрачные условия / Госуслуги / ИП и самозанятые: сначала компании вне антирэнкинга ЦБ со стажем >= 7 лет
    const isUnranked = entity.complaints.tier === 'unranked';
    if (isUnranked && age >= 7 && entity.wave === 1) return 0;
    if (isUnranked && age >= 7 && entity.wave === 2) return 1;
    if (isClean && entity.wave === 1) return 2;
    if (isClean && entity.wave === 2) return 3;
    if (entity.wave <= 2) return 4;
    return 5;
  }

  if (slug === 'novye-mfo-2026') {
    // Для «новых МФО»: сначала действующие молодые МФО (стаж <= 6 лет) с чистыми жалобами
    if (isClean && entity.wave <= 2 && age > 0 && age <= 6) return 0;
    if (isClean && entity.wave === 1) return 1;
    if (isClean && entity.wave === 2) return 2;
    if (entity.wave <= 2) return 3;
    return 4;
  }

  // Остальные ключевые витрины: баланс Wave 1 + Wave 2, чистые жалобы и стаж
  if (isClean && entity.wave === 1) return 0;
  if (isClean && entity.wave === 2 && age >= 5) return 1;
  if (isClean && entity.wave === 2) return 2;
  if (entity.wave === 1) return 3;
  if (entity.wave === 2) return 4;
  return 5;
}

/**
 * Подбирает 25–40 нейтральных действующих МФО из реестра ЦБ РФ для гибридной витрины.
 * Строго детерминировано (без Math.random), без дублей с партнёрскими офферами,
 * без BlackList/исключённых и с защитой от клонирования наборов между категориями.
 */
export function getHybridReferenceMfo(
  categorySlug: string,
  partnerOffers: readonly HybridPartnerExclusionInput[],
  options: HybridCatalogOptions = {},
): HybridReferenceMfoItem[] {
  const slug = normalizeHybridSlug(categorySlug);
  const rawLimit = options.limit ?? DEFAULT_HYBRID_REFERENCE_LIMIT;
  const limit = Math.max(
    MIN_HYBRID_REFERENCE_LIMIT,
    Math.min(MAX_HYBRID_REFERENCE_LIMIT, Math.trunc(rawLimit)),
  );
  const maxComplaintIndex = options.maxComplaintIndex ?? DEFAULT_MAX_COMPLAINT_INDEX;
  const sourceEntities = options.entities ?? getAllMfoEntities();

  const excludedInns = new Set<string>();
  const excludedOgrns = new Set<string>();
  const excludedSlugs = new Set<string>();

  for (const offer of partnerOffers) {
    const normInn = normalizeInn(offer.inn);
    if (normInn) excludedInns.add(normInn);
    const normOgrn = offer.ogrn?.replace(/\D+/g, '') ?? '';
    if (normOgrn.length >= 13) excludedOgrns.add(normOgrn);
    if (offer.slug) excludedSlugs.add(offer.slug.trim().toLowerCase());
    if (offer.cbrProfile?.dossierSlug) {
      excludedSlugs.add(offer.cbrProfile.dossierSlug.trim().toLowerCase());
    }
  }

  const eligible = sourceEntities.filter((entity) => {
    if (entity.status !== 'active') return false;
    if (entity.commercial.isPartner) return false;
    if (entity.regulation.inBlacklist) return false;
    if (entity.website === null) return false;
    if (entity.qualityScore < 6) return false;
    if (entity.complaints.indexValue !== null && entity.complaints.indexValue > maxComplaintIndex) {
      return false;
    }

    const normInn = normalizeInn(entity.inn);
    if (normInn && excludedInns.has(normInn)) return false;
    if (entity.ogrn && excludedOgrns.has(entity.ogrn)) return false;
    if (excludedSlugs.has(entity.slug.toLowerCase())) return false;
    if (isEntityBlocked(entity)) return false;

    return true;
  });

  if (eligible.length === 0) return [];

  // Для каждой категории формируем приоритетные группы, а внутри каждой группы
  // упорядочиваем по детерминированному хешу (categorySlug + OGRN), чтобы наборы
  // разных витрин заметно отличались, оставаясь полностью воспроизводимыми в SSR.
  const ranked = eligible
    .map((entity) => ({
      entity,
      themeBand: computeThemeBand(slug, entity),
      complaintsBand: getComplaintsBand(entity.complaints.tier),
      hash: fnv1a32(`${slug}:${entity.ogrn || entity.slug}`),
    }))
    .sort((a, b) => {
      if (a.themeBand !== b.themeBand) return a.themeBand - b.themeBand;
      if (a.complaintsBand !== b.complaintsBand) return a.complaintsBand - b.complaintsBand;
      if (a.hash !== b.hash) return a.hash - b.hash;
      return a.entity.slug.localeCompare(b.entity.slug);
    });

  // Отбираем квоту: до ~12 лучших Wave 1 + добор уникальными Wave 2 до `limit`,
  // чтобы одновременно ссылаться на индексируемые досье Wave 1 и не дублировать
  // один и тот же состав справочника на всех категориях.
  const wave1Quota = LARGE_AND_LONGTERM_SLUGS.has(slug)
    ? Math.min(18, Math.floor(limit * 0.56))
    : Math.min(12, Math.floor(limit * 0.38));

  const picked: MfoEntity[] = [];
  const pickedSlugs = new Set<string>();

  for (const entry of ranked) {
    if (picked.length >= wave1Quota) break;
    if (entry.entity.wave === 1 && !pickedSlugs.has(entry.entity.slug)) {
      picked.push(entry.entity);
      pickedSlugs.add(entry.entity.slug);
    }
  }

  for (const entry of ranked) {
    if (picked.length >= limit) break;
    if (entry.entity.wave === 2 && !pickedSlugs.has(entry.entity.slug)) {
      picked.push(entry.entity);
      pickedSlugs.add(entry.entity.slug);
    }
  }

  // Если пул меньше (например, в компактных тестовых фикстурах), добираем оставшимися подходящими.
  for (const entry of ranked) {
    if (picked.length >= limit) break;
    if (!pickedSlugs.has(entry.entity.slug)) {
      picked.push(entry.entity);
      pickedSlugs.add(entry.entity.slug);
    }
  }

  return picked.map(toHybridReferenceItem);
}

export interface FlagshipBankruptcyMetadata {
  title: string;
  h1: string;
  description: string;
}

/**
 * Усиленные метатеги и H1 для флагманской витрины /zaimy/posle-bankrotstva.
 * Длина title укладывается в <= 75 (рекомендовано <= 68), description <= 175 (рекомендовано <= 165).
 */
export function getFlagshipBankruptcyMeta(
  totalCount: number,
  partnersCount: number,
): FlagshipBankruptcyMetadata {
  const safeTotal = Math.max(1, Math.trunc(totalCount));
  const safePartners = Math.max(0, Math.trunc(partnersCount));

  return {
    title: `Займы для банкротов после банкротства — ${safeTotal} МФО ЦБ | Опора`,
    h1: 'Займы для банкротов: проверенные МФО после процедуры банкротства',
    description: `Подборка ${safeTotal} легальных МФО из реестра ЦБ РФ для банкротов: ${safePartners} программ с ПСК + справочник. Фильтр по жалобам ЦБ, ЕБС-2027 и ст. 213.30.`,
  };
}
