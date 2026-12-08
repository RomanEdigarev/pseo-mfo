import { z } from 'zod';

export const offerIntentTags = [
  'new_mfo', 'zero_pct', 'sbp', 'high_limit', 'no_calls', '24_7', 'credit_card',
  'non_resident', 'non_resident_only', 'installment_il', 'citizenship_kg_tj_uz',
] as const;

export const offerApprovalProfile = z.object({
  bestFor: z.array(z.string().trim().min(1).max(160)).min(1).max(5),
  rejectReasons: z.array(z.string().trim().min(1).max(160)).min(1).max(5),
}).strict();

export const offerMetadata = z.object({
  cbrRegistryNumber: z.string().regex(/^\d{3,20}$/).nullish(),
  cbrComplaintsPer100k: z.number().finite().nonnegative().max(100_000).nullish(),
  termsVerifiedAt: z.string().date().nullish(),
  intentTags: z.array(z.enum(offerIntentTags)).max(offerIntentTags.length)
    .refine((tags) => new Set(tags).size === tags.length).optional(),
  approvalProfile: offerApprovalProfile.nullish(),
});

export type OfferMetadata = z.infer<typeof offerMetadata>;
