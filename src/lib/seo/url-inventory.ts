import { readFileSync } from 'node:fs';
import path from 'node:path';
import { normalizeCanonicalPath } from '@/lib/analytics/canonical-url';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { getIndexableMfoEntities, getMfoDirectoryStats } from '@/lib/mfo/directory-store';
import { getIntentPreview, getMfoIntentPreset } from '@/lib/mfo/intent';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { loadMfoCatalog } from '@/lib/mfo/load-catalog';
import type { PublicOffer } from '@/lib/offer-publication';
import {
  calculatorPaths,
  clusterPaths,
  comparisonPath,
  documentBuilderPath,
  documentBuilderPaths,
  mfoDirectoryStaticPaths,
  mfoEntityPath,
  newsHubPath,
  pseoPath,
  sitePaths,
} from '@/lib/pseo/urls';
import type { CostExample, PageCluster, PageFilters } from '@/lib/pseo/page-record';
import { computePageContentHash, type ContentHashOfferInput } from './content-hash';

export const YANDEX_EXCLUDED_REASONS = [
  'LOW_QUALITY',
  'DUPLICATE',
  'NOT_CANONICAL',
  'CLEAN_PARAMS',
  'NO_INDEX',
  'ROBOTS_TXT',
  'HTTP_ERROR',
  'REDIRECT',
  'NOTHING_FOUND',
  'FORBIDDEN',
  'TIMEOUT',
  'DNS_ERROR',
  'WRONG_CONTENT_TYPE',
  'NOT_INDEXED',
] as const;

export type YandexExcludedReason = (typeof YANDEX_EXCLUDED_REASONS)[number];

export const INDEX_HEALTH_STATUSES = [
  'HEALTHY',
  'DISCOVERED_NOT_CRAWLED',
  'CRAWLED_NOT_INDEXED',
  'DUPLICATE_CANONICAL',
  'LOW_QUALITY_SIGNAL',
  'TECHNICAL_BLOCK',
  'NO_DEMAND_YET',
  'UNKNOWN',
] as const;

export type IndexHealthStatus = (typeof INDEX_HEALTH_STATUSES)[number];

export type InventoryCluster =
  | 'site'
  | 'calculator'
  | 'bfl_city'
  | 'scenario'
  | 'mfo_intent'
  | 'mfo_directory'
  | 'news'
  | 'other';
export type InventoryWave = 'static' | 'existing_55' | 'T5-18' | 'mfo_dir' | 'other';

export interface UrlInventoryInputItem {
  canonicalPath: string;
  cluster: InventoryCluster;
  wave: InventoryWave;
  publishedAt: string | null;
  contentHash: string;
  activeOffersCount: number;
  hasEmptyShowcase: boolean;
  inSitemap: boolean;
  declaredCanonical: string | null;
  httpStatus: number | null;
  redirectChain: string[];
  robotsAllowed?: boolean;
  yandexInSearch: boolean | null;
  yandexExcludedReason: YandexExcludedReason | null;
  googleVerdict: string | null;
  googleCanonical: string | null;
  googleExcludedReason?: string | null;
  lastCrawlAt: string | null;
  impressions28d: number | null;
  clicks28d: number | null;
  apiError?: boolean;
}

export interface UrlInventoryItem {
  canonicalPath: string;
  cluster: InventoryCluster;
  wave: InventoryWave;
  publishedAt: string | null;
  contentHash: string;
  activeOffersCount: number;
  hasEmptyShowcase: boolean;
  inSitemap: boolean;
  declaredCanonical: string | null;
  httpStatus: number | null;
  redirectChain: string[];
  yandexInSearch: boolean | null;
  yandexExcludedReason: YandexExcludedReason | null;
  googleVerdict: string | null;
  googleCanonical: string | null;
  lastCrawlAt: string | null;
  impressions28d: number | null;
  clicks28d: number | null;
  indexHealthStatus: IndexHealthStatus;
}

const TECHNICAL_YANDEX_REASONS = new Set<YandexExcludedReason>([
  'HTTP_ERROR',
  'ROBOTS_TXT',
  'NO_INDEX',
  'REDIRECT',
  'NOTHING_FOUND',
  'FORBIDDEN',
  'TIMEOUT',
  'DNS_ERROR',
  'WRONG_CONTENT_TYPE',
]);

const DUPLICATE_YANDEX_REASONS = new Set<YandexExcludedReason>([
  'DUPLICATE',
  'NOT_CANONICAL',
  'CLEAN_PARAMS',
]);

export function parseYandexExcludedReason(raw: string | null | undefined): YandexExcludedReason | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  return (YANDEX_EXCLUDED_REASONS as readonly string[]).includes(upper)
    ? (upper as YandexExcludedReason)
    : null;
}

function normalizeOptionalPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return normalizeCanonicalPath(raw);
  } catch {
    return null;
  }
}

export function classifyIndexHealth(input: {
  canonicalPath: string;
  inSitemap: boolean;
  httpStatus: number | null;
  redirectChain: readonly string[];
  robotsAllowed?: boolean;
  declaredCanonical: string | null;
  yandexInSearch: boolean | null;
  yandexExcludedReason: YandexExcludedReason | null;
  googleVerdict: string | null;
  googleCanonical: string | null;
  googleExcludedReason?: string | null;
  lastCrawlAt: string | null;
  impressions28d: number | null;
  apiError?: boolean;
}): IndexHealthStatus {
  if (
    !input.inSitemap ||
    input.robotsAllowed === false ||
    input.redirectChain.length > 0 ||
    (input.httpStatus !== null && input.httpStatus >= 300) ||
    (input.yandexExcludedReason !== null && TECHNICAL_YANDEX_REASONS.has(input.yandexExcludedReason))
  ) {
    return 'TECHNICAL_BLOCK';
  }

  const googleReasonLower = (input.googleExcludedReason ?? '').toLowerCase();
  if (
    input.yandexExcludedReason === 'LOW_QUALITY' ||
    googleReasonLower.includes('soft 404') ||
    googleReasonLower.includes('low quality')
  ) {
    return 'LOW_QUALITY_SIGNAL';
  }

  const declaredPath = normalizeOptionalPath(input.declaredCanonical);
  const googleCanonicalPath = normalizeOptionalPath(input.googleCanonical);
  if (
    (input.yandexExcludedReason !== null && DUPLICATE_YANDEX_REASONS.has(input.yandexExcludedReason)) ||
    (declaredPath !== null && declaredPath !== input.canonicalPath) ||
    (googleCanonicalPath !== null && googleCanonicalPath !== input.canonicalPath) ||
    googleReasonLower.includes('duplicate') ||
    googleReasonLower.includes('canonical')
  ) {
    return 'DUPLICATE_CANONICAL';
  }

  if (input.googleVerdict === 'FAIL') {
    return 'TECHNICAL_BLOCK';
  }

  if (input.apiError || (input.yandexInSearch === null && input.googleVerdict === null)) {
    return 'UNKNOWN';
  }

  const isIndexed = input.yandexInSearch === true || input.googleVerdict === 'PASS';
  if (!isIndexed) {
    if (
      googleReasonLower.includes('discovered') ||
      (input.lastCrawlAt === null && input.yandexExcludedReason === 'NOT_INDEXED')
    ) {
      return 'DISCOVERED_NOT_CRAWLED';
    }
    return 'CRAWLED_NOT_INDEXED';
  }

  if (input.impressions28d !== null && input.impressions28d === 0) {
    return 'NO_DEMAND_YET';
  }

  return 'HEALTHY';
}

export function buildUrlInventory(items: readonly UrlInventoryInputItem[]): UrlInventoryItem[] {
  return items
    .map((item) => ({
      canonicalPath: item.canonicalPath,
      cluster: item.cluster,
      wave: item.wave,
      publishedAt: item.publishedAt,
      contentHash: item.contentHash,
      activeOffersCount: item.activeOffersCount,
      hasEmptyShowcase: item.hasEmptyShowcase,
      inSitemap: item.inSitemap,
      declaredCanonical: item.declaredCanonical,
      httpStatus: item.httpStatus,
      redirectChain: [...item.redirectChain],
      yandexInSearch: item.yandexInSearch,
      yandexExcludedReason: item.yandexExcludedReason,
      googleVerdict: item.googleVerdict,
      googleCanonical: item.googleCanonical,
      lastCrawlAt: item.lastCrawlAt,
      impressions28d: item.impressions28d,
      clicks28d: item.clicks28d,
      indexHealthStatus: classifyIndexHealth(item),
    }))
    .sort((a, b) => a.canonicalPath.localeCompare(b.canonicalPath));
}

