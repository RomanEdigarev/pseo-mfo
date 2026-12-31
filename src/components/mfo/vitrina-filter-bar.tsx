'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowUpDown,
  ArrowUpRight,
  Check,
  Info,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  VITRINA_SORT_OPTIONS,
  type VitrinaFilterState,
  type VitrinaQuickFilters,
  type VitrinaSortKey,
} from '@/lib/mfo/filter-engine';
import { sitePaths } from '@/lib/pseo/urls';

export interface VitrinaNavChip {
  href: string;
  label: string;
}

const AMOUNT_PRESETS = [5_000, 10_000, 15_000, 30_000] as const;
const TERM_PRESETS = [7, 14, 21, 30] as const;
const rubInt = new Intl.NumberFormat('ru-RU');

function pluralizeOffers(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'предложений';
  if (mod10 === 1) return 'предложение';
  if (mod10 >= 2 && mod10 <= 4) return 'предложения';
  return 'предложений';
}

interface QuickToggleMeta {
  key: keyof VitrinaQuickFilters;
  label: string;
}

const BASE_QUICK_TOGGLES: readonly QuickToggleMeta[] = [
  { key: 'mkkNoEbs', label: 'Без ЕБС до 2027 (МКК)' },
  { key: 'zeroFirstLoan', label: '0% первый заём' },
  { key: 'cbrGreenOnly', label: 'Зелёный уровень ЦБ' },
];

const HYBRID_ONLINE_TOGGLE: QuickToggleMeta = {
  key: 'onlinePartnersOnly',
  label: 'Только с условиями онлайн',
};

