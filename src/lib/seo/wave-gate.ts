import { z } from 'zod';
import type { EvidenceConfidence } from './cannibalization';
import { DEFAULT_WAVE_GATE_CONFIG, type WaveGateConfig } from './wave-gate-config';

export type GateDecision = 'GO' | 'HOLD' | 'STOP';

export interface PreviousWaveMetrics {
  waveName: string;
  totalUrls: number;
  urlsWithImpressions: number;
  technicalBlockCount: number;
  lowQualityCount: number;
  unresolvedCannibalizationCount: number;
  commercialCategoriesActiveOffers: Record<string, number>;
  allowToolOnlyCluster?: boolean;
  organicOutboundSessions: number;
  approvedRevenuePerSessionRub: number | null;
  proxyRevenuePerSessionRub: number | null;
}

export interface GateCheckResult {
  criterion: string;
  status: GateDecision;
  actual: number | string;
  threshold: number | string;
  note: string;
}

export interface PreviousWaveGateEvaluation {
  waveName: string;
  decision: GateDecision;
  checks: GateCheckResult[];
  revenueSignal: {
    status: 'VERIFIED' | 'INSUFFICIENT_SAMPLE_ESTIMATE';
    valueRub: number | null;
    sampleSize: number;
  };
}

export interface WaveCandidateInput {
  slug: string;
  canonicalPath: string;
  cluster: string;
  distinctIntentKey: string;
  passesUniqueness: boolean;
  hasValueBlock: boolean;
  passesEvidence: boolean;
  passesMetadata: boolean;
  passesFirewall: boolean;
  hasParentHub: boolean;
  htmlClickDepth: number;
  opportunityScore: number;
  evidenceConfidence: EvidenceConfidence;
  hasProvenDemandOrSource: boolean;
}

export interface EvaluatedWaveCandidate {
  slug: string;
  canonicalPath: string;
  cluster: string;
  distinctIntentKey: string;
  opportunityScore: number;
  evidenceConfidence: EvidenceConfidence;
  accepted: boolean;
  rejectReasons: string[];
}

export const WaveApprovalArtifactSchema = z.object({
  wave: z.string().min(1),
  batchId: z.string().min(1),
  approvedBy: z.string().min(1),
  approvedAt: z.string().datetime(),
}).strict();

export type WaveApprovalArtifact = z.infer<typeof WaveApprovalArtifactSchema>;

export function evaluatePreviousWaveGate(
  metrics: PreviousWaveMetrics,
  config: WaveGateConfig = DEFAULT_WAVE_GATE_CONFIG,
): PreviousWaveGateEvaluation {
  const total = Math.max(1, metrics.totalUrls);
  const impressionCoverage = metrics.urlsWithImpressions / total;
  const technicalRate = metrics.technicalBlockCount / total;
  const lowQualityRate = metrics.lowQualityCount / total;

  const checks: GateCheckResult[] = [];

  checks.push({
    criterion: 'impressionCoverage',
    status: impressionCoverage >= config.minImpressionCoverage ? 'GO' : 'HOLD',
    actual: Math.round(impressionCoverage * 1000) / 1000,
    threshold: config.minImpressionCoverage,
    note: `${metrics.urlsWithImpressions}/${metrics.totalUrls} URLs with >=1 impression`,
  });

  checks.push({
    criterion: 'technicalFailureRate',
    status: technicalRate >= config.stopTechnicalFailureRate ? 'STOP' : technicalRate < config.maxTechnicalFailureRate ? 'GO' : 'HOLD',
    actual: Math.round(technicalRate * 1000) / 1000,
    threshold: `< ${config.maxTechnicalFailureRate}`,
    note: `${metrics.technicalBlockCount} URLs with TECHNICAL_BLOCK`,
  });

  checks.push({
    criterion: 'lowQualityRate',
    status: lowQualityRate >= config.stopLowQualityRate ? 'STOP' : lowQualityRate < config.maxLowQualityRate ? 'GO' : 'HOLD',
    actual: Math.round(lowQualityRate * 1000) / 1000,
    threshold: `< ${config.maxLowQualityRate}`,
    note: `${metrics.lowQualityCount} URLs with LOW_QUALITY_SIGNAL`,
  });

  checks.push({
    criterion: 'unresolvedCannibalization',
    status: metrics.unresolvedCannibalizationCount <= config.maxUnresolvedCannibalization ? 'GO' : 'HOLD',
    actual: metrics.unresolvedCannibalizationCount,
    threshold: config.maxUnresolvedCannibalization,
    note: 'Critical cannibalization conflicts in target cluster',
  });

  const commercialEntries = Object.entries(metrics.commercialCategoriesActiveOffers);
  const failingCategories = commercialEntries
    .filter(([, count]) => count < config.minActiveOffersPerCommercialCategory)
    .map(([cat]) => cat);
  const commercialOk = metrics.allowToolOnlyCluster
    ? true
    : commercialEntries.length > 0 && failingCategories.length === 0;

  checks.push({
    criterion: 'commercialReadiness',
    status: commercialOk ? 'GO' : 'HOLD',
    actual: commercialEntries.map(([k, v]) => `${k}:${v}`).join(', ') || 'none',
    threshold: `>= ${config.minActiveOffersPerCommercialCategory} active offer per commercial category`,
    note: metrics.allowToolOnlyCluster
      ? 'Tool-only cluster permitted (allowToolOnlyCluster=true)'
      : failingCategories.length > 0
        ? `Missing active offers in: ${failingCategories.join(', ')}`
        : 'All commercial categories covered',
  });

  const hasEnoughSample = metrics.organicOutboundSessions >= config.minOutboundSessionsForRevenue;
  const revenueValue = hasEnoughSample
    ? metrics.approvedRevenuePerSessionRub
    : metrics.proxyRevenuePerSessionRub;
  const revenueStatus = hasEnoughSample ? 'VERIFIED' : 'INSUFFICIENT_SAMPLE_ESTIMATE';

  checks.push({
    criterion: 'revenueSignal',
    status: !hasEnoughSample || (revenueValue !== null && revenueValue >= config.minApprovedRevenuePerSessionRub) ? 'GO' : 'HOLD',
    actual: revenueValue ?? 'UNKNOWN',
    threshold: hasEnoughSample
      ? `>= ${config.minApprovedRevenuePerSessionRub} RUB/session (n=${metrics.organicOutboundSessions})`
      : `proxy estimate (n=${metrics.organicOutboundSessions} < ${config.minOutboundSessionsForRevenue})`,
    note: revenueStatus,
  });

  const decision: GateDecision = checks.some((c) => c.status === 'STOP')
    ? 'STOP'
    : checks.some((c) => c.status === 'HOLD')
      ? 'HOLD'
      : 'GO';

  return {
    waveName: metrics.waveName,
    decision,
    checks,
    revenueSignal: {
      status: revenueStatus,
      valueRub: revenueValue,
      sampleSize: metrics.organicOutboundSessions,
    },
  };
}

