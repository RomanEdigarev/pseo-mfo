import { CalculatorTool } from '@/components/pseo/calculator-tool';
import { guideContext } from '@/components/pseo/guide-links';
import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('calculator', (await params).slug);
}

export default async function CalculatorPage({ params }: Props) {
  const { slug } = await params;
  const page = await loadPublishedPage('calculator', slug);
  const related = await guideContext(page, 'calculator', slug);
  return <PseoPage page={page} routeSlug={slug} contextLink={related.contextLink} relatedLinks={related.links} tool={<CalculatorTool slug={slug} pageSlug={page.slug} />} />;
}
