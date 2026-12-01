'use client';

import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { calculateMfoLegalCap, type MfoCapResult, type MfoLoanInput } from '@/lib/finance/mfo-cap';
import { moneyInputPattern } from '@/lib/form-values';
import { sendMetrikaGoal } from '@/lib/metrika';
import { daysInputPattern, parseMfoForm, rateInputPattern } from '@/lib/mfo/form';
import { MfoResult } from './mfo-result';

const controlClass = 'ym-disable-keys min-h-12 min-w-0 w-full rounded-xl border border-slate-400 bg-white px-3 text-base text-slate-900';
const moneyField = { inputMode: 'decimal', pattern: moneyInputPattern, maxLength: 24 } as const;
const daysField = { inputMode: 'numeric', pattern: daysInputPattern, maxLength: 7 } as const;
const dateField = { type: 'date', max: '9999-12-31' } as const;
const secondaryButton = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-center font-semibold text-slate-700 hover:bg-slate-50';

const unavailableMessages: Record<Extract<MfoCapResult, { status: 'unavailable' }>['reason'], string> = {
  invalid_input: 'Проверьте дату, срок займа и продолжительность просрочки.',
  unsupported_contract_date: 'Калькулятор поддерживает договоры с 1 июля 2023 года. Для более ранних договоров действовали другие правила.',
  unsupported_product: 'Калькулятор рассчитан на обычные потребительские займы. Для кредитных линий и специальных займов по ст. 6.2 353-ФЗ нужен отдельный расчёт.',
};

function InputField({ id, label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; hint?: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm leading-relaxed text-slate-600">{hint}</p>}
      <input
        id={id} name={id} type="text" aria-describedby={hint ? `${id}-hint` : undefined}
        className={`${controlClass} mt-2 tabular-nums`} {...props}
      />
    </div>
  );
}

type CompletedCalculation = { result: Extract<MfoCapResult, { status: 'calculated' }>; input: MfoLoanInput };

