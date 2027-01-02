'use client';

import Link from 'next/link';
import {
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Info,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { OfferCard } from '@/components/offer-card';
import type {
  DualPrescoringEvaluation,
  DualSelectedOffer,
  PrescoringFallbackResult,
} from '@/lib/calculators/dual-prescoring';
import type { PrescoringRecommendedLink } from '@/lib/calculators/loan-prescoring';
import type { ScorePresentation, ScoreTone } from '@/lib/calculators/prescoring-presentation';

export function getToneClasses(tone: ScoreTone) {
  switch (tone) {
    case 'positive':
      return {
        box: 'border-emerald-300 bg-emerald-50/85 text-emerald-950',
        badge: 'bg-emerald-700 text-white',
        bar: 'bg-emerald-600',
        ring: 'ring-2 ring-emerald-600/35',
      };
    case 'constructive':
      return {
        box: 'border-sky-300 bg-sky-50/85 text-sky-950',
        badge: 'bg-sky-700 text-white',
        bar: 'bg-sky-600',
        ring: 'ring-2 ring-sky-600/30',
      };
    case 'cautious':
      return {
        box: 'border-amber-300 bg-amber-50/75 text-amber-950',
        badge: 'bg-amber-700 text-white',
        bar: 'bg-amber-600',
        ring: 'ring-2 ring-amber-600/30',
      };
    case 'danger':
      return {
        box: 'border-rose-300 bg-rose-50/85 text-rose-950',
        badge: 'bg-rose-700 text-white',
        bar: 'bg-rose-600',
        ring: 'ring-2 ring-rose-600/30',
      };
  }
}

function DualScaleCard({
  title,
  icon,
  score,
  presentation,
  active,
  selectable,
  footnote,
  onSelect,
}: {
  title: string;
  icon: 'mfo' | 'card';
  score: number;
  presentation: ScorePresentation;
  active: boolean;
  selectable: boolean;
  footnote?: string;
  onSelect: () => void;
}) {
  const theme = getToneClasses(presentation.tone);
  const Icon = icon === 'mfo' ? Wallet : CreditCard;

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!selectable}
      aria-pressed={active}
      className={`flex min-h-11 w-full flex-col justify-between rounded-xl border p-3.5 text-left transition ${theme.box} ${
        active ? theme.ring : 'opacity-90 hover:opacity-100'
      } ${selectable ? 'cursor-pointer' : 'cursor-default'}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {title}
          </span>
          {active && presentation.allowOffers && (
            <span className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-bold text-slate-900">
              Активная подборка
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className="text-2xl font-bold tracking-tight">
            {score}
            <span className="text-xs font-medium opacity-75"> / 100</span>
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${theme.badge}`}>
            {presentation.probabilityRangeLabel}
          </span>
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/80">
          <div
            className={`h-full rounded-full transition-all duration-300 ${theme.bar}`}
            style={{ width: `${Math.max(4, score)}%` }}
          />
        </div>

        <p className="mt-2 text-xs font-semibold leading-snug">{presentation.headline}</p>
      </div>

      {footnote && <p className="mt-2 text-[11px] leading-snug opacity-80">{footnote}</p>}
    </button>
  );
}

