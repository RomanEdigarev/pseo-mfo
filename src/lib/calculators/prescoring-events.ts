import { z } from 'zod';
import { CARD_ROUTE_CODES, CARD_STOP_FACTOR_CODES } from './card-prescoring';
import {
  PRESCORING_BANDS,
  PRESCORING_ROUTE_CODES,
  PRESCORING_STOP_FACTOR_CODES,
} from './loan-prescoring';

export const PRESCORING_EVENT_TYPES = [
  'score_calculated',
  'whatif_adjusted',
  'whatif_upgraded_to_green',
  'dual_scale_switched',
  'route_clicked',
  'offer_clicked',
] as const;

export type PrescoringEventType = (typeof PRESCORING_EVENT_TYPES)[number];

export const PRESCORING_ALLOWED_PAGE_PATHS = [
  '/kalkulyator/podbor-zaima',
  '/kalkulyator/kalkulyator-kreditnoy-karty',
] as const;

const ALL_ROUTE_CODES = [
  ...new Set([...PRESCORING_ROUTE_CODES, ...CARD_ROUTE_CODES]),
] as [string, ...string[]];

const ALL_STOP_FACTOR_CODES = [
  ...new Set([...PRESCORING_STOP_FACTOR_CODES, ...CARD_STOP_FACTOR_CODES]),
] as [string, ...string[]];

export const prescoringEventSchema = z
  .object({
    page_path: z
      .enum(PRESCORING_ALLOWED_PAGE_PATHS)
      .default('/kalkulyator/podbor-zaima'),
    event_type: z.enum(PRESCORING_EVENT_TYPES),
    score_band: z.enum(PRESCORING_BANDS),
    route_code: z.enum(ALL_ROUTE_CODES),
    stop_factor_code: z.enum(ALL_STOP_FACTOR_CODES).nullable().optional(),
    offer_slug: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{0,80}$/)
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.event_type === 'offer_clicked' && !data.offer_slug) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['offer_slug'],
        message: 'offer_slug is required for offer_clicked events',
      });
    }
    if (data.event_type !== 'offer_clicked' && data.offer_slug) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['offer_slug'],
        message: 'offer_slug is only allowed for offer_clicked events',
      });
    }
  });

export type PrescoringEventPayload = z.infer<typeof prescoringEventSchema>;
