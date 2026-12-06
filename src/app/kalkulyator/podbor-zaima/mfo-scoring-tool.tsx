import { getMetrikaCounterId } from '@/lib/env';
import { filterIntentCatalog, type MfoIntentPreset } from '@/lib/mfo/intent';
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
  pageSlug = 'podbor-zaima', preset, showOffers = true, metrikaCounterId = getMetrikaCounterId(), compactOnMobile,
}: {
  pageSlug?: string;
  preset?: MfoIntentPreset;
  showOffers?: boolean;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
}) {
  const [available, alternatives] = await Promise.all([
    showOffers ? loadMfoCatalog() : [],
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
    />
  );
}
