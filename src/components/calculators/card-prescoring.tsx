'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  LockKeyhole,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  CARD_PRESCORING_DEFAULTS,
  evaluateCardPrescoring,
  type CardPrescoringResult,
  type ParsedCardPrescoringInput,
} from '@/lib/calculators/card-prescoring';
import {
  evaluateDualPrescoring,
  findOptimalCardLimitForGreenZone,
  selectDualPrescoringOffers,
  selectPrescoringFallbackOffers,
} from '@/lib/calculators/dual-prescoring';
import type { PrescoringEventType } from '@/lib/calculators/prescoring-events';
import type { PrescoringOfferDto } from '@/lib/calculators/prescoring-offers';
import { sendMetrikaGoal } from '@/lib/metrika';
import {
  DualOfferShowcaseSection,
  DualScaleComparisonSection,
  ExpandedPrescoringDisclaimer,
  getToneClasses,
  PrescoringFallbackSection,
  SmartRoutingLinksCard,
  WhatIfLiftBanner,
} from './dual-scale-panel';

const rubFmt = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
});

const inputClass =
  'mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20';

const labelClass = 'block text-xs font-semibold text-slate-700';

const LIMIT_PRESETS = [30_000, 60_000, 100_000, 200_000] as const;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function postCardPrescoringEvent(
  eventType: PrescoringEventType,
  result: CardPrescoringResult,
  offerSlug?: string | null,
) {
  try {
    void fetch('/api/tools/prescoring-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        page_path: '/kalkulyator/kalkulyator-kreditnoy-karty',
        event_type: eventType,
        score_band: result.band,
        route_code: result.recommendedRoute,
        stop_factor_code: result.primaryStopFactorCode,
        ...(eventType === 'offer_clicked' && offerSlug ? { offer_slug: offerSlug } : {}),
      }),
    });
  } catch {
    // Analytics must never interrupt UI calculation
  }
}

