import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  MFO_HUB_PAGE_SIZE,
  MfoDirectoryCards,
  MfoDirectoryPagination,
} from '@/components/mfo/mfo-directory-list';
import { MfoSliceNav } from '@/components/mfo/mfo-slice-page';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getSiteOrigin } from '@/lib/env';
import { getIndexableMfoEntities, getMfoDirectoryStats } from '@/lib/mfo/directory-store';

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

  const allIndexable = getIndexableMfoEntities();
  const totalPages = Math.max(1, Math.ceil(allIndexable.length / MFO_HUB_PAGE_SIZE));
  if (pageNum > totalPages) return {};

  const origin = getSiteOrigin();
  return {
    title: `Реестр МФО России — страница ${pageNum} из ${totalPages} | Опора`,
    description: `Страница ${pageNum} справочника действующих МФК и МКК из Государственного реестра Банка России: регномер, стаж, жалобы ЦБ и ЕБС-2027.`,
    alternates: { canonical: `${origin}/mfo/page/${pageNum}` },
    robots: { index: true, follow: true },
  };
}

export default async function MfoDirectoryPaginatedPage({ params }: Props) {
  const { page } = await params;
  const pageNum = parsePageNumber(page);
  if (!pageNum) notFound();
  if (pageNum === 1) permanentRedirect('/mfo');

  const stats = getMfoDirectoryStats();
  const allIndexable = getIndexableMfoEntities();
  const totalPages = Math.max(1, Math.ceil(allIndexable.length / MFO_HUB_PAGE_SIZE));
  if (pageNum > totalPages) notFound();

  const start = (pageNum - 1) * MFO_HUB_PAGE_SIZE;
  const pageItems = allIndexable.slice(start, start + MFO_HUB_PAGE_SIZE);

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Реестр МФО', path: '/mfo' },
          { name: `Страница ${pageNum}`, path: `/mfo/page/${pageNum}` },
        ]}
      />

      <header className="max-w-4xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Реестр действующих МФО ЦБ РФ — страница {pageNum}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Показано с {start + 1} по {start + pageItems.length} из {allIndexable.length} проверенных
          организаций · Сверено: {stats.lastVerifiedAt}
        </p>
      </header>

      <MfoSliceNav />
      <MfoDirectoryCards entities={pageItems} />
      <MfoDirectoryPagination currentPage={pageNum} totalPages={totalPages} />
      <ProvenanceBadge verifiedAt={stats.lastVerifiedAt} className="mt-8 max-w-3xl" />
    </main>
  );
}
