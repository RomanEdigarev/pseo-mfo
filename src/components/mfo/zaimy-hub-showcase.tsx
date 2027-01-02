'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CreditCard, Wallet } from 'lucide-react';
import { CardVitrinaShowcase } from '@/components/mfo/card-vitrina-showcase';
import type { VitrinaNavChip } from '@/components/mfo/vitrina-filter-bar';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { estimateMfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { isPresetZeroPercentEligible } from '@/lib/mfo/intent';
import type { CreditOffer } from '@/lib/offer-publication';
import { creditCardsHubPath } from '@/lib/pseo/urls';

type HubTab = 'mfo' | 'cards';

export function ZaimyHubShowcase({
  mfoOffers,
  creditCards,
  metrikaCounterId,
  navChips = [],
}: {
  mfoOffers: readonly PublicMfoOffer[];
  creditCards: readonly CreditOffer[];
  metrikaCounterId: number | null;
  navChips?: readonly VitrinaNavChip[];
}) {
  const [activeTab, setActiveTab] = useState<HubTab>('mfo');

  const listItems = useMemo(
    () =>
      mfoOffers.map((offer, index) => {
        const clampedTerms = {
          amountRub: Math.min(Math.max(15_000, offer.minAmountRub), offer.maxAmountRub),
          termDays: Math.min(Math.max(14, offer.minTermDays), offer.maxTermDays),
        };
        const repayment = estimateMfoOfferRepayment(offer, clampedTerms);
        const zeroPercentApplied = isPresetZeroPercentEligible(offer, repayment ?? clampedTerms);
        return {
          offer,
          position: index + 1,
          zeroPercentApplied,
          repayment,
        };
      }),
    [mfoOffers],
  );

  const hasCards = creditCards.length > 0;

  return (
    <section
      aria-labelledby="zaimy-hub-showcase-title"
      data-zaimy-hub-showcase
      className="mt-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="zaimy-hub-showcase-title"
          className="text-lg font-semibold tracking-tight text-slate-900 sm:text-2xl"
        >
          {activeTab === 'mfo' ? 'Каталог проверенных МФО' : 'Кредитные карты банков'}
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
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:min-h-11 sm:text-sm ${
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
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:min-h-11 sm:text-sm ${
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
      >
        <MfoOfferList
          items={listItems}
          navChips={navChips}
          pageSlug="zaimy-hub"
          calcSegment="direct"
          metrikaCounterId={metrikaCounterId}
          loanIntent
          defaultCalcAmountRub={15_000}
          defaultCalcTermDays={14}
          suppressed={hasCards && activeTab !== 'mfo'}
        />
      </div>

      {/* Вкладка Кредитные карты (при наличии активных карт) */}
      {hasCards && (
        <div
          id="zaimy-panel-cards"
          role="tabpanel"
          aria-labelledby="zaimy-tab-cards"
          hidden={activeTab !== 'cards'}
          className="mt-3 space-y-3"
        >
          <CardVitrinaShowcase
            offers={creditCards}
            pageSlug="zaimy-hub"
            metrikaCounterId={metrikaCounterId}
            suppressed={activeTab !== 'cards'}
          />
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
