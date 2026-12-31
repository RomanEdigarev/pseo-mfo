import { createHash } from 'node:crypto';
import { computePageContentHash } from '@/lib/seo/content-hash';
import { NEWS_VALID_SLUG_REGEX, type NewsArticleContent, type NewsCategory } from './types';

const CYRILLIC_MAP: Readonly<Record<string, string>> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

export function slugifyRu(input: string, maxLength = 84): string {
  const lowered = input.normalize('NFKC').toLowerCase().trim();
  let transliterated = '';
  for (const ch of lowered) {
    if (ch in CYRILLIC_MAP) {
      transliterated += CYRILLIC_MAP[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      transliterated += ch;
    } else {
      transliterated += '-';
    }
  }
  const collapsed = transliterated
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');

  if (NEWS_VALID_SLUG_REGEX.test(collapsed)) {
    return collapsed;
  }
  const fallbackHash = createHash('sha256').update(input).digest('hex').slice(0, 8);
  const candidate = `${collapsed || 'novost'}-${fallbackHash}`
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength);
  return candidate;
}

export function computeSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function estimateReadingTimeMinutes(content: NewsArticleContent, lead = ''): number {
  const chunks: string[] = [
    lead,
    ...content.keyFacts,
    ...content.sections.flatMap((s) => [s.heading, ...s.paragraphs]),
    ...content.borrowerActions,
    ...content.faq.flatMap((f) => [f.question, f.answer]),
  ];
  const words = chunks
    .join(' ')
    .trim()
    .split(/\s+/u)
    .filter(Boolean).length;
  return Math.max(1, Math.min(25, Math.ceil(words / 180)));
}

export function computeNewsContentHash(input: {
  slug: string;
  category: NewsCategory;
  title: string;
  description: string;
  h1: string;
  lead: string;
  contentJson: NewsArticleContent;
}): string {
  return computePageContentHash({
    canonicalPath: `/novosti/${input.slug}`,
    title: input.title,
    description: input.description,
    h1: input.h1,
    contentJson: {
      category: input.category,
      lead: input.lead,
      ...input.contentJson,
    },
  });
}

export function formatRuDate(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '';
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Moscow',
  }).format(date);
}

export function formatRuShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function formatIsoWithMskOffset(date: Date | string): string {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  const mskMs = d.getTime() + 3 * 60 * 60 * 1000;
  const shifted = new Date(mskMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}+03:00`;
}

export function getIsoWeekKey(date: Date): string {
  const tmp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function pluralizeRu(count: number, one: string, few: string, many: string): string {
  const mod100 = Math.abs(count) % 100;
  const mod10 = Math.abs(count) % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function clampText(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/gu, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const sliced = normalized.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLength * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;—–-]+$/u, '').trim()}…`;
}
