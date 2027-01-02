'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import {
  PostClickMulticlickBar,
  useMulticlickState,
} from '@/components/monetization/post-click-multiclick-bar';
import { OfferCard, type OfferCardOffer } from '@/components/offer-card';
import { toSafeAttributionPageSlug } from '@/lib/monetization/contextual-offers';
import type { CalcSegment } from '@/lib/partner-tracking';

export interface ContextualOfferStripProps {
  offers: readonly OfferCardOffer[];
  pageSlug: string;
  calcSegment: CalcSegment;
  heading: string;
  subheading?: string;
  ctaHref?: string;
  ctaLabel?: string;
  metrikaCounterId?: number | null;
  layout?: 'grid' | 'stack';
  className?: string;
}

export function ContextualOfferStrip({
  offers,
  pageSlug,
  calcSegment,
  heading,
  subheading,
  ctaHref,
  ctaLabel,
  metrikaCounterId,
  layout = 'grid',
  className = '',
}: ContextualOfferStripProps) {
  const {
    clickedIds,
    dismissed,
    activated,
    returnedFromTab,
    recordClick,
    dismiss,
  } = useMulticlickState(offers.length > 1);

  const multiclickCandidates = useMemo(
    () =>
      offers.map((offer, index) => ({
        offer,
        position: index + 1,
        zeroPercentApplied: offer.category === 'mfo' && Boolean(offer.firstLoanPromotion),
      })),
    [offers],
  );

  if (offers.length === 0) return null;

  const safePageSlug = toSafeAttributionPageSlug(pageSlug);
  const listClass =
    layout === 'stack'
      ? 'mt-4 space-y-3'
      : offers.length >= 3
        ? 'mt-4 grid gap-3 lg:grid-cols-2'
        : 'mt-4 grid gap-3 md:grid-cols-2';

  return (
    <section
      aria-label={heading}
      data-contextual-offer-strip={calcSegment}
      className={`rounded-2xl border border-teal-800/15 bg-white p-4 shadow-xs sm:p-5 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-800">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
            Проверенные предложения · реестр ЦБ РФ
          </p>
          <h2 className="mt-1 text-lg font-semibold leading-snug text-slate-900 sm:text-xl">
            {heading}
          </h2>
          {subheading && (
            <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
              {subheading}
            </p>
          )}
        </div>

        {ctaHref && ctaLabel && (
          <Link
            href={ctaHref}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-950 hover:underline sm:text-sm"
          >
            {ctaLabel}
            <ArrowRight aria-hidden="true" className="size-3.5 shrink-0" />
          </Link>
        )}
      </div>

      <ul className={listClass}>
        {offers.map((offer, index) => (
          <li
            key={offer.id}
            className={
              layout === 'grid' && offers.length === 3 && index === 2
                ? 'min-w-0 lg:col-span-2'
                : 'min-w-0'
            }
          >
            <OfferCard
              offer={offer}
              pageSlug={safePageSlug}
              calcSegment={calcSegment}
              position={index + 1}
              zeroPercentApplied={offer.category === 'mfo' && Boolean(offer.firstLoanPromotion)}
              metrikaCounterId={metrikaCounterId}
              compactOnMobile
              adMarkingInFooter
              application={{ onActivate: () => recordClick(offer.id) }}
            />
          </li>
        ))}
      </ul>

      {offers.length > 1 && (
        <PostClickMulticlickBar
          candidates={multiclickCandidates}
          clickedIds={clickedIds}
          pageSlug={safePageSlug}
          calcSegment={calcSegment}
          metrikaCounterId={metrikaCounterId}
          activated={activated}
          returnedFromTab={returnedFromTab}
          dismissed={dismissed}
          onOfferClick={recordClick}
          onDismiss={dismiss}
        />
      )}
    </section>
  );
}
