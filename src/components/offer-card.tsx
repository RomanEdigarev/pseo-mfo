import type { ReactNode } from 'react';
import { PartnerGoLink } from '@/components/partner-go-link';
import type { PublicOffer } from '@/lib/offer-publication';

const bankruptcyWarning = 'Банкротство влечет негативные последствия, в том числе ограничения на получение кредита и повторное банкротство в течение пяти лет. Предварительно обратитесь к своему кредитору и в МФЦ.';

const categoryLabels = {
  mfo: 'Микрозайм',
  bfl: 'Услуги по банкротству',
  refinance: 'Рефинансирование',
  credit_card: 'Кредитная карта',
} satisfies Record<PublicOffer['category'], string>;

export function OfferCard({ offer, pageSlug, calcSegment, position, zeroPercentApplied, metrikaCounterId, children }: {
  offer: PublicOffer;
  pageSlug: string;
  calcSegment: string;
  position: number;
  zeroPercentApplied?: boolean;
  metrikaCounterId?: number | null;
  children?: ReactNode;
}) {
  const query = new URLSearchParams({ pageSlug, calcSegment, pos: String(position) });
  const badges: string[] = [];
  if (offer.category === 'mfo' && zeroPercentApplied) badges.push('0% первый заём');
  if (offer.hasSbp) badges.push('СБП');
  if (offer.isRoundTheClock) badges.push('24/7');

  return (
    <article className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white [overflow-wrap:anywhere]">
      <div className="p-4 sm:p-5">
        <p className="text-xs leading-relaxed text-slate-600">Реклама · {offer.legalEntity} · ИНН {offer.inn} · erid: {offer.erid}</p>
        <p className="mt-2 text-sm text-slate-600">{categoryLabels[offer.category]}</p>
        <h4 className="text-lg font-semibold">{offer.title}</h4>
        <div className="mt-2 space-y-1 text-sm text-slate-700">
          {offer.category === 'bfl' ? (
            <>
              <p>ПСК · {offer.pskText.replace(/^ПСК\s*[·:–-]?\s*/i, '')}</p>
              <p>Стоимость услуг · {offer.rateText}</p>
            </>
          ) : (
            <>
              <p className="font-semibold">Полная стоимость кредита (займа) {offer.pskText.replace(/^(?:ПСК|полная стоимость кредита \(займа\))\s*[·:–-]?\s*/i, '')}</p>
              <p>Ставка {offer.rateText.replace(/^ставка\s+/i, '')}</p>
            </>
          )}
        </div>
        {badges.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {badges.map((badge) => <li key={badge} className="rounded-lg bg-teal-50 px-2 py-1 text-sm font-medium text-teal-950">{badge}</li>)}
          </ul>
        )}
        {children}
        <PartnerGoLink href={`/api/go/${offer.id}?${query}`} metrikaCounterId={metrikaCounterId} className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-teal-900">
          Перейти к предложению
        </PartnerGoLink>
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
