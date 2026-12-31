import { LEGAL_EVIDENCE_REGISTRY, type EvidenceFact } from '@/lib/content/evidence';

export interface CitationGuardResult {
  valid: boolean;
  violations: string[];
  checkedLaws: string[];
  checkedPercentages: string[];
  checkedDates: string[];
}

const RU_MONTHS: Readonly<Record<string, string>> = {
  января: '01',
  февраля: '02',
  марта: '03',
  апреля: '04',
  мая: '05',
  июня: '06',
  июля: '07',
  августа: '08',
  сентября: '09',
  октября: '10',
  ноября: '11',
  декабря: '12',
};

function extractLaws(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d{1,4})-ФЗ(?![\p{L}\p{N}])/giu)) {
    if (m[1]) found.add(`${m[1]}-ФЗ`);
  }
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d{3,5})-[УП](?![\p{L}\p{N}])/giu)) {
    if (m[0]) found.add(m[0].toUpperCase());
  }
  return found;
}

function normalizePercent(rawNum: string): string {
  const normalized = Number(rawNum.replace(',', '.'));
  return Number.isFinite(normalized) ? `${normalized}%` : `${rawNum}%`;
}

function extractPercentages(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/gu)) {
    if (m[1]) found.add(normalizePercent(m[1]));
  }
  return found;
}

function extractFullDates(text: string): Set<string> {
  const found = new Set<string>();
  // ДД.ММ.ГГГГ
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d{2})\.(\d{2})\.(\d{4})(?![\p{L}\p{N}])/gu)) {
    found.add(`${m[3]}-${m[2]}-${m[1]}`);
  }
  // YYYY-MM-DD
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d{4})-(\d{2})-(\d{2})(?![\p{L}\p{N}])/gu)) {
    found.add(`${m[1]}-${m[2]}-${m[3]}`);
  }
  // 1 апреля 2026
  const monthPattern = Object.keys(RU_MONTHS).join('|');
  const ruDateRx = new RegExp(`(?<![\\p{L}\\p{N}])(\\d{1,2})\\s+(${monthPattern})\\s+(\\d{4})(?![\\p{L}\\p{N}])`, 'giu');
  for (const m of text.matchAll(ruDateRx)) {
    const day = (m[1] ?? '').padStart(2, '0');
    const month = RU_MONTHS[(m[2] ?? '').toLowerCase()];
    const year = m[3] ?? '';
    if (month && year) {
      found.add(`${year}-${month}-${day}`);
    }
  }
  return found;
}

export function validateNewsCitations(input: {
  generatedText: string;
  sourceText: string;
  evidenceFacts?: readonly EvidenceFact[];
}): CitationGuardResult {
  const facts = input.evidenceFacts ?? LEGAL_EVIDENCE_REGISTRY;
  const referenceCorpus = [
    input.sourceText,
    ...facts.flatMap((f) => [
      f.lawReference ?? '',
      f.summary,
      f.validFrom,
      f.validTo ?? '',
      typeof f.value === 'number' && (f.unit === 'percent' || f.unit === 'percent_per_day')
        ? `${f.value}%`
        : '',
    ]),
  ].join('\n');

  const allowedLaws = extractLaws(referenceCorpus);
  const allowedPercentages = extractPercentages(referenceCorpus);
  const allowedDates = extractFullDates(referenceCorpus);

  const genLaws = extractLaws(input.generatedText);
  const genPercentages = extractPercentages(input.generatedText);
  const genDates = extractFullDates(input.generatedText);

  const violations: string[] = [];

  for (const law of genLaws) {
    if (!allowedLaws.has(law)) {
      violations.push(`Unverified law reference "${law}" not present in primary source or legal registry`);
    }
  }
  for (const pct of genPercentages) {
    if (!allowedPercentages.has(pct)) {
      violations.push(`Unverified percentage "${pct}" not present in primary source or legal registry`);
    }
  }
  for (const date of genDates) {
    if (!allowedDates.has(date)) {
      violations.push(`Unverified calendar date "${date}" not present in primary source or legal registry`);
    }
  }

  return {
    valid: violations.length === 0,
    violations,
    checkedLaws: [...genLaws].sort(),
    checkedPercentages: [...genPercentages].sort(),
    checkedDates: [...genDates].sort(),
  };
}
