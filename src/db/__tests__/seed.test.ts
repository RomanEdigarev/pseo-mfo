import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import demoOffers from '../seed-offers.json';

const seedScript = path.resolve('scripts/seed.ts');
const tsx = path.resolve('node_modules/tsx/dist/cli.mjs');

it.each([
  [String.raw`[{"title":"\u0061dengi"}]`, 'Firewall violation in seed-offers.json'],
  [JSON.stringify([{ ...demoOffers[0], isActive: true }]), 'Invalid seed data in seed-offers.json: 0.isActive'],
])('rejects invalid offer fixtures before connecting to the database (%#)', (offers, diagnostic) => {
  const root = mkdtempSync(path.join(tmpdir(), 'seed-validation-'));
  try {
    const seedDir = path.join(root, 'src/db');
    mkdirSync(seedDir, { recursive: true });
    writeFileSync(path.join(seedDir, 'seed-cities.json'), '[]');
    writeFileSync(path.join(seedDir, 'seed-offers.json'), offers);

    const result = spawnSync(process.execPath, [tsx, seedScript], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: '' },
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(diagnostic);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
