import type { Metadata } from 'next';
import { visibleIntentOffers } from '@/components/pseo/commercial-extras';
import { guideContext } from '@/components/pseo/guide-links';
import { LoanIntentLinks } from '@/components/pseo/loan-intent-links';
import { PseoPage } from '@/components/pseo/pseo-page';
import {
  getFlagshipBankruptcyMeta,
  getHybridReferenceMfo,
} from '@/lib/mfo/hybrid-catalog';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { getPseoMetadata, loadPublishedPage } from '@/lib/pseo/load-page';
import type { PublishedPage } from '@/lib/pseo/page-record';

type Props = { params: Promise<{ slug: string }> };

async function resolveFlagshipPageOverride(
  slug: string,
  page: PublishedPage,
): Promise<PublishedPage> {
  if (slug !== 'posle-bankrotstva') return page;

  const catalog = await loadMfoCatalog(false);
  const partners = catalog ? visibleIntentOffers(page, catalog) : [];
  const references = getHybridReferenceMfo('posle-bankrotstva', partners);
  const totalCount = partners.length + references.length;
  const flagship = getFlagshipBankruptcyMeta(totalCount, partners.length);

  return {
    ...page,
    title: flagship.title,
    h1: flagship.h1,
    description: flagship.description,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const base = await getPseoMetadata('mfo_intent', slug);
  if (slug !== 'posle-bankrotstva') return base;

  const page = await loadPublishedPage('mfo_intent', slug);
  const overridden = await resolveFlagshipPageOverride(slug, page);
  return {
    ...base,
    title: overridden.title,
    description: overridden.description,
  };
}

export default async function LoanIntentPage({ params }: Props) {
  const { slug } = await params;
  const rawPage = await loadPublishedPage('mfo_intent', slug);
  const page = await resolveFlagshipPageOverride(slug, rawPage);
  const related = await guideContext(page, 'mfo_intent', slug);
  return (
    <PseoPage
      page={page}
      routeSlug={slug}
      contextLink={related.contextLink}
      loanIntent
      relatedLinks={
        <>
          <LoanIntentLinks page={page} slug={slug} />
          {related.links}
        </>
      }
    />
  );
}
