import { guideContext } from '@/components/pseo/guide-links';
import { LoanIntentLinks } from '@/components/pseo/loan-intent-links';
import { PseoPage } from '@/components/pseo/pseo-page';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return getPseoMetadata('mfo_intent', (await params).slug);
}

export default async function LoanIntentPage({ params }: Props) {
  const { slug } = await params;
  const page = await loadPublishedPage('mfo_intent', slug);
  const related = await guideContext(page, 'mfo_intent', slug);
  return <PseoPage page={page} routeSlug={slug} contextLink={related.contextLink} loanIntent relatedLinks={<><LoanIntentLinks page={page} slug={slug} />{related.links}</>} />;
}
