import '../src/lib/load-env';
import { parseArgs } from 'node:util';
import { inArray, sql } from 'drizzle-orm';
import { DatabaseError } from 'pg';
import { geoEntities, pages } from '../src/db/schema';
import { parsePublishedPage } from '../src/lib/pseo/page-record';
import { assertLiveBatch, assertUniqueTitles, assertWaveLive, parseWaveBatch, cityPreviewFile, mfoPreviewFile, parsePageBatch, readPreview } from './pseo-batch';
import { t518PreviewFile, t518Wave } from './t5-18-wave';
import { assertUniqueCopy } from './pseo-uniqueness';

async function importPages() {
  const { values } = parseArgs({ options: { 'require-live': { type: 'boolean' }, wave: { type: 'string' } } });
  const wave = values.wave;
  if (wave && wave !== t518Wave) throw new Error('Unknown pSEO wave');
  const rows = wave ? (() => {
    const data = readPreview(t518PreviewFile);
    assertWaveLive(data);
    return parseWaveBatch(data);
  })() : (() => {
    const cityData = readPreview(cityPreviewFile);
    const mfoData = readPreview(mfoPreviewFile);
    if (values['require-live']) assertLiveBatch(cityData, mfoData);
    return parsePageBatch(cityData, mfoData);
  })();
  assertUniqueCopy(rows);
  const citySlugs = rows.flatMap(({ geoSlug }) => geoSlug === null ? [] : [geoSlug]);
  const incoming = new Map(rows.map((row) => [row.slug, row]));
  const { db } = await import('../src/db');

  try {
    const changed = await db.transaction(async (tx) => {
      // Serialize the title check and upsert with other writers to pages.
      await tx.execute(sql`lock table ${pages} in share row exclusive mode`);

      const cities = await tx.select().from(geoEntities).where(inArray(geoEntities.slug, citySlugs));
      const citiesBySlug = new Map(cities.map((city) => [city.slug, city]));
      for (const row of rows) {
        const city = row.geoSlug === null ? null : citiesBySlug.get(row.geoSlug);
        if (city === undefined) throw new Error(`Missing city for ${row.slug}. Run npm run db:seed first.`);
        if (!parsePublishedPage({ ...row, city }, row.cluster)) {
          throw new Error(`Page fails runtime validation: ${row.slug}`);
        }
      }

      const existing = await tx.select({
        slug: pages.slug, cluster: pages.cluster, geoSlug: pages.geoSlug, title: pages.title,
        contentJson: pages.contentJson,
      }).from(pages);
      for (const page of existing) {
        const replacement = incoming.get(page.slug);
        if (replacement && (replacement.cluster !== page.cluster || replacement.geoSlug !== page.geoSlug)) {
          throw new Error(`Existing page identity differs for ${replacement.slug}`);
        }
      }
      assertUniqueTitles([...existing.filter(({ slug }) => !incoming.has(slug)), ...rows]);
      const preserved = existing.filter(({ slug }) => !incoming.has(slug));
      assertUniqueCopy(rows, preserved);

      const written = await tx.insert(pages)
        .values(rows.map((row) => ({ ...row, isPublished: false })))
        .onConflictDoUpdate({
          target: pages.slug,
          set: {
            title: sql`excluded.title`,
            description: sql`excluded.description`,
            h1: sql`excluded.h1`,
            contentJson: sql`excluded.content_json`,
            filterRulesJson: sql`excluded.filter_rules_json`,
            updatedAt: sql`now()`,
          },
          setWhere: sql`row(${pages.title}, ${pages.description}, ${pages.h1}, ${pages.contentJson}, ${pages.filterRulesJson})
            is distinct from row(excluded.title, excluded.description, excluded.h1, excluded.content_json, excluded.filter_rules_json)`,
        })
        .returning({ slug: pages.slug });
      return written.length;
    });
    console.log(`Imported ${rows.length} pSEO pages (${changed} inserted or updated, ${rows.length - changed} unchanged).`);
  } catch (error) {
    if (error instanceof DatabaseError) throw new Error(`Page import transaction failed (PostgreSQL ${error.code}).`);
    throw error;
  } finally {
    await db.$client.end();
  }
}

importPages().catch((error: unknown) => {
  console.error('pSEO import failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
