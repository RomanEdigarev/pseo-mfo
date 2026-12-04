import { BflCityLinks } from '@/components/pseo/bfl-city-links';
import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('bfl_city', (await params).city);
}

export default async function CityBankruptcyPage({ params }: Props) {
  const { city } = await params;
  const page = await loadPublishedPage('bfl_city', city);
  return <PseoPage page={page} relatedLinks={<BflCityLinks slug={city} page={page} />} />;
}
