'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { documentBuilderPath } from '@/lib/pseo/urls';
import { loadMetrika, metrikaPageUrl } from '@/lib/metrika';

export function MetrikaCounter({ counterId }: { counterId: number }) {
  const pathname = usePathname();
  const previous = useRef<{ pathname: string; url: string } | null>(null);

  useEffect(() => {
    if (pathname === documentBuilderPath || pathname === '/kalkulyator/vozvrat-strahovki-mfo' || previous.current?.pathname === pathname) return;

    try {
      const url = metrikaPageUrl(pathname);
      const referer = previous.current?.url ?? document.referrer.replace(/[?#].*$/, '');
      loadMetrika(counterId)(counterId, 'hit', url, { referer });
      previous.current = { pathname, url };
    } catch {
      // Pages and calculators remain usable when analytics is unavailable.
    }
  }, [counterId, pathname]);

  return null;
}
