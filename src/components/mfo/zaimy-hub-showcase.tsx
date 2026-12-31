'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, CreditCard, SlidersHorizontal, Wallet } from 'lucide-react';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { OfferCard } from '@/components/offer-card';
import { estimateMfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { isPresetZeroPercentEligible } from '@/lib/mfo/intent';
import type { CreditOffer } from '@/lib/offer-publication';
import { creditCardsHubPath } from '@/lib/pseo/urls';

const AMOUNT_OPTIONS = [
  { value: null, label: 'Все суммы' },
  { value: 10_000, label: '10 000 ₽' },
  { value: 15_000, label: '15 000 ₽' },
  { value: 30_000, label: '30 000 ₽' },
  { value: 50_000, label: '50 000 ₽' },
] as const;

const TERM_OPTIONS = [7, 14, 21, 30] as const;

type HubTab = 'mfo' | 'cards';

export function ZaimyHubShowcase({
  mfoOffers,
  creditCards,
  metrikaCounterId,
}: {
  mfoOffers: readonly PublicMfoOffer[];
  creditCards: readonly CreditOffer[];
  metrikaCounterId: number | null;
}) {
  const [activeTab, setActiveTab] = useState<HubTab>('mfo');
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [selectedTerm, setSelectedTerm] = useState<number>(14);
  const [onlyZeroPercent, setOnlyZeroPercent] = useState(false);
  const [onlySbp, setOnlySbp] = useState(false);
  const [onlyNoCalls, setOnlyNoCalls] = useState(false);

  const previewTerms = useMemo(
    () => ({
      amountRub: selectedAmount ?? 15_000,
      termDays: selectedTerm,
    }),
    [selectedAmount, selectedTerm],
  );

  const filteredMfoOffers = useMemo(() => {
    return mfoOffers.filter((offer) => {
      if (selectedAmount !== null) {
        if (selectedAmount < offer.minAmountRub || selectedAmount > offer.maxAmountRub) {
          return false;
        }
      }
      if (selectedTerm < offer.minTermDays || selectedTerm > offer.maxTermDays) {
        // Если сумма не зафиксирована (исходный SSR-просмотр), не скрываем офферы из-за срока по умолчанию
        if (selectedAmount !== null) return false;
      }
      if (onlyZeroPercent && !offer.isZeroPercentFirstLoan) return false;
      if (onlySbp && !offer.hasSbp) return false;
      if (onlyNoCalls && !offer.noPhoneCalls) return false;
      return true;
    });
  }, [mfoOffers, selectedAmount, selectedTerm, onlyZeroPercent, onlySbp, onlyNoCalls]);

  const listItems = useMemo(
    () =>
      filteredMfoOffers.map((offer, index) => {
        const withinRange =
          previewTerms.amountRub >= offer.minAmountRub &&
          previewTerms.amountRub <= offer.maxAmountRub &&
          previewTerms.termDays >= offer.minTermDays &&
          previewTerms.termDays <= offer.maxTermDays;
        const effectiveTerms = withinRange
          ? previewTerms
          : {
              amountRub: Math.min(Math.max(previewTerms.amountRub, offer.minAmountRub), offer.maxAmountRub),
              termDays: Math.min(Math.max(previewTerms.termDays, offer.minTermDays), offer.maxTermDays),
            };
        const repayment = estimateMfoOfferRepayment(offer, effectiveTerms);
        const zeroPercentApplied = isPresetZeroPercentEligible(offer, repayment ?? effectiveTerms);
        return {
          offer,
          position: index + 1,
          zeroPercentApplied,
          repayment,
        };
      }),
    [filteredMfoOffers, previewTerms],
  );

  const hasCards = creditCards.length > 0;
  const hasFilters = selectedAmount !== null || onlyZeroPercent || onlySbp || onlyNoCalls;

  function resetFilters() {
    setSelectedAmount(null);
    setSelectedTerm(14);
    setOnlyZeroPercent(false);
    setOnlySbp(false);
    setOnlyNoCalls(false);
  }

  return (
    <section
      aria-labelledby="zaimy-hub-showcase-title"
      data-zaimy-hub-showcase
      className="mt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="zaimy-hub-showcase-title"
          className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl"
        >
          Все активные предложения ({activeTab === 'mfo' ? filteredMfoOffers.length : creditCards.length})
        </h2>

        {hasCards && (
          <div
            role="tablist"
            aria-label="Раздел витрины"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-1"
          >
            <button
              type="button"
              role="tab"
              id="zaimy-tab-mfo"
              aria-selected={activeTab === 'mfo'}
              aria-controls="zaimy-panel-mfo"
              onClick={() => setActiveTab('mfo')}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'mfo'
                  ? 'bg-teal-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-teal-900'
              }`}
            >
              <Wallet aria-hidden="true" className="size-4 shrink-0" />
              Микрозаймы ({mfoOffers.length})
            </button>
            <button
              type="button"
              role="tab"
              id="zaimy-tab-cards"
              aria-selected={activeTab === 'cards'}
              aria-controls="zaimy-panel-cards"
              onClick={() => setActiveTab('cards')}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                activeTab === 'cards'
                  ? 'bg-teal-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50 hover:text-teal-900'
              }`}
            >
              <CreditCard aria-hidden="true" className="size-4 shrink-0" />
              Кредитные карты ({creditCards.length})
            </button>
          </div>
        )}
      </div>

      {/* Вкладка МФО (в сыром SSR HTML по умолчанию) */}
      <div
        id="zaimy-panel-mfo"
        role={hasCards ? 'tabpanel' : undefined}
        aria-labelledby={hasCards ? 'zaimy-tab-mfo' : undefined}
        hidden={hasCards && activeTab !== 'mfo'}
        className="mt-3"
      >
        {/* Фильтр суммы, срока и быстрых условий */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <SlidersHorizontal aria-hidden="true" className="size-3.5 text-teal-800" />
              Фильтр по сумме, сроку и условиям
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-semibold text-teal-800 underline underline-offset-2 hover:text-teal-950"
              >
                Сбросить фильтры
              </button>
            )}
          </div>

          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Сумма займа
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Фильтр суммы">
                {AMOUNT_OPTIONS.map((opt) => {
                  const active = selectedAmount === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedAmount(opt.value)}
                      className={`min-h-10 rounded-lg border px-2.5 py-1 text-xs font-semibold transition sm:min-h-9 ${
                        active
                          ? 'border-teal-800 bg-teal-800 text-white'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-teal-600'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Ориентир срока для расчёта
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Фильтр срока">
                {TERM_OPTIONS.map((days) => {
                  const active = selectedTerm === days;
                  return (
                    <button
                      key={days}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedTerm(days)}
                      className={`min-h-10 rounded-lg border px-2.5 py-1 text-xs font-semibold transition sm:min-h-9 ${
                        active
                          ? 'border-teal-800 bg-teal-800 text-white'
                          : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-teal-600'
                      }`}
                    >
                      {days} дн.
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-2.5">
            {(
              [
                { label: 'Первый заём 0%', active: onlyZeroPercent, toggle: () => setOnlyZeroPercent((v) => !v) },
                { label: 'Перевод по СБП', active: onlySbp, toggle: () => setOnlySbp((v) => !v) },
                { label: 'Без звонков', active: onlyNoCalls, toggle: () => setOnlyNoCalls((v) => !v) },
              ] as const
            ).map((chip) => (
              <button
                key={chip.label}
                type="button"
                aria-pressed={chip.active}
                onClick={chip.toggle}
                className={`inline-flex min-h-10 items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition sm:min-h-9 ${
                  chip.active
                    ? 'border-teal-800 bg-teal-50 text-teal-950'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-teal-600'
                }`}
              >
                {chip.active && <Check aria-hidden="true" className="size-3.5 shrink-0 text-teal-800" />}
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {listItems.length > 0 ? (
          <MfoOfferList
            items={listItems}
            pageSlug="zaimy-hub"
            calcSegment="direct"
            metrikaCounterId={metrikaCounterId}
            loanIntent
            showTermsMatch={selectedAmount !== null}
          />
        ) : (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              По выбранному сочетанию фильтров предложений не найдено.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-teal-800 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-900"
            >
              Показать все {mfoOffers.length} МФО
            </button>
          </div>
        )}
      </div>

      {/* Вкладка Кредитные карты (при наличии активных карт) */}
      {hasCards && (
        <div
          id="zaimy-panel-cards"
          role="tabpanel"
          aria-labelledby="zaimy-tab-cards"
          hidden={activeTab !== 'cards'}
          className="mt-4 space-y-3"
        >
          <p className="text-sm text-slate-600">
            Действующие кредитные карты банков с льготным периодом — как альтернатива микрозайму.
          </p>
          <ul className="space-y-3">
            {creditCards.map((offer, index) => (
              <li key={offer.id}>
                <OfferCard
                  offer={offer}
                  pageSlug="zaimy-hub"
                  calcSegment="zaimy_hub_cards"
                  position={index + 1}
                  metrikaCounterId={metrikaCounterId}
                  compactOnMobile
                />
              </li>
            ))}
          </ul>
          <Link
            href={creditCardsHubPath}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-950"
          >
            Все подборки кредитных карт
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      )}
    </section>
  );
}
