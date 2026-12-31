import { XMLParser } from 'fast-xml-parser';

export interface ParsedFeedItem {
  externalId: string;
  title: string;
  url: string;
  summary: string;
  publishedAt: Date;
}

function detectXmlEncoding(bytes: Uint8Array): 'windows-1251' | 'utf-8' {
  const headLen = Math.min(bytes.byteLength, 256);
  let header = '';
  for (let i = 0; i < headLen; i += 1) {
    header += String.fromCharCode(bytes[i] ?? 0);
  }
  const match = /encoding\s*=\s*["']([^"']+)["']/i.exec(header);
  if (match && /1251/i.test(match[1] ?? '')) {
    return 'windows-1251';
  }
  return 'utf-8';
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  laquo: '«',
  raquo: '»',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z]+);/gi, (full, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

export function stripHtmlToText(input: string): string {
  const withoutScripts = input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutScripts)
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  if (value && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    if (typeof rec['#text'] === 'string') return rec['#text'].trim();
    if (typeof rec['#cdata'] === 'string') return rec['#cdata'].trim();
  }
  return '';
}

function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    parsed.hash = '';
    return parsed.href;
  } catch {
    return null;
  }
}

function parseDateSafe(raw: string, fallback: Date): Date {
  if (!raw) return fallback;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  const ruMatch = /^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2}))?/.exec(raw.trim());
  if (ruMatch) {
    const [, dd, mm, yyyy, hh = '09', min = '00'] = ruMatch;
    const iso = `${yyyy}-${mm}-${dd}T${hh}:${min}:00+03:00`;
    const ruDate = new Date(iso);
    if (!Number.isNaN(ruDate.getTime())) return ruDate;
  }
  return fallback;
}

function extractAtomLink(rawLink: unknown): string {
  if (typeof rawLink === 'string') return rawLink;
  const links = Array.isArray(rawLink) ? rawLink : [rawLink];
  for (const link of links) {
    if (!link || typeof link !== 'object') continue;
    const rec = link as Record<string, unknown>;
    const rel = typeof rec['@_rel'] === 'string' ? rec['@_rel'] : 'alternate';
    const href = typeof rec['@_href'] === 'string' ? rec['@_href'] : '';
    if (href && (rel === 'alternate' || !rel)) return href;
  }
  for (const link of links) {
    if (link && typeof link === 'object' && typeof (link as Record<string, unknown>)['@_href'] === 'string') {
      return (link as Record<string, unknown>)['@_href'] as string;
    }
  }
  return '';
}

export function parseRssOrAtomFeed(input: Uint8Array | string, fallbackNow: Date = new Date()): ParsedFeedItem[] {
  const xmlText =
    typeof input === 'string'
      ? input.replace(/^\uFEFF/, '')
      : new TextDecoder(detectXmlEncoding(input)).decode(input).replace(/^\uFEFF/, '');

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    trimValues: true,
    isArray: (tagName) => tagName === 'item' || tagName === 'entry',
  });

  const parsed = parser.parse(xmlText) as Record<string, unknown>;
  const results: ParsedFeedItem[] = [];

  // RSS 2.0
  const rss = parsed.rss as Record<string, unknown> | undefined;
  const channel = rss?.channel as Record<string, unknown> | undefined;
  const rssItems = Array.isArray(channel?.item) ? channel.item : [];

  for (const rawItem of rssItems) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    const title = stripHtmlToText(asText(item.title));
    const url = normalizeHttpUrl(asText(item.link));
    if (!title || !url) continue;
    const guid = asText(item.guid) || url;
    const summaryRaw = asText(item['content:encoded']) || asText(item.description);
    const summary = stripHtmlToText(summaryRaw);
    const publishedAt = parseDateSafe(asText(item.pubDate) || asText(item['dc:date']), fallbackNow);
    results.push({
      externalId: guid,
      title,
      url,
      summary,
      publishedAt,
    });
  }

  if (results.length > 0) return results;

  // Atom 1.0
  const feed = parsed.feed as Record<string, unknown> | undefined;
  const atomEntries = Array.isArray(feed?.entry) ? feed.entry : [];
  for (const rawEntry of atomEntries) {
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const entry = rawEntry as Record<string, unknown>;
    const title = stripHtmlToText(asText(entry.title));
    const url = normalizeHttpUrl(extractAtomLink(entry.link));
    if (!title || !url) continue;
    const id = asText(entry.id) || url;
    const summary = stripHtmlToText(asText(entry.content) || asText(entry.summary));
    const publishedAt = parseDateSafe(asText(entry.published) || asText(entry.updated), fallbackNow);
    results.push({
      externalId: id,
      title,
      url,
      summary,
      publishedAt,
    });
  }

  return results;
}
