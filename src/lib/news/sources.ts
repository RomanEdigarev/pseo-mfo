import { OFFICIAL_FEED_FIXTURES } from './__fixtures__/official-feeds';
import { parseRssOrAtomFeed, stripHtmlToText } from './rss-parser';

export type OfficialSourceKey =
  | 'cbr_rss_press'
  | 'cbr_rss_news'
  | 'cbr_rss_events'
  | 'pravo_gov_api'
  | 'gemini_web_search';

export interface OfficialRawFeedItem {
  sourceKey: OfficialSourceKey;
  sourceLabel: string;
  externalId: string;
  externalUrl: string;
  titleRaw: string;
  summaryRaw: string;
  bodyRaw: string;
  sourcePublishedAt: Date;
}

export interface OfficialFeedConfig {
  sourceKey: OfficialSourceKey;
  sourceLabel: string;
  url: string;
  kind: 'rss' | 'pravo_json';
}

export const OFFICIAL_FEEDS: readonly OfficialFeedConfig[] = [
  {
    sourceKey: 'cbr_rss_press',
    sourceLabel: 'Банк России',
    url: 'https://www.cbr.ru/rss/RssPress',
    kind: 'rss',
  },
  {
    sourceKey: 'cbr_rss_news',
    sourceLabel: 'Банк России',
    url: 'https://www.cbr.ru/rss/RssNews',
    kind: 'rss',
  },
  {
    sourceKey: 'cbr_rss_events',
    sourceLabel: 'Банк России',
    url: 'https://www.cbr.ru/rss/eventrss',
    kind: 'rss',
  },
  {
    sourceKey: 'pravo_gov_api',
    sourceLabel: 'Официальный портал правовой информации',
    url: 'http://publication.pravo.gov.ru/api/Documents?PageSize=30&CurrentPage=1',
    kind: 'pravo_json',
  },
];

const ALLOWED_ARTICLE_FETCH_HOSTS = new Set([
  'cbr.ru',
  'www.cbr.ru',
  'publication.pravo.gov.ru',
]);

const FETCH_TIMEOUT_MS = 15_000;
const USER_AGENT = 'Opora-News-Monitor/1.0 (+https://opora-dolg.ru)';

export function isAllowedOfficialHost(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return ALLOWED_ARTICLE_FETCH_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function extractArticleTextFromHtml(html: string): string {
  // Пытаемся выделить <main> или <article>, чтобы не тащить навигацию и футер.
  const mainMatch =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html) ??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html) ??
    /<div\b[^>]*class=["'][^"']*(?:landing-text|press-text|news-text|article-body)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
  const scope = mainMatch?.[1] ?? html;
  const cleaned = stripHtmlToText(scope);
  return cleaned.slice(0, 12_000);
}

export async function fetchOfficialArticleBody(url: string): Promise<string | null> {
  if (!isAllowedOfficialHost(url)) return null;
  try {
    const res = await fetch(url, {
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    if (!isAllowedOfficialHost(res.url)) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('text/plain')) return null;
    const html = await res.text();
    const extracted = extractArticleTextFromHtml(html);
    return extracted.length >= 120 ? extracted : null;
  } catch {
    return null;
  }
}

export function parsePravoGovJsonPayload(
  payload: unknown,
  fallbackNow: Date = new Date(),
): OfficialRawFeedItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const rec = payload as Record<string, unknown>;
  const rawItems = Array.isArray(rec.items)
    ? rec.items
    : Array.isArray(rec.Items)
      ? rec.Items
      : Array.isArray(payload)
        ? payload
        : [];

  const results: OfficialRawFeedItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const eoNumber = typeof item.eoNumber === 'string' ? item.eoNumber.trim() : '';
    const titleRaw = stripHtmlToText(
      typeof item.complexName === 'string'
        ? item.complexName
        : typeof item.name === 'string'
          ? item.name
          : '',
    );
    if (!titleRaw || !eoNumber) continue;

    const externalUrl = `http://publication.pravo.gov.ru/document/${encodeURIComponent(eoNumber)}`;
    const dateStr =
      typeof item.publishDateShort === 'string'
        ? item.publishDateShort
        : typeof item.documentDate === 'string'
          ? item.documentDate
          : '';
    const parsedDate = dateStr ? new Date(dateStr) : fallbackNow;
    const sourcePublishedAt = Number.isNaN(parsedDate.getTime()) ? fallbackNow : parsedDate;
    const numberPart = typeof item.number === 'string' && item.number.trim() ? ` № ${item.number.trim()}` : '';
    const summaryRaw = `${titleRaw}${numberPart}`.trim();

    results.push({
      sourceKey: 'pravo_gov_api',
      sourceLabel: 'Официальный портал правовой информации',
      externalId: externalUrl,
      externalUrl,
      titleRaw,
      summaryRaw,
      bodyRaw: summaryRaw,
      sourcePublishedAt,
    });
  }

  return results;
}

export async function fetchOfficialFeedItems(options: {
  useFixtures?: boolean;
  feeds?: readonly OfficialFeedConfig[];
  now?: Date;
} = {}): Promise<{
  items: OfficialRawFeedItem[];
  errors: Array<{ sourceKey: OfficialSourceKey; error: string }>;
}> {
  if (options.useFixtures) {
    return {
      items: [...OFFICIAL_FEED_FIXTURES],
      errors: [],
    };
  }

  const now = options.now ?? new Date();
  const feeds = options.feeds ?? OFFICIAL_FEEDS;
  const items: OfficialRawFeedItem[] = [];
  const errors: Array<{ sourceKey: OfficialSourceKey; error: string }> = [];

  for (const feed of feeds) {
    try {
      const res = await fetch(feed.url, {
        headers: {
          'user-agent': USER_AGENT,
          accept: feed.kind === 'pravo_json' ? 'application/json' : 'application/rss+xml, application/xml, text/xml',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) {
        errors.push({ sourceKey: feed.sourceKey, error: `HTTP ${res.status}` });
        continue;
      }

      if (feed.kind === 'pravo_json') {
        const json: unknown = await res.json();
        items.push(...parsePravoGovJsonPayload(json, now));
      } else {
        const bytes = new Uint8Array(await res.arrayBuffer());
        const parsed = parseRssOrAtomFeed(bytes, now);
        for (const entry of parsed) {
          items.push({
            sourceKey: feed.sourceKey,
            sourceLabel: feed.sourceLabel,
            externalId: entry.externalId,
            externalUrl: entry.url,
            titleRaw: entry.title,
            summaryRaw: entry.summary,
            bodyRaw: entry.summary,
            sourcePublishedAt: entry.publishedAt,
          });
        }
      }
    } catch (err) {
      errors.push({
        sourceKey: feed.sourceKey,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { items, errors };
}
