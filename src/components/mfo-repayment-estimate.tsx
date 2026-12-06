import type { MfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const pct = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 });

export function MfoRepaymentEstimate({ estimate, zeroPercent, availableForRepeat }: {
  estimate: MfoOfferRepayment | null;
  zeroPercent: boolean;
  availableForRepeat?: boolean;
}) {
  return (
    <div className={`mb-1 rounded-lg bg-slate-50 text-xs leading-[14px] text-slate-600 ${estimate && !zeroPercent ? 'px-3 py-1.5' : 'px-2 py-0.5'}`}>
      {estimate ? (
        <>
          <p className="text-sm font-semibold leading-4 text-slate-900">
            {zeroPercent
              ? `К возврату: ${rub.format(estimate.amountRub)} · переплата 0\u00a0₽*`
              : `К возврату за ${estimate.termDays} дн.: до ${rub.format(estimate.totalReturnRub)}`}
          </p>
          <p className={zeroPercent ? undefined : 'text-[0.6875rem] leading-[0.875rem]'}>
            {zeroPercent
              ? `Без акции до ${rub.format(estimate.totalReturnRub)} (+${rub.format(estimate.overpaymentRub)})`
              : `Переплата до ${rub.format(estimate.overpaymentRub)} · ${pct.format(estimate.dailyRatePct)}%/день`}
          </p>
          {zeroPercent && <p>*{availableForRepeat ? 'Для новых и повторных клиентов' : 'На первый заём'} при возврате в срок.</p>}
          {estimate.adjusted && <p className="mt-0.5">Для {rub.format(estimate.amountRub)} на {estimate.termDays} дн.</p>}
        </>
      ) : <p>Укажите сумму и срок для расчёта.</p>}
    </div>
  );
}
