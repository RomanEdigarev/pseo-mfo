import { parseArgs } from 'node:util';
import { assertLiveBatch, assertUniqueTitles, assertWaveLive, parseWaveBatch, cityPreviewFile, mfoPreviewFile, parsePageBatch, readPreview } from './pseo-batch';
import { assertT518Wave, t518PreviewFile, t518Wave } from './t5-18-wave';
import { assertUniqueCopy } from './pseo-uniqueness';

try {
  const { values } = parseArgs({ options: { 'require-live': { type: 'boolean' }, wave: { type: 'string' } } });
  const cityData = readPreview(cityPreviewFile);
  const mfoData = readPreview(mfoPreviewFile);
  if (values['require-live']) assertLiveBatch(cityData, mfoData);
  const pages = parsePageBatch(cityData, mfoData);
  assertUniqueCopy(pages);
  if (values.wave !== undefined) {
    if (values.wave !== t518Wave) throw new Error('Unknown pSEO wave');
    const data = readPreview(t518PreviewFile);
    assertWaveLive(data);
    const wavePages = parseWaveBatch(data);
    assertT518Wave(wavePages);
    assertUniqueTitles([...pages, ...wavePages]);
    assertUniqueCopy(wavePages, pages);
    console.log(`Checked ${wavePages.length} new pages against the baseline of ${pages.length} pages.`);
  }
  console.log(`Checked ${pages.length} pages. All block pairs are at or below 35% similarity.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'pSEO uniqueness check failed');
  process.exitCode = 1;
}
