import type { Metadata } from 'next';
import { connection } from 'next/server';
import Link from 'next/link';
import { ArrowRight, FileText, LockKeyhole } from 'lucide-react';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs, SchemaPage, SchemaWebApplication } from '@/components/pseo/schema-page';
import { DOCUMENT_REGISTRY_LIST } from '@/lib/documents/registry';
import {
  calculatorPaths,
  canonicalMetadata,
  clusterPaths,
  documentBuilderPath,
  documentBuilderTemplatePath,
} from '@/lib/pseo/urls';

const meta = {
  title: 'Бесплатный конструктор заявлений в МФО, суд и ФССП — Word и PDF',
  description:
    'Соберите и скачайте в .docx и .pdf: отмену судебного приказа, сохранение ПМ с иждивенцами, возврат страховки МФО, отмену подписки брокера и отказ по 230-ФЗ.',
} satisfies Metadata;

const HUB_FAQ = [
  {
    question: 'Бесплатно ли скачивание готовых заявлений в Word (.docx) и PDF?',
    answer:
      'Да, все 5 конструкторов полностью бесплатны, без регистрации, СМС и скрытых подписок. Вы можете скачать документ в Word (.docx), PDF (.pdf) или скопировать текст одним кликом.',
  },
  {
    question: 'Передаются ли мои ФИО, адрес и реквизиты на сервер?',
    answer:
      'Нет. Вся генерация файлов .docx и .pdf выполняется локально в вашем браузере — персональные данные не отправляются на сервер и не сохраняются в базах данных.',
  },
  {
    question: 'Соответствуют ли документы требованиям судов, ФССП и Банка России в 2026–2027 годах?',
    answer:
      'Да. В шаблонах заложены актуальные нормы ГПК РФ (ст. 112, 128–129), ФЗ № 229-ФЗ (ч. 5.2 ст. 69, ч. 1.1 ст. 99 с федеральным ПМ 2027 года — 22 047 ₽), ФЗ № 353-ФЗ (30-дневный период охлаждения), ст. 16.1 ЗоЗПП в редакции ФЗ № 376-ФЗ (с 01.03.2026) и ФЗ № 230-ФЗ (ст. 4 и ст. 8, Приказ ФССП № 6).',
  },
  {
    question: 'Как узнать, куда и каким способом отправлять готовое заявление?',
    answer:
      'В каждый скачанный .docx и .pdf файл автоматически добавляется отдельная вторая страница-памятка с пошаговым порядком подачи (ГАС «Правосудие», Почта России с описью, Госуслуги, чат банка).',
  },
  {
    question: 'Когда нужно подавать заявление на отмену звонков коллекторов по ст. 4, а когда по ст. 8 ФЗ-230?',
    answer:
      'Отзыв согласия на контакты с родственниками и коллегами (ст. 4) подаётся в любой день. Полный отказ от звонков и СМС самому должнику (ст. 8) по закону действует только после 4 полных месяцев просрочки.',
  },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  return { ...meta, ...canonicalMetadata(documentBuilderPath) };
}

