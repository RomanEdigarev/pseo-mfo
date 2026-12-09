import { BflCityLinks } from '@/components/pseo/bfl-city-links';
import { EmptyOffersFallback } from '@/components/pseo/empty-offers-fallback';
import { PseoPage } from '@/components/pseo/pseo-page';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('bfl_city', (await params).city);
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
