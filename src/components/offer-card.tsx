import type { ReactNode } from 'react';
import { Check, LoaderCircle, Phone, Scale, ShieldCheck } from 'lucide-react';
import { CbrComplaintsBadge } from '@/components/mfo/cbr-complaints-badge';
import { OfferFeedbackControl } from '@/components/offer-feedback-control';
import { PartnerGoLink } from '@/components/partner-go-link';
import { PartnerOfferArticle } from '@/components/partner-offer-article';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { formatVerifiedDate, getOfferMatchFacts } from '@/lib/mfo/offer-match-facts';
import type { PublicOffer } from '@/lib/offer-publication';
import { partnerGoHref } from '@/lib/partner-tracking';
import { calculatorPaths } from '@/lib/pseo/urls';

const bankruptcyWarning = 'Банкротство влечет негативные последствия, в том числе ограничения на получение кредита и повторное банкротство в течение пяти лет. Предварительно обратитесь к своему кредитору и в МФЦ.';

const categoryLabels = {
  mfo: 'Микрозайм',
  bfl: 'Услуги по банкротству',
  refinance: 'Рефинансирование',
  credit_card: 'Кредитная карта',
} satisfies Record<PublicOffer['category'], string>;

const rub = new Intl.NumberFormat('ru-RU');

export type OfferCardOffer = PublicOffer & Partial<Pick<
  PublicMfoOffer,
  'minTermDays' | 'maxTermDays' | 'ageMin' | 'ageMax' | 'payoutMethods' | 'firstLoanPromotion' | 'cbrProfile'
>>;

export interface OfferCompareControl {
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}

function payoutText(offer: OfferCardOffer): string {
  const methods = offer.payoutMethods ?? [];
  const card = methods.some((method) => method === 'card_mir' || method === 'card_visa_mc');
  const sbp = methods.includes('sbp');
  if (card && (sbp || offer.hasSbp)) return 'Карта · СБП';
  if (card) return 'На карту';
  if (sbp) return 'СБП';
  return offer.hasSbp ? 'Карта · СБП' : 'На карту';
}

function offerFacts(offer: OfferCardOffer): Array<{ label: string; value: string }> {
  if (offer.category === 'bfl') return [];
  const facts: Array<{ label: string; value: string }> = [];
  if (offer.minAmountRub > 0) {
    facts.push({
      label: 'Сумма',
      value: `${rub.format(offer.minAmountRub)} – ${rub.format(offer.maxAmountRub)} ₽`,
    });
  }
  if (offer.minTermDays != null && offer.maxTermDays != null) {
    const term = offer.minTermDays === offer.maxTermDays
      ? `${offer.minTermDays} дн.`
      : `${offer.minTermDays} – ${offer.maxTermDays} дней`;
    facts.push({ label: 'Срок', value: term });
  }
  facts.push({ label: 'Получение', value: payoutText(offer) });
  if (offer.ageMin != null && offer.ageMax != null) {
    facts.push({ label: 'Возраст', value: `${offer.ageMin} – ${offer.ageMax} лет` });
  }
  return facts;
}

