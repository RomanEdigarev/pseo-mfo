import { createHash } from 'node:crypto';

export interface ContentHashOfferInput {
  id?: number;
  slug: string;
  title: string;
  dailyRatePct?: string | number | null;
  minAmountRub?: number | null;
  maxAmountRub?: number | null;
  minTermDays?: number | null;
  maxTermDays?: number | null;
  rateText?: string | null;
  pskText?: string | null;
  isZeroPercentFirstLoan?: boolean | null;
  erid?: string | null;
}

export interface PageContentHashInput {
  canonicalPath: string;
  title: string;
  description: string;
  h1: string;
  contentJson: unknown;
  filterRulesJson?: unknown;
  activeOffers?: readonly ContentHashOfferInput[];
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) {
        sorted[key] = canonicalizeValue(entry);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Computes deterministic SHA-256 hash over significant page content and active offer terms.
 * Ignores non-content metadata such as updatedAt, createdAt, build SHA, or render timestamps.
 */
export function computePageContentHash(input: PageContentHashInput): string {
  const normalizedOffers = [...(input.activeOffers ?? [])]
    .map((offer) => ({
      slug: offer.slug,
      title: offer.title,
      dailyRatePct: offer.dailyRatePct ?? null,
      minAmountRub: offer.minAmountRub ?? null,
      maxAmountRub: offer.maxAmountRub ?? null,
      minTermDays: offer.minTermDays ?? null,
      maxTermDays: offer.maxTermDays ?? null,
      rateText: offer.rateText ?? null,
      pskText: offer.pskText ?? null,
      isZeroPercentFirstLoan: offer.isZeroPercentFirstLoan ?? null,
      erid: offer.erid ?? null,
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug));

  const payload = canonicalizeValue({
    canonicalPath: input.canonicalPath,
    title: input.title,
    description: input.description,
    h1: input.h1,
    contentJson: input.contentJson,
    filterRulesJson: input.filterRulesJson ?? null,
    activeOffers: normalizedOffers,
  });

  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function resolveHonestLastmod(
  previous: { contentHash: string; lastmod: string } | null | undefined,
  nextContentHash: string,
  now: Date = new Date(),
): string {
  if (previous && previous.contentHash === nextContentHash) {
    return previous.lastmod;
  }
  return now.toISOString();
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
