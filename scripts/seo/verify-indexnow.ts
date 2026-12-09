import { pathToFileURL } from 'node:url';
import { indexNowPayload } from '../../src/lib/pseo/index-now';

export const indexNowOrigin = 'https://opora-dolg.ru';
export const yandexIndexNowEndpoint = 'https://yandex.com/indexnow';

const usage = [
  'Usage: tsx scripts/seo/verify-indexnow.ts --check-key',
  '       tsx scripts/seo/verify-indexnow.ts --probe-url <canonicalUrl> --execute',
].join('\n');

const keyPattern = /^[a-zA-Z0-9-]{8,128}$/;

export type VerifyIndexNowResult =
  | { ok: true; action: 'check' }
  | { ok: true; action: 'probe'; status: number; statusLine: string }
  | { ok: false; action: 'check' | 'probe' | 'invalid'; reason: string; status?: number; statusLine?: string };

export function formatIndexNowStatus(status: number): string {
  switch (status) {
    case 200: return '200 OK';
    case 202: return '202 Accepted';
    case 403: return '403 Forbidden';
    case 422: return '422 Unprocessable Entity';
    default: return `HTTP ${status}`;
  }
}

export function oneCanonicalUrl(origin: string, raw: string): string {
  const site = new URL(origin);
  const url = new URL(raw, site);
  if (site.protocol !== 'https:' || url.origin !== site.origin || url.search || url.hash || url.username || url.password) {
    throw new Error('invalid canonical URL');
  }
  return url.href;
}

export function parseVerifyIndexNowArgs(argv: readonly string[]):
  | { mode: 'check-key' }
  | { mode: 'probe'; canonicalUrl: string; execute: boolean }
  | { mode: 'invalid'; reason: string } {
  const check = argv.filter((flag) => flag === '--check-key').length;
  const execute = argv.filter((flag) => flag === '--execute').length;
  const probeAt = argv.flatMap((flag, index) => flag === '--probe-url' ? [index] : []);
  const unknown = argv.find((flag) => flag.startsWith('-') && flag !== '--check-key' && flag !== '--probe-url' && flag !== '--execute');
  if (unknown) return { mode: 'invalid', reason: `Unknown argument: ${unknown}` };
  if (check > 1 || execute > 1 || probeAt.length > 1) return { mode: 'invalid', reason: 'Repeat the command with a single mode.' };
  if (check === 1 && (execute > 0 || probeAt.length > 0)) {
    return { mode: 'invalid', reason: '--check-key is read-only and cannot be combined with a probe.' };
  }
  if (check === 1) return argv.length === 1 ? { mode: 'check-key' } : { mode: 'invalid', reason: usage };
  if (probeAt.length === 1) {
    const index = probeAt[0] ?? -1;
    const canonicalUrl = argv[index + 1];
    if (!canonicalUrl || canonicalUrl.startsWith('-')) return { mode: 'invalid', reason: '--probe-url requires one canonical URL.' };
    const consumed = new Set([index, index + 1, argv.indexOf('--execute')].filter((item) => item >= 0));
    if (argv.some((_, item) => !consumed.has(item))) return { mode: 'invalid', reason: usage };
    return { mode: 'probe', canonicalUrl, execute: execute === 1 };
  }
  if (execute === 1) return { mode: 'invalid', reason: '--execute requires --probe-url and does not send by itself.' };
  return { mode: 'invalid', reason: usage };
}

function mediaType(header: string | null): string {
  return header?.split(';')[0]?.trim().toLowerCase() ?? '';
}

function readKey(env: { INDEXNOW_KEY?: string }): string | null {
  const key = env.INDEXNOW_KEY;
  return key && keyPattern.test(key) ? key : null;
}

