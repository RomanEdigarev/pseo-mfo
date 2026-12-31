import { z } from 'zod';
import { LEGAL_EVIDENCE_REGISTRY } from '@/lib/content/evidence';
import { getNewsPipelineConfig } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { generateStructuredWithGrounding } from '@/lib/llm';
import type { BuiltNewsArticleDraft } from './cbr-digest-builder';
import { ALLOWED_NEWS_INTENT_SLUGS, ALLOWED_NEWS_TOOL_PATHS } from './triage';
import {
  NEWS_CATEGORY_META,
  NewsArticleContentSchema,
  type NewsCategory,
  type NewsMatchedMetadata,
  type NewsSourceRef,
} from './types';
import {
  clampText,
  computeNewsContentHash,
  estimateReadingTimeMinutes,
  slugifyRu,
} from './utils';
import { isStrictOfficialSourceUrl } from './web-search-discovery';

const LlmNewsDraftSchema = z.object({
  title: z.string().trim().min(30).max(75),
  description: z.string().trim().min(90).max(175),
  h1: z.string().trim().min(20).max(140),
  lead: z.string().trim().min(40).max(420),
  slugHint: z.string().trim().min(6).max(90).optional(),
  effectiveDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  keyFacts: NewsArticleContentSchema.shape.keyFacts,
  sections: NewsArticleContentSchema.shape.sections,
  borrowerActions: NewsArticleContentSchema.shape.borrowerActions,
  faq: NewsArticleContentSchema.shape.faq,
  verifiedFactsFromSearch: z.array(z.string().trim().min(10).max(400)).max(8).optional(),
});

export type LlmNewsDraft = z.infer<typeof LlmNewsDraftSchema>;

export interface GenerateOfficialNewsInput {
  sourceLabel: string;
  sourceUrl: string;
  titleRaw: string;
  summaryRaw: string;
  bodyRaw: string;
  documentNumber: string | null;
  sourcePublishedAt: Date;
  category: NewsCategory;
  matchedMetadata: NewsMatchedMetadata;
  /** Включить веб-поиск Google Search Grounding для уточнения дат и деталей документа (по умолчанию из NEWS_WEB_SEARCH_ENABLED). */
  webSearch?: boolean;
}

