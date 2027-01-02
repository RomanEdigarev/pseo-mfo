import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { FsspPmCalculator } from '@/components/calculators/fssp-pm-calculator';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage, SchemaWebApplication } from '@/components/pseo/schema-page';
import { FSSP_PM_DATASET_2027 } from '@/lib/calculators/fssp-pm-data';
import { getMetrikaCounterId } from '@/lib/env';
import { getContextualOfferCopy } from '@/lib/monetization/contextual-offers';
import { loadContextualOffers } from '@/lib/monetization/load-contextual-offers';
import {
  calculatorPaths,
  canonicalMetadata,
  clusterPaths,
  documentBuilderPath,
  documentBuilderPaths,
} from '@/lib/pseo/urls';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
});

const meta = {
  title: 'Калькулятор удержаний ФССП и сохранения ПМ 2027 — Опора',
  description:
    'Рассчитайте удержания приставов ФССП с зарплаты и пенсии с учётом ПМ на 2027 год (22 047 ₽ по РФ и регионы). Проверка 50%/70%, иждивенцев и пошаговая подача.',
} satisfies Metadata;

const FAQ_ITEMS = [
  {
    question: 'Сколько процентов приставы могут удерживать с зарплаты или пенсии в 2027 году?',
    answer:
      'По общим долгам (кредиты, микрозаймы, ЖКХ, налоги, штрафы) — не более 50% от дохода после удержания НДФЛ (ч. 2 ст. 99 ФЗ № 229-ФЗ). По алиментам на несовершеннолетних детей, возмещению вреда здоровью, вреда в связи со смертью кормильца и ущерба от преступления — до 70% (ч. 3 ст. 99 ФЗ № 229-ФЗ).',
  },
  {
    question: 'Какой прожиточный минимум сохраняют приставы с 1 января 2027 года?',
    answer:
      'По Федеральному закону от 30.11.2026 № 358-ФЗ с 1 января 2027 года федеральный прожиточный минимум для трудоспособного населения составляет 22 047 ₽. По ч. 1.1 ст. 99 ФЗ № 229-ФЗ сохраняется именно эта сумма либо региональный ПМ для вашей социально-демографической группы, если в субъекте РФ он выше.',
  },
  {
    question: 'Какой ПМ сохраняется пенсионеру в 2027 году?',
    answer:
      'Даже если региональный ПМ пенсионера ниже федерального ПМ трудоспособного населения (например, в Москве ПМ пенсионера — 19 787 ₽), по ч. 1.1 ст. 99 ФЗ № 229-ФЗ пристав обязан сохранить не меньше федерального ПМ трудоспособного населения — 22 047 ₽. В регионах, где ПМ пенсионера выше 22 047 ₽ (например, ЯНАО — 23 831 ₽, Чукотка — 45 401 ₽), сохраняется повышенный региональный ПМ.',
  },
  {
    question: 'Можно ли сохранить прожиточный минимум сразу на нескольких банковских счетах?',
    answer:
      'Нет. По ч. 5.1 ст. 69 ФЗ № 229-ФЗ неприкосновенный прожиточный минимум можно закрепить только за одним счётом в одном банке, на который поступает основной доход. Если зарплата и пенсия приходят в разные банки, защитить удастся только один выбранный счёт.',
  },
  {
    question: 'Как сохранить прожиточный минимум, если взыскатель отнёс исполнительный лист напрямую в банк?',
    answer:
      'С 2022 года заявление о сохранении ПМ можно подать напрямую в банк, в который кредитор предъявил исполнительный документ без участия ФССП (ч. 6 ст. 8 ФЗ № 229-ФЗ). Укажите реквизиты одного счёта, приложите документы о доходах — банк обязан оставлять защищённую сумму ежемесячно.',
  },
  {
    question: 'Как увеличить защищаемую сумму, если на иждивении есть дети или нетрудоспособные родственники?',
    answer:
      'Пристав сам не вправе сохранять больше одного ПМ на должника. Чтобы дополнительно защитить средства на детей или иных иждивенцев, нужно подать заявление в суд, выдавший исполнительный документ, по ч. 5.2 ст. 69 ФЗ № 229-ФЗ. На практике суды часто добавляют от 0,5 до 1,0 детского ПМ на каждого ребёнка в зависимости от участия второго родителя.',
  },
  {
    question: 'Распространяется ли сохранение ПМ на долги по алиментам (70%)?',
    answer:
      'Нет. В силу ч. 3.1 ст. 99 ФЗ № 229-ФЗ право на сохранение прожиточного минимума не применяется при взыскании алиментов, возмещении вреда здоровью, вреда в связи со смертью кормильца и ущерба, причинённого преступлением.',
  },
] as const;

