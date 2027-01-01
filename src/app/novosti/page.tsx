import type { Metadata } from 'next';
import Link from 'next/link';
import {
  NEWS_PAGE_SIZE,
  NewsCategoryNav,
  NewsFeedCards,
  NewsPagination,
  NewsSidebar,
} from '@/components/news/news-list-view';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { JsonLd, SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getSiteOrigin } from '@/lib/env';
import { getNewsCategoryStats, listPublishedNews } from '@/lib/news/store';
import { newsArticlePath, newsHubPath, newsRssPath } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const origin = getSiteOrigin();
  const list = await listPublishedNews({ page: 1, pageSize: 1 });
  return {
    title: 'Новости рынка займов, МФО, БКИ и законов о долгах | Опора',
    description:
      'Официальные новости рынка кредитования и микрозаймов: решения Банка России, изменения 545-ФЗ, 353-ФЗ и 127-ФЗ, исключённые МФО и чёрный список ЦБ РФ.',
    alternates: {
      canonical: `${origin}${newsHubPath}`,
      types: {
        'application/rss+xml': `${origin}${newsRssPath}`,
      },
    },
    robots: {
      index: list.total > 0,
      follow: true,
      'max-image-preview': 'large',
    },
  };
}

export default async function NewsHubPage() {
  const origin = getSiteOrigin();
  const [list, categoryStats] = await Promise.all([
    listPublishedNews({ page: 1, pageSize: NEWS_PAGE_SIZE }),
    getNewsCategoryStats(),
  ]);

  const latestVerifiedAt = list.items[0]?.publishedAt?.slice(0, 10) ?? null;

  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Новости на рынке займов, МФО и долгового права',
    description:
      'Регулярные разборы решений Банка России, федеральных законов и изменений реестра МФО для заёмщиков.',
    url: `${origin}${newsHubPath}`,
    inLanguage: 'ru',
    ...(list.items.length > 0 && {
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: list.items.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${origin}${newsArticlePath(item.slug)}`,
          name: item.h1,
        })),
      },
    }),
  };

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Новости', path: newsHubPath },
        ]}
      />
      <JsonLd data={collectionJsonLd} />

      <nav aria-label="Хлебные крошки" className="text-xs text-slate-600 sm:text-sm">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-teal-800 hover:underline">
              Главная
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li className="font-medium text-slate-900">Новости</li>
        </ol>
      </nav>

      <header className="mt-3 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Новости на рынке займов, МФО и законов о долгах
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
          Практические разборы решений Банка России, новых законов (545-ФЗ, 353-ФЗ, 127-ФЗ, 41-ФЗ) и
          еженедельные сводки по изменениям Государственного реестра МФО и чёрного списка ЦБ.
        </p>
      </header>

      <NewsCategoryNav stats={categoryStats} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] lg:items-start">
        <section aria-label="Лента новостей" className="min-w-0">
          <NewsFeedCards items={list.items} />
          <NewsPagination currentPage={list.page} totalPages={list.totalPages} />
        </section>

        <NewsSidebar latest={list.items} />
      </div>

      <ProvenanceBadge verifiedAt={latestVerifiedAt} className="mt-8 max-w-3xl" />
    </main>
  );
}
