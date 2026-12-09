import { pathToFileURL } from 'node:url';
import { and, eq, sql } from 'drizzle-orm';
import type { PageFilterRulesJson } from '../src/db/schema';

export const staleRefinanceAmountRub = 30_000;
export const refinancePresetAmountRub = 150_000;

export type RefinancePageRow = {
  id: number;
  slug: string;
  cluster: string;
  filterRulesJson: PageFilterRulesJson;
};

export type RefinancePresetChange = {
  id: number;
  slug: string;
  filterRulesJson: PageFilterRulesJson;
};

export type RefinancePresetStore = {
  listIntentPages(): Promise<readonly RefinancePageRow[]>;
  apply(changes: readonly RefinancePresetChange[]): Promise<number>;
  close(): Promise<void>;
};

export function parseFixRefinanceArgs(argv: readonly string[]): { execute: boolean } {
  const execute = argv.filter((flag) => flag === '--execute').length;
  const dryRun = argv.filter((flag) => flag === '--dry-run').length;
  if (execute > 1 || dryRun > 1) throw new Error('Repeat the command with one mode.');
  if (execute === 1 && dryRun === 1) throw new Error('Use either --dry-run or --execute.');
  const unknown = argv.find((flag) => flag !== '--execute' && flag !== '--dry-run');
  if (unknown) throw new Error(`Unknown argument: ${unknown}`);
  return { execute: execute === 1 };
}

export function nextRefinanceFilterRules(rules: PageFilterRulesJson): PageFilterRulesJson | null {
  if (!rules.categories.includes('refinance') || rules.targetAmountRub !== staleRefinanceAmountRub) return null;
  return { ...rules, targetAmountRub: refinancePresetAmountRub };
}

export function planRefinancePresetUpdates(rows: readonly RefinancePageRow[]): RefinancePresetChange[] {
  return rows.flatMap((row) => {
    if (row.cluster !== 'mfo_intent') return [];
    const filterRulesJson = nextRefinanceFilterRules(row.filterRulesJson);
    return filterRulesJson ? [{ id: row.id, slug: row.slug, filterRulesJson }] : [];
  });
}

export async function runFixRefinancePresets({ execute, store, env = {}, write = () => undefined }: {
  execute: boolean;
  store: RefinancePresetStore;
  env?: { HUMAN_APPROVAL?: string };
  write?: (line: string) => void;
}): Promise<{ mode: 'dry-run' | 'execute'; planned: number; updated: number }> {
  if (execute && env.HUMAN_APPROVAL !== 'true') {
    throw new Error('Refusing to update pages.filter_rules_json: --execute requires HUMAN_APPROVAL=true.');
  }
  const planned = planRefinancePresetUpdates(await store.listIntentPages());
  write(`mode=${execute ? 'execute' : 'dry-run'}`);
  write(`planned=${planned.length}`);
  for (const change of planned) write(`${change.slug} ${staleRefinanceAmountRub} -> ${refinancePresetAmountRub}`);
  if (!execute) return { mode: 'dry-run', planned: planned.length, updated: 0 };
  const updated = planned.length === 0 ? 0 : await store.apply(planned);
  write(`updated=${updated}`);
  return { mode: 'execute', planned: planned.length, updated };
}

const stillStaleRefinance = sql.raw(
  `(filter_rules_json->'categories') @> '["refinance"]'::jsonb and (filter_rules_json->>'targetAmountRub') = '30000'`,
);

export async function postgresRefinanceStore(): Promise<RefinancePresetStore> {
  const { db } = await import('../src/db');
  const { pages } = await import('../src/db/schema');
  return {
    async listIntentPages() {
      return db.select({
        id: pages.id,
        slug: pages.slug,
        cluster: pages.cluster,
        filterRulesJson: pages.filterRulesJson,
      }).from(pages).where(eq(pages.cluster, 'mfo_intent'));
    },
    async apply(changes) {
      let updated = 0;
      await db.transaction(async (tx) => {
        for (const change of changes) {
          const rows = await tx.update(pages).set({
            filterRulesJson: change.filterRulesJson,
            updatedAt: new Date(),
          }).where(and(eq(pages.id, change.id), eq(pages.cluster, 'mfo_intent'), stillStaleRefinance))
            .returning({ id: pages.id });
          updated += rows.length;
        }
      });
      return updated;
    },
    async close() {
      await db.$client.end();
    },
  };
}

function publicError(error: unknown): string {
  const message = error instanceof Error ? error.message : 'Refinance preset update failed.';
  if (/postgres|password|database_url|:\/\//i.test(message)) return 'Refinance preset update failed.';
  return message;
}

async function main(): Promise<void> {
  const { execute } = parseFixRefinanceArgs(process.argv.slice(2));
  await import('../src/lib/load-env');
  if (execute && process.env.HUMAN_APPROVAL !== 'true') {
    throw new Error('Refusing to update pages.filter_rules_json: --execute requires HUMAN_APPROVAL=true.');
  }
  const store = await postgresRefinanceStore();
  try {
    await runFixRefinancePresets({
      execute,
      store,
      env: { HUMAN_APPROVAL: process.env.HUMAN_APPROVAL },
      write: (line) => console.log(line),
    });
  } finally {
    await store.close();
  }
}

const entry = process.argv[1] ?? '';
if (process.env.VITEST !== 'true' && import.meta.url === pathToFileURL(entry).href) {
  main().catch((error: unknown) => {
    console.error(publicError(error));
    process.exitCode = 1;
  });
}