const STEPS_2027 = [
  {
    title: 'Выберите один счёт для защиты',
    detail:
      'Определите банковский счёт, на который поступает зарплата или пенсия. Сохранение ПМ действует только на один счёт в одном банке (ч. 5.1 ст. 69 ФЗ № 229-ФЗ).',
  },
  {
    title: 'Подготовьте реквизиты и подтверждение дохода',
    detail:
      'Понадобятся номер исполнительного производства (ИП), реквизиты выбранного счёта и документ о регулярном доходе (справка о доходах, выписка СФР о пенсии или справка о самозанятости).',
  },
  {
    title: 'Подайте заявление через Госуслуги или в отделение ФССП',
    detail:
      'На портале Госуслуг откройте услугу «Подача заявлений и ходатайств в ФССП» → «Сохранить прожиточный минимум», выберите нужное ИП и укажите реквизиты счёта. Если лист подан кредитором напрямую в банк — подайте заявление в отделение этого банка.',
  },
  {
    title: 'Дождитесь постановления пристава и отметки в банке',
    detail:
      'Пристав рассматривает ходатайство и направляет постановление в банк и работодателю (обычно до 10 рабочих дней). Убедитесь в мобильном банке, что к счёту применена защита ПМ.',
  },
  {
    title: 'Учтите правило календарного месяца и перерасчёт с 01.01.2027',
    detail:
      'Неизрасходованный остаток защищённого ПМ не переносится на следующий месяц — 1-го числа остаток прошлого месяца может быть списан. С 1 января 2027 года защищаемая сумма подлежит индексации до нового ПМ (от 22 047 ₽ по РФ); если банк удержал по старым ставкам 2026 года, направьте повторное ходатайство.',
  },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return { ...meta, ...canonicalMetadata(calculatorPaths.fssp_pm) };
}

