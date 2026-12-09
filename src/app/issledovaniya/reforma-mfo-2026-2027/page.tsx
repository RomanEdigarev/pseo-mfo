import Link from 'next/link';
import { connection } from 'next/server';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage } from '@/components/pseo/schema-page';
import { EmbedReformWidget } from '@/components/research/embed-reform-widget';
import { buildMfoReformDataset } from '@/lib/content/mfo-reform-dataset';
import { complaintsReport } from '@/lib/mfo/cbr-complaints';
import { calculatorPaths, canonicalMetadata, sitePaths } from '@/lib/pseo/urls';

const meta = {
  title: 'Реформа МФО и микрозаймов 2026–2027: хронология ЦБ РФ и база жалоб',
  description: 'Точные даты 545-ФЗ, 41-ФЗ (ЕБС), 9-ФЗ и 161-ФЗ, таблица жалоб Банка России на 100 тыс. договоров и открытый датасет в CSV и JSON.',
};

export async function generateMetadata() {
  await connection();
  return { ...meta, ...canonicalMetadata(sitePaths.researchReform2027) };
}

export default async function MfoReformResearchPage() {
  await connection();
  const dataset = buildMfoReformDataset();

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaPage {...meta} />
      <SchemaBreadcrumbs items={[
        { name: 'Главная', path: '/' },
        { name: 'Методология', path: sitePaths.methodology },
        { name: 'Реформа МФО 2026–2027', path: sitePaths.researchReform2027 },
      ]} />

      <h1 className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
        Реформа МФО и займов 2026–2027: нормы ЦБ РФ и данные жалоб
      </h1>

      <section aria-labelledby="quick-facts-title" className="mt-6 max-w-3xl rounded-2xl border border-teal-900/15 bg-[#e8efea] p-4 sm:p-6">
        <h2 id="quick-facts-title" className="text-xl font-semibold text-slate-900">
          Краткая сводка по датам и границам применимости
        </h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-800">
          <li><strong>С 01.03.2026 (41-ФЗ):</strong> обязательная биометрия ЕБС для дистанционных займов МФК.</li>
          <li><strong>С 01.04.2026 (545-ФЗ):</strong> предел начислений по новым обычным займам до года снижен до 100% от суммы займа.</li>
          <li><strong>01.10.2026 – 31.03.2027 (545-ФЗ):</strong> не более 2 действующих займов с ПСК свыше 200% годовых.</li>
          <li><strong>С 01.03.2027 (41-ФЗ):</strong> обязательная биометрия ЕБС распространяется на все МКК при онлайн-выдаче.</li>
          <li><strong>С 01.04.2027 (545-ФЗ):</strong> не более 1 действующего займа с ПСК свыше 100% и 3-дневный период охлаждения (новый дорогой заём оформляется не ранее 4-го календарного дня после полного погашения предыдущего).</li>
          <li><strong>9-ФЗ (период охлаждения при выдаче):</strong> пауза 4 часа для сумм 50 000–200 000 ₽ включительно и 48 часов для сумм свыше 200 000 ₽.</li>
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href={calculatorPaths.mfo_eligibility} className="inline-flex min-h-11 items-center rounded-lg bg-teal-900 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800">
            Проверить свой сценарий (F1)
          </Link>
          <a href="/api/datasets/mfo-reform-2027?format=csv" download="mfo-reform-2027.csv" className="inline-flex min-h-11 items-center rounded-lg border border-teal-800 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50">
            Скачать датасет CSV
          </a>
          <a href="/api/datasets/mfo-reform-2027?format=json" download="mfo-reform-2027.json" className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50">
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
                  <td className="p-3 whitespace-nowrap font-medium">{fact.validFrom}</td>
                  <td className="p-3">
                    <a href={fact.sourceUrl} className="underline text-teal-900">{fact.lawReference ?? fact.sourceType}</a>
                  </td>
                  <td className="p-3 whitespace-nowrap">{String(fact.value)} ({fact.unit})</td>
                  <td className="p-3">{fact.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="complaints-title" className="mt-8 max-w-4xl">
        <h2 id="complaints-title" className="text-2xl font-semibold text-slate-900">
          Рэнкинг обоснованных жалоб ЦБ РФ ({complaintsReport.year} год)
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Показатель рассчитывается по официальным таблицам Банка России на 100 тыс. заключённых договоров. Отсутствие ИНН в таблице означает отсутствие компании в опубликованном перечне с 2+ обоснованными жалобами за период ({' '}
          <a href={complaintsReport.url} className="underline text-teal-900">методика ЦБ РФ</a>).
        </p>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="p-3 font-semibold">ИНН кредитора</th>
                <th className="p-3 font-semibold">Жалоб на 100 тыс. договоров</th>
                <th className="p-3 font-semibold">Индикатор</th>
                <th className="p-3 font-semibold">Дата сверки</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {dataset.cbrComplaints.map((row) => (
                <tr key={row.inn}>
                  <td className="p-3 font-mono">{row.inn}</td>
                  <td className="p-3">{row.complaintsPer100k === null ? 'Не включён в таблицу ЦБ' : row.complaintsPer100k}</td>
                  <td className="p-3">{row.tone}</td>
                  <td className="p-3">{row.retrievedAt.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="mt-8 max-w-3xl">
        <EmbedReformWidget />
      </div>

      <ProvenanceBadge verifiedAt="2026-12-09" className="mt-6 max-w-3xl" />
    </main>
  );
}
