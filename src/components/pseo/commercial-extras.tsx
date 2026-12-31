import Link from 'next/link';
import { getSiteOrigin } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import {
  getComplaintsSortWeight,
  type HybridReferenceMfoItem,
} from '@/lib/mfo/hybrid-catalog';
import { getIntentPreview, getMfoIntentPreset, maxIntentOffers, targetsNonResidents } from '@/lib/mfo/intent';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { classifyIntentCohort, type IntentCohort } from '@/lib/mfo/related-intents';
import type { CreditOffer, PublicOffer } from '@/lib/offer-publication';
import { listPublishedPages } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { calculatorPaths, pseoPath } from '@/lib/pseo/urls';
import { JsonLd } from './schema-page';

export type AlternativeOfferCategory = 'credit_card' | 'refinance';

type ChipEntry = readonly [slug: string, label: string];

const COHORT_CHIPS: Record<IntentCohort, readonly ChipEntry[]> = {
  cis: [
    ['grazhdanam-sng', 'Гражданам СНГ'],
    ['nerezidentam', 'Нерезидентам'],
    ['grazhdanam-kazahstana', 'Казахстан'],
    ['kirgiziya', 'Киргизия'],
    ['tadzhikistan', 'Таджикистан'],
    ['uzbekistan', 'Узбекистан'],
    ['grazhdanam-belarusi', 'Беларусь'],
    ['inostrannym-grazhdanam-po-patentu', 'По патенту'],
    ['inostrannym-grazhdanam-po-vnzh', 'По ВНЖ'],
  ],
  credit_card: [
    ['luchshie-kreditnye-karty', 'Все кредитки'],
    ['kreditnye-karty-s-lgotnym-periodom', 'С льготным периодом'],
    ['kreditnye-karty-120-dney', '120 дней без %'],
    ['kreditnye-karty-s-besplatnym-obsluzhivaniem', 'Бесплатное обслуживание'],
    ['kreditnye-karty-s-besplatnymi-perevodami', 'Бесплатные переводы'],
    ['kreditnye-karty-so-snyatiem-nalichnyh', 'Снятие наличных'],
    ['kreditnye-karty-vmesto-mfo', 'Вместо МФО'],
    ['virtualnye-kreditnye-karty', 'Виртуальные'],
    ['refinansirovanie-kreditnyh-kart-drugih-bankov', 'Рефинанс карт'],
  ],
  refinance: [
    ['refinansirovanie-mikrozaymov', 'Рефинанс МФО'],
    ['refinansirovanie-bez-vizita-v-bank', 'Онлайн без визита'],
    ['refinansirovanie-neskolkih-zaymov', 'Несколько займов'],
    ['refinansirovanie-kreditnyh-kart-drugih-bankov', 'Кредитные карты других банков'],
    ['refinansirovanie-mikrozaymov-s-prosrochkami', 'С просрочками'],
    ['refinansirovanie-mikrozaymov-s-plohoy-ki', 'С плохой КИ'],
    ['refinansirovanie-kreditov-s-plohoy-ki', 'Кредиты с плохой КИ'],
    ['kreditnye-karty-s-lgotnym-periodom', 'Кредитки с грейсом'],
  ],
  pensioner: [
    ['pensioneram', 'Пенсионерам'],
    ['pensioneram-do-80-let', 'До 80 лет'],
    ['na-kartu-mir', 'На карту МИР'],
    ['pod-0-procentov', '0%'],
    ['onlayn-na-kartu', 'На карту'],
    ['po-sbp', 'СБП'],
    ['30000-rubley', '30 000 ₽'],
    ['na-30-dney', 'На 30 дней'],
    ['bez-zvonkov', 'Без звонков'],
    ['kreditnye-karty-s-lgotnym-periodom', 'Кредитные карты'],
    ['refinansirovanie-mikrozaymov', 'Рефинансирование'],
  ],
  mfo_core: [
    ['pod-0-procentov', '0%'],
    ['onlayn-na-kartu', 'На карту'],
    ['novye-mfo-2026', 'Новые МФО'],
    ['po-sbp', 'СБП'],
    ['do-zarplaty-bystro', 'До зарплаты'],
    ['30000-rubley', '30 000 ₽'],
    ['na-30-dney', 'На 30 дней'],
    ['bez-zvonkov', 'Без звонков'],
    ['pensioneram', 'Пенсионерам'],
    ['kreditnye-karty-s-lgotnym-periodom', 'Кредитные карты'],
    ['refinansirovanie-mikrozaymov', 'Рефинансирование'],
  ],
};

