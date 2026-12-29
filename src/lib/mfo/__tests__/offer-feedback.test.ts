import { describe, expect, it } from 'vitest';
import {
  buildOfferFeedbackSummary,
  MIN_FEEDBACK_DISPLAY_COUNT,
  offerFeedbackEventSchema,
} from '../offer-feedback';

describe('offerFeedbackEventSchema (zero-PII .strict() contract)', () => {
  it('accepts valid approved and rejected payloads', () => {
    expect(
      offerFeedbackEventSchema.safeParse({
        offer_slug: 'ekapusta-mfo',
        page_slug: 'posle-bankrotstva',
        outcome: 'approved',
      }).success,
    ).toBe(true);

    expect(
      offerFeedbackEventSchema.safeParse({
        offer_slug: 'tbank-kreditnaya-karta',
        page_slug: 'kreditnye-karty-posle-bankrotstva',
        outcome: 'rejected',
      }).success,
    ).toBe(true);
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
  it('enforces MIN_FEEDBACK_DISPLAY_COUNT = 5 threshold cleanly', () => {
    expect(MIN_FEEDBACK_DISPLAY_COUNT).toBe(5);

    expect(buildOfferFeedbackSummary(0, 0)).toEqual({
      approvedCount: 0,
      rejectedCount: 0,
      totalCount: 0,
      showCounts: false,
    });

    expect(buildOfferFeedbackSummary(3, 1)).toEqual({
      approvedCount: 3,
      rejectedCount: 1,
      totalCount: 4,
      showCounts: false,
    });

    expect(buildOfferFeedbackSummary(3, 2)).toEqual({
      approvedCount: 3,
      rejectedCount: 2,
      totalCount: 5,
      showCounts: true,
    });

    expect(buildOfferFeedbackSummary(-4, 7)).toEqual({
      approvedCount: 0,
      rejectedCount: 7,
      totalCount: 7,
      showCounts: true,
    });
  });
});
