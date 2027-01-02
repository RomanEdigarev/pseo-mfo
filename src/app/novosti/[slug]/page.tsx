import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import { ProvenanceBadge } from '@/components/provenance-badge';
import {
  SchemaBreadcrumbs,
  SchemaNewsArticle,
  SchemaPage,
} from '@/components/pseo/schema-page';
import { getMetrikaCounterId, getSiteOrigin } from '@/lib/env';
import {
  getContextualOfferCopy,
  resolveNewsOfferPreset,
} from '@/lib/monetization/contextual-offers';
import { loadContextualOffers } from '@/lib/monetization/load-contextual-offers';
import { getMfoEntityBySlug } from '@/lib/mfo/directory-store';
import { getMfoDisplayName } from '@/lib/mfo/content';
import { getPublishedNewsBySlug, listRelatedNews } from '@/lib/news/store';
import { NEWS_CATEGORY_META } from '@/lib/news/types';
import {
  formatIsoWithMskOffset,
  formatRuDate,
  formatRuShortDate,
} from '@/lib/news/utils';
import {
  calculatorPaths,
  documentBuilderPath,
  newsArticlePath,
  newsCategoryPath,
  newsHubPath,
  pseoPath,
} from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ slug: string }>;
};

const TOOL_LABELS: Readonly<Record<string, { label: string; description: string }>> = {
  [calculatorPaths.mfo_checker]: {
    label: 'Проверить МФО по реестру и чёрному списку ЦБ РФ',
    description: 'Поиск по названию, ИНН, регномеру и домену сайта',
  },
  [calculatorPaths.mfo_eligibility]: {
    label: 'Проверить лимиты 545-ФЗ и требования ЕБС',
    description: 'Ограничение на число дорогих займов и период охлаждения',
  },
  [calculatorPaths.mfo_cap]: {
    label: 'Калькулятор законного потолка переплаты 353-ФЗ',
    description: 'Проверка ставки 0,8% в день, предельных начислений и срока отказа от допуслуг',
  },
  [calculatorPaths.mfo_scoring]: {
    label: 'Анонимный прескоринг и подбор займа (без ПДн)',
    description: 'Оценка шансов и сравнение условий лицензированных МФО и карт',
  },
  [calculatorPaths.bfl]: {
    label: 'Калькулятор банкротства физлиц 127-ФЗ',
    description: 'Проверка оснований для МФЦ и суда без ввода телефона',
  },
  [calculatorPaths.fssp_pm]: {
    label: 'Калькулятор удержаний ФССП и прожиточного минимума',
    description: 'Расчёт списаний 50% / 70% и сохраняемого дохода',
  },
  [documentBuilderPath]: {
    label: 'Конструктор юридических заявлений (.docx / .pdf)',
    description: 'Бесплатные шаблоны на возврат страховки, отмену приказа и сохранение ПМ',
  },
};

const INTENT_LABELS: Readonly<Record<string, string>> = {
  'pod-0-procentov': 'Первый заём под 0%',
  'bez-strahovki-i-podpisok': 'Займы без скрытых подписок и страховок',
  'bez-zvonkov': 'Займы онлайн без звонков',
  'cherez-gosuslugi': 'Займы с подтверждением через Госуслуги',
  samozanyatym: 'Займы для самозанятых',
  'refinansirovanie-mikrozaymov': 'Рефинансирование микрозаймов',
  's-plohoy-ki': 'Займы со сложной кредитной историей',
  'posle-bankrotstva': 'Займы после банкротства',
  'na-kartu-mir': 'Займы на карту МИР',
  'po-sbp': 'Займы переводом по СБП',
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublishedNewsBySlug(slug);
  if (!article) return {};

  const origin = getSiteOrigin();
  const canonicalUrl = `${origin}${newsArticlePath(article.slug)}`;
  const ogImageUrl = `${canonicalUrl}/opengraph-image`;

  return {
    title: article.title,
    description: article.description,
    alternates: { canonical: canonicalUrl },
    robots: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
    },
    openGraph: {
      type: 'article',
      url: canonicalUrl,
      title: article.h1,
      description: article.description,
      publishedTime: formatIsoWithMskOffset(article.publishedAt),
      modifiedTime: formatIsoWithMskOffset(article.updatedAt),
      section: NEWS_CATEGORY_META[article.category].name,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: article.h1,
        },
      ],
    },
  };
}

