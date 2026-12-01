import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertNoBlockedBrands, isBlockedBrandText } from '../firewall-guard';
import { blockedBrandExamples } from './fixtures/blocked-brand-examples';

describe('shared firewall', () => {
  it.each(blockedBrandExamples)('rejects restricted text in standalone names and URLs (%#)', (value) => {
    expect(isBlockedBrandText(`«${value}»`)).toBe(true);
    expect(() => assertNoBlockedBrands(value)).toThrow('Firewall violation');
  });

  it('allows unrelated Russian and Latin text', () => {
    expect(isBlockedBrandText('Проверка займов, долгов и расходов')).toBe(false);
    expect(isBlockedBrandText('https://partner.example')).toBe(false);
    expect(() => assertNoBlockedBrands('Справочная информация')).not.toThrow();
  });

  it('applies the runtime rules in the CLI and does not ignore similarly named source files', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'firewall-check-'));
    const cli = path.resolve('scripts/check-firewall.mjs');
    const tsx = path.resolve('node_modules/tsx/dist/cli.mjs');
    try {
      writeFileSync(path.join(root, 'content.json'), JSON.stringify(blockedBrandExamples));
      expect(() => execFileSync(process.execPath, [tsx, cli], { cwd: root, stdio: 'pipe' })).toThrow();
      writeFileSync(path.join(root, 'content.json'), '{}');
      mkdirSync(path.join(root, 'other'));
      writeFileSync(path.join(root, 'other', 'firewall-guard.ts'), blockedBrandExamples[0] ?? '');
      expect(() => execFileSync(process.execPath, [tsx, cli], { cwd: root, stdio: 'pipe' })).toThrow();
      rmSync(path.join(root, 'other'), { recursive: true });
      expect(execFileSync(process.execPath, [tsx, cli], { cwd: root, encoding: 'utf8' })).toContain('PASSED');
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});
