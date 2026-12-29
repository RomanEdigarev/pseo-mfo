import { domainToUnicode } from 'node:url';
import { getDomain } from 'tldts';

const PLACEHOLDER_TOKENS = new Set([
  '-',
  '—',
  '–',
  'нет',
  'отсутствует',
  'отсутствуют',
  'неимеет',
  'неимеется',
  'нетсайта',
  'сайтотсутствует',
  'none',
  'null',
  'n/a',
  'na',
]);

/**
 * Общие соцсети, мессенджеры, агрегаторы и сокращатели ссылок.
 * Их корневые домены НИКОГДА не должны попадать в official_domains / domains / official_etld1.
 */
const SHARED_PLATFORM_ALIASES: Record<string, string> = {
  't.me': 't.me',
  'telegram.me': 't.me',
  'telegram.dog': 't.me',
  'telegram.org': 't.me',
  'vk.com': 'vk.com',
  'm.vk.com': 'vk.com',
  'vk.ru': 'vk.com',
  'm.vk.ru': 'vk.com',
  'vkontakte.ru': 'vk.com',
  'ok.ru': 'ok.ru',
  'm.ok.ru': 'ok.ru',
  'odnoklassniki.ru': 'ok.ru',
  'instagram.com': 'instagram.com',
  'm.instagram.com': 'instagram.com',
  'facebook.com': 'facebook.com',
  'm.facebook.com': 'facebook.com',
  'fb.com': 'facebook.com',
  'youtube.com': 'youtube.com',
  'm.youtube.com': 'youtube.com',
  'youtu.be': 'youtube.com',
  'dzen.ru': 'dzen.ru',
  'zen.yandex.ru': 'dzen.ru',
  'taplink.cc': 'taplink.cc',
  'wa.me': 'wa.me',
  'api.whatsapp.com': 'wa.me',
  'chat.whatsapp.com': 'chat.whatsapp.com',
  'bit.ly': 'bit.ly',
  'clck.ru': 'clck.ru',
  'avito.ru': 'avito.ru',
  'm.avito.ru': 'avito.ru',
  '2gis.ru': '2gis.ru',
  'rutube.ru': 'rutube.ru',
  'tiktok.com': 'tiktok.com',
  'yandex.ru': 'yandex.ru',
  'google.com': 'google.com',
  'docs.google.com': 'docs.google.com',
  'forms.gle': 'forms.gle',
};

/**
 * Конструкторы сайтов на поддоменах: корень (например tilda.ws) никогда не попадает в domains/etld1,
 * а конкретный поддомен (brand.tilda.ws) сохраняется как точный хост без записи корня в etld1.
 */
const SUBDOMAIN_HOSTING_ROOTS = new Set(['tilda.ws']);

const ORG_FORM_PATTERNS: readonly RegExp[] = [
  /(?:^|\s)общество\s+с\s+ограниченной\s+ответственностью(?=\s|$)/gu,
  /(?:^|\s)публичное\s+акционерное\s+общество(?=\s|$)/gu,
  /(?:^|\s)закрытое\s+акционерное\s+общество(?=\s|$)/gu,
  /(?:^|\s)открытое\s+акционерное\s+общество(?=\s|$)/gu,
  /(?:^|\s)акционерное\s+общество(?=\s|$)/gu,
  /(?:^|\s)микрофинансовая\s+компания(?=\s|$)/gu,
  /(?:^|\s)микрокредитная\s+компания(?=\s|$)/gu,
  /(?:^|\s)микрофинансовая\s+организация(?=\s|$)/gu,
  /(?:^|\s)индивидуальный\s+предприниматель(?=\s|$)/gu,
  /(?:^|\s)(?:ооо|оао|зао|пао|ао|нко|ано|мфк|мкк|мфо|ип)(?=\s|$)/gu,
];

const VALID_HOSTNAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const VALID_TLD_RE = /\.(?:[a-z]{2,24}|xn--[a-z0-9]{2,59})$/;

export interface NormalizedWebTargets {
  domains: string[];
  etld1: string[];
  socialHandles: string[];
}

export function isSharedPlatformHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (clean in SHARED_PLATFORM_ALIASES) return true;
  if (SUBDOMAIN_HOSTING_ROOTS.has(clean)) return true;
  for (const key of Object.keys(SHARED_PLATFORM_ALIASES)) {
    if (clean.endsWith(`.${key}`)) return true;
  }
  return false;
}

