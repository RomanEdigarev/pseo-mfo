'use client';

import type { MouseEvent, ReactNode } from 'react';
import { sendMetrikaGoal } from '@/lib/metrika';

export function PartnerGoLink({ href, className, metrikaCounterId, onActivate, children }: {
  href: string;
  className?: string;
  metrikaCounterId?: number | null;
  onActivate?: () => void;
  children: ReactNode;
}) {
  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented) return;
    event.stopPropagation();
    onActivate?.();
    sendMetrikaGoal(metrikaCounterId ?? null, 'offer_click');
  }

  return (
    <a
      href={href}
      rel="noopener noreferrer nofollow sponsored"
      target="_blank"
      data-partner-go-link
      className={className}
      onClick={activate}
      onAuxClick={(event) => { if (event.button === 1) activate(event); }}
    >
      {children}
    </a>
  );
}