export async function checkIndexNowKey({ origin = indexNowOrigin, key, request }: {
  origin?: string;
  key: string;
  request: typeof fetch;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  let response: Response;
  try {
    response = await request(new URL(`/${key}.txt`, origin).href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ok: false, reason: 'request failed' };
  }
  if (response.status >= 300 && response.status < 400) return { ok: false, reason: 'redirect' };
  if (response.status !== 200) return { ok: false, reason: `HTTP ${response.status}` };
  if (mediaType(response.headers.get('content-type')) !== 'text/plain') return { ok: false, reason: 'content-type' };
  const body = await response.text();
  if (/<!doctype|<html/i.test(body)) return { ok: false, reason: 'html' };
  if (body !== key) return { ok: false, reason: 'body mismatch' };
  return { ok: true };
}

export async function probeIndexNowUrl({ origin = indexNowOrigin, key, canonicalUrl, request }: {
  origin?: string;
  key: string;
  canonicalUrl: string;
  request: typeof fetch;
}): Promise<{ status: number; statusLine: string }> {
  const payload = indexNowPayload(origin, key, [oneCanonicalUrl(origin, canonicalUrl)]);
  if (payload.urlList.length !== 1) throw new Error('IndexNow probe accepts one URL.');
  const response = await request(yandexIndexNowEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
  });
  await response.arrayBuffer();
  return { status: response.status, statusLine: formatIndexNowStatus(response.status) };
}

export async function runVerifyIndexNow({ argv, env, request = fetch, write = () => undefined }: {
  argv: readonly string[];
  env: { INDEXNOW_KEY?: string; HUMAN_APPROVAL?: string };
  request?: typeof fetch;
  write?: (line: string) => void;
}): Promise<VerifyIndexNowResult> {
  const parsed = parseVerifyIndexNowArgs(argv);
  if (parsed.mode === 'invalid') {
    write(parsed.reason);
    return { ok: false, action: 'invalid', reason: parsed.reason };
  }
  if (parsed.mode === 'probe' && (!parsed.execute || env.HUMAN_APPROVAL !== 'true')) {
    const reason = 'Refusing IndexNow probe: --probe-url requires --execute and HUMAN_APPROVAL=true.';
    write(reason);
    return { ok: false, action: 'probe', reason };
  }
  const key = readKey(env);
  if (!key) {
    const reason = 'INDEXNOW_KEY is missing or invalid.';
    write(reason);
    return { ok: false, action: parsed.mode === 'check-key' ? 'check' : 'probe', reason };
  }
  if (parsed.mode === 'check-key') {
    const checked = await checkIndexNowKey({ key, request });
    if (!checked.ok) {
      write(`IndexNow key file: failed (${checked.reason})`);
      return { ok: false, action: 'check', reason: checked.reason };
    }
    write('IndexNow key file: HTTP 200 text/plain body matches');
    return { ok: true, action: 'check' };
  }
  try {
    oneCanonicalUrl(indexNowOrigin, parsed.canonicalUrl);
  } catch {
    const reason = 'Probe URL must be one canonical site URL without query or hash.';
    write(reason);
    return { ok: false, action: 'probe', reason };
  }
  const probed = await probeIndexNowUrl({ key, canonicalUrl: parsed.canonicalUrl, request });
  write(`IndexNow probe: ${probed.statusLine}`);
  const accepted = probed.status === 200 || probed.status === 202;
  return accepted
    ? { ok: true, action: 'probe', status: probed.status, statusLine: probed.statusLine }
    : { ok: false, action: 'probe', reason: probed.statusLine, status: probed.status, statusLine: probed.statusLine };
}

const entry = process.argv[1] ?? '';
if (process.env.VITEST !== 'true' && import.meta.url === pathToFileURL(entry).href) {
  runVerifyIndexNow({
    argv: process.argv.slice(2),
    env: { INDEXNOW_KEY: process.env.INDEXNOW_KEY, HUMAN_APPROVAL: process.env.HUMAN_APPROVAL },
    write: (line) => console.log(line),
  })
    .then((result) => {
      if (!result.ok) process.exitCode = 1;
    })
    .catch(() => {
      console.error('IndexNow verification failed.');
      process.exitCode = 1;
    });
}
