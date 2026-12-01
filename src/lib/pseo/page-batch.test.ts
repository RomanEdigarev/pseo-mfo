import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  cityPreviewFile, cityPreviewSchema, mfoPreviewFile, mfoPreviewSchema, parsePageBatch,
} from '../../../scripts/pseo-batch';
import cities from '../../db/seed-cities.json';
import { blockedBrandExamples } from '../__tests__/fixtures/blocked-brand-examples';
import { parsePublishedPage } from './page-record';

const cityList = z.array(cityPreviewSchema).nonempty();
const intentList = z.array(mfoPreviewSchema).nonempty();

describe('generated pSEO previews', () => {
  let directory: string;
  let cityPages: z.infer<typeof cityList>;
  let mfoPages: z.infer<typeof intentList>;

  beforeAll(() => {
    directory = mkdtempSync(path.join(tmpdir(), 'pseo-previews-'));
    const dbPath = path.join(directory, 'src/db');
    mkdirSync(dbPath, { recursive: true });
    execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), path.resolve('scripts/generate-pages.ts')], {
      cwd: directory,
      env: { ...process.env, LLM_MOCK_MODE: 'true' },
    });
    cityPages = cityList.parse(JSON.parse(readFileSync(path.join(dbPath, cityPreviewFile), 'utf8')));
    mfoPages = intentList.parse(JSON.parse(readFileSync(path.join(dbPath, mfoPreviewFile), 'utf8')));
  });

  afterAll(() => rmSync(directory, { recursive: true, force: true }));

  it('generates all 55 unique import rows accepted by the page templates', () => {
    expect(cityPages).toHaveLength(25);
    expect(mfoPages).toHaveLength(30);
    const rows = parsePageBatch(cityPages, mfoPages);
    expect(rows).toHaveLength(55);
    for (const row of rows) {
      const city = row.geoSlug ? cities.find(({ slug }) => slug === row.geoSlug) : null;
      expect(parsePublishedPage({ ...row, city }, row.cluster)?.slug).toBe(row.slug);
      expect(row.contentJson).not.toHaveProperty('title');
      expect(row.contentJson).not.toHaveProperty('description');
      expect(row.contentJson).not.toHaveProperty('h1');
    }
  });

  it('checks for repeated slugs and title duplicates across clusters', () => {
    const [city] = cityPages;
    const [intent, ...rest] = mfoPages;
    expect(() => parsePageBatch([...cityPages, city], mfoPages)).toThrow('Duplicate slug');
    const duplicate = { ...intent, data: { ...intent.data, title: ` ${city.data.title.toUpperCase()} ` } };
    expect(() => parsePageBatch(cityPages, [duplicate, ...rest])).toThrow(`Duplicate title for ${city.slug} and ${intent.slug}`);
  });

  it('rejects blocked text even in fields that Zod would strip', () => {
    const [intent, ...rest] = mfoPages;
    const invalid = { ...intent, internal: blockedBrandExamples[0] };
    expect(() => parsePageBatch(cityPages, [invalid, ...rest])).toThrow('Firewall violation');
  });

  it('rejects stale cost examples and filter presets that disagree with the example', () => {
    const [intent, ...rest] = mfoPages;
    const stale = { ...intent, data: { ...intent.data, costExample: {
      ...intent.data.costExample, legalMaxCapTotalRub: intent.data.costExample.amountRub * 2.3,
    } } };
    expect(() => parsePageBatch(cityPages, [stale, ...rest])).toThrow(new RegExp(`${intent.slug}.*data.costExample`));
    const wrongPreset = { ...intent, filterRules: { ...intent.filterRules, targetTermDays: 1 } };
    expect(() => parsePageBatch(cityPages, [wrongPreset, ...rest])).toThrow(new RegExp(`${intent.slug}.*filterRules`));
  });
});
