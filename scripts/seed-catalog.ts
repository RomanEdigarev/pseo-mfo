import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { isBlockedBrandText, isMisleadingPromiseText } from '../src/lib/firewall-guard';
import { pageFilterRulesSchema, pseoSlug } from '../src/lib/pseo/page-record';
import { pseoPath } from '../src/lib/pseo/urls';

const text = z.string().trim().min(1);
const keyword = text.max(200);
const language = z.enum(['ru', 'uz', 'tg', 'ky']);
const wave = z.enum(['existing_55', 'T5-18', 'Wave_1', 'Wave_2', 'Wave_3', 'Wave_4']);
const pageSeed = z.object({
  slug: pseoSlug,
  url: text,
  title: text,
  h1: text,
  subcluster: text,
  mainKeyword: keyword,
  secondaryKeywords: z.array(keyword),
  wsExactSum: z.number().int().nonnegative(),
  wsBaseSum: z.number().int().nonnegative(),
  sources: z.string(),
  wave,
});

export const intentSeed = pageSeed.extend({
  cluster: z.literal('mfo_intent'),
  intentGroup: text,
  intentTags: z.array(z.enum([
    '24_7', 'bad_credit', 'credit_card', 'high_limit', 'installment_il', 'new_mfo',
    'no_calls', 'non_resident', 'refinance', 'sbp', 'zero_pct',
  ])),
  locale: language,
  translationOf: pseoSlug.optional(),
  demandStatus: z.enum(['confirmed_in_exports', 'programmatic_matrix']),
  targetAmountRub: z.number().int().positive(),
  targetTermDays: z.number().int().min(1).max(365),
  filterRules: pageFilterRulesSchema,
}).strict().refine(({ filterRules, targetAmountRub, targetTermDays }) =>
  filterRules.categories.length > 0 &&
  filterRules.targetAmountRub === targetAmountRub &&
  filterRules.targetTermDays === targetTermDays,
'Filter rules must match the seed amount and term and include an offer category');

export const scenarioSeed = pageSeed.extend({
  cluster: z.literal('scenario'),
  relatedCalculator: pseoSlug,
}).strict();

export const calculatorSeed = pageSeed.extend({
  cluster: z.literal('calculator'),
  featureTag: text,
}).strict();

const citySeed = z.object({
  slug: pseoSlug,
  cityName: text,
  cityPrepositional: text,
  regionName: text,
  population: z.number().int().positive(),
  arbitrationCourtName: text,
  arbitrationCourtAddress: text,
  livingWageRub: z.number().int().positive(),
});

export function readSeed<T>(filename: string, schema: z.ZodType<T>): T {
  const raw = readFileSync(path.join(process.cwd(), 'src/db', filename), 'utf8');
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in ${filename}`);
  }

  // Inspect decoded strings as well, so JSON escapes cannot hide a blocked brand.
  if (isBlockedBrandText(raw) || isBlockedBrandText(JSON.stringify(data))) {
    throw new Error(`Firewall violation in ${filename}`);
  }

  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((issue) =>
      issue.path.length ? issue.path.join('.') : issue.message,
    );
    throw new Error(`Invalid seed data in ${filename}: ${details.join(', ')}`);
  }
  return result.data;
}

function keywordKey(query: string) {
  return query.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
    .replace(/(\d)\s+(?=\d{3}(?:\D|$))/gu, '$1')
    .replace(/₽|(?<!\p{L})(?:руб(?:лей|ля|ль)?|р)(?!\p{L})/gu, ' руб ')
    .replace(/%|(?<!\p{L})процент(?:а|ов)?(?!\p{L})/gu, ' процент ')
    .replace(/(?<!\p{L})(?:микро)?(?:заем|займ(?:ы|а|ов)?)(?!\p{L})/gu, ' займ ')
    .replace(/(?<!\p{L})д(?:ней|ня|ень)(?!\p{L})/gu, ' день ')
    .match(/[\p{L}\p{N}]+/gu)?.sort().join(' ');
}

function validateLanguages(intents: z.infer<typeof intentSeed>[]) {
  const cis = intents.filter(({ intentTags }) => intentTags.includes('non_resident'));
  if (cis.length < 10 || cis.length > 15) throw new Error('Expected 10–15 CIS intent seeds');
  const russian = new Set(cis.filter(({ locale }) => locale === 'ru').map(({ slug }) => slug));
  const translations = new Set<string>();
  const locales = new Set<string>();
  for (const { slug, locale, translationOf } of intents) {
    if (locale === 'ru' && !translationOf) continue;
    if (!cis.some((intent) => intent.slug === slug) || locale === 'ru' || !translationOf || !russian.has(translationOf)) {
      throw new Error(`Invalid seed language mapping: ${slug}`);
    }
    const key = `${translationOf}/${locale}`;
    if (translations.has(key)) throw new Error(`Duplicate CIS translation: ${key}`);
    translations.add(key);
    locales.add(locale);
  }
  if (locales.size !== 3) throw new Error('Expected CIS translations in Uzbek, Tajik and Kyrgyz');
}

export function readSeedCatalog() {
  const cities = readSeed('seed-cities.json', z.array(citySeed).length(25));
  const intents = readSeed('seed-mfo-intents.json', z.array(intentSeed).length(400));
  const scenarios = readSeed('seed-scenarios.json', z.array(scenarioSeed).length(150));
  const calculators = readSeed('seed-calculators.json', z.array(calculatorSeed).length(25));

  const pages = [...intents, ...scenarios, ...calculators];
  const slugs = new Set<string>();
  for (const { slug } of [...cities, ...pages]) {
    if (slugs.has(slug)) throw new Error(`Duplicate seed slug: ${slug}`);
    slugs.add(slug);
  }

  const keywordOwners = new Map<string, string>();
  for (const { slug, cluster, url, h1, title, mainKeyword, secondaryKeywords } of pages) {
    if (url !== pseoPath(cluster, slug)) throw new Error(`Invalid seed URL: ${slug}`);
    if (isMisleadingPromiseText(h1) || isMisleadingPromiseText(title)) throw new Error(`Misleading seed heading: ${slug}`);
    for (const query of [mainKeyword, ...secondaryKeywords]) {
      const key = keywordKey(query);
      if (!key || isMisleadingPromiseText(query)) throw new Error(`Invalid seed keyword: ${slug}`);
      const owner = keywordOwners.get(key);
      if (owner) throw new Error(`Seed keyword collision: ${owner} and ${slug}`);
      keywordOwners.set(key, slug);
    }
  }

  const calculatorSlugs = new Set(calculators.map(({ slug }) => slug));
  for (const { slug, relatedCalculator } of scenarios) {
    if (!calculatorSlugs.has(relatedCalculator)) throw new Error(`Unknown related calculator: ${slug}`);
  }
  if (intents.filter(({ wave }) => wave === 'existing_55').length !== 30) {
    throw new Error('Expected 30 existing loan intents');
  }
  validateLanguages(intents);

  return { cities, intents, scenarios, calculators };
}
