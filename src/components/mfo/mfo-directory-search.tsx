'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, LoaderCircle, Search, ShieldAlert, X } from 'lucide-react';
import { OfferLogo } from '@/components/offer-logo';
import type { MfoSearchIndexItem } from '@/lib/mfo/types';
import { formatShortLegalName } from '@/lib/search/site-search';

function statusBadge(item: MfoSearchIndexItem) {
  if (item.status === 'active') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-950">
        <CheckCircle2 aria-hidden="true" className="size-3 text-emerald-700" />
        Действующая {item.type === 'MFK' ? 'МФК' : 'МКК'}
      </span>
    );
  }
  if (item.status === 'blacklist') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-950">
        <ShieldAlert aria-hidden="true" className="size-3 text-rose-700" />
        BlackList ЦБ РФ
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-950">
      <AlertTriangle aria-hidden="true" className="size-3 text-amber-700" />
      Исключена из реестра
    </span>
  );
}

export function MfoDirectorySearch({ totalEntities }: { totalEntities: number }) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<MfoSearchIndexItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setItems([]);
      setSearched(false);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/tools/mfo-search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { items?: MfoSearchIndexItem[] };
        setItems(Array.isArray(data.items) ? data.items : []);
        setSearched(true);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setError('Не удалось выполнить поиск. Попробуйте повторить запрос.');
        }
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  return (
    <section
      aria-label="Поиск по всему реестру МФО и BlackList ЦБ РФ"
      className="mt-6 rounded-2xl border border-teal-800/20 bg-white p-4 shadow-xs sm:p-5"
    >
      <label htmlFor="mfo-directory-search" className="block text-sm font-semibold text-slate-900">
        Быстрый поиск по всем {totalEntities.toLocaleString('ru-RU')} записям реестра ЦБ РФ (включая исключённые и BlackList)
      </label>
      <div className="relative mt-2">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400"
        />
        <input
          id="mfo-directory-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Название, бренд, ИНН, ОГРН или регномер ЦБ (например: Екапуста или 5408292849)"
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
        />
        {query && (
          <button
            type="button"
            aria-label="Очистить поиск"
            onClick={() => setQuery('')}
            className="absolute top-1/2 right-1.5 grid size-10 -translate-y-1/2 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>

      {loading && (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-600" role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-teal-700" />
          Ищем в реестре ЦБ РФ…
        </p>
      )}

      {error && (
        <p className="mt-3 text-xs font-medium text-rose-700" role="alert">
          {error}
        </p>
      )}

      {!loading && searched && items.length === 0 && !error && (
        <p className="mt-3 text-sm text-slate-600">
          Совпадений в реестре МФО не найдено. Попробуйте проверить сайт или ИНН в{' '}
          <Link href="/kalkulyator/proverit-mfo" className="font-semibold text-teal-800 underline underline-offset-2">
            инструменте проверки по чёрному списку ЦБ
          </Link>
          .
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200">
          {items.map((item) => {
            const shortLegal = formatShortLegalName(item.legalName);
            const title = item.brandName || shortLegal || item.legalName;
            return (
              <li key={item.slug}>
                <Link
                  href={`/mfo/${item.slug}`}
                  className="flex min-h-12 flex-wrap items-center justify-between gap-3 px-3.5 py-3 transition hover:bg-teal-50/50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <OfferLogo slug={item.slug} title={title} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{title}</p>
                      {item.brandName && (
                        <p className="truncate text-xs text-slate-600">{shortLegal}</p>
                      )}
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        ИНН {item.inn || '—'} · Рег. ЦБ №{item.regNumber}
                        {item.region && ` · ${item.region}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {statusBadge(item)}
                    {item.isPartner && (
                      <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-900">
                        Онлайн-подбор
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
