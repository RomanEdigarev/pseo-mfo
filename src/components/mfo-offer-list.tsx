'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { z } from 'zod';
import { MfoRepaymentEstimate } from '@/components/mfo-repayment-estimate';
import { OfferCard } from '@/components/offer-card';
import { PartnerGoLink } from '@/components/partner-go-link';
import type { MfoOfferRepayment } from '@/lib/finance/mfo-offer-repayment';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getOfferListScores } from '@/lib/mfo/offer-list-scores';
import { partnerGoHref } from '@/lib/partner-tracking';

const clickedKey = 'opora_clicked_offers';
const dismissedKey = 'opora_offer_bar_dismissed';
const offerIds = z.array(z.number().int().positive());
const rub = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2 });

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
  const firstItem = useRef<HTMLLIElement>(null);
  const firstOfferId = items[0]?.offer.id;
  const List = ordered ? 'ol' : 'ul';
  const listScores = loanIntent ? getOfferListScores(pageSlug, items.map(({ offer }) => offer.id)) : undefined;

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

  const nextOffer = loanIntent && (activated || pastFirstCta) && !dismissed && !updating
    ? items.find(({ offer, repayment }) => repayment && !clicked.includes(offer.id))
    : undefined;

  return (
    <>
      <List inert={updating || undefined} className={`mt-3 space-y-3 ${loanIntent && !ordered ? 'max-md:mt-2' : ''}`}>
        {items.map(({ offer, position, zeroPercentApplied, repayment, children }, index) => (
          <li key={offer.id} ref={loanIntent && index === 0 ? firstItem : undefined}>
            <OfferCard
              offer={offer} pageSlug={pageSlug} calcSegment={calcSegment} position={position} zeroPercentApplied={zeroPercentApplied}
              metrikaCounterId={metrikaCounterId} compactOnMobile={loanIntent && !ordered}
              showTermsMatch={showTermsMatch}
              listScore={listScores?.[index]}
              adMarkingInFooter={loanIntent}
              updating={updating}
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
        ))}
      </List>
      {loanIntent && items.length > 0 && (
        <p className="mt-2 text-xs text-slate-600">Рейтинг — условный балл. Решение по заявке принимает МФО</p>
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
