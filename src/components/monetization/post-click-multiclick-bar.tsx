'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { OfferLogo } from '@/components/offer-logo';
import { PartnerGoLink } from '@/components/partner-go-link';
import { toSafeAttributionPageSlug } from '@/lib/monetization/contextual-offers';
import {
  CLICKED_OFFERS_STORAGE_KEY,
  CLICKED_OFFERS_SYNC_EVENT,
  dismissMulticlickBar,
  formatMulticlickCtaLabel,
  getMulticlickHeading,
  isMulticlickBarDismissed,
  pickNextMulticlickOffers,
  readClickedOfferIds,
  recordClickedOfferId,
  type MulticlickCandidate,
} from '@/lib/monetization/multiclick';
import { partnerGoHref, type CalcSegment } from '@/lib/partner-tracking';

export interface MulticlickState {
  clickedIds: number[];
  dismissed: boolean;
  activated: boolean;
  returnedFromTab: boolean;
  recordClick: (offerId: number) => void;
  dismiss: () => void;
}

/**
 * Управляет состоянием мультиклика на витрине:
 * - синхронизирует кликнутые офферы через localStorage и кросс-компонентное событие;
 * - отслеживает возврат на вкладку (`visibilitychange === 'visible'` и `blur -> focus`)
 *   после перехода на анкету партнёра, раскрывая доп. предложения.
 */
