'use client';

import { useState } from 'react';
import { loanDisbursementDelayHours, simulateMfoOverdue, type MfoSimulationInput } from '@/lib/finance/mfo-cap';

const steps = [0, 5, 15, 30, 60];
const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-slate-900';
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function OverdueSimulator({ contractDate, amountRub = 15_000, termDays = 30, zeroPercent = true }: {
  contractDate: string; amountRub?: number; termDays?: number; zeroPercent?: boolean;
}) {
  const [amount, setAmount] = useState(String(amountRub));
  const [term, setTerm] = useState(String(termDays));
  const [zero, setZero] = useState(zeroPercent);
  const [step, setStep] = useState(0);
  const [schedule, setSchedule] = useState<MfoSimulationInput['schedule']>('single');
  const principalRub = Number(amount);
  const days = Number(term);
  const showInstallments = principalRub >= 30_000 && principalRub <= 100_000 && days > 30;
  const frequency = showInstallments ? schedule : 'single';
  const installment = frequency !== 'single';
  const overdueDays = steps[step] ?? 0;
  const delay = loanDisbursementDelayHours(principalRub);
  const result = simulateMfoOverdue({ contractDate, principalRub, termDays: days, overdueDays, startsAtZero: zero, schedule: frequency });
  const labels = ['Вовремя', '+5 дн.', '+15 дн.', '+30 дн.', '+60 дн.'];
  return (
    <section aria-labelledby="overdue-title" className="mt-8 min-w-0 max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id="overdue-title" className="text-2xl font-semibold">Симулятор просрочки</h2>
      <p className="mt-2 text-sm text-slate-700">Пример для нового обычного займа до года. Ставка в расчёте до 0,8% в день, пеня до 20% годовых на просроченное тело при начислении процентов.</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="min-w-0">Сумма, ₽
          <input className={field} type="number" min="1" max="1000000" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <label className="min-w-0">Срок, дней
          <input className={field} type="number" min="1" max="365" value={term} onChange={(event) => setTerm(event.target.value)} />
        </label>
        {showInstallments && <label className="col-span-2">График платежей
          <select className={field} value={frequency} onChange={(event) => {
            const value = event.target.value;
            setSchedule(value === 'fortnight' || value === 'monthly' ? value : 'single');
          }}>
            <option value="single">Один платёж</option><option value="fortnight">Раз в две недели</option><option value="monthly">Раз в месяц</option>
          </select>
        </label>}
      </div>
      {!installment && <label className="mt-3 flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={zero} onChange={(event) => setZero(event.target.checked)} />
        По условиям примера 0% сохраняется при возврате в срок
      </label>}
      <label className="mt-3 block font-medium">{installment ? 'Просрочка последнего платежа' : 'Когда вы вернёте заём'}
        <input className="block min-h-11 w-full accent-teal-800" type="range" min="0" max={steps.length - 1} step="1" value={step}
          aria-valuetext={labels[step]} onChange={(event) => setStep(Number(event.target.value))} />
      </label>
      <div className="grid grid-cols-5 gap-1 text-center text-xs text-slate-600" aria-hidden="true">
        {labels.map((label, index) => <span className={index === step ? 'font-bold text-teal-900' : ''} key={label}>{label}</span>)}
      </div>
      {delay > 0 && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">По 9-ФЗ от 13.02.2025 для стандартного договора от 50 000 до 200 000 ₽ включительно действует пауза 4 часа, свыше 200 000 ₽ — 48 часов (сейчас: минимум {delay} {delay === 4 ? 'часа' : 'часов'}). Закон предусматривает исключения. <a className="underline" href="https://www.cbr.ru/faq/information_security/cooling-off_period/">Правила Банка России</a></p>}
      <div aria-live="polite" className="mt-4 rounded-xl bg-teal-50 p-4 text-slate-800">
        {!result ? <p>Введите сумму от 1 до 1 000 000 ₽ и срок от 1 до 365 дней.</p> : <>
          <p>Всего к возврату по договору <strong className="text-xl">{money.format(result.totalRub)}</strong></p>
          {overdueDays > 0 && <p className="mt-1 text-sm">Доплата к возврату в срок {money.format(result.extraRub)}.</p>}
          <p className="mt-2 text-sm">До применения потолка: проценты за срок {money.format(result.interestRub)}, за просрочку {money.format(result.overdueInterestRub)}, пеня {money.format(result.penaltyRub)}.</p>
          <p className="mt-2 text-sm">Предел с основным долгом {money.format(result.cappedLegalTotalRub)}.{result.capReached && ' В сценарии достигнут потолок начислений.'}</p>
          {result.capOverdueDay !== null && <p className="mt-2 text-sm">При этих условиях потолок достигается {result.capOverdueDay === 0 ? 'к сроку платежа' : `на ${result.capOverdueDay}-й день просрочки`}.</p>}
          {result.extensionRub !== null && <p className="mt-2 text-sm">При согласованном заранее продлении на тот же срок, ставке 0,8% и без пени и платы за продление — {money.format(result.extensionRub)} за весь заём. Это отдельный пример. Стоимость продления уточните в соглашении.</p>}
          {zero && !installment && overdueDays > 0 && <p className="mt-2 text-sm">В примере акция 0% отменяется с пересчётом процентов за весь срок. Проверьте, как сформулировано условие в вашем договоре.</p>}
        </>}
      </div>
      {result && result.payments.length > 0 && <details className="mt-3 rounded-lg border border-slate-200 px-3 py-2">
        <summary className="cursor-pointer font-medium text-teal-900">Плановый график ({result.payments.length} платежей)</summary>
        <p className="mt-2 text-sm text-slate-700">Основной долг гасится равными частями. Проценты начисляются на остаток. В сценарии первые платежи внесены вовремя.</p>
        <ol className="mt-2 divide-y divide-slate-200 text-sm">{result.payments.map((payment) => <li className="flex justify-between gap-2 py-1" key={payment.day}><span>{payment.day}-й день</span><strong>{money.format(payment.paymentRub)}</strong></li>)}</ol>
      </details>}
    </section>
  );
}
