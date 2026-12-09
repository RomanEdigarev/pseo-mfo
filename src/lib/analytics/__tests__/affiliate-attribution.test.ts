import { describe, expect, it } from 'vitest';
import { buildAffiliateAttribution } from '../affiliate-attribution';

describe('affiliate-attribution (SEO-04)', () => {
  it('deduplicates multiclicks in 1 session into 1 unique outbound session and 3 outbound clicks', () => {
    const report = buildAffiliateAttribution({
      clicks: [
        {
          clickId: 'c1',
          offerId: 10,
          offerSlug: 'dobrozaim',
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: 'visit-1',
          status: 'approved',
          payoutRub: 1850,
          createdAt: '2026-12-01T10:00:00Z',
        },
        {
          clickId: 'c2',
          offerId: 11,
          offerSlug: 'ekapusta',
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: 'visit-1',
          status: 'pending',
          payoutRub: 0,
          createdAt: '2026-12-01T10:02:00Z',
        },
        {
          clickId: 'c3',
          offerId: 12,
          offerSlug: 'zaimer',
          network: 'rafinad',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: 'visit-1',
          status: 'rejected',
          payoutRub: 0,
          createdAt: '2026-12-01T10:03:00Z',
        },
      ],
      postbacks: [
        {
          leadId: 'L1',
          goalId: 'G1',
          network: 'leadgid',
          clickId: 'c1',
          status: 'approved',
          payoutRub: 1850,
          isPaid: true,
          receivedAt: '2026-12-16T10:00:00Z', // late postback (+15 days)
        },
        {
          leadId: 'L2',
          goalId: 'G1',
          network: 'leadgid',
          clickId: 'c2',
          status: 'pending',
          payoutRub: 1500,
          receivedAt: '2026-12-02T10:00:00Z',
        },
        {
          leadId: 'L3',
          goalId: 'G2',
          network: 'rafinad',
          clickId: 'c3',
          status: 'rejected',
          payoutRub: 0,
          receivedAt: '2026-12-04T10:00:00Z',
        },
      ],
      metrikaSessions: [{ date: '2026-12-01', canonicalPath: '/zaimy/na-30-dney', visits: 10 }],
    });

    expect(report.totals.outboundClicks).toBe(3);
    expect(report.totals.uniqueOutboundSessions).toBe(1);
    expect(report.totals.outboundRate).toBe(0.1);
    expect(report.totals.approvedCount).toBe(1);
    expect(report.totals.pendingCount).toBe(1);
    expect(report.totals.rejectedCount).toBe(1);
    // Pending 1500 RUB must NOT be summed into approved or paid revenue
    expect(report.totals.approvedRevenueRub).toBe(1850);
    expect(report.totals.paidRevenueRub).toBe(1850);
    expect(report.totals.pendingRevenueRub).toBe(1500);
    expect(report.totals.approvedRevenuePerSession).toBe(185);
    expect(report.totals.paidRevenuePerSession).toBe(185);
    expect(report.totals.holdDaysMedian).toBe(9); // median of [15, 3]
    expect(report.totals.rejectionRate).toBe(0.5);
    expect(report.totals.confidence).toBe('low');
    expect(report.byUrl[0]?.key).toBe('/zaimy/na-30-dney');
  });

  it('routes unmatched and network-mismatched postbacks into unmatchedReconciliationQueue', () => {
    const report = buildAffiliateAttribution({
      clicks: [
        {
          clickId: 'c-leadgid',
          offerId: 10,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          status: 'clicked',
          payoutRub: 0,
          createdAt: '2026-12-01T10:00:00Z',
        },
      ],
      postbacks: [
        {
          leadId: 'L-missing',
          goalId: 'G1',
          network: 'leadgid',
          clickId: 'c-nonexistent',
          status: 'approved',
          payoutRub: 2000,
        },
        {
          leadId: 'L-mismatch',
          goalId: 'G2',
          network: 'rafinad',
          clickId: 'c-leadgid',
          status: 'approved',
          payoutRub: 1200,
        },
      ],
    });

    expect(report.totals.approvedCount).toBe(0);
    expect(report.totals.approvedRevenueRub).toBe(0);
    expect(report.unmatchedReconciliationQueue).toEqual([
      expect.objectContaining({ leadId: 'L-missing', reason: 'CLICK_NOT_FOUND' }),
      expect.objectContaining({ leadId: 'L-mismatch', reason: 'NETWORK_MISMATCH' }),
    ]);
  });

  it('groups DB clicks without sessionId via 30m window heuristic (3 clicks in 90s = 1 session; +45m = 2nd session)', () => {
    const report = buildAffiliateAttribution({
      clicks: [
        {
          clickId: 'db-1',
          offerId: 10,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: undefined,
          campaign: null,
          status: 'approved',
          payoutRub: 1800,
          createdAt: '2026-12-08T10:00:00Z',
        },
        {
          clickId: 'db-2',
          offerId: 11,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: undefined,
          campaign: null,
          status: 'clicked',
          payoutRub: 0,
          createdAt: '2026-12-08T10:00:45Z',
        },
        {
          clickId: 'db-3',
          offerId: 12,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: undefined,
          campaign: null,
          status: 'clicked',
          payoutRub: 0,
          createdAt: '2026-12-08T10:01:30Z',
        },
        {
          clickId: 'db-4',
          offerId: 10,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          sessionId: undefined,
          campaign: null,
          status: 'clicked',
          payoutRub: 0,
          createdAt: '2026-12-08T10:47:00Z',
        },
      ],
      postbacks: [],
    });

    expect(report.sessionGroupingMode).toBe('time_window_heuristic_30m');
    expect(report.totals.outboundClicks).toBe(4);
    expect(report.totals.uniqueOutboundSessions).toBe(2);
  });

  it('excludes paid campaign clicks from organic metrics and does not collapse paid visitors by campaign name', () => {
    const report = buildAffiliateAttribution({
      clicks: [
        {
          clickId: 'org-1',
          offerId: 10,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          campaign: null,
          status: 'approved',
          payoutRub: 1000,
          createdAt: '2026-12-08T10:00:00Z',
        },
        {
          clickId: 'paid-1',
          offerId: 10,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          campaign: 'opora-mfo-pilot',
          status: 'approved',
          payoutRub: 2000,
          createdAt: '2026-12-08T11:00:00Z',
        },
        {
          clickId: 'paid-2',
          offerId: 11,
          network: 'leadgid',
          pageSlug: 'zaimy-na-30-dney',
          campaign: 'opora-mfo-pilot',
          status: 'clicked',
          payoutRub: 0,
          createdAt: '2026-12-08T13:30:00Z',
        },
      ],
      postbacks: [
        {
          leadId: 'L-org',
          goalId: 'G1',
          network: 'leadgid',
          clickId: 'org-1',
          status: 'approved',
          payoutRub: 1000,
        },
        {
          leadId: 'L-paid',
          goalId: 'G1',
          network: 'leadgid',
          clickId: 'paid-1',
          status: 'approved',
          payoutRub: 2000,
        },
      ],
      metrikaSessions: [{ date: '2026-12-08', canonicalPath: '/zaimy/na-30-dney', visits: 10 }],
      trafficScope: 'organic_only',
    });

    expect(report.trafficScope).toBe('organic_only');
    expect(report.totals.outboundClicks).toBe(1);
    expect(report.totals.uniqueOutboundSessions).toBe(1);
    expect(report.totals.outboundRate).toBe(0.1);
    expect(report.totals.approvedRevenueRub).toBe(1000);
    expect(report.totals.approvedRevenuePerSession).toBe(100);

    expect(report.paidCampaignSummary.outboundClicks).toBe(2);
    expect(report.paidCampaignSummary.uniqueOutboundSessions).toBe(2);
    expect(report.paidCampaignSummary.approvedRevenueRub).toBe(2000);
    expect(report.paidCampaignSummary.byCampaign[0]?.key).toBe('opora-mfo-pilot');
  });
});
