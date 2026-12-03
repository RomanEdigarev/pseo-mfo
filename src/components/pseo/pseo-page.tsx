import type { ReactNode } from 'react';
import { ScoringPrivacyNote } from '@/components/scoring-privacy-note';
import { MFO_LEGAL_LIMITS } from '@/lib/finance/mfo-cap';
import type { CostExample, PublishedPage } from '@/lib/pseo/page-record';
import { LoanIntentTools, PageTool } from './page-tool';
import { SchemaPage } from './schema-page';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

function TextList({ heading, items }: { heading: string; items: string[] }) {
  return (
    <section>
      <h2 className="text-2xl font-semibold">{heading}</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-700">
        {items.map((item, index) => <li key={index}>{item}</li>)}
      </ul>
    </section>
  );
}

function CityDetails({ city }: { city: NonNullable<PublishedPage['city']> }) {
  return (
    <section>
      <h2 className="text-2xl font-semibold">Арбитражный суд и прожиточный минимум</h2>
      <dl className="mt-3 grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 sm:p-6">
        <div>
          <dt className="font-semibold">Арбитражный суд</dt>
          <dd className="mt-1 text-slate-700">{city.arbitrationCourtName}<br />{city.arbitrationCourtAddress}</dd>
        </div>
        <div>
          <dt className="font-semibold">Региональный прожиточный минимум</dt>
          <dd className="mt-1 text-slate-700">{city.regionName} · {rub.format(city.livingWageRub)} по данным справочника</dd>
        </div>
      </dl>
    </section>
  );
}

function BflContent({ content }: { content: Extract<PublishedPage['contentJson'], { kind: 'bfl' }> }) {
  return (
    <>
      <TextList heading="Что важно знать" items={content.keyTakeaways} />
      <section aria-labelledby="bfl-comparison">
        <h2 id="bfl-comparison" className="text-2xl font-semibold">Банкротство через МФЦ и суд</h2>
        <table aria-labelledby="bfl-comparison" className="mt-3 w-full table-fixed border-collapse bg-white text-left text-sm sm:text-base">
          <thead className="bg-teal-50">
            <tr>
              <th scope="col" className="w-[33%] p-2 sm:p-3">Условие</th>
              <th scope="col" className="p-2 sm:p-3">МФЦ</th>
              <th scope="col" className="p-2 sm:p-3">Суд</th>
            </tr>
          </thead>
          <tbody>
            {content.comparisonRows.map(({ criterion, mfcOption, courtOption }, index) => (
              <tr key={index} className="border-t border-slate-200 align-top">
                <th scope="row" className="p-2 font-semibold sm:p-3">{criterion}</th>
                <td className="p-2 sm:p-3">{mfcOption}</td>
                <td className="p-2 sm:p-3">{courtOption}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <TextList heading="Ограничения и риски" items={content.pitfalls} />
    </>
  );
}

function MfoCostExample({ example }: { example: CostExample }) {
  const dailyRate = MFO_LEGAL_LIMITS.MAX_DAILY_RATE_PCT.toLocaleString('ru-RU');
  return (
    <section aria-labelledby="cost-example" className="rounded-2xl border border-teal-900/10 bg-[#e8efea] p-4 sm:p-6">
      <h2 id="cost-example" className="text-2xl font-semibold">Пример стоимости займа</h2>
      <p className="mt-2 text-slate-700">
        {rub.format(example.amountRub)} на {example.termDays} дн. с одним платежом в конце срока.
      </p>
      <dl className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-slate-700">По акции 0% при возврате в срок</dt>
          <dd className="mt-1 text-xl font-semibold">{rub.format(example.zeroPercentReturnRub)}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-700">В срок при {dailyRate}% в день</dt>
          <dd className="mt-1 text-xl font-semibold">{rub.format(example.standardRateReturnRub)}</dd>
        </div>
        <div>
          <dt className="text-sm text-slate-700">Предельная сумма с учётом основного долга</dt>
          <dd className="mt-1 text-xl font-semibold">{rub.format(example.legalMaxCapTotalRub)}</dd>
        </div>
      </dl>
      <p className="mt-4 text-sm leading-relaxed text-slate-700">
        Пример для обычного потребительского займа сроком не более года по договору с 1 апреля 2026 года.
        Ставка 0% действует при соблюдении условий акции кредитора.
      </p>
    </section>
  );
}

export function PseoPage({ page, loanIntent = false, relatedLinks }: {
  page: PublishedPage;
  loanIntent?: boolean;
  relatedLinks?: ReactNode;
}) {
  const { title, description, h1, contentJson: content, city, filterRulesJson } = page;
  const scoring = loanIntent || filterRulesJson.defaultCalculator === 'mfo_scoring';

  return (
    <main id="main" data-loan-intent={loanIntent || undefined} className={`page-container ${loanIntent ? 'pb-7 pt-3 sm:pb-10 md:pt-10' : 'py-7 sm:py-10'}`}>
      <SchemaPage title={title} description={description} faq={content.faq} />
      <header>
        <h1 className={`font-semibold tracking-tight ${loanIntent ? 'text-xl leading-tight md:text-5xl' : 'text-3xl sm:text-5xl'}`}>{h1}</h1>
        {!scoring && <p className="mt-3 max-w-3xl leading-relaxed text-slate-700">{content.introLead}</p>}
        <ScoringPrivacyNote className={loanIntent ? 'mt-3 max-md:hidden' : 'mt-3'} />
      </header>
      {loanIntent ? <LoanIntentTools page={page} /> : <PageTool page={page} />}
      <div className="mt-10 max-w-3xl space-y-8">
        {content.kind === 'mfo_intent' && <MfoCostExample example={content.costExample} />}
        {scoring && <p className="leading-relaxed text-slate-700">{content.introLead}</p>}
        {city && <CityDetails city={city} />}
        {content.kind === 'bfl' ? <BflContent content={content} /> : (
          <>
            <TextList heading="Как сравнить условия займа" items={content.selectionCriteria} />
            <TextList heading="Что проверить перед оформлением" items={content.borrowingPitfalls} />
          </>
        )}
        <section aria-labelledby="page-faq">
          <h2 id="page-faq" className="text-2xl font-semibold">Частые вопросы</h2>
          <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {content.faq.map(({ question, answer }, index) => (
              <details key={index} className="px-4 sm:px-6">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">{question}</summary>
                <p className="pb-4 leading-relaxed text-slate-700">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
      {relatedLinks}
    </main>
  );
}
