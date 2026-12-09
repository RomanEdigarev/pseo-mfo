import type { EvidenceConfidence } from './cannibalization';

export interface OpportunityScoringConfig {
  weights: {
    impressions: number;
    positionHeadroom: number;
    ctrGap: number;
    revenuePerSession: number;
    emptyShowcasePenalty: number;
    cannibalizationPenalty: number;
  };
  evidenceMultipliers: Record<EvidenceConfidence, number>;
  thresholds: {
    maxImpressionsNorm: number;
    maxRevenuePerSessionNorm: number;
  };
}

export const DEFAULT_OPPORTUNITY_CONFIG: OpportunityScoringConfig = {
  weights: {
    impressions: 30,
    positionHeadroom: 25,
    ctrGap: 20,
    revenuePerSession: 25,
    emptyShowcasePenalty: 15,
    cannibalizationPenalty: 12,
  },
  evidenceMultipliers: {
    search_verified: 1.0,
    external_export: 0.7,
    matrix_only: 0.35,
  },
  thresholds: {
    maxImpressionsNorm: 5000,
    maxRevenuePerSessionNorm: 150,
  },
};
