import Link from 'next/link';
import { estimateMfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, getMfoIntentPreset, isPresetZeroPercentEligible, maxIntentOffers, targetsNonResidents } from '@/lib/mfo/intent';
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

export function priceRange(page: PublishedPage, catalog: PublicMfoOffer[]) {
  if (page.contentJson.kind !== 'mfo_intent' || !page.filterRulesJson.categories.includes('mfo')) return null;
  const preset = getMfoIntentPreset(page.filterRulesJson, page.contentJson.costExample);
  const prices = getIntentPreview(catalog, preset, undefined, page.slug).slice(0, maxIntentOffers)
    .map((offer) => isPresetZeroPercentEligible(offer, preset)
      ? 0 : estimateMfoOfferRepayment(offer, preset).overpaymentRub);
  if (prices.length === 0) return null;
  return { lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length };
}

export async function LoanProductSchema({ page, catalog }: { page: PublishedPage; catalog?: PublicMfoOffer[] | null }) {
  if (!page.filterRulesJson.categories.includes('mfo')) return null;
  const { termDays, amountRub } = getMfoIntentPreset(page.filterRulesJson);
  const available = catalog === undefined
    ? await loadMfoCatalog(targetsNonResidents(page.filterRulesJson, page.slug)) : catalog;
  const range = priceRange(page, available ?? []);
  // Пустая витрина не получает AggregateOffer: в разметку попадают только видимые предложения.
  if (!range) return null;
  return <JsonLd data={{
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: page.h1,
    description: page.description,
    category: 'Потребительский микрозаём',
    offers: {
      '@type': 'AggregateOffer',
      description: `Переплата без просрочки за ${termDays} дн. по займу на ${amountRub} ₽. Нулевая переплата действует при соблюдении условий акции.`,
      priceCurrency: 'RUB',
      ...range,
    },
  }} />;
}
