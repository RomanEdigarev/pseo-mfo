import Link from 'next/link';
import { connection } from 'next/server';
import { CbrComplaintsBadge } from '@/components/mfo/cbr-complaints-badge';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaArticle, SchemaBreadcrumbs, SchemaPage } from '@/components/pseo/schema-page';
import { EmbedReformWidget } from '@/components/research/embed-reform-widget';
import { normalizeInn } from '@/lib/cbr/normalize';
import { buildMfoReformDataset } from '@/lib/content/mfo-reform-dataset';
import { complaintsReport } from '@/lib/mfo/cbr-complaints';
import { getMfoDisplayName } from '@/lib/mfo/content';
import { getAllMfoEntities, getMfoDirectoryStats } from '@/lib/mfo/directory-store';
import type { MfoEntity } from '@/lib/mfo/types';
import {
  calculatorPaths,
  canonicalMetadata,
  documentBuilderPath,
  mfoEntityPath,
  sitePaths,
} from '@/lib/pseo/urls';

const meta = {
  title: 'Реформа МФО и займов 2026–2027: хронология ЦБ РФ и база жалоб',
  description:
    'Точные даты 545-ФЗ, 41-ФЗ (ЕБС), 9-ФЗ и 161-ФЗ, таблица обоснованных жалоб ЦБ РФ с досье МФО, чек-лист заёмщика и открытый датасет в CSV и JSON.',
};

const reformFaq = [
  {
    question: 'Сколько дорогих займов одновременно можно иметь в 2026–2027 годах по 545-ФЗ?',
    answer:
      'С 1 октября 2026 по 31 марта 2027 года действует переходный лимит — не более двух действующих займов с ПСК свыше 200% годовых. С 1 апреля 2027 года правило ужесточается: не более одного займа с ПСК свыше 100% годовых и обязательный 3-дневный период охлаждения после полного погашения предыдущего.',
  },
  {
    question: 'Когда для онлайн-займа в МКК станет обязательной биометрия ЕБС по 41-ФЗ?',
    answer:
      'Для микрофинансовых компаний (МФК) подтверждение личности через Единую биометрическую систему (ЕБС) обязательно при дистанционной выдаче с 1 марта 2026 года. Для микрокредитных компаний (МКК) это требование вступает в силу с 1 марта 2027 года.',
  },
  {
    question: 'Снижается ли потолок переплаты 100% для старых займов, оформленных до 1 апреля 2026 года?',
    answer:
      'Нет. Предел всех начислений (процентов, неустоек и комиссий) в размере 100% от суммы займа применяется к обычным потребительским займам сроком до года, заключённым с 1 апреля 2026 года. Для договоров с 1 июля 2023 по 31 марта 2026 года сохраняется потолок 130%.',
  },
  {
    question: 'Как рассчитывается показатель жалоб Банка России на 100 тысяч договоров?',
    answer:
      'Банк России публикует рэнкинг МФО, в отношении которых за отчётный год поступило две и более обоснованных жалобы потребителей. Показатель равен числу обоснованных жалоб в пересчёте на 100 000 заключённых договоров. Отсутствие компании в таблице означает, что она не попала в антирэнкинг ЦБ за этот период.',
  },
  {
    question: 'В какой срок можно отказаться от платной страховки или допуслуги МФО?',
    answer:
      'По договорам потребительского займа, заключённым после вступления в силу поправок к ст. 7 353-ФЗ, действует базовый 30-дневный период охлаждения со дня выражения согласия на дополнительную услугу. Для возврата средств направляется письменное заявление кредитору или поставщику услуги.',
  },
] as const;

function formatRuDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export async function generateMetadata() {
  await connection();
  return { ...meta, ...canonicalMetadata(sitePaths.researchReform2027) };
}

