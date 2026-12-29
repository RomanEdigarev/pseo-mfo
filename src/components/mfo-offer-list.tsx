'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowUpDown, Info, Scale, X } from 'lucide-react';
import { z } from 'zod';
import { MfoRepaymentEstimate } from '@/components/mfo-repayment-estimate';
import { OfferCard } from '@/components/offer-card';
import { PartnerGoLink } from '@/components/partner-go-link';
import type { MfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import { sendMetrikaGoal } from '@/lib/metrika';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import {
  MAX_COMPARE_OFFERS,
  MFO_SORT_OPTIONS,
  sortMfoOfferItems,
  type MfoSortKey,
} from '@/lib/mfo/offer-sorting';
import { partnerGoHref } from '@/lib/partner-tracking';
import { sitePaths } from '@/lib/pseo/urls';

const clickedKey = 'opora_clicked_offers';
const dismissedKey = 'opora_offer_bar_dismissed';
const offerIds = z.array(z.number().int().positive());
const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const intRub = new Intl.NumberFormat('ru-RU');

export type MfoOfferListItem = {
  offer: PublicMfoOffer;
  position: number;
  zeroPercentApplied: boolean;
  repayment?: MfoOfferRepayment | null;
  children?: ReactNode;
};

function readClickedOffers(): number[] {
  try {
    const parsed = offerIds.safeParse(JSON.parse(window.localStorage.getItem(clickedKey) ?? '[]'));
    if (parsed.success) return parsed.data;
  } catch {
    // Offer links still work when storage is unavailable.
  }
  return [];
}

function payoutSummary(offer: PublicMfoOffer): string {
  const methods = offer.payoutMethods ?? [];
  const card = methods.some((m) => m === 'card_mir' || m === 'card_visa_mc');
  const sbp = methods.includes('sbp') || offer.hasSbp;
  if (card && sbp) return 'Карта · СБП';
  if (card) return 'На карту';
  if (sbp) return 'СБП';
  return 'На карту';
}

export function MfoOfferList({ items, pageSlug, calcSegment, metrikaCounterId, ordered = false, loanIntent = false, updating = false, showTermsMatch = false }: {
  items: readonly MfoOfferListItem[];
  pageSlug: string;
  calcSegment: string;
  metrikaCounterId?: number | null;
  ordered?: boolean;
  loanIntent?: boolean;
  updating?: boolean;
  showTermsMatch?: boolean;
}) {
  const [clicked, setClicked] = useState<number[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const [pastFirstCta, setPastFirstCta] = useState(false);
  const [activated, setActivated] = useState(false);
  const [sortKey, setSortKey] = useState<MfoSortKey>('default');
  const [comparedIds, setComparedIds] = useState<number[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const firstItem = useRef<HTMLLIElement>(null);
  const List = ordered ? 'ol' : 'ul';

  const sortedItems = useMemo(
    () => sortMfoOfferItems(items, sortKey),
    [items, sortKey],
  );
  const firstOfferId = sortedItems[0]?.offer.id;

  const comparedItems = useMemo(() => {
    const byId = new Map(items.map((item) => [item.offer.id, item]));
    return comparedIds
      .map((id) => byId.get(id))
      .filter((item): item is MfoOfferListItem => item !== undefined);
  }, [items, comparedIds]);

  useEffect(() => {
    if (!compareOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setCompareOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compareOpen]);

  useEffect(() => {
    if (compareOpen && comparedItems.length === 0) {
      setCompareOpen(false);
    }
  }, [compareOpen, comparedItems.length]);

  useEffect(() => {
    if (!loanIntent) return;

    setClicked(readClickedOffers());
    try {
      setDismissed(window.sessionStorage.getItem(dismissedKey) === '1');
    } catch {
      // Dismissal can still be held in memory for this page.
    }

    function syncClicked(event: StorageEvent) {
      if (event.key === clickedKey || event.key === null) setClicked(readClickedOffers());
    }
    window.addEventListener('storage', syncClicked);
    return () => window.removeEventListener('storage', syncClicked);
  }, [loanIntent]);

  useEffect(() => {
    const firstCta = firstItem.current?.querySelector<HTMLAnchorElement>('[data-partner-go-link]');
    if (!loanIntent || dismissed || !firstCta) return;

    const update = () => setPastFirstCta(firstCta.getBoundingClientRect().bottom <= 0);
    update();
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(update) : undefined;
    observer?.observe(firstCta);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [loanIntent, dismissed, firstOfferId]);

  function recordClick(offerId: number) {
    const next = [...new Set([...clicked, ...readClickedOffers(), offerId])];
    // Let the activated link open its current offer before updating the bar.
    window.setTimeout(() => {
      setClicked((previous) => [...new Set([...previous, ...next])]);
      setActivated(true);
    }, 0);
    try {
      window.localStorage.setItem(clickedKey, JSON.stringify(next));
    } catch {
      // The list can still advance on this page.
    }
  }

  function dismiss() {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(dismissedKey, '1');
    } catch {
      // The bar stays dismissed on this page.
    }
  }

  function handleSortChange(nextKey: MfoSortKey) {
    if (nextKey === sortKey) return;
    setSortKey(nextKey);
    sendMetrikaGoal(metrikaCounterId ?? null, 'offer_sort_changed');
  }

  function toggleCompare(offerId: number) {
    setComparedIds((prev) => {
      if (prev.includes(offerId)) {
        return prev.filter((id) => id !== offerId);
      }
      if (prev.length >= MAX_COMPARE_OFFERS) {
        return prev;
      }
      return [...prev, offerId];
    });
  }

  function openCompareModal() {
    if (comparedItems.length === 0) return;
    setCompareOpen(true);
    sendMetrikaGoal(metrikaCounterId ?? null, 'offer_compare_opened');
  }

  const showControls = items.length > 1;
  const compareSegment = `${calcSegment}_compare`;

  const nextOffer = loanIntent && (activated || pastFirstCta) && !dismissed && !updating && comparedItems.length === 0
    ? sortedItems.find(({ offer, repayment }) => repayment && !clicked.includes(offer.id))
    : undefined;

  return (
    <>
      {showControls && (
        <div
          data-offer-sort-toolbar
          className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <ArrowUpDown aria-hidden="true" className="size-3.5 text-teal-800" />
              <span>Сортировка:</span>
            </div>
            <details className="group text-xs">
              <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1 font-medium text-teal-900 underline decoration-teal-700/40 underline-offset-2 hover:text-teal-800">
                <Info aria-hidden="true" className="size-3.5 shrink-0" />
                Что влияет на порядок
              </summary>
              <div className="mt-2 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-xs">
                <p className="font-medium text-slate-900">
                  Порядок предложений зависит от параметров подбора и партнёрских условий.
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>Совпадение суммы, срока и выбранных фильтров (акция 0%, СБП, без звонков).</li>
                  <li>Полнота раскрытия ПСК, дата сверки условий и статус в реестре ЦБ РФ.</li>
                  <li>Партнёрские приоритеты; итоговое решение по заявке всегда принимает МФО.</li>
                </ul>
                <a
                  href={sitePaths.methodology}
                  className="mt-2 inline-flex min-h-9 items-center font-semibold text-teal-800 underline underline-offset-2"
                >
                  Методология подбора и источников →
                </a>
              </div>
            </details>
          </div>

          <div
            role="group"
            aria-label="Сортировка предложений МФО"
            className="flex flex-wrap gap-1.5"
          >
            {MFO_SORT_OPTIONS.map((option) => {
              const active = sortKey === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSortChange(option.key)}
                  className={`min-h-11 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:min-h-9 ${
                    active
                      ? 'border-teal-800 bg-teal-800 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <List inert={updating || undefined} className={`mt-3 space-y-3 ${loanIntent && !ordered ? 'max-md:mt-2' : ''}`}>
        {sortedItems.map(({ offer, position, zeroPercentApplied, repayment, children }, index) => {
          const isCompared = comparedIds.includes(offer.id);
          return (
            <li key={offer.id} ref={loanIntent && index === 0 ? firstItem : undefined}>
              <OfferCard
                offer={offer}
                pageSlug={pageSlug}
                calcSegment={calcSegment}
                position={position}
                zeroPercentApplied={zeroPercentApplied}
                metrikaCounterId={metrikaCounterId}
                compactOnMobile={loanIntent && !ordered}
                showTermsMatch={showTermsMatch}
                adMarkingInFooter={loanIntent}
                updating={updating}
                compareControl={showControls ? {
                  selected: isCompared,
                  disabled: comparedIds.length >= MAX_COMPARE_OFFERS && !isCompared,
                  onToggle: () => toggleCompare(offer.id),
                } : undefined}
                repaymentEstimate={repayment !== undefined && <MfoRepaymentEstimate estimate={repayment} zeroPercent={zeroPercentApplied}
                  availableForRepeat={offer.firstLoanPromotion?.availableForRepeat} />}
                application={loanIntent ? {
                  label: repayment ? (zeroPercentApplied
                    ? `Забрать ${rub.format(repayment.amountRub)} под 0% →`
                    : `Получить ${rub.format(repayment.amountRub)}${offer.payoutMethods.some((payout) => payout === 'card_mir' || payout === 'card_visa_mc') ? ' на карту' : ''} →`) : undefined,
                  onActivate: () => recordClick(offer.id),
                } : undefined}
              >
                {children}
              </OfferCard>
            </li>
          );
        })}
      </List>

      {loanIntent && items.length > 0 && (
        <p className="mt-2 text-xs text-slate-600">
          Порядок предложений зависит от параметров подбора и партнёрских условий. Решение по заявке принимает МФО.{' '}
          <a href={sitePaths.methodology} className="font-medium text-teal-800 underline underline-offset-2">
            Методология
          </a>
        </p>
      )}

      {/* Floating comparison bar (takes priority over clicked follow-up bar so they never overlap) */}
      {comparedItems.length > 0 && !compareOpen && (
        <aside
          data-offer-compare-bar
          aria-label="Сравнение выбранных предложений"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-teal-800/20 bg-white shadow-[0_-6px_20px_rgb(15_23_42_/_0.12)]"
        >
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 px-4 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))]">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-teal-950">
                <Scale aria-hidden="true" className="size-3.5 shrink-0 text-teal-800" />
                Выбрано для сравнения: {comparedItems.length} из {MAX_COMPARE_OFFERS}
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-600">
                {comparedItems.map((i) => i.offer.title).join(' · ')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openCompareModal}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-teal-800 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-900"
              >
                Сравнить сейчас
              </button>
              <button
                type="button"
                onClick={() => setComparedIds([])}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Очистить
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Comparison modal */}
      {compareOpen && comparedItems.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="offer-compare-modal-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-2 sm:items-center sm:p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setCompareOpen(false);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 id="offer-compare-modal-title" className="text-lg font-bold text-slate-900 sm:text-xl">
                  Сравнение предложений ({comparedItems.length} из {MAX_COMPARE_OFFERS})
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Сравните ПСК, лимиты, статус в реестре ЦБ РФ и требования ЕБС-2027.
                </p>
              </div>
              <button
                type="button"
                aria-label="Закрыть сравнение"
                onClick={() => setCompareOpen(false)}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                <X aria-hidden="true" className="size-5" />
              </button>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th scope="col" className="w-36 p-2.5 font-semibold text-slate-600">Параметр</th>
                    {comparedItems.map(({ offer }) => (
                      <th key={offer.id} scope="col" className="p-2.5 align-top font-bold text-slate-900">
                        <div className="flex items-start justify-between gap-2">
                          <span>{offer.title}</span>
                          <button
                            type="button"
                            aria-label={`Убрать ${offer.title} из сравнения`}
                            onClick={() => toggleCompare(offer.id)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                          >
                            <X aria-hidden="true" className="size-3.5" />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Ставка и ПСК</th>
                    {comparedItems.map(({ offer, repayment, zeroPercentApplied }) => (
                      <td key={offer.id} className="p-2.5 align-top">
                        <p className="font-semibold text-slate-900">{offer.rateText}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{offer.pskText}</p>
                        {repayment && (
                          <p className="mt-1 text-xs font-medium text-teal-900">
                            К возврату: {rub.format(zeroPercentApplied ? repayment.amountRub : repayment.totalReturnRub)}
                          </p>
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Первый заём 0%</th>
                    {comparedItems.map(({ offer, zeroPercentApplied }) => (
                      <td key={offer.id} className="p-2.5 align-top">
                        {zeroPercentApplied
                          ? 'Да (применяется по текущим параметрам)'
                          : offer.isZeroPercentFirstLoan
                            ? 'Есть акция 0% (проверьте сумму и срок)'
                            : 'Нет'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Сумма</th>
                    {comparedItems.map(({ offer }) => (
                      <td key={offer.id} className="p-2.5 align-top">
                        {intRub.format(offer.minAmountRub)} – {intRub.format(offer.maxAmountRub)} ₽
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Срок</th>
                    {comparedItems.map(({ offer }) => (
                      <td key={offer.id} className="p-2.5 align-top">
                        {offer.minTermDays} – {offer.maxTermDays} дней
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Получение и возраст</th>
                    {comparedItems.map(({ offer }) => (
                      <td key={offer.id} className="p-2.5 align-top">
                        <p>{payoutSummary(offer)}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{offer.ageMin} – {offer.ageMax} лет</p>
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Реестр ЦБ и ЕБС</th>
                    {comparedItems.map(({ offer }) => {
                      const cbr = offer.cbrProfile;
                      const reg = cbr?.regNumber ?? offer.cbrRegistryNumber;
                      return (
                        <td key={offer.id} className="p-2.5 align-top text-xs">
                          {cbr ? (
                            <>
                              <p className="font-semibold text-emerald-900">
                                {cbr.mfoTypeLabel} · №{cbr.regNumber}
                              </p>
                              {cbr.tenureLabel && <p className="mt-0.5 text-slate-600">{cbr.tenureLabel}</p>}
                              <p className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-800">
                                {cbr.ebsBadge}
                              </p>
                            </>
                          ) : reg ? (
                            <p>Реестр ЦБ №{reg}</p>
                          ) : (
                            <p className="text-slate-500">Уточняйте в реестре ЦБ</p>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row" className="p-2.5 font-semibold text-slate-700">Переход и 38-ФЗ</th>
                    {comparedItems.map(({ offer, position }) => (
                      <td key={offer.id} className="p-2.5 align-top">
                        <PartnerGoLink
                          href={partnerGoHref(offer.id, pageSlug, compareSegment, position)}
                          metrikaCounterId={metrikaCounterId}
                          onActivate={() => recordClick(offer.id)}
                          className="flex min-h-11 w-full items-center justify-center rounded-xl bg-teal-800 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-teal-900"
                        >
                          Перейти к условиям →
                        </PartnerGoLink>
                        <a
                          href={offer.officialTermsUrl}
                          rel="nofollow sponsored"
                          className="mt-2 inline-flex min-h-9 items-center text-xs font-medium text-teal-800 underline underline-offset-2"
                        >
                          Изучите все условия кредита (займа)
                        </a>
                        <p className="mt-1 text-[11px] leading-snug text-slate-500">
                          Реклама · {offer.legalEntity} · ИНН {offer.inn} · erid: {offer.erid}
                        </p>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
              Оценивайте свои финансовые возможности и риски. Информационный сервис «Опора» не является кредитором; решение по заявке и итоговую ПСК определяет МФО.
            </p>
          </div>
        </div>
      )}

      {nextOffer?.repayment && (
        <aside data-mobile-offer-sticky data-offer-follow-up={activated || undefined} aria-label="Предложение МФО" className={`fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white shadow-[0_-4px_16px_rgb(15_23_42_/_0.08)] ${activated ? '' : 'md:hidden'}`}>
          <div className="mx-auto flex max-w-md items-center gap-2 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <div className="min-w-0 flex-1">
              {activated && <p className="mb-1 text-xs leading-tight text-slate-700">Повысьте шанс одобрения — выберите ещё 1–2 МФО из реестра ЦБ</p>}
              <p className="truncate text-sm font-semibold leading-tight" title={nextOffer.offer.title}>{nextOffer.offer.title}</p>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
                <span>Реклама</span>
                {nextOffer.zeroPercentApplied && <span className="rounded bg-teal-50 px-1.5 font-semibold text-teal-900">0%</span>}
              </div>
            </div>
            <PartnerGoLink
              href={partnerGoHref(nextOffer.offer.id, pageSlug, calcSegment, nextOffer.position)}
              metrikaCounterId={metrikaCounterId} onActivate={() => recordClick(nextOffer.offer.id)}
              className="inline-flex min-h-11 min-w-0 max-w-[55%] items-center justify-center rounded-xl bg-teal-800 px-3 py-2 text-center text-sm font-semibold leading-tight text-white hover:bg-teal-900"
            >
              Забрать {rub.format(nextOffer.repayment.amountRub)} →
            </PartnerGoLink>
            <button type="button" aria-label="Закрыть предложение" onClick={dismiss} className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100">
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        </aside>
      )}
    </>
  );
}
