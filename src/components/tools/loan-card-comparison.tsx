'use client';

import { useState } from 'react';
import { OfferCard } from '@/components/offer-card';
import { EmptyOffersFallback } from '@/components/pseo/empty-offers-fallback';
import { compareLoanAndCard, comparisonTerms, type LoanCardInput } from '@/lib/finance/loan-card-comparison';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getIntentPreview, isPresetZeroPercentEligible } from '@/lib/mfo/intent';
import type { PublicOffer } from '@/lib/offer-publication';

const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 });
const fieldClass = 'mt-1 w-full min-w-0 rounded-xl border border-slate-400 bg-white p-2';
const defaults: LoanCardInput = {
  amountRub: 30_000, mfoDailyRatePct: 0.8, cardAnnualRatePct: 39.9,
  cardGraceDays: 55, cardFeeRub: 0, cardInterestFrom: 'purchase',
};
const fields = [
  { key: 'amountRub', label: 'Сумма, ₽', min: 1, max: 5_000_000, step: 1 },
  { key: 'mfoDailyRatePct', label: 'Ставка МФО, % в день', min: 0, max: 0.8, step: 0.0001 },
  { key: 'cardAnnualRatePct', label: 'Ставка карты, % годовых', min: 0, max: 365, step: 0.01 },
  { key: 'cardGraceDays', label: 'Остаток грейс-периода, дней', min: 0, max: 365, step: 1 },
  { key: 'cardFeeRub', label: 'Комиссии и обслуживание, ₽', min: 0, max: 100_000, step: 0.01 },
] as const;

export function LoanCardComparison({ mfoOffers, creditCards, pageSlug, metrikaCounterId }: {
  mfoOffers: PublicMfoOffer[] | null;
  creditCards: PublicOffer[] | null;
  pageSlug: string;
  metrikaCounterId?: number | null;
}) {
  const [input, setInput] = useState(defaults);
  const [termDays, setTermDays] = useState<number>(30);
  const rows = compareLoanAndCard(input);
  const terms = { amountRub: input.amountRub, termDays };
  const loans = rows && mfoOffers ? getIntentPreview(mfoOffers, terms).slice(0, 3) : [];
  const cards = rows && creditCards ? creditCards.filter(({ minAmountRub, maxAmountRub }) =>
    terms.amountRub >= minAmountRub && terms.amountRub <= maxAmountRub).slice(0, 3) : [];

  return (
    <section id="tool" aria-labelledby="loan-card-title" className="mt-6 min-w-0 max-w-3xl space-y-5">
      <h2 id="loan-card-title" className="text-2xl font-semibold">Переплата по вашим условиям</h2>
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
        {fields.map(({ key, label, min, max, step }) => (
          <label key={key} className="min-w-0 text-sm font-medium">
            {label}
            <input type="number" min={min} max={max} step={step} className={fieldClass}
              value={Number.isFinite(input[key]) ? input[key] : ''}
              onChange={(event) => setInput({ ...input, [key]: event.currentTarget.valueAsNumber })} />
          </label>
        ))}
        <label className="text-sm font-medium">
          Начисление при выходе из грейса
          <select value={input.cardInterestFrom} className={fieldClass}
            onChange={(event) => setInput({ ...input, cardInterestFrom: event.target.value === 'grace_end' ? 'grace_end' : 'purchase' })}>
            <option value="purchase">С даты покупки</option>
            <option value="grace_end">После окончания грейса</option>
          </select>
        </label>
      </div>
      <p className="text-sm text-slate-700">Условный пример. Для карты предполагается покупка, на которую действует грейс, и внесение обязательных платежей в срок. Расчёт процентов сделан на исходную сумму, без уменьшения остатка. Порядок начисления и комиссии сверяйте по тарифу банка.</p>
      {rows ? (
        <table className="w-full table-fixed text-left text-sm">
          <caption className="sr-only">Переплата с учётом указанных комиссий</caption>
          <thead><tr className="bg-teal-50"><th scope="col" className="p-2">Возврат через</th><th scope="col" className="p-2">МФО</th><th scope="col" className="p-2">Кредитная карта</th></tr></thead>
          <tbody>{rows.map(({ days, mfoOverpaymentRub, cardOverpaymentRub }) => (
            <tr key={days} className="border-b border-slate-200">
              <th scope="row" className="p-2 font-medium">{days} дн.</th>
              <td className="break-words p-2">{rub.format(mfoOverpaymentRub)}</td>
              <td className="break-words p-2">{rub.format(cardOverpaymentRub)}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p role="status" className="text-sm text-red-800">Проверьте сумму, ставки, срок и комиссии.</p>}
      <div>
        <label className="text-sm font-medium">
          Срок для подбора МФО
          <select className={fieldClass} value={termDays} onChange={(event) => setTermDays(Number(event.target.value))}>
            {comparisonTerms.map((term) => <option key={term} value={term}>{term} дней</option>)}
          </select>
        </label>
      </div>
      <div className="space-y-3">
        <h3 className="text-xl font-semibold">Займы на указанную сумму и срок</h3>
        {mfoOffers === null && <p role="status">Каталог займов временно недоступен.</p>}
        {rows && mfoOffers !== null && loans.length === 0 && <p>Подходящих проверенных предложений сейчас нет.</p>}
        {loans.map((offer, index) => (
          <OfferCard key={offer.id} offer={offer} pageSlug={pageSlug} calcSegment="comparison" position={index + 1}
            metrikaCounterId={metrikaCounterId} zeroPercentApplied={isPresetZeroPercentEligible(offer, terms)} />
        ))}
      </div>
      <div className="space-y-3">
        <h3 className="text-xl font-semibold">Кредитные карты с подходящим лимитом</h3>
        <p className="text-sm text-slate-700">Длительность грейса, ставка и комиссии в расчёте задаются отдельно. Откройте условия карты, чтобы сверить параметры.</p>
        {creditCards === null && <p role="status">Подборка карт временно недоступна.</p>}
        {rows && creditCards !== null && cards.length === 0 && <EmptyOffersFallback context="credit_card" />}
        {cards.map((offer, index) => (
          <OfferCard key={offer.id} offer={offer} pageSlug={pageSlug} calcSegment="comparison" metrikaCounterId={metrikaCounterId}
            position={loans.length + index + 1} />
        ))}
      </div>
    </section>
  );
}
