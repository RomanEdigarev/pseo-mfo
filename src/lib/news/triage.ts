import { LEGAL_EVIDENCE_REGISTRY } from '@/lib/content/evidence';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { getAllMfoEntities } from '@/lib/mfo/directory-store';
import { calculatorPaths, documentBuilderPath } from '@/lib/pseo/urls';
import type { NewsCategory, NewsMatchedMetadata } from './types';

export const MIN_TRIAGE_SCORE = 30;

export const ALLOWED_NEWS_INTENT_SLUGS = [
  'pod-0-procentov',
  'bez-strahovki-i-podpisok',
  'bez-zvonkov',
  'cherez-gosuslugi',
  'samozanyatym',
  'refinansirovanie-mikrozaymov',
  's-plohoy-ki',
  'posle-bankrotstva',
  'na-kartu-mir',
  'po-sbp',
] as const;

export const ALLOWED_NEWS_TOOL_PATHS = [
  calculatorPaths.mfo_scoring,
  calculatorPaths.mfo_cap,
  calculatorPaths.mfo_eligibility,
  calculatorPaths.mfo_checker,
  calculatorPaths.bfl,
  calculatorPaths.fssp_pm,
  documentBuilderPath,
] as const;

interface ScoringRule {
  pattern: RegExp;
  weight: number;
  category: NewsCategory;
}

const POSITIVE_RULES: readonly ScoringRule[] = [
  { pattern: /(?<![\p{L}\p{N}])545-фз(?![\p{L}\p{N}])/iu, weight: 45, category: 'zakony' },
  { pattern: /(?<![\p{L}\p{N}])353-фз(?![\p{L}\p{N}])/iu, weight: 40, category: 'zakony' },
  { pattern: /(?<![\p{L}\p{N}])151-фз(?![\p{L}\p{N}])/iu, weight: 40, category: 'zakony' },
  { pattern: /(?<![\p{L}\p{N}])127-фз(?![\p{L}\p{N}])/iu, weight: 40, category: 'bankrotstvo' },
  { pattern: /(?<![\p{L}\p{N}])230-фз(?![\p{L}\p{N}])/iu, weight: 40, category: 'bankrotstvo' },
  { pattern: /(?<![\p{L}\p{N}])41-фз(?![\p{L}\p{N}])/iu, weight: 35, category: 'mfo' },
  { pattern: /(?<![\p{L}\p{N}])9-фз(?![\p{L}\p{N}])/iu, weight: 30, category: 'zakony' },
  { pattern: /(?<![\p{L}\p{N}])161-фз(?![\p{L}\p{N}])/iu, weight: 45, category: 'bki' },
  { pattern: /микрофинанс\p{L}*|(?<![\p{L}\p{N}])мфо(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])мфк(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])мкк(?![\p{L}\p{N}])/iu, weight: 35, category: 'mfo' },
  { pattern: /микрозайм\p{L}*|потребительск\p{L}*\s+займ\p{L}*/iu, weight: 35, category: 'mfo' },
  { pattern: /полн\p{L}*\s+стоимост\p{L}*\s+(?:кредит|займ)|(?<![\p{L}\p{N}])пск(?![\p{L}\p{N}])/iu, weight: 30, category: 'mfo' },
  { pattern: /период\p{L}*\s+охлаждени/iu, weight: 35, category: 'zakony' },
  { pattern: /самозапрет\p{L}*/iu, weight: 35, category: 'bki' },
  { pattern: /бюро\s+кредитн\p{L}*\s+истор|(?<![\p{L}\p{N}])бки(?![\p{L}\p{N}])/iu, weight: 35, category: 'bki' },
  { pattern: /антифрод|финцерт|без\s+добровольного\s+согласия|биометри\p{L}*|(?<![\p{L}\p{N}])ебс(?![\p{L}\p{N}])/iu, weight: 40, category: 'bki' },
  { pattern: /банкротств\p{L}*\s+(?:граждан|физлиц|физическ)|внесудебн\p{L}*\s+банкротств/iu, weight: 40, category: 'bankrotstvo' },
  { pattern: /(?<![\p{L}\p{N}])фссп(?![\p{L}\p{N}])|судебн\p{L}*\s+пристав|прожиточн\p{L}*\s+минимум|коллектор\p{L}*/iu, weight: 30, category: 'bankrotstvo' },
  { pattern: /нелегальн\p{L}*\s+кредитор|чёрн\p{L}*\s+спис\p{L}*\s+цб|реестр\p{L}*\s+мфо/iu, weight: 35, category: 'reestr-cb' },
  { pattern: /кредитн\p{L}*\s+каникул|долгов\p{L}*\s+нагрузк|(?<![\p{L}\p{N}])пдн(?![\p{L}\p{N}])/iu, weight: 25, category: 'mfo' },
  { pattern: /дополнительн\p{L}*\s+услуг|навязыван\p{L}*\s+страхов|отказ\p{L}*\s+от\s+страхов/iu, weight: 25, category: 'zakony' },
];

