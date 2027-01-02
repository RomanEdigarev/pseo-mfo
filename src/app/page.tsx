import {
  ArrowRight,
  Calculator,
  ChartNoAxesCombined,
  CreditCard,
  FileText,
  Landmark,
  Scale,
  SearchCheck,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { connection } from 'next/server';
import { HomeOffersShowcase } from '@/components/home/home-offers-showcase';
import { getMetrikaCounterId } from '@/lib/env';
import { getMfoDirectoryStats } from '@/lib/mfo/directory-store';
import { loadShowcaseOffers, selectTopHomeMfoOffers } from '@/lib/mfo/load-showcase-offers';
import { listPublishedNews } from '@/lib/news/store';
import { NEWS_CATEGORY_META } from '@/lib/news/types';
import { formatRuDate } from '@/lib/news/utils';
import {
  calculatorPaths,
  canonicalMetadata,
  clusterPaths,
  creditCardsHubPath,
  documentBuilderPath,
  newsArticlePath,
  newsHubPath,
  pseoPath,
  sitePaths,
} from '@/lib/pseo/urls';

export async function generateMetadata() {
  await connection();
  return {
    title: 'Опора — займы из реестра ЦБ, кредитные карты и калькуляторы 353-ФЗ',
    description:
      'Анонимный подбор легальных МФО из реестра ЦБ РФ, сравнение кредитных карт и рефинансирования, расчёт переплаты 353-ФЗ, лимитов 545-ФЗ и банкротства 127-ФЗ.',
    ...canonicalMetadata(sitePaths.home),
  };
}

function pluralizeRu(count: number, one: string, few: string, many: string): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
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
    secondary: { href: '/mfo', label: 'Справочник реестра МФО' },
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

export default async function HomePage() {
  await connection();
  const [{ mfoOffers, creditCards }, directoryStats, latestNews] = await Promise.all([
    loadShowcaseOffers(),
    Promise.resolve(getMfoDirectoryStats()),
    listPublishedNews({ page: 1, pageSize: 3 }),
  ]);

  const metrikaCounterId = getMetrikaCounterId();
  const topMfoOffers = selectTopHomeMfoOffers(mfoOffers, 6);
  const topCreditCards = creditCards.slice(0, 4);
  const partnerMfoCount = mfoOffers.length;
  const partnerCardsCount = creditCards.length;
  const activeCbrMfoCount = directoryStats.activeTotal;

  const mfoTileStat =
    partnerMfoCount > 0
      ? `${partnerMfoCount} ${pluralizeRu(partnerMfoCount, 'программа', 'программы', 'программ')} · ${activeCbrMfoCount.toLocaleString('ru-RU')} МФО в реестре ЦБ`
      : `${activeCbrMfoCount.toLocaleString('ru-RU')} действующих МФО в реестре ЦБ`;

  const cardsTileStat =
    partnerCardsCount > 0
      ? `${partnerCardsCount} ${pluralizeRu(partnerCardsCount, 'карта', 'карты', 'карт')} банков`
      : 'Карты банков с грейс-периодом';

  const categoryTiles = [
    {
      key: 'mfo',
      icon: Wallet,
      title: 'Микрозаймы',
      stat: mfoTileStat,
      cta: 'Подобрать займ',
      href: clusterPaths.mfo_intent,
      accent: 'border-teal-800/25 bg-white hover:border-teal-800',
    },
    {
      key: 'cards',
      icon: CreditCard,
      title: 'Кредитные карты',
      stat: cardsTileStat,
      cta: 'Выбрать карту',
      href: creditCardsHubPath,
      accent: 'border-slate-200 bg-white hover:border-teal-800',
    },
    {
      key: 'bankruptcy',
      icon: Scale,
      title: 'После банкротства',
      stat: 'Проверенные МФО и правила 127-ФЗ',
      cta: 'Смотреть варианты',
      href: pseoPath('mfo_intent', 'posle-bankrotstva'),
      accent: 'border-slate-200 bg-white hover:border-teal-800',
    },
    {
      key: 'tools',
      icon: Calculator,
      title: 'Калькуляторы и реестр ЦБ',
      stat: '545-ФЗ, ЕБС-2027, ФССП, проверка МФО',
      cta: 'Открыть сервисы',
      href: '#tools',
      accent: 'border-teal-900/15 bg-[#e8efea]/70 hover:border-teal-800',
    },
  ] as const;

  return (
    <main id="main" className="page-container">
      {/* 1-й экран: компактный hero + сетка из 4 плиток-категорий (2x2 mobile, 4-col desktop) */}
      <section aria-labelledby="hero-title" className="pt-5 pb-4 sm:pt-9 sm:pb-6">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-teal-800">
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0" />
            Бесплатный подбор без анкет, звонков и подписок
          </p>
          <h1
            id="hero-title"
            className="mt-2 text-2xl font-semibold leading-[1.15] tracking-tight text-slate-900 sm:text-4xl lg:text-5xl"
          >
            Займы, кредитные карты и проверка МФО <span className="text-teal-800">по реестру ЦБ РФ</span>
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 sm:text-base">
            Сравните легальные МФО и банковские карты по ПСК и уровню жалоб Банка России без ввода телефона, паспорта и платных посредников.
          </p>
        </div>

        <nav
          aria-label="Основные разделы подбора"
          data-home-category-tiles
          className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          {categoryTiles.map(({ key, icon: Icon, title, stat, cta, href, accent }) => (
            <Link
              key={key}
              href={href}
              data-home-tile={key}
              className={`group flex min-w-0 flex-col justify-between rounded-2xl border p-3.5 shadow-xs transition sm:p-5 ${accent}`}
            >
              <div>
                <div className="flex size-9 items-center justify-center rounded-xl bg-teal-50 text-teal-800 sm:size-10">
                  <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
                </div>
                <h2 className="mt-3 text-base font-bold leading-snug text-slate-900 sm:text-lg">
                  {title}
                </h2>
                <p className="mt-1 text-xs leading-snug text-slate-600 sm:text-sm">{stat}</p>
              </div>
              <span className="mt-3 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-teal-800 group-hover:underline sm:text-sm">
                {cta}
                <ArrowRight
                  aria-hidden="true"
                  className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </Link>
          ))}
        </nav>
      </section>

      {/* 2-й экран: Проверенные предложения с вкладками (1 клик до /api/go/...) */}
      <HomeOffersShowcase
        topMfoOffers={topMfoOffers}
        totalPartnerMfoCount={partnerMfoCount}
        topCreditCards={topCreditCards}
        totalCreditCardsCount={partnerCardsCount}
        lastVerifiedAt={directoryStats.lastVerifiedAt}
        metrikaCounterId={metrikaCounterId}
      />

      {/* 3-й экран: калькуляторы, проверка МФО по ЦБ и сценарии */}
      <section id="tools" aria-labelledby="tools-title" className="mt-12 scroll-mt-6 border-t border-slate-200 pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-slate-500">Ключевые инструменты 2027</p>
            <h2 id="tools-title" className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Калькуляторы, реестр ЦБ и защита прав</h2>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold">
            <Link
              href={sitePaths.researchReform2027}
              className="inline-flex min-h-11 items-center text-slate-700 hover:text-teal-800 hover:underline"
            >
              Реформа МФО 2026–2027
            </Link>
            <Link
              href={clusterPaths.scenario}
              className="inline-flex min-h-11 items-center text-slate-700 hover:text-teal-800 hover:underline"
            >
              Инструкции и сценарии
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

      {latestNews.items.length > 0 && (
        <section
          aria-labelledby="home-news-title"
          className="mt-12 border-t border-slate-200 pt-8"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-slate-500">
                Регуляторные обзоры и реестр ЦБ
              </p>
              <h2 id="home-news-title" className="text-2xl font-semibold tracking-tight text-slate-900">
                Свежие новости рынка займов и законов
              </h2>
            </div>
            <Link
              href={newsHubPath}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-teal-800 hover:underline"
            >
              Все новости <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {latestNews.items.map((item) => {
              const cat = NEWS_CATEGORY_META[item.category];
              return (
                <article
                  key={item.slug}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className={`rounded-full border px-2 py-0.5 font-semibold ${cat.badgeClass}`}>
                        {cat.shortName}
                      </span>
                      <time dateTime={item.publishedAt}>{formatRuDate(item.publishedAt)}</time>
                    </div>
                    <h3 className="mt-2.5 text-base font-semibold leading-snug text-slate-900">
                      <Link
                        href={newsArticlePath(item.slug)}
                        className="hover:text-teal-800 hover:underline"
                      >
                        {item.h1}
                      </Link>
                    </h3>
                    <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                      {item.lead}
                    </p>
                  </div>
                  <Link
                    href={newsArticlePath(item.slug)}
                    className="mt-4 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-teal-800 hover:underline"
                  >
                    Читать разбор <ArrowRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section id="approach" aria-labelledby="approach-title" className="mt-12 grid scroll-mt-6 gap-4 border-t border-slate-200 pt-8 sm:grid-cols-[1fr_2fr] sm:gap-10">
        <h2 id="approach-title" className="text-xl font-semibold text-slate-900">Помогаем понять,<br />чтобы вы могли решить</h2>
        <p className="max-w-2xl leading-relaxed text-slate-600">Опора — информационный сервис о займах и долговой нагрузке. Мы готовим инструменты для предварительной оценки, объясняем ограничения и не обещаем одобрения займа или результата процедуры банкротства.</p>
      </section>
    </main>
  );
}
