import { z } from 'zod';
import { documentBuilderSlugs } from '@/lib/pseo/urls';

export const DOC_BUILDER_EVENT_TYPES = [
  'form_started',
  'docx_downloaded',
  'pdf_downloaded',
  'text_copied',
  'feedback_yes',
  'feedback_other',
  'next_step_clicked',
] as const;

export type DocBuilderEventType = (typeof DOC_BUILDER_EVENT_TYPES)[number];

/**
 * Закрытый whitelist технических вариантов шаблона (без пользовательских строк / ПДн).
 */
export const ALLOWED_DOC_META_VARIANTS = [
  'within_10_days',
  'with_deadline_restore',
  'dependents_1_full',
  'dependents_2_full',
  'dependents_3_full',
  'dependents_4_full',
  'dependents_5_full',
  'dependents_1_half',
  'dependents_2_half',
  'dependents_3_half',
  'dependents_4_half',
  'dependents_5_half',
  'cooling_30d',
  'after_30d',
  'broker_refund',
  'bank_chargeback',
  'third_parties',
  'debtor_4m_eligible',
  'debtor_4m_early',
] as const;

export type AllowedDocMetaVariant = (typeof ALLOWED_DOC_META_VARIANTS)[number];

export const docBuilderEventSchema = z
  .object({
    template_slug: z.enum(documentBuilderSlugs),
    event_type: z.enum(DOC_BUILDER_EVENT_TYPES),
    meta_variant: z.enum(ALLOWED_DOC_META_VARIANTS).nullable().optional(),
  })
  .strict();

export type DocBuilderEventPayload = z.infer<typeof docBuilderEventSchema>;