export function getStaticInventoryPaths(
  options: { includeNewsHub?: boolean } = {},
): Array<{ canonicalPath: string; cluster: InventoryCluster }> {
  const entries: Array<{ canonicalPath: string; cluster: InventoryCluster }> = [
    ...Object.values(sitePaths).map((canonicalPath) => ({ canonicalPath, cluster: 'site' as const })),
    { canonicalPath: clusterPaths.mfo_intent, cluster: 'mfo_intent' as const },
    { canonicalPath: clusterPaths.bfl_city, cluster: 'bfl_city' as const },
    { canonicalPath: clusterPaths.scenario, cluster: 'scenario' as const },
    { canonicalPath: clusterPaths.calculator, cluster: 'calculator' as const },
    ...Object.values(calculatorPaths).map((canonicalPath) => ({ canonicalPath, cluster: 'calculator' as const })),
    { canonicalPath: comparisonPath, cluster: 'calculator' as const },
    ...(options.includeNewsHub ? [{ canonicalPath: newsHubPath, cluster: 'news' as const }] : []),
    { canonicalPath: documentBuilderPath, cluster: 'calculator' as const },
    ...Object.values(documentBuilderPaths).map((canonicalPath) => ({ canonicalPath, cluster: 'calculator' as const })),
  ];

  const deduped = new Map<string, InventoryCluster>();
  for (const entry of entries) {
    if (!deduped.has(entry.canonicalPath)) {
      deduped.set(entry.canonicalPath, entry.cluster);
    }
  }
  return [...deduped.entries()].map(([canonicalPath, cluster]) => ({ canonicalPath, cluster }));
}

export function loadWavePathSets(rootDir = process.cwd()): {
  existing55: Set<string>;
  t518: Set<string>;
} {
  const existing55 = new Set<string>();
  const t518 = new Set<string>();

  try {
    const bflPreview = JSON.parse(
      readFileSync(path.join(rootDir, 'src/db/generated-pages-preview.json'), 'utf8'),
    ) as Array<{ slug: string }>;
    for (const row of bflPreview) {
      existing55.add(pseoPath('bfl_city', row.slug.replace(/^bankrotstvo-/, '')));
    }
  } catch {
    // Optional preview file
  }

  try {
    const mfoPreview = JSON.parse(
      readFileSync(path.join(rootDir, 'src/db/generated-mfo-pages-preview.json'), 'utf8'),
    ) as Array<{ slug: string }>;
    for (const row of mfoPreview) {
      existing55.add(pseoPath('mfo_intent', row.slug.replace(/^zaimy-/, '')));
    }
  } catch {
    // Optional preview file
  }

  try {
    const t518Preview = JSON.parse(
      readFileSync(path.join(rootDir, 'src/db/generated-t5-18-pages.json'), 'utf8'),
    ) as {
      intents?: Array<{ slug: string }>;
      guides?: Array<{ cluster: 'scenario' | 'calculator'; slug: string }>;
    };
    for (const row of t518Preview.intents ?? []) {
      t518.add(pseoPath('mfo_intent', row.slug.replace(/^zaimy-/, '')));
    }
    for (const row of t518Preview.guides ?? []) {
      const prefix = row.cluster === 'scenario' ? /^scenarii-/ : /^kalkulyator-/;
      t518.add(pseoPath(row.cluster, row.slug.replace(prefix, '')));
    }
  } catch {
    // Optional preview file
  }

  return { existing55, t518 };
}

export function resolveWave(
  canonicalPath: string,
  cluster: InventoryCluster,
  waveSets: { existing55: ReadonlySet<string>; t518: ReadonlySet<string> },
): InventoryWave {
  if (waveSets.existing55.has(canonicalPath)) return 'existing_55';
  if (waveSets.t518.has(canonicalPath)) return 'T5-18';
  if (
    cluster === 'site' ||
    canonicalPath === comparisonPath ||
    canonicalPath === newsHubPath ||
    canonicalPath === documentBuilderPath ||
    Object.values(documentBuilderPaths).includes(canonicalPath as (typeof documentBuilderPaths)[keyof typeof documentBuilderPaths]) ||
    Object.values(clusterPaths).includes(canonicalPath as (typeof clusterPaths)[keyof typeof clusterPaths]) ||
    Object.values(calculatorPaths).includes(canonicalPath as (typeof calculatorPaths)[keyof typeof calculatorPaths])
  ) {
    return 'static';
  }
  return 'other';
}

export async function loadPublicOfferCatalogs(): Promise<{
  mfoCatalog: PublicMfoOffer[];
  partnerOffers: PublicOffer[];
}> {
  const [mfoCatalog, partnerOffers] = await Promise.all([
    loadMfoCatalog(true),
    loadPartnerOffers(['credit_card', 'refinance', 'bfl']),
  ]);
  return {
    mfoCatalog: mfoCatalog ?? [],
    partnerOffers: partnerOffers ?? [],
  };
}

export function extractCostExample(contentJson: unknown): CostExample | undefined {
  if (
    contentJson &&
    typeof contentJson === 'object' &&
    'kind' in contentJson &&
    contentJson.kind === 'mfo_intent' &&
    'costExample' in contentJson
  ) {
    return (contentJson as { costExample?: CostExample }).costExample;
  }
  return undefined;
}

export function isIndexablePseoPage(cluster: PageCluster, activeOffersCount: number): boolean {
  if (cluster === 'bfl_city' && activeOffersCount === 0) return false;
  return true;
}

