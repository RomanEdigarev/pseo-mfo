import type { Ref } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { OfferCard } from '@/components/offer-card';
import type { QuizResult } from '@/lib/bfl/quiz';
import type { PublicOffer } from '@/lib/offer-publication';

export type CompletedQuiz = { result: QuizResult; totalDebtRub: number };

const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const card = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6';
const unknown = 'Нужны дополнительные сведения';

function status(value: boolean | null, yes: string, no: string) {
  if (value === null) return unknown;
  return value ? yes : no;
}

function PartnerSelection({ partners, debt, result, pageSlug, metrikaCounterId }: {
  partners: PublicOffer[] | null; debt: number; result: QuizResult; pageSlug: string; metrikaCounterId?: number | null;
}) {
  const categories = new Set<PublicOffer['category']>(result.recommendedOfferCategories);
  const matching = partners?.filter((partner) => categories.has(partner.category) &&
    debt >= partner.minAmountRub && debt <= partner.maxAmountRub).slice(0, 3);

  return (
    <section className={card} aria-labelledby="partners-heading">
      <h3 id="partners-heading" className="text-xl font-semibold">{categories.size === 1 && categories.has('bfl') ? 'Партнёры по банкротству' : 'Подходящие предложения'}</h3>
      {matching?.length ? (
        <div className="mt-4 grid gap-3">
          {matching.map((offer, index) => (
            <OfferCard key={offer.id} offer={offer} pageSlug={pageSlug} calcSegment={result.calcSegment} position={index + 1} metrikaCounterId={metrikaCounterId} />
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          {partners === null ? 'Подборка временно недоступна.' : 'Сейчас подходящих предложений нет.'}
        </p>
      )}
    </section>
  );
}

export function BankruptcyResult({ assessment, partners, heading, pageSlug, metrikaCounterId }: {
  assessment: CompletedQuiz; partners: PublicOffer[] | null; heading: Ref<HTMLHeadingElement>; pageSlug: string;
  metrikaCounterId?: number | null;
}) {
  const { result, totalDebtRub } = assessment;
  const costs = result.estimatedCourtMandatoryCostsRub;
  let summary = result.verdictTitle;
  if (result.mfcEligible !== true && result.courtFilingRequired === true) {
    summary = 'По вашим ответам есть обязанность обратиться в арбитражный суд';
  } else if (result.mfcEligible === null) {
    summary = 'Уточните условия обращения в МФЦ';
  } else if (!result.mfcEligible && result.courtEligible === null) {
    summary = 'Для оценки самостоятельной подачи в суд нужны дополнительные сведения';
  } else if (result.verdict === 'restructure_or_negotiate') {
    summary = 'По вашим ответам самостоятельная подача заявления в суд недоступна';
  }

  const legalStatuses = [
    ['Внесудебное банкротство через МФЦ', status(result.mfcEligible, 'Условия выполняются', 'Условия не выполняются')],
    ['Добровольное обращение в суд', status(result.courtHasVoluntaryGround, 'Основание есть', 'Основание не выявлено')],
    ['Обязанность подать заявление в суд', status(result.courtFilingRequired, 'Возникает по вашим ответам', 'По вашим ответам не возникает')],
    ['Самостоятельная подача с учётом предыдущего банкротства', status(result.courtEligible, 'Доступна', 'Недоступна по вашим ответам')],
  ];

  const costItems = [
    ['Госпошлина при подаче должником', rubles.format(costs.stateDutyRub)],
    ['Депозит финансовому управляющему за одну процедуру', rubles.format(costs.financialManagerDepositRub)],
    ['Публикации и почтовые расходы, оценка', `${rubles.format(costs.publicationsAndMailMinRub)} – ${rubles.format(costs.publicationsAndMailMaxRub)}`],
  ];

  return (
    <div className="space-y-4">
      <section aria-labelledby="result-heading" className="min-w-0 rounded-2xl border border-teal-900/15 bg-[#e8efea] p-4 sm:p-6">
        <p className="flex items-center gap-2 text-sm font-semibold text-teal-900">
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" /> Предварительная оценка
        </p>
        <h2 id="result-heading" ref={heading} tabIndex={-1} className="mt-2 scroll-mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">{summary}</h2>
        <dl className="mt-4 divide-y divide-teal-900/15 border-y border-teal-900/15">
          {legalStatuses.map(([label, value]) => (
            <div key={label} className="grid gap-0.5 py-2.5 text-sm sm:grid-cols-2 sm:gap-3">
              <dt className="text-slate-700">{label}</dt><dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        {result.mfcEligible === true && (
          <p className="mt-3 text-sm leading-relaxed">
            Подача в МФЦ бесплатна. Внесудебная процедура длится шесть месяцев при отсутствии оснований для её прекращения.
          </p>
        )}
        {result.mfcEligible === false && result.mfcMissingReasons.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-relaxed">
            {result.mfcMissingReasons.map((reason) => <li key={reason}>{reason}</li>)}
          </ul>
        )}
        {result.courtFilingRequired === true && (
          <p className="mt-3 text-sm leading-relaxed">
            Срок подачи по ст. 213.4 составляет 30 рабочих дней со дня, когда вы узнали или должны были узнать о возникновении этой обязанности.
            {result.courtEligible !== true && ' Уточните, действует ли ограничение на повторную подачу.'}
          </p>
        )}
        <p className="mt-3 text-sm leading-relaxed">
          <a href="https://www.nalog.gov.ru/rn38/news/activities_fts/16640726/" className="font-medium text-teal-900 underline underline-offset-2">Разъяснение ФНС о процедуре через МФЦ</a>
        </p>
      </section>

      <section className={card} aria-labelledby="budget-heading">
        <h3 id="budget-heading" className="text-xl font-semibold">Оценка бюджета</h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Заложено на основные нужды в месяц {rubles.format(result.protectedMonthlyIncomeRub)}.
          {totalDebtRub > 0 && (result.canRepayIn36Months
            ? ' При таком бюджете остатка дохода ориентировочно хватит на погашение долга за 36 месяцев.'
            : ' При таком бюджете остатка дохода ориентировочно не хватит на погашение долга за 36 месяцев.')}
        </p>
        <p className="mt-2 text-sm text-slate-600">Оценка предполагает неизменный доход и отсутствие новых начислений.</p>
        {result.mfcEligible === false && result.courtEligible === false && result.courtFilingRequired === false && totalDebtRub > 0 && (
          <p className="mt-2 text-sm text-slate-700">Можно обсудить с кредиторами новый график платежей или реструктуризацию.</p>
        )}
      </section>

      <section className={card} aria-labelledby="costs-heading">
        <h3 id="costs-heading" className="text-xl font-semibold">Расходы при обращении в суд</h3>
        <dl className="mt-3 space-y-2 text-sm">
          {costItems.map(([label, value]) => (
            <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <dt className="text-slate-700">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-t border-slate-200 pt-2">
            <dt className="font-semibold">Итого, ориентир</dt><dd className="font-semibold tabular-nums">
              {rubles.format(costs.totalMandatoryMinRub)} – {rubles.format(costs.totalMandatoryMaxRub)}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Депозит вносят после принятия заявления арбитражным судом и до заседания по проверке его обоснованности. Услуги юриста, дополнительные процедуры и другие возможные расходы оплачиваются отдельно.
        </p>
      </section>

      <section className={card} aria-labelledby="risks-heading">
        <h3 id="risks-heading" className="text-xl font-semibold">Риски и ограничения</h3>
        {result.riskFlags.length ? (
          <ul className="mt-3 space-y-2 text-sm leading-relaxed">
            {result.riskFlags.map((risk) => (
              <li key={risk.code} className={`rounded-lg p-3 ${risk.severity === 'high' ? 'bg-amber-50 text-amber-950' : 'bg-slate-50 text-slate-700'}`}>{risk.message}</li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-slate-600">По отмеченным ответам дополнительные риски для имущества и долгов не выявлены.</p>}
      </section>

      {totalDebtRub > 0 && <PartnerSelection partners={partners} debt={totalDebtRub} result={result} pageSlug={pageSlug} metrikaCounterId={metrikaCounterId} />}
    </div>
  );
}
