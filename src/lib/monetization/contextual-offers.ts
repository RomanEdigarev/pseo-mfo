import type { OfferCardOffer } from '@/components/offer-card';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { computeOfferProfitScore } from '@/lib/mfo/offer-sorting';
import type { PublicOffer } from '@/lib/offer-publication';
import {
  clusterPaths,
  creditCardsHubPath,
  pseoPath,
  type DocumentBuilderSlug,
} from '@/lib/pseo/urls';

export type ContextualOfferPreset =
  | 'fssp'
  | 'anti_broker'
  | 'mfo_alternative'
  | 'credit_cards';

export interface ContextualOfferPool {
  mfoOffers: readonly PublicMfoOffer[];
  partnerOffers: readonly PublicOffer[];
}

export interface ContextualOfferCopy {
  heading: string;
  subheading: string;
  ctaHref: string;
  ctaLabel: string;
}

const VALID_PAGE_SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const EXCLUDED_CIS_SLUGS = new Set(['baibol-mfo', 'finmi-nerezidentam']);
const EXCLUDED_CIS_TAGS = new Set(['non_resident_only', 'citizenship_kg_tj_uz']);

function isCisOnlyOffer(offer: Pick<PublicMfoOffer, 'slug' | 'intentTags'>): boolean {
  if (EXCLUDED_CIS_SLUGS.has(offer.slug)) return true;
  return Boolean(offer.intentTags?.some((tag) => EXCLUDED_CIS_TAGS.has(tag)));
}

function normalizeInnDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D+/gu, '');
  return digits.length === 10 || digits.length === 12 ? digits : null;
}

/**
 * Приводит произвольный slug страницы к безопасному значению для `clickAttribution.pageSlug`
 * (строго `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`, длина <= 100), исключая HTTP 400 на `/api/go/`.
 */
export function toSafeAttributionPageSlug(raw: string): string {
  const normalized = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/gu, '-')
    .replace(/-{2,}/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 100)
    .replace(/-+$/gu, '');

  if (!normalized || !VALID_PAGE_SLUG_RE.test(normalized)) {
    return 'direct';
  }
  return normalized;
}

export function resolveDocumentOfferPreset(slug: DocumentBuilderSlug): ContextualOfferPreset {
  switch (slug) {
    case 'vozvrat-podpiski-brokera':
    case 'vozvrat-strahovki-mfo':
      return 'anti_broker';
    case 'otmena-sudebnogo-prikaza':
    case 'sohranenie-pm-cherez-sud':
    case 'otkaz-ot-zvonkov-kollektorov':
      return 'fssp';
  }
}

export function resolveNewsOfferPreset(
  category: string,
  slug: string,
): ContextualOfferPreset {
  const normalizedSlug = slug.toLowerCase();
  if (
    category === 'dolgi' ||
    /(?:fssp|bankrot|pristav|dolg|kollektor|sudebn|pm-)/u.test(normalizedSlug)
  ) {
    return 'fssp';
  }
  if (
    category === 'karty' ||
    /(?:kart|kreditk|greys|refinans)/u.test(normalizedSlug)
  ) {
    return 'credit_cards';
  }
  if (
    category === 'bezopasnost' ||
    /(?:broker|podpisk|nelegal|chernyj|spisok|blacklist)/u.test(normalizedSlug)
  ) {
    return 'anti_broker';
  }
  return 'mfo_alternative';
}

export function resolveScenarioOfferPreset(
  slug: string,
  filterCategories?: readonly string[],
): ContextualOfferPreset {
  const normalizedSlug = slug.toLowerCase();
  if (/(?:fssp|pristav|st-46|bankrot|sudebn|kollektor|arest|spisani|pm)/u.test(normalizedSlug)) {
    return 'fssp';
  }
  if (/(?:broker|podpisk|strahovk|spisali|otpisat)/u.test(normalizedSlug)) {
    return 'anti_broker';
  }
  if (
    /(?:kart|greys|kreditk|refinans|perevod)/u.test(normalizedSlug) ||
    (Boolean(filterCategories?.length) &&
      !filterCategories?.includes('mfo') &&
      (filterCategories?.includes('credit_card') || filterCategories?.includes('refinance')))
  ) {
    return 'credit_cards';
  }
  return 'mfo_alternative';
}

export function getContextualOfferCopy(preset: ContextualOfferPreset): ContextualOfferCopy {
  switch (preset) {
    case 'fssp':
      return {
        heading: 'Рефинансирование и банковские решения при долговой нагрузке',
        subheading:
          'Прямые предложения лицензированных банков и кредиторов без платных посредников. Оценивайте свои финансовые возможности и риски.',
        ctaHref: pseoPath('mfo_intent', 'refinansirovanie-mikrozaymov-s-prosrochkami'),
        ctaLabel: 'Все варианты рефинансирования',
      };
    case 'anti_broker':
      return {
        heading: 'Прямые предложения из реестра ЦБ РФ — без подписок и брокеров',
        subheading:
          'Подача заявки напрямую кредитору бесплатна (0 ₽) и не требует оплаты платной подписки за подбор.',
        ctaHref: pseoPath('mfo_intent', 'bez-strahovki-i-podpisok'),
        ctaLabel: 'Все прямые МФО без подписок',
      };
    case 'credit_cards':
      return {
        heading: 'Кредитные карты с льготным периодом и рефинансирование',
        subheading:
          'Банковские карты и рефинансирование не подпадают под требования биометрии ЕБС для МКК и лимит 545-ФЗ.',
        ctaHref: creditCardsHubPath,
        ctaLabel: 'Смотреть все кредитные карты',
      };
    case 'mfo_alternative':
      return {
        heading: 'Проверенные МФО из реестра ЦБ РФ и банковские карты',
        subheading:
          'Действующие кредиторы с подтверждённым регномером Банка России, раскрытой ПСК и онлайн-оформлением.',
        ctaHref: clusterPaths.mfo_intent,
        ctaLabel: 'Открыть полный каталог',
      };
  }
}

