import { z } from 'zod';
import {
  PRESCORING_BANDS,
  PRESCORING_ROUTE_CODES,
  PRESCORING_STOP_FACTOR_CODES,
} from './loan-prescoring';

export const PRESCORING_EVENT_TYPES = [
  'score_calculated',
  'whatif_adjusted',
  'route_clicked',
  'offer_clicked',
] as const;

export type PrescoringEventType = (typeof PRESCORING_EVENT_TYPES)[number];

export const prescoringEventSchema = z
  .object({
    page_path: z.literal('/kalkulyator/podbor-zaima').default('/kalkulyator/podbor-zaima'),
    event_type: z.enum(PRESCORING_EVENT_TYPES),
    score_band: z.enum(PRESCORING_BANDS),
    route_code: z.enum(PRESCORING_ROUTE_CODES),
    stop_factor_code: z.enum(PRESCORING_STOP_FACTOR_CODES).nullable().optional(),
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
