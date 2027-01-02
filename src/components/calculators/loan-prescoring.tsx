'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gauge,
  Info,
  LockKeyhole,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  evaluateDualPrescoring,
  findOptimalMfoAmountForGreenZone,
  selectDualPrescoringOffers,
  selectPrescoringFallbackOffers,
} from '@/lib/calculators/dual-prescoring';
import {
  evaluateLoanPrescoring,
  PRESCORING_DEFAULTS,
  type ParsedPrescoringInput,
  type PrescoringResult,
} from '@/lib/calculators/loan-prescoring';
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

const AMOUNT_PRESETS = [10_000, 15_000, 30_000, 50_000] as const;
const TERM_PRESETS = [14, 21, 30, 90] as const;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function postPrescoringEvent(
  eventType: PrescoringEventType,
  result: PrescoringResult,
  offerSlug?: string | null,
) {
  try {
    void fetch('/api/tools/prescoring-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        page_path: '/kalkulyator/podbor-zaima',
        event_type: eventType,
        score_band: result.band,
        route_code: result.recommendedRoute,
        stop_factor_code: result.primaryStopFactorCode,
        ...(eventType === 'offer_clicked' && offerSlug ? { offer_slug: offerSlug } : {}),
      }),
    });
  } catch {
    // Analytics errors must never interrupt UI calculation
  }
}

