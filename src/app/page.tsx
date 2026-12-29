import {
  ArrowDown,
  ArrowRight,
  Calculator,
  ChartNoAxesCombined,
  FileText,
  Landmark,
  Scale,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { connection } from 'next/server';
import {
  calculatorPaths,
  canonicalMetadata,
  clusterPaths,
  documentBuilderPath,
  sitePaths,
} from '@/lib/pseo/urls';

export async function generateMetadata() {
  await connection();
  return canonicalMetadata(sitePaths.home);
}

const tools = [
  {
    number: '01',
    icon: ChartNoAxesCombined,
    title: 'Подбор займа и прескоринг',
    description:
      'Предварительная оценка параметров заявки по двойной шкале «Онлайн-МФО vs Кредитные карты» с учётом ПДН и ограничений 2026–2027.',
    label: 'Сравнить условия',
    href: calculatorPaths.mfo_scoring,
    cta: 'Открыть прескоринг',
    secondary: { href: clusterPaths.mfo_intent, label: 'Займы и карты по условиям' },
  },
  {
    number: '02',
    icon: Landmark,
    title: 'Удержания ФССП и ПМ 2027',
    description:
      'Расчёт списаний приставами 50% или 70% от дохода и суммы сохранения прожиточного минимума с учётом индексации с 1 января 2027 года.',
    label: 'Защита дохода',
    href: calculatorPaths.fssp_pm,
    cta: 'Рассчитать удержания',
  },
  {
    number: '03',
    icon: SearchCheck,
    title: 'Проверка МФО по ЦБ РФ',
    description:
      'Сверка компании по Государственному реестру МФО и списку нелегальных кредиторов Банка России, а также статус правил ЕБС с 1 марта 2027.',
    label: 'Реестр и чёрный список',
    href: calculatorPaths.mfo_checker,
    cta: 'Проверить МФО',
  },
  {
    number: '04',
    icon: FileText,
    title: 'Конструктор заявлений',
    description:
      '5 бесплатных шаблонов (.docx и .pdf) локально в браузере: отмена судебного приказа, сохранение ПМ, возврат страховки и подписки брокера, 230-ФЗ.',
    label: 'Юридические документы',
    href: documentBuilderPath,
    cta: 'Собрать документ',
  },
  {
    number: '05',
    icon: Calculator,
    title: 'Проверка 545-ФЗ и переплаты',
    description:
      'Проверка лимита на дорогие займы (1 заём с ПСК > 100%), периода охлаждения, биометрии ЕБС и законного потолка начислений по договору.',
    label: 'Лимиты и стоимость',
    href: calculatorPaths.mfo_eligibility,
    cta: 'Проверить 545-ФЗ',
    secondary: { href: calculatorPaths.mfo_cap, label: 'Калькулятор переплаты' },
  },
  {
    number: '06',
    icon: Scale,
    title: 'Калькулятор банкротства',
    description:
      'Проверка оснований для судебного и внесудебного списания долгов через МФЦ, ориентир по расходам и возможным последствиям процедуры.',
    label: 'Разобраться с долгами',
    href: calculatorPaths.bfl,
    cta: 'Открыть калькулятор',
    secondary: { href: clusterPaths.bfl_city, label: 'О процедуре банкротства' },
  },
];

export default function HomePage() {
  return (
    <main id="main" className="page-container">
      <section aria-labelledby="hero-title" className="grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-[1.5fr_1fr] lg:gap-20">
        <div>
          <p className="mb-5 text-xs font-semibold uppercase tracking-[0.16em] text-teal-800">Финансы без лишнего давления</p>
          <h1 id="hero-title" className="max-w-3xl text-4xl font-semibold leading-[1.12] tracking-tight text-slate-900 sm:text-6xl">
            Разобраться с долгами.<br /><span className="text-teal-800">Начать с цифр.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">Понять стоимость займа, оценить долговую нагрузку и узнать о вариантах решения — спокойно, шаг за шагом.</p>
          <a href="#tools" className="mt-8 inline-flex min-h-12 items-center justify-center gap-3 rounded-xl bg-teal-800 px-6 py-3 font-medium text-white transition-colors hover:bg-teal-900">
            Посмотреть инструменты <ArrowDown aria-hidden="true" className="h-4 w-4" />
          </a>
        </div>
        <aside className="rounded-3xl border border-teal-900/10 bg-[#e8efea] p-7 sm:p-9" aria-labelledby="privacy-title">
          <ShieldCheck aria-hidden="true" className="mb-6 h-10 w-10 text-teal-800" strokeWidth={1.5} />
          <h2 id="privacy-title" className="text-2xl font-semibold tracking-tight text-slate-900">Сначала ваша ситуация.<br />Личные данные не нужны.</h2>
          <p className="mt-4 leading-relaxed text-slate-600">Здесь не нужно указывать имя, телефон или паспорт. Мы строим сервис, в котором можно начать с простых вопросов о финансах.</p>
          <div className="mt-7 border-t border-teal-900/15 pt-5 text-sm font-medium text-teal-900">Без регистрации и звонков</div>
        </aside>
      </section>

      <section id="tools" aria-labelledby="tools-title" className="scroll-mt-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">Ключевые инструменты 2027</p>
            <h2 id="tools-title" className="text-3xl font-semibold tracking-tight text-slate-900">Для разных ситуаций</h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
            <Link
              href={sitePaths.researchReform2027}
              className="inline-flex min-h-11 items-center text-slate-700 hover:text-teal-800 hover:underline"
            >
              Реформа МФО 2026–2027
            </Link>
            <Link
              href={clusterPaths.calculator}
              className="inline-flex min-h-11 items-center gap-1 text-teal-800 hover:underline"
            >
              Все инструменты <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tools.map(({ number, icon: Icon, title, description, label, href, cta, secondary }) => (
            <article key={number} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-6">
              <div className="mb-6 flex items-center justify-between">
                <Icon aria-hidden="true" className="h-6 w-6 text-teal-800" strokeWidth={1.5} />
                <span className="text-sm tabular-nums text-slate-400">{number}</span>
              </div>
              <p className="mb-2 text-xs font-medium text-teal-800">{label}</p>
              <h3 className="text-xl font-semibold tracking-tight text-slate-900">{title}</h3>
              <p className="mt-3 flex-1 leading-relaxed text-slate-600">{description}</p>
              <div className="mt-5 flex flex-wrap gap-x-4 border-t border-slate-100 pt-1 text-sm">
                <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-teal-800 hover:underline">{cta}</Link>
                {secondary && (
                  <Link href={secondary.href} className="inline-flex min-h-11 items-center font-semibold text-slate-700 hover:text-teal-800 hover:underline">
                    {secondary.label}
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="approach" aria-labelledby="approach-title" className="mt-12 grid scroll-mt-6 gap-4 border-t border-slate-200 pt-8 sm:grid-cols-[1fr_2fr] sm:gap-10">
        <h2 id="approach-title" className="text-xl font-semibold text-slate-900">Помогаем понять,<br />чтобы вы могли решить</h2>
        <p className="max-w-2xl leading-relaxed text-slate-600">Опора — информационный сервис о займах и долговой нагрузке. Мы готовим инструменты для предварительной оценки, объясняем ограничения и не обещаем одобрения займа или результата процедуры банкротства.</p>
      </section>
    </main>
  );
}