export default async function MfoReformResearchPage() {
  await connection();
  const dataset = buildMfoReformDataset();
  const dirStats = getMfoDirectoryStats();
  const entities = getAllMfoEntities();

  const entityByInn = new Map<string, MfoEntity>();
  for (const entity of entities) {
    const norm = normalizeInn(entity.inn);
    if (!norm) continue;
    const prev = entityByInn.get(norm);
    if (!prev || (prev.status !== 'active' && entity.status === 'active')) {
      entityByInn.set(norm, entity);
    }
  }

  const latestFactDate = dataset.facts.reduce(
    (max, f) => (f.retrievedAt > max ? f.retrievedAt : max),
    '2026-12-09',
  );
  const verifiedAt =
    dirStats.lastVerifiedAt > latestFactDate ? dirStats.lastVerifiedAt : latestFactDate;

  const enrichedComplaints = dataset.cbrComplaints.map((row) => {
    const norm = normalizeInn(row.inn);
    const entity = norm ? entityByInn.get(norm) : undefined;
    return {
      ...row,
      entity,
      displayName: entity ? getMfoDisplayName(entity) : null,
    };
  });

  const inRankingCount = enrichedComplaints.filter((r) => r.complaintsPer100k !== null).length;

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaPage title={meta.title} description={meta.description} faq={reformFaq} />
      <SchemaArticle
        headline={meta.title}
        description={meta.description}
        path={sitePaths.researchReform2027}
        datePublished="2026-12-09"
        dateModified={verifiedAt}
      />
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Методология', path: sitePaths.methodology },
          { name: 'Реформа МФО 2026–2027', path: sitePaths.researchReform2027 },
        ]}
      />

      <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
        Реформа МФО и займов 2026–2027: нормы ЦБ РФ и данные жалоб
      </h1>
      <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-700">
        Справочное исследование ключевых ограничений рынка микрозаймов в России на 2026–2027 годы:
        поэтапное снижение переплаты по 545-ФЗ, введение обязательной биометрии ЕБС по 41-ФЗ, паузы
        выдачи по 9-ФЗ и официальный рэнкинг обоснованных жалоб Банка России с прямыми ссылками на
        досье кредиторов.
      </p>

      <section
        aria-labelledby="quick-facts-title"
        className="mt-6 max-w-3xl rounded-2xl border border-teal-900/15 bg-[#e8efea] p-4 sm:p-6"
      >
        <h2 id="quick-facts-title" className="text-xl font-semibold text-slate-900">
          Краткая сводка по датам и границам применимости
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-800">
          <li>
            <strong>С 01.03.2026 (41-ФЗ):</strong> обязательная биометрия ЕБС для дистанционных
            займов МФК.
          </li>
          <li>
            <strong>С 01.04.2026 (545-ФЗ):</strong> предел начислений по новым обычным займам до
            года снижен со 130% до 100% от суммы займа.
          </li>
          <li>
            <strong>01.10.2026 – 31.03.2027 (545-ФЗ):</strong> не более 2 действующих займов с ПСК
            свыше 200% годовых.
          </li>
          <li>
            <strong>С 01.03.2027 (41-ФЗ):</strong> обязательная биометрия ЕБС распространяется на
            все МКК при онлайн-выдаче.
          </li>
          <li>
            <strong>С 01.04.2027 (545-ФЗ):</strong> не более 1 действующего займа с ПСК свыше 100%
            и 3-дневный период охлаждения (новый дорогой заём оформляется не ранее 4-го
            календарного дня после полного погашения предыдущего).
          </li>
          <li>
            <strong>9-ФЗ (период охлаждения при выдаче):</strong> пауза 4 часа для сумм 50 000–200
            000 ₽ включительно и 48 часов для сумм свыше 200 000 ₽.
          </li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href={calculatorPaths.mfo_eligibility}
            className="inline-flex min-h-11 items-center rounded-lg bg-teal-900 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Проверить свой сценарий (545-ФЗ / ЕБС)
          </Link>
          <a
            href="/api/datasets/mfo-reform-2027?format=csv"
            download="mfo-reform-2027.csv"
            className="inline-flex min-h-11 items-center rounded-lg border border-teal-800 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50"
          >
            Скачать датасет CSV
          </a>
          <a
            href="/api/datasets/mfo-reform-2027?format=json"
            download="mfo-reform-2027.json"
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50"
          >
            JSON API
          </a>
        </div>
      </section>

      <section aria-labelledby="chronology-title" className="mt-8 max-w-4xl">
        <h2 id="chronology-title" className="text-2xl font-semibold text-slate-900">
          Хронология регуляторных ограничений (2025–2027)
        </h2>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="p-3 font-semibold">Дата начала</th>
                <th className="p-3 font-semibold">Норма / ФЗ</th>
                <th className="p-3 font-semibold">Показатель</th>
                <th className="p-3 font-semibold">Содержание нормы</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {dataset.facts.map((fact) => (
                <tr key={fact.id}>
                  <td className="p-3 whitespace-nowrap font-medium">
                    {formatRuDate(fact.validFrom)}
                  </td>
                  <td className="p-3">
                    <a
                      href={fact.sourceUrl}
                      rel="noopener noreferrer"
                      className="text-teal-900 underline"
                    >
                      {fact.lawReference ?? fact.sourceType}
                    </a>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    {String(fact.value)} ({fact.unit})
                  </td>
                  <td className="p-3">{fact.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="practical-impact-title" className="mt-8 max-w-4xl">
        <h2 id="practical-impact-title" className="text-2xl font-semibold text-slate-900">
          Что реформа меняет на практике для заёмщика
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-base font-semibold text-slate-900">
              1. Конец «цепочки займов» на перекрытие
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              До 31.03.2027 нельзя взять третий заём с ПСК &gt; 200%, а с 01.04.2027 нельзя
              оформить даже второй заём с ПСК &gt; 100% до полного закрытия первого и 3-дневной
              паузы. Если уже есть 2+ активных микрозайма, лучше оценить{' '}
              <Link href={calculatorPaths.mfo_cap} className="text-teal-900 underline">
                потолок переплаты 353-ФЗ
              </Link>{' '}
              или рефинансирование с ПСК ниже 100%.
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-base font-semibold text-slate-900">
              2. Обязательная биометрия ЕБС для онлайн-выдачи
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              МФК уже обязаны проверять клиента через ЕБС, а с 01.03.2027 требование охватит все
              МКК. Без подтверждённой биометрии онлайн-оформление станет недоступным — проверить
              статус конкретного кредитора можно в{' '}
              <Link href="/mfo/s-ebs" className="text-teal-900 underline">
                срезе МФО с ЕБС
              </Link>{' '}
              и{' '}
              <Link href={calculatorPaths.mfo_checker} className="text-teal-900 underline">
                чекере реестра ЦБ РФ
              </Link>
              .
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-base font-semibold text-slate-900">
              3. Потолок начислений 100% и контроль допуслуг
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              По обычным займам сроком до года, оформленным с 01.04.2026, сумма всех процентов,
              пеней и комиссий не может превысить 100% тела долга (при займе 15 000 ₽ потолок к
              возврату — 30 000 ₽). От навязанных страховок и подписок можно отказаться в течение
              30 календарных дней через{' '}
              <Link href={documentBuilderPath} className="text-teal-900 underline">
                конструктор заявлений
              </Link>
              .
            </p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-base font-semibold text-slate-900">
              4. Выбор кредитора по жалобам, а не по рекламе
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              Показатель обоснованных жалоб ЦБ РФ отражает реальные нарушения при выдаче и
              взыскании. В{' '}
              <Link href="/mfo/bez-zhalob" className="text-teal-900 underline">
                каталоге МФО без жалоб ЦБ
              </Link>{' '}
              собраны действующие организации из реестра ({dirStats.activeTotal} активных компаний),
              не попавшие в антирэнкинг регулятора.
            </p>
          </article>
        </div>
      </section>

      <section aria-labelledby="complaints-title" className="mt-8 max-w-4xl">
        <h2 id="complaints-title" className="text-2xl font-semibold text-slate-900">
          Рэнкинг обоснованных жалоб ЦБ РФ ({complaintsReport.year} год)
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          В выборке ниже сопоставлены {enrichedComplaints.length} отслеживаемых кредиторов (из них{' '}
          {inRankingCount} присутствуют в таблице ЦБ с 2+ обоснованными жалобами на 100 тыс.
          договоров). Отсутствие компании в таблице ЦБ означает, что она не попала в опубликованный
          антирэнкинг за отчётный период (
          <a
            href={complaintsReport.url}
            rel="noopener noreferrer"
            className="text-teal-900 underline"
          >
            методика Банка России
          </a>
          ).
        </p>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="p-3 font-semibold">Кредитор / ИНН</th>
                <th className="p-3 font-semibold">Тип</th>
                <th className="p-3 font-semibold">Уровень жалоб ЦБ РФ</th>
                <th className="p-3 font-semibold">Дата сверки</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {enrichedComplaints.map((row) => (
                <tr key={row.inn}>
                  <td className="p-3">
                    {row.entity && row.displayName ? (
                      <div>
                        {row.entity.indexable ? (
                          <Link
                            href={mfoEntityPath(row.entity.slug)}
                            className="font-medium text-teal-900 underline hover:text-teal-700"
                          >
                            {row.displayName}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-900">{row.displayName}</span>
                        )}
                        <div className="mt-0.5 font-mono text-xs text-slate-500">
                          ИНН {row.inn}
                        </div>
                      </div>
                    ) : (
                      <span className="font-mono text-slate-800">ИНН {row.inn}</span>
                    )}
                  </td>
                  <td className="p-3 whitespace-nowrap text-slate-700">
                    {row.entity ? (row.entity.type === 'MFK' ? 'МФК' : 'МКК') : '—'}
                  </td>
                  <td className="p-3">
                    <CbrComplaintsBadge indexValue={row.complaintsPer100k} size="sm" />
                  </td>
                  <td className="p-3 whitespace-nowrap text-slate-600">
                    {formatRuDate(row.retrievedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="reform-faq-title" className="mt-8 max-w-3xl">
        <h2 id="reform-faq-title" className="text-2xl font-semibold text-slate-900">
          Частые вопросы о реформе МФО 2026–2027
        </h2>
        <div className="mt-4 space-y-3">
          {reformFaq.map((item) => (
            <details
              key={item.question}
              className="rounded-2xl border border-slate-200 bg-white p-4"
            >
              <summary className="cursor-pointer font-medium text-slate-900">
                {item.question}
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-8 max-w-3xl">
        <EmbedReformWidget />
      </div>

      <ProvenanceBadge verifiedAt={verifiedAt} className="mt-6 max-w-3xl" />
    </main>
  );
}
