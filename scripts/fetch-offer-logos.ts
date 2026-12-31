/**
 * Загружает официальные иконки/логотипы (SVG / Apple Touch Icon / PNG) для партнёрских
 * офферов с их официальных доменов из реестра ЦБ / каталога и сохраняет локально
 * в `public/logos/offers/<logoKey>.<ext>`.
 *
 * Запуск:
 *   npm run offers:fetch-logos
 *   npm run offers:fetch-logos -- --only pigi,dobrozaim
 *   npm run offers:fetch-logos -- --force
 *
 * Безопасность:
 * - Не обходит CAPTCHA / anti-bot: при отказе или HTML-заглушке пропускает бренд (остаётся монограмма).
 * - Проверяет сигнатуру файла (magic bytes) и отклоняет SVG со `<script>` / `on*=`.
 * - Проверяет отсутствие запрещённых брендов через `isBlockedBrandText`.
 */

import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isBlockedBrandText } from '../src/lib/firewall-guard';

export interface LogoSourceTarget {
  logoKey: string;
  label: string;
  domains: readonly string[];
  /** Дополнительные явные URL (если нужно). */
  extraUrls?: readonly string[];
}

export const LOGO_TARGETS: readonly LogoSourceTarget[] = [
  // МФО (19 активных партнёров)
  { logoKey: 'dobrozaim', label: 'Доброзайм', domains: ['dobrozaim.ru'] },
  { logoKey: 'zaimix', label: 'Займикс', domains: ['zaimix.ru'] },
  { logoKey: 'pigi', label: 'Пиги.ру', domains: ['pigi.ru'] },
  { logoKey: 'zaymovik', label: 'Займовик', domains: ['zaymovik.ru'] },
  { logoKey: 'davaka', label: 'Давака', domains: ['davaka.ru'] },
  { logoKey: 'ekapusta', label: 'Екапуста', domains: ['ekapusta.ru'] },
  { logoKey: 'cashpro', label: 'КэшПро', domains: ['cash-pro.ru'] },
  { logoKey: 'hurmacredit', label: 'Хурма Кредит', domains: ['hurmacredit.ru'] },
  { logoKey: 'finmi', label: 'ФинМи', domains: ['finmi.ru'] },
  { logoKey: 'tezfinance', label: 'TezFinance', domains: ['tezfinance.ru'] },
  { logoKey: 'prostye-zaimy', label: 'Простые займы', domains: ['pzaym.ru'] },
  { logoKey: 'greenmoney', label: 'GreenMoney', domains: ['greenmoney.ru'] },
  { logoKey: 'likezaim', label: 'ЛайкЗайм', domains: ['likezaim67.ru'] },
  { logoKey: 'neomoney', label: 'Neomoney', domains: ['neomani.ru'] },
  { logoKey: 'dopoluchkino', label: 'Дополучкино', domains: ['dopoluchkino.ru'] },
  { logoKey: 'finlove', label: 'Finlove', domains: ['finlove.ru'] },
  { logoKey: 'baibol', label: 'Байбол', domains: ['baibol.ru'] },
  { logoKey: 'asiacredit', label: 'Asiacredit', domains: ['asiacredit.ru'] },
  { logoKey: 'bystrodengi', label: 'Быстроденьги', domains: ['bistrodengi.ru'] },

  // Банки и ПТС-партнёры (карты и рефинансирование)
  { logoKey: 'tbank', label: 'Т-Банк', domains: ['www.tbank.ru', 'tbank.ru'] },
  { logoKey: 'vtb', label: 'ВТБ', domains: ['www.vtb.ru', 'vtb.ru'] },
  { logoKey: 'zenit', label: 'Банк ЗЕНИТ', domains: ['www.zenit.ru', 'zenit.ru'] },
  { logoKey: 'akbars', label: 'Ак Барс Банк', domains: ['www.akbars.ru', 'akbars.ru'] },
  { logoKey: 'mkk-tor', label: 'МКК ТОР', domains: ['mkktor.ru'] },
  { logoKey: 'credexa', label: 'Credexa / ПТС', domains: ['credexa.ru', 'as-aurus.ru'] },
];