export function OfferCard({ offer, pageSlug, calcSegment, position, zeroPercentApplied, metrikaCounterId, compactOnMobile, repaymentEstimate, application, updating, showTermsMatch, adMarkingInFooter, compareControl, children }: {
  offer: OfferCardOffer;
  pageSlug: string;
  calcSegment: string;
  position: number;
  zeroPercentApplied?: boolean;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  repaymentEstimate?: ReactNode;
  updating?: boolean;
  showTermsMatch?: boolean;
  adMarkingInFooter?: boolean;
  application?: { label?: string; onActivate: () => void };
  compareControl?: OfferCompareControl;
  children?: ReactNode;
}) {
  const Article = application ? PartnerOfferArticle : 'article';
  const badges: Array<{ label: string; tone: 'teal' | 'slate' }> = [];
  if (offer.category !== 'mfo') badges.push({ label: categoryLabels[offer.category], tone: 'slate' });
  if (offer.category === 'mfo' && zeroPercentApplied) {
    badges.push({ label: offer.firstLoanPromotion?.availableForRepeat ? '0% при возврате в срок' : '0% первый заём', tone: 'teal' });
  }
  if (offer.category === 'mfo' && offer.intentTags?.includes('new_mfo')) badges.push({ label: 'Новое МФО', tone: 'teal' });
  if (offer.category === 'mfo' && offer.maxAmountRub >= 50_000) {
    badges.push({ label: `До ${rub.format(offer.maxAmountRub)} ₽`, tone: 'teal' });
  }
  if (offer.hasSbp) badges.push({ label: 'СБП', tone: 'teal' });
  if (offer.isRoundTheClock) badges.push({ label: '24/7', tone: 'teal' });
  const facts = offerFacts(offer);
  const psk = offer.pskText.replace(/^(?:ПСК|полная стоимость кредита \(займа\))\s*[·:–-]?\s*/i, '');
  const bflPsk = offer.pskText.replace(/^ПСК\s*[·:–-]?\s*/i, '');
  const rate = offer.rateText.replace(/^ставка\s+/i, '');
  const heading = <h4 className={`min-w-0 text-xl font-bold text-slate-900 ${compactOnMobile ? 'max-md:text-lg max-md:leading-tight' : ''}`}>{offer.title}</h4>;
  const showFooterMarking = adMarkingInFooter && offer.category === 'mfo';
  const matchFacts = getOfferMatchFacts(offer);
  const profile = offer.approvalProfile;
  const complaints = matchFacts.cbrComplaintsBadge;
  const cbrProfile = offer.category === 'mfo' ? (offer.cbrProfile ?? null) : null;
  const cbrRegNumber = cbrProfile?.regNumber ?? offer.cbrRegistryNumber ?? null;
  const hasCbrInfo = offer.category === 'mfo' && Boolean(cbrRegNumber || cbrProfile);
  const formattedTermsDate = formatVerifiedDate(offer.termsVerifiedAt);
  const formattedCbrSyncedDate = cbrProfile ? formatVerifiedDate(cbrProfile.cbrSyncedAt) : null;
  const formattedRegisteredDate = cbrProfile?.registeredAt ? formatVerifiedDate(cbrProfile.registeredAt) : null;
  const termsFreshnessText = formattedTermsDate
    ? `Условия проверены: ${formattedTermsDate}`
    : 'Дата сверки не указана';
  const hasSupplement = Boolean(hasCbrInfo || profile);
  const adMarking = <>Реклама · {offer.legalEntity} · ИНН {offer.inn} · erid: {offer.erid}</>;
  const loanPricing = <>
    <p>{`Полная стоимость кредита (займа) ${psk}`.replace(/(\S)\s+(годовых)$/u, '$1\u00A0$2')}</p>
    <p>Ставка {rate}</p>
  </>;
  const ebsToneClass = cbrProfile?.ebsPhase === 'mandatory_active'
    ? 'border-amber-200 bg-amber-50 text-amber-950 hover:bg-amber-100/80'
    : 'border-sky-200 bg-sky-50 text-sky-950 hover:bg-sky-100/80';

  return (
    <Article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white [overflow-wrap:anywhere]">
      {!showFooterMarking && (
        <p className={`border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-xs leading-relaxed text-slate-500 ${compactOnMobile ? 'max-md:px-3 max-md:py-1.5' : ''}`}>
          {adMarking}
        </p>
      )}
      <div data-offer-click-area={Boolean(application) || undefined} className={`${compactOnMobile ? 'p-3 md:p-5' : 'p-4 sm:p-5'} ${application ? 'cursor-pointer' : ''}`}>
        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${compactOnMobile ? 'max-md:gap-2' : ''} ${repaymentEstimate ? 'max-md:gap-y-1' : ''}`}>
          <div className="min-w-0 sm:col-start-1 sm:row-start-1">
            <div className={`flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 ${compactOnMobile ? 'max-md:gap-x-2 max-md:gap-y-1' : ''}`}>
              {heading}
              {badges.length > 0 && (
                <ul className="flex min-w-0 flex-wrap gap-1.5">
                  {badges.slice(0, 2).map((badge) => (
                    <li
                      key={badge.label}
                      className={`${badge.tone === 'teal'
                        ? 'rounded-lg bg-teal-50 px-2 py-1 text-sm font-medium text-teal-950'
                        : 'rounded-lg bg-slate-100 px-2 py-1 text-sm font-medium text-slate-600'} ${compactOnMobile ? 'max-md:py-0.5 max-md:text-xs' : ''}`}
                    >
                      {badge.label}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {hasCbrInfo && (
              <div
                data-offer-cbr-bar
                className={`mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-700 ${compactOnMobile ? 'max-md:mt-1.5 max-md:text-[11px]' : ''}`}
              >
                {cbrProfile && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-950">
                    <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-emerald-700" />
                    {cbrProfile.mfoTypeLabel}
                  </span>
                )}
                {cbrRegNumber && (
                  <span
                    className="text-slate-600"
                    title={formattedRegisteredDate ? `В реестре ЦБ РФ с ${formattedRegisteredDate}` : undefined}
                  >
                    рег. ЦБ №{cbrRegNumber}
                    {cbrProfile?.tenureLabel && <> · {cbrProfile.tenureLabel}</>}
                  </span>
                )}
                {cbrProfile && (
                  <a
                    href={calculatorPaths.mfo_checker}
                    title="Проверить статус МФО в реестре ЦБ РФ и правила биометрии ЕБС"
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${ebsToneClass}`}
                  >
                    {cbrProfile.ebsBadge}
                  </a>
                )}
                {cbrProfile?.dossierSlug && (
                  <a
                    href={`/mfo/${cbrProfile.dossierSlug}`}
                    className="inline-flex items-center font-medium text-teal-800 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-950"
                  >
                    Досье в реестре ЦБ →
                  </a>
                )}
              </div>
            )}
            {facts.length > 0 && (
              <dl className={`mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 ${compactOnMobile ? 'max-md:mt-2 max-md:gap-x-3 max-md:gap-y-1 max-md:p-2' : ''}`}>
                {facts.map((fact) => (
                  <div key={fact.label} className="min-w-0">
                    <dt className="text-xs text-slate-500">
                      {fact.label}
                      {showTermsMatch && (fact.label === 'Сумма' || fact.label === 'Срок') && (
                        <span data-offer-term-match className="ml-1 inline-flex rounded bg-teal-100 px-0.5 align-middle text-teal-900" title="В пределах условий оффера">
                          <Check aria-hidden="true" className="size-3" />
                          <span className="sr-only">в пределах условий оффера</span>
                        </span>
                      )}
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {children}
          </div>
          <div className={`min-w-0 sm:col-start-2 sm:row-start-1 sm:max-w-full sm:self-center sm:justify-self-end ${showFooterMarking ? '' : 'sm:row-span-2'} ${repaymentEstimate ? 'sm:w-56' : 'sm:w-auto'}`}>
            {repaymentEstimate}
            <PartnerGoLink
              href={partnerGoHref(offer.id, pageSlug, calcSegment, position)}
              metrikaCounterId={metrikaCounterId}
              onActivate={application?.onActivate}
              className={`relative flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-800 py-3 text-center font-semibold text-white shadow-sm transition hover:bg-teal-900 sm:w-auto sm:min-w-56 ${application ? 'px-3 text-sm leading-tight' : 'px-5 text-base'}`}
            >
              <span className={updating ? 'invisible' : undefined}>
                {application?.label ?? (offer.category === 'mfo' ? 'Подать заявку онлайн →' : 'Перейти к предложению →')}
              </span>
              {updating && (
                <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center gap-2">
                  <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" />
                  Пересчитываем…
                </span>
              )}
            </PartnerGoLink>
            {compareControl && (
              <button
                type="button"
                aria-pressed={compareControl.selected}
                disabled={compareControl.disabled && !compareControl.selected}
                title={compareControl.disabled && !compareControl.selected ? 'Максимум 3 предложения для сравнения' : undefined}
                onClick={compareControl.onToggle}
                className={`mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  compareControl.selected
                    ? 'border-teal-700 bg-teal-50 text-teal-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-900 disabled:cursor-not-allowed disabled:opacity-50'
                }`}
              >
                <Scale aria-hidden="true" className="size-3.5 shrink-0" />
                {compareControl.selected ? 'В сравнении ✓' : 'Сравнить'}
              </button>
            )}
            {offer.category === 'mfo' && offer.isRoundTheClock && (
              <p className={`mt-2 text-center text-xs font-normal text-slate-500 ${compactOnMobile ? 'max-md:hidden' : ''}`}>Онлайн-оформление 24/7</p>
            )}
          </div>
          {!showFooterMarking && (
            <div className={offer.category === 'bfl'
              ? 'min-w-0 space-y-1 text-sm font-normal text-slate-600 sm:col-start-1 sm:row-start-2'
              : 'min-w-0 space-y-0.5 text-xs font-normal leading-relaxed text-slate-500 sm:col-start-1 sm:row-start-2'}>
              {offer.category === 'bfl' ? (
                <>
                  <p>ПСК · {bflPsk}</p>
                  <p>Стоимость услуг · {offer.rateText}</p>
                </>
              ) : loanPricing}
            </div>
          )}
        </div>
      </div>
      {offer.category === 'bfl' ? (
        <p className="flex min-h-16 items-center bg-amber-50 px-4 py-3 text-sm font-medium leading-relaxed text-slate-900">{bankruptcyWarning}</p>
      ) : (
        <footer className={showFooterMarking
          ? `mx-3 mb-2 rounded-lg bg-slate-50/70 ${hasSupplement ? 'py-0.5' : 'py-1'} text-xs leading-[15px] text-slate-700`
          : 'border-t border-slate-200 bg-slate-50 text-sm leading-relaxed text-slate-700'}>
          <div className={showFooterMarking
            ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2'
            : 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-200 px-4 py-3'}>
            <a href={offer.officialTermsUrl} rel="nofollow sponsored" className={showFooterMarking
              ? `inline-flex ${hasSupplement ? 'min-h-[22px]' : 'min-h-[30px]'} items-center font-medium underline decoration-slate-400 underline-offset-2 hover:text-teal-800`
              : 'inline-flex min-h-11 items-center font-medium text-teal-800 underline underline-offset-2'}>
              Изучите все условия кредита (займа)
            </a>
            {cbrProfile?.phone && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <Phone aria-hidden="true" className="size-3 shrink-0 text-slate-500" />
                Тел. ЦБ: {cbrProfile.phone}
              </span>
            )}
          </div>
          <p className={showFooterMarking ? `flex ${hasSupplement ? 'min-h-[22px]' : 'min-h-8 py-0.5'} items-center px-2` : 'flex min-h-14 items-center px-4 py-3'}>Оценивайте свои финансовые возможности и риски</p>
          {showFooterMarking && (
            <>
              <div className="px-2 pb-0.5 text-slate-600">{loanPricing}</div>
              <p className="px-2 text-[11px] leading-[14px] text-slate-600">{adMarking}</p>
              {hasSupplement && (
                <div className="px-2 text-[11px] leading-[15px]">
                  {profile && (
                    <details>
                      <summary className="cursor-pointer font-medium text-teal-900">
                        Кому одобряют / Почему отказ
                      </summary>
                      <p className="mt-1">Кому подходит: {profile.bestFor.join('; ')}.</p>
                      <p className="mt-1">Причины отказа: {profile.rejectReasons.join('; ')}.</p>
                    </details>
                  )}
                </div>
              )}
            </>
          )}
          {hasCbrInfo && (
            <div
              data-offer-freshness-dates
              className={showFooterMarking
                ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 px-2 pt-0.5 text-[11px] text-slate-600'
                : 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-200/80 px-4 py-2 text-xs text-slate-600'}
            >
              <span>{termsFreshnessText}</span>
              {formattedCbrSyncedDate && <span>Реестр ЦБ: {formattedCbrSyncedDate}</span>}
            </div>
          )}
          {complaints && (
            <div className={showFooterMarking ? 'px-2 py-1' : 'border-t border-slate-200/80 px-4 py-2'}>
              <CbrComplaintsBadge
                indexValue={complaints.indexValue}
                periodLabel={complaints.periodLabel}
                href={complaints.url}
                size="sm"
              />
            </div>
          )}
          {offer.slug && (
            <OfferFeedbackControl
              offerSlug={offer.slug}
              pageSlug={pageSlug}
              summary={offer.feedbackSummary}
              metrikaCounterId={metrikaCounterId}
              compact={showFooterMarking}
            />
          )}
        </footer>
      )}
    </Article>
  );
}
