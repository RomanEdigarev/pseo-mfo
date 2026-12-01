'use client';

import type { ReactNode } from 'react';
import { sendMetrikaGoal } from '@/lib/metrika';

export function PartnerGoLink({ href, className, metrikaCounterId, children }: {
  href: string;
  className?: string;
  metrikaCounterId?: number | null;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      rel="nofollow sponsored"
      className={className}
      onClick={() => { sendMetrikaGoal(metrikaCounterId ?? null, 'offer_click'); }}
    >
      {children}
    </a>
  );
}
