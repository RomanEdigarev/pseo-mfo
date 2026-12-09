import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isBlockedBrandText, isMisleadingPromiseText } from '@/lib/firewall-guard';

export interface MetadataQaItem {
  slug: string;
  title: string;
  description: string;
  locale?: string;
  translationOf?: string;
  nonResidentOnly?: boolean;
}

export interface MetadataQaOptions {
  minTitleLength?: number;
  maxTitleLength?: number;
  recommendedMaxTitleLength?: number;
  minDescriptionLength?: number;
  maxDescriptionLength?: number;
  recommendedMaxDescriptionLength?: number;
}

export interface MetadataQaResult {
  ok: boolean;
  checkedCount: number;
  errors: string[];
  warnings: string[];
}

const STOP_38FZ_PATTERNS: readonly RegExp[] = [
  /100\s*%\s*(?:одобрени|списани)/iu,
  /без\s+отказа\s+всем/iu,
  /(?:гарантированн\p{L}*\s+(?:одобрени|списани|выдач)|гарантируем\s+(?:одобрени|списани|выдач)|(?<![\p{L}\p{N}_])гарантированно(?![\p{L}\p{N}_]))/iu,
  /(?<![\p{L}\p{N}_])лучш(?:ий|ая|ее|ие|их|им)(?![\p{L}\p{N}_])/iu,
];

const VALID_CIS_LOCALES = new Set(['ru', 'uz', 'tg', 'ky']);

export function validateMetadataBatch(
  items: readonly MetadataQaItem[],
  options: MetadataQaOptions = {},
): MetadataQaResult {
  const minTitle = options.minTitleLength ?? 30;
  const maxTitle = options.maxTitleLength ?? 75;
  const recMaxTitle = options.recommendedMaxTitleLength ?? 68;
  const minDesc = options.minDescriptionLength ?? 90;
  const maxDesc = options.maxDescriptionLength ?? 175;
  const recMaxDesc = options.recommendedMaxDescriptionLength ?? 165;

  const errors: string[] = [];
  const warnings: string[] = [];
  const seenTitles = new Map<string, string>();
  const seenDescriptions = new Map<string, string>();
  const allSlugs = new Set(items.map((i) => i.slug.replace(/^zaimy-/, '')));

  for (const item of items) {
    const title = item.title.trim();
    const desc = item.description.trim();

    if (title.length < minTitle || title.length > maxTitle) {
      errors.push(`${item.slug}: title length ${title.length} outside [${minTitle}, ${maxTitle}]`);
    } else if (title.length > recMaxTitle) {
      warnings.push(`${item.slug}: title length ${title.length} exceeds recommended ${recMaxTitle}`);
    }

    if (desc.length < minDesc || desc.length > maxDesc) {
      errors.push(`${item.slug}: description length ${desc.length} outside [${minDesc}, ${maxDesc}]`);
    } else if (desc.length > recMaxDesc) {
      warnings.push(`${item.slug}: description length ${desc.length} exceeds recommended ${recMaxDesc}`);
    }

    const normTitle = title.toLowerCase();
    const prevTitleSlug = seenTitles.get(normTitle);
    if (prevTitleSlug) {
      errors.push(`${item.slug}: duplicate title with ${prevTitleSlug}`);
    } else {
      seenTitles.set(normTitle, item.slug);
    }

    const normDesc = desc.toLowerCase();
    const prevDescSlug = seenDescriptions.get(normDesc);
    if (prevDescSlug) {
      errors.push(`${item.slug}: duplicate description with ${prevDescSlug}`);
    } else {
      seenDescriptions.set(normDesc, item.slug);
    }

    const combined = `${title}\n${desc}`;
    if (isBlockedBrandText(combined)) {
      errors.push(`${item.slug}: firewall blocked brand detected in metadata`);
    }
    if (isMisleadingPromiseText(combined) || STOP_38FZ_PATTERNS.some((rx) => rx.test(combined))) {
      errors.push(`${item.slug}: prohibited 38-FZ promise phrase detected in metadata`);
    }

    if (item.locale !== undefined) {
      if (!VALID_CIS_LOCALES.has(item.locale)) {
        errors.push(`${item.slug}: invalid locale "${item.locale}"`);
      }
      if (item.locale !== 'ru' && (!item.translationOf || !allSlugs.has(item.translationOf))) {
        errors.push(`${item.slug}: translationOf "${item.translationOf ?? ''}" must reference an existing root slug`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    checkedCount: items.length,
    errors,
    warnings,
  };
}

export function loadPreviewMetadataItems(rootDir = process.cwd()): MetadataQaItem[] {
  type PreviewRow = {
    slug: string;
    filterRules?: { nonResidentOnly?: boolean };
    data: {
      title: string;
      description: string;
      locale?: string;
      translationOf?: string;
    };
  };

  const bfl = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-pages-preview.json'), 'utf8')) as PreviewRow[];
  const mfo = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-mfo-pages-preview.json'), 'utf8')) as PreviewRow[];
  const t518 = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-t5-18-pages.json'), 'utf8')) as {
    intents: PreviewRow[];
    guides: PreviewRow[];
  };

  return [...bfl, ...mfo, ...t518.intents, ...t518.guides].map((row) => ({
    slug: row.slug,
    title: row.data.title,
    description: row.data.description,
    locale: row.data.locale,
    translationOf: row.data.translationOf,
    nonResidentOnly: row.filterRules?.nonResidentOnly,
  }));
}

export function runCheckMetadata(): MetadataQaResult {
  const items = loadPreviewMetadataItems();
  const result = validateMetadataBatch(items);

  if (result.warnings.length > 0) {
    console.warn(`Metadata QA warnings (${result.warnings.length}):\n${result.warnings.slice(0, 10).join('\n')}`);
  }
  if (!result.ok) {
    console.error(`Metadata QA FAILED (${result.errors.length} errors):\n${result.errors.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log(`Metadata QA PASSED (${result.checkedCount} pages, ${result.warnings.length} warnings).`);
  }
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runCheckMetadata();
}
