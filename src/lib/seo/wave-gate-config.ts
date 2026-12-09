/**
 * Операционная гипотеза порогов допуска новой волны публикации pSEO-страниц.
 * Значения не являются «абсолютной истиной» и корректируются по накопленным данным когорт.
 */
export interface WaveGateConfig {
  operationalHypothesis: true;
  /** Доля URL предыдущей сопоставимой волны с >= 1 поисковым показом к 60–90 дню */
  minImpressionCoverage: number;
  /** Максимально допустимая доля технических исключений (TECHNICAL_BLOCK) */
  maxTechnicalFailureRate: number;
  /** Порог немедленной остановки (STOP) по TECHNICAL_BLOCK */
  stopTechnicalFailureRate: number;
  /** Максимально допустимая доля сигналов низкого качества (LOW_QUALITY_SIGNAL) */
  maxLowQualityRate: number;
  /** Порог немедленной остановки (STOP) по LOW_QUALITY_SIGNAL */
  stopLowQualityRate: number;
  /** Максимум неразрешённых конфликтов каннибализации в целевом кластере */
  maxUnresolvedCannibalization: number;
  /** Минимум активных офферов для коммерческих категорий новой волны */
  minActiveOffersPerCommercialCategory: number;
  /** Минимум органических outbound-сессий для статистически значимой оценки выручки */
  minOutboundSessionsForRevenue: number;
  /** Минимальный подтверждённый доход на органическую сессию (руб.) при достаточной выборке */
  minApprovedRevenuePerSessionRub: number;
  /** Минимальный OpportunityScore кандидата для включения в Wave Manifest */
  minCandidateScore: number;
  /** Максимально допустимая глубина кликов от / или хаба */
  maxHtmlClickDepth: number;
}

export const DEFAULT_WAVE_GATE_CONFIG: WaveGateConfig = {
  operationalHypothesis: true,
  minImpressionCoverage: 0.7,
  maxTechnicalFailureRate: 0.05,
  stopTechnicalFailureRate: 0.15,
  maxLowQualityRate: 0.05,
  stopLowQualityRate: 0.15,
  maxUnresolvedCannibalization: 0,
  minActiveOffersPerCommercialCategory: 1,
  minOutboundSessionsForRevenue: 30,
  minApprovedRevenuePerSessionRub: 0,
  minCandidateScore: 25,
  maxHtmlClickDepth: 4,
};
