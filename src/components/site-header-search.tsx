'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  FileText,
  Landmark,
  LoaderCircle,
  Search,
  ShieldAlert,
  Tag,
  X,
} from 'lucide-react';
import { OfferLogo } from '@/components/offer-logo';
import type { MfoSearchIndexItem } from '@/lib/mfo/types';
import { calculatorPaths } from '@/lib/pseo/urls';
import {
  formatShortLegalName,
  POPULAR_SEARCH_CHIPS,
  searchSiteShortcuts,
  type SiteSearchShortcut,
} from '@/lib/search/site-search';

interface UnifiedResult {
  key: string;
  href: string;
  kind: 'mfo' | SiteSearchShortcut['kind'];
  title: string;
  subtitle: string;
  logoSlug?: string;
  mfo?: MfoSearchIndexItem;
}

function MfoStatusPill({ item }: { item: MfoSearchIndexItem }) {
  if (item.status === 'active') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-950">
        <CheckCircle2 aria-hidden="true" className="size-3 text-emerald-700" />
        {item.type === 'MFK' ? 'МФК' : 'МКК'}
      </span>
    );
  }
  if (item.status === 'blacklist') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-950">
        <ShieldAlert aria-hidden="true" className="size-3 text-rose-700" />
        BlackList ЦБ
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950">
      <AlertTriangle aria-hidden="true" className="size-3 text-amber-700" />
      Исключена
    </span>
  );
}

function ShortcutIcon({ kind }: { kind: SiteSearchShortcut['kind'] }) {
  const cls = 'size-4 shrink-0';
  switch (kind) {
    case 'bank':
      return <Landmark aria-hidden="true" className={`${cls} text-sky-700`} />;
    case 'calculator':
      return <Calculator aria-hidden="true" className={`${cls} text-teal-800`} />;
    case 'document':
      return <FileText aria-hidden="true" className={`${cls} text-indigo-700`} />;
    case 'showcase':
      return <Tag aria-hidden="true" className={`${cls} text-emerald-800`} />;
  }
}