const OUTPUT_DIR = path.resolve(process.cwd(), 'public/logos/offers');
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_LOGO_BYTES = 250_000;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface CandidateIcon {
  url: string;
  priority: number;
  hint: string;
}

type DetectedExt = 'svg' | 'png' | 'webp' | 'jpg' | 'ico';

function detectImageFormat(buf: Buffer, contentType: string | null): DetectedExt | null {
  if (buf.length < 40 || buf.length > MAX_LOGO_BYTES) return null;

  // PNG magic: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return 'png';
  }

  // WebP magic: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  // JPEG magic: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpg';
  }

  // ICO magic: 00 00 01 00 — принимаем только иконки с размером >= 32x32 (16x16 мылят на 36px)
  if (buf.length >= 22 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    const count = buf.readUInt16LE(4);
    let maxDim = 0;
    for (let i = 0; i < count && 6 + i * 16 + 2 <= buf.length; i++) {
      const wRaw = buf[6 + i * 16] ?? 0;
      const hRaw = buf[6 + i * 16 + 1] ?? 0;
      const w = wRaw === 0 ? 256 : wRaw;
      const h = hRaw === 0 ? 256 : hRaw;
      maxDim = Math.max(maxDim, Math.min(w, h));
    }
    if (maxDim < 32) return null;
    return 'ico';
  }

  // SVG text check
  const head = buf.subarray(0, Math.min(buf.length, 1024)).toString('utf8').trimStart();
  const isSvgText =
    head.startsWith('<svg') ||
    (head.startsWith('<?xml') && head.includes('<svg')) ||
    (contentType?.includes('image/svg+xml') && head.includes('<svg'));

  if (isSvgText) {
    const full = buf.toString('utf8');
    // Безопасность: отклоняем SVG со скриптами, foreignObject или inline-хендлерами
    if (/<script\b/i.test(full) || /\bon[a-z]+\s*=/i.test(full) || /<foreignObject\b/i.test(full)) {
      return null;
    }
    if (isBlockedBrandText(full)) {
      return null;
    }
    return 'svg';
  }

  return null;
}

function parseMaxSizeFromAttr(sizesAttr: string | undefined): number {
  if (!sizesAttr) return 0;
  if (sizesAttr.toLowerCase() === 'any') return 512;
  let max = 0;
  for (const match of sizesAttr.matchAll(/(\d+)x(\d+)/gi)) {
    const w = Number(match[1]);
    if (Number.isFinite(w) && w > max) max = w;
  }
  return max;
}