export function useMulticlickState(enabled = true): MulticlickState {
  const [clickedIds, setClickedIds] = useState<number[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const [activated, setActivated] = useState(false);
  const [returnedFromTab, setReturnedFromTab] = useState(false);

  const hasClickedInSessionRef = useRef(false);
  const leftTabAfterClickRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;

    setClickedIds(readClickedOfferIds());
    setDismissed(isMulticlickBarDismissed());

    function handleStorage(event: StorageEvent) {
      if (event.key === CLICKED_OFFERS_STORAGE_KEY || event.key === null) {
        setClickedIds(readClickedOfferIds());
      }
    }

    function handleCustomSync() {
      setClickedIds(readClickedOfferIds());
    }

    window.addEventListener('storage', handleStorage);
    window.addEventListener(CLICKED_OFFERS_SYNC_EVENT, handleCustomSync);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(CLICKED_OFFERS_SYNC_EVENT, handleCustomSync);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || dismissed) return;

    function handleVisibilityChange() {
      if (!hasClickedInSessionRef.current) return;
      if (document.visibilityState === 'hidden') {
        leftTabAfterClickRef.current = true;
        return;
      }
      if (document.visibilityState === 'visible' && leftTabAfterClickRef.current) {
        leftTabAfterClickRef.current = false;
        setReturnedFromTab(true);
        setActivated(true);
      }
    }

    function handleWindowBlur() {
      if (hasClickedInSessionRef.current) {
        leftTabAfterClickRef.current = true;
      }
    }

    function handleWindowFocus() {
      if (hasClickedInSessionRef.current && leftTabAfterClickRef.current) {
        leftTabAfterClickRef.current = false;
        setReturnedFromTab(true);
        setActivated(true);
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, [enabled, dismissed]);

  const recordClick = useCallback((offerId: number) => {
    const next = recordClickedOfferId(offerId);
    hasClickedInSessionRef.current = true;
    window.setTimeout(() => {
      setClickedIds((previous) => [...new Set([...previous, ...next])]);
      setActivated(true);
    }, 0);
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    dismissMulticlickBar();
  }, []);

  return {
    clickedIds,
    dismissed,
    activated,
    returnedFromTab,
    recordClick,
    dismiss,
  };
}

export interface PostClickMulticlickBarProps {
  candidates: readonly MulticlickCandidate[];
  clickedIds: readonly number[];
  pageSlug: string;
  calcSegment: CalcSegment;
  metrikaCounterId?: number | null;
  activated: boolean;
  returnedFromTab?: boolean;
  showMobileScrollPreview?: boolean;
  dismissed: boolean;
  suppressed?: boolean;
  onOfferClick: (offerId: number) => void;
  onDismiss: () => void;
}

/**
 * Универсальная фиксированная панель дожима (мультиклика) для всех витрин.
 * - До первого клика: опционально показывает 1 карточку только на мобильном скролле (`showMobileScrollPreview`).
 * - После клика или возврата на вкладку: показывает до 2 ещё не кликнутых предложений
 *   на мобильных и десктопах с полной маркировкой 38-ФЗ и `rel="nofollow sponsored"`.
 */
export function PostClickMulticlickBar({
  candidates,
  clickedIds,
  pageSlug,
  calcSegment,
  metrikaCounterId,
  activated,
  returnedFromTab = false,
  showMobileScrollPreview = false,
  dismissed,
  suppressed = false,
  onOfferClick,
  onDismiss,
}: PostClickMulticlickBarProps) {
  if (suppressed || dismissed) return null;

  const isFollowUp = activated || returnedFromTab;
  if (!isFollowUp && !showMobileScrollPreview) return null;

  const nextOffers = pickNextMulticlickOffers(candidates, clickedIds, isFollowUp ? 2 : 1);
  if (nextOffers.length === 0) return null;

  const safePageSlug = toSafeAttributionPageSlug(pageSlug);
  const heading = getMulticlickHeading(nextOffers, returnedFromTab);
  const single = nextOffers.length === 1 ? nextOffers[0] : null;

  return (
    <aside
      data-mobile-offer-sticky
      data-offer-follow-up={isFollowUp || undefined}
      data-multiclick-returned={returnedFromTab || undefined}
      aria-label={isFollowUp ? 'Дополнительные предложения' : 'Предложение МФО'}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-teal-800/20 bg-white/95 shadow-[0_-6px_20px_rgb(15_23_42_/_0.10)] backdrop-blur-xs ${
        isFollowUp ? '' : 'md:hidden'
      }`}
    >
      {single ? (
        <div className="mx-auto max-w-2xl px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {isFollowUp && (
            <p className="mb-1.5 text-xs font-semibold leading-tight text-teal-950">
              {heading}
            </p>
          )}
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <OfferLogo
                slug={single.offer.slug}
                title={single.offer.title}
                category={single.offer.category}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-sm font-semibold leading-tight text-slate-900"
                  title={single.offer.title}
                >
                  {single.offer.title}
                </p>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span
                    className="truncate"
                    title={`Реклама · ${single.offer.legalEntity} · erid: ${single.offer.erid}`}
                  >
                    Реклама · {single.offer.legalEntity}
                  </span>
                  {single.zeroPercentApplied && (
                    <span className="shrink-0 rounded bg-teal-50 px-1.5 font-semibold text-teal-900">
                      0%
                    </span>
                  )}
                </div>
              </div>
            </div>

            <PartnerGoLink
              href={partnerGoHref(single.offer.id, safePageSlug, calcSegment, single.position)}
              metrikaCounterId={metrikaCounterId}
              onActivate={() => onOfferClick(single.offer.id)}
              className="inline-flex min-h-11 min-w-0 max-w-[52%] shrink-0 items-center justify-center rounded-xl bg-teal-800 px-3 py-2 text-center text-xs font-semibold leading-tight text-white transition hover:bg-teal-900 sm:text-sm"
            >
              {formatMulticlickCtaLabel(single, false)}
            </PartnerGoLink>

            <button
              type="button"
              aria-label="Закрыть предложение"
              onClick={onDismiss}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-3xl px-3 pt-2 pb-[max(0.55rem,env(safe-area-inset-bottom))]">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="min-w-0 text-xs font-semibold leading-tight text-teal-950">
              {heading}
            </p>
            <button
              type="button"
              aria-label="Закрыть предложения"
              onClick={onDismiss}
              className="grid size-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>

          <ul className="grid grid-cols-2 gap-2 sm:gap-2.5">
            {nextOffers.map((item) => (
              <li
                key={item.offer.id}
                data-multiclick-offer-item={item.offer.id}
                className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/80 p-2 sm:flex sm:items-center sm:justify-between sm:gap-2.5 sm:px-3 sm:py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="truncate text-xs font-bold leading-tight text-slate-900 sm:text-sm"
                      title={item.offer.title}
                    >
                      {item.offer.title}
                    </span>
                    {item.zeroPercentApplied && (
                      <span className="shrink-0 rounded bg-teal-50 px-1 py-px text-[10px] font-bold text-teal-900">
                        0%
                      </span>
                    )}
                  </div>
                  <p
                    className="mt-0.5 truncate text-[10px] leading-tight text-slate-500"
                    title={`Реклама · ${item.offer.legalEntity} · erid: ${item.offer.erid}`}
                  >
                    Реклама · {item.offer.legalEntity}
                  </p>
                </div>

                <div className="mt-1.5 sm:mt-0 sm:shrink-0">
                  <PartnerGoLink
                    href={partnerGoHref(item.offer.id, safePageSlug, calcSegment, item.position)}
                    metrikaCounterId={metrikaCounterId}
                    onActivate={() => onOfferClick(item.offer.id)}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-teal-800 px-2 py-1.5 text-center text-xs font-semibold leading-tight text-white transition hover:bg-teal-900 sm:w-auto sm:px-3"
                  >
                    {formatMulticlickCtaLabel(item, true)}
                  </PartnerGoLink>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