function rankMfoForContext(mfoOffers: readonly PublicMfoOffer[]): PublicMfoOffer[] {
  return mfoOffers
    .filter((offer) => !isCisOnlyOffer(offer))
    .sort((a, b) => {
      const scoreDiff = computeOfferProfitScore(b) - computeOfferProfitScore(a);
      if (scoreDiff !== 0) return scoreDiff;
      return b.priorityWeight - a.priorityWeight || a.id - b.id;
    });
}

/**
 * Детерминированный profit-first отбор 2–3 контекстных офферов без дублей по `id`.
 */
export function selectContextualOffers(
  pool: ContextualOfferPool,
  preset: ContextualOfferPreset,
  limit = 3,
): OfferCardOffer[] {
  const safeLimit = Math.max(0, Math.min(6, Math.trunc(limit)));
  if (safeLimit === 0) return [];

  const rankedMfo = rankMfoForContext(pool.mfoOffers);
  const zeroPctMfo = rankedMfo.filter((o) => o.isZeroPercentFirstLoan);
  const bflOffers = pool.partnerOffers.filter((o) => o.category === 'bfl');
  const refinanceOffers = pool.partnerOffers.filter((o) => o.category === 'refinance');
  const creditCards = pool.partnerOffers.filter((o) => o.category === 'credit_card');

  const selected: OfferCardOffer[] = [];
  const seenIds = new Set<number>();

  const pushFrom = (source: readonly OfferCardOffer[], maxAdd: number) => {
    let added = 0;
    for (const item of source) {
      if (selected.length >= safeLimit || added >= maxAdd) break;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      selected.push(item);
      added += 1;
    }
  };

  switch (preset) {
    case 'fssp':
      pushFrom(bflOffers, 2);
      pushFrom(refinanceOffers, 2);
      pushFrom(creditCards, safeLimit);
      if (selected.length < Math.min(2, safeLimit)) {
        pushFrom(rankedMfo, safeLimit);
      }
      break;

    case 'anti_broker':
      pushFrom(zeroPctMfo, Math.min(2, safeLimit));
      pushFrom(creditCards, 1);
      pushFrom(rankedMfo, safeLimit);
      pushFrom(creditCards, safeLimit);
      pushFrom(refinanceOffers, safeLimit);
      break;

    case 'credit_cards':
      pushFrom(creditCards, safeLimit);
      pushFrom(refinanceOffers, safeLimit);
      pushFrom(rankedMfo, safeLimit);
      break;

    case 'mfo_alternative':
      pushFrom(rankedMfo, Math.min(2, safeLimit));
      pushFrom(creditCards, 1);
      pushFrom(rankedMfo, safeLimit);
      pushFrom(refinanceOffers, safeLimit);
      break;
  }

  return selected;
}

/**
 * Для чекера `/kalkulyator/proverit-mfo`: если проверяемая организация совпала по ИНН
 * с активным партнёром из `allPartnerMfo`, закрепляет её карточку первой и добивает
 * альтернативами из `fallbackOffers`.
 */
export function pickCheckerResultOffers({
  allPartnerMfo,
  fallbackOffers,
  queriedInns,
  limit = 3,
}: {
  allPartnerMfo: readonly PublicMfoOffer[];
  fallbackOffers: readonly OfferCardOffer[];
  queriedInns: readonly (string | null | undefined)[];
  limit?: number;
}): OfferCardOffer[] {
  const safeLimit = Math.max(0, Math.min(6, Math.trunc(limit)));
  if (safeLimit === 0) return [];

  const normalizedTargets = new Set(
    queriedInns
      .map((inn) => normalizeInnDigits(inn))
      .filter((inn): inn is string => Boolean(inn)),
  );

  const selected: OfferCardOffer[] = [];
  const seenIds = new Set<number>();

  if (normalizedTargets.size > 0) {
    const matched = allPartnerMfo
      .filter((offer) => {
        const norm = normalizeInnDigits(offer.inn);
        return Boolean(norm && normalizedTargets.has(norm));
      })
      .sort((a, b) => computeOfferProfitScore(b) - computeOfferProfitScore(a) || a.id - b.id);

    for (const item of matched) {
      if (selected.length >= safeLimit) break;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      selected.push(item);
    }
  }

  for (const fallback of fallbackOffers) {
    if (selected.length >= safeLimit) break;
    if (seenIds.has(fallback.id)) continue;
    seenIds.add(fallback.id);
    selected.push(fallback);
  }

  return selected;
}