export function isSubdomainHostingHost(host: string): boolean {
  const clean = host.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  for (const root of SUBDOMAIN_HOSTING_ROOTS) {
    if (clean.endsWith(`.${root}`) && clean.length > root.length + 1) {
      return true;
    }
  }
  return false;
}

function resolveSharedPlatformCanonicalHost(host: string): string | null {
  if (host in SHARED_PLATFORM_ALIASES) {
    return SHARED_PLATFORM_ALIASES[host] ?? null;
  }
  for (const [key, canonical] of Object.entries(SHARED_PLATFORM_ALIASES)) {
    if (host.endsWith(`.${key}`)) {
      return canonical;
    }
  }
  return null;
}

function cleanRawToken(token: string): string {
  return token
    .trim()
    .replace(/^[("'«„<[]+/, '')
    .replace(/[)"'»“>\].,;:!?]+$/, '')
    .trim();
}

function isPlaceholder(token: string): boolean {
  const compact = token.toLowerCase().replace(/\s+/g, '');
  return !compact || PLACEHOLDER_TOKENS.has(compact);
}

export function extractEtld1(punycodeHost: string): string | null {
  const clean = punycodeHost.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (!clean || !VALID_HOSTNAME_RE.test(clean) || !VALID_TLD_RE.test(clean)) {
    return null;
  }
  if (isSharedPlatformHost(clean) || isSubdomainHostingHost(clean)) {
    return null;
  }
  const parsed = getDomain(clean, { allowPrivateDomains: false });
  if (parsed && VALID_HOSTNAME_RE.test(parsed) && VALID_TLD_RE.test(parsed)) {
    return parsed.toLowerCase();
  }
  // Fallback for valid punycode/IDN domains if PSL lookup returns null
  const labels = clean.split('.');
  if (labels.length >= 2) {
    return labels.slice(-2).join('.');
  }
  return null;
}

export function toUnicodeDomain(punycodeHost: string): string {
  const trimmed = punycodeHost.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const unicode = domainToUnicode(trimmed);
    return unicode || trimmed;
  } catch {
    return trimmed;
  }
}

export function normalizeSingleWebTarget(rawToken: string): {
  domain: string | null;
  etld1: string | null;
  socialHandle: string | null;
} {
  const cleaned = cleanRawToken(rawToken);
  if (isPlaceholder(cleaned)) {
    return { domain: null, etld1: null, socialHandle: null };
  }

  // Handle Telegram @username shorthand
  if (/^@[a-zA-Z0-9_]{3,64}$/.test(cleaned)) {
    return {
      domain: null,
      etld1: null,
      socialHandle: `t.me/${cleaned.slice(1).toLowerCase()}`,
    };
  }

  // Must contain a dot to be a hostname/URL
  if (!cleaned.includes('.')) {
    return { domain: null, etld1: null, socialHandle: null };
  }

  // Drop email addresses masquerading as websites
  if (cleaned.includes('@') && !cleaned.includes('://') && !cleaned.includes('/')) {
    return { domain: null, etld1: null, socialHandle: null };
  }

  const withProtocol = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : `https://${cleaned.replace(/^\/+/, '')}`;

  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { domain: null, etld1: null, socialHandle: null };
  }

  const host = parsed.hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');

  if (!host || !VALID_HOSTNAME_RE.test(host) || !VALID_TLD_RE.test(host)) {
    return { domain: null, etld1: null, socialHandle: null };
  }

  // Subdomain hosting (e.g. brand.tilda.ws -> keep exact host, never root tilda.ws)
  if (SUBDOMAIN_HOSTING_ROOTS.has(host)) {
    const path = parsed.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    return {
      domain: null,
      etld1: null,
      socialHandle: path ? `${host}/${path}` : null,
    };
  }
  if (isSubdomainHostingHost(host)) {
    return { domain: host, etld1: null, socialHandle: null };
  }

  // Shared platforms (t.me, vk.com, ok.ru, avito.ru, etc.)
  const sharedCanonical = resolveSharedPlatformCanonicalHost(host);
  if (sharedCanonical) {
    const cleanPath = parsed.pathname
      .replace(/^\/+|\/+$/g, '')
      .replace(/\/{2,}/g, '/')
      .toLowerCase();
    if (!cleanPath) {
      return { domain: null, etld1: null, socialHandle: null };
    }
    return {
      domain: null,
      etld1: null,
      socialHandle: `${sharedCanonical}/${cleanPath}`,
    };
  }

  return {
    domain: host,
    etld1: extractEtld1(host),
    socialHandle: null,
  };
}

export function normalizeDomainList(raw: string | null | undefined): NormalizedWebTargets {
  if (!raw || typeof raw !== 'string') {
    return { domains: [], etld1: [], socialHandles: [] };
  }

  const trimmed = raw.trim();
  if (isPlaceholder(trimmed)) {
    return { domains: [], etld1: [], socialHandles: [] };
  }

  // Check whole-string Russian placeholder phrases ("не имеет", "сайт отсутствует")
  if (
    /^(?:нет(?:\s+сайта)?|отсутствует|отсутствуют|не\s+имеет(?:ся)?|сайт\s+отсутствует|[-—–]+)$/iu.test(
      trimmed,
    )
  ) {
    return { domains: [], etld1: [], socialHandles: [] };
  }

  const domains = new Set<string>();
  const etld1 = new Set<string>();
  const socialHandles = new Set<string>();

  const tokens = trimmed.split(/[\s,;]+/u);
  for (const token of tokens) {
    if (!token) continue;
    const item = normalizeSingleWebTarget(token);
    if (item.domain) domains.add(item.domain);
    if (item.etld1) etld1.add(item.etld1);
    if (item.socialHandle) socialHandles.add(item.socialHandle);
  }

  return {
    domains: [...domains].sort(),
    etld1: [...etld1].sort(),
    socialHandles: [...socialHandles].sort(),
  };
}

export function normalizeDigits(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const str = typeof raw === 'number' ? String(Math.trunc(raw)) : String(raw);
  const digits = str.replace(/\D+/g, '');
  return digits.length > 0 ? digits : null;
}

export function normalizeInn(raw: unknown): string | null {
  const digits = normalizeDigits(raw);
  if (!digits) return null;
  if (digits.length === 10 || digits.length === 12) return digits;
  // Recover leading zero stripped by numeric Excel cells (regions 01-09)
  if (digits.length === 9) return `0${digits}`;
  if (digits.length === 11) return `0${digits}`;
  return null;
}

export function normalizeOgrn(raw: unknown): string | null {
  const digits = normalizeDigits(raw);
  if (!digits) return null;
  if (digits.length === 13 || digits.length === 15) return digits;
  return null;
}

export function normalizeRegNumber(raw: unknown): string | null {
  const digits = normalizeDigits(raw);
  if (!digits || digits.length < 6) return null;
  return digits;
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseCbrDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getUTCFullYear();
    const m = raw.getUTCMonth() + 1;
    const d = raw.getUTCDate();
    return isValidYmd(y, m, d) ? formatYmd(y, m, d) : null;
  }

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel 1900 serial date (days since 1899-12-30)
    if (raw > 20_000 && raw < 80_000) {
      const utcMs = Math.round((raw - 25_569) * 86_400 * 1000);
      const date = new Date(utcMs);
      if (!Number.isNaN(date.getTime())) {
        const y = date.getUTCFullYear();
        const m = date.getUTCMonth() + 1;
        const d = date.getUTCDate();
        return isValidYmd(y, m, d) ? formatYmd(y, m, d) : null;
      }
    }
    return null;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // ISO or YYYY-MM-DD prefix
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return isValidYmd(y, m, d) ? formatYmd(y, m, d) : null;
  }

  // DD.MM.YYYY (standard CBR format)
  const ruMatch = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(str);
  if (ruMatch) {
    const d = Number(ruMatch[1]);
    const m = Number(ruMatch[2]);
    const y = Number(ruMatch[3]);
    return isValidYmd(y, m, d) ? formatYmd(y, m, d) : null;
  }

  // Numeric string representing Excel serial
  if (/^\d{5}(?:\.\d+)?$/.test(str)) {
    return parseCbrDate(Number(str));
  }

  return null;
}

export function normalizeSearchText(...parts: Array<string | null | undefined>): string {
  let text = parts
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    .join(' ')
    .toLowerCase()
    .replace(/ё/gu, 'е')
    .replace(/[«»"'„“”()[\]{},;:/\\—–-]+/gu, ' ')
    .replace(/\./gu, ' ');

  for (const pattern of ORG_FORM_PATTERNS) {
    text = text.replace(pattern, ' ');
  }

  return text.replace(/\s+/gu, ' ').trim();
}
