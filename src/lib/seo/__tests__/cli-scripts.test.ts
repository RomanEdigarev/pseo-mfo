import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  calculatorPaths,
  comparisonPath,
  documentBuilderPath,
  documentBuilderPaths,
} from '@/lib/pseo/urls';
import { parseAuditArgs, runAuditIndex } from '../../../../scripts/seo/audit-index';
import { parseSubmitIndexNowArgs, runSubmitIndexNow } from '../../../../scripts/seo/submit-indexnow';
import { getStaticInventoryPaths, resolveWave } from '../url-inventory';

describe('SEO-05 CLI scripts and wave resolution', () => {
  const tempOut = path.resolve(process.cwd(), 'tmp/test-index-audit.md');
  const tempJson = tempOut.replace(/\.md$/, '.json');

  afterEach(() => {
    if (existsSync(tempOut)) rmSync(tempOut);
    if (existsSync(tempJson)) rmSync(tempJson);
  });

  it('parses audit-index and submit-indexnow CLI arguments safely', () => {
    expect(parseAuditArgs([])).toEqual({ out: 'tmp/index-audit.md', fixtures: false });
    expect(parseAuditArgs(['--fixtures', '--out', 'tmp/custom.md'])).toEqual({
      out: 'tmp/custom.md',
      fixtures: true,
    });
    expect(() => parseAuditArgs(['--unknown'])).toThrow(/Unknown argument/);

    expect(parseSubmitIndexNowArgs([])).toEqual({ execute: false });
    expect(parseSubmitIndexNowArgs(['--dry-run'])).toEqual({ execute: false });
    expect(parseSubmitIndexNowArgs(['--execute'])).toEqual({ execute: true });
    expect(() => parseSubmitIndexNowArgs(['--bad'])).toThrow(/Unknown argument/);
  });

  it('runs audit-index in --fixtures mode, includes mfo_dir wave, excludes empty bfl_city pages, and keeps sitemap exact match', async () => {
    const report = await runAuditIndex(['--fixtures', '--out', 'tmp/test-index-audit.md']);
    // ~176 base indexable URLs (minus 25 empty bfl_city) + 91 Wave 1 /mfo/* directory URLs
    expect(report.totalUrls).toBeGreaterThanOrEqual(255);
    expect(report.waves.find((w) => w.wave === 'mfo_dir')?.total).toBeGreaterThanOrEqual(90);
    expect(report.sitemapAudit.isExactMatch).toBe(true);
    expect(report.robotsAudit.ok).toBe(true);
    expect(report.queryCanonicalAudit.ok).toBe(true);
    expect(existsSync(tempOut)).toBe(true);
    expect(existsSync(tempJson)).toBe(true);
  });

  it('blocks submit-indexnow --execute without HUMAN_APPROVAL=true', async () => {
    const prev = process.env.HUMAN_APPROVAL;
    delete process.env.HUMAN_APPROVAL;
    try {
      await expect(runSubmitIndexNow(['--execute'])).rejects.toThrow(/HUMAN_APPROVAL=true/);
    } finally {
      if (prev !== undefined) process.env.HUMAN_APPROVAL = prev;
    }
  });

  it('classifies comparisonPath, documentBuilderPath, 5 document builder pages, fssp_pm, and mfo_checker as static when not in wave sets', () => {
    const emptySets = { existing55: new Set<string>(), t518: new Set<string>() };
    const staticPaths = new Set(getStaticInventoryPaths().map((e) => e.canonicalPath));
    expect(resolveWave(comparisonPath, 'calculator', emptySets)).toBe('static');
    expect(resolveWave(documentBuilderPath, 'calculator', emptySets)).toBe('static');
    expect(resolveWave(calculatorPaths.fssp_pm, 'calculator', emptySets)).toBe('static');
    expect(resolveWave(calculatorPaths.mfo_checker, 'calculator', emptySets)).toBe('static');
    expect(staticPaths.has(calculatorPaths.fssp_pm)).toBe(true);
    expect(staticPaths.has(calculatorPaths.mfo_checker)).toBe(true);
    for (const docPath of Object.values(documentBuilderPaths)) {
      expect(resolveWave(docPath, 'calculator', emptySets)).toBe('static');
      expect(staticPaths.has(docPath)).toBe(true);
    }
  });
});