export function SiteHeaderSearch({
  defaultOpen = false,
  initialQuery = '',
}: {
  defaultOpen?: boolean;
  initialQuery?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState(initialQuery);
  const [mfoItems, setMfoItems] = useState<MfoSearchIndexItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const panelId = useId();
  const listboxId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pathname = usePathname();

  // Закрываем поиск при переходе на другую страницу
  useEffect(() => {
    if (!defaultOpen) {
      setOpen(false);
    }
  }, [pathname, defaultOpen]);

  // Автофокус на поле ввода при открытии + закрытие по Escape и клику вне
  useEffect(() => {
    if (!open) return;

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);

    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node | null;
      if (wrapperRef.current && target && !wrapperRef.current.contains(target)) {
        setOpen(false);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  // Живой серверный поиск по 10 271 МФО из реестра ЦБ и BlackList
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setMfoItems([]);
      setSearched(false);
      setError(null);
      setLoading(false);
      setActiveIndex(-1);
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
        setMfoItems(Array.isArray(data.items) ? data.items.slice(0, 15) : []);
        setSearched(true);
        setActiveIndex(-1);
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setError('Не удалось выполнить поиск. Попробуйте повторить запрос.');
        }
      } finally {
        setLoading(false);
      }
    }, 160);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const trimmedQuery = query.trim();
  const isDigitsQuery = /\d{4,}/.test(trimmedQuery);

  const shortcuts = useMemo(
    () => (trimmedQuery.length >= 2 ? searchSiteShortcuts(trimmedQuery, 6) : []),
    [trimmedQuery],
  );

  const bankShortcuts = useMemo(
    () => shortcuts.filter((item) => item.kind === 'bank'),
    [shortcuts],
  );

  const pageShortcuts = useMemo(
    () => shortcuts.filter((item) => item.kind !== 'bank').slice(0, 4),
    [shortcuts],
  );

  const orgResults: UnifiedResult[] = useMemo(() => {
    const banks: UnifiedResult[] = bankShortcuts.map((item) => ({
      key: item.id,
      href: item.href,
      kind: 'bank',
      title: item.title,
      subtitle: item.subtitle,
      logoSlug: item.logoSlug,
    }));

    const mfos: UnifiedResult[] = mfoItems.map((item) => {
      const shortLegal = formatShortLegalName(item.legalName);
      const displayTitle = item.brandName || shortLegal || item.legalName;
      const subtitle = item.brandName ? shortLegal : `Рег. ЦБ №${item.regNumber}`;
      return {
        key: `mfo-${item.slug}`,
        href: `/mfo/${item.slug}`,
        kind: 'mfo',
        title: displayTitle,
        subtitle,
        logoSlug: item.slug,
        mfo: item,
      };
    });

    return [...banks, ...mfos];
  }, [bankShortcuts, mfoItems]);

  const sectionResults: UnifiedResult[] = useMemo(
    () =>
      pageShortcuts.map((item) => ({
        key: item.id,
        href: item.href,
        kind: item.kind,
        title: item.title,
        subtitle: item.subtitle,
      })),
    [pageShortcuts],
  );

  const allResults = useMemo(
    () => [...orgResults, ...sectionResults],
    [orgResults, sectionResults],
  );

  function navigateTo(href: string) {
    setOpen(false);
    window.location.assign(href);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const chosen = activeIndex >= 0 ? allResults[activeIndex] : allResults[0];
    if (chosen) {
      navigateTo(chosen.href);
      return;
    }
    if (trimmedQuery.length >= 2) {
      navigateTo(`${calculatorPaths.mfo_checker}`);
    }
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (allResults.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % allResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? allResults.length - 1 : prev - 1));
    }
  }

  return (
    <div ref={wrapperRef} className="flex items-center">
      <button
        type="button"
        aria-label={open ? 'Закрыть поиск' : 'Поиск МФО, банков и сервисов'}
        aria-expanded={open}
        aria-controls={panelId}
        data-site-search-trigger
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex size-10 items-center justify-center rounded-xl border transition ${
          open
            ? 'border-teal-700 bg-teal-50 text-teal-900'
            : 'border-slate-200 bg-white text-slate-700 hover:border-teal-700 hover:text-teal-900'
        }`}
      >
        {open ? (
          <X aria-hidden="true" className="size-4.5" />
        ) : (
          <Search aria-hidden="true" className="size-4.5" />
        )}
      </button>

      {open && (
        <div
          id={panelId}
          data-site-search-panel
          className="absolute inset-x-0 top-full z-50 border-b border-slate-200 bg-[#f7f8f5] shadow-xl"
        >
          <div className="page-container py-3">
            <form
              role="search"
              onSubmit={handleSubmit}
              className="flex items-stretch overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xs focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/20"
            >
              <div className="relative flex min-w-0 flex-1 items-center">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none ml-3 size-4 shrink-0 text-slate-400"
                />
                <input
                  ref={inputRef}
                  type="search"
                  role="combobox"
                  aria-label="Поиск по сайту и реестру МФО"
                  aria-autocomplete="list"
                  aria-expanded={allResults.length > 0}
                  aria-controls={listboxId}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Название МФО, банк, ИНН или тема (например: займ, пиги, фссп)"
                  className="min-h-11 w-full bg-transparent px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Очистить запрос"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="mr-1 grid size-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                aria-label="Перейти к первому результату"
                className="inline-flex min-h-11 w-12 shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-teal-800 hover:text-white"
              >
                {loading ? (
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <ArrowRight aria-hidden="true" className="size-4" />
                )}
              </button>
            </form>

            {/* Выпадающий список результатов (в стиле быстрого каталога МФО + подборки) */}
            <div
              id={listboxId}
              data-site-search-dropdown
              className="mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              {trimmedQuery.length < 2 ? (
                <div className="p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Популярные запросы
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {POPULAR_SEARCH_CHIPS.map((chip) =>
                      chip.href ? (
                        <Link
                          key={chip.label}
                          href={chip.href}
                          onClick={() => setOpen(false)}
                          className="inline-flex min-h-8 items-center rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 transition hover:border-teal-700 hover:bg-teal-50 hover:text-teal-900"
                        >
                          {chip.label}
                        </Link>
                      ) : (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            setQuery(chip.query ?? chip.label);
                            inputRef.current?.focus();
                          }}
                          className="inline-flex min-h-8 items-center rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800 transition hover:border-teal-700 hover:bg-teal-50 hover:text-teal-900"
                        >
                          {chip.label}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {error && (
                    <p role="alert" className="px-3.5 py-3 text-xs font-medium text-rose-700">
                      {error}
                    </p>
                  )}

                  {orgResults.length > 0 && (
                    <div>
                      <p className="border-b border-slate-100 bg-slate-50/80 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        МФО и банки ({orgResults.length})
                      </p>
                      <ul role="listbox" className="divide-y divide-slate-100">
                        {orgResults.map((item, idx) => {
                          const isActive = idx === activeIndex;
                          return (
                            <li key={item.key} role="option" aria-selected={isActive}>
                              <Link
                                href={item.href}
                                onClick={() => setOpen(false)}
                                className={`flex items-center gap-3 px-3.5 py-2.5 transition ${
                                  isActive ? 'bg-teal-50' : 'hover:bg-slate-50'
                                }`}
                              >
                                <OfferLogo
                                  slug={item.logoSlug}
                                  title={item.title}
                                  size="md"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                                    <span className="text-sm font-semibold text-teal-900">
                                      {item.title}
                                    </span>
                                    {item.subtitle && (
                                      <span className="truncate text-xs text-slate-600">
                                        {item.subtitle}
                                      </span>
                                    )}
                                  </div>
                                  {isDigitsQuery && item.mfo && (
                                    <p className="mt-0.5 text-[11px] text-slate-500">
                                      ИНН {item.mfo.inn || '—'} · Рег. ЦБ №{item.mfo.regNumber}
                                    </p>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  {item.mfo ? (
                                    <>
                                      <MfoStatusPill item={item.mfo} />
                                      {item.mfo.isPartner && (
                                        <span className="hidden rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-semibold text-teal-900 sm:inline-block">
                                          Онлайн
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold text-sky-900">
                                      Банк
                                    </span>
                                  )}
                                </div>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {sectionResults.length > 0 && (
                    <div>
                      <p className="border-y border-slate-100 bg-slate-50/80 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Подборки и калькуляторы
                      </p>
                      <ul className="divide-y divide-slate-100">
                        {sectionResults.map((item, idx) => {
                          const globalIdx = orgResults.length + idx;
                          const isActive = globalIdx === activeIndex;
                          return (
                            <li key={item.key}>
                              <Link
                                href={item.href}
                                onClick={() => setOpen(false)}
                                className={`flex items-center gap-3 px-3.5 py-2.5 transition ${
                                  isActive ? 'bg-teal-50' : 'hover:bg-slate-50'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="grid size-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50"
                                >
                                  <ShortcutIcon kind={item.kind === 'mfo' ? 'showcase' : item.kind} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold text-slate-900">
                                    {item.title}
                                  </p>
                                  <p className="truncate text-xs text-slate-600">{item.subtitle}</p>
                                </div>
                                <ArrowRight
                                  aria-hidden="true"
                                  className="size-4 shrink-0 text-slate-400"
                                />
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {!loading && searched && allResults.length === 0 && !error && (
                    <div className="px-3.5 py-4 text-sm text-slate-600">
                      По запросу «{trimmedQuery}» совпадений не найдено. Попробуйте ввести ИНН, название организации или проверить сайт в{' '}
                      <Link
                        href={calculatorPaths.mfo_checker}
                        onClick={() => setOpen(false)}
                        className="font-semibold text-teal-800 underline underline-offset-2"
                      >
                        реестре и чёрном списке ЦБ РФ
                      </Link>
                      .
                    </div>
                  )}

                  {loading && allResults.length === 0 && (
                    <p
                      role="status"
                      className="flex items-center gap-2 px-3.5 py-4 text-xs text-slate-600"
                    >
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-teal-700" />
                      Ищем по реестру ЦБ РФ и каталогу…
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                    <Link
                      href="/mfo"
                      onClick={() => setOpen(false)}
                      className="font-semibold text-teal-800 hover:underline"
                    >
                      Весь справочник МФО ЦБ РФ →
                    </Link>
                    <Link
                      href={calculatorPaths.mfo_checker}
                      onClick={() => setOpen(false)}
                      className="text-slate-600 hover:text-teal-800 hover:underline"
                    >
                      Проверить ИНН / сайт в ЧС ЦБ
                    </Link>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
