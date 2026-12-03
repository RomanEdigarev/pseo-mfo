import { OfferCard } from '@/components/offer-card';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, isPresetZeroPercentEligible, type MfoIntentPreset } from '@/lib/mfo/intent';

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
const maxIntentOffers = 5;

export function IntentOffers({ catalog, preset, pageSlug, metrikaCounterId, compactOnMobile }: {
  catalog: PublicMfoOffer[] | null;
  preset: MfoIntentPreset;
  pageSlug: string;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
}) {
  const offers = catalog && getIntentPreview(catalog, preset).slice(0, maxIntentOffers);
  const status = !catalog ? 'Каталог временно недоступен.' : offers?.length === 0 ? 'Сейчас подходящих предложений нет.' : '';

  return (
    <section aria-labelledby="intent-offers-title" className="min-w-0">
      <h2 id="intent-offers-title" className={`text-xl font-semibold ${compactOnMobile ? 'max-md:text-base max-md:leading-tight' : ''}`}>Предложения МФО</h2>
      <p className={`mt-1 text-sm text-slate-700 ${compactOnMobile && !status ? 'max-md:hidden' : ''}`}>
        <span className={compactOnMobile ? 'max-md:hidden' : undefined}>
          {rub.format(preset.amountRub)} · {preset.termDays} дн.{status && ' · '}
        </span>
        {status}
      </p>
      {!offers?.length && (
        <a href="#scoring-form-title" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline underline-offset-2">
          Рассчитать условия займа
        </a>
      )}
      {offers && offers.length > 0 && (
        <ul className={`mt-3 space-y-3 ${compactOnMobile ? 'max-md:mt-2' : ''}`}>
          {offers.map((offer, index) => {
            const zeroPercentApplied = isPresetZeroPercentEligible(offer, preset);
            return (
              <li key={offer.id}>
                <OfferCard offer={offer} pageSlug={pageSlug} calcSegment="direct" position={index + 1} zeroPercentApplied={zeroPercentApplied} metrikaCounterId={metrikaCounterId} compactOnMobile={compactOnMobile}>
                  {zeroPercentApplied && <p className={`mt-2 text-sm text-slate-700 ${compactOnMobile ? 'max-md:mt-1.5' : ''}`}>Акция 0% действует для первого займа в этой МФО при соблюдении условий акции.</p>}
                </OfferCard>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
