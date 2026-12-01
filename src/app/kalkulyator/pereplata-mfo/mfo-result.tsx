import type { RefObject } from 'react';
import type { MfoCapResult, MfoLoanInput } from '@/lib/finance/mfo-cap';

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 });
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 12 });

export function MfoResult({ result, input, heading }: {
  result: Extract<MfoCapResult, { status: 'calculated' }>;
  input: MfoLoanInput;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const { creditorDemandedTotalRub, creditorAddonsRub = 0, imposedAddonsRub, dailyRatePct } = input;
  const { maxLegalAccrualsRub, maxLegalTotalPayableRub, legalCapMultiplier, estimatedIllegalOverchargeRub, coolingOffDaysLeft } = result;
  const exceedsRate = result.violations.some(({ code }) => code === 'RATE_EXCEEDS_0_8');
  const exceedsCap = estimatedIllegalOverchargeRub !== null && estimatedIllegalOverchargeRub > 0;
  const accruals = [
    ['Проценты за срок займа', result.contractInterestRub],
    ['Проценты в просрочке', result.overdueInterestRub],
    ['Оценка неустойки по предельной ставке', result.overduePenaltyRub],
    ['Услуги самой МФО', creditorAddonsRub],
    ['Начисления до применения потолка', result.rawUncappedAccrualsRub],
  ] as const;

  return (
    <section aria-labelledby="mfo-result-title" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-7">
      <h2 id="mfo-result-title" ref={heading} tabIndex={-1} className="text-xl font-semibold sm:text-2xl">Результат расчёта</h2>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-teal-50 p-4 text-teal-950">
          <dt className="text-sm font-medium">Оценка выплат за весь срок</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums">{rub.format(result.cappedLegalTotalRub)}</dd>
          <dd className="mt-1 text-sm">Сумма займа {rub.format(result.principalRub)} + начисления {rub.format(result.cappedLegalAccrualsRub)}</dd>
        </div>
        <div className="rounded-xl bg-slate-100 p-4">
          <dt className="text-sm font-medium">Потолок начислений по договору</dt>
          {maxLegalAccrualsRub !== null && maxLegalTotalPayableRub !== null && legalCapMultiplier !== null ? (
            <>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{rub.format(maxLegalAccrualsRub)}</dd>
              <dd className="mt-1 text-sm text-slate-700">{number.format(legalCapMultiplier * 100)}% от суммы займа. С займом — до {rub.format(maxLegalTotalPayableRub)}.</dd>
            </>
          ) : <dd className="mt-1 text-sm text-slate-700">Первоначальный срок больше календарного года. Для такого срока общий потолок по ч. 24 ст. 5 353-ФЗ не применяется.</dd>}
        </div>
      </dl>

      <div className={`mt-3 rounded-xl border p-4 ${exceedsCap ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-slate-200'}`}>
        <h3 className="font-semibold">Проверка требования МФО</h3>
        {creditorDemandedTotalRub !== undefined && <p className="mt-1 text-sm">Общая сумма по данным МФО — {rub.format(creditorDemandedTotalRub)}.</p>}
        {maxLegalTotalPayableRub === null && <p className="mt-1 text-sm">Сравнение с общим потолком недоступно для этого срока.</p>}
        {maxLegalTotalPayableRub !== null && (estimatedIllegalOverchargeRub === null
          ? <p className="mt-1 text-sm">Для сравнения укажите общую сумму по данным МФО.</p>
          : <p className="mt-1 text-sm font-semibold">{exceedsCap ? 'Превышение потолка' : 'Превышения общего потолка нет'} — {rub.format(estimatedIllegalOverchargeRub)}.</p>)}
      </div>

      <div className={`mt-3 rounded-xl border p-4 ${exceedsRate ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-slate-200'}`}>
        <h3 className="font-semibold">{exceedsRate ? 'Ставка выше законного предела' : 'Дневная ставка в пределах лимита'}</h3>
        <p className="mt-1 text-sm">По договору — {number.format(dailyRatePct)}% в день. Предельная ставка — {number.format(result.legalMaxDailyRatePct)}% в день.</p>
        {exceedsRate && <p className="mt-1 text-sm">В расчёте используется {number.format(result.appliedDailyRatePct)}% в день.</p>}
      </div>

      <h3 className="mt-5 font-semibold">Из чего складываются начисления</h3>
      <dl className="mt-2 divide-y divide-slate-200 text-sm">
        {accruals.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] gap-3 py-2">
            <dt className="text-slate-700">{label}</dt>
            <dd className="text-right font-medium tabular-nums">{rub.format(value)}</dd>
          </div>
        ))}
      </dl>
      {result.capReached && <p className="mt-1 text-sm text-slate-700">Начисления достигли потолка. Оценка выплат учитывает ограничение.</p>}

      {imposedAddonsRub > 0 && (
        <div className="mt-5 rounded-xl border border-teal-900/15 bg-teal-50 p-4 text-teal-950">
          <h3 className="font-semibold">Отказ от допуслуги</h3>
          <p className="mt-1 text-sm leading-relaxed">
            {coolingOffDaysLeft === null && 'Укажите дату согласия на услугу, чтобы проверить срок отказа.'}
            {result.coolingOffAvailable && (coolingOffDaysLeft === 0
              ? 'Сегодня последний день базового срока отказа.'
              : `Базовый срок отказа ещё действует. Осталось ${coolingOffDaysLeft} календ. дн.`)}
            {coolingOffDaysLeft === 0 && !result.coolingOffAvailable && 'Базовый срок отказа истёк.'}
          </p>
          {coolingOffDaysLeft !== null && <p className="mt-2 text-sm leading-relaxed">Срок считается со дня согласия и указан без возможного переноса последнего дня. Сумма возврата зависит от вида услуги и объёма её оказания.</p>}
        </div>
      )}

      <p className="mt-5 text-sm leading-relaxed text-slate-600">Оценка относится ко всему сроку займа. Для сверки текущего остатка используйте выписку МФО с платежами и начислениями по датам.</p>
    </section>
  );
}