export default async function DocumentBuilderHubPage() {
  await connection();
  const h1 = 'Конструктор заявлений в МФО, суд, банк и ФССП (Word и PDF)';

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaWebApplication
        name={h1}
        description={meta.description}
        path={documentBuilderPath}
      />
      <SchemaPage title={meta.title} description={meta.description} faq={HUB_FAQ} />
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Калькуляторы', path: clusterPaths.calculator },
          { name: 'Конструктор заявлений', path: documentBuilderPath },
        ]}
      />

      <nav aria-label="Хлебные крошки" className="text-sm text-slate-600">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-teal-900 hover:underline">
              Главная
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={clusterPaths.calculator} className="hover:text-teal-900 hover:underline">
              Калькуляторы
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="font-medium text-slate-900">
            Конструктор заявлений
          </li>
        </ol>
      </nav>

      <header className="mt-4 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">{h1}</h1>
        <p className="mt-3 text-base leading-relaxed text-slate-700">
          Выберите нужный шаблон — заполните поля онлайн, проверьте предпросмотр листа A4 по стандарту
          делопроизводства РФ и скачайте готовый документ с памяткой подачи в <strong>.docx</strong>{' '}
          или <strong>.pdf</strong>.
        </p>

        <div className="mt-4 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
          <p>
            <strong>Полная приватность (152-ФЗ):</strong> все файлы собираются локально в браузере,
            персональные данные и реквизиты не передаются на сервер.
          </p>
        </div>
      </header>

      {/* Каталог 5 бесплатных конструкторов */}
      <section aria-labelledby="doc-catalog-heading" className="mt-8">
        <h2 id="doc-catalog-heading" className="text-xl font-semibold text-slate-900 sm:text-2xl">
          Выберите юридический документ (5 бесплатных конструкторов)
        </h2>

        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {DOCUMENT_REGISTRY_LIST.map((doc) => (
            <article
              key={doc.slug}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-teal-600"
            >
              <div>
                <div className="flex flex-wrap gap-1.5">
                  {doc.lawBadges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
                <h3 className="mt-3 text-lg font-semibold leading-snug text-slate-900">
                  <Link
                    href={documentBuilderTemplatePath(doc.slug)}
                    className="hover:text-teal-800 hover:underline"
                  >
                    {doc.shortTitle}
                  </Link>
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{doc.shortLead}</p>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <Link
                  href={documentBuilderTemplatePath(doc.slug)}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-800 hover:text-teal-950"
                >
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Собрать Word / PDF
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Связанные калькуляторы */}
      <section
        aria-labelledby="hub-related-tools"
        className="mt-10 max-w-4xl rounded-2xl border border-slate-200 bg-slate-50 p-5"
      >
        <h2 id="hub-related-tools" className="text-lg font-semibold text-slate-900">
          Калькуляторы и проверки перед подачей заявления
        </h2>
        <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
          <li>
            <Link
              href={calculatorPaths.fssp_pm}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-teal-900 hover:border-teal-600 hover:bg-teal-50"
            >
              Калькулятор удержаний ФССП и ПМ 2027
            </Link>
          </li>
          <li>
            <Link
              href={calculatorPaths.mfo_checker}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-teal-900 hover:border-teal-600 hover:bg-teal-50"
            >
              Проверка МФО по реестру и ЧС ЦБ РФ
            </Link>
          </li>
          <li>
            <Link
              href={calculatorPaths.mfo_cap}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-teal-900 hover:border-teal-600 hover:bg-teal-50"
            >
              Проверка лимита переплаты МФО (353-ФЗ)
            </Link>
          </li>
          <li>
            <Link
              href={calculatorPaths.mfo_eligibility}
              className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-teal-900 hover:border-teal-600 hover:bg-teal-50"
            >
              Чекер ограничений 545-ФЗ и биометрии ЕБС
            </Link>
          </li>
        </ul>
      </section>

      {/* FAQ */}
      <section aria-labelledby="hub-faq-heading" className="mt-10 max-w-4xl">
        <h2 id="hub-faq-heading" className="text-2xl font-semibold">
          Частые вопросы о конструкторе заявлений
        </h2>
        <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {HUB_FAQ.map(({ question, answer }) => (
            <details key={question} className="px-4 sm:px-6">
              <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">
                {question}
              </summary>
              <p className="pb-4 text-sm leading-relaxed text-slate-700">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <div className="mt-8 max-w-4xl space-y-3">
        <ProvenanceBadge verifiedAt="2026-12-29" />
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
          Дисклеймер: конструктор формирует типовые процессуальные и досудебные документы по действующим
          нормам законодательства РФ и носит справочный характер. Перед подачей проверьте реквизиты,
          сроки и приложите подтверждающие документы. При сложных спорах проконсультируйтесь с юристом.
        </p>
      </div>
    </main>
  );
}
