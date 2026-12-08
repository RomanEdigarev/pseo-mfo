import type { ReactNode } from 'react';
import { getMetrikaCounterId } from '@/lib/env';
import { filterIntentCatalog, targetsNonResidents, type MfoIntentPreset } from '@/lib/mfo/intent';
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
  pageSlug = 'podbor-zaima', preset, showOffers = true, metrikaCounterId = getMetrikaCounterId(), compactOnMobile, afterOffers, preparedCatalog,
}: {
  pageSlug?: string;
  preset?: MfoIntentPreset;
  showOffers?: boolean;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  afterOffers?: ReactNode;
  preparedCatalog?: Awaited<ReturnType<typeof loadMfoCatalog>>;
}) {
  const [available, alternatives] = await Promise.all([
    preparedCatalog !== undefined ? preparedCatalog
      : showOffers ? loadMfoCatalog(preset && targetsNonResidents(preset, pageSlug)) : [],
    showOffers ? loadPartnerOffers(['credit_card', 'refinance']) : [],
  ]);
  const catalog = available && preset ? filterIntentCatalog(available, preset, pageSlug) : available;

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
    />
  );
}