export function matchPageActiveOffers(
  cluster: PageCluster,
  slug: string,
  rules: PageFilters,
  catalog: PublicMfoOffer[],
  options?: {
    partnerOffers?: PublicOffer[];
    costExample?: CostExample;
  },
): PublicOffer[] {
  if (cluster === 'bfl_city') {
    const partners = options?.partnerOffers ?? [];
    const cats = rules.categories.filter((c) => c !== 'mfo');
    if (cats.length > 0) {
      return partners.filter((o) => (cats as readonly string[]).includes(o.category));
    }
    return partners.filter((o) => o.category === 'bfl');
  }
  if (cluster !== 'mfo_intent') return [];
  const preset = getMfoIntentPreset(rules, options?.costExample);
  const alternatives = rules.categories.filter(
    (category): category is 'credit_card' | 'refinance' =>
      category === 'credit_card' || category === 'refinance',
  );
  if (!rules.categories.includes('mfo') && alternatives.length > 0) {
    const partners = options?.partnerOffers ?? [];
    return partners
      .filter(
        (offer) =>
          (alternatives as readonly string[]).includes(offer.category) &&
          preset.amountRub >= offer.minAmountRub &&
          preset.amountRub <= offer.maxAmountRub,
      )
      .slice(0, 6);
  }
  return getIntentPreview(catalog, preset, undefined, slug);
}

export function toContentHashOffers(matched: readonly PublicOffer[]): ContentHashOfferInput[] {
  return matched.map((offer) => ({
    id: offer.id,
    slug: 'slug' in offer && typeof offer.slug === 'string' ? offer.slug : String(offer.id),
    title: offer.title,
    dailyRatePct: 'dailyRatePct' in offer ? Number(offer.dailyRatePct) : 0,
    minAmountRub: offer.minAmountRub,
    maxAmountRub: offer.maxAmountRub,
    minTermDays: 'minTermDays' in offer && typeof offer.minTermDays === 'number' ? offer.minTermDays : 0,
    maxTermDays: 'maxTermDays' in offer && typeof offer.maxTermDays === 'number' ? offer.maxTermDays : 0,
    rateText: offer.rateText,
    pskText: offer.pskText,
    isZeroPercentFirstLoan: 'isZeroPercentFirstLoan' in offer ? Boolean(offer.isZeroPercentFirstLoan) : false,
    erid: offer.erid,
  }));
}

export function getMfoDirectoryInventoryEntries(): Array<{
  canonicalPath: string;
  contentHash: string;
  publishedAt: string | null;
}> {
  const entities = getIndexableMfoEntities();
  if (entities.length === 0) return [];
  const stats = getMfoDirectoryStats();
  const entries: Array<{ canonicalPath: string; contentHash: string; publishedAt: string | null }> = [];

  for (const hubPath of mfoDirectoryStaticPaths) {
    entries.push({
      canonicalPath: hubPath,
      contentHash: computePageContentHash({
        canonicalPath: hubPath,
        title: hubPath,
        description: '',
        h1: hubPath,
        contentJson: {
          kind: 'mfo_directory_hub',
          hubPath,
          indexableCount: entities.length,
          lastVerifiedAt: stats.lastVerifiedAt,
        },
      }),
      publishedAt: stats.lastVerifiedAt,
    });
  }

  for (const entity of entities) {
    const canonicalPath = mfoEntityPath(entity.slug);
    entries.push({
      canonicalPath,
      contentHash: computePageContentHash({
        canonicalPath,
        title: entity.brandName ?? entity.shortName ?? entity.legalName,
        description: entity.regNumber,
        h1: entity.legalName,
        contentJson: {
          kind: 'mfo_directory_entity',
          slug: entity.slug,
          status: entity.status,
          type: entity.type,
          complaintsIndex: entity.complaints.indexValue,
          complaintsTier: entity.complaints.tier,
          ebsRequiredNow: entity.regulation.ebsRequiredNow,
          inBlacklist: entity.regulation.inBlacklist,
          isPartner: entity.commercial.isPartner,
          lastVerifiedAt: entity.lastVerifiedAt,
        },
      }),
      publishedAt: entity.lastVerifiedAt,
    });
  }

  return entries;
}

export function computeStaticPageContentHash(canonicalPath: string, title: string): string {
  return computePageContentHash({
    canonicalPath,
    title,
    description: '',
    h1: title,
    contentJson: { kind: 'static', canonicalPath },
  });
}

export function computePseoPageContentHash(input: {
  canonicalPath: string;
  title: string;
  description: string;
  h1: string;
  contentJson: unknown;
  filterRulesJson: unknown;
  activeOffers: readonly ContentHashOfferInput[];
}): string {
  return computePageContentHash(input);
}
