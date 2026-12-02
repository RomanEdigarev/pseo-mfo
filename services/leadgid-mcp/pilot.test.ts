import { describe, expect, it, vi } from 'vitest';
import type { LeadgidPilotOffer } from '../../src/lib/env';
import { networkConversionSchema } from './client';
import { reconcilePilot, summarizeConversions, type LocalPilot } from './pilot';

const paidClick = '9d285c8b-a07f-4904-a5e5-b9648b1430f4';
const organicClick = 'a4d285c8-a07f-4904-a5e5-b9648b1430f4';
const offer = {
  slug: 'pilot-mfo',
  clickSubid: 'subid1',
  firstGoalIds: ['3498'],
  repeatGoalIds: ['3501'],
  paidInvoiceStatuses: ['paid'],
} satisfies LeadgidPilotOffer;
const lead = {
  offer_id: 2973, currency: 'RUB', status: 'approved', payout: '2.10',
  subid1: paidClick, conversion_id: '1', goal_id: 3498, affiliate_invoice_id: 15,
};

function row(overrides: Record<string, unknown> = {}) {
  return networkConversionSchema.parse({ ...lead, ...overrides });
}

describe('Leadgid pilot reconciliation', () => {
  it('counts the attributed cohort, separates invoice cash from confirmation and reports discrepancies', async () => {
    const local: LocalPilot = {
      clickIds: new Set([paidClick]),
      conversions: [
        { leadId: '101', clickId: paidClick, goalId: '3498', status: 'approved', payout: '2.11' },
        { leadId: '2', clickId: paidClick, goalId: '3501', status: 'pending', payout: '0.00' },
        { leadId: '9', clickId: paidClick, goalId: '0', status: 'pending', payout: '0.00' },
      ],
    };
    const invoice = vi.fn().mockResolvedValue({ id: '15', status: 'paid' });
    const data = [
      row(), row(),
      row({ conversion_id: '2', goal_id: 3501, payout: '9.99', affiliate_invoice_id: null }),
      row({ conversion_id: '3', goal_id: 3501, payout: '3.55', affiliate_invoice_id: 15 }),
      row({ conversion_id: '4', goal_id: 3498, subid1: organicClick, payout: '666.00' }),
    ];
    const report = await reconcilePilot(local, data, offer, invoice);
    expect(report).toMatchObject({
      confirmedFirstIssuances: 1, confirmedRepeatIssuances: 2, confirmedRub: '15.64',
      paidRub: '5.65', uninvoicedRub: '9.99', totalsComplete: true,
      clicks: 1, networkConversions: 3, matchedByClickAndGoal: 1, discrepancyCount: 4,
    });
    expect(report.discrepancies.map(({ type }) => type).sort()).toEqual([
      'missing_network', 'missing_postback', 'payout_mismatch', 'status_mismatch',
    ]);
    expect(invoice).toHaveBeenCalledTimes(1);
    expect(invoice).toHaveBeenCalledWith('15');
  });

  it('leaves the paid amount unknown if a paid status cannot be verified', async () => {
    const local = { clickIds: new Set([paidClick]), conversions: [] };
    const invoice = async () => ({ id: '15', status: 'unexpected' });
    expect(await reconcilePilot(local, [row()], offer, invoice)).toMatchObject({
      paidRub: null, confirmedRub: '2.10', unverifiedPaymentRub: '2.10', totalsComplete: true,
    });
  });

  it('recognizes an unpaid invoice status from the financial API', async () => {
    const local = { clickIds: new Set([paidClick]), conversions: [] };
    expect(await reconcilePilot(local, [row()], offer, async () => ({ id: '15', status: 'not_paid' })))
      .toMatchObject({ paidRub: '0.00', confirmedRub: '2.10', unverifiedPaymentRub: '0.00' });
  });

  it('flags uncovered network rows, unsupported currency and unmapped paid goals', async () => {
    const local = { clickIds: new Set([paidClick]), conversions: [] };
    const invoice = vi.fn();
    const data = [row({ subid1: null }), row({ conversion_id: '2', currency: 'USD' }), row({ conversion_id: '3', goal_id: 121 })];
    expect(await reconcilePilot(local, data, offer, invoice)).toMatchObject({
      unattributedNetworkConversions: 1, paidRub: null, confirmedRub: '0.00', totalsComplete: false,
      discrepancies: expect.arrayContaining([
        expect.objectContaining({ type: 'invalid_network_value' }),
        expect.objectContaining({ type: 'unclassified_paid_goal' }),
      ]),
    });
    expect(invoice).not.toHaveBeenCalled();
  });

  it('rejects conflicting duplicates instead of counting both payouts', async () => {
    const local = { clickIds: new Set([paidClick]), conversions: [] };
    await expect(reconcilePilot(local, [row(), row({ payout: '2.11' })], offer, vi.fn())).rejects.toThrow('противоречивые');
  });
});

describe('Leadgid conversion summary', () => {
  it('deduplicates conversions without mixing currencies, goals or pending amounts', () => {
    const result = summarizeConversions([
      row(), row(),
      row({ conversion_id: '2', payout: '0.09' }),
      row({ conversion_id: '3', currency: 'USD' }),
      row({ conversion_id: '4', goal_id: 3501, status: 'pending' }),
      row({ conversion_id: '5', goal_id: 3501, payout: null }),
    ]);
    expect(result.conversionCount).toBe(5);
    expect(result.groups).toEqual([
      { goalId: '3498', status: 'approved', currency: 'RUB', count: 2, confirmedPayout: '2.19', missingPayoutCount: 0 },
      { goalId: '3498', status: 'approved', currency: 'USD', count: 1, confirmedPayout: '2.10', missingPayoutCount: 0 },
      { goalId: '3501', status: 'pending', currency: 'RUB', count: 1, confirmedPayout: null, missingPayoutCount: 0 },
      { goalId: '3501', status: 'approved', currency: 'RUB', count: 1, confirmedPayout: null, missingPayoutCount: 1 },
    ]);
    expect(JSON.stringify(result)).not.toContain(paidClick);
  });

  it('rejects conflicting duplicates instead of counting both payouts', () => {
    expect(() => summarizeConversions([row(), row({ payout: '2.11' })])).toThrow('противоречивые');
  });
});
