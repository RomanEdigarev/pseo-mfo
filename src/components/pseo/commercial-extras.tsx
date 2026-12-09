import Link from 'next/link';
import { getSiteOrigin } from '@/lib/env';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, getMfoIntentPreset, maxIntentOffers, targetsNonResidents } from '@/lib/mfo/intent';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { listPublishedPages } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';
import { pseoPath } from '@/lib/pseo/urls';
import { JsonLd } from './schema-page';

const commercialIntents = [
  ['pod-0-procentov', '0%'],
  ['onlayn-na-kartu', 'На карту'],
  ['novye-mfo-2026', 'Новые МФО'],
  ['po-sbp', 'СБП'],
  ['do-zarplaty-bystro', 'До зарплаты'],
  ['bez-posrednikov', 'Без посредников'],
  ['30000-rubley', '30 000 ₽'],
  ['nerezidentam', 'Нерезидентам'],
  ['na-30-dney', 'На 30 дней'],
  ['bez-zvonkov', 'Без звонков'],
] as const;

export async function CommercialChips({ current }: { current: string }) {
  const published = new Set((await listPublishedPages('mfo_intent')).map(({ slug }) => slug));
  const chips = commercialIntents.filter(([slug]) => published.has(slug));
  if (!chips.length) return null;
  return (
    <nav aria-label="Популярные подборки" className="mt-3 max-w-full min-w-0">
      <ul className="flex flex-nowrap gap-2 overflow-x-auto p-1">
        {chips.map(([slug, label]) => (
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

export function visibleIntentOffers(page: PublishedPage, catalog: PublicMfoOffer[]): PublicMfoOffer[] {
  if (page.contentJson.kind !== 'mfo_intent' || !page.filterRulesJson.categories.includes('mfo')) return [];
  const preset = getMfoIntentPreset(page.filterRulesJson, page.contentJson.costExample);
  return getIntentPreview(catalog, preset, undefined, page.slug).slice(0, maxIntentOffers);
}

export async function LoanCollectionSchema({
  page,
  catalog,
  routeSlug,
}: {
  page: PublishedPage;
  catalog?: PublicMfoOffer[] | null;
  routeSlug?: string;
}) {
  if (!page.filterRulesJson.categories.includes('mfo')) return null;
  const available = catalog === undefined
    ? await loadMfoCatalog(targetsNonResidents(page.filterRulesJson, page.slug))
    : catalog;
  const offers = visibleIntentOffers(page, available ?? []);
  // Пустая витрина не получает ItemList: в разметку попадают только видимые активные предложения.
  if (offers.length === 0) return null;

  const origin = getSiteOrigin();
  const pageUrl = routeSlug ? `${origin}${pseoPath('mfo_intent', routeSlug)}` : undefined;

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
          numberOfItems: offers.length,
          itemListElement: offers.map((offer, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            item: {
              '@type': 'LoanOrCredit',
              name: offer.title,
              url: offer.officialTermsUrl,
              currency: 'RUB',
              amount: {
                '@type': 'MonetaryAmount',
                currency: 'RUB',
                minValue: offer.minAmountRub,
                maxValue: offer.maxAmountRub,
              },
              provider: {
                '@type': 'Organization',
                name: offer.legalEntity,
              },
            },
          })),
        },
      }}
    />
  );
}
