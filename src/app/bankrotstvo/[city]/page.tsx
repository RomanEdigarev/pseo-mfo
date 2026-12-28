import { BflCityLinks } from '@/components/pseo/bfl-city-links';
import { EmptyOffersFallback } from '@/components/pseo/empty-offers-fallback';
import { PseoPage } from '@/components/pseo/pseo-page';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';
import { isIndexablePseoPage } from '@/lib/seo/url-inventory';

type Props = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Props) {
  const { city } = await params;
  const [metadata, partners] = await Promise.all([
    getPseoMetadata('bfl_city', city),
    loadPartnerOffers(['bfl']),
  ]);
  if (partners !== null && !isIndexablePseoPage('bfl_city', partners.length)) {
    return { ...metadata, robots: { index: false, follow: true } };
  }
  return metadata;
}

export default async function CityBankruptcyPage({ params }: Props) {
  const { city } = await params;
  const [page, partners] = await Promise.all([
    loadPublishedPage('bfl_city', city),
    loadPartnerOffers(['bfl']),
  ]);
  return (
    <PseoPage
      page={page}
      notice={partners !== null && partners.length === 0 ? <EmptyOffersFallback context="bfl" /> : null}
      relatedLinks={<BflCityLinks slug={city} page={page} />}
    />
  );
}
