'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpDown, ArrowUpRight, Check } from 'lucide-react';
import {
  PostClickMulticlickBar,
  useMulticlickState,
} from '@/components/monetization/post-click-multiclick-bar';
import { OfferCard } from '@/components/offer-card';
import {
  applyCardFiltersAndSort,
  CARD_VITRINA_SORT_OPTIONS,
  DEFAULT_CARD_VITRINA_FILTER_STATE,
  type CardVitrinaFilterState,
  type CardVitrinaSortKey,
} from '@/lib/mfo/filter-engine';
import type { CreditOffer } from '@/lib/offer-publication';
import type { VitrinaNavChip } from './vitrina-filter-bar';

const CARD_QUICK_TOGGLES: ReadonlyArray<{
  key: keyof CardVitrinaFilterState['quick'];
  label: string;
}> = [
  { key: 'gracePeriod', label: 'Льготный период' },
  { key: 'freeService', label: 'Бесплатное обслуживание' },
  { key: 'sbp', label: 'Переводы / СБП' },
  { key: 'roundTheClock', label: 'Онлайн 24/7' },
];

export function CardVitrinaShowcase({
  offers,
  pageSlug,
  metrikaCounterId,
  navChips = [],
  suppressed = false,
}: {
  offers: readonly CreditOffer[];
  pageSlug: string;
  metrikaCounterId: number | null;
  navChips?: readonly VitrinaNavChip[];
  suppressed?: boolean;
}) {
  const [state, setState] = useState<CardVitrinaFilterState>(DEFAULT_CARD_VITRINA_FILTER_STATE);
  const {
    clickedIds,
    dismissed,
    activated,
    returnedFromTab,
    recordClick,
    dismiss,
  } = useMulticlickState(!suppressed);

  const result = useMemo(
    () => applyCardFiltersAndSort(offers, state),
    [offers, state],
  );

  const multiclickCandidates = useMemo(
    () =>
      result.offers.map((offer, index) => ({
        offer,
        position: index + 1,
        zeroPercentApplied: false,
      })),
    [result.offers],
  );

  function toggleQuick(key: keyof CardVitrinaFilterState['quick'], checked: boolean) {
    setState((prev) => ({
      ...prev,
      quick: {
        ...prev.quick,
        [key]: checked,
      },
    }));
  }

  function resetAll() {
    setState(DEFAULT_CARD_VITRINA_FILTER_STATE);
  }

  return (
    <div data-card-vitrina-showcase className="space-y-3">
      {/* Ряд 1: Навигационные теги смежных банковских подборок */}
      {navChips.length > 0 && (
        <nav aria-label="Смежные подборки" data-vitrina-nav-row className="max-w-full min-w-0">
          <ul className="flex flex-nowrap gap-1.5 overflow-x-auto py-0.5 sm:flex-wrap">
            {navChips.map((chip) => (
              <li key={chip.href} className="shrink-0">
                <Link
                  href={chip.href}
                  className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full border border-teal-800/15 bg-teal-50/50 px-3 text-xs font-medium text-teal-900 underline decoration-teal-700/30 underline-offset-2 transition hover:border-teal-700/40 hover:bg-teal-50"
                >
                  <span>{chip.label}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3 shrink-0 opacity-70" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Ряд 2: Селект сортировки */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <ArrowUpDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-teal-800"
          />
          <select
            aria-label="Сортировка банковских предложений"
            value={state.sort}
            onChange={(event) =>
              setState((prev) => ({
                ...prev,
                sort: event.target.value as CardVitrinaSortKey,
              }))
            }
            className="min-h-11 w-full appearance-none truncate rounded-xl border border-slate-300 bg-white py-2 pr-8 pl-9 text-xs font-semibold text-slate-800 sm:text-sm"
          >
            {CARD_VITRINA_SORT_OPTIONS.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-500"
          >
            ▾
          </span>
        </div>

        {result.activeFilterCount > 0 && (
          <button
            type="button"
            onClick={resetAll}
            className="min-h-11 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-teal-800 hover:bg-slate-50"
          >
            Сбросить ({result.activeFilterCount})
          </button>
        )}
      </div>

      {/* Ряд 3: Карточные чекбоксы (строго БЕЗ МФО-специфичных ЕБС/ЦБ МКК) */}
      <div
        role="group"
        aria-label="Быстрые фильтры по картам"
        data-card-quick-row
        className="flex flex-nowrap gap-1.5 overflow-x-auto py-0.5 md:flex-wrap"
      >
        {CARD_QUICK_TOGGLES.map((item) => {
          const checked = state.quick[item.key];
          return (
            <label key={item.key} className="relative inline-flex shrink-0 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={checked}
                onChange={(event) => toggleQuick(item.key, event.target.checked)}
                className="peer sr-only"
              />
              <span
                className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition sm:min-h-9 ${
                  checked
                    ? 'border-teal-800 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-teal-600'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-4 shrink-0 place-items-center rounded border ${
                    checked
                      ? 'border-teal-800 bg-teal-800 text-white'
                      : 'border-slate-400 bg-white text-transparent'
                  }`}
                >
                  <Check className="size-3" strokeWidth={3} />
                </span>
                <span>{item.label}</span>
              </span>
            </label>
          );
        })}
      </div>

      <p className="text-xs text-slate-600">
        Найдено: <strong className="text-slate-900">{result.offers.length}</strong> предложений
      </p>

      {result.isFallback && (
        <div
          role="status"
          data-zero-results-fallback
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950"
        >
          <p>
            Точных совпадений по выбранным параметрам нет — показали ближайшие доступные предложения.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="min-h-9 shrink-0 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950"
          >
            Сбросить фильтры
          </button>
        </div>
      )}

      <ul className="space-y-3">
        {result.offers.map((offer, index) => (
          <li key={offer.id}>
            <OfferCard
              offer={offer}
              pageSlug={pageSlug}
              position={index + 1}
              calcSegment="direct"
              metrikaCounterId={metrikaCounterId}
              compactOnMobile
              application={{ onActivate: () => recordClick(offer.id) }}
            />
          </li>
        ))}
      </ul>

      <PostClickMulticlickBar
        candidates={multiclickCandidates}
        clickedIds={clickedIds}
        pageSlug={pageSlug}
        calcSegment="direct"
        metrikaCounterId={metrikaCounterId}
        activated={activated}
        returnedFromTab={returnedFromTab}
        dismissed={dismissed}
        suppressed={suppressed}
        onOfferClick={recordClick}
        onDismiss={dismiss}
      />
    </div>
  );
}
