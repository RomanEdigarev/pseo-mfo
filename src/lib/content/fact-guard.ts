import { isMisleadingPromiseText } from '../firewall-guard';
import { isEvidenceExpired, LEGAL_EVIDENCE_REGISTRY, type EvidenceFact } from './evidence';

export interface FactGuardOfferPromo {
  offerSlug: string;
  pskPct: number;
  retrievedAt: string;
  ttlDays: number;
}

export interface FactGuardInput {
  canonicalPath: string;
  title: string;
  description: string;
  h1: string;
  introLead?: string;
  commercialBlocks?: readonly string[];
  allTextBlocks?: readonly string[];
  activePromos?: readonly FactGuardOfferPromo[];
  allowedDailyRatePcts?: readonly number[];
  evidenceFacts?: readonly EvidenceFact[];
  now?: Date;
}

export interface FactGuardResult {
  valid: boolean;
  violations: string[];
  warnings: string[];
  hidePromoBadge: boolean;
  addToRefreshQueue: boolean;
}

const STOP_PROMISE_PATTERNS: readonly RegExp[] = [
  /(?<![\p{L}\p{N}_])лучш(?:ий|ая|ее|ие|их|им)(?![\p{L}\p{N}_])/iu,
  /(?:гарантированн\p{L}*\s+(?:одобрени|списани|выдач)|гарантируем\s+(?:одобрени|списани|выдач)|(?<![\p{L}\p{N}_])гарантированно(?![\p{L}\p{N}_]))/iu,
  /100\s*%\s*(?:одобрени|списани)/iu,
  /без\s+отказа\s+всем/iu,
];

const ZERO_PERCENT_CLAIM = /(?:^|[^\d.,])0\s*%|под\s+0\b|ноль\s+процент/iu;
const DAILY_RATE_PATTERN = /(\d+(?:[.,]\d+)?)\s*%\s*в\s*день/giu;

export function validateClaimsAgainstEvidence(input: FactGuardInput): FactGuardResult {
  const now = input.now ?? new Date();
  const facts = input.evidenceFacts ?? LEGAL_EVIDENCE_REGISTRY;
  const violations: string[] = [];
  const warnings: string[] = [];
  let hidePromoBadge = false;
  let addToRefreshQueue = false;

  const expiredFacts = facts.filter((f) => isEvidenceExpired(f, now));
  if (expiredFacts.length > 0) {
    addToRefreshQueue = true;
    warnings.push(`Expired evidence facts (${expiredFacts.map((f) => f.id).join(', ')})`);
  }

  const promos = input.activePromos ?? [];
  const validPromos = promos.filter((p) => p.pskPct === 0 && !isEvidenceExpired(p, now));
  const expiredPromos = promos.filter((p) => p.pskPct === 0 && isEvidenceExpired(p, now));

  if (expiredPromos.length > 0) {
    hidePromoBadge = true;
    addToRefreshQueue = true;
    warnings.push(`Expired 0% promo TTL for ${expiredPromos.map((p) => p.offerSlug).join(', ')}`);
  }

  const commercialText = [
    input.title,
    input.h1,
    ...(input.commercialBlocks ?? []),
  ].join('\n');

  if (ZERO_PERCENT_CLAIM.test(commercialText) && validPromos.length === 0) {
    violations.push('Unverified 0% claim in commercial block/title/H1 without active non-expired 0% offer');
  }

  const fullText = [
    input.title,
    input.description,
    input.h1,
    input.introLead ?? '',
    ...(input.commercialBlocks ?? []),
    ...(input.allTextBlocks ?? []),
  ].join('\n');

  if (isMisleadingPromiseText(fullText) || STOP_PROMISE_PATTERNS.some((rx) => rx.test(fullText))) {
    violations.push('Prohibited YMYL / 38-FZ promise detected (e.g. лучший / гарантированно / 100% одобрение / без отказа всем)');
  }

  const allowedRates = new Set(input.allowedDailyRatePcts ?? [0.8]);
  for (const match of fullText.matchAll(DAILY_RATE_PATTERN)) {
    const rawNum = Number((match[1] ?? '').replace(',', '.'));
    if (!Number.isNaN(rawNum) && !allowedRates.has(rawNum)) {
      violations.push(`Unverified daily rate "${match[0]}" not present in allowed evidence (${[...allowedRates].join(', ')}%)`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    warnings,
    hidePromoBadge,
    addToRefreshQueue,
  };
}