function extractCandidatesFromHtml(html: string, baseUrl: string): CandidateIcon[] {
  const candidates: CandidateIcon[] = [];
  const seen = new Set<string>();

  const add = (rawHref: string, priority: number, hint: string) => {
    const trimmed = rawHref.trim();
    if (!trimmed || trimmed.startsWith('data:')) return;
    try {
      const resolved = new URL(trimmed, baseUrl).href;
      if (!resolved.startsWith('http://') && !resolved.startsWith('https://')) return;
      if (isBlockedBrandText(resolved)) return;
      if (seen.has(resolved)) return;
      seen.add(resolved);
      candidates.push({ url: resolved, priority, hint });
    } catch {
      // ignore invalid URL
    }
  };

  // Parse <link ...> tags
  for (const match of html.matchAll(/<link\b([^>]+)>/gi)) {
    const attrs = match[1] ?? '';
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase() ?? '';
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    const type = /\btype\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase() ?? '';
    const sizes = /\bsizes\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    if (!href) continue;

    const maxPx = parseMaxSizeFromAttr(sizes);
    const isSvg = type.includes('svg') || /\.svg(?:[?#]|$)/i.test(href);

    if (rel.includes('apple-touch-icon')) {
      add(href, 900 + Math.min(maxPx, 256), `apple-touch-icon(${sizes ?? '?'})`);
    } else if (rel.includes('image_src')) {
      add(href, 760, 'link-image-src');
    } else if (rel.includes('icon') && !rel.includes('mask-icon')) {
      if (isSvg) {
        add(href, 980, 'link-icon-svg');
      } else if (/\.ico(?:[?#]|$)/i.test(href) && maxPx === 0) {
        add(href, 300, 'link-icon-ico');
      } else {
        add(href, 700 + Math.min(maxPx, 256), `link-icon(${sizes ?? '?'})`);
      }
    }
  }

  // Квадратные app-logo иконки из <img> (например mobileBanner_appLogo)
  for (const match of html.matchAll(/<img\b([^>]+)>/gi)) {
    const attrs = match[1] ?? '';
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    if (!src) continue;
    if (/app[-_]?logo/i.test(attrs) || /app[-_]?logo/i.test(src)) {
      add(src, 860, 'img-app-logo');
    }
  }

  // Standard fallback paths on the origin
  try {
    const origin = new URL(baseUrl).origin;
    add(`${origin}/apple-touch-icon.png`, 650, 'fallback-apple-touch');
    add(`${origin}/favicon.svg`, 640, 'fallback-svg');
    add(`${origin}/favicon-192x192.png`, 600, 'fallback-192');
    add(`${origin}/favicon-96x96.png`, 550, 'fallback-96');
    add(`${origin}/favicon.png`, 500, 'fallback-png');
    add(`${origin}/favicon.ico`, 200, 'fallback-ico');
  } catch {
    // ignore
  }

  return candidates.sort((a, b) => b.priority - a.priority);
}

async function fetchWithTimeout(url: string): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'user-agent': USER_AGENT,
        accept: 'image/svg+xml,image/webp,image/png,image/*;q=0.9,text/html;q=0.8,*/*;q=0.5',
        'accept-language': 'ru-RU,ru;q=0.9,en;q=0.5',
      },
    });
    return res;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function ensureSvgViewBox(buf: Buffer): Buffer {
  const text = buf.toString('utf8');
  if (/\bviewBox\s*=/i.test(text)) return buf;
  const tagMatch = /<svg\b[^>]*>/i.exec(text);
  if (!tagMatch) return buf;
  const w = /\bwidth\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i.exec(tagMatch[0])?.[1];
  const h = /\bheight\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i.exec(tagMatch[0])?.[1];
  if (!w || !h) return buf;
  const patchedTag = tagMatch[0].replace(/<svg\b/i, `<svg viewBox="0 0 ${w} ${h}"`);
  return Buffer.from(text.replace(tagMatch[0], patchedTag), 'utf8');
}

function existingLogoFile(logoKey: string): string | null {
  for (const ext of ['svg', 'webp', 'png', 'jpg', 'ico'] as const) {
    const p = path.join(OUTPUT_DIR, `${logoKey}.${ext}`);
    if (existsSync(p)) return p;
  }
  return null;
}

function removeExistingLogos(logoKey: string) {
  for (const ext of ['svg', 'webp', 'png', 'jpg', 'ico'] as const) {
    const p = path.join(OUTPUT_DIR, `${logoKey}.${ext}`);
    if (existsSync(p)) rmSync(p);
  }
}

async function fetchTargetLogo(
  target: LogoSourceTarget,
  force: boolean,
): Promise<{
  logoKey: string;
  label: string;
  status: 'cached' | 'downloaded' | 'skipped';
  file?: string;
  ext?: DetectedExt;
  bytes?: number;
  sourceUrl?: string;
  hint?: string;
}> {
  if (!force) {
    const existing = existingLogoFile(target.logoKey);
    if (existing) {
      return {
        logoKey: target.logoKey,
        label: target.label,
        status: 'cached',
        file: path.relative(process.cwd(), existing),
      };
    }
  }

  const allCandidates: CandidateIcon[] = [];
  for (const extra of target.extraUrls ?? []) {
    allCandidates.push({ url: extra, priority: 1000, hint: 'extra' });
  }

  for (const domain of target.domains) {
    const pageUrl = `https://${domain}/`;
    const res = await fetchWithTimeout(pageUrl);
    if (!res || !res.ok) {
      continue;
    }
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) {
      const html = await res.text();
      // Уважаем антибот/CAPTCHA-защиту: если сайт вернул challenge-страницу, пропускаем домен (остаётся монограмма)
      if (/captcha|smartcaptcha|qrator|ddos-guard|cf-challenge/i.test(html.slice(0, 4000))) {
        continue;
      }
      allCandidates.push(...extractCandidatesFromHtml(html, res.url || pageUrl));
    }
  }

  // Deduplicate keeping highest priority
  const byUrl = new Map<string, CandidateIcon>();
  for (const c of allCandidates) {
    const prev = byUrl.get(c.url);
    if (!prev || c.priority > prev.priority) byUrl.set(c.url, c);
  }
  const sorted = [...byUrl.values()].sort((a, b) => b.priority - a.priority);

  // Prefer crisp SVG / PNG / WebP first; fallback to ICO only if nothing better exists
  let fallbackIco: { buf: Buffer; url: string; hint: string } | null = null;

  for (const candidate of sorted) {
    const res = await fetchWithTimeout(candidate.url);
    if (!res || !res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    const ext = detectImageFormat(buf, res.headers.get('content-type'));
    if (!ext) continue;

    if (ext === 'ico') {
      if (!fallbackIco) fallbackIco = { buf, url: candidate.url, hint: candidate.hint };
      continue;
    }

    // Reject tiny 1x1 tracking pixels or broken PNGs < 180 bytes
    if (ext !== 'svg' && buf.length < 180) continue;

    removeExistingLogos(target.logoKey);
    const outPath = path.join(OUTPUT_DIR, `${target.logoKey}.${ext}`);
    const payload = ext === 'svg' ? ensureSvgViewBox(buf) : buf;
    writeFileSync(outPath, payload);
    return {
      logoKey: target.logoKey,
      label: target.label,
      status: 'downloaded',
      file: path.relative(process.cwd(), outPath),
      ext,
      bytes: payload.length,
      sourceUrl: candidate.url,
      hint: candidate.hint,
    };
  }

  if (fallbackIco) {
    removeExistingLogos(target.logoKey);
    const outPath = path.join(OUTPUT_DIR, `${target.logoKey}.ico`);
    writeFileSync(outPath, fallbackIco.buf);
    return {
      logoKey: target.logoKey,
      label: target.label,
      status: 'downloaded',
      file: path.relative(process.cwd(), outPath),
      ext: 'ico',
      bytes: fallbackIco.buf.length,
      sourceUrl: fallbackIco.url,
      hint: fallbackIco.hint,
    };
  }

  return { logoKey: target.logoKey, label: target.label, status: 'skipped' };
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const onlyIdx = args.indexOf('--only');
  const onlyArg = onlyIdx >= 0 ? args[onlyIdx + 1] : undefined;
  const onlyKeys = onlyArg
    ? new Set(
        onlyArg
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
    : null;

  mkdirSync(OUTPUT_DIR, { recursive: true });

  const targets = onlyKeys
    ? LOGO_TARGETS.filter((t) => onlyKeys.has(t.logoKey))
    : LOGO_TARGETS;

  console.log(`Fetching logos for ${targets.length} partner brands into ${path.relative(process.cwd(), OUTPUT_DIR)}...`);

  const results = [];
  for (const target of targets) {
    const res = await fetchTargetLogo(target, force);
    results.push(res);
    const info =
      res.status === 'downloaded'
        ? `OK [${res.ext}, ${res.bytes} B, ${res.hint}] -> ${res.file} (${res.sourceUrl})`
        : res.status === 'cached'
          ? `CACHED -> ${res.file}`
          : 'SKIPPED (monogram fallback)';
    console.log(`  ${res.logoKey.padEnd(16)} ${info}`);
  }

  const ok = results.filter((r) => r.status !== 'skipped').length;
  const skipped = results.filter((r) => r.status === 'skipped').map((r) => r.logoKey);
  console.log(`\nSummary: ${ok}/${results.length} logos ready.${skipped.length ? ` Skipped: ${skipped.join(', ')}` : ''}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
