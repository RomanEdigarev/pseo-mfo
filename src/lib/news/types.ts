import { z } from 'zod';

export const NEWS_CATEGORIES = [
  'mfo',
  'zakony',
  'bankrotstvo',
  'bki',
  'reestr-cb',
] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NewsCategorySchema = z.enum(NEWS_CATEGORIES);

export interface NewsCategoryMeta {
  slug: NewsCategory;
  name: string;
  shortName: string;
  title: string;
  description: string;
  lead: string;
  badgeClass: string;
  accentHex: string;
}

export const NEWS_CATEGORY_META: Readonly<Record<NewsCategory, NewsCategoryMeta>> = {
  mfo: {
    slug: 'mfo',
    name: 'Рынок МФО и займы',
    shortName: 'МФО',
    title: 'Новости рынка МФО и микрозаймов — изменения ставок и условий | Опора',
    description:
      'Актуальные новости микрофинансового рынка: решения Банка России по ПСК, лимитам переплаты, биометрии ЕБС и правилам выдачи займов.',
    lead: 'Изменения правил выдачи микрозаймов, ПСК, периодов охлаждения и идентификации заёмщиков.',
    badgeClass: 'border-teal-200 bg-teal-50 text-teal-900',
    accentHex: '#0f766e',
  },
  zakony: {
    slug: 'zakony',
    name: 'Законы и регулирование',
    shortName: 'Законы',
    title: 'Новые законы о кредитах, займах и правах заёмщиков | Опора',
    description:
      'Разбор новых федеральных законов и указаний ЦБ РФ по 353-ФЗ, 545-ФЗ, 127-ФЗ, 230-ФЗ и 41-ФЗ простым языком для заёмщиков.',
    lead: 'Принятые федеральные законы, указания Банка России и сроки их вступления в силу.',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-900',
    accentHex: '#0369a1',
  },
  bankrotstvo: {
    slug: 'bankrotstvo',
    name: 'Банкротство и долги',
    shortName: 'Банкротство',
    title: 'Новости о банкротстве физлиц, ФССП и защите доходов | Опора',
    description:
      'Изменения в процедуре судебного и внесудебного банкротства по 127-ФЗ, прожиточном минимуме, работе приставов ФССП и коллекторов.',
    lead: 'Практика по 127-ФЗ, правила сохранения прожиточного минимума и защита от взысканий.',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-950',
    accentHex: '#b45309',
  },
  bki: {
    slug: 'bki',
    name: 'БКИ, самозапрет и антифрод',
    shortName: 'БКИ и антифрод',
    title: 'Новости БКИ, самозапрета на кредиты и антифрода ЦБ РФ | Опора',
    description:
      'Обновления обмена данными с бюро кредитных историй, правила самозапрета на займы и меры противодействия мошенничеству по 161-ФЗ.',
    lead: 'Кредитные истории, самозапрет через Госуслуги, база ФинЦЕРТ и антифрод-обмен банков и МФО.',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-950',
    accentHex: '#4338ca',
  },
  'reestr-cb': {
    slug: 'reestr-cb',
    name: 'Реестр и чёрный список ЦБ',
    shortName: 'Реестр ЦБ',
    title: 'Изменения реестра МФО и чёрного списка Банка России | Опора',
    description:
      'Еженедельные сводки исключённых из госреестра МФО, новых лицензий и пополнений списка нелегальных кредиторов Банка России.',
    lead: 'Официальные сводки по исключению МФО из госреестра ЦБ РФ и выявленным нелегальным кредиторам.',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-950',
    accentHex: '#be123c',
  },
};

export const NEWS_STREAMS = ['cbr_diff', 'official_feed'] as const;
export type NewsStream = (typeof NEWS_STREAMS)[number];

export const NEWS_STATUSES = ['draft', 'published', 'archived', 'rejected'] as const;
export type NewsStatus = (typeof NEWS_STATUSES)[number];

export const NewsSectionSchema = z.object({
  heading: z.string().trim().min(5).max(160),
  paragraphs: z.array(z.string().trim().min(20).max(1200)).min(1).max(6),
});

export const NewsFaqItemSchema = z.object({
  question: z.string().trim().min(8).max(200),
  answer: z.string().trim().min(20).max(800),
});

export const NewsSourceRefSchema = z.object({
  label: z.string().trim().min(3).max(180),
  url: z.string().trim().url(),
  documentNumber: z.string().trim().min(1).max(120).optional(),
  publishedDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const NewsCbrEntityRowSchema = z.object({
  name: z.string().trim().min(2).max(240),
  regNumber: z.string().trim().max(40).optional(),
  inn: z.string().trim().max(20).optional(),
  region: z.string().trim().max(120).optional(),
  eventDate: z.string().trim().max(20).optional(),
  mfoSlug: z.string().trim().regex(/^[a-z0-9-]{2,120}$/).optional(),
  signs: z.array(z.string().trim().min(1).max(160)).max(6).optional(),
});

export const NewsArticleContentSchema = z.object({
  keyFacts: z.array(z.string().trim().min(15).max(260)).min(3).max(4),
  sections: z.array(NewsSectionSchema).min(2).max(5),
  borrowerActions: z.array(z.string().trim().min(15).max(320)).min(2).max(5),
  cbrEntitiesTable: z.array(NewsCbrEntityRowSchema).max(50).optional(),
  faq: z.array(NewsFaqItemSchema).max(4).default([]),
  sources: z.array(NewsSourceRefSchema).min(1).max(5),
});

export type NewsArticleContent = z.infer<typeof NewsArticleContentSchema>;
export type NewsCbrEntityRow = z.infer<typeof NewsCbrEntityRowSchema>;
export type NewsSourceRef = z.infer<typeof NewsSourceRefSchema>;

export interface NewsMatchedMetadata {
  matchedMfoSlugs: string[];
  evidenceFactIds: string[];
  toolPaths: string[];
  intentSlugs: string[];
  extractedLaws: string[];
}

export interface NewsQualityReport {
  passed: boolean;
  firewallBlocked: boolean;
  errors: string[];
  warnings: string[];
  citationViolations: string[];
  cannibalizationWarnings: string[];
  checkedAt: string;
}

export const NEWS_VALID_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{4,95}[a-z0-9]$/;