export function CardPrescoring({
  todayIso,
  metrikaCounterId,
  pageSlug = 'kalkulyator-kreditnoy-karty',
  offers = [],
}: {
  todayIso: string;
  metrikaCounterId: number | null;
  pageSlug?: string;
  offers?: readonly PrescoringOfferDto[];
}) {
  const [input, setInput] = useState<ParsedCardPrescoringInput>({
    ...CARD_PRESCORING_DEFAULTS,
    referenceDate: todayIso,
  });

  // What-if controls for credit card limit & dormant cards on shelf
  const [whatIfLimit, setWhatIfLimit] = useState<number>(CARD_PRESCORING_DEFAULTS.requestedLimitRub);
  const [simulateCloseDormant, setSimulateCloseDormant] = useState<boolean>(false);
  const [whatIfTouched, setWhatIfTouched] = useState<boolean>(false);
  const [manualTab, setManualTab] = useState<'mfo' | 'card' | null>(null);

  const calcSentRef = useRef<boolean>(false);
  const whatIfSentRef = useRef<boolean>(false);
  const greenUpgradeSentRef = useRef<boolean>(false);
  const dualSwitchSentRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);

  const baselineResult = useMemo(
    () => evaluateCardPrescoring({ ...input, referenceDate: todayIso }),
    [input, todayIso],
  );

  const activeInput = useMemo<ParsedCardPrescoringInput>(() => {
    if (!whatIfTouched) return { ...input, referenceDate: todayIso };
    return {
      ...input,
      requestedLimitRub: whatIfLimit,
      dormantCardLimitsRub: simulateCloseDormant ? 0 : input.dormantCardLimitsRub,
      referenceDate: todayIso,
    };
  }, [input, whatIfTouched, whatIfLimit, simulateCloseDormant, todayIso]);

  const dual = useMemo(
    () => evaluateDualPrescoring('credit_card', activeInput),
    [activeInput],
  );

  const activeTab: 'mfo' | 'card' = useMemo(() => {
    if (dual.recommendedProduct === 'none') return 'card';
    if (manualTab === 'card' && dual.cardPresentation.allowOffers) return 'card';
    if (manualTab === 'mfo' && dual.mfoPresentation.allowOffers) return 'mfo';
    return dual.recommendedProduct === 'mfo' ? 'mfo' : 'card';
  }, [dual, manualTab]);

  const selectedOffers = useMemo(
    () => selectDualPrescoringOffers(offers, dual, activeTab),
    [offers, dual, activeTab],
  );

  const fallbackOffers = useMemo(
    () => selectPrescoringFallbackOffers(offers, dual),
    [offers, dual],
  );

  const greenOptimization = useMemo(
    () => findOptimalCardLimitForGreenZone(input, simulateCloseDormant),
    [input, simulateCloseDormant],
  );

  const scheduleCalculationEvent = useCallback(
    (latestResult: CardPrescoringResult) => {
      if (calcSentRef.current) return;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        if (calcSentRef.current) return;
        calcSentRef.current = true;
        postCardPrescoringEvent('score_calculated', latestResult);
        sendMetrikaGoal(metrikaCounterId, 'prescoring_calculated');
      }, 1200);
    },
    [metrikaCounterId],
  );

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const updateInput = useCallback(
    <K extends keyof ParsedCardPrescoringInput>(key: K, value: ParsedCardPrescoringInput[K]) => {
      setInput((prev) => {
        const next = { ...prev, [key]: value };
        const nextEval = evaluateCardPrescoring({ ...next, referenceDate: todayIso });
        scheduleCalculationEvent(nextEval);
        return next;
      });
      setManualTab(null);
      if (key === 'requestedLimitRub' && typeof value === 'number') {
        setWhatIfLimit(clampInt(value, 15_000, 500_000));
        setWhatIfTouched(false);
      }
      if (key === 'dormantCardLimitsRub') {
        setSimulateCloseDormant(false);
        setWhatIfTouched(false);
      }
    },
    [scheduleCalculationEvent, todayIso],
  );

  const handleWhatIfChange = (nextLimit: number, closeDormant: boolean) => {
    setWhatIfLimit(nextLimit);
    setSimulateCloseDormant(closeDormant);
    setWhatIfTouched(true);

    const preview = evaluateCardPrescoring({
      ...input,
      requestedLimitRub: nextLimit,
      dormantCardLimitsRub: closeDormant ? 0 : input.dormantCardLimitsRub,
      referenceDate: todayIso,
    });

    if (!whatIfSentRef.current) {
      whatIfSentRef.current = true;
      postCardPrescoringEvent('whatif_adjusted', preview);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_whatif_used');
    }

    if (
      !greenUpgradeSentRef.current &&
      baselineResult.finalScore < 75 &&
      preview.finalScore >= 75
    ) {
      greenUpgradeSentRef.current = true;
      postCardPrescoringEvent('whatif_upgraded_to_green', preview);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_whatif_green');
    }
  };

  const handleAutoPickLimit = () => {
    if (!greenOptimization) return;
    handleWhatIfChange(greenOptimization.targetValueRub, simulateCloseDormant);
  };

  const handleSelectDualTab = (tab: 'mfo' | 'card') => {
    setManualTab(tab);
    if (tab === 'mfo' && !dualSwitchSentRef.current) {
      dualSwitchSentRef.current = true;
      postCardPrescoringEvent('dual_scale_switched', dual.card);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_dual_switch');
    }
  };

  const handleRouteClick = () => {
    postCardPrescoringEvent('route_clicked', dual.card);
    sendMetrikaGoal(metrikaCounterId, 'prescoring_route_clicked');
  };

  const handleOfferClick = (offerSlug: string) => {
    postCardPrescoringEvent('offer_clicked', dual.card, offerSlug);
    sendMetrikaGoal(metrikaCounterId, 'prescoring_offer_clicked');
  };

  const currentCard = dual.card;
  const cardPresentation = dual.cardPresentation;
  const theme = getToneClasses(cardPresentation.tone);
  const pdnBarPct = Math.min(100, Math.max(2, Math.round(currentCard.pdnPct)));
  const upgradedToGreen =
    whatIfTouched && baselineResult.finalScore < 75 && currentCard.finalScore >= 75;
  const bothTabsAllowed =
    dual.universalHardStops.length === 0 &&
    dual.mfoPresentation.allowOffers &&
    dual.cardPresentation.allowOffers;

  const canSuggestLimit =
    greenOptimization !== null &&
    currentCard.finalScore < 75 &&
    greenOptimization.targetValueRub < activeInput.requestedLimitRub;

  return (
    <div id="tool" className="mt-6 space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950">
        <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Онлайн-прескоринг кредитной карты без паспорта и БКИ</strong> — учитывает 5% ПДН
          по кредитным лимитам и сравнивает шансы банковских карт с онлайн-МФО прямо в браузере.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: Inputs */}
        <section aria-label="Параметры прескоринга кредитной карты" className="min-w-0 space-y-5 lg:col-span-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              1. Желаемый лимит, доход и карты «на полке»
            </h2>

            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="card-limit-range" className={labelClass}>
                    Желаемый кредитный лимит (₽)
                  </label>
                  <span className="text-sm font-bold text-teal-900">
                    {rubFmt.format(input.requestedLimitRub)}
                  </span>
                </div>
                <input
                  id="card-limit-range"
                  type="range"
                  min={15_000}
                  max={500_000}
                  step={5_000}
                  value={input.requestedLimitRub}
                  onChange={(e) => updateInput('requestedLimitRub', Number(e.target.value))}
                  className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {LIMIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateInput('requestedLimitRub', preset)}
                      className={`min-h-11 rounded-lg border px-2.5 text-xs font-semibold transition ${
                        input.requestedLimitRub === preset
                          ? 'border-teal-800 bg-teal-800 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600'
                      }`}
                    >
                      {rubFmt.format(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className={labelClass}>
                  Доход «на руки» в месяц (₽)
                  <input
                    type="number"
                    min={0}
                    max={1_000_000}
                    step={1_000}
                    className={inputClass}
                    value={input.monthlyIncomeRub}
                    onChange={(e) =>
                      updateInput(
                        'monthlyIncomeRub',
                        clampInt(Number(e.target.value) || 0, 0, 1_000_000),
                      )
                    }
                  />
                </label>

                <label className={labelClass}>
                  Текущие платежи по кредитам (₽/мес)
                  <input
                    type="number"
                    min={0}
                    max={1_000_000}
                    step={1_000}
                    className={inputClass}
                    value={input.monthlyPaymentsRub}
                    onChange={(e) =>
                      updateInput(
                        'monthlyPaymentsRub',
                        clampInt(Number(e.target.value) || 0, 0, 1_000_000),
                      )
                    }
                  />
                </label>
              </div>

              <label className={labelClass}>
                Сумма лимитов по неиспользуемым («пустым») кредиткам (₽)
                <input
                  type="number"
                  min={0}
                  max={5_000_000}
                  step={10_000}
                  className={inputClass}
                  value={input.dormantCardLimitsRub}
                  onChange={(e) =>
                    updateInput(
                      'dormantCardLimitsRub',
                      clampInt(Number(e.target.value) || 0, 0, 5_000_000),
                    )
                  }
                />
                <span className="mt-1 block text-[11px] font-normal text-slate-500">
                  По методике ЦБ РФ банки обязаны включать 5% от лимита даже «пустой» карты в ваш ПДН.
                </span>
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              2. Профиль, кредитная история и МФО
            </h2>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className={labelClass}>
                Гражданство
                <select
                  className={inputClass}
                  value={input.citizenship}
                  onChange={(e) =>
                    updateInput('citizenship', e.target.value as ParsedCardPrescoringInput['citizenship'])
                  }
                >
                  <option value="rf">Гражданин РФ</option>
                  <option value="cis">Гражданин СНГ (патент / ВНЖ)</option>
                  <option value="other">Другое гражданство</option>
                </select>
              </label>

              <label className={labelClass}>
                Занятость
                <select
                  className={inputClass}
                  value={input.employment}
                  onChange={(e) =>
                    updateInput('employment', e.target.value as ParsedCardPrescoringInput['employment'])
                  }
                >
                  <option value="official">Официальная работа</option>
                  <option value="pension">Пенсия</option>
                  <option value="self_employed">Самозанятый / ИП</option>
                  <option value="unofficial">Неофициальный доход</option>
                  <option value="none">Нет регулярного дохода</option>
                </select>
              </label>

              <label className={`${labelClass} sm:col-span-2`}>
                Кредитная история
                <select
                  className={inputClass}
                  value={input.creditHistory}
                  onChange={(e) =>
                    updateInput(
                      'creditHistory',
                      e.target.value as ParsedCardPrescoringInput['creditHistory'],
                    )
                  }
                >
                  <option value="good">Хорошая — без просрочек</option>
                  <option value="clean">Чистая — кредитов ещё не было</option>
                  <option value="past_overdue">Были просрочки в прошлом, закрыты</option>
                  <option value="open_lt30">Открытая просрочка до 30 дней</option>
                  <option value="open_gt30">Открытая просрочка более 30 дней</option>
                </select>
              </label>

              <label className={labelClass}>
                Статус ФССП
                <select
                  className={inputClass}
                  value={input.fsspStatus}
                  onChange={(e) =>
                    updateInput('fsspStatus', e.target.value as ParsedCardPrescoringInput['fsspStatus'])
                  }
                >
                  <option value="none">Нет долгов ФССП</option>
                  <option value="small">Мелкие штрафы без ареста</option>
                  <option value="arrest">Арест счетов / крупные ИП</option>
                </select>
              </label>

              <label className={labelClass}>
                Открытые займы в МФО
                <select
                  className={inputClass}
                  value={String(input.activeMfoCount)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    updateInput('activeMfoCount', n === 0 ? 0 : n === 1 ? 1 : 2);
                  }}
                >
                  <option value="0">Нет (0 займов)</option>
                  <option value="1">1 активный займ МФО</option>
                  <option value="2">2 и более займов МФО</option>
                </select>
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              3. Универсальные проверки ЦБ РФ
            </h2>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {[
                { key: 'age18Plus' as const, label: 'Мне уже есть 18 лет', warn: false },
                { key: 'hasGosuslugi' as const, label: 'Есть подтверждённые Госуслуги', warn: false },
                { key: 'selfBan' as const, label: 'Включён самозапрет на кредиты', warn: true },
                { key: 'fz161Block' as const, label: 'Есть блок по базе ЦБ 161-ФЗ', warn: true },
                { key: 'activeBankruptcy' as const, label: 'Идёт процедура банкротства', warn: true },
              ].map((item) => {
                const checked = input[item.key];
                const isAlert = item.warn ? checked : !checked;
                return (
                  <label
                    key={item.key}
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      isAlert
                        ? 'border-amber-300 bg-amber-50/70 text-amber-950'
                        : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => updateInput(item.key, e.target.checked)}
                      className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-800"
                    />
                    <span>{item.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN */}
        <section
          aria-label="Результат прескоринга кредитной карты"
          aria-live="polite"
          className="min-w-0 space-y-5 lg:sticky lg:top-6 lg:col-span-6"
        >
          <DualScaleComparisonSection
            evaluation={dual}
            activeTab={activeTab}
            onSelectTab={handleSelectDualTab}
          />

          {/* Detailed Bank Card Readiness */}
          <div className={`rounded-2xl border p-5 shadow-xs transition-colors duration-300 ${theme.box}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wide opacity-80">
                  Детализация по кредитным картам банков
                </span>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${theme.badge}`}>
                {cardPresentation.probabilityRangeLabel}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className="text-3xl font-bold tracking-tight">
                {currentCard.finalScore}{' '}
                <span className="text-base font-medium opacity-70">/ 100</span>
              </p>
              <p className="text-sm font-semibold">{cardPresentation.headline}</p>
            </div>
            <p className="mt-1 text-xs leading-relaxed opacity-90">{cardPresentation.subtitle}</p>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${theme.bar}`}
                style={{ width: `${Math.max(4, currentCard.finalScore)}%` }}
              />
            </div>

            {whatIfTouched && (
              <WhatIfLiftBanner
                baselineScore={baselineResult.finalScore}
                currentScore={currentCard.finalScore}
                baselinePdn={baselineResult.pdnPct}
                currentPdn={currentCard.pdnPct}
                upgradedToGreen={upgradedToGreen}
              />
            )}

            {/* Bank PDN bar */}
            <div className="mt-4 rounded-xl border border-black/10 bg-white/85 p-3.5 text-slate-900">
              <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
                <span className="font-semibold text-slate-700">
                  Банковский ПДН (5% от лимитов)
                </span>
                <span
                  className={`font-bold ${
                    currentCard.pdnZone === 'safe'
                      ? 'text-emerald-800'
                      : currentCard.pdnZone === 'elevated'
                        ? 'text-amber-800'
                        : 'text-rose-800'
                  }`}
                >
                  {currentCard.pdnPct}%
                </span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${
                    currentCard.pdnZone === 'safe'
                      ? 'bg-emerald-600'
                      : currentCard.pdnZone === 'elevated'
                        ? 'bg-amber-500'
                        : 'bg-rose-600'
                  }`}
                  style={{ width: `${pdnBarPct}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-600">
                Вклад нового лимита: {rubFmt.format(currentCard.newCardMonthlyLoadRub)}/мес ·
                Вклад «пустых» карт: {rubFmt.format(currentCard.dormantCardMonthlyLoadRub)}/мес.
              </p>
            </div>
          </div>

          {/* What-if Simulator for Bank Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <SlidersHorizontal className="h-4 w-4 text-teal-800" aria-hidden="true" />
              Подберите комфортные параметры — смотрите, как растут шансы
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Попробуйте уменьшить запрашиваемый лимит или смоделировать закрытие неиспользуемых
              кредитных карт на полке.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <label htmlFor="card-whatif-limit">Лимит What-if</label>
                  <span className="text-teal-900">{rubFmt.format(whatIfLimit)}</span>
                </div>
                <input
                  id="card-whatif-limit"
                  type="range"
                  min={15_000}
                  max={500_000}
                  step={5_000}
                  value={whatIfLimit}
                  onChange={(e) => handleWhatIfChange(Number(e.target.value), simulateCloseDormant)}
                  className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
                />
              </div>

              {input.dormantCardLimitsRub > 0 && (
                <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs font-medium text-sky-950">
                  <input
                    type="checkbox"
                    checked={simulateCloseDormant}
                    onChange={(e) => handleWhatIfChange(whatIfLimit, e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-800"
                  />
                  <span>
                    Смоделировать закрытие пустых карт на полке (−
                    {rubFmt.format(Math.round(input.dormantCardLimitsRub * 0.05))}/мес из ПДН)
                  </span>
                </label>
              )}

              {canSuggestLimit && greenOptimization && (
                <button
                  type="button"
                  onClick={handleAutoPickLimit}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Подобрать комфортный лимит ({rubFmt.format(greenOptimization.targetValueRub)})
                </button>
              )}
            </div>
          </div>

          {/* Positives & Negatives */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                Сильные стороны
              </h3>
              <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                {currentCard.positives.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="text-emerald-700" aria-hidden="true">+</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-950">
                {currentCard.stopFactors.length > 0 ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                )}
                Что снизило оценку
              </h3>
              {currentCard.negatives.length > 0 ? (
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                  {currentCard.negatives.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-rose-700" aria-hidden="true">−</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-emerald-800">
                  Критичных факторов риска для банковской карты не выявлено.
                </p>
              )}
            </div>
          </div>

          <DualOfferShowcaseSection
            selectedOffers={selectedOffers}
            activeTab={activeTab}
            bothTabsAllowed={bothTabsAllowed}
            onSelectTab={handleSelectDualTab}
            pageSlug={pageSlug}
            metrikaCounterId={metrikaCounterId}
            paramsSummary={
              activeTab === 'mfo'
                ? `онлайн-МФО · ${rubFmt.format(dual.mfoInput.requestedAmountRub)} на 14 дн.`
                : `кредитные карты · лимит ${rubFmt.format(activeInput.requestedLimitRub)}`
            }
            onOfferClick={handleOfferClick}
          />

          <PrescoringFallbackSection
            fallback={fallbackOffers}
            pageSlug={pageSlug}
            metrikaCounterId={metrikaCounterId}
            onOfferClick={handleOfferClick}
          />

          <SmartRoutingLinksCard
            isBlocked={dual.recommendedProduct === 'none'}
            title={currentCard.recommendedRouteTitle}
            summary={currentCard.recommendedRouteSummary}
            links={currentCard.recommendedLinks}
            onLinkClick={handleRouteClick}
          />
        </section>
      </div>

      <ExpandedPrescoringDisclaimer />
    </div>
  );
}