const NEGATIVE_RULES: readonly RegExp[] = [
  /памятн\p{L}*\s+(?:серебрян\p{L}*\s+|золот\p{L}*\s+)?монет/iu,
  /инвестиционн\p{L}*\s+монет/iu,
  /курс\p{L}*\s+иностранн\p{L}*\s+валют/iu,
  /тариф\p{L}*\s+осаго|зеленая\s+карта|страховани\p{L}*\s+экспорт/iu,
  /внешнеторгов\p{L}*\s+контракт|таможенн\p{L}*\s+декларац/iu,
  /негосударственн\p{L}*\s+пенсионн\p{L}*\s+фонд|(?<![\p{L}\p{N}])нпф(?![\p{L}\p{N}])/iu,
  /листинг\p{L}*\s+акций|облигац\p{L}*\s+эмитент/iu,
];

export interface ExistingNewsRef {
  externalUrl: string;
  titleRaw: string;
  documentNumber: string | null;
}

export interface TriageResult {
  status: 'queued' | 'skipped_low_score' | 'skipped_duplicate' | 'rejected_firewall';
  score: number;
  category: NewsCategory | null;
  documentNumber: string | null;
  reason: string;
  matchedMetadata: NewsMatchedMetadata;
}

export function extractDocumentNumber(text: string): string | null {
  const lawMatch = /(?<![\p{L}\p{N}])(\d{1,4}-ФЗ)(?![\p{L}\p{N}])/iu.exec(text);
  if (lawMatch?.[1]) return lawMatch[1].toUpperCase();
  const cbrActMatch = /№\s*(\d{3,5}-[УП])(?![\p{L}\p{N}])/iu.exec(text);
  if (cbrActMatch?.[1]) return cbrActMatch[1].toUpperCase();
  return null;
}

export function extractAllLawRefs(text: string): string[] {
  const matches = new Set<string>();
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d{1,4}-ФЗ)(?![\p{L}\p{N}])/giu)) {
    if (m[1]) matches.add(m[1].toUpperCase());
  }
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d{3,5}-[УП])(?![\p{L}\p{N}])/giu)) {
    if (m[1]) matches.add(m[1].toUpperCase());
  }
  return [...matches].sort();
}

function titleShingles(title: string): Set<string> {
  const words = title
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  const result = new Set<string>();
  for (let i = 0; i + 2 <= words.length; i += 1) {
    result.add(`${words[i]} ${words[i + 1]}`);
  }
  if (result.size === 0) {
    for (const w of words) result.add(w);
  }
  return result;
}

