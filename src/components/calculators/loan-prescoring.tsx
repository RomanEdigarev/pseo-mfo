'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Gauge,
  Info,
  LockKeyhole,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import {
  evaluateLoanPrescoring,
  PRESCORING_DEFAULTS,
  type ParsedPrescoringInput,
  type PrescoringBand,
  type PrescoringResult,
} from '@/lib/calculators/loan-prescoring';
import type { PrescoringEventType } from '@/lib/calculators/prescoring-events';
import {
  selectPrescoringOffers,
  type PrescoringOfferDto,
} from '@/lib/calculators/prescoring-offers';
import { OfferCard } from '@/components/offer-card';
import { sendMetrikaGoal } from '@/lib/metrika';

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

function getBandTheme(band: PrescoringBand) {
  switch (band) {
    case 'high':
      return {
        card: 'border-emerald-300 bg-emerald-50/80 text-emerald-950',
        badge: 'bg-emerald-700 text-white',
        bar: 'bg-emerald-600',
      };
    case 'medium':
      return {
        card: 'border-teal-300 bg-teal-50/80 text-teal-950',
        badge: 'bg-teal-700 text-white',
        bar: 'bg-teal-600',
      };
    case 'low':
      return {
        card: 'border-amber-300 bg-amber-50/80 text-amber-950',
        badge: 'bg-amber-700 text-white',
        bar: 'bg-amber-600',
      };
    case 'critical':
      return {
        card: 'border-red-300 bg-red-50/80 text-red-950',
        badge: 'bg-red-700 text-white',
        bar: 'bg-red-600',
      };
  }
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

  // Independent what-if controls inside the result card
  const [whatIfAmount, setWhatIfAmount] = useState<number>(Math.min(startAmount, 50_000));
  const [whatIfTerm, setWhatIfTerm] = useState<number>(clampInt(startTerm, 7, 90));
  const [whatIfTouched, setWhatIfTouched] = useState<boolean>(false);

  const calcSentRef = useRef<boolean>(false);
  const whatIfSentRef = useRef<boolean>(false);
  const debounceTimerRef = useRef<number | null>(null);

  const result = useMemo(
    () => evaluateLoanPrescoring({ ...input, referenceDate: todayIso }),
    [input, todayIso],
  );

  const whatIfResult = useMemo(
    () =>
      evaluateLoanPrescoring({
        ...input,
        requestedAmountRub: whatIfAmount,
        termDays: whatIfTerm,
        referenceDate: todayIso,
      }),
    [input, whatIfAmount, whatIfTerm, todayIso],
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

    if (!whatIfSentRef.current) {
      whatIfSentRef.current = true;
      const preview = evaluateLoanPrescoring({
        ...input,
        requestedAmountRub: nextAmount,
        termDays: nextTerm,
        referenceDate: todayIso,
      });
      postPrescoringEvent('whatif_adjusted', preview);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_whatif_used');
    }
  };

  const applyWhatIfToMain = () => {
    setInput((prev) => ({
      ...prev,
      requestedAmountRub: whatIfAmount,
      termDays: whatIfTerm,
    }));
    setWhatIfTouched(false);
  };

  const activeInput = useMemo(
    () =>
      whatIfTouched
        ? { ...input, requestedAmountRub: whatIfAmount, termDays: whatIfTerm }
        : input,
    [input, whatIfTouched, whatIfAmount, whatIfTerm],
  );
  const activeResult = whatIfTouched ? whatIfResult : result;

  const selectedOffers = useMemo(
    () => selectPrescoringOffers(offers, activeInput, activeResult),
    [offers, activeInput, activeResult],
  );

  const handleRouteClick = () => {
    postPrescoringEvent('route_clicked', activeResult);
    sendMetrikaGoal(metrikaCounterId, 'prescoring_route_clicked');
  };

  const handleOfferClick = (offerSlug: string) => {
    postPrescoringEvent('offer_clicked', activeResult, offerSlug);
    sendMetrikaGoal(metrikaCounterId, 'prescoring_offer_clicked');
  };

  const handleExplicitRecalc = () => {
    if (!calcSentRef.current) {
      calcSentRef.current = true;
      postPrescoringEvent('score_calculated', result);
      sendMetrikaGoal(metrikaCounterId, 'prescoring_calculated');
    }
  };

  const theme = getBandTheme(result.band);
  const pdnBarPct = Math.min(100, Math.max(2, Math.round(result.pdnPct)));
  const scoreDelta = whatIfResult.finalScore - result.finalScore;
  const pdnDelta = Math.round((whatIfResult.pdnPct - result.pdnPct) * 10) / 10;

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
        <section
          aria-label="Параметры прескоринга"
          className="min-w-0 space-y-5 lg:col-span-6"
        >
          {/* Block 1: Amount, Term, Income, Current Payments */}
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

          {/* Block 2: Profile */}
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

          {/* Block 3: 2026-2027 regulatory & stop-factor toggles */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              3. Проверки и ограничения ЦБ РФ (2026–2027)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Отметьте, какие факторы относятся к вашей ситуации — они формируют верхний потолок
              вероятности до скоринга.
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

        {/* RIGHT COLUMN: Live Result Card + What-if + Smart Routing */}
        <section
          aria-label="Результат прескоринга"
          aria-live="polite"
          className="min-w-0 space-y-5 lg:sticky lg:top-6 lg:col-span-6"
        >
          {/* Main Score Card */}
          <div className={`rounded-2xl border p-5 shadow-xs ${theme.card}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wide opacity-80">
                  Индекс готовности профиля
                </span>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${theme.badge}`}>
                {result.bandLabel}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <p className="text-4xl font-bold tracking-tight">
                {result.finalScore} <span className="text-lg font-medium opacity-70">/ 100</span>
              </p>
              <p className="text-sm font-semibold">
                Ориентир вероятности: <span>{result.probabilityRangeLabel}</span>
              </p>
            </div>

            {/* Score bar */}
            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/80">
              <div
                className={`h-full rounded-full transition-all duration-300 ${theme.bar}`}
                style={{ width: `${Math.max(4, result.finalScore)}%` }}
              />
            </div>

            {result.cap < 100 && (
              <p className="mt-2 text-xs font-medium">
                Базовый скоринг по 7 факторам: {result.rawScore} / 100 · Ограничено потолком до{' '}
                <strong>{result.cap} / 100</strong> из-за стоп-факторов или регуляторных правил.
              </p>
            )}

            {/* PDN Indicator with CBR Thresholds */}
            <div className="mt-4 rounded-xl border border-black/10 bg-white/85 p-3.5 text-slate-900">
              <div className="flex flex-wrap items-baseline justify-between gap-1 text-xs">
                <span className="font-semibold text-slate-700">
                  Расчётный ПДН с новым займом
                </span>
                <span
                  className={`font-bold ${
                    result.pdnZone === 'safe'
                      ? 'text-emerald-800'
                      : result.pdnZone === 'elevated'
                        ? 'text-amber-800'
                        : 'text-red-800'
                  }`}
                >
                  {result.pdnPct}%
                </span>
              </div>
              <div className="relative mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${
                    result.pdnZone === 'safe'
                      ? 'bg-emerald-600'
                      : result.pdnZone === 'elevated'
                        ? 'bg-amber-500'
                        : 'bg-red-600'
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
                Расчётная нагрузка по новому займу: ≈ {rubFmt.format(result.newMonthlyPaymentRub)}/мес.
              </p>
            </div>

            {/* Mandatory short disclaimer directly under score */}
            <p className="mt-4 rounded-xl border border-black/10 bg-white/75 p-3 text-xs leading-relaxed text-slate-700">
              Ориентировочная оценка рассчитана автоматически в вашем браузере по открытым правилам
              ЦБ РФ (ПДН, 545-ФЗ, ЕБС) и типовым критериям рынка. Реальную вероятность одобрения и
              итоговые условия оценивает исключительно сама МФО, МКК или банк после проверки
              кредитной истории в БКИ и внутреннего скоринга.
            </p>
          </div>

          {/* Interactive What-if Sliders */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-teal-800" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                What-if: как повысить шансы прямо сейчас
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Попробуйте уменьшить сумму или скорректировать срок — посмотрите, как изменятся ПДН и
              итоговый балл без повторного заполнения анкеты.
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

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900">
                  Прогноз What-if: {whatIfResult.finalScore} / 100 ({whatIfResult.bandLabel},{' '}
                  {whatIfResult.probabilityRangeLabel})
                  {scoreDelta !== 0 && (
                    <span
                      className={`ml-1.5 font-bold ${
                        scoreDelta > 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      ({scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta} б.)
                    </span>
                  )}
                </p>
                <p className="text-slate-600">
                  ПДН: {whatIfResult.pdnPct}%
                  {pdnDelta !== 0 && (
                    <span className={pdnDelta < 0 ? 'ml-1 text-emerald-700' : 'ml-1 text-amber-800'}>
                      ({pdnDelta > 0 ? `+${pdnDelta}` : pdnDelta} п.п.)
                    </span>
                  )}
                </p>
              </div>
              {whatIfTouched && (
                <button
                  type="button"
                  onClick={applyWhatIfToMain}
                  className="min-h-11 rounded-lg border border-teal-700 bg-white px-3 text-xs font-semibold text-teal-900 hover:bg-teal-50"
                >
                  Применить к расчёту
                </button>
              )}
            </div>
          </div>

          {/* Warnings & Stop-factors */}
          {result.warnings.length > 0 && (
            <div className="space-y-2">
              {result.warnings.map((w) => (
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
              {result.positives.length > 0 ? (
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                  {result.positives.map((item) => (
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
                {result.hasHardStop ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                )}
                Что снизило оценку
              </h3>
              {result.negatives.length > 0 ? (
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                  {result.negatives.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="text-red-700" aria-hidden="true">−</span>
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

          {/* Conditional Real Offer Cards (STRICTLY 0 cards when hard stop-factors active) */}
          {selectedOffers.length > 0 && (
            <section
              aria-labelledby="prescoring-offers-heading"
              data-prescoring-offers
              className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5"
            >
              <div>
                <h2 id="prescoring-offers-heading" className="text-base font-semibold text-slate-900">
                  Подходящие предложения по вашим параметрам
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Подборка сформирована автоматически по введённым параметрам (
                  {rubFmt.format(activeInput.requestedAmountRub)} на {activeInput.termDays} дн.).
                  Итоговое решение и условия определяет кредитор после собственной проверки.
                </p>
              </div>
              <div className="space-y-3">
                {selectedOffers.map((item) => (
                  <OfferCard
                    key={item.offer.id}
                    offer={item.offer}
                    pageSlug="podbor-zaima"
                    calcSegment={item.placement}
                    position={item.position}
                    zeroPercentApplied={item.zeroPercentApplied}
                    metrikaCounterId={metrikaCounterId}
                    compactOnMobile
                    application={{
                      onActivate: () => handleOfferClick(item.offer.slug),
                    }}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Smart Routing Block */}
          <div className="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-teal-950">
              <TrendingUp className="h-5 w-5 shrink-0 text-teal-800" aria-hidden="true" />
              <h2 className="text-base font-semibold">
                {activeResult.offersBlockedByHardStop
                  ? 'Почему подача заявок сейчас приведёт к отказу — полезные шаги'
                  : 'Подходящие варианты и инструменты для вашего профиля'}
              </h2>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-slate-900">
              {activeResult.recommendedRouteTitle}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-700">
              {activeResult.recommendedRouteSummary}
            </p>

            <ul className="mt-3.5 space-y-2.5">
              {activeResult.recommendedLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={handleRouteClick}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-teal-200 bg-white px-4 py-3 text-left transition hover:border-teal-600 hover:bg-teal-50/50"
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
        </section>
      </div>

      {/* Expanded legal disclaimer (38-FZ / 152-FZ) */}
      <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
        Юридический дисклеймер (38-ФЗ / 152-ФЗ): информационный сервис «Опора» не является
        микрофинансовой организацией (МФО/МКК), банком, кредитным брокером или бюро кредитных историй
        (БКИ). Прескоринг носит исключительно справочный и образовательный характер, выполняется
        локально в браузере без сбора и передачи персональных данных и не является обещанием или
        гарантией одобрения займа. Окончательное решение о выдаче, сумме и ПСК принимает конкретный
        кредитор из реестра Банка России после официальной проверки.
      </p>
    </div>
  );
}
