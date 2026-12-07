import '../src/lib/load-env';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { pages } from '../src/db/schema';
import { getIndexNowKey, getSiteOrigin } from '../src/lib/env';
import { indexNowPayload, notifyIndexNow, verifyIndexNowKey } from '../src/lib/pseo/index-now';
import { parsePublishedPage } from '../src/lib/pseo/page-record';
import { assertUniqueCopy } from './pseo-uniqueness';
import { assertLiveBatch, assertUniqueTitles, assertWaveLive, cityPreviewFile, mfoPreviewFile,
  parsePageBatch, parseWaveBatch, readPreview } from './pseo-batch';
import { assertT518Wave, t518PreviewFile } from './t5-18-wave';

const evidence = z.object({
  site: z.string().url(),
  yandexIndexed: z.array(z.string().startsWith('/')),
  googleIndexed: z.array(z.string().startsWith('/')),
  yandexLowValue: z.literal(0),
}).strict();

function checkBaseline(file: string, origin: string, paths: Set<string>) {
  const result = evidence.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!result.success || new URL(result.data.site).origin !== origin) throw new Error('Invalid index evidence for this site');
  const { yandexIndexed, googleIndexed } = result.data;
  const minimum = Math.ceil(0.7 * paths.size);
  for (const [engine, indexed] of [['Yandex Webmaster', yandexIndexed], ['Google Search Console', googleIndexed]] as const) {
    const count = new Set(indexed.filter((path) => paths.has(path))).size;
    if (count < minimum) throw new Error(`${engine}: ${count}/${paths.size} indexed, ${minimum} required before publishing`);
  }
}

async function release() {
  const { values } = parseArgs({ options: {
    'index-evidence': { type: 'string' }, 'dry-run': { type: 'boolean' }, 'notify-only': { type: 'boolean' },
  } });
  const data = readPreview(t518PreviewFile);
  assertWaveLive(data);
  const wave = parseWaveBatch(data);
  const paths = assertT518Wave(wave);
  for (const row of wave) {
    if (!parsePublishedPage({ ...row, city: null }, row.cluster)) throw new Error(`Invalid runtime page: ${row.slug}`);
  }
  const city = readPreview(cityPreviewFile);
  const mfo = readPreview(mfoPreviewFile);
  assertLiveBatch(city, mfo);
  const baseline = parsePageBatch(city, mfo);
  if (baseline.length !== 55) throw new Error('Expected the 55 T5-17 baseline pages');
  assertUniqueTitles([...baseline, ...wave]);
  assertUniqueCopy(wave, baseline);

  const origin = getSiteOrigin();
  const baselinePaths = new Set(baseline.map(({ slug }) =>
    `/${slug.replace(/^(bankrotstvo|zaimy)-/u, '$1/')}`));
  if (values['index-evidence']) checkBaseline(values['index-evidence'], origin, baselinePaths);
  if (values['dry-run']) {
    console.log(`Validated ${paths.length} T5-18 pages.\n${paths.join('\n')}`);
    return;
  }
  if (!values['index-evidence']) throw new Error('Publication requires index evidence for the 55-page baseline');
  const key = getIndexNowKey();
  if (!key || !origin.startsWith('https://')) throw new Error('Configure HTTPS and INDEXNOW_KEY before publishing');

  const { keyLocation } = indexNowPayload(origin, key, paths);
  await verifyIndexNowKey(keyLocation, key);
  const { db } = await import('../src/db');
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`lock table ${pages} in share row exclusive mode`);
      const current = await tx.select().from(pages);
      const bySlug = new Map(current.map((row) => [row.slug, row]));
      for (const row of wave) {
        const draft = bySlug.get(row.slug);
        const editorialKeys = ['cluster', 'title', 'description', 'h1', 'contentJson', 'filterRulesJson'] as const;
        const sameContent = draft && editorialKeys.every((field) =>
          JSON.stringify(draft[field], sortObject) === JSON.stringify(row[field], sortObject));
        if (!draft || !sameContent || (values['notify-only'] && !draft.isPublished)) {
          throw new Error(`Import the validated preview before releasing: ${row.slug}`);
        }
      }
      for (const baselinePage of baseline) {
        if (!bySlug.get(baselinePage.slug)?.isPublished) throw new Error(`Baseline page is not published: ${baselinePage.slug}`);
      }
      const selected = wave.map(({ slug }) => slug);
      const proposed = new Set(selected);
      assertUniqueCopy(wave, current.filter(({ slug, isPublished }) => isPublished && !proposed.has(slug)));
      if (!values['notify-only']) {
        await tx.update(pages).set({ isPublished: true, updatedAt: new Date() })
          .where(and(inArray(pages.slug, selected), eq(pages.isPublished, false)));
      }
    });
  } finally {
    await db.$client.end();
  }
  const queue = [...baselinePaths, ...paths];
  const checkPage = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const url = new URL(path, origin).href;
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
      const body = response.ok ? await response.text() : '';
      if (!body.includes(`rel="canonical" href="${url}"`) || !body.includes('"@type":"FAQPage"')) {
        throw new Error(`Published URL is unavailable or canonical is wrong: ${path}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, checkPage));
  const status = await notifyIndexNow(origin, key, paths);
  console.log(`Verified ${baselinePaths.size + paths.length} public pages. IndexNow returned HTTP ${status}.`);
}

function sortObject(_key: string, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));
}

release().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'T5-18 publication failed');
  process.exitCode = 1;
});