function extractIsoDateCandidate(text: string): string | null {
  const iso = /\b(202[5-9]-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1]) return iso[1];
  const months: Record<string, string> = {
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
  const m = new RegExp(`\\b(\\d{1,2})\\s+(${Object.keys(months).join('|')})\\s+(202[5-9])\\b`, 'iu').exec(text);
  if (m?.[1] && m[2] && m[3]) {
    const mon = months[m[2].toLowerCase()];
    if (mon) return `${m[3]}-${mon}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function buildDeterministicMockDraft(input: GenerateOfficialNewsInput): LlmNewsDraft {
  const sourceBody = (input.bodyRaw || input.summaryRaw || input.titleRaw).replace(/\s+/gu, ' ').trim();
  const baseTitle = input.titleRaw.replace(/\s+/gu, ' ').trim();
  const titleCore = clampText(baseTitle, 60);
  const title = titleCore.length >= 30 ? clampText(`${titleCore} | Опора`, 72) : clampText(`${titleCore} — разбор для заёмщиков | Опора`, 72);
  const description = clampText(
    `${input.sourceLabel}: ${baseTitle}. Разбираем суть официального решения, сроки вступления в силу и практические шаги для заёмщиков.`,
    165,
  );
  const h1 = clampText(baseTitle, 130);
  const lead = clampText(
    input.summaryRaw && input.summaryRaw.length >= 45
      ? input.summaryRaw
      : `${input.sourceLabel} опубликовал официальное сообщение: ${baseTitle}. Разбираем, кого касаются изменения и на что обратить внимание заёмщикам.`,
    360,
  );
  const effectiveDate = extractIsoDateCandidate(sourceBody);
  const docNote = input.documentNumber ? ` (${input.documentNumber})` : '';

  const catMeta = NEWS_CATEGORY_META[input.category];
  const lawList = input.matchedMetadata.extractedLaws.join(', ');

  return {
    title,
    description,
    h1,
    lead,
    slugHint: slugifyRu(baseTitle, 78),
    effectiveDate,
    keyFacts: [
      clampText(`Первоисточник (${input.sourceLabel}${docNote}): ${baseTitle}.`, 240),
      clampText(
        effectiveDate
          ? `Ориентир вступления изменений в силу по теме «${catMeta.shortName}»: ${effectiveDate.split('-').reverse().join('.')}.`
          : `Документ относится к направлению «${catMeta.name}» и уточняет правила взаимодействия с кредиторами.`,
        240,
      ),
      clampText(
        lawList
          ? `Упомянутые нормативные акты в публикации: ${lawList}.`
          : `Публикация от ${input.sourcePublishedAt.toISOString().slice(0, 10)} для заёмщиков в рубрике «${catMeta.shortName}».`,
        240,
      ),
    ],
    sections: [
      {
        heading: `Суть решения: ${clampText(baseTitle, 90)}`,
        paragraphs: [
          clampText(sourceBody.length >= 40 ? sourceBody : `${input.sourceLabel} сообщил: ${baseTitle}.`, 900),
          `Разбор подготовлен в рубрике «${catMeta.name}» на основе официальной публикации от ${input.sourcePublishedAt.toISOString().slice(0, 10)}.`,
        ],
      },
      {
        heading: `Практические последствия по теме «${catMeta.shortName}»`,
        paragraphs: [
          `Изменения по вопросу «${clampText(baseTitle, 85)}» важно учитывать при проверке индивидуальных условий договора и прав заёмщика${lawList ? ` (${lawList})` : ''}.`,
          `Перед принятием финансовых решений проверьте статус организации в Государственном реестре Банка России и сопоставьте параметры займа в профильных инструментах «Опоры».`,
        ],
      },
    ],
    borrowerActions: [
      `Откройте первоисточник (${input.sourceLabel}) по ссылке ниже и сверьте детали документа «${clampText(baseTitle, 75)}».`,
      `Используйте инструменты рубрики «${catMeta.shortName}», чтобы анонимно проверить договор и ограничения по закону.`,
      'Фиксируйте обращения к кредитору письменно и сохраняйте копии квитанций и заявлений.',
    ],
    faq: [
      {
        question: `Где прочитать первоисточник по теме «${clampText(baseTitle, 80)}»?`,
        answer: `Официальная публикация размещена на ресурсе «${input.sourceLabel}» (${input.sourcePublishedAt.toISOString().slice(0, 10)}); прямая ссылка указана в разделе источников.`,
      },
      {
        question: `На кого распространяются изменения в рубрике «${catMeta.shortName}»?`,
        answer: `Требования применяются в рамках сферы действия документа${docNote} с учётом даты заключения конкретного договора займа или кредита.`,
      },
    ],
  };
}

export async function generateOfficialNewsDraft(
  input: GenerateOfficialNewsInput,
): Promise<BuiltNewsArticleDraft> {
  const categoryMeta = NEWS_CATEGORY_META[input.category];
  const relevantFacts = LEGAL_EVIDENCE_REGISTRY.filter((f) =>
    input.matchedMetadata.evidenceFactIds.includes(f.id),
  );
  const useWebSearch = input.webSearch ?? getNewsPipelineConfig().webSearchEnabled;

  const system = [
    'Ты — редактор финансового справочного портала «Опора» (Россия, YMYL-тематика: МФО, займы, БКИ, банкротство граждан).',
    'Твоя задача — подготовить нейтральный, юридически точный и практический разбор официального документа для заёмщика.',
    useWebSearch
      ? 'Если в исходном тексте недостаточно деталей (например, точной даты вступления в силу или номера указания ЦБ), используй встроенный веб-поиск Google Search по официальным источникам (cbr.ru, publication.pravo.gov.ru, sozd.duma.gov.ru) и перечисли найденные проверяемые факты в поле verifiedFactsFromSearch.'
      : '',
    'СТРОГИЕ ЗАПРЕТЫ:',
    '1. НЕ придумывай ни одной новой цифры, ставки, процента, даты или номера закона, которых нет в тексте первоисточника, переданных фактах или подтверждённой официальной выдаче поиска.',
    '2. НЕ используй обещания и рекламные превосходные степени («лучший», «гарантированно», «100% одобрение», «без отказа всем»).',
    '3. НЕ придумывай имена вымышленных юристов/экспертов и НЕ вставляй URL в текст (ссылки формируются программно).',
    '4. title должен быть от 35 до 68 символов, description — от 100 до 165 символов.',
    '5. В title и h1 обязательно отражай событийность (ЦБ, закон, дата, новый порядок), чтобы не каннибализировать коммерческие страницы подбора займов.',
    'Верни строго JSON по схеме: { title, description, h1, lead, slugHint, effectiveDate (YYYY-MM-DD или null), keyFacts (3-4 буллита), sections (2-4 секции { heading, paragraphs }), borrowerActions (2-4 шага), faq (2-3 { question, answer }), verifiedFactsFromSearch (опционально массив кратких фактов из поиска) }.',
  ]
    .filter(Boolean)
    .join('\n');

  const user = [
    `Рубрика: ${categoryMeta.name} (${input.category})`,
    `Первоисточник: ${input.sourceLabel}`,
    `Дата публикации источника: ${input.sourcePublishedAt.toISOString().slice(0, 10)}`,
    input.documentNumber ? `Номер документа: ${input.documentNumber}` : '',
    `Заголовок первоисточника: ${input.titleRaw}`,
    `Краткое описание: ${input.summaryRaw}`,
    `Полный текст первоисточника:\n${(input.bodyRaw || input.summaryRaw).slice(0, 8000)}`,
    relevantFacts.length > 0
      ? `Подтверждённые действующие нормы (можно опираться при пояснении):\n${relevantFacts.map((f) => `- ${f.lawReference ?? f.id}: ${f.summary}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const mockData = buildDeterministicMockDraft(input);

  const { data: generated, grounding } = await generateStructuredWithGrounding({
    system,
    user,
    schema: LlmNewsDraftSchema,
    temperature: 0.25,
    maxCompletionTokens: 2500,
    webSearch: useWebSearch,
    mockData,
  });

  const publishedIsoDate = input.sourcePublishedAt.toISOString().slice(0, 10);
  const yearSuffix = publishedIsoDate.slice(0, 4);
  const baseSlug = slugifyRu(generated.slugHint || generated.h1 || input.titleRaw, 78);
  const slug = baseSlug.includes(yearSuffix) ? baseSlug : slugifyRu(`${baseSlug}-${yearSuffix}`, 84);

  const sources: NewsSourceRef[] = [
    {
      label: `${input.sourceLabel}${input.documentNumber ? ` (${input.documentNumber})` : ''}`,
      url: input.sourceUrl,
      ...(input.documentNumber ? { documentNumber: input.documentNumber } : {}),
      publishedDate: publishedIsoDate,
    },
  ];
  const seenSourceUrls = new Set<string>([input.sourceUrl]);

  // Добавляем проверенные официальные ссылки из Google Search Grounding (исключая прокси Google и firewall).
  for (const gSource of grounding.sources) {
    if (sources.length >= 4) break;
    const cleanUrl = gSource.url.replace(/#.*$/, '');
    if (seenSourceUrls.has(cleanUrl)) continue;
    if (!isStrictOfficialSourceUrl(cleanUrl)) continue;
    if (isBlockedBrandText(gSource.title)) continue;
    seenSourceUrls.add(cleanUrl);
    sources.push({
      label: clampText(gSource.title || 'Официальный источник', 140),
      url: cleanUrl,
    });
  }

  const contentJson = NewsArticleContentSchema.parse({
    keyFacts: generated.keyFacts,
    sections: generated.sections,
    borrowerActions: generated.borrowerActions,
    faq: generated.faq,
    sources,
  });

  const allowedToolSet = new Set<string>(ALLOWED_NEWS_TOOL_PATHS);
  const allowedIntentSet = new Set<string>(ALLOWED_NEWS_INTENT_SLUGS);

  const linkedToolPaths = input.matchedMetadata.toolPaths.filter((p) => allowedToolSet.has(p));
  const linkedIntentSlugs = input.matchedMetadata.intentSlugs.filter((s) => allowedIntentSet.has(s));

  const readingTimeMin = estimateReadingTimeMinutes(contentJson, generated.lead);
  const contentHash = computeNewsContentHash({
    slug,
    category: input.category,
    title: generated.title,
    description: generated.description,
    h1: generated.h1,
    lead: generated.lead,
    contentJson,
  });

  // Факты из поиска принимаются в эталон Citation Guard ТОЛЬКО если Google Search Grounding реально вернул источники.
  const groundedSearchFacts =
    grounding.usedWebSearch && grounding.sources.length > 0
      ? [
          ...(generated.verifiedFactsFromSearch ?? []).filter((f) => !isBlockedBrandText(f)),
          ...grounding.sources.map((s) => s.title).filter((t) => !isBlockedBrandText(t)),
        ]
      : [];

  const referenceFactText = [
    input.titleRaw,
    input.summaryRaw,
    input.bodyRaw,
    input.documentNumber ?? '',
    publishedIsoDate,
    generated.effectiveDate ?? '',
    ...groundedSearchFacts,
  ].join('\n');

  return {
    slug,
    stream: 'official_feed',
    category: input.category,
    title: generated.title,
    description: generated.description,
    h1: generated.h1,
    lead: generated.lead,
    contentJson,
    effectiveDate: generated.effectiveDate ?? null,
    readingTimeMin,
    linkedMfoSlugs: input.matchedMetadata.matchedMfoSlugs,
    linkedToolPaths,
    linkedIntentSlugs,
    evidenceFactIds: input.matchedMetadata.evidenceFactIds,
    sourceLabel: input.sourceLabel,
    sourceUrl: input.sourceUrl,
    contentHash,
    referenceFactText,
  };
}
