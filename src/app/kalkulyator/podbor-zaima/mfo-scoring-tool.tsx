import type { ReactNode } from 'react';
import type { VitrinaNavChip } from '@/components/mfo/vitrina-filter-bar';
import { getMetrikaCounterId } from '@/lib/env';
import type { HybridReferenceMfoItem } from '@/lib/mfo/hybrid-catalog';
import { filterIntentCatalog, targetsNonResidents, usesPaymentSchedule, type MfoIntentPreset } from '@/lib/mfo/intent';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { MfoScoringForm } from './mfo-scoring-form';

const moscowDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export async function MfoScoringTool({
  pageSlug = 'podbor-zaima',
  preset,
  showOffers = true,
  metrikaCounterId = getMetrikaCounterId(),
  compactOnMobile,
  afterOffers,
  preparedCatalog,
  locale,
  emptyContext,
  hybridReferenceItems = [],
  navChips = [],
  isBankruptcyFlagship = false,
}: {
  pageSlug?: string;
  preset?: MfoIntentPreset;
  showOffers?: boolean;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  afterOffers?: ReactNode;
  preparedCatalog?: Awaited<ReturnType<typeof loadMfoCatalog>>;
  locale?: 'ru' | 'uz' | 'tg' | 'ky';
  emptyContext?: 'non_resident';
  hybridReferenceItems?: readonly HybridReferenceMfoItem[];
  navChips?: readonly VitrinaNavChip[];
  isBankruptcyFlagship?: boolean;
}) {
  const [available, alternatives] = await Promise.all([
    preparedCatalog !== undefined ? preparedCatalog
      : showOffers ? loadMfoCatalog(preset && targetsNonResidents(preset, pageSlug)) : [],
    showOffers ? loadPartnerOffers(['credit_card', 'refinance']) : [],
  ]);
  const comparable = available?.filter((offer) => !usesPaymentSchedule(offer)) ?? null;
  const catalog = comparable && preset ? filterIntentCatalog(comparable, preset, pageSlug) : comparable;

  return (
    <MfoScoringForm
      key={pageSlug}
      catalog={catalog}
      alternatives={alternatives ?? []}
      today={moscowDate.format(new Date())}
      metrikaCounterId={metrikaCounterId}
      pageSlug={pageSlug}
      preset={preset}
      compactOnMobile={compactOnMobile}
      afterOffers={afterOffers}
      locale={locale}
      emptyContext={emptyContext}
      hybridReferenceItems={hybridReferenceItems}
      navChips={navChips}
      isBankruptcyFlagship={isBankruptcyFlagship}
    />
  );
}
