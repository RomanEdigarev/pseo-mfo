import { OfferCard } from '@/components/offer-card';
import { MfoRepaymentEstimate } from '@/components/mfo-repayment-estimate';
import { estimateMfoOfferRepayment, type MfoLoanTerms } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, isPresetZeroPercentEligible, type MfoIntentPreset } from '@/lib/mfo/intent';

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const maxIntentOffers = 5;

export function IntentOffers({ catalog, preset, pageSlug, metrikaCounterId, compactOnMobile, loanTerms }: {
  catalog: PublicMfoOffer[] | null;
  preset: MfoIntentPreset;
  pageSlug: string;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  loanTerms?: MfoLoanTerms | null;
}) {
  const offers = catalog && getIntentPreview(catalog, preset).slice(0, maxIntentOffers);
  const status = !catalog ? 'Каталог временно недоступен.' : offers?.length === 0 ? 'Сейчас подходящих предложений нет.' : '';
  const displayTerms = loanTerms === undefined ? preset : loanTerms;

  return (
    <section aria-labelledby="intent-offers-title" className="min-w-0">
      <h2 id="intent-offers-title" className={`text-xl font-semibold ${compactOnMobile ? 'max-md:text-base max-md:leading-tight' : ''}`}>Предложения МФО</h2>
      {(displayTerms || status) && (
        <p className={`mt-1 text-sm text-slate-700 ${compactOnMobile && !status ? 'max-md:hidden' : ''}`}>
          {displayTerms && <span className={compactOnMobile ? 'max-md:hidden' : undefined}>
            {rub.format(displayTerms.amountRub)} · {displayTerms.termDays} дн.{status && ' · '}
          </span>}
          {status}
        </p>
      )}
      {!offers?.length && (
        <a href="#scoring-form-title" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline underline-offset-2">
          Рассчитать условия займа
        </a>
      )}
      {offers && offers.length > 0 && (
        <ul className={`mt-3 space-y-3 ${compactOnMobile ? 'max-md:mt-2' : ''}`}>
          {offers.map((offer, index) => {
            const repayment = loanTerms ? estimateMfoOfferRepayment(offer, loanTerms) : null;
            const offerTerms = repayment ?? displayTerms;
            const zeroPercentApplied = offerTerms !== null && isPresetZeroPercentEligible(offer, offerTerms);
            return (
              <li key={offer.id}>
                <OfferCard offer={offer} pageSlug={pageSlug} calcSegment="direct" position={index + 1} zeroPercentApplied={zeroPercentApplied} metrikaCounterId={metrikaCounterId} compactOnMobile={compactOnMobile}
                  repaymentEstimate={loanTerms !== undefined && <MfoRepaymentEstimate estimate={repayment} zeroPercent={zeroPercentApplied} />}
                >
                  {loanTerms === undefined && zeroPercentApplied && <p className="mt-2 text-sm text-slate-700">Акция 0% действует для первого займа в этой МФО при соблюдении условий акции.</p>}
                </OfferCard>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
