import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  NEWS_PAGE_SIZE,
  NewsCategoryNav,
  NewsFeedCards,
  NewsPagination,
  NewsSidebar,
} from '@/components/news/news-list-view';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getSiteOrigin } from '@/lib/env';
import { getNewsCategoryStats, listPublishedNews } from '@/lib/news/store';
import { newsHubPath } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ page: string }>;
};

function parsePageNumber(raw: string): number | null {
  if (!/^[1-9]\d{0,4}$/.test(raw)) return null;
  const num = Number.parseInt(raw, 10);
  return Number.isFinite(num) && num >= 1 ? num : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await params;
  const pageNum = parsePageNumber(page);
  if (!pageNum || pageNum === 1) return {};

  const list = await listPublishedNews({ page: pageNum, pageSize: NEWS_PAGE_SIZE });
  if (pageNum > list.totalPages) return {};

  const origin = getSiteOrigin();
  return {
    title: `Новости рынка займов и МФО — страница ${pageNum} из ${list.totalPages} | Опора`,
    description: `Архив новостей рынка микрофинансирования, решений ЦБ РФ и законов о долгах — страница ${pageNum}.`,
    alternates: { canonical: `${origin}${newsHubPath}/page/${pageNum}` },
    robots: { index: true, follow: true },
  };
}

export default async function NewsPaginatedPage({ params }: Props) {
  const { page } = await params;
  const pageNum = parsePageNumber(page);
  if (!pageNum) notFound();
  if (pageNum === 1) permanentRedirect(newsHubPath);

  const [list, latest, categoryStats] = await Promise.all([
    listPublishedNews({ page: pageNum, pageSize: NEWS_PAGE_SIZE }),
    listPublishedNews({ page: 1, pageSize: 5 }),
    getNewsCategoryStats(),
  ]);

  if (pageNum > list.totalPages) notFound();

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Новости', path: newsHubPath },
          { name: `Страница ${pageNum}`, path: `${newsHubPath}/page/${pageNum}` },
        ]}
      />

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
          <li className="font-medium text-slate-900">Страница {pageNum}</li>
        </ol>
      </nav>

      <header className="mt-3 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Новости рынка займов и МФО — страница {pageNum}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Страница {pageNum} из {list.totalPages} · Всего публикаций: {list.total}
        </p>
      </header>

      <NewsCategoryNav stats={categoryStats} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] lg:items-start">
        <section aria-label="Лента новостей" className="min-w-0">
          <NewsFeedCards items={list.items} />
          <NewsPagination currentPage={list.page} totalPages={list.totalPages} />
        </section>

        <NewsSidebar latest={latest.items} />
      </div>
    </main>
  );
}
