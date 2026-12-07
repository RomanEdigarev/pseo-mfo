import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { readSeedCatalog } from '../../../scripts/seed-catalog';
import { pseoPath } from '../../lib/pseo/urls';
import scenarios from '../seed-scenarios.json';
import demoOffers from '../seed-offers.json';

const seedScript = path.resolve('scripts/seed.ts');
const tsx = path.resolve('node_modules/tsx/dist/cli.mjs');

it('validates all 600 catalog entities and preserves the existing route count', () => {
  const { cities, intents, scenarios, calculators } = readSeedCatalog();
  expect([intents.length, scenarios.length, calculators.length, cities.length]).toEqual([400, 150, 25, 25]);
  const urls = [
    ...cities.map(({ slug }) => pseoPath('bfl_city', slug)),
    ...[...intents, ...scenarios, ...calculators].map(({ url }) => url),
  ];
  expect(new Set(urls).size).toBe(600);
  expect(intents.filter(({ wave }) => wave === 'existing_55')).toHaveLength(30);
  expect(calculators.filter(({ wave }) => wave === 'existing_55').map(({ slug }) => slug).sort())
    .toEqual(['bankrotstvo', 'pereplata-mfo', 'podbor-zaima', 'proverka-545-fz']);
});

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

it.each([
  [{ slug: 'pod-0-procentov' }, 'Duplicate seed slug: pod-0-procentov'],
  [{ mainKeyword: 'НА КАРТУ заём без процентов' }, 'Seed keyword collision: pod-0-procentov'],
  [{ relatedCalculator: 'missing-tool' }, 'Unknown related calculator:'],
  [{ url: '/scenarii/incorrect-url' }, 'Invalid seed URL:'],
])('rejects invalid catalog fixtures before connecting to the database (%#)', (patch, diagnostic) => {
  const root = mkdtempSync(path.join(tmpdir(), 'seed-catalog-'));
  try {
    const seedDir = path.join(root, 'src/db');
    mkdirSync(seedDir, { recursive: true });
    for (const filename of ['seed-cities.json', 'seed-offers.json', 'seed-mfo-intents.json', 'seed-calculators.json']) {
      copyFileSync(path.resolve('src/db', filename), path.join(seedDir, filename));
    }
    const records = [{ ...scenarios[0], ...patch }, ...scenarios.slice(1)];
    writeFileSync(path.join(seedDir, 'seed-scenarios.json'), JSON.stringify(records));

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