const BANKRUPTCY_EXTRA_CHIPS: ReadonlyArray<{ href: string; label: string }> = [
  { href: pseoPath('mfo_intent', 'kreditnye-karty-posle-bankrotstva'), label: 'Кредитные карты после БФЛ' },
  { href: pseoPath('mfo_intent', 's-vysokim-odobreniem'), label: 'С высоким одобрением' },
  { href: '/mfo/bez-zhalob', label: 'МФО без жалоб ЦБ' },
  { href: '/mfo/mkk', label: 'МКК без ЕБС до 2027' },
  { href: calculatorPaths.bfl, label: 'Калькулятор банкротства' },
  { href: calculatorPaths.mfo_scoring, label: 'Прескоринг шансов (0 ПДн)' },
];

export function selectCommercialChips(cohort: IntentCohort, published: ReadonlySet<string>): ChipEntry[] {
  return COHORT_CHIPS[cohort].filter(([slug]) => published.has(slug));
}

export async function resolveCommercialNavChips({
  current,
  page,
  cohort,
  publishedSlugs,
}: {
  current: string;
  page?: Pick<PublishedPage, 'slug' | 'filterRulesJson'>;
  cohort?: IntentCohort;
  publishedSlugs?: ReadonlySet<string>;
}): Promise<Array<{ href: string; label: string }>> {
  const resolvedCohort = cohort ?? (page ? classifyIntentCohort(page.filterRulesJson, page.slug) : 'mfo_core');
  const published = publishedSlugs ?? new Set((await listPublishedPages('mfo_intent')).map(({ slug }) => slug));
  const chips = selectCommercialChips(resolvedCohort, published);
  const extraChips = current === 'posle-bankrotstva' ? BANKRUPTCY_EXTRA_CHIPS : [];
  const seen = new Set<string>();
  const result: Array<{ href: string; label: string }> = [];

  for (const item of extraChips) {
    if (seen.has(item.href)) continue;
    seen.add(item.href);
    result.push(item);
  }

  for (const [slug, label] of chips) {
    if (slug === current) continue;
    const href = pseoPath('mfo_intent', slug);
    if (seen.has(href)) continue;
    seen.add(href);
    result.push({ href, label });
  }

  return result;
}

