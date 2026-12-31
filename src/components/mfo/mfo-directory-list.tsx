import Link from 'next/link';
import { ArrowRight, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  formatComplaintsSummary,
  formatMarketAgeLabel,
  getMfoDisplayName,
} from '@/lib/mfo/content';
import type { MfoEntity } from '@/lib/mfo/types';

export const MFO_HUB_PAGE_SIZE = 30;

const TONE_BADGE_CLASSES = {
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  amber: 'border-amber-200 bg-amber-50 text-amber-950',
  rose: 'border-rose-200 bg-rose-50 text-rose-950',
} as const;

export function MfoDirectoryCards({ entities }: { entities: readonly MfoEntity[] }) {
  if (entities.length === 0) {
    return (
      <p className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Подходящих организаций в этом срезе пока нет.
      </p>
    );
  }

  return (
    <ul className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {entities.map((entity) => {
        const displayName = getMfoDisplayName(entity);
        const complaints = formatComplaintsSummary(entity);
        const ageLabel = formatMarketAgeLabel(entity.marketAgeYears);

        return (
          <li key={entity.slug} className="min-w-0">
            <article className="flex h-full min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-teal-700/40 sm:p-5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-950">
                  {entity.status === 'active' ? (
                    <ShieldCheck aria-hidden="true" className="size-3.5 text-emerald-700" />
                  ) : (
                    <ShieldAlert aria-hidden="true" className="size-3.5 text-rose-700" />
                  )}
                  {entity.type === 'MFK' ? 'МФК' : 'МКК'}
                </span>
                {entity.commercial.isPartner && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 text-teal-900">
                    <CheckCircle2 aria-hidden="true" className="size-3 text-teal-700" />
                    Онлайн-оффер
                  </span>
                )}
                {ageLabel && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                    {ageLabel}
                  </span>
                )}
              </div>

              <h3 className="mt-3 text-base font-bold leading-snug text-slate-900 sm:text-lg">
                <Link
                  href={`/mfo/${entity.slug}`}
                  className="hover:text-teal-800 hover:underline underline-offset-2"
                >
                  {displayName}
                </Link>
              </h3>
              {entity.brandName && (
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{entity.legalName}</p>
              )}

              <div className="mt-3 flex-1 space-y-1.5 text-xs text-slate-700">
                <p>
                  <span className="text-slate-500">Рег. ЦБ:</span>{' '}
                  <span className="font-mono font-medium">№{entity.regNumber}</span>
                </p>
                <p>
                  <span className="text-slate-500">ИНН:</span>{' '}
                  <span className="font-mono">{entity.inn || '—'}</span>
                  {entity.region && (
                    <>
                      {' '}
                      · <span className="text-slate-600">{entity.region}</span>
                    </>
                  )}
                </p>
                <p>
                  <span className="text-slate-500">ЕБС-2027:</span>{' '}
                  <span className="font-medium text-slate-900">{entity.regulation.ebsDeadline}</span>
                </p>
              </div>

              <div className="mt-3">
                <span
                  className={`inline-block rounded-lg border px-2 py-1 text-[11px] font-medium leading-snug ${TONE_BADGE_CLASSES[complaints.tone]}`}
                >
                  {complaints.shortMetaText}
                </span>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-2">
                <Link
                  href={`/mfo/${entity.slug}`}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-800 hover:underline"
                >
                  Открыть досье ЦБ РФ
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                </Link>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}

export function MfoDirectoryPagination({
  currentPage,
  totalPages,
}: {
  currentPage: number;
  totalPages: number;
}) {
  if (totalPages <= 1) return null;

  const pageHref = (page: number) => (page <= 1 ? '/mfo' : `/mfo/page/${page}`);
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <nav
      aria-label="Навигация по страницам справочника МФО"
      className="mt-8 flex flex-wrap items-center justify-center gap-2"
    >
      {currentPage > 1 && (
        <Link
          href={pageHref(currentPage - 1)}
          className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:border-teal-700 hover:text-teal-900"
        >
          ← Назад
        </Link>
      )}
      {pages.map((page) => (
        <Link
          key={page}
          href={pageHref(page)}
          aria-current={page === currentPage ? 'page' : undefined}
          className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border px-3 text-sm font-semibold transition ${
            page === currentPage
              ? 'border-teal-800 bg-teal-800 text-white'
              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-700 hover:text-teal-900'
          }`}
        >
          {page}
        </Link>
      ))}
      {currentPage < totalPages && (
        <Link
          href={pageHref(currentPage + 1)}
          className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-semibold text-slate-700 hover:border-teal-700 hover:text-teal-900"
        >
          Вперёд →
        </Link>
      )}
    </nav>
  );
}
