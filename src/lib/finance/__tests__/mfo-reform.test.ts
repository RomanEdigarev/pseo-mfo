import { describe, expect, it } from 'vitest';
import { loanDisbursementDelayHours, simulateMfoOverdue } from '../mfo-cap';
import { checkOnlineMfoEligibility, type OnlineMfoCheckInput } from '../mfo-scoring';

const borrower: OnlineMfoCheckInput = {
  applicationDate: '2026-12-07', lender: 'mcc', pskPct: 201,
  activeExpensiveCount: 2, hasSelfBan: false, hasBiometrics: false, fraudDatabase: 'no',
};

const loan = { contractDate: '2026-12-07', principalRub: 15_000, termDays: 30, startsAtZero: true, schedule: 'single' } as const;

describe('online MFO eligibility', () => {
  it('distinguishes the temporary threshold, legal boundary and lender types', () => {
    expect(checkOnlineMfoEligibility(borrower)?.blockers).toEqual(['expensive_count']);
    expect(checkOnlineMfoEligibility({ ...borrower, pskPct: 200 })?.blockers).toEqual([]);
    expect(checkOnlineMfoEligibility({ ...borrower, lender: 'mfc' })?.blockers).toContain('biometrics');
    expect(checkOnlineMfoEligibility({ ...borrower, applicationDate: '2027-02-28' })?.biometricsRequired).toBe(false);
    expect(checkOnlineMfoEligibility({ ...borrower, applicationDate: '2027-03-01' })).toMatchObject({ thresholdPct: 200, biometricsRequired: true });
  });

  it('allows the fourth calendar day and applies the limit strictly above 100%', () => {
    const april = { ...borrower, applicationDate: '2027-04-04', pskPct: 101, activeExpensiveCount: 0,
      hasBiometrics: true, lastExpensiveSettlement: '2027-04-01' };
    expect(checkOnlineMfoEligibility(april)).toMatchObject({ blockers: ['expensive_wait'], nextExpensiveDate: '2027-04-05' });
    expect(checkOnlineMfoEligibility({ ...april, applicationDate: '2027-04-05' })?.blockers).toEqual([]);
    expect(checkOnlineMfoEligibility({ ...april, activeExpensiveCount: 1, pskPct: 100 })?.blockers).toEqual([]);
    expect(checkOnlineMfoEligibility({ ...april, activeExpensiveCount: 1, lastExpensiveSettlement: null })?.blockers).toEqual(['expensive_count']);
  });

  it('distinguishes a confirmed prohibition from a suspected record or unknown input', () => {
    const lowPsk = { ...borrower, pskPct: 0, hasSelfBan: true };
    expect(checkOnlineMfoEligibility({ ...lowPsk, fraudDatabase: 'suspected' })).toMatchObject({ blockers: ['self_ban'], unknown: ['fraud_database'] });
    expect(checkOnlineMfoEligibility({ ...lowPsk, fraudDatabase: 'confirmed' })?.blockers).toEqual(['self_ban', 'fraud_database']);
    expect(checkOnlineMfoEligibility({ ...borrower, activeExpensiveCount: undefined, pskPct: undefined })?.unknown).toContain('expensive_limit');
    expect(checkOnlineMfoEligibility({ ...borrower, lastExpensiveSettlement: '2027-04-01' })).toBeNull();
  });
});

describe('new loan simulator', () => {
  it('models timely repayment, expiry of the promotion, penalty and agreed extension', () => {
    expect(simulateMfoOverdue({ ...loan, overdueDays: 0 })).toMatchObject({ totalRub: 15_000, extraRub: 0, capOverdueDay: 89 });
    expect(simulateMfoOverdue({ ...loan, overdueDays: 5 })).toMatchObject({
      interestRub: 3_600, overdueInterestRub: 600, penaltyRub: 41.1, totalRub: 19_241.1, extensionRub: 19_200,
    });
    expect(simulateMfoOverdue({ ...loan, termDays: 120, overdueDays: 15 })).toMatchObject({ totalRub: 30_000, capReached: true });
  });

  it('schedules regular payments on declining principal including a stub period', () => {
    const longLoan = { ...loan, principalRub: 30_000, contractDate: '2027-01-31', termDays: 45, overdueDays: 0 };
    expect(simulateMfoOverdue({ ...longLoan, schedule: 'monthly' })).toMatchObject({
      totalRub: 38_760, payments: [{ day: 28, paymentRub: 21_720 }, { day: 45, paymentRub: 17_040 }],
    });
    expect(simulateMfoOverdue({ ...longLoan, schedule: 'fortnight' })?.payments.map(({ day }) => day)).toEqual([14, 28, 42, 45]);
    expect(simulateMfoOverdue({ ...longLoan, schedule: 'monthly', overdueDays: 5 })).toMatchObject({ overdueInterestRub: 600, penaltyRub: 41.1 });
  });

  it('uses the statutory lower and upper boundaries for funds availability', () => {
    expect([49_999, 50_000, 199_999, 200_000, 200_001].map(loanDisbursementDelayHours)).toEqual([0, 4, 4, 4, 48]);
  });
});
