export function indexNowPayload(origin: string, key: string, paths: readonly string[]) {
  const site = new URL(origin);
  if (site.protocol !== 'https:' || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) throw new Error('IndexNow needs HTTPS and a valid ownership key');
  const urls = [...new Set(paths.map((path) => {
    const url = new URL(path, site);
    if (url.origin !== site.origin || url.search || url.hash) throw new Error('IndexNow requires canonical site URLs');
    return url.href;
  }))];
  if (!urls.length || urls.length > 10_000) throw new Error('IndexNow requires 1–10,000 URLs');
  return {
    host: site.host,
    key,
    keyLocation: new URL(`/${key}.txt`, site).href,
    urlList: urls,
  };
}

export async function verifyIndexNowKey(keyLocation: string, key: string, request = fetch) {
  const verification = await request(keyLocation, { signal: AbortSignal.timeout(15_000), redirect: 'error' });
  if (!verification.ok || (await verification.text()).trim() !== key) {
    throw new Error('IndexNow key file is unavailable or differs from INDEXNOW_KEY');
  }
}

export async function notifyIndexNow(origin: string, key: string, paths: readonly string[], request = fetch) {
  const payload = indexNowPayload(origin, key, paths);
  await verifyIndexNowKey(payload.keyLocation, key, request);
  const result = await request('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
    redirect: 'error',
  });
  if (![200, 202].includes(result.status)) throw new Error(`IndexNow returned HTTP ${result.status}`);
  return result.status;
}
