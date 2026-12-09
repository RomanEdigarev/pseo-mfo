import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pageFilterRulesSchema } from '../src/lib/pseo/page-record';
import {
  nextRefinanceFilterRules,
  parseFixRefinanceArgs,
  planRefinancePresetUpdates,
  refinancePresetAmountRub,
  runFixRefinancePresets,
  staleRefinanceAmountRub,
  type RefinancePageRow,
  type RefinancePresetStore,
} from './fix-refinance-presets';

const refinanceRules = {
  categories: ['refinance'],
  targetAmountRub: staleRefinanceAmountRub,
  targetTermDays: 90,
  defaultCalculator: 'mfo_scoring',
} as const;

function row(patch: Partial<RefinancePageRow> & Pick<RefinancePageRow, 'id'>): RefinancePageRow {
  return {
    slug: `page-${patch.id}`,
    cluster: 'mfo_intent',
    filterRulesJson: { ...refinanceRules, categories: ['refinance'] },
    ...patch,
  };
}

function storeFrom(rows: RefinancePageRow[]): RefinancePresetStore & { applyCalls: number } {
  return {
    applyCalls: 0,
    async listIntentPages() {
      return rows;
    },
    async apply(changes) {
      this.applyCalls += 1;
      let updated = 0;
      for (const change of changes) {
        const current = rows.find((item) => item.id === change.id);
        if (!current || nextRefinanceFilterRules(current.filterRulesJson) === null) continue;
        current.filterRulesJson = change.filterRulesJson;
        updated += 1;
      }
      return updated;
    },
    async close() {
      return undefined;
    },
  };
}

describe('fix refinance presets', () => {
  it('по умолчанию только показывает план и не записывает строки', async () => {
    expect(parseFixRefinanceArgs([])).toEqual({ execute: false });
    const rows = [row({ id: 1, slug: 'zaimy-refinansirovanie' })];
    const store = storeFrom(rows);
    store.apply = async () => {
      throw new Error('write');
    };
    const lines: string[] = [];
    const result = await runFixRefinancePresets({
      execute: false,
      store,
      write: (line) => lines.push(line),
    });
    expect(result).toEqual({ mode: 'dry-run', planned: 1, updated: 0 });
    expect(lines.join('\n')).toContain('zaimy-refinansirovanie 30000 -> 150000');
    expect(rows[0]?.filterRulesJson.targetAmountRub).toBe(staleRefinanceAmountRub);
  });

  it('обновляет только устаревший пресет рефинансирования и повторно ничего не пишет', async () => {
    const rows = [
      row({ id: 1, slug: 'zaimy-refinans' }),
      row({
        id: 2,
        slug: 'zaimy-30000',
        filterRulesJson: { categories: ['mfo'], targetAmountRub: 30_000, defaultCalculator: 'mfo_scoring' },
      }),
      row({
        id: 3,
        slug: 'refinans-gotov',
        filterRulesJson: { categories: ['refinance'], targetAmountRub: refinancePresetAmountRub, defaultCalculator: 'mfo_scoring' },
      }),
      row({ id: 4, slug: 'city', cluster: 'bfl_city' }),
    ];
    const store = storeFrom(rows);
    const env = { HUMAN_APPROVAL: 'true' };
    const first = await runFixRefinancePresets({ execute: true, store, env });
    expect(first).toEqual({ mode: 'execute', planned: 1, updated: 1 });
    const updated = rows[0];
    const untouched = rows[1];
    if (!updated || !untouched) throw new Error('fixture rows missing');
    expect(updated.filterRulesJson.targetAmountRub).toBe(refinancePresetAmountRub);
    expect(untouched.filterRulesJson.targetAmountRub).toBe(30_000);
    expect(nextRefinanceFilterRules(updated.filterRulesJson)).toBeNull();

    const second = await runFixRefinancePresets({ execute: true, store, env });
    expect(second).toEqual({ mode: 'execute', planned: 0, updated: 0 });
    expect(store.applyCalls).toBe(1);
  });

  it('отказывает в записи без HUMAN_APPROVAL=true', async () => {
    let listed = false;
    const store: RefinancePresetStore = {
      async listIntentPages() {
        listed = true;
        return [];
      },
      async apply() {
        throw new Error('write');
      },
      async close() {
        return undefined;
      },
    };
    await expect(runFixRefinancePresets({ execute: true, store, env: {} })).rejects.toThrow(/HUMAN_APPROVAL/);
    await expect(runFixRefinancePresets({ execute: true, store, env: { HUMAN_APPROVAL: 'false' } })).rejects.toThrow(/HUMAN_APPROVAL/);
    expect(listed).toBe(false);
    expect(() => parseFixRefinanceArgs(['--dry-run', '--execute'])).toThrow(/either/i);
    expect(() => parseFixRefinanceArgs(['--force'])).toThrow(/Unknown argument/);
  });

  it('в каталогах страниц не осталось пресета рефинансирования на 30 000 ₽', () => {
    const files = ['../src/db/seed-mfo-intents.json', '../src/db/generated-t5-18-pages.json'] as const;
    const rows = files.flatMap((file) => catalogRows(new URL(file, import.meta.url)));
    expect(rows.some((item) => item.cluster === 'mfo_intent' && item.filterRulesJson.categories.includes('refinance'))).toBe(true);
    expect(planRefinancePresetUpdates(rows)).toEqual([]);
  });
});

function catalogRows(url: URL): RefinancePageRow[] {
  const parsed: unknown = JSON.parse(readFileSync(url, 'utf8'));
  const records = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && 'intents' in parsed && Array.isArray(parsed.intents)
      ? parsed.intents
      : [];
  return records.flatMap((record, index) => {
    if (!record || typeof record !== 'object') return [];
    const source = record as { slug?: unknown; cluster?: unknown; filterRules?: unknown; targetAmountRub?: unknown };
    const rules = pageFilterRulesSchema.safeParse(source.filterRules);
    if (!rules.success || typeof source.slug !== 'string') return [];
    if (source.targetAmountRub === staleRefinanceAmountRub && rules.data.categories.includes('refinance')) {
      throw new Error(`${source.slug}: top-level refinance amount is still ${staleRefinanceAmountRub}`);
    }
    return [{
      id: index + 1,
      slug: source.slug,
      cluster: typeof source.cluster === 'string' ? source.cluster : 'mfo_intent',
      filterRulesJson: rules.data,
    }];
  });
}
