import type { Ref } from 'react';
import Link from 'next/link';
import { ArrowRight, Scale } from 'lucide-react';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { OfferCard } from '@/components/offer-card';
import { MFO_LEGAL_LIMITS } from '@/lib/finance/mfo-cap';
import { estimateMfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import type { MfoScoringInput, MfoScoringResult, RankedMfoMatch } from '@/lib/finance/mfo-scoring';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { PublicOffer } from '@/lib/offer-publication';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const pct = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });

function MatchDetails({ match, details, showRepaymentEstimate }: {
  match: RankedMfoMatch;
  details: PublicMfoOffer;
  showRepaymentEstimate?: boolean;
}) {
  const { offer, estimatedApprovalPct, estimatedReturnRub, appliedPskPct, creditLimitWarning, zeroPercentApplied } = match;
  const rate = zeroPercentApplied ? 0 : offer.dailyRatePct;

  return (
    <>
      <p className="mt-3 text-sm text-slate-700">
        {appliedPskPct !== null && <>ПСК для расчёта {pct.format(appliedPskPct)}% годовых · </>}
        Ставка для расчёта {pct.format(rate)}% в день
        {zeroPercentApplied && ' при возврате в срок'}
      </p>
      {details.acceptsBadCredit && <p className="mt-1 text-sm text-slate-700">Рассматривает заявки со сложной кредитной историей</p>}
      {details.noPhoneCalls && <p className="mt-1 text-sm text-slate-700">Без звонков оператора</p>}
      <dl className={`mt-3 grid min-w-0 gap-3 rounded-xl bg-slate-50 p-3 ${showRepaymentEstimate ? '' : 'grid-cols-2'}`}>
        <div className="min-w-0">
          <dt className="text-sm text-slate-700">Оценка шансов</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{estimatedApprovalPct}%</dd>
        </div>
        {!showRepaymentEstimate && (
          <div className="min-w-0">
            <dt className="text-sm text-slate-700">К возврату в срок</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{rub.format(estimatedReturnRub)}</dd>
          </div>
        )}
      </dl>
      {creditLimitWarning && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-relaxed text-amber-950">{creditLimitWarning}</p>}
    </>
  );
}

export function MfoScoringResultView({ input, result, heading, catalog, alternatives, pageSlug, metrikaCounterId, showRepaymentEstimate }: {
  input: MfoScoringInput;
  result: MfoScoringResult;
  heading: Ref<HTMLHeadingElement>;
  catalog: PublicMfoOffer[] | null;
  alternatives: PublicOffer[];
  pageSlug: string;
  metrikaCounterId?: number | null;
  showRepaymentEstimate?: boolean;
}) {
  const { approvalIndexPct, matches, shouldCrossSellBfl } = result;
  const publicOffers = new Map(catalog?.map((offer) => [offer.id, offer]));
  const showAlternatives = input.age >= 18 && ((input.overdueMfoCount ?? 0) > 0 || shouldCrossSellBfl);
  const alternativeOffers = ['refinance', 'credit_card'].flatMap((category) =>
    alternatives.find((offer) => offer.category === category) ?? []);

  return (
    <div className="min-w-0 space-y-4">
      <section aria-labelledby="scoring-result-title" className="min-w-0 rounded-2xl border border-teal-900/10 bg-[#e8efea] p-4 sm:p-6">
        <h2 id="scoring-result-title" tabIndex={-1} ref={heading} className="text-xl font-semibold sm:text-2xl">Ваша оценка</h2>
        <p className="mt-3 flex flex-wrap items-baseline gap-x-3 text-teal-950">
          <strong className="text-4xl font-semibold tabular-nums">{approvalIndexPct}%</strong>
          <span className="text-sm font-medium">Индекс шансов на одобрение</span>
        </p>
        <div aria-hidden="true" className="mt-2 h-2.5 overflow-hidden rounded-full bg-teal-900/15">
          <div className="h-full rounded-full bg-teal-800" style={{ width: `${approvalIndexPct}%` }} />
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          {input.age < 18 ? 'Микрозаймы в подборе доступны с 18 лет.' : 'Индекс рассчитан по вашим ответам. Решение по заявке принимает МФО.'}
        </p>

        <div className="mt-4 rounded-xl bg-white/80 p-3">
          <p className="text-sm text-slate-700">К возврату по обычному займу</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{rub.format(result.estimatedStandardReturnRub)}</p>
          <p className="mt-1 text-sm text-slate-700">
            За {input.termDays} дн. при ставке {pct.format(MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT)}% в день и одном платеже в конце срока.
          </p>
        </div>
        <a href="#scoring-form-title" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-900 underline underline-offset-2 lg:hidden">Изменить параметры</a>
      </section>

      <section aria-labelledby="scoring-offers-title" className="min-w-0">
        <h3 id="scoring-offers-title" className="text-lg font-semibold">Подходящие предложения</h3>
        <p role="status" className="mt-1 text-sm text-slate-700">
          {catalog === null ? 'Каталог временно недоступен.' : matches.length > 0 ? `Найдено: ${matches.length}` : 'По указанным условиям предложений нет.'}
        </p>
        {matches.length > 0 && (
          <MfoOfferList pageSlug={pageSlug} calcSegment={result.calcSegment} metrikaCounterId={metrikaCounterId} ordered loanIntent={showRepaymentEstimate}
            items={matches.flatMap((match, index) => {
              const offer = publicOffers.get(match.offer.id);
              return offer ? [{
                offer, position: index + 1, zeroPercentApplied: match.zeroPercentApplied,
                repayment: showRepaymentEstimate ? estimateMfoOfferRepayment(offer, input) : undefined,
                children: <MatchDetails match={match} details={offer} showRepaymentEstimate={showRepaymentEstimate} />,
              }] : [];
            })}
          />
        )}
      </section>

      {showAlternatives && (
        <aside className="rounded-2xl border border-teal-900/15 bg-white p-4 sm:p-5" aria-labelledby="scoring-bfl-title">
          <div className="flex items-start gap-2">
            <Scale aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-800" />
            <h3 id="scoring-bfl-title" className="text-lg font-semibold">Варианты решения по долгам</h3>
          </div>
          {shouldCrossSellBfl && <p className="mt-2 text-sm leading-relaxed text-slate-700">{result.bflCrossSellMessage}</p>}
          <Link href="/kalkulyator/bankrotstvo" prefetch={false} className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-teal-800 hover:underline">
            Калькулятор банкротства <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
          {alternativeOffers.length > 0 && (
            <ul className="mt-2 space-y-3">
              {alternativeOffers.map((offer, index) => (
                <li key={offer.id}><OfferCard offer={offer} pageSlug={pageSlug} calcSegment={result.calcSegment}
                  position={matches.length + index + 1} metrikaCounterId={metrikaCounterId} compactOnMobile /></li>
              ))}
            </ul>
          )}
        </aside>
      )}
    </div>
  );
}
