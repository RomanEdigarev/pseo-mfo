import { IntentOffers } from '@/components/pseo/intent-offers';
import { getMetrikaCounterId } from '@/lib/env';
import { filterIntentCatalog, type MfoIntentPreset } from '@/lib/mfo/intent';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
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
  const available = showOffers ? await loadMfoCatalog() : [];
  const catalog = available && preset ? filterIntentCatalog(available, preset) : available;

  return (
    <MfoScoringForm
      key={pageSlug}
      catalog={catalog}
      today={moscowDate.format(new Date())}
      metrikaCounterId={metrikaCounterId}
      pageSlug={pageSlug}
      preset={preset}
      compactOnMobile={compactOnMobile}
      preview={preset && (
        <IntentOffers catalog={catalog} preset={preset} pageSlug={pageSlug} metrikaCounterId={metrikaCounterId} compactOnMobile={compactOnMobile} />
      )}
    />
  );
}
