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
] as const;

export type PrescoringEventType = (typeof PRESCORING_EVENT_TYPES)[number];

export const prescoringEventSchema = z
  .object({
    page_path: z.literal('/kalkulyator/podbor-zaima').default('/kalkulyator/podbor-zaima'),
    event_type: z.enum(PRESCORING_EVENT_TYPES),
    score_band: z.enum(PRESCORING_BANDS),
    route_code: z.enum(PRESCORING_ROUTE_CODES),
    stop_factor_code: z.enum(PRESCORING_STOP_FACTOR_CODES).nullable().optional(),
  })
  .strict();

export type PrescoringEventPayload = z.infer<typeof prescoringEventSchema>;