export function computeTitleSimilarity(a: string, b: string): number {
  const setA = titleShingles(a);
  const setB = titleShingles(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let overlap = 0;
  for (const s of setA) {
    if (setB.has(s)) overlap += 1;
  }
  return overlap / (setA.size + setB.size - overlap);
}

export function matchEvidenceFactIds(text: string): string[] {
  const lowered = text.toLowerCase();
  const matched = new Set<string>();
  for (const fact of LEGAL_EVIDENCE_REGISTRY) {
    if (fact.id.startsWith('law_545fz_') && /545-фз|потолок\s+100%|пск\s+(?:свыше|более|>)\s*(?:100|200)/iu.test(lowered)) {
      matched.add(fact.id);
    } else if (fact.id.startsWith('law_41fz_') && /41-фз|биометри|(?<![\p{L}\p{N}])ебс(?![\p{L}\p{N}])/iu.test(lowered)) {
      matched.add(fact.id);
    } else if (fact.id.startsWith('law_9fz_') && /9-фз|период\p{L}*\s+охлаждени\p{L}*\s+(?:4|48)\s+час/iu.test(lowered)) {
      matched.add(fact.id);
    } else if (fact.id.startsWith('law_161fz_') && /161-фз|финцерт|антифрод/iu.test(lowered)) {
      matched.add(fact.id);
    } else if (fact.id.startsWith('law_353fz_') && /353-фз|0[.,]8\s*%|дополнительн\p{L}*\s+услуг/iu.test(lowered)) {
      matched.add(fact.id);
    }
  }
  return [...matched];
}

export function matchMfoSlugsFromText(text: string): string[] {
  const entities = getAllMfoEntities();
  if (entities.length === 0) return [];

  const matched = new Set<string>();
  const lowered = text.toLowerCase();
  const innCandidates = new Set(text.match(/\b\d{10}\b/g) ?? []);

  for (const entity of entities) {
    if (matched.size >= 8) break;
    if (entity.inn && innCandidates.has(entity.inn)) {
      matched.add(entity.slug);
      continue;
    }
    if (entity.regNumber && text.includes(entity.regNumber)) {
      matched.add(entity.slug);
      continue;
    }
    const brand = entity.brandName?.trim();
    if (brand && brand.length >= 6) {
      const escaped = brand.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const rx = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu');
      if (rx.test(lowered)) {
        matched.add(entity.slug);
      }
    }
  }
  return [...matched];
}

export function selectToolPathsAndIntents(
  category: NewsCategory,
  text: string,
): { toolPaths: string[]; intentSlugs: string[] } {
  const lowered = text.toLowerCase();
  const tools = new Set<string>();
  const intents = new Set<string>();

  if (category === 'bankrotstvo' || /банкротств|127-фз/iu.test(lowered)) {
    tools.add(calculatorPaths.bfl);
    intents.add('posle-bankrotstva');
  }
  if (/фссп|пристав|прожиточн\p{L}*\s+минимум|удержан/iu.test(lowered)) {
    tools.add(calculatorPaths.fssp_pm);
    tools.add(documentBuilderPath);
  }
  if (/545-фз|пск|охлаждени|ебс|биометри|41-фз/iu.test(lowered)) {
    tools.add(calculatorPaths.mfo_eligibility);
    intents.add('cherez-gosuslugi');
  }
  if (/353-фз|переплат|ставк|страхов|дополнительн\p{L}*\s+услуг/iu.test(lowered)) {
    tools.add(calculatorPaths.mfo_cap);
    intents.add('bez-strahovki-i-podpisok');
  }
  if (/реестр|нелегальн|исключ|мошенн|антифрод|161-фз/iu.test(lowered)) {
    tools.add(calculatorPaths.mfo_checker);
  }
  if (/самозанят/iu.test(lowered)) {
    intents.add('samozanyatym');
  }
  if (/рефинансирован/iu.test(lowered)) {
    intents.add('refinansirovanie-mikrozaymov');
  }
  if (/бки|кредитн\p{L}*\s+истор|самозапрет/iu.test(lowered)) {
    tools.add(calculatorPaths.mfo_scoring);
    intents.add('s-plohoy-ki');
  }

  if (tools.size === 0) {
    tools.add(calculatorPaths.mfo_scoring);
    tools.add(calculatorPaths.mfo_checker);
  }
  if (intents.size === 0) {
    intents.add('pod-0-procentov');
    intents.add('bez-strahovki-i-podpisok');
  }

  const allowedToolSet = new Set<string>(ALLOWED_NEWS_TOOL_PATHS);
  const allowedIntentSet = new Set<string>(ALLOWED_NEWS_INTENT_SLUGS);

  return {
    toolPaths: [...tools].filter((t) => allowedToolSet.has(t)).slice(0, 3),
    intentSlugs: [...intents].filter((s) => allowedIntentSet.has(s)).slice(0, 3),
  };
}

export function triageRawNewsItem(
  input: {
    externalUrl: string;
    titleRaw: string;
    summaryRaw: string;
    bodyRaw: string;
  },
  existing: readonly ExistingNewsRef[] = [],
): TriageResult {
  const fullText = `${input.titleRaw}\n${input.summaryRaw}\n${input.bodyRaw}`;
  const emptyMeta: NewsMatchedMetadata = {
    matchedMfoSlugs: [],
    evidenceFactIds: [],
    toolPaths: [],
    intentSlugs: [],
    extractedLaws: [],
  };

  if (isBlockedBrandText(fullText) || isBlockedBrandText(input.externalUrl)) {
    return {
      status: 'rejected_firewall',
      score: -100,
      category: null,
      documentNumber: null,
      reason: 'Blocked brand detected by firewall-guard',
      matchedMetadata: emptyMeta,
    };
  }

  let score = 0;
  const categoryScores: Record<NewsCategory, number> = {
    mfo: 0,
    zakony: 0,
    bankrotstvo: 0,
    bki: 0,
    'reestr-cb': 0,
  };

  for (const rule of POSITIVE_RULES) {
    if (rule.pattern.test(fullText)) {
      score += rule.weight;
      categoryScores[rule.category] += rule.weight;
    }
  }
  for (const neg of NEGATIVE_RULES) {
    if (neg.test(fullText)) {
      score -= 50;
    }
  }

  const documentNumber = extractDocumentNumber(fullText);

  if (score < MIN_TRIAGE_SCORE) {
    return {
      status: 'skipped_low_score',
      score,
      category: null,
      documentNumber,
      reason: `Relevance score ${score} below threshold ${MIN_TRIAGE_SCORE}`,
      matchedMetadata: emptyMeta,
    };
  }

  for (const prev of existing) {
    if (prev.externalUrl === input.externalUrl) {
      return {
        status: 'skipped_duplicate',
        score,
        category: null,
        documentNumber,
        reason: `Duplicate external URL: ${prev.externalUrl}`,
        matchedMetadata: emptyMeta,
      };
    }
    const sim = computeTitleSimilarity(input.titleRaw, prev.titleRaw);
    if (sim >= 0.55) {
      return {
        status: 'skipped_duplicate',
        score,
        category: null,
        documentNumber,
        reason: `Duplicate title similarity ${(sim * 100).toFixed(0)}% with "${prev.titleRaw}"`,
        matchedMetadata: emptyMeta,
      };
    }
    if (documentNumber && prev.documentNumber === documentNumber && sim >= 0.25) {
      return {
        status: 'skipped_duplicate',
        score,
        category: null,
        documentNumber,
        reason: `Cross-source duplicate on document ${documentNumber}`,
        matchedMetadata: emptyMeta,
      };
    }
  }

  let bestCategory: NewsCategory = 'mfo';
  let bestScore = -1;
  for (const [cat, catScore] of Object.entries(categoryScores) as Array<[NewsCategory, number]>) {
    if (catScore > bestScore) {
      bestScore = catScore;
      bestCategory = cat;
    }
  }

  const matchedMfoSlugs = matchMfoSlugsFromText(fullText);
  const evidenceFactIds = matchEvidenceFactIds(fullText);
  const extractedLaws = extractAllLawRefs(fullText);
  const { toolPaths, intentSlugs } = selectToolPathsAndIntents(bestCategory, fullText);

  return {
    status: 'queued',
    score,
    category: bestCategory,
    documentNumber,
    reason: `Accepted into queue (score=${score}, category=${bestCategory})`,
    matchedMetadata: {
      matchedMfoSlugs,
      evidenceFactIds,
      toolPaths,
      intentSlugs,
      extractedLaws,
    },
  };
}