export function DualScaleComparisonSection({
  evaluation,
  activeTab,
  onSelectTab,
}: {
  evaluation: DualPrescoringEvaluation;
  activeTab: 'mfo' | 'card';
  onSelectTab: (tab: 'mfo' | 'card') => void;
}) {
  const bothAllowed =
    evaluation.universalHardStops.length === 0 &&
    evaluation.mfoPresentation.allowOffers &&
    evaluation.cardPresentation.allowOffers;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <ArrowRightLeft className="h-4 w-4 text-teal-800" aria-hidden="true" />
          Двойная шкала: Онлайн-МФО vs Кредитные карты банков
        </h2>
        {bothAllowed && (
          <span className="text-[11px] font-medium text-teal-800">
            Нажмите на продукт, чтобы переключить подборку
          </span>
        )}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <DualScaleCard
          title="Онлайн-МФО (МФК/МКК)"
          icon="mfo"
          score={evaluation.mfo.finalScore}
          presentation={evaluation.mfoPresentation}
          active={activeTab === 'mfo'}
          selectable={evaluation.universalHardStops.length === 0 && evaluation.mfoPresentation.allowOffers}
          footnote={
            evaluation.sourcePage === 'credit_card'
              ? evaluation.derivedAssumptionTooltip
              : `ПДН МФО: ${evaluation.mfo.pdnPct}%`
          }
          onSelect={() => onSelectTab('mfo')}
        />
        <DualScaleCard
          title="Кредитные карты банков"
          icon="card"
          score={evaluation.card.finalScore}
          presentation={evaluation.cardPresentation}
          active={activeTab === 'card'}
          selectable={evaluation.universalHardStops.length === 0 && evaluation.cardPresentation.allowOffers}
          footnote={
            evaluation.sourcePage === 'podbor_zaima'
              ? evaluation.derivedAssumptionTooltip
              : `ПДН карты (5% от лимитов): ${evaluation.card.pdnPct}%`
          }
          onSelect={() => onSelectTab('card')}
        />
      </div>

      {/* Automatic bridge banner when primary product is weak/blocked and alternative is strong */}
      {evaluation.bridgeBanner && (
        <div
          role="status"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-teal-200 bg-teal-50/80 p-3 text-xs leading-relaxed text-teal-950"
        >
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
          <p className="font-medium">{evaluation.bridgeBanner}</p>
        </div>
      )}

      {/* Mandatory short 38-FZ disclaimer directly under dual scale */}
      <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
        Ориентировочная оценка рассчитана автоматически в вашем браузере по открытым правилам ЦБ РФ
        (ПДН, 545-ФЗ, ЕБС) и типовым критериям рынка. Реальную вероятность одобрения и итоговые
        условия оценивает исключительно сама МФО, МКК или банк после проверки кредитной истории в БКИ
        и внутреннего скоринга.
      </p>
    </div>
  );
}

