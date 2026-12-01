import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('scenario', (await params).slug);
}

export default async function ScenarioPage({ params }: Props) {
  const page = await loadPublishedPage('scenario', (await params).slug);
  return <PseoPage page={page} />;
}
