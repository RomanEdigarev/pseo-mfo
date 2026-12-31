import Link from 'next/link';
import { ArrowRight, Calendar, Clock, Landmark, Rss, ShieldCheck } from 'lucide-react';
import type { NewsCategoryStat, PublishedNewsRecord } from '@/lib/news/store';
import { NEWS_CATEGORIES, NEWS_CATEGORY_META, type NewsCategory } from '@/lib/news/types';
import { formatRuDate } from '@/lib/news/utils';
import {
  calculatorPaths,
  clusterPaths,
  documentBuilderPath,
  newsArticlePath,
  newsCategoryPath,
  newsHubPath,
  newsRssPath,
} from '@/lib/pseo/urls';

export const NEWS_PAGE_SIZE = 12;

export function NewsCategoryNav({
  activeCategory,
  stats,
}: {
  activeCategory?: NewsCategory;
  stats: readonly NewsCategoryStat[];
}) {
  const countByCat = new Map(stats.map((s) => [s.category, s.count]));
  const totalCount = stats.reduce((acc, s) => acc + s.count, 0);

  return (
    <nav aria-label="Рубрики новостей" className="mt-5">
      <ul className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap">
        <li className="shrink-0">
          <Link
            href={newsHubPath}
            className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition sm:text-sm ${
              !activeCategory
                ? 'border-teal-800 bg-teal-800 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-teal-700 hover:text-teal-900'
            }`}
          >
            <span>Все новости</span>
            {totalCount > 0 && (
              <span className={!activeCategory ? 'text-teal-100' : 'text-slate-400'}>{totalCount}</span>
            )}
          </Link>
        </li>
        {NEWS_CATEGORIES.map((category) => {
          const meta = NEWS_CATEGORY_META[category];
          const count = countByCat.get(category) ?? 0;
          const isActive = activeCategory === category;
          return (
            <li key={category} className="shrink-0">
              <Link
                href={newsCategoryPath(category)}
                className={`inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition sm:text-sm ${
                  isActive
                    ? 'border-teal-800 bg-teal-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-700 hover:text-teal-900'
                }`}
              >
                <span>{meta.shortName}</span>
                {count > 0 && (
                  <span className={isActive ? 'text-teal-100' : 'text-slate-400'}>{count}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function NewsFeedCards({ items }: { items: readonly PublishedNewsRecord[] }) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-600">
        <p className="font-semibold text-slate-900">В этой рубрике пока нет опубликованных новостей.</p>
        <p className="mt-2">
          Материалы формируются автоматически на основе официальных обновлений Государственного реестра МФО,
          пресс-релизов Банка России и федерального законодательства после проверки фактов.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href={calculatorPaths.mfo_checker}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-800 px-4 text-xs font-semibold text-white hover:bg-teal-900"
          >
            Проверить МФО в реестре ЦБ <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
          <Link
            href={clusterPaths.mfo_intent}
            className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-800 hover:border-teal-700"
          >
            Перейти к витрине займов
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {items.map((item) => {
        const meta = NEWS_CATEGORY_META[item.category];
        const publishedLabel = formatRuDate(item.publishedAt);
        return (
          <article
            key={item.slug}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-teal-700/60 sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <Link
                href={newsCategoryPath(item.category)}
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${meta.badgeClass}`}
              >
                {meta.shortName}
              </Link>
              {publishedLabel && (
                <time dateTime={item.publishedAt} className="inline-flex items-center gap-1">
                  <Calendar aria-hidden="true" className="size-3.5 text-slate-400" />
                  {publishedLabel}
                </time>
              )}
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="size-3.5 text-slate-400" />
                {item.readingTimeMin} мин.
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <Landmark aria-hidden="true" className="size-3.5 text-teal-700" />
                {item.sourceLabel}
              </span>
            </div>

            <h2 className="mt-2.5 text-lg font-semibold leading-snug tracking-tight text-slate-900 sm:text-xl">
              <Link href={newsArticlePath(item.slug)} className="hover:text-teal-800 hover:underline">
                {item.h1}
              </Link>
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.lead}</p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <Link
                href={newsArticlePath(item.slug)}
                className="inline-flex min-h-9 items-center gap-1 font-semibold text-teal-800 hover:underline"
              >
                Читать разбор <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
              {item.effectiveDate && (
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                  Действует с {formatRuDate(item.effectiveDate)}
                </span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function NewsSidebar({ latest }: { latest: readonly PublishedNewsRecord[] }) {
  return (
    <aside className="space-y-5">
      {latest.length > 0 && (
        <section
          aria-labelledby="news-sidebar-latest"
          className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
        >
          <h2 id="news-sidebar-latest" className="text-base font-semibold text-slate-900">
            Свежее
          </h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {latest.slice(0, 5).map((item) => (
              <li key={item.slug} className="py-2.5 first:pt-0 last:pb-0">
                <Link
                  href={newsArticlePath(item.slug)}
                  className="block text-sm font-medium leading-snug text-slate-800 hover:text-teal-800 hover:underline"
                >
                  {item.h1}
                </Link>
                <time dateTime={item.publishedAt} className="mt-1 block text-xs text-slate-500">
                  {formatRuDate(item.publishedAt)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="news-sidebar-tools"
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
      >
        <div className="flex items-center gap-2 text-teal-800">
          <ShieldCheck aria-hidden="true" className="size-4" />
          <h2 id="news-sidebar-tools" className="text-base font-semibold text-slate-900">
            Проверить свои условия
          </h2>
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {[
            { href: calculatorPaths.mfo_checker, label: 'Проверка МФО по реестру ЦБ' },
            { href: calculatorPaths.mfo_eligibility, label: 'Проверка лимитов 545-ФЗ и ЕБС' },
            { href: calculatorPaths.mfo_cap, label: 'Калькулятор переплаты 353-ФЗ' },
            { href: calculatorPaths.bfl, label: 'Калькулятор банкротства 127-ФЗ' },
            { href: documentBuilderPath, label: 'Конструктор заявлений (.docx / .pdf)' },
          ].map((tool) => (
            <li key={tool.href}>
              <Link
                href={tool.href}
                className="flex min-h-10 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 font-medium text-teal-900 hover:border-teal-700 hover:bg-teal-50/50"
              >
                <span>{tool.label}</span>
                <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs leading-relaxed text-slate-600">
        <p className="font-semibold text-slate-800">Источники и подписка</p>
        <p className="mt-1">
          Материалы формируются строго по данным Банка России, госреестра МФО и официальных законов.
        </p>
        <Link
          href={newsRssPath}
          className="mt-2.5 inline-flex items-center gap-1.5 font-semibold text-teal-800 hover:underline"
        >
          <Rss aria-hidden="true" className="size-3.5" />
          RSS-лента новостей
        </Link>
      </div>
    </aside>
  );
}

export function NewsPagination({
  currentPage,
  totalPages,
}: {
  currentPage: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;

  const prevHref = currentPage === 2 ? newsHubPath : `${newsHubPath}/page/${currentPage - 1}`;
  const nextHref = `${newsHubPath}/page/${currentPage + 1}`;

  return (
    <nav aria-label="Навигация по страницам новостей" className="mt-6 flex items-center justify-between gap-3">
      {currentPage > 1 ? (
        <Link
          href={prevHref}
          className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:border-teal-700"
        >
          ← Предыдущая
        </Link>
      ) : (
        <span />
      )}
      <span className="text-xs font-medium text-slate-500">
        Страница {currentPage} из {totalPages}
      </span>
      {currentPage < totalPages ? (
        <Link
          href={nextHref}
          className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:border-teal-700"
        >
          Следующая →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
