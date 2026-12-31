import type { Metadata } from 'next';
import Link from 'next/link';
import {
  MFO_HUB_PAGE_SIZE,
  MfoDirectoryCards,
  MfoDirectoryPagination,
} from '@/components/mfo/mfo-directory-list';
import { MfoDirectorySearch } from '@/components/mfo/mfo-directory-search';
import { MfoSliceNav } from '@/components/mfo/mfo-slice-page';
import { ProvenanceBadge } from '@/components/provenance-badge';
import { SchemaBreadcrumbs } from '@/components/pseo/schema-page';
import { getSiteOrigin } from '@/lib/env';
import { getIndexableMfoEntities, getMfoDirectoryStats } from '@/lib/mfo/directory-store';
import { calculatorPaths } from '@/lib/pseo/urls';

export const dynamic = 'force-dynamic';

type Props = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const origin = getSiteOrigin();
  const params = searchParams ? await searchParams : {};
  const hasFilterQuery = Object.keys(params).some((key) => {
    const val = params[key];
    return Array.isArray(val) ? val.some(Boolean) : Boolean(val);
  });

  return {
    title: 'Реестр МФО России 2026–2027 — проверка ЦБ РФ, жалобы и ЕБС | Опора',
    description:
      'Справочник микрофинансовых организаций из Государственного реестра ЦБ РФ: проверка статуса МФК и МКК, индекс жалоб, правила ЕБС-2027 и предупредительный список BlackList.',
    alternates: { canonical: `${origin}/mfo` },
    robots: { index: !hasFilterQuery, follow: true },
  };
}

export default function MfoDirectoryHubPage() {
  const stats = getMfoDirectoryStats();
  const allIndexable = getIndexableMfoEntities();
  const totalPages = Math.max(1, Math.ceil(allIndexable.length / MFO_HUB_PAGE_SIZE));
  const pageItems = allIndexable.slice(0, MFO_HUB_PAGE_SIZE);

  return (
    <main id="main" className="page-container py-7 sm:py-10">
      <SchemaBreadcrumbs
        items={[
          { name: 'Главная', path: '/' },
          { name: 'Реестр МФО', path: '/mfo' },
        ]}
      />

      <header className="max-w-4xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-800">
          Справочник по данным Банка России
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
          Государственный реестр МФО и проверка надёжности (2026–2027)
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-700">
          Открытое досье по действующим МФК и МКК: регистрационный номер ЦБ РФ, стаж на рынке,
          показатель обоснованных жалоб, применимость биометрии ЕБС и сверка с чёрным списком
          нелегальных кредиторов.
        </p>
      </header>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <dt className="text-xs text-slate-500">Действующих в ЦБ</dt>
          <dd className="mt-1 text-2xl font-bold text-slate-900">
            {stats.activeTotal.toLocaleString('ru-RU')}
          </dd>
          <p className="mt-0.5 text-[11px] text-slate-600">
            {stats.activeMfk} МФК · {stats.activeMkk} МКК
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <dt className="text-xs text-slate-500">Медианный стаж</dt>
          <dd className="mt-1 text-2xl font-bold text-slate-900">
            {stats.marketMedianAgeYears} лет
          </dd>
          <p className="mt-0.5 text-[11px] text-slate-600">среди активных МФО</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <dt className="text-xs text-slate-500">В архиве и BlackList</dt>
          <dd className="mt-1 text-2xl font-bold text-slate-900">
            {stats.excludedOrBlacklist.toLocaleString('ru-RU')}
          </dd>
          <p className="mt-0.5 text-[11px] text-slate-600">доступны через поиск</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <dt className="text-xs text-slate-500">Последняя сверка</dt>
          <dd className="mt-1 text-lg font-bold text-teal-900">{stats.lastVerifiedAt}</dd>
          <p className="mt-0.5 text-[11px] text-slate-600">
            <Link href={calculatorPaths.mfo_checker} className="font-semibold text-teal-800 hover:underline">
              Проверить сайт / ИНН →
            </Link>
          </p>
        </div>
      </dl>

      <MfoDirectorySearch totalEntities={stats.totalEntities} />

      <div className="mt-6">
        <h2 className="text-lg font-semibold text-slate-900">Срезы справочника</h2>
        <MfoSliceNav />
      </div>

      <section aria-labelledby="mfo-directory-list-title" className="mt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mfo-directory-list-title" className="text-xl font-semibold text-slate-900">
            Проверенные действующие МФО ({allIndexable.length})
          </h2>
          <p className="text-xs text-slate-500">
            Страница 1 из {totalPages} · сначала партнёры и компании с максимальной полнотой данных
          </p>
        </div>
        <MfoDirectoryCards entities={pageItems} />
        <MfoDirectoryPagination currentPage={1} totalPages={totalPages} />
      </section>

      <ProvenanceBadge verifiedAt={stats.lastVerifiedAt} className="mt-8 max-w-3xl" />
    </main>
  );
}
