import { guideContext } from '@/components/pseo/guide-links';
import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('scenario', (await params).slug);
}

export default async function ScenarioPage({ params }: Props) {
  const { slug } = await params;
  const page = await loadPublishedPage('scenario', slug);
  const related = await guideContext(page, 'scenario', slug);
  return <PseoPage page={page} routeSlug={slug} contextLink={related.contextLink} relatedLinks={related.links} />;
}