export default async function FsspWithholdingCalculatorPage() {
  await connection();
  const h1 = 'Калькулятор удержаний приставов ФССП с сохранением прожиточного минимума (2027)';
  const contextualOffers = await loadContextualOffers('fssp', 3);
  const contextualCopy = getContextualOfferCopy('fssp');
  const metrikaCounterId = getMetrikaCounterId();

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaWebApplication
        name={h1}
        description={meta.description}
        path={calculatorPaths.fssp_pm}
      />
      <SchemaPage title={meta.title} description={meta.description} faq={FAQ_ITEMS} />
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Калькуляторы', path: clusterPaths.calculator },
          { name: 'Калькулятор удержаний ФССП и ПМ 2027', path: calculatorPaths.fssp_pm },
        ]}
      />

      <nav aria-label="Хлебные крошки" className="text-sm text-slate-600">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li><Link href="/" className="hover:text-teal-900 hover:underline">Главная</Link></li>
          <li aria-hidden="true">/</li>
          <li><Link href={clusterPaths.calculator} className="hover:text-teal-900 hover:underline">Калькуляторы</Link></li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-slate-900">Удержания ФССП и ПМ 2027</li>
        </ol>
      </nav>

      <header className="mt-4 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
          {h1}
        </h1>
        <section
          aria-label="Главное за 15 секунд"
          className="mt-4 rounded-xl border border-teal-800/15 bg-teal-50 p-4 text-sm leading-relaxed text-slate-800 sm:text-base"
        >
          <p className="font-semibold text-teal-950">Главное за 15 секунд</p>
          <p className="mt-1">
            С <strong>1 января 2027 года</strong> федеральный прожиточный минимум для трудоспособного населения
            установлен в размере <strong>{rub.format(FSSP_PM_DATASET_2027.federal.working)}</strong> (ФЗ от 30.11.2026 № 358-ФЗ).
            По ч. 1.1 ст. 99 ФЗ № 229-ФЗ должник по кредитам, МФО и ЖКХ вправе сохранить на{' '}
            <strong>одном банковском счёте</strong> наибольшую из двух сумм — федеральный ПМ трудоспособного населения
            или региональный ПМ своей категории. На алименты и возмещение вреда (удержания до 70%) льгота не распространяется.
          </p>
        </section>
      </header>

      <FsspPmCalculator />

      <ContextualOfferStrip
        offers={contextualOffers}
        pageSlug="fssp-pm"
        calcSegment="fssp_tool"
        heading={contextualCopy.heading}
        subheading={contextualCopy.subheading}
        ctaHref={contextualCopy.ctaHref}
        ctaLabel={contextualCopy.ctaLabel}
        metrikaCounterId={metrikaCounterId}
        layout="grid"
        className="mt-8"
      />

      <div className="mt-10 max-w-4xl space-y-10">
        {/* Таблица-справочник ПМ на 2027 год */}
        <section aria-labelledby="pm-2027-table">
          <h2 id="pm-2027-table" className="text-2xl font-semibold">
            Величина прожиточного минимума на 2027 год (РФ и ключевые регионы)
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">
            Данные действуют с <strong>01.01.2027</strong> (сверка от <strong>29.12.2026</strong>).
            Если региональный ПМ для вашей группы ниже <strong>{rub.format(FSSP_PM_DATASET_2027.federal.working)}</strong>,
            при расчёте защиты в ФССП применяется федеральный порог трудоспособного населения.
          </p>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead className="bg-teal-50 text-slate-900">
                <tr>
                  <th scope="col" className="p-3 font-semibold">Субъект РФ</th>
                  <th scope="col" className="p-3 text-right font-semibold">Трудоспособные</th>
                  <th scope="col" className="p-3 text-right font-semibold">Пенсионеры</th>
                  <th scope="col" className="p-3 text-right font-semibold">Дети</th>
                  <th scope="col" className="p-3 font-semibold">Нормативный источник</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr className="bg-teal-50/40 font-medium">
                  <td className="p-3">Российская Федерация (федеральный ПМ)</td>
                  <td className="p-3 text-right font-semibold text-teal-950">
                    {rub.format(FSSP_PM_DATASET_2027.federal.working)}
                  </td>
                  <td className="p-3 text-right">{rub.format(FSSP_PM_DATASET_2027.federal.pensioner)}</td>
                  <td className="p-3 text-right">{rub.format(FSSP_PM_DATASET_2027.federal.child)}</td>
                  <td className="p-3 text-xs text-slate-600">{FSSP_PM_DATASET_2027.federalLegalSource}</td>
                </tr>
                {FSSP_PM_DATASET_2027.regions.map((region) => (
                  <tr key={region.code} className="align-top">
                    <td className="p-3 font-medium text-slate-900">{region.name}</td>
                    <td className="p-3 text-right">{rub.format(region.working)}</td>
                    <td className="p-3 text-right">{rub.format(region.pensioner)}</td>
                    <td className="p-3 text-right">{rub.format(region.child)}</td>
                    <td className="p-3 text-xs text-slate-600">{region.legalSource}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Пошаговая инструкция */}
        <section aria-labelledby="fssp-steps-2027">
          <h2 id="fssp-steps-2027" className="text-2xl font-semibold">
            Как подать заявление на сохранение ПМ через Госуслуги или напрямую в банк в 2027 году
          </h2>
          <ol className="mt-4 space-y-3">
            {STEPS_2027.map((step, index) => (
              <li key={step.title} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="font-semibold text-slate-900">
                  {index + 1}. {step.title}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-700">{step.detail}</p>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-sm text-slate-700">
            Нужен готовый документ для суда? Соберите{' '}
            <Link
              href={documentBuilderPaths['sohranenie-pm-cherez-sud']}
              className="font-semibold text-teal-800 underline underline-offset-4"
            >
              заявление в суд о сохранении ПМ с учётом иждивенцев (Word / PDF)
            </Link>{' '}
            или откройте{' '}
            <Link href={documentBuilderPath} className="font-semibold text-teal-800 underline underline-offset-4">
              все шаблоны конструктора заявлений
            </Link>
            .
          </p>
        </section>

        {/* FAQ */}
        <section aria-labelledby="fssp-faq">
          <h2 id="fssp-faq" className="text-2xl font-semibold">Частые вопросы</h2>
          <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {FAQ_ITEMS.map(({ question, answer }) => (
              <details key={question} className="px-4 sm:px-6">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">
                  {question}
                </summary>
                <p className="pb-4 text-sm leading-relaxed text-slate-700">{answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Дисклеймер и Provenance */}
        <div className="space-y-3">
          <ProvenanceBadge verifiedAt={FSSP_PM_DATASET_2027.verifiedAt} />
          <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
            Дисклеймер: калькулятор выполняет справочный расчёт на основании ФЗ № 229-ФЗ «Об исполнительном производстве»
            и утверждённых величин прожиточного минимума на 2027 год. Расчёт не является юридической консультацией и
            не заменяет постановление судебного пристава-исполнителя или определение суда. При наличии нескольких
            исполнительных производств или зонального деления ПМ внутри субъекта РФ (например, в северных районах Якутии)
            уточняйте итоговую сумму по месту жительства.
          </p>
        </div>
      </div>
    </main>
  );
}
