import { z } from 'zod';
import { isBlockedBrandText, isMisleadingPromiseText } from '../firewall-guard';
import { estimateNewStandardMfoRepayment } from '../finance/mfo-cap';
import { GuidePageSchema, MfoIntentPageSchema, PseoPageContentSchema, pseoLocale } from '../schemas/pseo-page';

const payoutMethods = ['card_mir', 'card_visa_mc', 'sbp', 'yoomoney', 'bank_account'] as const;
export const pseoSlug = z.string().max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const trackingSlug = pseoSlug.refine((slug) => /^[a-z]/.test(slug));
const amount = z.number().int().positive().max(1_000_000_000_000);
const term = z.number().int().min(1).max(365);
const text = z.string().trim().min(1);

export const pageFilterRulesSchema = z.object({
  categories: z.array(z.enum(['bfl', 'refinance', 'credit_card', 'mfo'])),
  targetAmountRub: amount.optional(),
  targetTermDays: term.optional(),
  minAmountRub: amount.optional(),
  maxAmountRub: amount.optional(),
  zeroPercentOnly: z.boolean().optional(),
  badCreditOk: z.boolean().optional(),
  roundTheClockOnly: z.boolean().optional(),
  noPhoneCallsOnly: z.boolean().optional(),
  nonResidentOnly: z.boolean().optional(),
  payoutMethod: z.enum(payoutMethods).optional(),
  defaultCalculator: z.enum(['bfl', 'mfo_cap', 'mfo_scoring']),
}).refine(({ minAmountRub, maxAmountRub }) => minAmountRub === undefined || maxAmountRub === undefined || minAmountRub <= maxAmountRub);

export const mfoCostExampleSchema = z.object({
  amountRub: amount,
  termDays: term,
  zeroPercentReturnRub: z.number().finite().positive(),
  standardRateReturnRub: z.number().finite().positive(),
  legalMaxCapTotalRub: z.number().finite().positive(),
}).refine((example) => {
  const { estimatedReturnRub, legalMaxCapTotalRub } = estimateNewStandardMfoRepayment(example.amountRub, example.termDays);
  return example.zeroPercentReturnRub === example.amountRub && example.standardRateReturnRub === estimatedReturnRub &&
    example.legalMaxCapTotalRub === legalMaxCapTotalRub;
}, 'Cost example must match the current standard repayment calculation');

const editorialMetadata = { title: true, description: true, h1: true } as const;
const pageContent = z.discriminatedUnion('kind', [
  PseoPageContentSchema.omit(editorialMetadata).extend({ kind: z.literal('bfl') }),
  MfoIntentPageSchema.omit(editorialMetadata).extend({
    kind: z.literal('mfo_intent'),
    costExample: mfoCostExampleSchema,
    locale: pseoLocale.optional(),
    translationOf: pseoSlug.optional(),
  }),
  GuidePageSchema.omit(editorialMetadata).extend({ kind: z.literal('scenario'), relatedCalculator: pseoSlug }),
  GuidePageSchema.omit(editorialMetadata).extend({ kind: z.literal('calculator') }),
]);

const isoDateTime = z.union([z.string(), z.date()]).transform((val) => (val instanceof Date ? val.toISOString() : val));

const publishedPage = z.object({
  slug: trackingSlug,
  title: text,
  description: text,
  h1: text,
  contentJson: pageContent,
  filterRulesJson: pageFilterRulesSchema,
  createdAt: isoDateTime.optional(),
  updatedAt: isoDateTime.optional(),
  city: z.object({
    cityName: text,
    regionName: text,
    arbitrationCourtName: text,
    arbitrationCourtAddress: text,
    livingWageRub: z.number().int().positive(),
  }).nullable(),
});

export type PublishedPage = z.infer<typeof publishedPage>;
export type PageFilters = PublishedPage['filterRulesJson'];
export type CostExample = Extract<PublishedPage['contentJson'], { kind: 'mfo_intent' }>['costExample'];
export type PageCluster = 'calculator' | 'bfl_city' | 'scenario' | 'mfo_intent';

export function parsePublishedPage(row: unknown, cluster: PageCluster): PublishedPage | null {
  const parsed = publishedPage.safeParse(row);
  if (!parsed.success) return null;
  const publicContent = JSON.stringify(parsed.data, (_key, value: unknown) =>
    typeof value === 'string' ? value.replace(/\s+/gu, ' ') : value,
  );
  if (isBlockedBrandText(publicContent) || isMisleadingPromiseText(publicContent)) return null;

  const page = parsed.data;
  const { contentJson, filterRulesJson } = page;
  if (cluster === 'bfl_city' && (!page.city || contentJson.kind !== 'bfl' || filterRulesJson.defaultCalculator !== 'bfl')) return null;
  if (cluster !== 'bfl_city' && (page.city || contentJson.kind !== cluster)) return null;

  return page;
}
