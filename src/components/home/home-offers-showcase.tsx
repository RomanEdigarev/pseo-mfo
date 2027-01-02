'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import {
  PostClickMulticlickBar,
  useMulticlickState,
} from '@/components/monetization/post-click-multiclick-bar';
import { OfferCard } from '@/components/offer-card';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { formatVerifiedDate } from '@/lib/mfo/offer-match-facts';
import type { CreditOffer } from '@/lib/offer-publication';
import { calculatorPaths, clusterPaths, creditCardsHubPath } from '@/lib/pseo/urls';

type ShowcaseTab = 'mfo' | 'cards';

export function HomeOffersShowcase({
  topMfoOffers,
  totalPartnerMfoCount,
  topCreditCards,
  totalCreditCardsCount,
  lastVerifiedAt,
  metrikaCounterId,
}: {
  topMfoOffers: readonly PublicMfoOffer[];
  totalPartnerMfoCount: number;
  topCreditCards: readonly CreditOffer[];
  totalCreditCardsCount: number;
  lastVerifiedAt: string;
  metrikaCounterId: number | null;
}) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('mfo');
  const {
    clickedIds,
    dismissed,
    activated,
    returnedFromTab,
    recordClick,
    dismiss,
  } = useMulticlickState(true);
  const formattedDate = formatVerifiedDate(lastVerifiedAt) ?? lastVerifiedAt;

  const activeCandidates = useMemo(() => {
    if (activeTab === 'cards') {
      return topCreditCards.map((offer, index) => ({
        offer,
        position: index + 1,
        zeroPercentApplied: false,
      }));
    }
    return topMfoOffers.map((offer, index) => ({
      offer,
      position: index + 1,
      zeroPercentApplied: Boolean(offer.isZeroPercentFirstLoan),
    }));
  }, [activeTab, topMfoOffers, topCreditCards]);

  return (
    <section
      id="offers"
      aria-labelledby="home-offers-title"
      data-home-offers-showcase
      className="mt-8 scroll-mt-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-teal-800">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
            Сверено с реестром ЦБ РФ: {formattedDate}
          </p>
          <h2
            id="home-offers-title"
            className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
          >
            Проверенные предложения
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Категория проверенных предложений"
          className="inline-flex max-w-full rounded-xl border border-slate-200 bg-white p-1"
        >
          <button
            type="button"
            role="tab"
            id="home-tab-mfo"
            aria-selected={activeTab === 'mfo'}
            aria-controls="home-panel-mfo"
            onClick={() => setActiveTab('mfo')}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
              activeTab === 'mfo'
                ? 'bg-teal-800 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50 hover:text-teal-900'
            }`}
          >
            <Wallet aria-hidden="true" className="size-4 shrink-0" />
            Микрозаймы
            {topMfoOffers.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                  activeTab === 'mfo' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {topMfoOffers.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            id="home-tab-cards"
            aria-selected={activeTab === 'cards'}
            aria-controls="home-panel-cards"
            onClick={() => setActiveTab('cards')}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
              activeTab === 'cards'
                ? 'bg-teal-800 text-white shadow-xs'
                : 'text-slate-700 hover:bg-slate-50 hover:text-teal-900'
            }`}
          >
            <CreditCard aria-hidden="true" className="size-4 shrink-0" />
            Кредитные карты
            {totalCreditCardsCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                  activeTab === 'cards' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {topCreditCards.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Tab 1: Микрозаймы (отрендерено в исходном SSR HTML по умолчанию) */}
      <div
        id="home-panel-mfo"
        role="tabpanel"
        aria-labelledby="home-tab-mfo"
        hidden={activeTab !== 'mfo'}
        className="mt-4"
      >
        {topMfoOffers.length > 0 ? (
          <>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Топ-{topMfoOffers.length} действующих МФО из реестра ЦБ РФ — с проверенными
              условиями, раскрытой ПСК и онлайн-выдачей.
            </p>
            <ul className="mt-3 grid gap-3 lg:grid-cols-2">
              {topMfoOffers.map((offer, index) => (
                <li key={offer.id} className="min-w-0">
                  <OfferCard
                    offer={offer}
                    pageSlug="home"
                    calcSegment="home_showcase"
                    position={index + 1}
                    zeroPercentApplied={Boolean(offer.isZeroPercentFirstLoan)}
                    metrikaCounterId={metrikaCounterId}
                    compactOnMobile
                    adMarkingInFooter
                    application={{ onActivate: () => recordClick(offer.id) }}
                  />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            Актуальные предложения МФО доступны в полном каталоге с фильтрами по сумме и сроку.
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            href={clusterPaths.mfo_intent}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-800 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-900"
          >
            {totalPartnerMfoCount > 0
              ? `Смотреть все ${totalPartnerMfoCount} займов и сравнить`
              : 'Смотреть все займы и сравнить'}
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
          <Link
            href={calculatorPaths.mfo_scoring}
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:border-teal-700 hover:text-teal-900"
          >
            Оценить шансы без БКИ (0 ПДн)
          </Link>
        </div>
      </div>

      {/* Tab 2: Кредитные карты */}
      <div
        id="home-panel-cards"
        role="tabpanel"
        aria-labelledby="home-tab-cards"
        hidden={activeTab !== 'cards'}
        className="mt-4"
      >
        {topCreditCards.length > 0 ? (
          <>
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              Актуальные кредитные карты банков с беспроцентным грейс-периодом и раскрытой ПСК.
            </p>
            <ul className="mt-3 grid gap-3 lg:grid-cols-2">
              {topCreditCards.map((offer, index) => (
                <li key={offer.id} className="min-w-0">
                  <OfferCard
                    offer={offer}
                    pageSlug="home"
                    calcSegment="home_cards"
                    position={index + 1}
                    metrikaCounterId={metrikaCounterId}
                    compactOnMobile
                    application={{ onActivate: () => recordClick(offer.id) }}
                  />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">
              Подборка банковских кредитных карт с льготным периодом
            </p>
            <p className="mt-1 leading-relaxed text-slate-600">
              Сравните условия беспроцентного грейс-периода, бесплатных переводов и шансы на
              одобрение без запросов в БКИ.
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link
            href={creditCardsHubPath}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-800 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-900"
          >
            Все кредитные карты
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </Link>
          <Link
            href="/kalkulyator/kalkulyator-kreditnoy-karty"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:border-teal-700 hover:text-teal-900"
          >
            Прескоринг кредитной карты
          </Link>
        </div>
      </div>

      <PostClickMulticlickBar
        candidates={activeCandidates}
        clickedIds={clickedIds}
        pageSlug="home"
        calcSegment={activeTab === 'cards' ? 'home_cards' : 'home_showcase'}
        metrikaCounterId={metrikaCounterId}
        activated={activated}
        returnedFromTab={returnedFromTab}
        dismissed={dismissed}
        onOfferClick={recordClick}
        onDismiss={dismiss}
      />
    </section>
  );
}
