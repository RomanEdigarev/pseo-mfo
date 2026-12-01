import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ city: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('bfl_city', (await params).city);
}

export default async function CityBankruptcyPage({ params }: Props) {
  const page = await loadPublishedPage('bfl_city', (await params).city);
  return <PseoPage page={page} />;
}
