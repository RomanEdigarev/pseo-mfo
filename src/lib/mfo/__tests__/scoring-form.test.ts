import { describe, expect, it } from 'vitest';
import { parseMfoScoringForm } from '../scoring-form';

function form(fields: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    applicationDate: '2026-11-30',
    amountRub: '10 000,50',
    termDays: '90',
    age: '17',
    creditHistory: 'active_overdue',
    incomeStability: 'self_employed',
    existingMfoCount: '3',
    overdueMfoCount: '1',
    totalExistingDebtRub: '100 000',
    ...fields,
  })) data.set(key, value);
  return data;
}

describe('parseMfoScoringForm', () => {
  it('passes the original age, separate debt facts and unknown expensive credit count', () => {
    expect(parseMfoScoringForm(form())).toMatchObject({
      success: true,
      data: {
        age: 17, amountRub: 10_000.50, termDays: 90, existingMfoCount: 3, overdueMfoCount: 1,
        totalExistingDebtRub: 100_000, outstandingOver200PskCount: undefined, wantZeroPercent: false,
      },
    });
  });

  it('keeps the expensive credit count separate and uses the selected contract date', () => {
    const answers = { expensiveCount: '2', lastExpensiveSettlement: 'within_three_days' };
    expect(parseMfoScoringForm(form(answers))).toMatchObject({
      success: true, data: { outstandingOver200PskCount: 2, daysSinceOver100PskSettlement: undefined },
    });
    expect(parseMfoScoringForm(form({ ...answers, applicationDate: '2027-04-01' }))).toMatchObject({
      success: true, data: { outstandingOver100PskCount: 2, daysSinceOver100PskSettlement: 0 },
    });
  });

  it('sends only specifically confirmed first-loan eligibility into the zero-percent filter', () => {
    const data = form({ sbp: 'on', noCalls: 'on' });
    data.append('firstLoanOffer', '2');
    data.append('firstLoanOffer', '5');
    expect(parseMfoScoringForm(data)).toMatchObject({ success: true, data: { firstLoanEligibleOfferIds: [] } });
    data.set('zeroPercent', 'on');
    expect(parseMfoScoringForm(data)).toMatchObject({
      success: true, data: { wantZeroPercent: true, preferredPayout: 'sbp', needNoCalls: true, firstLoanEligibleOfferIds: [2, 5] },
    });
  });

  it('keeps fixed intent filters without substituting the visitor’s credit history or first-loan answers', () => {
    const preset = {
      amountRub: 10_000, termDays: 90, maxAmountRub: 10_001, zeroPercentOnly: true,
      noPhoneCallsOnly: true, roundTheClockOnly: true, badCreditOk: true, payoutMethod: 'card_mir',
    } as const;
    expect(parseMfoScoringForm(form(), preset)).toMatchObject({
      success: true,
      data: {
        creditHistory: 'active_overdue', preferredPayout: 'card_mir', needRoundTheClock: true,
        needNoCalls: true, wantZeroPercent: true, firstLoanEligibleOfferIds: [],
      },
    });
    expect(parseMfoScoringForm(form({ amountRub: '10001,01' }), preset)).toMatchObject({ success: false });
  });

  it.each([['termDays', '366'], ['overdueMfoCount', '4'], ['amountRub', '0'], ['age', '17.5']])(
    'rejects unsupported %s = %s', (field, value) => {
      expect(parseMfoScoringForm(form({ [field]: value }))).toMatchObject({ success: false });
    }
  );
});
