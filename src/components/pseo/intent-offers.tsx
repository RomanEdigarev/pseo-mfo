import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { estimateMfoOfferRepayment, type MfoLoanTerms } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, isPresetZeroPercentEligible, maxIntentOffers, type MfoIntentPreferences, type MfoIntentPreset } from '@/lib/mfo/intent';
import { EmptyOffersFallback, type EmptyOffersContext, type EmptyOffersLocale } from './empty-offers-fallback';

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const previewDelayMs = 800;

export function IntentOffers({ catalog, preset, pageSlug, metrikaCounterId, compactOnMobile, loanTerms, preferences, emptyContext, locale = 'ru' }: {
  catalog: PublicMfoOffer[] | null;
  preset: MfoIntentPreset;
  pageSlug: string;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  loanTerms?: MfoLoanTerms | null;
  preferences?: MfoIntentPreferences;
  emptyContext?: EmptyOffersContext;
  locale?: EmptyOffersLocale;
}) {
  const { amountRub, termDays } = (loanTerms === undefined ? preset : loanTerms) ?? {};
  const { zeroPercent = false, sbp = false, noCalls = false } = preferences ?? {};
  const [applied, setApplied] = useState({ amountRub, termDays, zeroPercent, sbp, noCalls });
  const updating = Boolean(compactOnMobile && (
    applied.amountRub !== amountRub || applied.termDays !== termDays ||
    applied.zeroPercent !== zeroPercent || applied.sbp !== sbp || applied.noCalls !== noCalls
  ));

  useEffect(() => {
    if (!updating) return;
    const timer = window.setTimeout(() => setApplied({ amountRub, termDays, zeroPercent, sbp, noCalls }), previewDelayMs);
    return () => window.clearTimeout(timer);
  }, [updating, amountRub, termDays, zeroPercent, sbp, noCalls]);

  const displayTerms = applied.amountRub && applied.termDays && applied.termDays >= 1 && applied.termDays <= 365
    ? { amountRub: applied.amountRub, termDays: applied.termDays } : null;
  const offers = catalog && (displayTerms ? getIntentPreview(catalog, { ...preset, ...displayTerms }, applied, pageSlug).slice(0, maxIntentOffers) : []);
  const showFallback = Boolean(emptyContext && catalog && displayTerms && offers?.length === 0);
  const emptyStatus = displayTerms ? 'Сейчас подходящих предложений нет.' : 'Укажите сумму и срок займа.';
  const status = !catalog ? 'Каталог временно недоступен.' : offers?.length === 0 && !showFallback ? emptyStatus : '';

  return (
    <section aria-labelledby="intent-offers-title" className="relative min-w-0">
      <h2 id="intent-offers-title" className={`text-xl font-semibold ${compactOnMobile ? 'max-md:text-base max-md:leading-tight' : ''}`}>Предложения МФО</h2>
      {compactOnMobile && (
        <div role="status" className={updating ? 'pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-2 rounded-md bg-teal-50 px-2 py-0.5 text-xs leading-4 text-teal-950' : 'sr-only'}>
          {updating && <>
            <LoaderCircle aria-hidden="true" className="size-3.5 shrink-0 motion-safe:animate-spin" />
            {amountRub && termDays ? `Обновляем подбор на ${rub.format(amountRub)} · ${termDays} дн.` : 'Обновляем подбор по параметрам займа'}
          </>}
        </div>
      )}
      {(displayTerms || status) && (
        <p className={`mt-1 text-sm text-slate-700 ${compactOnMobile && !status ? 'max-md:hidden' : ''}`}>
          {displayTerms && <span className={compactOnMobile ? 'max-md:hidden' : undefined}>
            {rub.format(displayTerms.amountRub)} · {displayTerms.termDays} дн.{status && ' · '}
          </span>}
          {status}
        </p>
      )}
      {showFallback && emptyContext && <div className="mt-3"><EmptyOffersFallback context={emptyContext} locale={locale} /></div>}
      {!offers?.length && (
        <a href="#scoring-form-title" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline underline-offset-2">
          Рассчитать условия займа
        </a>
      )}
      {offers && offers.length > 0 && (
        <MfoOfferList pageSlug={pageSlug} calcSegment="direct" metrikaCounterId={metrikaCounterId} loanIntent={compactOnMobile}
          updating={updating} showTermsMatch={compactOnMobile}
          items={offers.map((offer, index) => {
            const repayment = compactOnMobile && displayTerms ? estimateMfoOfferRepayment(offer, displayTerms) : undefined;
            const offerTerms = repayment ?? displayTerms;
            const zeroPercentApplied = offerTerms !== null && isPresetZeroPercentEligible(offer, offerTerms);
            return {
              offer, repayment, zeroPercentApplied, position: index + 1,
              children: repayment === undefined && zeroPercentApplied && <p className="mt-2 text-sm text-slate-700">
                {offer.firstLoanPromotion?.availableForRepeat
                  ? 'Акция 0% доступна новым и повторным клиентам при возврате в срок.'
                  : 'Акция 0% действует для первого займа в этой МФО при соблюдении условий акции.'}
              </p>,
            };
          })}
        />
      )}
    </section>
  );
}
