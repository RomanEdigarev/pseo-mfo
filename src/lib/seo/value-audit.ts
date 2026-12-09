import { findDuplicateCopy } from '../../../scripts/pseo-uniqueness';

export type ValueAuditRecommendation = 'KEEP' | 'IMPROVE' | 'MERGE_CANDIDATE' | 'NOINDEX_CANDIDATE';

export type UtilityBlockType =
  | 'OverdueSimulator'
  | 'EligibilityCheck'
  | 'DocumentBuilder'
  | 'LoanCardComparison'
  | 'NonResidentLocale'
  | 'RegionalLivingWage'
  | 'MfoScoringShowcase'
  | 'BflQuiz';

export interface ValueAuditPageInput {
  canonicalPath: string;
  slug: string;
  cluster: string;
  title: string;
  h1: string;
  contentJson: unknown;
  activeOfferIds: number[];
  defaultCalcState?: {
    amountRub?: number;
    days?: number;
    ilMode?: boolean;
  };
  utilityBlocks: UtilityBlockType[];
  declaredValueProposition?: string;
}

export interface ValueAuditPairOverlap {
  pathA: string;
  pathB: string;
  titleTokenJaccard: number;
  offerSetJaccard: number;
  sameDefaultCalcState: boolean;
  shingleDuplicates: string[];
}

export interface ValueAuditPageFinding {
  canonicalPath: string;
  recommendation: ValueAuditRecommendation;
  declaredValueProposition: string;
  utilityBlocks: UtilityBlockType[];
  activeOffersCount: number;
  reasons: string[];
}

export interface ValueAuditReport {
  pages: ValueAuditPageFinding[];
  highOverlapPairs: ValueAuditPairOverlap[];
}

function tokenizeText(text: string): Set<string> {
  const tokens = text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  return new Set(tokens);
}

export function jaccardSimilarity<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : Math.round((intersection / union) * 1000) / 1000;
}

function defaultProposition(page: ValueAuditPageInput): string {
  if (page.declaredValueProposition && page.declaredValueProposition.trim().length > 0) {
    return page.declaredValueProposition.trim();
  }
  if (page.utilityBlocks.length > 0) {
    return `${page.h1} (${page.utilityBlocks.join(', ')})`;
  }
  return page.h1 || page.title;
}

function hasSameCalcState(
  a?: ValueAuditPageInput['defaultCalcState'],
  b?: ValueAuditPageInput['defaultCalcState'],
): boolean {
  if (!a || !b) return false;
  return (
    a.amountRub !== undefined &&
    a.amountRub === b.amountRub &&
    a.days !== undefined &&
    a.days === b.days &&
    Boolean(a.ilMode) === Boolean(b.ilMode)
  );
}

export function runFunctionalValueAudit(pages: readonly ValueAuditPageInput[]): ValueAuditReport {
  const highOverlapPairs: ValueAuditPairOverlap[] = [];
  const mergeMarked = new Set<string>();

  for (let i = 0; i < pages.length; i += 1) {
    const a = pages[i];
    if (!a) continue;
    const tokensA = tokenizeText(`${a.title} ${a.h1}`);
    const offersA = new Set(a.activeOfferIds);

    for (let j = i + 1; j < pages.length; j += 1) {
      const b = pages[j];
      if (!b || a.cluster !== b.cluster) continue;

      const tokensB = tokenizeText(`${b.title} ${b.h1}`);
      const offersB = new Set(b.activeOfferIds);

      const titleTokenJaccard = jaccardSimilarity(tokensA, tokensB);
      const offerSetJaccard = jaccardSimilarity(offersA, offersB);
      const sameDefaultCalcState = hasSameCalcState(a.defaultCalcState, b.defaultCalcState);

      let shingleDuplicates: string[] = [];
      try {
        shingleDuplicates = findDuplicateCopy(
          [{ slug: b.slug, contentJson: b.contentJson }],
          [{ slug: a.slug, contentJson: a.contentJson }],
        );
      } catch {
        shingleDuplicates = [];
      }

      const isHighOverlap =
        shingleDuplicates.length > 0 ||
        (titleTokenJaccard >= 0.7 && sameDefaultCalcState) ||
        (titleTokenJaccard >= 0.65 && offerSetJaccard >= 0.9 && a.activeOfferIds.length > 0 && sameDefaultCalcState);

      if (isHighOverlap) {
        highOverlapPairs.push({
          pathA: a.canonicalPath,
          pathB: b.canonicalPath,
          titleTokenJaccard,
          offerSetJaccard,
          sameDefaultCalcState,
          shingleDuplicates,
        });
        mergeMarked.add(b.canonicalPath);
      }
    }
  }

  const findings: ValueAuditPageFinding[] = pages.map((page) => {
    const reasons: string[] = [];
    let recommendation: ValueAuditRecommendation = 'KEEP';

    if (mergeMarked.has(page.canonicalPath)) {
      recommendation = 'MERGE_CANDIDATE';
      reasons.push('High overlap in title/calc/offers or shingle copy with sibling page');
    } else if (page.cluster === 'mfo_intent' && page.activeOfferIds.length === 0 && page.utilityBlocks.length === 0) {
      recommendation = 'NOINDEX_CANDIDATE';
      reasons.push('Zero active offers and no unique utility block');
    } else if (page.cluster === 'mfo_intent' && page.activeOfferIds.length === 0) {
      recommendation = 'IMPROVE';
      reasons.push('Empty offer showcase (relies on utility fallback)');
    }

    return {
      canonicalPath: page.canonicalPath,
      recommendation,
      declaredValueProposition: defaultProposition(page),
      utilityBlocks: [...page.utilityBlocks],
      activeOffersCount: page.activeOfferIds.length,
      reasons,
    };
  });

  return {
    pages: findings.sort((a, b) => a.canonicalPath.localeCompare(b.canonicalPath)),
    highOverlapPairs,
  };
}
