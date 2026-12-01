'use client';

import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { MFO_LEGAL_LIMITS } from '@/lib/finance/mfo-cap';
import { getExpensiveCreditThreshold, scorePreparedMfoOffers, type MfoScoringInput, type MfoScoringResult } from '@/lib/finance/mfo-scoring';
import { moneyInputPattern } from '@/lib/form-values';
import { sendMetrikaGoal } from '@/lib/metrika';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { defaultMfoScoringParams, payoutLabels, type MfoIntentPreset } from '@/lib/mfo/intent';
import { creditHistoryLabels, incomeStabilityLabels, parseMfoScoringForm } from '@/lib/mfo/scoring-form';
import { MfoScoringResultView } from './mfo-scoring-result';

const control = 'ym-disable-keys mt-1.5 min-h-12 w-full min-w-0 rounded-xl border border-slate-400 bg-white px-3 text-base text-slate-900';
const moneyField = { inputMode: 'decimal', pattern: moneyInputPattern, maxLength: 24 } as const;
const countField = { type: 'number', inputMode: 'numeric', min: 0, step: 1 } as const;
const filters = [
  { id: 'zeroPercent', label: '0%' },
  { id: 'sbp', label: 'СБП' },
  { id: 'noCalls', label: 'Без звонков' },
] as const;

function Field({ name, id = name, label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  name: string;
  label: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0">
      <label className="block text-sm font-semibold" htmlFor={id}>{label}</label>
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">{hint}</p>}
      <input className={control} id={id} name={name} aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
    </div>
  );
}

type Calculation = { input: MfoScoringInput; result: MfoScoringResult };

