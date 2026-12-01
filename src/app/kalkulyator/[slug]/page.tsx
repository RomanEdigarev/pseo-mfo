import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('calculator', (await params).slug);
}

export default async function CalculatorPage({ params }: Props) {
  const page = await loadPublishedPage('calculator', (await params).slug);
  return <PseoPage page={page} />;
}