export function MfoCalculator({ metrikaCounterId }: { metrikaCounterId: number | null }) {
  const [ready, setReady] = useState(false);
  const [hasOverdue, setHasOverdue] = useState(false);
  const [error, setError] = useState('');
  const [calculation, setCalculation] = useState<CompletedCalculation | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const shouldFocusHeading = useRef(false);
  const goalSent = useRef(false);

  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (shouldFocusHeading.current) {
      (calculation ? resultHeading : formHeading).current?.focus();
      shouldFocusHeading.current = false;
    }
  }, [calculation]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || calculation) return;

    const parsed = parseMfoForm(Object.fromEntries(new FormData(event.currentTarget)), new Date());
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Проверьте введённые данные.');
      return;
    }

    const result = calculateMfoLegalCap(parsed.data);
    if (result.status === 'unavailable') {
      setError(unavailableMessages[result.reason]);
      return;
    }

    shouldFocusHeading.current = true;
    setCalculation({ result, input: parsed.data });
    if (!goalSent.current) goalSent.current = sendMetrikaGoal(metrikaCounterId, 'calc_mfo_complete');
  }

  function edit(reset: boolean) {
    if (reset) {
      form.current?.reset();
      setHasOverdue(false);
      goalSent.current = false;
    }
    setError('');
    shouldFocusHeading.current = true;
    setCalculation(null);
  }

  return (
    <div className="min-w-0">
      <form
        ref={form} autoComplete="off" hidden={calculation !== null} aria-labelledby="mfo-form-title"
        onSubmit={submit} onChange={() => setError('')}
        className="ym-hide-content ym-disable-submit min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-7"
      >
        <h2 id="mfo-form-title" ref={formHeading} tabIndex={-1} className="text-xl font-semibold sm:text-2xl">Условия займа</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">Оценка обычного потребительского займа с одним платежом в конце срока.</p>
        <noscript><p className="mt-3 text-sm text-slate-700">Включите JavaScript, чтобы выполнить расчёт в браузере.</p></noscript>
        <fieldset disabled={!ready} className="mt-5 min-w-0 space-y-6">
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor="product" className="block text-sm font-semibold">Вид займа</label>
              <select id="product" name="product" className={`${controlClass} mt-2`}>
                <option value="standard">Обычный заём</option>
                <option value="special_article_6_2">Специальный заём (ст. 6.2)</option>
                <option value="credit_line">Кредитная линия</option>
              </select>
            </div>
            <InputField id="contractDate" label="Дата заключения договора" required {...dateField} />
            <InputField id="principalRub" label="Сумма займа, ₽" required {...moneyField} />
            <InputField id="termDays" label="Первоначальный срок, дней" hint="Укажите срок из договора до продлений и просрочки." required {...daysField} />
            <InputField id="dailyRatePct" label="Ставка по договору, % в день" hint="Например, 0,8. Укажите 0 для беспроцентного займа." required inputMode="decimal" pattern={rateInputPattern} maxLength={19} />
          </div>

          <fieldset className="min-w-0 border-t border-slate-200">
            <legend className="pr-3 font-semibold">Просрочка и требование МФО</legend>
            <div className="mt-3 grid min-w-0 gap-4 sm:grid-cols-2">
              <InputField id="overdueDays" label="Дней просрочки" defaultValue="0" required {...daysField} onChange={(event) => setHasOverdue(Number(event.target.value) > 0)} />
              <div className="sm:col-span-2" hidden={!hasOverdue}>
                <fieldset disabled={!hasOverdue} className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <InputField id="overduePrincipalRub" label="Просроченный основной долг, ₽" hint="Пустое поле означает, что просрочена вся сумма займа." {...moneyField} />
                  <div className="min-w-0">
                    <label htmlFor="interestAccruesDuringOverdue" className="block text-sm font-semibold">Проценты в просрочке</label>
                    <p id="overdue-interest-hint" className="mt-1 text-sm leading-relaxed text-slate-600">Проверьте условия договора о начислении процентов после срока возврата.</p>
                    <select id="interestAccruesDuringOverdue" name="interestAccruesDuringOverdue" aria-describedby="overdue-interest-hint" className={`${controlClass} mt-2`} defaultValue="" required>
                      <option value="" disabled>Выберите по договору</option>
                      <option value="yes">Начисляются</option>
                      <option value="no">Не начисляются</option>
                    </select>
                  </div>
                </fieldset>
              </div>
              <div className="sm:col-span-2">
                <InputField id="creditorDemandedTotalRub" label="Общая сумма по требованию МФО, ₽" hint="По желанию. Сложите сумму займа, проценты, штрафы, пени и услуги самой МФО за весь срок. Учтите уже уплаченное." {...moneyField} />
              </div>
            </div>
          </fieldset>

          <fieldset className="min-w-0 border-t border-slate-200">
            <legend className="pr-3 font-semibold">Платные допуслуги</legend>
            <div className="mt-3 grid min-w-0 gap-4 sm:grid-cols-2">
              <InputField id="imposedAddonsRub" label="Общая стоимость допуслуг, ₽" hint="Если подключали страховку, подписку или другие услуги при оформлении займа." {...moneyField} />
              <InputField id="creditorAddonsRub" label="Из них услуги самой МФО, ₽" hint="Эта часть входит в потолок начислений. Если поле пустое, в расчёте используется 0 ₽." {...moneyField} />
              <InputField id="addonConsentDate" label="Дата согласия на допуслугу" hint="Укажите дату согласия на услугу, срок отказа от которой хотите проверить." {...dateField} />
            </div>
          </fieldset>

          {error && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-950">{error}</p>}
          <button type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-800 px-4 py-2.5 text-center font-semibold text-white hover:bg-teal-900 disabled:opacity-60 sm:w-auto">
            Рассчитать переплату <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </button>
        </fieldset>
      </form>
      {calculation && (
        <div className="ym-hide-content min-w-0 space-y-5">
          <MfoResult {...calculation} heading={resultHeading} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} onClick={() => edit(false)}>
              <ArrowLeft aria-hidden="true" className="size-4 shrink-0" /> Изменить данные
            </button>
            <button type="button" className={secondaryButton} onClick={() => edit(true)}>Начать заново</button>
          </div>
        </div>
      )}
    </div>
  );
}