export function MfoScoringForm({ catalog, today, metrikaCounterId, pageSlug = 'podbor-zaima', preset, preview }: {
  catalog: PublicMfoOffer[] | null;
  today: string;
  metrikaCounterId: number | null;
  pageSlug?: string;
  preset?: MfoIntentPreset;
  preview?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [applicationDate, setApplicationDate] = useState(today);
  const [zeroPercent, setZeroPercent] = useState(Boolean(preset?.zeroPercentOnly));
  const [error, setError] = useState('');
  const [hasCompleted, setHasCompleted] = useState(false);
  const [calculation, setCalculation] = useState<Calculation | null>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const focusResult = useRef(false);
  const goalSent = useRef(false);
  const expensiveThreshold = getExpensiveCreditThreshold(applicationDate || today);
  const promoOffers = catalog?.filter((offer) => offer.firstLoanPromotion) ?? [];
  const { amountRub, termDays } = preset ?? defaultMfoScoringParams;
  const fixedFilters = {
    zeroPercent: Boolean(preset?.zeroPercentOnly),
    sbp: preset?.payoutMethod === 'sbp',
    noCalls: Boolean(preset?.noPhoneCallsOnly),
  };
  const showPreview = Boolean(preview && !calculation);
  const rightColumn = 'min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1';
  const showPresetLabels = preset && (preset.payoutMethod && preset.payoutMethod !== 'sbp' ||
    preset.roundTheClockOnly || preset.badCreditOk || preset.minAmountRub || preset.maxAmountRub);
  const promoEligibility = (
    <div hidden={!zeroPercent} className={`rounded-xl bg-teal-50 p-3 text-sm text-teal-950 ${preset ? '' : 'mt-3'}`}>
      {promoOffers.length > 0 ? (
        <fieldset className="min-w-0">
          <legend className="font-semibold">У каких МФО вы берёте заём впервые?</legend>
          <p className="mt-1">Отметьте подходящие МФО. Акция действует в пределах указанных ими суммы и срока.</p>
          {promoOffers.map(({ id, title }) => (
            <label key={id} className="flex min-h-11 cursor-pointer items-center gap-2">
              <input type="checkbox" name="firstLoanOffer" value={id} className="ym-disable-keys size-4 shrink-0 accent-teal-800" />
              {title}
            </label>
          ))}
        </fieldset>
      ) : <p>Сейчас в каталоге нет предложений с подтверждёнными условиями первого займа под 0%.</p>}
    </div>
  );

  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (calculation && focusResult.current) {
      resultHeading.current?.focus();
      focusResult.current = false;
    }
  }, [calculation]);

  function calculate(event: FormEvent<HTMLFormElement>, submitted: boolean) {
    if (submitted) event.preventDefault();
    if (!ready || (!submitted && !hasCompleted)) {
      setError('');
      return;
    }

    const data = new FormData(event.currentTarget);
    const date = data.get('applicationDate');
    if (typeof date === 'string' && date !== applicationDate) {
      data.delete('lastExpensiveSettlement');
      if (getExpensiveCreditThreshold(date || today) !== expensiveThreshold) data.delete('expensiveCount');
    }
    const parsed = parseMfoScoringForm(data, preset);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Проверьте введённые данные.');
      setCalculation(null);
      return;
    }

    const result = scorePreparedMfoOffers(parsed.data, catalog ?? []);
    if (submitted) {
      focusResult.current = true;
      setHasCompleted(true);
      if (!goalSent.current) goalSent.current = sendMetrikaGoal(metrikaCounterId, 'calc_mfo_scoring_complete');
    }
    setError('');
    setCalculation({ input: parsed.data, result });
  }

  function reset() {
    setApplicationDate(today);
    setZeroPercent(Boolean(preset?.zeroPercentOnly));
    setCalculation(null);
    setHasCompleted(false);
    setError('');
    goalSent.current = false;
    formHeading.current?.focus();
  }

  return (
    <form
      onSubmit={(event) => calculate(event, true)}
      onChange={(event) => calculate(event, false)}
      onReset={reset}
      autoComplete="off" aria-labelledby="scoring-form-title"
      className="ym-hide-content ym-disable-submit mt-6 grid items-start lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-8"
    >
      <div className={`min-w-0 rounded-t-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-start-1 lg:row-start-1 ${showPreview ? 'rounded-b-2xl lg:rounded-b-none lg:border-b-0' : 'border-b-0'}`}>
        <h2 id="scoring-form-title" ref={formHeading} tabIndex={-1} className="text-xl font-semibold sm:text-2xl">Параметры займа</h2>
        <noscript><p className="mt-3 text-sm text-slate-700">Включите JavaScript, чтобы выполнить расчёт в браузере.</p></noscript>
        <fieldset disabled={!ready} className="mt-4 min-w-0 space-y-5">
          <div className="grid min-w-0 grid-cols-2 gap-3">
            <Field name="amountRub" label="Сумма займа, ₽" defaultValue={amountRub} required {...moneyField} />
            <Field id={preset ? 'scoring-term-days' : undefined} name="termDays" label="Срок, дней" defaultValue={termDays} required {...countField} min={1} max={365} />
          </div>

          <fieldset className="min-w-0 border-t border-slate-200">
            <legend className="pr-3 font-semibold">Желаемые условия</legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {filters.filter(({ id }) => id !== 'sbp' || !preset?.payoutMethod || fixedFilters.sbp).map(({ id, label }) => (
                <label key={id} className="relative cursor-pointer">
                  <input
                    type="checkbox" name={id} className="ym-disable-keys peer sr-only"
                    defaultChecked={fixedFilters[id]} disabled={fixedFilters[id]}
                    onChange={id === 'zeroPercent' ? (event) => setZeroPercent(event.target.checked) : undefined}
                  />
                  <span className="inline-flex min-h-11 items-center rounded-full border border-slate-400 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 peer-checked:border-teal-800 peer-checked:bg-teal-50 peer-checked:text-teal-900 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-700 peer-checked:[&>svg]:block">
                    <Check aria-hidden="true" className="mr-1 hidden size-4 shrink-0" />{label}
                  </span>
                </label>
              ))}
            </div>
            {Boolean(showPresetLabels) && preset && (
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-700">
                {preset.payoutMethod && preset.payoutMethod !== 'sbp' && <li>{payoutLabels[preset.payoutMethod]}</li>}
                {preset.roundTheClockOnly && <li>Круглосуточное оформление</li>}
                {preset.badCreditOk && <li>Рассматривают заявки со сложной кредитной историей</li>}
                {preset.minAmountRub !== undefined && <li>Сумма от {preset.minAmountRub.toLocaleString('ru-RU')} ₽</li>}
                {preset.maxAmountRub !== undefined && <li>Сумма до {preset.maxAmountRub.toLocaleString('ru-RU')} ₽</li>}
              </ul>
            )}
            {!preset && promoEligibility}
          </fieldset>
        </fieldset>
      </div>

      {showPreview && (
        <div className={`${rightColumn} my-4 lg:my-0`}>
          <a href="#scoring-personal-data" className="mb-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline underline-offset-2 lg:hidden">Перейти к данным для оценки</a>
          {preview}
        </div>
      )}

      <div className={`min-w-0 rounded-b-2xl border border-slate-200 bg-white p-4 sm:p-6 lg:col-start-1 lg:row-start-2 ${showPreview ? 'rounded-t-2xl lg:rounded-t-none lg:border-t-0 lg:pt-0' : 'border-t-0 pt-0 sm:pt-0'}`}>
        <fieldset disabled={!ready} className="min-w-0 space-y-5">
          <fieldset id="scoring-personal-data" className="min-w-0 border-t border-slate-200">
            <legend className="pr-3 font-semibold">Данные для оценки</legend>
            <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
              <Field name="age" label="Возраст, лет" required {...countField} min={1} max={120} />
              <div className="min-w-0">
                <label htmlFor="incomeStability" className="block text-sm font-semibold">Вид дохода</label>
                <select id="incomeStability" name="incomeStability" className={control} defaultValue="" required>
                  <option value="" disabled>Выберите ответ</option>
                  {Object.entries(incomeStabilityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <label htmlFor="creditHistory" className="block text-sm font-semibold">Кредитная история</label>
                <select id="creditHistory" name="creditHistory" className={control} defaultValue="" required>
                  <option value="" disabled>Выберите ответ</option>
                  {Object.entries(creditHistoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <Field name="existingMfoCount" label="Действующих займов в МФО" defaultValue="0" required {...countField} />
              <Field name="overdueMfoCount" label="Из них с просрочкой" defaultValue="0" required {...countField} />
              <Field name="totalExistingDebtRub" label="Общий долг, ₽" defaultValue="0" required {...moneyField} />
            </div>
          </fieldset>

          {preset && promoEligibility}

          <details className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <summary className="cursor-pointer py-2 text-sm font-semibold">Дата договора и кредиты с высокой ПСК</summary>
            <div className="mt-2 space-y-3">
              <Field name="applicationDate" label="Дата нового договора" type="date"
                min={MFO_LEGAL_LIMITS.CURRENT_ACCRUAL_CAP_START_DATE} max="9999-12-31" required
                value={applicationDate}
                onChange={(event) => setApplicationDate(event.target.value)}
                onInvalid={(event) => event.currentTarget.closest('details')?.setAttribute('open', '')}
              />
              <div hidden={expensiveThreshold === null}>
                <Field name="expensiveCount" label={`Действующих договоров с ПСК выше ${expensiveThreshold}%`}
                  key={expensiveThreshold} disabled={expensiveThreshold === null} {...countField}
                  hint="Считайте займы МФО и потребительские кредиты банков. Если не знаете, оставьте поле пустым."
                />
              </div>
              <div hidden={expensiveThreshold !== 100}>
                <label htmlFor="lastExpensiveSettlement" className="block text-sm font-semibold">Последнее погашение договора с ПСК выше 100%</label>
                <select key={applicationDate} id="lastExpensiveSettlement" name="lastExpensiveSettlement" className={control} defaultValue="" disabled={expensiveThreshold !== 100}>
                  <option value="">Не знаю</option>
                  <option value="within_three_days">Сегодня или 1–3 дня назад</option>
                  <option value="at_least_four_days">4 календарных дня назад или раньше</option>
                  <option value="none">Таких погашений не было</option>
                </select>
              </div>
            </div>
          </details>

          {error && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950">{error}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2.5 font-semibold text-white hover:bg-teal-900 disabled:opacity-60 sm:w-auto">
              Рассчитать шансы <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </button>
            {hasCompleted && <button type="reset" className="min-h-12 px-3 text-sm font-semibold text-teal-800 hover:underline">Начать заново</button>}
          </div>
        </fieldset>
      </div>
      {!showPreview && <div className={`${rightColumn} mt-5 lg:mt-0`}>
        {calculation ? (
          <MfoScoringResultView {...calculation} heading={resultHeading} catalog={catalog} pageSlug={pageSlug} metrikaCounterId={metrikaCounterId} />
        ) : (
          <aside className="rounded-2xl border border-teal-900/10 bg-[#e8efea] p-4 sm:p-6">
            <h2 className="text-lg font-semibold">Что покажет расчёт</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              Индекс шансов на одобрение, ориентир по сумме возврата и предложения по выбранным условиям.
            </p>
          </aside>
        )}
      </div>}
    </form>
  );
}
