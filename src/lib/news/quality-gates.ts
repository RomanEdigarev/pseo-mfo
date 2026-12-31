import { readFileSync } from 'node:fs';
import path from 'node:path';
import { validateClaimsAgainstEvidence } from '@/lib/content/fact-guard';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { validateMetadataBatch } from '../../../scripts/seo/check-metadata';
import { validateNewsCitations } from './citation-guard';
import {
  NEWS_VALID_SLUG_REGEX,
  NewsArticleContentSchema,
  NewsCategorySchema,
  type NewsArticleContent,
  type NewsCategory,
  type NewsQualityReport,
} from './types';

export interface NewsQualityCheckInput {
  slug: string;
  category: NewsCategory;
  title: string;
  description: string;
  h1: string;
  lead: string;
  contentJson: NewsArticleContent;
  sourceUrl: string;
  referenceFactText: string;
  existingNews?: ReadonlyArray<{ slug: string; title: string; description: string; bodyText: string }>;
  commercialTitles?: readonly string[];
  now?: Date;
}

const EVENT_NEWS_MARKER =
  /202[5-9]|цб|банк\p{L}*\s+росси|реестр|исключ|выяв|утверд|подготов|предлож|вступ|поправк|закон|указан|изменен|нов\p{L}*\s+поряд|сводк|чёрн\p{L}*\s+спис|черн\p{L}*\s+спис|дополн|признал|обнов/iu;

let cachedCommercialTitles: string[] | null = null;

function loadDefaultCommercialTitles(): string[] {
  if (cachedCommercialTitles) return cachedCommercialTitles;
  const titles: string[] = [];
  for (const relPath of ['src/db/seed-mfo-intents.json', 'src/db/seed-scenarios.json']) {
    try {
      const parsed = JSON.parse(readFileSync(path.resolve(process.cwd(), relPath), 'utf8')) as Array<{
        keyword?: string;
        h1?: string;
        title?: string;
      }>;
      for (const row of parsed) {
        if (typeof row.keyword === 'string' && row.keyword.trim()) titles.push(row.keyword.trim());
        if (typeof row.h1 === 'string' && row.h1.trim()) titles.push(row.h1.trim());
      }
    } catch {
      // Optional in isolated test dirs
    }
  }
  cachedCommercialTitles = titles;
  return titles;
}

export function flattenNewsArticleText(input: {
  title: string;
  description: string;
  h1: string;
  lead: string;
  contentJson: NewsArticleContent;
}): string {
  return [
    input.title,
    input.description,
    input.h1,
    input.lead,
    ...input.contentJson.keyFacts,
    ...input.contentJson.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
    ...input.contentJson.borrowerActions,
    ...input.contentJson.faq.flatMap((f) => [f.question, f.answer]),
  ].join('\n');
}

function textShingles(text: string, size = 3): Set<string> {
  const words = text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .match(/[\p{L}\p{N}]+/gu) ?? [];
  const result = new Set<string>();
  for (let i = 0; i + size <= words.length; i += 1) {
    result.add(words.slice(i, i + size).join(' '));
  }
  return result;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const s of a) {
    if (b.has(s)) overlap += 1;
  }
  return overlap / (a.size + b.size - overlap);
}

export function runNewsQualityGates(input: NewsQualityCheckInput): NewsQualityReport {
  const now = input.now ?? new Date();
  const errors: string[] = [];
  const warnings: string[] = [];
  const cannibalizationWarnings: string[] = [];
  let firewallBlocked = false;

  if (!NEWS_VALID_SLUG_REGEX.test(input.slug)) {
    errors.push(`Invalid news slug "${input.slug}"`);
  }
  if (!NewsCategorySchema.safeParse(input.category).success) {
    errors.push(`Invalid news category "${input.category}"`);
  }

  const parsedContent = NewsArticleContentSchema.safeParse(input.contentJson);
  if (!parsedContent.success) {
    errors.push(`Invalid contentJson schema: ${parsedContent.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  }

  const fullText = flattenNewsArticleText(input);
  const firewallCorpus = `${input.slug}\n${input.sourceUrl}\n${fullText}`;

  // Gate 1: Employer Firewall (жёсткий блок)
  if (isBlockedBrandText(firewallCorpus)) {
    firewallBlocked = true;
    errors.push('Firewall violation: blocked employer brand detected in article or URL');
  }

  // Gate 2: YMYL / 38-FZ Fact Guard (без неподтверждённых 0% и обещаний)
  const factGuard = validateClaimsAgainstEvidence({
    canonicalPath: `/novosti/${input.slug}`,
    title: input.title,
    description: input.description,
    h1: input.h1,
    introLead: input.lead,
    allTextBlocks: [
      ...input.contentJson.keyFacts,
      ...input.contentJson.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
      ...input.contentJson.borrowerActions,
      ...input.contentJson.faq.flatMap((f) => [f.question, f.answer]),
    ],
    now,
  });
  for (const v of factGuard.violations) {
    errors.push(`FactGuard: ${v}`);
  }
  warnings.push(...factGuard.warnings);

  // Gate 3: Metadata QA (длина title/description, уникальность, 38-ФЗ)
  const metaQa = validateMetadataBatch([
    ...(input.existingNews ?? []).map((n) => ({
      slug: n.slug,
      title: n.title,
      description: n.description,
    })),
    {
      slug: input.slug,
      title: input.title,
      description: input.description,
    },
  ]);
  for (const err of metaQa.errors) {
    if (err.startsWith(`${input.slug}:`) || err.includes(`with ${input.slug}`)) {
      errors.push(`MetadataQA: ${err}`);
    }
  }
  for (const w of metaQa.warnings) {
    if (w.startsWith(`${input.slug}:`)) warnings.push(`MetadataQA: ${w}`);
  }

  // Gate 4: Anti-Hallucination Citation Guard
  const citations = validateNewsCitations({
    generatedText: fullText,
    sourceText: input.referenceFactText,
  });

  // Gate 5: Uniqueness & Anti-Cannibalization
  const incomingShingles = textShingles(fullText, 4);
  for (const prev of input.existingNews ?? []) {
    if (prev.slug === input.slug) continue;
    const sim = jaccard(incomingShingles, textShingles(prev.bodyText, 4));
    if (sim > 0.35) {
      errors.push(`Duplicate copy detected with existing news "${prev.slug}" (${(sim * 100).toFixed(1)}%)`);
    }
  }

  const commercialPool = input.commercialTitles ?? loadDefaultCommercialTitles();
  const normalizedTitle = input.h1.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').trim();
  const titleSet = textShingles(input.h1, 2);
  for (const commercial of commercialPool) {
    const normComm = commercial.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').trim();
    if (normComm === normalizedTitle || jaccard(titleSet, textShingles(commercial, 2)) >= 0.7) {
      cannibalizationWarnings.push(`Possible cannibalization with evergreen intent "${commercial}"`);
    }
  }
  if (!EVENT_NEWS_MARKER.test(`${input.title} ${input.h1}`)) {
    cannibalizationWarnings.push('Title/H1 lacks clear news/event/date marker (risk of competing with evergreen pages)');
  }

  const passed = errors.length === 0 && citations.violations.length === 0 && !firewallBlocked;

  return {
    passed,
    firewallBlocked,
    errors,
    warnings,
    citationViolations: citations.violations,
    cannibalizationWarnings,
    checkedAt: now.toISOString(),
  };
}
