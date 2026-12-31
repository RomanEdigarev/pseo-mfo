'use client';

import { useState } from 'react';
import { resolveOfferVisual } from '@/lib/mfo/offer-logos';
import type { PublicOffer } from '@/lib/offer-publication';

const SIZE_MAP = {
  sm: { box: 'size-8 rounded-lg', img: 24, text: 'text-[11px]' },
  md: { box: 'size-9 rounded-xl', img: 28, text: 'text-xs' },
  lg: { box: 'size-11 rounded-xl', img: 34, text: 'text-sm' },
} as const;

/**
 * Компактный квадратный логотип партнёрского оффера (локальный файл из `public/logos/offers/`
 * с детерминированной монограммой-fallback и нулевым CLS).
 */
export function OfferLogo({
  slug,
  title,
  category,
  size = 'md',
}: {
  slug?: string | null;
  title: string;
  category?: PublicOffer['category'];
  size?: keyof typeof SIZE_MAP;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const visual = resolveOfferVisual({ slug, title, category });
  const dims = SIZE_MAP[size];

  if (visual.kind === 'image' && !imgFailed) {
    return (
      <span
        aria-hidden="true"
        data-offer-logo="image"
        data-offer-logo-key={visual.brandKey}
        className={`grid shrink-0 place-items-center overflow-hidden border border-slate-200/90 bg-white p-1 shadow-2xs ${dims.box}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={visual.src}
          alt=""
          width={dims.img}
          height={dims.img}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-contain"
        />
      </span>
    );
  }

  const mono = visual.kind === 'image' ? visual.fallbackMonogram : visual;
  const letterClass = mono.letters.length >= 3 ? 'text-[10px] tracking-tight' : dims.text;

  return (
    <span
      aria-hidden="true"
      data-offer-logo="monogram"
      className={`grid shrink-0 select-none place-items-center border font-bold leading-none ${dims.box} ${mono.bgClass} ${mono.textClass} ${mono.borderClass} ${letterClass}`}
    >
      {mono.letters}
    </span>
  );
}
