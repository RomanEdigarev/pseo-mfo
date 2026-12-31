import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  NEWS_PAGE_SIZE,
  NewsCategoryNav,
  NewsFeedCards,
  NewsSidebar,
} from '@/components/news/news-list-view';
import { JsonLd, SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getSiteOrigin } from '@/lib/env';
import {
  getNewsCategoryStats,
  isNewsCategoryIndexable,
  listPublishedNews,
} from '@/lib/news/store';
import { NEWS_CATEGORY_META, NewsCategorySchema } from '@/lib/news/types';
import { newsArticlePath, newsCategoryPath, newsHubPath } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ category: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  const parsed = NewsCategorySchema.safeParse(category);
  if (!parsed.success) return {};

  const meta = NEWS_CATEGORY_META[parsed.data];
  const list = await listPublishedNews({ page: 1, pageSize: 1, category: parsed.data });
  const origin = getSiteOrigin();
  const shouldIndex = isNewsCategoryIndexable(list.total);

  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: `${origin}${newsCategoryPath(parsed.data)}` },
    robots: {
      index: shouldIndex,
      follow: true,
      'max-image-preview': 'large',
    },
  };
}

export default async function NewsCategoryPage({ params }: Props) {
  const { category } = await params;
  const parsed = NewsCategorySchema.safeParse(category);
  if (!parsed.success) notFound();

  const validCategory = parsed.data;
  const meta = NEWS_CATEGORY_META[validCategory];
  const origin = getSiteOrigin();

  const [list, latest, categoryStats] = await Promise.all([
    listPublishedNews({ page: 1, pageSize: NEWS_PAGE_SIZE, category: validCategory }),
    listPublishedNews({ page: 1, pageSize: 5 }),
    getNewsCategoryStats(),
  ]);

  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: meta.name,
    description: meta.description,
    url: `${origin}${newsCategoryPath(validCategory)}`,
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
          { name: meta.name, path: newsCategoryPath(validCategory) },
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
          <li>
            <Link href={newsHubPath} className="hover:text-teal-800 hover:underline">
              Новости
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li className="font-medium text-slate-900">{meta.name}</li>
        </ol>
      </nav>

      <header className="mt-3 max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          {meta.name}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">{meta.lead}</p>
      </header>

      <NewsCategoryNav activeCategory={validCategory} stats={categoryStats} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] lg:items-start">
        <section aria-label={`Новости рубрики ${meta.name}`} className="min-w-0">
          <NewsFeedCards items={list.items} />
        </section>

        <NewsSidebar latest={latest.items} />
      </div>
    </main>
  );
}
