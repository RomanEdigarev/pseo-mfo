import { describe, expect, it, vi } from 'vitest';
import { indexNowPayload, notifyIndexNow } from './index-now';

const origin = 'https://opora-dolg.ru';
const key = 'LocalFixtureKey-18';

describe('IndexNow', () => {
  it('deduplicates canonical addresses, rejects foreign URLs and query strings', () => {
    expect(indexNowPayload(origin, key, ['/scenarii/a', '/scenarii/a']).urlList).toEqual([`${origin}/scenarii/a`]);
    expect(() => indexNowPayload(origin, key, ['//other.test/scenarii/a'])).toThrow();
    expect(() => indexNowPayload(origin, key, ['/scenarii/a?utm_source=test'])).toThrow();
  });

  it('verifies the ownership file before submission and accepts deferred validation', async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(key))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    await expect(notifyIndexNow(origin, key, ['/scenarii/a'], request)).resolves.toBe(202);
    expect(request).toHaveBeenNthCalledWith(1, `${origin}/${key}.txt`, expect.any(Object));
    expect(request).toHaveBeenNthCalledWith(2, 'https://api.indexnow.org/indexnow', expect.objectContaining({
      body: JSON.stringify(indexNowPayload(origin, key, ['/scenarii/a'])),
      method: 'POST',
    }));
  });

  it('blocks a wrong key file and propagates a failed submission for retry', async () => {
    const wrongKey = vi.fn<typeof fetch>().mockResolvedValue(new Response('wrong'));
    await expect(notifyIndexNow(origin, key, ['/scenarii/a'], wrongKey)).rejects.toThrow('key file');
    expect(wrongKey).toHaveBeenCalledTimes(1);
    const tooMany = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(key))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(notifyIndexNow(origin, key, ['/scenarii/a'], tooMany)).rejects.toThrow('429');
  });
});
