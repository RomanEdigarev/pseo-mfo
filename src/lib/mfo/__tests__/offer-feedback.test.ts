import { describe, expect, it } from 'vitest';
import {
  buildOfferFeedbackSummary,
  MIN_FEEDBACK_DISPLAY_COUNT,
  offerFeedbackEventSchema,
} from '../offer-feedback';

describe('offerFeedbackEventSchema (zero-PII .strict() contract)', () => {
  it('accepts all 4 valid zero-PII outcomes (approved, rejected, approved_after_bfl, upsell_imposed)', () => {
    for (const outcome of ['approved', 'rejected', 'approved_after_bfl', 'upsell_imposed']) {
      expect(
        offerFeedbackEventSchema.safeParse({
          offer_slug: 'ekapusta-mfo',
          page_slug: 'posle-bankrotstva',
          outcome,
        }).success,
      ).toBe(true);
    }
  });

  it('rejects invalid outcome, malformed slugs, and any extra PII fields', () => {
    expect(
      offerFeedbackEventSchema.safeParse({
        offer_slug: 'ekapusta-mfo',
        page_slug: 'posle-bankrotstva',
        outcome: 'pending',
      }).success,
    ).toBe(false);

    expect(
      offerFeedbackEventSchema.safeParse({
        offer_slug: 'ekapusta-mfo',
        page_slug: 'posle-bankrotstva',
        outcome: 'approved',
        phone: '+79990000000',
      }).success,
    ).toBe(false);

    expect(
      offerFeedbackEventSchema.safeParse({
        offer_slug: 'ekapusta-mfo',
        page_slug: 'posle-bankrotstva',
        outcome: 'rejected',
        email: 'user@example.ru',
      }).success,
    ).toBe(false);

    expect(
      offerFeedbackEventSchema.safeParse({
        offer_slug: 'UPPER_BAD',
        page_slug: 'posle-bankrotstva',
        outcome: 'approved',
      }).success,
    ).toBe(false);
  });
});

describe('buildOfferFeedbackSummary', () => {
  it('enforces MIN_FEEDBACK_DISPLAY_COUNT = 5 threshold cleanly across all 4 counters', () => {
    expect(MIN_FEEDBACK_DISPLAY_COUNT).toBe(5);

    expect(buildOfferFeedbackSummary(0, 0)).toEqual({
      approvedCount: 0,
      rejectedCount: 0,
      approvedAfterBflCount: 0,
      upsellImposedCount: 0,
      totalCount: 0,
      showCounts: false,
    });

    expect(buildOfferFeedbackSummary(2, 1, 1, 0)).toEqual({
      approvedCount: 2,
      rejectedCount: 1,
      approvedAfterBflCount: 1,
      upsellImposedCount: 0,
      totalCount: 4,
      showCounts: false,
    });

    expect(buildOfferFeedbackSummary(2, 1, 1, 1)).toEqual({
      approvedCount: 2,
      rejectedCount: 1,
      approvedAfterBflCount: 1,
      upsellImposedCount: 1,
      totalCount: 5,
      showCounts: true,
    });

    expect(buildOfferFeedbackSummary(-4, 7, -1, 2)).toEqual({
      approvedCount: 0,
      rejectedCount: 7,
      approvedAfterBflCount: 0,
      upsellImposedCount: 2,
      totalCount: 9,
      showCounts: true,
    });
  });
});
