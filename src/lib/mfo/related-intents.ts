import type { PageFilters, PublishedPage } from '../pseo/page-record';
import { getMfoIntentPreset, targetsNonResidents } from './intent';

export type IntentCohort = 'cis' | 'credit_card' | 'refinance' | 'pensioner' | 'mfo_core';

type IntentPage = Pick<PublishedPage, 'h1' | 'filterRulesJson' | 'contentJson'>;
type Candidate = { slug: string; page: IntentPage };
type RankedItem = {
  slug: string;
  h1: string;
  amountRub: number;
  payoutMethod: PageFilters['payoutMethod'];
  cohort: IntentCohort;
  locale: 'ru' | 'uz' | 'tg' | 'ky';
};

const MAX_CLUSTER_LINKS = 6;

const CIS_RU_PRIORITY = [
  'grazhdanam-sng',
  'nerezidentam',
  'grazhdanam-kazahstana',
  'kirgiziya',
  'tadzhikistan',
  'uzbekistan',
  'grazhdanam-belarusi',
  'inostrannym-grazhdanam-po-patentu',
  'inostrannym-grazhdanam-po-vnzh',
  'dlya-migrantov',
] as const;

function normalizeSlug(slug: string): string {
  return slug.replace(/^zaimy-/, '');
}

function getPageLocale(page: IntentPage): 'ru' | 'uz' | 'tg' | 'ky' {
  return page.contentJson.kind === 'mfo_intent' ? page.contentJson.locale ?? 'ru' : 'ru';
}

function getCisCountryLocale(slug: string): 'uz' | 'tg' | 'ky' | null {
  const normalized = normalizeSlug(slug);
  if (normalized === 'uzbekistan' || normalized.startsWith('uz-')) return 'uz';
  if (normalized === 'tadzhikistan' || normalized.startsWith('tj-')) return 'tg';
  if (normalized === 'kirgiziya' || normalized.startsWith('kg-')) return 'ky';
  return null;
}

function isGeneralCisSlug(slug: string): boolean {
  const normalized = normalizeSlug(slug);
  return normalized === 'grazhdanam-sng'
    || normalized === 'nerezidentam'
    || normalized === 'dlya-migrantov'
    || normalized.startsWith('inostrannym-grazhdanam-');
}

export function classifyIntentCohort(
  rules: Pick<PageFilters, 'categories' | 'nonResidentOnly'>,
  slug: string,
): IntentCohort {
  if (targetsNonResidents(rules, slug)) return 'cis';
  const hasMfo = rules.categories.includes('mfo');
  if (!hasMfo && rules.categories.includes('credit_card')) return 'credit_card';
  if (!hasMfo && rules.categories.includes('refinance')) return 'refinance';
  if (normalizeSlug(slug).includes('pensioner')) return 'pensioner';
  return 'mfo_core';
}

function getPreset(page: IntentPage) {
  const { contentJson, filterRulesJson } = page;
  return getMfoIntentPreset(filterRulesJson, contentJson.kind === 'mfo_intent' ? contentJson.costExample : undefined);
}

function cisRuRank(slug: string): number {
  const index = CIS_RU_PRIORITY.indexOf(normalizeSlug(slug) as (typeof CIS_RU_PRIORITY)[number]);
  return index === -1 ? CIS_RU_PRIORITY.length : index;
}

