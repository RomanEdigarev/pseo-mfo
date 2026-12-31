import type { MfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';

const rub = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Компактный расчётный итог в рублях (строго БЕЗ упоминания % ставки до блока ПСК — ч. 3 ст. 28 38-ФЗ).
 */
export function MfoRepaymentEstimate({
  estimate,
  zeroPercent,
  availableForRepeat,
}: {
  estimate: MfoOfferRepayment | null;
  zeroPercent: boolean;
  availableForRepeat?: boolean;
}) {
  if (!estimate) {
    return (
      <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
        Укажите сумму и срок для расчёта.
      </p>
    );
  }

  return (
    <div
      data-repayment-estimate
      className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs leading-snug text-slate-700"
    >
      <p className="font-semibold text-slate-900">
        {zeroPercent
          ? `К возврату за ${estimate.termDays} дн.: ${rub.format(estimate.amountRub)} (переплата 0\u00a0₽*)`
          : `К возврату за ${estimate.termDays} дн.: до ${rub.format(estimate.totalReturnRub)} (переплата до ${rub.format(estimate.overpaymentRub)})`}
      </p>
      {zeroPercent && (
        <p className="mt-0.5 text-[11px] text-slate-600">
          Без акции до {rub.format(estimate.totalReturnRub)} (переплата до {rub.format(estimate.overpaymentRub)}). *
          {availableForRepeat ? 'Для новых и повторных клиентов' : 'На первый заём'} при возврате в срок.
        </p>
      )}
      {estimate.adjusted && (
        <p className="mt-0.5 text-[11px] text-slate-500">
          Расчёт для {rub.format(estimate.amountRub)} на {estimate.termDays} дн.
        </p>
      )}
    </div>
  );
}
