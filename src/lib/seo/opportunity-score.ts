import { expectedCtrForPosition, type EvidenceConfidence } from './cannibalization';
import { DEFAULT_OPPORTUNITY_CONFIG, type OpportunityScoringConfig } from './opportunity-config';

export type OpportunityAction = 'IMPROVE' | 'MERGE' | 'CREATE';

export interface OpportunityScoreInput {
  canonicalPath: string;
  action: OpportunityAction;
  impressions: number;
  position: number | null;
  actualCtr: number | null;
  clusterRevenuePerSessionRub: number | null;
  proxyOutboundClicks?: number;
  proxyClusterEpcRub?: number;
  hasEmptyShowcase: boolean;
  hasCannibalization: boolean;
  evidenceConfidence: EvidenceConfidence;
}

export interface OpportunityFactorContributions {
  impressions: number;
  positionHeadroom: number;
  ctrGap: number;
  revenuePerSession: number;
  activeOffersPenalty: number;
  cannibalizationPenalty: number;
  evidenceMultiplier: number;
}

export interface ScoredOpportunity {
  canonicalPath: string;
  action: OpportunityAction;
  score: number;
  evidenceConfidence: EvidenceConfidence;
  isEstimate: boolean;
  contributions: OpportunityFactorContributions;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computePositionHeadroomFactor(position: number | null): number {
  if (position === null || position <= 0) return 0;
  if (position >= 4 && position <= 20) {
    // Peak at positions 6-12 inside the striking-distance zone
    const distanceFromPeak = Math.abs(position - 9);
    return Math.max(0.4, 1 - distanceFromPeak / 18);
  }
  if (position < 4) return 0.25;
  if (position <= 35) return 0.2;
  return 0.05;
}

export function computeCtrGapFactor(position: number | null, actualCtr: number | null): number {
  if (position === null || actualCtr === null || position <= 0) return 0;
  const expected = expectedCtrForPosition(position);
  if (expected <= 0 || actualCtr >= expected) return 0;
  return Math.min(1, (expected - actualCtr) / expected);
}

export function scoreOpportunity(
  input: OpportunityScoreInput,
  config: OpportunityScoringConfig = DEFAULT_OPPORTUNITY_CONFIG,
): ScoredOpportunity {
  const { weights, evidenceMultipliers, thresholds } = config;

  const imprNorm = input.impressions > 0
    ? Math.min(1, Math.log1p(input.impressions) / Math.log1p(thresholds.maxImpressionsNorm))
    : 0;
  const impressionsScore = round2(imprNorm * weights.impressions);

  const headroomNorm = computePositionHeadroomFactor(input.position);
  const positionHeadroomScore = round2(headroomNorm * weights.positionHeadroom);

  const ctrGapNorm = computeCtrGapFactor(input.position, input.actualCtr);
  const ctrGapScore = round2(ctrGapNorm * weights.ctrGap);

  let revenueValue = input.clusterRevenuePerSessionRub;
  let isEstimate = false;
  if (revenueValue === null) {
    if (input.proxyOutboundClicks !== undefined && input.proxyClusterEpcRub !== undefined) {
      revenueValue = input.proxyOutboundClicks * input.proxyClusterEpcRub;
      isEstimate = true;
    } else {
      revenueValue = 0;
      isEstimate = true;
    }
  }
  const revNorm = revenueValue > 0
    ? Math.min(1, revenueValue / thresholds.maxRevenuePerSessionNorm)
    : 0;
  const revenuePerSessionScore = round2(revNorm * weights.revenuePerSession);

  const activeOffersPenalty = input.hasEmptyShowcase ? -weights.emptyShowcasePenalty : 0;
  const cannibalizationPenalty = input.hasCannibalization ? -weights.cannibalizationPenalty : 0;
  const evidenceMultiplier = evidenceMultipliers[input.evidenceConfidence];

  const rawScore =
    impressionsScore +
    positionHeadroomScore +
    ctrGapScore +
    revenuePerSessionScore +
    activeOffersPenalty +
    cannibalizationPenalty;

  const score = round2(Math.max(0, rawScore * evidenceMultiplier));

  return {
    canonicalPath: input.canonicalPath,
    action: input.action,
    score,
    evidenceConfidence: input.evidenceConfidence,
    isEstimate,
    contributions: {
      impressions: impressionsScore,
      positionHeadroom: positionHeadroomScore,
      ctrGap: ctrGapScore,
      revenuePerSession: revenuePerSessionScore,
      activeOffersPenalty,
      cannibalizationPenalty,
      evidenceMultiplier,
    },
  };
}

export function rankOpportunities(
  inputs: readonly OpportunityScoreInput[],
  config: OpportunityScoringConfig = DEFAULT_OPPORTUNITY_CONFIG,
): ScoredOpportunity[] {
  return inputs
    .map((item) => scoreOpportunity(item, config))
    .sort((a, b) => b.score - a.score || a.canonicalPath.localeCompare(b.canonicalPath));
}