function CheckboxChip({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="relative inline-flex shrink-0 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        className={`inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-700 sm:min-h-9 ${
          checked
            ? 'border-teal-800 bg-teal-50 text-teal-950'
            : 'border-slate-300 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-900'
        }`}
      >
        <span
          aria-hidden="true"
          className={`grid size-4 shrink-0 place-items-center rounded border transition ${
            checked
              ? 'border-teal-800 bg-teal-800 text-white'
              : 'border-slate-400 bg-white text-transparent'
          }`}
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
        <span>{label}</span>
      </span>
    </label>
  );
}

export function VitrinaFilterBar({
  state,
  onChange,
  onSortChange,
  onReset,
  matchedCount,
  partnersCount,
  referencesCount,
  activeFilterCount,
  hasReferences,
  navChips = [],
  expressPrescoringSlot,
}: {
  state: VitrinaFilterState;
  onChange: (next: VitrinaFilterState) => void;
  onSortChange: (sort: VitrinaSortKey) => void;
  onReset: () => void;
  matchedCount: number;
  partnersCount: number;
  referencesCount: number;
  activeFilterCount: number;
  hasReferences: boolean;
  navChips?: readonly VitrinaNavChip[];
  expressPrescoringSlot?: ReactNode;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const quickToggles: readonly QuickToggleMeta[] = hasReferences
    ? [...BASE_QUICK_TOGGLES, HYBRID_ONLINE_TOGGLE]
    : BASE_QUICK_TOGGLES;

  // Закрытие по Escape + блокировка скролла фона на мобильном Bottom Sheet
  useEffect(() => {
    if (!drawerOpen) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);

    const isMobileViewport =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;
    const prevOverflow = document.body.style.overflow;
    if (isMobileViewport) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (isMobileViewport) {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [drawerOpen]);

  function setQuick(key: keyof VitrinaQuickFilters, value: boolean) {
    onChange({
      ...state,
      quick: {
        ...state.quick,
        [key]: value,
      },
    });
  }

  function setAmount(amount: number | null) {
    onChange({ ...state, amount });
  }

  function setTermDays(termDays: number | null) {
    onChange({ ...state, termDays });
  }

  const filterFormBody = (
    <div className="space-y-4">
      {/* Сумма займа */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="vitrina-amount-input" className="text-xs font-semibold text-slate-800">
            Сумма займа, ₽
          </label>
          <span className="text-xs font-bold text-teal-900">
            {state.amount !== null ? `${rubInt.format(state.amount)} ₽` : 'Любая сумма'}
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <input
            id="vitrina-amount-input"
            type="number"
            inputMode="numeric"
            min={1_000}
            max={100_000}
            step={1_000}
            placeholder="Любая (например, 15000)"
            value={state.amount ?? ''}
            onChange={(event) => {
              const raw = event.target.value.trim();
              if (!raw) {
                setAmount(null);
                return;
              }
              const parsed = Number.parseInt(raw, 10);
              if (Number.isFinite(parsed) && parsed > 0) {
                setAmount(Math.min(100_000, Math.max(1_000, parsed)));
              }
            }}
            className="ym-disable-keys min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
          />
          {state.amount !== null && (
            <button
              type="button"
              onClick={() => setAmount(null)}
              className="min-h-11 shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Любая
            </button>
          )}
        </div>
        <input
          type="range"
          aria-label="Ползунок суммы займа"
          min={1_000}
          max={100_000}
          step={1_000}
          value={state.amount ?? 15_000}
          onChange={(event) => setAmount(Number(event.target.value))}
          className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {AMOUNT_PRESETS.map((preset) => {
            const active = state.amount === preset;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={active}
                onClick={() => setAmount(active ? null : preset)}
                className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  active
                    ? 'border-teal-800 bg-teal-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600'
                }`}
              >
                {rubInt.format(preset)} ₽
              </button>
            );
          })}
        </div>
      </div>

      {/* Срок займа */}
      <div className="border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="vitrina-term-input" className="text-xs font-semibold text-slate-800">
            Срок займа, дней
          </label>
          <span className="text-xs font-bold text-teal-900">
            {state.termDays !== null ? `${state.termDays} дн.` : 'Любой срок'}
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <input
            id="vitrina-term-input"
            type="number"
            inputMode="numeric"
            min={5}
            max={180}
            step={1}
            placeholder="Любой (например, 14)"
            value={state.termDays ?? ''}
            onChange={(event) => {
              const raw = event.target.value.trim();
              if (!raw) {
                setTermDays(null);
                return;
              }
              const parsed = Number.parseInt(raw, 10);
              if (Number.isFinite(parsed) && parsed > 0) {
                setTermDays(Math.min(180, Math.max(1, parsed)));
              }
            }}
            className="ym-disable-keys min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
          />
          {state.termDays !== null && (
            <button
              type="button"
              onClick={() => setTermDays(null)}
              className="min-h-11 shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Любой
            </button>
          )}
        </div>
        <input
          type="range"
          aria-label="Ползунок срока займа"
          min={5}
          max={180}
          step={1}
          value={state.termDays ?? 14}
          onChange={(event) => setTermDays(Number(event.target.value))}
          className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TERM_PRESETS.map((days) => {
            const active = state.termDays === days;
            return (
              <button
                key={days}
                type="button"
                aria-pressed={active}
                onClick={() => setTermDays(active ? null : days)}
                className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  active
                    ? 'border-teal-800 bg-teal-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600'
                }`}
              >
                {days} дн.
              </button>
            );
          })}
        </div>
      </div>

      {/* Быстрые переключатели внутри шторки */}
      <div className="border-t border-slate-100 pt-3">
        <p className="text-xs font-semibold text-slate-800">Условия и надёжность ЦБ РФ</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {quickToggles.map((item) => (
            <CheckboxChip
              key={item.key}
              checked={state.quick[item.key]}
              label={item.label}
              onChange={(checked) => setQuick(item.key, checked)}
            />
          ))}
        </div>
      </div>

      {expressPrescoringSlot && (
        <div className="border-t border-slate-100 pt-2">{expressPrescoringSlot}</div>
      )}
    </div>
  );

  return (
    <div data-offer-sort-toolbar data-vitrina-filter-bar className="mt-3 space-y-2">
      {/* Ряд 1: Навигационные теги смежных подборок (строго <Link>, визуально отличны от чекбоксов) */}
      {navChips.length > 0 && (
        <nav
          aria-label="Смежные подборки"
          data-vitrina-nav-row
          className="max-w-full min-w-0"
        >
          <ul className="flex flex-nowrap gap-1.5 overflow-x-auto py-0.5 sm:flex-wrap">
            {navChips.map((chip) => (
              <li key={chip.href} className="shrink-0">
                <Link
                  href={chip.href}
                  className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full border border-teal-800/15 bg-teal-50/50 px-3 text-xs font-medium text-teal-900 underline decoration-teal-700/30 underline-offset-2 transition hover:border-teal-700/40 hover:bg-teal-50 hover:text-teal-950"
                >
                  <span>{chip.label}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3 shrink-0 opacity-70" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {/* Ряд 2: Компактная панель действий — кнопка «Фильтры» + селект сортировки в 1 строку */}
      <div
        data-vitrina-actions-row
        className="flex items-stretch gap-2"
      >
        <button
          type="button"
          aria-expanded={drawerOpen}
          aria-controls="vitrina-filters-drawer"
          onClick={() => setDrawerOpen((prev) => !prev)}
          className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition sm:text-sm ${
            drawerOpen || activeFilterCount > 0
              ? 'border-teal-800 bg-teal-800 text-white'
              : 'border-slate-300 bg-white text-slate-800 hover:border-teal-700 hover:text-teal-900'
          }`}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4 shrink-0" />
          <span>Фильтры</span>
          {activeFilterCount > 0 && (
            <span
              data-active-filter-badge
              className="inline-flex size-5 items-center justify-center rounded-full bg-white text-[11px] font-bold text-teal-900"
            >
              {activeFilterCount}
            </span>
          )}
        </button>

        <div className="relative min-w-0 flex-1">
          <ArrowUpDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-teal-800"
          />
          <select
            aria-label="Сортировка предложений МФО"
            value={state.sort}
            onChange={(event) => onSortChange(event.target.value as VitrinaSortKey)}
            className="min-h-11 w-full appearance-none truncate rounded-xl border border-slate-300 bg-white py-2 pr-8 pl-9 text-xs font-semibold text-slate-800 transition hover:border-teal-700 focus:border-teal-800 sm:text-sm"
          >
            {VITRINA_SORT_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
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
      </div>

      {/* Desktop Drawer (>= 768px) */}
      {drawerOpen && (
        <div
          id="vitrina-filters-drawer"
          className="hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:block"
        >
          <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-slate-900">Настройка фильтров</h3>
            <button
              type="button"
              aria-label="Закрыть фильтры"
              onClick={() => setDrawerOpen(false)}
              className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
          {filterFormBody}
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onReset}
              className="min-h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Сбросить
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="min-h-10 rounded-xl bg-teal-800 px-5 text-xs font-semibold text-white hover:bg-teal-900"
            >
              Показать {matchedCount} {pluralizeOffers(matchedCount)}
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom Sheet (< 768px) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vitrina-mobile-filters-title"
          className="fixed inset-0 z-50 flex items-end bg-slate-900/50 md:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 id="vitrina-mobile-filters-title" className="text-base font-bold text-slate-900">
                Фильтры подбора
              </h3>
              <button
                type="button"
                aria-label="Закрыть фильтры"
                onClick={() => setDrawerOpen(false)}
                className="grid size-10 place-items-center rounded-xl border border-slate-200 text-slate-700"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4">{filterFormBody}</div>

            <div className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={onReset}
                className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700"
              >
                Сбросить
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-12 flex-1 rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900"
              >
                Показать {matchedCount} {pluralizeOffers(matchedCount)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ряд 3: 4 быстрых клиентских чекбокса (горизонтальный скролл на мобильных, перенос на десктопе) */}
      <div
        role="group"
        aria-label="Быстрые фильтры витрины"
        data-vitrina-quick-row
        className="flex flex-nowrap gap-1.5 overflow-x-auto py-0.5 md:flex-wrap"
      >
        {quickToggles.map((item) => (
          <CheckboxChip
            key={item.key}
            checked={state.quick[item.key]}
            label={item.label}
            onChange={(checked) => setQuick(item.key, checked)}
          />
        ))}
      </div>

      {/* Тонкая строка-индикатор под 3-м рядом + поповер методологии */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <p data-hybrid-catalog-counter>
            Найдено: <strong className="text-slate-900">{matchedCount}</strong>{' '}
            {pluralizeOffers(matchedCount)}
            {hasReferences && (
              <span className="text-slate-500">
                {' '}
                ({partnersCount} онлайн · {referencesCount} реестр ЦБ)
              </span>
            )}
          </p>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-950"
            >
              Сбросить всё
            </button>
          )}
        </div>

        <details className="group text-xs">
          <summary className="inline-flex min-h-8 cursor-pointer items-center gap-1 font-medium text-teal-900 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-800">
            <Info aria-hidden="true" className="size-3.5 shrink-0" />
            Что влияет на порядок
          </summary>
          <div className="mt-2 max-w-md rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-xs">
            <p className="font-medium text-slate-900">
              Порядок предложений зависит от параметров подбора и партнёрских условий.
            </p>
            <ul className="mt-1.5 list-disc space-y-1 pl-4">
              <li>Показатель обоснованных жалоб ЦБ РФ, полнота раскрытия ПСК и стаж в реестре.</li>
              <li>Совпадение суммы, срока и выбранных фильтров (акция 0%, МКК без ЕБС, зелёный уровень ЦБ).</li>
              <li>Партнёрские предложения отмечены тегом «Реклама»; итоговое решение принимает МФО.</li>
            </ul>
            <a
              href={sitePaths.methodology}
              className="mt-2 inline-flex min-h-9 items-center font-semibold text-teal-800 underline underline-offset-2"
            >
              Методология подбора и источников →
            </a>
          </div>
        </details>
      </div>
    </div>
  );
}
