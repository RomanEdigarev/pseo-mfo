import type { ReactNode } from 'react';
import { PartnerGoLink } from '@/components/partner-go-link';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { PublicOffer } from '@/lib/offer-publication';

const bankruptcyWarning = 'Банкротство влечет негативные последствия, в том числе ограничения на получение кредита и повторное банкротство в течение пяти лет. Предварительно обратитесь к своему кредитору и в МФЦ.';

const categoryLabels = {
  mfo: 'Микрозайм',
  bfl: 'Услуги по банкротству',
  refinance: 'Рефинансирование',
  credit_card: 'Кредитная карта',
} satisfies Record<PublicOffer['category'], string>;

const rub = new Intl.NumberFormat('ru-RU');

type OfferCardOffer = PublicOffer & Partial<Pick<PublicMfoOffer, 'minTermDays' | 'maxTermDays' | 'ageMin' | 'ageMax' | 'payoutMethods'>>;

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
    facts.push({ label: 'Срок', value: `${offer.minTermDays} – ${offer.maxTermDays} дней` });
  }
  facts.push({ label: 'Получение', value: payoutText(offer) });
  if (offer.ageMin != null && offer.ageMax != null) {
    facts.push({ label: 'Возраст', value: `${offer.ageMin} – ${offer.ageMax} лет` });
  }
  return facts;
}

export function OfferCard({ offer, pageSlug, calcSegment, position, zeroPercentApplied, metrikaCounterId, compactOnMobile, repaymentEstimate, children }: {
  offer: OfferCardOffer;
  pageSlug: string;
  calcSegment: string;
  position: number;
  zeroPercentApplied?: boolean;
  metrikaCounterId?: number | null;
  compactOnMobile?: boolean;
  repaymentEstimate?: ReactNode;
  children?: ReactNode;
}) {
  const query = new URLSearchParams({ pageSlug, calcSegment, pos: String(position) });
  const badges: Array<{ label: string; tone: 'teal' | 'slate' }> = [];
  if (offer.category !== 'mfo') badges.push({ label: categoryLabels[offer.category], tone: 'slate' });
  if (offer.category === 'mfo' && zeroPercentApplied) badges.push({ label: '0% первый заём', tone: 'teal' });
  if (offer.hasSbp) badges.push({ label: 'СБП', tone: 'teal' });
  if (offer.isRoundTheClock) badges.push({ label: '24/7', tone: 'teal' });
  const facts = offerFacts(offer);
  const psk = offer.pskText.replace(/^(?:ПСК|полная стоимость кредита \(займа\))\s*[·:–-]?\s*/i, '');
  const bflPsk = offer.pskText.replace(/^ПСК\s*[·:–-]?\s*/i, '');
  const rate = offer.rateText.replace(/^ставка\s+/i, '');

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white [overflow-wrap:anywhere]">
      <p className={`border-b border-slate-100 bg-slate-50/70 px-4 py-2 text-xs leading-relaxed text-slate-500 ${compactOnMobile ? 'max-md:px-3 max-md:py-1.5' : ''}`}>
        Реклама · {offer.legalEntity} · ИНН {offer.inn} · erid: {offer.erid}
      </p>
      <div className={compactOnMobile ? 'p-3 md:p-5' : 'p-4 sm:p-5'}>
        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center ${compactOnMobile ? 'max-md:gap-2' : ''} ${repaymentEstimate ? 'max-md:gap-y-1' : ''}`}>
          <div className="min-w-0 sm:col-start-1 sm:row-start-1">
            <div className={`flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 ${compactOnMobile ? 'max-md:gap-x-2 max-md:gap-y-1' : ''}`}>
              <h4 className={`text-xl font-bold text-slate-900 ${compactOnMobile ? 'max-md:text-lg max-md:leading-tight' : ''}`}>{offer.title}</h4>
              {badges.length > 0 && (
                <ul className="flex min-w-0 flex-wrap gap-1.5">
                  {badges.map((badge) => (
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
                    <dt className="text-xs text-slate-500">{fact.label}</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-slate-900">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {children}
          </div>
          <div className={`min-w-0 sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:max-w-full sm:self-center sm:justify-self-end ${repaymentEstimate ? 'sm:w-56' : 'sm:w-auto'}`}>
            {repaymentEstimate}
            <PartnerGoLink
              href={`/api/go/${offer.id}?${query}`}
              metrikaCounterId={metrikaCounterId}
              className="flex min-h-12 w-full items-center justify-center rounded-xl bg-teal-800 px-5 py-3 text-center text-base font-semibold text-white shadow-sm transition hover:bg-teal-900 sm:w-auto sm:min-w-56"
            >
              {offer.category === 'mfo' ? 'Подать заявку онлайн →' : 'Перейти к предложению →'}
            </PartnerGoLink>
            {offer.category === 'mfo' && offer.isRoundTheClock && (
              <p className="mt-2 text-center text-xs font-normal text-slate-500">Онлайн-оформление 24/7</p>
            )}
          </div>
          <div className={offer.category === 'bfl'
            ? 'min-w-0 space-y-1 text-sm font-normal text-slate-600 sm:col-start-1 sm:row-start-2'
            : 'min-w-0 space-y-0.5 text-xs font-normal leading-relaxed text-slate-500 sm:col-start-1 sm:row-start-2'}>
            {offer.category === 'bfl' ? (
              <>
                <p>ПСК · {bflPsk}</p>
                <p>Стоимость услуг · {offer.rateText}</p>
              </>
            ) : (
              <>
                <p>{`Полная стоимость кредита (займа) ${psk}`.replace(/(\S)\s+(годовых)$/u, '$1\u00A0$2')}</p>
                <p>Ставка {rate}</p>
              </>
            )}
          </div>
        </div>
      </div>
      {offer.category === 'bfl' ? (
        <p className="flex min-h-16 items-center bg-amber-50 px-4 py-3 text-sm font-medium leading-relaxed text-slate-900">{bankruptcyWarning}</p>
      ) : (
        <div className="border-t border-slate-200 bg-slate-50 text-sm leading-relaxed text-slate-700">
          <a href={offer.officialTermsUrl} rel="nofollow sponsored" className="flex min-h-14 items-center border-b border-slate-200 px-4 py-3 font-medium text-teal-800 underline underline-offset-2">
            Изучите все условия кредита (займа)
          </a>
          <p className="flex min-h-14 items-center px-4 py-3">Оценивайте свои финансовые возможности и риски</p>
        </div>
      )}
    </article>
  );
}