export default async function NewsArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await getPublishedNewsBySlug(slug);
  if (!article) notFound();

  const offerPreset = resolveNewsOfferPreset(article.category, article.slug);
  const [related, contextualOffers] = await Promise.all([
    listRelatedNews(article, 4),
    loadContextualOffers(offerPreset, 3),
  ]);
  const contextualCopy = getContextualOfferCopy(offerPreset);
  const metrikaCounterId = getMetrikaCounterId();
  const categoryMeta = NEWS_CATEGORY_META[article.category];
  const canonicalPath = newsArticlePath(article.slug);
  const datePublishedIso = formatIsoWithMskOffset(article.publishedAt);
  const dateModifiedIso = formatIsoWithMskOffset(article.updatedAt);

  const matchedMfoEntities = article.linkedMfoSlugs
    .map((mfoSlug) => getMfoEntityBySlug(mfoSlug))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));

  const tools = article.linkedToolPaths
    .map((href) => ({ href, meta: TOOL_LABELS[href] }))
    .filter((item): item is { href: string; meta: { label: string; description: string } } => Boolean(item.meta));

  const intents = article.linkedIntentSlugs
    .map((intentSlug) => ({ slug: intentSlug, label: INTENT_LABELS[intentSlug] }))
    .filter((item): item is { slug: string; label: string } => Boolean(item.label));

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Новости', path: newsHubPath },
          { name: categoryMeta.name, path: newsCategoryPath(article.category) },
          { name: article.h1, path: canonicalPath },
        ]}
      />
      <SchemaNewsArticle
        headline={article.h1}
        description={article.description}
        path={canonicalPath}
        articleSection={categoryMeta.name}
        datePublished={datePublishedIso}
        dateModified={dateModifiedIso}
        imageUrl={`${canonicalPath}/opengraph-image`}
        citationUrl={article.sourceUrl}
      />
      {article.contentJson.faq.length > 0 && (
        <SchemaPage
          title={article.h1}
          description={article.description}
          faq={article.contentJson.faq}
        />
      )}

      <nav aria-label="Хлебные крошки" className="text-xs text-slate-600 sm:text-sm">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-teal-800 hover:underline">
              Главная
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link href={newsHubPath} className="hover:text-teal-800 hover:underline">
              Новости
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <Link
              href={newsCategoryPath(article.category)}
              className="hover:text-teal-800 hover:underline"
            >
              {categoryMeta.shortName}
            </Link>
          </li>
        </ol>
      </nav>

      <article className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] lg:items-start">
        <div className="min-w-0 space-y-6">
          <header className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 sm:text-sm">
              <Link
                href={newsCategoryPath(article.category)}
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${categoryMeta.badgeClass}`}
              >
                {categoryMeta.name}
              </Link>
              <time dateTime={datePublishedIso} className="inline-flex items-center gap-1">
                <Calendar aria-hidden="true" className="size-3.5 text-slate-400" />
                {formatRuDate(article.publishedAt)}
              </time>
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="size-3.5 text-slate-400" />
                {article.readingTimeMin} мин. чтения
              </span>
              {article.effectiveDate && (
                <span className="rounded-lg bg-teal-50 px-2.5 py-0.5 font-medium text-teal-900">
                  Ориентир даты: {formatRuDate(article.effectiveDate)}
                </span>
              )}
            </div>

            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-4xl">
              {article.h1}
            </h1>
            <p className="text-base leading-relaxed text-slate-700 sm:text-lg">{article.lead}</p>
          </header>

          {/* Главное за 30 секунд (featured snippet + AI Overviews / Алиса) */}
          <section
            aria-labelledby="news-key-facts"
            className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 sm:p-6"
          >
            <h2 id="news-key-facts" className="text-base font-semibold text-teal-950 sm:text-lg">
              Главное за 30 секунд
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-800">
              {article.contentJson.keyFacts.map((fact) => (
                <li key={fact} className="flex items-start gap-2">
                  <CheckCircle2
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-teal-700"
                  />
                  <span>{fact}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Таблица компаний (для Потока A — дифф реестра и чёрного списка ЦБ) */}
          {article.contentJson.cbrEntitiesTable && article.contentJson.cbrEntitiesTable.length > 0 && (
            <section aria-labelledby="news-cbr-table" className="space-y-3">
              <h2 id="news-cbr-table" className="text-xl font-semibold text-slate-900">
                Список организаций по данным Банка России
              </h2>
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2.5 font-semibold">Организация</th>
                      <th className="px-3 py-2.5 font-semibold">Регномер / ИНН</th>
                      <th className="px-3 py-2.5 font-semibold">Дата / Примечание</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {article.contentJson.cbrEntitiesTable.map((row, idx) => (
                      <tr key={`${row.name}-${row.regNumber ?? row.inn ?? idx}`}>
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          {row.mfoSlug ? (
                            <Link
                              href={`/mfo/${row.mfoSlug}`}
                              className="text-teal-800 hover:underline"
                            >
                              {row.name}
                            </Link>
                          ) : (
                            row.name
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                          {row.regNumber ? `№ ${row.regNumber}` : ''}
                          {row.regNumber && row.inn ? ' · ' : ''}
                          {row.inn ? `ИНН ${row.inn}` : !row.regNumber ? '—' : ''}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {row.eventDate ? formatRuShortDate(row.eventDate) : ''}
                          {row.region ? ` · ${row.region}` : ''}
                          {row.signs && row.signs.length > 0 ? ` (${row.signs.join(', ')})` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Основные секции статьи */}
          <div className="space-y-6">
            {article.contentJson.sections.map((section) => (
              <section key={section.heading} className="space-y-3">
                <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                  {section.heading}
                </h2>
                {section.paragraphs.map((paragraph, idx) => (
                  <p key={idx} className="text-sm leading-relaxed text-slate-700 sm:text-base">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </div>

          {/* Что делать заёмщику */}
          <section
            aria-labelledby="news-borrower-actions"
            className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
          >
            <h2 id="news-borrower-actions" className="text-lg font-semibold text-slate-900 sm:text-xl">
              Что делать заёмщику
            </h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-700 sm:text-base">
              {article.contentJson.borrowerActions.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>

          <ContextualOfferStrip
            offers={contextualOffers}
            pageSlug={`news-${article.slug}`}
            calcSegment="news_article"
            heading={contextualCopy.heading}
            subheading={contextualCopy.subheading}
            ctaHref={contextualCopy.ctaHref}
            ctaLabel={contextualCopy.ctaLabel}
            metrikaCounterId={metrikaCounterId}
            layout="stack"
          />

          {/* Мост к инструментам и подборкам */}
          {(tools.length > 0 || intents.length > 0) && (
            <section
              aria-labelledby="news-tools-bridge"
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
            >
              <div className="flex items-center gap-2 text-teal-800">
                <ShieldCheck aria-hidden="true" className="size-5" />
                <h2 id="news-tools-bridge" className="text-lg font-semibold text-slate-900">
                  Полезные инструменты «Опоры» по теме
                </h2>
              </div>
              {tools.length > 0 && (
                <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {tools.map(({ href, meta }) => (
                    <li key={href}>
                      <Link
                        href={href}
                        className="flex h-full flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-teal-700 hover:bg-teal-50/50"
                      >
                        <div>
                          <span className="text-sm font-semibold text-teal-900">{meta.label}</span>
                          <p className="mt-1 text-xs text-slate-600">{meta.description}</p>
                        </div>
                        <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                          Открыть инструмент <ArrowRight aria-hidden="true" className="size-3.5" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {intents.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Проверенные подборки займов
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {intents.map((intent) => (
                      <Link
                        key={intent.slug}
                        href={pseoPath('mfo_intent', intent.slug)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-teal-700 hover:text-teal-900"
                      >
                        {intent.label}
                        <ArrowRight aria-hidden="true" className="size-3" />
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Упомянутые МФО из справочника */}
          {matchedMfoEntities.length > 0 && (
            <section
              aria-labelledby="news-linked-mfos"
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6"
            >
              <h2 id="news-linked-mfos" className="text-lg font-semibold text-slate-900">
                Упомянутые компании в реестре ЦБ РФ
              </h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {matchedMfoEntities.map((entity) => (
                  <li key={entity.slug}>
                    <Link
                      href={`/mfo/${entity.slug}`}
                      className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm hover:border-teal-700"
                    >
                      <span>
                        <strong className="font-semibold text-slate-900">
                          {getMfoDisplayName(entity)}
                        </strong>
                        <span className="block text-xs text-slate-500">
                          № {entity.regNumber} · {entity.status === 'active' ? 'Действующая' : 'Исключена'}
                        </span>
                      </span>
                      <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-teal-800" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* FAQ */}
          {article.contentJson.faq.length > 0 && (
            <section aria-labelledby="news-faq-heading">
              <h2 id="news-faq-heading" className="text-xl font-semibold text-slate-900">
                Частые вопросы
              </h2>
              <div className="mt-3 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                {article.contentJson.faq.map(({ question, answer }) => (
                  <details key={question} open className="px-4 sm:px-6">
                    <summary className="min-h-11 cursor-pointer py-3 font-semibold text-teal-900">
                      {question}
                    </summary>
                    <p className="pb-4 text-sm leading-relaxed text-slate-700">{answer}</p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {/* Первоисточники */}
          <section
            aria-labelledby="news-sources-heading"
            className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 sm:p-5"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <Landmark aria-hidden="true" className="size-4 text-teal-800" />
              <h2 id="news-sources-heading" className="text-sm font-semibold">
                Официальные первоисточники
              </h2>
            </div>
            <ul className="mt-2.5 space-y-1.5 text-xs sm:text-sm">
              {article.contentJson.sources.map((src) => (
                <li key={src.url}>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-teal-800 underline underline-offset-2 hover:text-teal-950"
                  >
                    <span>{src.label}</span>
                    <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                  </a>
                  {src.publishedDate && (
                    <span className="ml-2 text-slate-500">от {formatRuShortDate(src.publishedDate)}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <ProvenanceBadge verifiedAt={article.updatedAt.slice(0, 10)} />
        </div>

        {/* Сайдбар со связанными новостями */}
        <aside className="space-y-5">
          {related.length > 0 && (
            <section
              aria-labelledby="news-related-heading"
              className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
            >
              <h2 id="news-related-heading" className="text-base font-semibold text-slate-900">
                Другие новости по теме
              </h2>
              <ul className="mt-3 divide-y divide-slate-100">
                {related.map((item) => (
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
              <Link
                href={newsHubPath}
                className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline"
              >
                Все новости раздела <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </section>
          )}
        </aside>
      </article>
    </main>
  );
}
