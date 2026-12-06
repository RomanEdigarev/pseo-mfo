import { parseArgs } from 'node:util';
import { assertLiveBatch, cityPreviewFile, mfoPreviewFile, parsePageBatch, readPreview } from './pseo-batch';
import { assertUniqueCopy } from './pseo-uniqueness';

try {
  const { values } = parseArgs({ options: { 'require-live': { type: 'boolean' } } });
  const cityData = readPreview(cityPreviewFile);
  const mfoData = readPreview(mfoPreviewFile);
  if (values['require-live']) assertLiveBatch(cityData, mfoData);
  const pages = parsePageBatch(cityData, mfoData);
  assertUniqueCopy(pages);
  console.log(`Checked ${pages.length} pages. All block pairs are at or below 35% similarity.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'pSEO uniqueness check failed');
  process.exitCode = 1;
}