export async function CommercialChips({
  current,
  page,
  cohort,
  publishedSlugs,
}: {
  current: string;
  page?: Pick<PublishedPage, 'slug' | 'filterRulesJson'>;
  cohort?: IntentCohort;
  publishedSlugs?: ReadonlySet<string>;
}) {
  const resolvedCohort = cohort ?? (page ? classifyIntentCohort(page.filterRulesJson, page.slug) : 'mfo_core');
  const published = publishedSlugs ?? new Set((await listPublishedPages('mfo_intent')).map(({ slug }) => slug));
  const chips = selectCommercialChips(resolvedCohort, published);
  const extraChips = current === 'posle-bankrotstva' ? BANKRUPTCY_EXTRA_CHIPS : [];
  if (!chips.length && !extraChips.length) return null;
  const extraHrefs = new Set(extraChips.map((item) => item.href));
  return (
    <nav aria-label="Популярные подборки" className="mt-3 max-w-full min-w-0">
      <ul className="flex flex-nowrap gap-2 overflow-x-auto p-1">
        {extraChips.map(({ href, label }) => (
          <li key={href} className="shrink-0">
            <Link href={href}
              className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-teal-800/30 bg-teal-50/70 px-3 text-sm font-medium text-teal-950 hover:bg-teal-100/70">
              {label}
            </Link>
          </li>
        ))}
        {chips
          .filter(([slug]) => !extraHrefs.has(pseoPath('mfo_intent', slug)))
          .map(([slug, label]) => (
            <li key={slug} className="shrink-0">
              <Link href={pseoPath('mfo_intent', slug)} aria-current={slug === current ? 'page' : undefined}
                className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-teal-800/20 bg-white px-3 text-sm font-medium text-teal-950 aria-[current=page]:bg-teal-100">
                {label}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}

export function getAlternativeOfferCategories(page: Pick<PublishedPage, 'filterRulesJson'>): AlternativeOfferCategory[] {
  if (page.filterRulesJson.categories.includes('mfo')) return [];
  return page.filterRulesJson.categories.flatMap((category) =>
    category === 'credit_card' || category === 'refinance' ? [category] : []);
}

export function visiblePartnerOffers(
  page: PublishedPage,
  partnerOffers: readonly PublicOffer[],
): CreditOffer[] {
  const alternatives = getAlternativeOfferCategories(page);
  if (alternatives.length === 0) return [];
  const preset = getMfoIntentPreset(
    page.filterRulesJson,
    page.contentJson.kind === 'mfo_intent' ? page.contentJson.costExample : undefined,
  );
  return partnerOffers
    .filter((offer): offer is CreditOffer =>
      (offer.category === 'credit_card' || offer.category === 'refinance')
      && alternatives.includes(offer.category)
      && preset.amountRub >= offer.minAmountRub
      && preset.amountRub <= offer.maxAmountRub)
    .slice(0, 6);
}

export function visibleIntentOffers(page: PublishedPage, catalog: PublicMfoOffer[]): PublicMfoOffer[] {
  if (page.contentJson.kind !== 'mfo_intent' || !page.filterRulesJson.categories.includes('mfo')) return [];
  const preset = getMfoIntentPreset(page.filterRulesJson, page.contentJson.costExample);
  return getIntentPreview(catalog, preset, undefined, page.slug).slice(0, maxIntentOffers);
}

function isValidHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

type SchemaOffer = Pick<
  CreditOffer,
  'category' | 'title' | 'officialTermsUrl' | 'minAmountRub' | 'maxAmountRub' | 'legalEntity'
>;

export async function LoanCollectionSchema({
  page,
  catalog,
  partnerOffers,
  hybridReferenceItems = [],
  routeSlug,
}: {
  page: PublishedPage;
  catalog?: PublicMfoOffer[] | null;
  partnerOffers?: readonly PublicOffer[] | null;
  hybridReferenceItems?: readonly HybridReferenceMfoItem[];
  routeSlug?: string;
}) {
  let offers: SchemaOffer[] = [];

  if (page.filterRulesJson.categories.includes('mfo')) {
    const available = catalog === undefined
      ? await loadMfoCatalog(targetsNonResidents(page.filterRulesJson, page.slug))
      : catalog;
    offers = visibleIntentOffers(page, available ?? []);
  } else {
    const alternatives = getAlternativeOfferCategories(page);
    if (alternatives.length === 0) return null;
    const available = partnerOffers === undefined
      ? await loadPartnerOffers(alternatives)
      : partnerOffers;
    offers = visiblePartnerOffers(page, available ?? []);
  }

  const origin = getSiteOrigin();
  const maxSchemaItems = 20;
  const remainingSlots = Math.max(0, maxSchemaItems - offers.length);
  const topReferences = [...hybridReferenceItems]
    .sort((a, b) => {
      if (a.wave !== b.wave) return a.wave - b.wave;
      const wDiff = getComplaintsSortWeight(a.complaints.indexValue) - getComplaintsSortWeight(b.complaints.indexValue);
      if (wDiff !== 0) return wDiff;
      return a.slug.localeCompare(b.slug);
    })
    .slice(0, remainingSlots);

  // Пустая витрина не получает ItemList: в разметку попадают только видимые активные предложения.
  if (offers.length === 0 && topReferences.length === 0) return null;

  const pageUrl = routeSlug ? `${origin}${pseoPath('mfo_intent', routeSlug)}` : undefined;

  const offerItems = offers.map((offer, index) => {
    const hasAmount = Number.isFinite(offer.minAmountRub)
      && Number.isFinite(offer.maxAmountRub)
      && offer.maxAmountRub > 0;
    return {
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': offer.category === 'credit_card' ? 'CreditCard' : 'LoanOrCredit',
        name: offer.title,
        ...(isValidHttpUrl(offer.officialTermsUrl) && { url: offer.officialTermsUrl }),
        currency: 'RUB',
        ...(hasAmount && {
          amount: {
            '@type': 'MonetaryAmount',
            currency: 'RUB',
            minValue: offer.minAmountRub,
            maxValue: offer.maxAmountRub,
          },
        }),
        ...(offer.legalEntity && {
          provider: {
            '@type': 'Organization',
            name: offer.legalEntity,
          },
        }),
      },
    };
  });

  const referenceItems = topReferences.map((ref, idx) => ({
    '@type': 'ListItem',
    position: offerItems.length + idx + 1,
    item: {
      '@type': 'FinancialService',
      name: ref.displayName,
      legalName: ref.legalName,
      url: `${origin}/mfo/${ref.slug}`,
      identifier: ref.regNumber,
    },
  }));

  const itemListElement = [...offerItems, ...referenceItems];

  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: page.h1,
        description: page.description,
        ...(pageUrl && { url: pageUrl }),
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: itemListElement.length,
          itemListElement,
        },
      }}
    />
  );
}
