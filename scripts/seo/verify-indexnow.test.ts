import { describe, expect, it, vi } from 'vitest';
import { formatIndexNowStatus, runVerifyIndexNow, yandexIndexNowEndpoint } from './verify-indexnow';

const key = 'FixtureKey18';
const canonicalUrl = 'https://opora-dolg.ru/kalkulyator/bankrotstvo';

function textResponse(status: number, body: string, contentType = 'text/plain; charset=utf-8'): Response {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

describe('verify IndexNow', () => {
  it('проверяет ключ по HTTP 200 и text/plain, не печатая сам ключ', async () => {
    const lines: string[] = [];
    const request = vi.fn<typeof fetch>().mockResolvedValue(textResponse(200, key));
    const result = await runVerifyIndexNow({
      argv: ['--check-key'],
      env: { INDEXNOW_KEY: key },
      request,
      write: (line) => lines.push(line),
    });
    expect(result).toEqual({ ok: true, action: 'check' });
    expect(lines).toEqual(['IndexNow key file: HTTP 200 text/plain body matches']);
    expect(lines.join('\n')).not.toContain(key);
    expect(request).toHaveBeenCalledTimes(1);
    expect(String(request.mock.calls[0]?.[0])).toBe(`https://opora-dolg.ru/${key}.txt`);
    expect(request.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
  });

  it.each([
    [200, '200 OK'],
    [202, '202 Accepted'],
    [403, '403 Forbidden'],
    [422, '422 Unprocessable Entity'],
  ])('печатает статус пробного URL %s', async (status, statusLine) => {
    const lines: string[] = [];
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status }));
    const result = await runVerifyIndexNow({
      argv: ['--probe-url', canonicalUrl, '--execute'],
      env: { INDEXNOW_KEY: key, HUMAN_APPROVAL: 'true' },
      request,
      write: (line) => lines.push(line),
    });
    expect(result).toMatchObject({ ok: status === 200 || status === 202, action: 'probe', status, statusLine });
    expect(formatIndexNowStatus(status)).toBe(statusLine);
    expect(lines).toEqual([`IndexNow probe: ${statusLine}`]);
    expect(lines.join('\n')).not.toContain(key);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toBe(yandexIndexNowEndpoint);
    const init = request.mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body)) as { urlList?: string[]; key?: string };
    expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
    expect(body.urlList).toEqual([canonicalUrl]);
    expect(body.key).toBe(key);
  });

  it('не отправляет URL без --execute и HUMAN_APPROVAL=true', async () => {
    const request = vi.fn<typeof fetch>();
    const lines: string[] = [];
    const result = await runVerifyIndexNow({
      argv: ['--probe-url', canonicalUrl, '--execute'],
      env: { INDEXNOW_KEY: key, HUMAN_APPROVAL: 'yes' },
      request,
      write: (line) => lines.push(line),
    });
    expect(result.ok).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(lines.join('\n')).toContain('HUMAN_APPROVAL=true');
    expect(lines.join('\n')).not.toContain(key);

    const withoutExecute = await runVerifyIndexNow({
      argv: ['--probe-url', canonicalUrl],
      env: { INDEXNOW_KEY: key, HUMAN_APPROVAL: 'true' },
      request,
      write: (line) => lines.push(line),
    });
    expect(withoutExecute.ok).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('не отправляет адрес с query и не печатает его', async () => {
    const request = vi.fn<typeof fetch>();
    const lines: string[] = [];
    const result = await runVerifyIndexNow({
      argv: ['--probe-url', 'https://opora-dolg.ru/zaimy/na-30-dney?phone=79990001122', '--execute'],
      env: { INDEXNOW_KEY: key, HUMAN_APPROVAL: 'true' },
      request,
      write: (line) => lines.push(line),
    });
    expect(result.ok).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(`${lines.join('\n')} ${JSON.stringify(result)}`).not.toContain('79990001122');
  });

  it('отклоняет редирект, HTML и несовпадение тела ключа', async () => {
    const redirect = vi.fn<typeof fetch>().mockResolvedValue(textResponse(302, key));
    await expect(runVerifyIndexNow({
      argv: ['--check-key'], env: { INDEXNOW_KEY: key }, request: redirect, write: () => undefined,
    })).resolves.toMatchObject({ ok: false, reason: 'redirect' });

    const html = vi.fn<typeof fetch>().mockResolvedValue(textResponse(200, '<html>no</html>', 'text/html; charset=utf-8'));
    const htmlResult = await runVerifyIndexNow({
      argv: ['--check-key'], env: { INDEXNOW_KEY: key }, request: html, write: () => undefined,
    });
    expect(htmlResult).toMatchObject({ ok: false, reason: 'content-type' });

    const mismatch = vi.fn<typeof fetch>().mockResolvedValue(textResponse(200, `${key}\n`));
    const mismatchResult = await runVerifyIndexNow({
      argv: ['--check-key'], env: { INDEXNOW_KEY: key }, request: mismatch, write: () => undefined,
    });
    expect(mismatchResult).toMatchObject({ ok: false, reason: 'body mismatch' });
    expect(JSON.stringify(mismatchResult)).not.toContain(key);
  });
});
