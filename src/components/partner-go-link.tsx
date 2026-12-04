'use client';

import type { MouseEvent, ReactNode } from 'react';
import { sendMetrikaGoal } from '@/lib/metrika';

export function PartnerGoLink({ href, className, metrikaCounterId, newTab = false, onActivate, children }: {
  href: string;
  className?: string;
  metrikaCounterId?: number | null;
  newTab?: boolean;
  onActivate?: () => void;
  children: ReactNode;
}) {
  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented) return;
    if (newTab) event.stopPropagation();
    onActivate?.();
    sendMetrikaGoal(metrikaCounterId ?? null, 'offer_click');
  }

  return (
    <a
      href={href}
      rel={newTab ? 'nofollow sponsored noopener' : 'nofollow sponsored'}
      target={newTab ? '_blank' : undefined}
      data-partner-go-link={newTab || undefined}
      className={className}
      onClick={activate}
      onAuxClick={newTab ? (event) => { if (event.button === 1) activate(event); } : undefined}
    >
      {children}
    </a>
  );
}
