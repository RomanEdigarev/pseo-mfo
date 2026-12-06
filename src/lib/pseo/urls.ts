import type { Metadata } from 'next';
import { getSiteOrigin } from '@/lib/env';
import type { PageCluster } from './page-record';

export const clusterPaths = {
  calculator: '/kalkulyator',
  bfl_city: '/bankrotstvo',
  scenario: '/scenarii',
  mfo_intent: '/zaimy',
} as const satisfies Record<PageCluster, string>;

export const sitePaths = { home: '/', about: '/about', privacy: '/privacy', contacts: '/contacts', methodology: '/metodologiya' } as const;
export const sitemapIndexPath = '/sitemap.xml';
export const calculatorPaths = {
  bfl: '/kalkulyator/bankrotstvo',
  mfo_cap: '/kalkulyator/pereplata-mfo',
  mfo_scoring: '/kalkulyator/podbor-zaima',
  mfo_eligibility: '/kalkulyator/proverka-545-fz',
} as const;

export function pseoPath(cluster: PageCluster, slug: string) {
  return `${clusterPaths[cluster]}/${slug}`;
}

export function canonicalMetadata(path: string): Pick<Metadata, 'alternates'> {
  return { alternates: { canonical: new URL(path, getSiteOrigin()).href } };
}
