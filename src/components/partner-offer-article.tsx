'use client';

import type { MouseEvent, ReactNode } from 'react';

const interactive = 'a, button, input, select, textarea, label, summary, [contenteditable], [tabindex], [role="button"], [role="link"]';

export function PartnerOfferArticle({ className, children }: { className: string; children: ReactNode }) {
  function openOffer(event: MouseEvent<HTMLElement>) {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(interactive)) {
      event.stopPropagation();
      return;
    }
    if (event.defaultPrevented || !target?.closest('[data-offer-click-area]') || window.getSelection()?.isCollapsed === false) return;

    // Keep the native link responsible for both opening the tab and recording the goal.
    event.currentTarget.querySelector<HTMLAnchorElement>('[data-partner-go-link]')?.click();
  }

  return (
    <article className={`${className} transition-shadow has-[[data-offer-click-area]:hover]:border-teal-700/30 has-[[data-offer-click-area]:hover]:shadow-sm has-[[data-offer-click-area]:active]:shadow-inner`} onClick={openOffer}>
      {children}
    </article>
  );
}
