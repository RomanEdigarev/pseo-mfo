import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { pages } from '../src/db/schema';
import { isBlockedBrandText } from '../src/lib/firewall-guard';
import { mfoCostExampleSchema, pageFilterRulesSchema, pseoSlug } from '../src/lib/pseo/page-record';
import { GuidePageSchema, MfoIntentPageSchema, PseoPageContentSchema, pseoLocale } from '../src/lib/schemas/pseo-page';

export const cityPreviewFile = 'generated-pages-preview.json';
export const mfoPreviewFile = 'generated-mfo-pages-preview.json';

const livePreview = z.object({ generation: z.object({ source: z.literal('llm'), model: z.string().min(1) }) });

export function assertLiveBatch(...batches: unknown[]) {
  for (const batch of batches) validatePseoData(z.array(livePreview), batch, 'live generation provenance');
}

export const cityPreviewSchema = z.object({
  slug: pseoSlug,
  cluster: z.literal('bfl_city'),
  geoSlug: pseoSlug,
  data: PseoPageContentSchema.extend({ kind: z.literal('bfl') }),
}).refine(({ slug, geoSlug }) => slug === `bankrotstvo-${geoSlug}`, {
  path: ['geoSlug'],
  message: 'City must match the page slug',
});

export const scenarioPreviewSchema = z.object({
  slug: pseoSlug.regex(/^scenarii-/),
  cluster: z.literal('scenario'),
  filterRules: pageFilterRulesSchema,
  data: GuidePageSchema.extend({ kind: z.literal('scenario'), relatedCalculator: pseoSlug }),
});
export const calculatorPreviewSchema = z.object({
  slug: pseoSlug.regex(/^kalkulyator-/),
  cluster: z.literal('calculator'),
  filterRules: pageFilterRulesSchema,
  data: GuidePageSchema.extend({ kind: z.literal('calculator') }),
});
export const mfoPreviewSchema = z.object({
  slug: pseoSlug.regex(/^zaimy-/),
  cluster: z.literal('mfo_intent'),
  filterRules: pageFilterRulesSchema,
  data: MfoIntentPageSchema.extend({ kind: z.literal('mfo_intent'), costExample: mfoCostExampleSchema,
    locale: pseoLocale.optional(), translationOf: pseoSlug.optional() }),
}).refine(({ filterRules, data }) => (
  filterRules.targetAmountRub === data.costExample.amountRub && filterRules.targetTermDays === data.costExample.termDays
), { path: ['filterRules'], message: 'Target amount and term must match the cost example' });

export const guidePreviewSchema = z.discriminatedUnion('cluster', [scenarioPreviewSchema, calculatorPreviewSchema]);
export type GuidePreview = z.infer<typeof guidePreviewSchema>;
export type CityPreview = z.infer<typeof cityPreviewSchema>;
export type MfoPreview = z.infer<typeof mfoPreviewSchema>;
export type ImportedPage = Pick<typeof pages.$inferInsert,
  'slug' | 'cluster' | 'title' | 'description' | 'h1' | 'contentJson' | 'filterRulesJson'
> & { geoSlug: string | null };

export function previewPath(filename: string): string {
  return path.join(process.cwd(), 'src/db', filename);
}

export function readPreview(filename: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(previewPath(filename), 'utf8');
  } catch {
    throw new Error(`Cannot read ${filename}. Run npm run pseo:generate first.`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in ${filename}`);
  }
}

export function validatePseoData<T>(schema: z.ZodType<T>, input: unknown, label: string): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const issues = result.error.issues.map(({ path }) => path.join('.') || 'record');
  throw new Error(`Invalid pSEO data for ${label}: ${issues.join(', ')}`);
}

function parsePreview<T>(schema: z.ZodType<T>, input: unknown, filename: string): T[] {
  const rows = validatePseoData(z.array(z.unknown()), input, filename);
  return rows.map((row, index) => {
    if (isBlockedBrandText(JSON.stringify(row))) {
      throw new Error(`Firewall violation in ${filename}, row ${index + 1}`);
    }
    const slug = z.object({ slug: pseoSlug }).safeParse(row);
    const label = slug.success ? slug.data.slug : `${filename}, row ${index + 1}`;
    return validatePseoData(schema, row, label);
  });
}

export function assertUniqueTitles(rows: ReadonlyArray<{ slug: string; title: string }>): void {
  const titles = new Map<string, string>();
  for (const { slug, title } of rows) {
    const key = title.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    const previous = titles.get(key);
    if (previous !== undefined) throw new Error(`Duplicate title for ${previous} and ${slug}`);
    titles.set(key, slug);
  }
}

export function parsePageBatch(cityData: unknown, mfoData: unknown, guideData: unknown = []): ImportedPage[] {
  const cities = parsePreview(cityPreviewSchema, cityData, cityPreviewFile);
  const intents = parsePreview(mfoPreviewSchema, mfoData, mfoPreviewFile);
  const guides = parsePreview(guidePreviewSchema, guideData, 'guide preview');
  if (!cities.length && !intents.length && !guides.length) throw new Error('Empty pSEO batch');
  const rows: ImportedPage[] = [...cities, ...intents, ...guides].map((page) => {
    const { slug, cluster, data: { title, description, h1, ...contentJson } } = page;
    return {
      slug, cluster, title, description, h1, contentJson,
      geoSlug: page.cluster === 'bfl_city' ? page.geoSlug : null,
      filterRulesJson: page.cluster === 'bfl_city' ? { categories: ['bfl'], defaultCalculator: 'bfl' } : page.filterRules,
    };
  });

  const slugs = new Set<string>();
  for (const { slug } of rows) {
    if (slugs.has(slug)) throw new Error(`Duplicate slug: ${slug}`);
    slugs.add(slug);
  }
  assertUniqueTitles(rows);
  return rows;
}

export function parseWaveBatch(input: unknown): ImportedPage[] {
  const batch = validatePseoData(z.object({ intents: z.array(z.unknown()), guides: z.array(z.unknown()) }), input, 'pSEO wave');
  return parsePageBatch([], batch.intents, batch.guides);
}

export function assertWaveLive(input: unknown) {
  const batch = validatePseoData(z.object({ intents: z.array(z.unknown()), guides: z.array(z.unknown()) }), input, 'pSEO wave');
  assertLiveBatch(batch.intents, batch.guides);
}
