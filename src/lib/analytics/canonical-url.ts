import { clusterPaths } from '@/lib/pseo/urls';

const KNOWN_HOSTS = new Set(['opora-dolg.ru', 'www.opora-dolg.ru', 'localhost', '127.0.0.1']);

export function normalizeCanonicalPath(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/';

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    if (!KNOWN_HOSTS.has(host) && !host.endsWith('.opora-dolg.ru')) {
      throw new Error(`Unexpected host in canonical URL normalization: ${host}`);
    }
    pathname = url.pathname;
  } else {
    const withoutHost = trimmed.replace(/^(?:www\.)?opora-dolg\.ru(?=\/|$)/i, '');
    const beforeHash = withoutHost.split('#')[0] ?? '';
    pathname = beforeHash.split('?')[0] ?? '';
  }

  let normalized = pathname.replace(/\/{2,}/g, '/');
  if (!normalized.startsWith('/')) {
    normalized = `/${normalized}`;
  }
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized || '/';
}

export type CanonicalCluster = 'mfo_intent' | 'bfl_city' | 'scenario' | 'calculator' | 'hub' | 'other';

export function canonicalPathToCluster(canonicalPath: string): CanonicalCluster {
  if (canonicalPath === '/' || canonicalPath === clusterPaths.mfo_intent || canonicalPath === clusterPaths.bfl_city ||
      canonicalPath === clusterPaths.scenario || canonicalPath === clusterPaths.calculator) {
    return 'hub';
  }
  if (canonicalPath.startsWith(`${clusterPaths.mfo_intent}/`)) return 'mfo_intent';
  if (canonicalPath.startsWith(`${clusterPaths.bfl_city}/`)) return 'bfl_city';
  if (canonicalPath.startsWith(`${clusterPaths.scenario}/`)) return 'scenario';
  if (canonicalPath.startsWith(`${clusterPaths.calculator}/`)) return 'calculator';
  return 'other';
}

const staticCalculatorSlugs = new Set([
  'bankrotstvo',
  'pereplata-mfo',
  'podbor-zaima',
  'proverka-545-fz',
  'mfo-ili-kreditnaya-karta',
  'konstruktor-zayavleniy',
]);

export function pageSlugToCanonicalPath(pageSlug: string): string {
  const trimmed = pageSlug.trim();
  if (!trimmed || trimmed === 'direct' || trimmed === 'home') return '/';
  if (trimmed === 'zaimy-hub') return '/zaimy';
  if (trimmed === 'mfo-directory') return '/mfo';
  if (trimmed === 'novosti') return '/novosti';
  if (trimmed === 'otpiska') return '/otpiska';
  if (trimmed === 'fssp-pm') return '/kalkulyator/kalkulyator-uderzhaniya-fssp-pm';
  if (trimmed === 'proverit-mfo') return '/kalkulyator/proverit-mfo';
  if (trimmed === 'tg-bot') return '/tg-bot';
  if (trimmed.startsWith('/')) return normalizeCanonicalPath(trimmed);
  if (staticCalculatorSlugs.has(trimmed)) return `/kalkulyator/${trimmed}`;
  if (trimmed.startsWith('mfo-')) return `/mfo/${trimmed.slice('mfo-'.length)}`;
  if (trimmed.startsWith('doc-')) return `/kalkulyator/konstruktor-zayavleniy/${trimmed.slice('doc-'.length)}`;
  if (trimmed.startsWith('news-')) return `/novosti/${trimmed.slice('news-'.length)}`;
  if (trimmed.startsWith('otpiska-')) return `/otpiska/${trimmed.slice('otpiska-'.length)}`;
  if (trimmed.startsWith('zaimy-')) return `/zaimy/${trimmed.slice('zaimy-'.length)}`;
  if (trimmed.startsWith('bankrotstvo-')) return `/bankrotstvo/${trimmed.slice('bankrotstvo-'.length)}`;
  if (trimmed.startsWith('scenarii-')) return `/scenarii/${trimmed.slice('scenarii-'.length)}`;
  if (trimmed.startsWith('kalkulyator-')) return `/kalkulyator/${trimmed.slice('kalkulyator-'.length)}`;
  return `/zaimy/${trimmed}`;
}