export function DualOfferShowcaseSection({
  selectedOffers,
  activeTab,
  bothTabsAllowed,
  onSelectTab,
  pageSlug,
  metrikaCounterId,
  paramsSummary,
  onOfferClick,
}: {
  selectedOffers: readonly DualSelectedOffer[];
  activeTab: 'mfo' | 'card';
  bothTabsAllowed: boolean;
  onSelectTab: (tab: 'mfo' | 'card') => void;
  pageSlug: string;
  metrikaCounterId: number | null;
  paramsSummary: string;
  onOfferClick: (slug: string) => void;
}) {
  if (selectedOffers.length === 0) return null;

  return (
    <section
      aria-labelledby="prescoring-offers-heading"
      data-prescoring-offers
      className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="prescoring-offers-heading" className="text-base font-semibold text-slate-900">
            Подходящие предложения по вашим параметрам
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Подборка сформирована автоматически ({paramsSummary}). Итоговое решение и условия
            определяет кредитор после собственной проверки.
          </p>
        </div>

        {bothTabsAllowed && (
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => onSelectTab('mfo')}
              className={`min-h-11 rounded-lg px-3 text-xs font-semibold transition ${
                activeTab === 'mfo'
                  ? 'bg-teal-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Показать МФО
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('card')}
              className={`min-h-11 rounded-lg px-3 text-xs font-semibold transition ${
                activeTab === 'card'
                  ? 'bg-teal-800 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Показать кредитные карты
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {selectedOffers.map((item) => (
          <OfferCard
            key={item.offer.id}
            offer={item.offer}
            pageSlug={pageSlug}
            calcSegment={item.placement}
            position={item.position}
            zeroPercentApplied={item.zeroPercentApplied}
            metrikaCounterId={metrikaCounterId}
            compactOnMobile
            application={{
              onActivate: () => onOfferClick(item.offer.slug),
            }}
          >
            {item.matchBadges.length > 0 && (
              <ul
                data-offer-match-badges
                className="mt-2.5 flex flex-wrap gap-1.5"
                aria-label="Параметры соответствия предложения"
              >
                {item.matchBadges.map((badge) => (
                  <li
                    key={badge}
                    className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-950"
                  >
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-sky-700" aria-hidden="true" />
                    {badge}
                  </li>
                ))}
              </ul>
            )}
          </OfferCard>
        ))}
      </div>
    </section>
  );
}

export function PrescoringFallbackSection({
  fallback,
  pageSlug,
  metrikaCounterId,
  onOfferClick,
}: {
  fallback: PrescoringFallbackResult | null;
  pageSlug: string;
  metrikaCounterId: number | null;
  onOfferClick: (slug: string) => void;
}) {
  if (!fallback || fallback.offers.length === 0) return null;

  return (
    <section
      aria-labelledby="prescoring-fallback-heading"
      data-prescoring-fallback
      className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/40 p-4 sm:p-5"
    >
      <div>
        <h2 id="prescoring-fallback-heading" className="text-base font-semibold text-slate-900">
          {fallback.heading}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-700">{fallback.description}</p>
      </div>

      <div className="space-y-3">
        {fallback.offers.map((item) => (
          <OfferCard
            key={item.offer.id}
            offer={item.offer}
            pageSlug={pageSlug}
            calcSegment={item.placement}
            position={item.position}
            metrikaCounterId={metrikaCounterId}
            compactOnMobile
            application={{
              onActivate: () => onOfferClick(item.offer.slug),
            }}
          >
            {item.matchBadges.length > 0 && (
              <ul
                data-offer-match-badges
                className="mt-2.5 flex flex-wrap gap-1.5"
                aria-label="Особенности предложения"
              >
                {item.matchBadges.map((badge) => (
                  <li
                    key={badge}
                    className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-950"
                  >
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-teal-700" aria-hidden="true" />
                    {badge}
                  </li>
                ))}
              </ul>
            )}
          </OfferCard>
        ))}
      </div>
    </section>
  );
}

export function SmartRoutingLinksCard({
  isBlocked,
  title,
  summary,
  links,
  onLinkClick,
}: {
  isBlocked: boolean;
  title: string;
  summary: string;
  links: readonly PrescoringRecommendedLink[];
  onLinkClick: () => void;
}) {
  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 ${
        isBlocked
          ? 'border-rose-200 bg-rose-50/50'
          : 'border-teal-200 bg-teal-50/60'
      }`}
    >
      <div className="flex items-center gap-2 text-slate-900">
        {isBlocked ? (
          <ShieldAlert className="h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
        ) : (
          <TrendingUp className="h-5 w-5 shrink-0 text-teal-800" aria-hidden="true" />
        )}
        <h2 className="text-base font-semibold">
          {isBlocked
            ? 'Почему подавать заявку сейчас невыгодно — полезные шаги'
            : 'Подходящие варианты и инструменты для вашего профиля'}
        </h2>
      </div>
      <p className="mt-1.5 text-sm font-semibold text-slate-900">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-700">{summary}</p>

      <ul className="mt-3.5 space-y-2.5">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              onClick={onLinkClick}
              className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-teal-600 hover:bg-teal-50/50"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-teal-950">{link.label}</span>
                <span className="mt-0.5 block text-xs text-slate-600">{link.description}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-teal-800" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WhatIfLiftBanner({
  baselineScore,
  currentScore,
  baselinePdn,
  currentPdn,
  upgradedToGreen,
}: {
  baselineScore: number;
  currentScore: number;
  baselinePdn: number;
  currentPdn: number;
  upgradedToGreen: boolean;
}) {
  const delta = currentScore - baselineScore;
  if (delta <= 0 && !upgradedToGreen) return null;

  return (
    <div
      role="status"
      className={`mt-3 rounded-xl border p-3 text-xs leading-relaxed ${
        upgradedToGreen
          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
          : 'border-sky-200 bg-sky-50 text-sky-950'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 font-semibold">
        <span className="rounded-md bg-white px-2 py-0.5 font-mono text-slate-900">
          {baselineScore} → {currentScore}
        </span>
        {delta > 0 && (
          <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-white">
            +{delta} б.
          </span>
        )}
        {currentPdn < baselinePdn && (
          <span>
            ПДН снизился с {baselinePdn}% до {currentPdn}%
          </span>
        )}
      </div>
      {upgradedToGreen && (
        <p className="mt-1.5 flex items-start gap-1.5 font-medium text-emerald-900">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Профиль перешёл в зелёную зону — с этими параметрами имеет смысл подавать заявку
            (итоговое решение принимает кредитор после проверки БКИ).
          </span>
        </p>
      )}
    </div>
  );
}

export function ExpandedPrescoringDisclaimer() {
  return (
    <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
      Юридический дисклеймер (38-ФЗ / 152-ФЗ): информационный сервис «Опора» не является
      микрофинансовой организацией (МФО/МКК), банком, кредитным брокером или бюро кредитных историй
      (БКИ). Прескоринг носит исключительно справочный и образовательный характер, выполняется
      локально в браузере без сбора и передачи персональных данных и не является обещанием или
      гарантией одобрения займа или кредитной карты. Окончательное решение о выдаче, сумме, лимите и
      ПСК принимает конкретный кредитор из реестра Банка России после официальной проверки.
    </p>
  );
}
