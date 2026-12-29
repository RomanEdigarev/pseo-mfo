import { describe, expect, it } from 'vitest';
import { POST as postPrescoringEvents } from '@/app/api/tools/prescoring-events/route';
import {
  evaluateLoanPrescoring,
  PRESCORING_FACTOR_MAX_WEIGHTS,
} from '../loan-prescoring';
import { prescoringEventSchema } from '../prescoring-events';

const idealRfBase = {
  age18Plus: true,
  citizenship: 'rf' as const,
  selfBan: false,
  fz161Block: false,
  activeBankruptcy: false,
  hasEbs: true,
  fz545LimitHit: false,
  creditHistory: 'good' as const,
  monthlyIncomeRub: 60_000,
  monthlyPaymentsRub: 8_000,
  requestedAmountRub: 10_000,
  termDays: 14,
  fsspStatus: 'none' as const,
  activeMfoCount: 0 as const,
  employment: 'official' as const,
  hasGosuslugi: true,
  hasPersonalCard: true,
  referenceDate: '2026-12-29',
};

describe('evaluateLoanPrescoring (SEO-CALC-SCORING-01)', () => {
  it('has exact sum of 7 factor maximum weights equal to 100', () => {
    const sum = Object.values(PRESCORING_FACTOR_MAX_WEIGHTS).reduce((acc, w) => acc + w, 0);
    expect(sum).toBe(100);
  });

  it('scores ideal RF profile (income 60k, payments 8k, amount 10k, term 14d) at PDN 31.9%, score 100, high, mfo_and_cards', () => {
    const res = evaluateLoanPrescoring(idealRfBase);
    expect(res.pdnPct).toBe(31.9);
    expect(res.rawScore).toBe(100);
    expect(res.cap).toBe(100);
    expect(res.finalScore).toBe(100);
    expect(res.band).toBe('high');
    expect(res.probabilityRangeLabel).toBe('70–85%');
    expect(res.recommendedRoute).toBe('mfo_and_cards');
    expect(res.stopFactors).toEqual([]);
  });

  it('applies hard stop for active self-ban: finalScore = 0, critical, self_ban_guide', () => {
    const res = evaluateLoanPrescoring({
      ...idealRfBase,
      selfBan: true,
    });
    expect(res.finalScore).toBe(0);
    expect(res.band).toBe('critical');
    expect(res.recommendedRoute).toBe('self_ban_guide');
    expect(res.primaryStopFactorCode).toBe('self_ban_active');
  });

  it('applies EBS stop factor after 2027-03-01 for strong profile -> finalScore 15, credit_cards_no_ebs', () => {
    const res = evaluateLoanPrescoring({
      ...idealRfBase,
      monthlyIncomeRub: 70_000,
      monthlyPaymentsRub: 5_000,
      hasEbs: false,
      referenceDate: '2027-03-05',
    });
    expect(res.rawScore).toBeGreaterThanOrEqual(55);
    expect(res.cap).toBe(15);
    expect(res.finalScore).toBe(15);
    expect(res.band).toBe('critical');
    expect(res.primaryStopFactorCode).toBe('ebs_required_mkk');
    expect(res.recommendedRoute).toBe('credit_cards_no_ebs');

    // Before 2027-03-01: warning with day countdown instead of hard stop
    const before = evaluateLoanPrescoring({
      ...idealRfBase,
      hasEbs: false,
      referenceDate: '2026-12-29',
    });
    expect(before.warnings.some((w) => w.code === 'ebs_upcoming_march_2027' && w.daysUntil === 62)).toBe(true);
    expect(before.stopFactors).toEqual([]);
  });

  it('applies 545-FZ limit stop after 2027-04-01 -> finalScore 10, refinance_and_545fz', () => {
    const after = evaluateLoanPrescoring({
      ...idealRfBase,
      fz545LimitHit: true,
      referenceDate: '2027-04-02',
    });
    expect(after.cap).toBe(10);
    expect(after.finalScore).toBe(10);
    expect(after.primaryStopFactorCode).toBe('fz545_limit_active');
    expect(after.recommendedRoute).toBe('refinance_and_545fz');

    const before = evaluateLoanPrescoring({
      ...idealRfBase,
      fz545LimitHit: true,
      referenceDate: '2026-12-29',
    });
    expect(before.cap).toBe(45);
    expect(before.finalScore).toBe(45);
    expect(before.recommendedRoute).toBe('refinance_and_545fz');
  });

  it('reproduces exact what-if improvement (income 45k, payments 12k, term 21d: 35k -> PDN 117.5% score 74 vs 10k -> PDN 52.6% score 87)', () => {
    const highAmt = evaluateLoanPrescoring({
      ...idealRfBase,
      monthlyIncomeRub: 45_000,
      monthlyPaymentsRub: 12_000,
      requestedAmountRub: 35_000,
      termDays: 21,
    });
    expect(highAmt.pdnPct).toBe(117.5);
    expect(highAmt.finalScore).toBe(74);
    expect(highAmt.band).toBe('medium');

    const lowerAmt = evaluateLoanPrescoring({
      ...idealRfBase,
      monthlyIncomeRub: 45_000,
      monthlyPaymentsRub: 12_000,
      requestedAmountRub: 10_000,
      termDays: 21,
    });
    expect(lowerAmt.pdnPct).toBe(52.6);
    expect(lowerAmt.finalScore).toBe(87);
    expect(lowerAmt.band).toBe('high');
  });

  it('triggers combined risk (open_gt30 + arrest) -> finalScore <= 20, fssp_or_bankruptcy', () => {
    const res = evaluateLoanPrescoring({
      ...idealRfBase,
      creditHistory: 'open_gt30',
      fsspStatus: 'arrest',
    });
    expect(res.combinedRisk).toBe(true);
    expect(res.finalScore).toBeLessThanOrEqual(20);
    expect(res.recommendedRoute).toBe('fssp_or_bankruptcy');
  });

  it('caps CIS citizen profile at 70 and routes to cis_showcase', () => {
    const res = evaluateLoanPrescoring({
      ...idealRfBase,
      citizenship: 'cis',
    });
    expect(res.cap).toBe(70);
    expect(res.finalScore).toBe(70);
    expect(res.band).toBe('medium');
    expect(res.recommendedRoute).toBe('cis_showcase');
    expect(res.recommendedLinks.map((l) => l.href)).toContain('/zaimy/grazhdanam-sng');
  });
});

describe('POST /api/tools/prescoring-events strict validation (152-FZ)', () => {
  it('accepts valid whitelisted payloads and rejects unknown codes or extra PII fields with 400', async () => {
    expect(
      prescoringEventSchema.safeParse({
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'score_calculated',
        score_band: 'high',
        route_code: 'mfo_and_cards',
        stop_factor_code: null,
      }).success,
    ).toBe(true);

    expect(
      prescoringEventSchema.safeParse({
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'score_calculated',
        score_band: 'high',
        route_code: 'unknown_route',
      }).success,
    ).toBe(false);

    const badRouteReq = new Request('https://opora-dolg.ru/api/tools/prescoring-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.50' },
      body: JSON.stringify({
        event_type: 'score_calculated',
        score_band: 'high',
        route_code: 'invalid_route',
      }),
    });
    expect((await postPrescoringEvents(badRouteReq)).status).toBe(400);

    const piiReq = new Request('https://opora-dolg.ru/api/tools/prescoring-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.51' },
      body: JSON.stringify({
        event_type: 'score_calculated',
        score_band: 'medium',
        route_code: 'mfo_and_cards',
        phone: '+79001112233',
      }),
    });
    expect((await postPrescoringEvents(piiReq)).status).toBe(400);
  });
});
