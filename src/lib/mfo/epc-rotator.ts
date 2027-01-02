export const BAYESIAN_PRIOR_CLICKS = 25;
export const PRIOR_CONVERSION_BASE_RATE = 0.08;

export interface OfferPerformanceStats {
  real30dClicks: number;
  real30dApprovedRub: number;
}

export interface BayesianEpcInput {
  expectedPayoutRub?: number;
  approvalRatePct?: number;
  priorityWeight?: number;
  isZeroPercentFirstLoan?: boolean;
  epcRub?: number;
  real30dClicks?: number;
  real30dApprovedRub?: number;
}

function clampFinite(value: number | undefined, fallback: number, min = 0, max = Number.POSITIVE_INFINITY): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Априорная оценка дохода на клик (prior eEPC, ₽) до накопления достаточной статистики:
 * - Если задана ожидаемая CPA-выплата `expectedPayoutRub > 0`:
 *   `expectedPayoutRub * (approvalRatePct / 100) * 0.08` (+3 ₽ бонус за акцию 0% для тай-брейка).
 * - Иначе если есть исторический `epcRub > 0`: использует `epcRub`.
 * - Иначе переводит базовый скор `priorityWeight` / `approvalRatePct` в эквивалентную рублёвую шкалу.
 */
export function computePriorEpcRub(input: BayesianEpcInput): number {
  const expectedPayoutRub = clampFinite(input.expectedPayoutRub, 0, 0);
  const approvalRatePct = clampFinite(input.approvalRatePct, 50, 0, 100);
  const priorityWeight = clampFinite(input.priorityWeight, 100, 0);
  const epcRub = clampFinite(input.epcRub, 0, 0);

  if (expectedPayoutRub > 0) {
    const basePrior =
      expectedPayoutRub * (approvalRatePct / 100) * PRIOR_CONVERSION_BASE_RATE +
      (input.isZeroPercentFirstLoan ? 3 : 0);
    return round2(Math.max(1, basePrior));
  }

  if (epcRub > 0) {
    return round2(epcRub);
  }

  const fallbackScore =
    priorityWeight * (0.4 + 0.6 * (approvalRatePct / 100)) +
    (input.isZeroPercentFirstLoan ? 15 : 0);
  return round2(Math.max(1, fallbackScore / 4));
}

/**
 * Байесовский eEPC-ротатор:
 * `blendedEpc = (real30dApprovedRub + 25 * priorEpc) / (real30dClicks + 25)`
 * - При `real30dClicks = 0` равен `priorEpc`.
 * - Живые подтверждённые выплаты (`real30dApprovedRub`) выводят лучшие офферы на #1.
 * - «Пустые» офферы после 25+ кликов без апрува автоматически деградируют и опускаются ниже.
 */
export function computeBayesianBlendedEpcRub(input: BayesianEpcInput): number {
  const priorEpc = computePriorEpcRub(input);
  const clicks = Math.floor(clampFinite(input.real30dClicks, 0, 0));
  const approvedRub = clampFinite(input.real30dApprovedRub, 0, 0);

  if (clicks <= 0) {
    return round2(priorEpc);
  }

  const blended =
    (approvedRub + BAYESIAN_PRIOR_CLICKS * priorEpc) / (clicks + BAYESIAN_PRIOR_CLICKS);
  return round2(blended);
}

/**
 * Безразмерный индекс ранжирования (масштабирован 4× к рублёвому eEPC),
 * совместимый с шкалой `computeOfferProfitScore` без передачи сырых CPA-ставок в браузер.
 */
export function computeBayesianProfitRankScore(input: BayesianEpcInput): number {
  return round2(computeBayesianBlendedEpcRub(input) * 4);
}
