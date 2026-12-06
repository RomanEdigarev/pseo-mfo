import type { ReactNode } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { PartnerGoLink } from '@/components/partner-go-link';
import { PartnerOfferArticle } from '@/components/partner-offer-article';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { complaintsReport, getCbrComplaintIndicator } from '@/lib/mfo/cbr-complaints';
import type { PublicOffer } from '@/lib/offer-publication';
import { partnerGoHref } from '@/lib/partner-tracking';

const bankruptcyWarning = 'Банкротство влечет негативные последствия, в том числе ограничения на получение кредита и повторное банкротство в течение пяти лет. Предварительно обратитесь к своему кредитору и в МФЦ.';

const categoryLabels = {
  mfo: 'Микрозайм',
  bfl: 'Услуги по банкротству',
  refinance: 'Рефинансирование',
  credit_card: 'Кредитная карта',
} satisfies Record<PublicOffer['category'], string>;

const rub = new Intl.NumberFormat('ru-RU');
const complaintNumber = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 5 });
const complaintColors = { green: 'bg-green-600', amber: 'bg-amber-500', red: 'bg-red-600' };

type OfferCardOffer = PublicOffer & Partial<Pick<PublicMfoOffer, 'minTermDays' | 'maxTermDays' | 'ageMin' | 'ageMax' | 'payoutMethods' | 'firstLoanPromotion'>>;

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

export function OfferCard({ offer, pageSlug, calcSegment, position, zeroPercentApplied, metrikaCounterId, compactOnMobile, repaymentEstimate, application, updating, showTermsMatch, listScore, adMarkingInFooter, children }: {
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
  listScore?: number;
  adMarkingInFooter?: boolean;
  application?: { label?: string; onActivate: () => void };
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
  const registryDate = offer.cbrRegistryNumber && offer.termsVerifiedAt
    ? offer.termsVerifiedAt.split('-').reverse().join('.') : null;
  const profile = offer.approvalProfile;
  const complaints = offer.category === 'mfo' ? getCbrComplaintIndicator(offer.inn) : null;
  const hasSupplement = Boolean(registryDate || profile);
  const adMarking = <>Реклама · {offer.legalEntity} · ИНН {offer.inn} · erid: {offer.erid}</>;
  const loanPricing = <>
    <p>{`Полная стоимость кредита (займа) ${psk}`.replace(/(\S)\s+(годовых)$/u, '$1\u00A0$2')}</p>
    <p>Ставка {rate}</p>
  </>;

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
              {listScore === undefined ? heading : (
                <div className="flex min-w-0 items-center gap-1.5">
                  {heading}
                  <span data-offer-list-score={listScore} title="Условный балл в подборке" className="shrink-0 whitespace-nowrap rounded bg-teal-50 px-1 text-xs font-semibold leading-4 text-teal-950">
                    Рейтинг {listScore}%
                  </span>
                </div>
              )}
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
          <a href={offer.officialTermsUrl} rel="nofollow sponsored" className={showFooterMarking
            ? `flex ${hasSupplement ? 'min-h-[22px]' : 'min-h-[30px]'} items-center px-2 font-medium underline decoration-slate-400 underline-offset-2 hover:text-teal-800`
            : 'flex min-h-14 items-center border-b border-slate-200 px-4 py-3 font-medium text-teal-800 underline underline-offset-2'}>
            Изучите все условия кредита (займа)
          </a>
          <p className={showFooterMarking ? `flex ${hasSupplement ? 'min-h-[22px]' : 'min-h-8 py-0.5'} items-center px-2` : 'flex min-h-14 items-center px-4 py-3'}>Оценивайте свои финансовые возможности и риски</p>
          {showFooterMarking && (
            <>
              <div className="px-2 pb-0.5 text-slate-600">{loanPricing}</div>
              <p className="px-2 text-[11px] leading-[14px] text-slate-600">{adMarking}</p>
              {hasSupplement && (
                <div className="px-2 text-[11px] leading-[15px]">
                  {profile ? (
                    <details>
                      <summary className="cursor-pointer font-medium text-teal-900">
                        Кому одобряют / Почему отказ{registryDate && <span className="ml-1 inline-block bg-teal-50 px-1 font-normal text-teal-950">Реестр ЦБ · Проверено {registryDate}</span>}
                      </summary>
                      <p className="mt-1">Кому подходит: {profile.bestFor.join('; ')}.</p>
                      <p className="mt-1">Причины отказа: {profile.rejectReasons.join('; ')}.</p>
                      {registryDate && <p className="mt-1">Реестр ЦБ № {offer.cbrRegistryNumber} · Проверено {registryDate}</p>}
                    </details>
                  ) : <p title={`Запись № ${offer.cbrRegistryNumber}`}>Реестр ЦБ · Проверено {registryDate}</p>}
                </div>
              )}
            </>
          )}
          {complaints && <a href={complaintsReport.url} className="flex min-h-6 items-center gap-1.5 px-2 py-1 text-[11px] leading-tight text-slate-700 underline decoration-slate-400 underline-offset-2">
            <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${complaintColors[complaints.tone]}`} />
            {complaints.value === null ? `Вне таблиц жалоб ЦБ за ${complaintsReport.year} год` :
              `${complaintNumber.format(complaints.value)} жалоб на 100 тыс. договоров · ЦБ, ${complaintsReport.year}`}
          </a>}
        </footer>
      )}
    </Article>
  );
}
