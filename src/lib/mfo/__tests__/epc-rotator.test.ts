import { describe, expect, it } from 'vitest';
import {
  BAYESIAN_PRIOR_CLICKS,
  computeBayesianBlendedEpcRub,
  computeBayesianProfitRankScore,
  computePriorEpcRub,
} from '../epc-rotator';
import { computeOfferProfitScore } from '../offer-sorting';

describe('Bayesian eEPC rotator (REV-CPA-02)', () => {
  it('computes prior eEPC from expectedPayoutRub and approvalRatePct when available', () => {
    const highCard = computePriorEpcRub({
      expectedPayoutRub: 4_500,
      approvalRatePct: 50,
    });
    const lowMfo = computePriorEpcRub({
      expectedPayoutRub: 1_500,
      approvalRatePct: 50,
    });

    // 4500 * 0.5 * 0.08 = 180, 1500 * 0.5 * 0.08 = 60
    expect(highCard).toBe(180);
    expect(lowMfo).toBe(60);
    expect(highCard).toBeGreaterThan(lowMfo);
  });

  it('demotes empty offers after 25+ clicks with zero approved payouts', () => {
    const untested = computeBayesianBlendedEpcRub({
      expectedPayoutRub: 2_500,
      approvalRatePct: 50,
      real30dClicks: 0,
      real30dApprovedRub: 0,
    });
    const after25Empty = computeBayesianBlendedEpcRub({
      expectedPayoutRub: 2_500,
      approvalRatePct: 50,
      real30dClicks: BAYESIAN_PRIOR_CLICKS,
      real30dApprovedRub: 0,
    });
    const after75Empty = computeBayesianBlendedEpcRub({
      expectedPayoutRub: 2_500,
      approvalRatePct: 50,
      real30dClicks: BAYESIAN_PRIOR_CLICKS * 3,
      real30dApprovedRub: 0,
    });

    expect(untested).toBe(100);
    expect(after25Empty).toBe(50);
    expect(after75Empty).toBe(25);
  });

  it('lifts proven moneymakers above untested peers while smoothing single-click flukes', () => {
    const untested = computeBayesianBlendedEpcRub({
      expectedPayoutRub: 2_500,
      approvalRatePct: 50, // prior = 100
      real30dClicks: 0,
      real30dApprovedRub: 0,
    });
    const oneLuckyClick = computeBayesianBlendedEpcRub({
      expectedPayoutRub: 2_500,
      approvalRatePct: 50,
      real30dClicks: 1,
      real30dApprovedRub: 2_500,
    });
    const steadyWinner = computeBayesianBlendedEpcRub({
      expectedPayoutRub: 2_500,
      approvalRatePct: 50,
      real30dClicks: 25,
      real30dApprovedRub: 7_500, // 300 RUB/click real EPC
    });

    expect(oneLuckyClick).toBeGreaterThan(untested);
    expect(steadyWinner).toBeGreaterThan(oneLuckyClick);
    expect(steadyWinner).toBe(200);
  });

  it('integrates with computeOfferProfitScore via bayesianRankScore and Bayesian inputs', () => {
    const scoreFromDirect = computeOfferProfitScore({
      expectedPayoutRub: 3_000,
      approvalRatePct: 50,
      real30dClicks: 30,
      real30dApprovedRub: 9_000,
    });
    const rankScore = computeBayesianProfitRankScore({
      expectedPayoutRub: 3_000,
      approvalRatePct: 50,
      real30dClicks: 30,
      real30dApprovedRub: 9_000,
    });
    const scoreFromOverride = computeOfferProfitScore({
      priorityWeight: 50,
      bayesianRankScore: rankScore,
    });

    expect(scoreFromDirect).toBe(rankScore);
    expect(scoreFromOverride).toBe(rankScore);
  });
});
