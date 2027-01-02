import type { Metadata } from 'next';
import { getSiteOrigin } from '../env';
import type { PageCluster } from './page-record';

export const clusterPaths = {
  calculator: '/kalkulyator',
  bfl_city: '/bankrotstvo',
  scenario: '/scenarii',
  mfo_intent: '/zaimy',
} as const satisfies Record<PageCluster, string>;

export const sitePaths = {
  home: '/',
  about: '/about',
  privacy: '/privacy',
  contacts: '/contacts',
  methodology: '/metodologiya',
  researchReform2027: '/issledovaniya/reforma-mfo-2026-2027',
} as const;
export const comparisonPath = '/kalkulyator/mfo-ili-kreditnaya-karta';
export const creditCardsHubPath = '/zaimy/kreditnye-karty-s-lgotnym-periodom';
export const documentBuilderPath = '/kalkulyator/konstruktor-zayavleniy';
export const documentBuilderSlugs = [
  'otmena-sudebnogo-prikaza',
  'sohranenie-pm-cherez-sud',
  'vozvrat-strahovki-mfo',
  'vozvrat-podpiski-brokera',
  'otkaz-ot-zvonkov-kollektorov',
] as const;
export type DocumentBuilderSlug = (typeof documentBuilderSlugs)[number];
export const documentBuilderPaths = {
  'otmena-sudebnogo-prikaza': `${documentBuilderPath}/otmena-sudebnogo-prikaza`,
  'sohranenie-pm-cherez-sud': `${documentBuilderPath}/sohranenie-pm-cherez-sud`,
  'vozvrat-strahovki-mfo': `${documentBuilderPath}/vozvrat-strahovki-mfo`,
  'vozvrat-podpiski-brokera': `${documentBuilderPath}/vozvrat-podpiski-brokera`,
  'otkaz-ot-zvonkov-kollektorov': `${documentBuilderPath}/otkaz-ot-zvonkov-kollektorov`,
} as const satisfies Record<DocumentBuilderSlug, string>;
export function documentBuilderTemplatePath(slug: DocumentBuilderSlug): string {
  return documentBuilderPaths[slug];
}
export const newsHubPath = '/novosti';
export const newsRssPath = '/novosti/rss.xml';
export const newsSitemapPath = '/sitemap-novosti.xml';
export function newsArticlePath(slug: string): string {
  return `${newsHubPath}/${slug}`;
}
export function newsCategoryPath(category: string): string {
  return `${newsHubPath}/rubrika/${category}`;
}
export const mfoDirectorySitemapPath = '/sitemap-mfo.xml';
export const mfoDirectoryStaticPaths = [
  '/mfo',
  '/mfo/mfk',
  '/mfo/mkk',
  '/mfo/bez-zhalob',
  '/mfo/s-ebs',
] as const;
export function mfoEntityPath(slug: string): string {
  return `/mfo/${slug}`;
}
export const sitemapIndexPath = '/sitemap.xml';
export const calculatorPaths = {
  bfl: '/kalkulyator/bankrotstvo',
  mfo_cap: '/kalkulyator/pereplata-mfo',
  mfo_scoring: '/kalkulyator/podbor-zaima',
  mfo_eligibility: '/kalkulyator/proverka-545-fz',
  fssp_pm: '/kalkulyator/kalkulyator-uderzhaniya-fssp-pm',
  mfo_checker: '/kalkulyator/proverit-mfo',
} as const;

export function pseoPath(cluster: PageCluster, slug: string) {
  return `${clusterPaths[cluster]}/${slug}`;
}

export function canonicalMetadata(path: string): Pick<Metadata, 'alternates'> {
  return { alternates: { canonical: new URL(path, getSiteOrigin()).href } };
}