function rankCisNeighbors(current: Candidate, cisOthers: readonly RankedItem[]): RankedItem[] {
  const currentLocale = getPageLocale(current.page);
  const currentCountry = getCisCountryLocale(current.slug);
  const ruItems = cisOthers
    .filter((item) => item.locale === 'ru')
    .sort((a, b) => cisRuRank(a.slug) - cisRuRank(b.slug) || a.slug.localeCompare(b.slug));
  const localizedItems = cisOthers
    .filter((item) => item.locale !== 'ru')
    .sort((a, b) => a.slug.localeCompare(b.slug));

  if (currentLocale !== 'ru') {
    const sameLocale = localizedItems.filter((item) => item.locale === currentLocale);
    const matchingRu = ruItems.filter((item) => getCisCountryLocale(item.slug) === currentLocale);
    const remainingRu = ruItems.filter((item) => getCisCountryLocale(item.slug) !== currentLocale);
    return [...sameLocale, ...matchingRu, ...remainingRu].slice(0, MAX_CLUSTER_LINKS);
  }

  const relevantTranslations = currentCountry
    ? localizedItems.filter((item) => item.locale === currentCountry).slice(0, 2)
    : isGeneralCisSlug(current.slug)
      ? localizedItems.slice(0, 1)
      : [];

  const ruQuota = Math.max(0, MAX_CLUSTER_LINKS - relevantTranslations.length);
  const primaryRu = ruItems.slice(0, ruQuota);
  const selected = [...primaryRu, ...relevantTranslations];
  if (selected.length < MAX_CLUSTER_LINKS) {
    const used = new Set(selected.map(({ slug }) => slug));
    for (const item of [...ruItems, ...localizedItems]) {
      if (selected.length >= MAX_CLUSTER_LINKS) break;
      if (!used.has(item.slug)) {
        selected.push(item);
        used.add(item.slug);
      }
    }
  }
  return selected.slice(0, MAX_CLUSTER_LINKS);
}

function toPublicItem({ slug, h1, amountRub, payoutMethod }: RankedItem) {
  return { slug, h1, amountRub, payoutMethod };
}

export function getRelatedIntents(current: Candidate, candidates: readonly Candidate[]) {
  const { amountRub, payoutMethod } = getPreset(current.page);
  const currentCohort = classifyIntentCohort(current.page.filterRulesJson, current.slug);

  const others: RankedItem[] = candidates
    .filter(({ slug }) => slug !== current.slug)
    .map(({ slug, page }) => {
      const preset = getPreset(page);
      return {
        slug,
        h1: page.h1,
        amountRub: preset.amountRub,
        payoutMethod: preset.payoutMethod,
        cohort: classifyIntentCohort(page.filterRulesJson, slug),
        locale: getPageLocale(page),
      };
    });

  const byDistance = (a: RankedItem, b: RankedItem) =>
    Math.abs(a.amountRub - amountRub) - Math.abs(b.amountRub - amountRub) || a.slug.localeCompare(b.slug);

  if (currentCohort === 'cis') {
    const cisOthers = others.filter((item) => item.cohort === 'cis');
    return {
      amounts: rankCisNeighbors(current, cisOthers).map(toPublicItem),
      methods: [],
    };
  }

  if (currentCohort === 'credit_card' || currentCohort === 'refinance') {
    const sameCohort = others
      .filter((item) => item.cohort === currentCohort)
      .sort(byDistance)
      .slice(0, MAX_CLUSTER_LINKS);
    return {
      amounts: sameCohort.map(toPublicItem),
      methods: [],
    };
  }

  if (currentCohort === 'pensioner') {
    const sameCohort = others
      .filter((item) => item.cohort === 'pensioner')
      .sort(byDistance);
    const used = new Set(sameCohort.map(({ slug }) => slug));
    const fallback = others
      .filter((item) => item.cohort === 'mfo_core' && !used.has(item.slug))
      .sort((a, b) =>
        Number(b.payoutMethod === 'card_mir') - Number(a.payoutMethod === 'card_mir')
        || Number(Boolean(b.payoutMethod)) - Number(Boolean(a.payoutMethod))
        || byDistance(a, b),
      )
      .slice(0, Math.max(0, MAX_CLUSTER_LINKS - sameCohort.length));
    return {
      amounts: [...sameCohort, ...fallback].slice(0, MAX_CLUSTER_LINKS).map(toPublicItem),
      methods: [],
    };
  }

  const mfoEligible = others.filter((item) => item.cohort === 'mfo_core' || item.cohort === 'pensioner');
  const methods = mfoEligible
    .filter((item) => item.payoutMethod)
    .sort((a, b) =>
      Number(b.payoutMethod === payoutMethod) - Number(a.payoutMethod === payoutMethod) || byDistance(a, b),
    )
    .slice(0, 3);
  const methodSlugs = new Set(methods.map(({ slug }) => slug));
  const amounts = mfoEligible
    .filter(({ slug }) => !methodSlugs.has(slug))
    .sort((a, b) =>
      Number(a.amountRub === amountRub) - Number(b.amountRub === amountRub) || byDistance(a, b),
    )
    .slice(0, 3);

  return {
    amounts: amounts.map(toPublicItem),
    methods: methods.map(toPublicItem),
  };
}