export function evaluateWaveCandidates(
  candidates: readonly WaveCandidateInput[],
  publishedIntentKeys: ReadonlySet<string>,
  config: WaveGateConfig = DEFAULT_WAVE_GATE_CONFIG,
): {
  accepted: EvaluatedWaveCandidate[];
  rejected: EvaluatedWaveCandidate[];
} {
  const seenIntentKeys = new Set(publishedIntentKeys);
  const accepted: EvaluatedWaveCandidate[] = [];
  const rejected: EvaluatedWaveCandidate[] = [];

  const sorted = [...candidates].sort(
    (a, b) => b.opportunityScore - a.opportunityScore || a.canonicalPath.localeCompare(b.canonicalPath),
  );

  for (const cand of sorted) {
    const rejectReasons: string[] = [];

    if (seenIntentKeys.has(cand.distinctIntentKey)) {
      rejectReasons.push(`DUPLICATE_INTENT_CLUSTER: "${cand.distinctIntentKey}" already published or selected`);
    }
    if (!cand.passesUniqueness) {
      rejectReasons.push('FAILED_SHINGLE_UNIQUENESS');
    }
    if (!cand.hasValueBlock) {
      rejectReasons.push('MISSING_UNIQUE_VALUE_BLOCK');
    }
    if (!cand.passesEvidence) {
      rejectReasons.push('FAILED_EVIDENCE_CHECK');
    }
    if (!cand.passesMetadata) {
      rejectReasons.push('FAILED_METADATA_QA');
    }
    if (!cand.passesFirewall) {
      rejectReasons.push('FAILED_FIREWALL_CHECK');
    }
    if (!cand.hasParentHub || cand.htmlClickDepth > config.maxHtmlClickDepth) {
      rejectReasons.push(`LINK_DEPTH_OR_HUB_MISSING (depth=${cand.htmlClickDepth})`);
    }
    if (cand.evidenceConfidence === 'matrix_only' && !cand.hasProvenDemandOrSource) {
      rejectReasons.push('UNPROVEN_MATRIX_CANDIDATE: matrix_only without proven search demand or source');
    }
    if (cand.opportunityScore < config.minCandidateScore) {
      rejectReasons.push(`SCORE_BELOW_THRESHOLD (${cand.opportunityScore} < ${config.minCandidateScore})`);
    }

    const evaluated: EvaluatedWaveCandidate = {
      slug: cand.slug,
      canonicalPath: cand.canonicalPath,
      cluster: cand.cluster,
      distinctIntentKey: cand.distinctIntentKey,
      opportunityScore: cand.opportunityScore,
      evidenceConfidence: cand.evidenceConfidence,
      accepted: rejectReasons.length === 0,
      rejectReasons,
    };

    if (evaluated.accepted) {
      seenIntentKeys.add(cand.distinctIntentKey);
      accepted.push(evaluated);
    } else {
      rejected.push(evaluated);
    }
  }

  return { accepted, rejected };
}