export function LoanPrescoring({
  todayIso,
  metrikaCounterId,
  initialAmountRub,
  initialTermDays,
  offers = [],
}: {
  todayIso: string;
  metrikaCounterId: number | null;
  initialAmountRub?: number;
  initialTermDays?: number;
  offers?: readonly PrescoringOfferDto[];
}) {
  const startAmount = clampInt(
    initialAmountRub ?? PRESCORING_DEFAULTS.requestedAmountRub,
    1_000,
    100_000,
  );
  const startTerm = clampInt(
    initialTermDays ?? PRESCORING_DEFAULTS.termDays,
    5,
    180,
  );

  const [input, setInput] = useState<ParsedPrescoringInput>({
    ...PRESCORING_DEFAULTS,
    requestedAmountRub: startAmount,
    termDays: startTerm,
    referenceDate: todayIso,
  });

  // What-if simulator state (tracks delta relative to baseline profile input)
  const [whatIfAmount, setWhatIfAmount] = useState<number>(Math.min(startAmount, 50_000));
  const [whatIfTerm, setWhatIfTerm] = useState<number>(clampInt(startTerm, 7, 90));
  const [whatIfTouched, setWhatIfTouched] = useState<boolean>(false);
  const [manualTab, setManualTab] = useState<'mfo' | 'card' | null>(null);

  const calcSentRef = useRef<boolean>(false);
  const whatIfSentRef = useRef<boolean>(false);
  const greenUpgradeSentRef = useRef<boolean>(false);
  const dualSwitchSentRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);

  // Baseline evaluation (before what-if optimization)
  const baselineResult = useMemo(
    () => evaluateLoanPrescoring({ ...input, referenceDate: todayIso }),
    [input, todayIso],
  );

  const activeInput = useMemo(
    () =>
      whatIfTouched
        ? { ...input, requestedAmountRub: whatIfAmount, termDays: whatIfTerm }
        : input,
    [input, whatIfTouched, whatIfAmount, whatIfTerm],
  );

  // Parallel dual-scale evaluation (MFO vs Bank Credit Cards)
  const dual = useMemo(
    () => evaluateDualPrescoring('podbor_zaima', { ...activeInput, referenceDate: todayIso }),
    [activeInput, todayIso],
  );

  const activeTab: 'mfo' | 'card' = useMemo(() => {
    if (dual.recommendedProduct === 'none') return 'mfo';
    if (manualTab === 'mfo' && dual.mfoPresentation.allowOffers) return 'mfo';
    if (manualTab === 'card' && dual.cardPresentation.allowOffers) return 'card';
    return dual.recommendedProduct === 'card' ? 'card' : 'mfo';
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
    () => findOptimalMfoAmountForGreenZone(input, todayIso),
    [input, todayIso],
  );

  const scheduleCalculationEvent = useCallback(
    (latestResult: PrescoringResult) => {
      if (calcSentRef.current) return;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        if (calcSentRef.current) return;
        calcSentRef.current = true;
        postPrescoringEvent('score_calculated', latestResult);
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
    <K extends keyof ParsedPrescoringInput>(key: K, value: ParsedPrescoringInput[K]) => {
      setInput((prev) => {
        const next = { ...prev, [key]: value };
        const nextEval = evaluateLoanPrescoring({ ...next, referenceDate: todayIso });
        scheduleCalculationEvent(nextEval);
        return next;
      });
      setManualTab(null);
      if (key === 'requestedAmountRub' && typeof value === 'number') {
        setWhatIfAmount(clampInt(value, 1_000, 50_000));
        setWhatIfTouched(false);
      }
      if (key === 'termDays' && typeof value === 'number') {
        setWhatIfTerm(clampInt(value, 7, 90));
        setWhatIfTouched(false);
      }
    },
    [scheduleCalculationEvent, todayIso],
  );

  const handleWhatIfChange = (nextAmount: number, nextTerm: number) => {
    setWhatIfAmount(nextAmount);
    setWhatIfTerm(nextTerm);
    setWhatIfTouched(true);

    const preview = evaluateLoanPrescoring({
      ...input,
      requestedAmountRub: nextAmount,
      termDays: nextTerm,
      referenceDate: todayIso,
    });

    if (!whatIfSentRef.current) {
      whatIfSentRef.current = true;
      postPrescoringEvent('whatif_adjusted', preview);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_whatif_used');
    }

    if (
      !greenUpgradeSentRef.current &&
      baselineResult.finalScore < 75 &&
      preview.finalScore >= 75
    ) {
      greenUpgradeSentRef.current = true;
      postPrescoringEvent('whatif_upgraded_to_green', preview);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_whatif_green');
    }
  };

  const handleAutoPickGreen = () => {
    if (!greenOptimization) return;
    handleWhatIfChange(greenOptimization.targetValueRub, whatIfTerm);
  };

  const applyWhatIfToMain = () => {
    setInput((prev) => ({
      ...prev,
      requestedAmountRub: whatIfAmount,
      termDays: whatIfTerm,
    }));
    setWhatIfTouched(false);
  };

  const handleSelectDualTab = (tab: 'mfo' | 'card') => {
    setManualTab(tab);
    if (tab === 'card' && !dualSwitchSentRef.current) {
      dualSwitchSentRef.current = true;
      postPrescoringEvent('dual_scale_switched', dual.mfo);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_dual_switch');
    }
  };

  const handleRouteClick = () => {
    postPrescoringEvent('route_clicked', dual.mfo);
    sendMetrikaGoal(metrikaCounterId, 'prescoring_route_clicked');
  };

  const handleOfferClick = (offerSlug: string) => {
    postPrescoringEvent('offer_clicked', dual.mfo, offerSlug);
    sendMetrikaGoal(metrikaCounterId, 'prescoring_offer_clicked');
  };

  const handleExplicitRecalc = () => {
    if (!calcSentRef.current) {
      calcSentRef.current = true;
      postPrescoringEvent('score_calculated', dual.mfo);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_calculated');
    }
  };

  const currentMfo = dual.mfo;
  const mfoPresentation = dual.mfoPresentation;
  const theme = getToneClasses(mfoPresentation.tone);
  const pdnBarPct = Math.min(100, Math.max(2, Math.round(currentMfo.pdnPct)));
  const upgradedToGreen =
    whatIfTouched && baselineResult.finalScore < 75 && currentMfo.finalScore >= 75;
  const bothTabsAllowed =
    dual.universalHardStops.length === 0 &&
    dual.mfoPresentation.allowOffers &&
    dual.cardPresentation.allowOffers;

  const canSuggestGreenButton =
    greenOptimization !== null &&
    currentMfo.finalScore < 75 &&
    greenOptimization.targetValueRub < activeInput.requestedAmountRub;

  return (
    <div id="tool" className="mt-6 space-y-6">
      {/* Privacy banner */}
      <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-sm text-emerald-950">
        <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Без ФИО, паспорта и запросов в БКИ</strong> — расчёт выполняется локально в вашем
          браузере и не влияет на кредитную историю.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN: 3 compact input blocks */}
        <section aria-label="Параметры прескоринга" className="min-w-0 space-y-5 lg:col-span-6">
          {/* Block 1 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              1. Сумма, срок и долговая нагрузка (ПДН)
            </h2>

            <div className="mt-4 space-y-4">
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="prescore-amount" className={labelClass}>
                    Желаемая сумма (₽)
                  </label>
                  <span className="text-sm font-bold text-teal-900">
                    {rubFmt.format(input.requestedAmountRub)}
                  </span>
                </div>
                <input
                  id="prescore-amount"
                  type="range"
                  min={1_000}
                  max={100_000}
                  step={1_000}
                  value={input.requestedAmountRub}
                  onChange={(e) => updateInput('requestedAmountRub', Number(e.target.value))}
                  className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {AMOUNT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateInput('requestedAmountRub', preset)}
                      className={`min-h-11 rounded-lg border px-2.5 text-xs font-semibold transition ${
                        input.requestedAmountRub === preset
                          ? 'border-teal-800 bg-teal-800 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600'
                      }`}
                    >
                      {rubFmt.format(preset)}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="prescore-term" className={labelClass}>
                    Срок займа (дней)
                  </label>
                  <span className="text-sm font-bold text-teal-900">{input.termDays} дн.</span>
                </div>
                <input
                  id="prescore-term"
                  type="range"
                  min={5}
                  max={180}
                  step={1}
                  value={input.termDays}
                  onChange={(e) => updateInput('termDays', Number(e.target.value))}
                  className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {TERM_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateInput('termDays', preset)}
                      className={`min-h-11 rounded-lg border px-3 text-xs font-semibold transition ${
                        input.termDays === preset
                          ? 'border-teal-800 bg-teal-800 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-600'
                      }`}
                    >
                      {preset} дн.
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
                  Текущие платежи по кредитам/займам (₽/мес)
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
            </div>
          </div>

          {/* Block 2 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              2. Кредитный профиль и статус ФССП
            </h2>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className={labelClass}>
                Гражданство
                <select
                  className={inputClass}
                  value={input.citizenship}
                  onChange={(e) =>
                    updateInput('citizenship', e.target.value as ParsedPrescoringInput['citizenship'])
                  }
                >
                  <option value="rf">Гражданин РФ</option>
                  <option value="cis">Гражданин СНГ (патент / ВНЖ / РВП)</option>
                  <option value="other">Другое гражданство</option>
                </select>
              </label>

              <label className={labelClass}>
                Занятость / источник дохода
                <select
                  className={inputClass}
                  value={input.employment}
                  onChange={(e) =>
                    updateInput('employment', e.target.value as ParsedPrescoringInput['employment'])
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
                Кредитная история (по вашей оценке)
                <select
                  className={inputClass}
                  value={input.creditHistory}
                  onChange={(e) =>
                    updateInput(
                      'creditHistory',
                      e.target.value as ParsedPrescoringInput['creditHistory'],
                    )
                  }
                >
                  <option value="good">Хорошая — без просрочек</option>
                  <option value="clean">Чистая — раньше кредиты и займы не брал(а)</option>
                  <option value="past_overdue">Были просрочки в прошлом, сейчас всё закрыто</option>
                  <option value="open_lt30">Есть открытая просрочка до 30 дней</option>
                  <option value="open_gt30">Есть открытая просрочка более 30 дней</option>
                </select>
              </label>

              <label className={labelClass}>
                Долги в базе приставов (ФССП)
                <select
                  className={inputClass}
                  value={input.fsspStatus}
                  onChange={(e) =>
                    updateInput('fsspStatus', e.target.value as ParsedPrescoringInput['fsspStatus'])
                  }
                >
                  <option value="none">Нет исполнительных производств</option>
                  <option value="small">Мелкие штрафы / долги без ареста</option>
                  <option value="arrest">Арест счетов или крупные взыскания ФССП</option>
                </select>
              </label>

              <label className={labelClass}>
                Активные займы в других МФО
                <select
                  className={inputClass}
                  value={String(input.activeMfoCount)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    updateInput('activeMfoCount', n === 0 ? 0 : n === 1 ? 1 : 2);
                  }}
                >
                  <option value="0">Нет (0 займов)</option>
                  <option value="1">1 открытый заём</option>
                  <option value="2">2 и более открытых займов</option>
                </select>
              </label>
            </div>
          </div>

          {/* Block 3 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              3. Проверки и ограничения ЦБ РФ (2026–2027)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Жёсткий красный стоп включается только при реальных 100% отказных ограничениях; в
              пограничных случаях система подскажет альтернативный продукт.
            </p>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {[
                { key: 'age18Plus' as const, label: 'Мне уже есть 18 лет', warn: false },
                { key: 'hasGosuslugi' as const, label: 'Есть подтверждённые Госуслуги', warn: false },
                { key: 'hasPersonalCard' as const, label: 'Есть именная карта банка РФ', warn: false },
                { key: 'hasEbs' as const, label: 'Сдана биометрия в ЕБС', warn: false },
                { key: 'selfBan' as const, label: 'Включён самозапрет на кредиты', warn: true },
                { key: 'fz161Block' as const, label: 'Есть блок по базе ЦБ 161-ФЗ', warn: true },
                {
                  key: 'fz545LimitHit' as const,
                  label: 'Уже есть заём ПСК > 100% / пауза 3 дн.',
                  warn: true,
                },
                {
                  key: 'activeBankruptcy' as const,
                  label: 'Идёт процедура банкротства',
                  warn: true,
                },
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

            <button
              type="button"
              onClick={handleExplicitRecalc}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white transition hover:bg-teal-900 sm:hidden"
            >
              Перейти к оценке ↓
            </button>
          </div>
        </section>

        {/* RIGHT COLUMN: Dual Scale + Primary Readiness + What-if Lift + Conditional Offers */}
        <section
          aria-label="Результат прескоринга"
          aria-live="polite"
          className="min-w-0 space-y-5 lg:sticky lg:top-6 lg:col-span-6"
        >
          {/* Parallel Dual Scale: MFO vs Bank Credit Cards */}
          <DualScaleComparisonSection
            evaluation={dual}
            activeTab={activeTab}
            onSelectTab={handleSelectDualTab}
          />

          {/* Detailed Readiness & PDN Card for primary MFO scale */}
          <div className={`rounded-2xl border p-5 shadow-xs transition-colors duration-300 ${theme.box}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wide opacity-80">
                  Детализация по онлайн-МФО
                </span>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${theme.badge}`}>
                {mfoPresentation.probabilityRangeLabel}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className="text-3xl font-bold tracking-tight">
                {currentMfo.finalScore}{' '}
                <span className="text-base font-medium opacity-70">/ 100</span>
              </p>
              <p className="text-sm font-semibold">{mfoPresentation.headline}</p>
            </div>
            <p className="mt-1 text-xs leading-relaxed opacity-90">{mfoPresentation.subtitle}</p>

            {/* Progress bar */}
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${theme.bar}`}
                style={{ width: `${Math.max(4, currentMfo.finalScore)}%` }}
              />
            </div>

            {currentMfo.cap < 100 && (
              <p className="mt-2 text-xs font-medium">
                Базовый скоринг по 7 факторам: {currentMfo.rawScore} / 100 · Потолок ограничений: до{' '}
                <strong>{currentMfo.cap} / 100</strong>.
              </p>
            )}

            {/* Honest What-If Lift Indicator */}
            {whatIfTouched && (
              <WhatIfLiftBanner
                baselineScore={baselineResult.finalScore}
                currentScore={currentMfo.finalScore}
                baselinePdn={baselineResult.pdnPct}
                currentPdn={currentMfo.pdnPct}
                upgradedToGreen={upgradedToGreen}
              />
            )}

            {/* PDN Indicator */}
            <div className="mt-4 rounded-xl border border-black/10 bg-white/85 p-3.5 text-slate-900">
              <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
                <span className="font-semibold text-slate-700">Расчётный ПДН с новым займом</span>
                <span
                  className={`font-bold ${
                    currentMfo.pdnZone === 'safe'
                      ? 'text-emerald-800'
                      : currentMfo.pdnZone === 'elevated'
                        ? 'text-amber-800'
                        : 'text-rose-800'
                  }`}
                >
                  {currentMfo.pdnPct}%
                </span>
              </div>
              <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${
                    currentMfo.pdnZone === 'safe'
                      ? 'bg-emerald-600'
                      : currentMfo.pdnZone === 'elevated'
                        ? 'bg-amber-500'
                        : 'bg-rose-600'
                  }`}
                  style={{ width: `${pdnBarPct}%` }}
                />
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                <span>0%</span>
                <span>Порог ЦБ: 50%</span>
                <span>Высокий риск: 80%+</span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-600">
                Нагрузка по новому займу: ≈ {rubFmt.format(currentMfo.newMonthlyPaymentRub)}/мес.
              </p>
            </div>
          </div>

          {/* Conditional 2-4 Real Offer Cards with Factual Match Badges (STRICTLY 0 on universal stops) */}
          <DualOfferShowcaseSection
            selectedOffers={selectedOffers}
            activeTab={activeTab}
            bothTabsAllowed={bothTabsAllowed}
            onSelectTab={handleSelectDualTab}
            pageSlug="podbor-zaima"
            metrikaCounterId={metrikaCounterId}
            paramsSummary={
              activeTab === 'card'
                ? `кредитные карты · лимит от ${rubFmt.format(dual.cardInput.requestedLimitRub)}`
                : `${rubFmt.format(activeInput.requestedAmountRub)} на ${activeInput.termDays} дн.`
            }
            onOfferClick={handleOfferClick}
          />

          <PrescoringFallbackSection
            fallback={fallbackOffers}
            pageSlug="podbor-zaima"
            metrikaCounterId={metrikaCounterId}
            onOfferClick={handleOfferClick}
          />

          {/* Interactive What-if Simulator with Green-Zone Lift */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <SlidersHorizontal className="h-4 w-4 text-teal-800" aria-hidden="true" />
                Подберите комфортные параметры — смотрите, как растут шансы
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Сдвиньте сумму или срок, чтобы увидеть живой прирост балла и снижение ПДН. Подборка
              предложений выше перефильтруется автоматически.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <label htmlFor="whatif-amount">Сумма What-if</label>
                  <span className="text-teal-900">{rubFmt.format(whatIfAmount)}</span>
                </div>
                <input
                  id="whatif-amount"
                  type="range"
                  min={1_000}
                  max={50_000}
                  step={1_000}
                  value={whatIfAmount}
                  onChange={(e) => handleWhatIfChange(Number(e.target.value), whatIfTerm)}
                  className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <label htmlFor="whatif-term">Срок What-if</label>
                  <span className="text-teal-900">{whatIfTerm} дн.</span>
                </div>
                <input
                  id="whatif-term"
                  type="range"
                  min={7}
                  max={90}
                  step={1}
                  value={whatIfTerm}
                  onChange={(e) => handleWhatIfChange(whatIfAmount, Number(e.target.value))}
                  className="mt-2 h-2 w-full cursor-pointer accent-teal-800"
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {canSuggestGreenButton && greenOptimization && (
                <button
                  type="button"
                  onClick={handleAutoPickGreen}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {greenOptimization.foundGreen
                    ? `Подобрать сумму для зелёной зоны (${rubFmt.format(greenOptimization.targetValueRub)})`
                    : `Подобрать сумму под ПДН < 50% (${rubFmt.format(greenOptimization.targetValueRub)})`}
                </button>
              )}

              {whatIfTouched && (
                <button
                  type="button"
                  onClick={applyWhatIfToMain}
                  className="min-h-11 rounded-xl border border-teal-700 bg-white px-3 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                >
                  Зафиксировать в анкете
                </button>
              )}
            </div>
          </div>

          {/* Warnings */}
          {currentMfo.warnings.length > 0 && (
            <div className="space-y-2">
              {currentMfo.warnings.map((w) => (
                <div
                  key={w.code}
                  className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-amber-950"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">{w.title}</p>
                    <p className="mt-0.5 opacity-90">{w.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Positives & Negatives */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                Что помогло
              </h3>
              {currentMfo.positives.length > 0 ? (
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                  {currentMfo.positives.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-emerald-700" aria-hidden="true">+</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  Выраженных позитивных факторов пока не отмечено.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-950">
                {currentMfo.hasHardStop ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                )}
                Что снизило оценку
              </h3>
              {currentMfo.negatives.length > 0 ? (
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                  {currentMfo.negatives.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-rose-700" aria-hidden="true">−</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-emerald-800">
                  Серьёзных стоп-факторов и перегрузки ПДН не выявлено.
                </p>
              )}
            </div>
          </div>

          {/* Smart Routing Links */}
          <SmartRoutingLinksCard
            isBlocked={dual.recommendedProduct === 'none'}
            title={currentMfo.recommendedRouteTitle}
            summary={currentMfo.recommendedRouteSummary}
            links={currentMfo.recommendedLinks}
            onLinkClick={handleRouteClick}
          />
        </section>
      </div>

      <ExpandedPrescoringDisclaimer />
    </div>
  );
}
