import { pathToFileURL } from 'node:url';
import { and, eq, sql } from 'drizzle-orm';
import type { PageFilterRulesJson, PseoPageContentJson } from '../src/db/schema';
import { estimateNewStandardMfoRepayment } from '../src/lib/finance/mfo-cap';

export const staleRefinanceAmountRub = 30_000;
export const refinancePresetAmountRub = 150_000;

type CostExample = {
  amountRub: number;
  termDays: number;
  zeroPercentReturnRub: number;
  standardRateReturnRub: number;
  legalMaxCapTotalRub: number;
};

export type RefinancePageRow = {
  id: number;
  slug: string;
  cluster: string;
  filterRulesJson: PageFilterRulesJson;
  contentJson?: PseoPageContentJson;
};

export type RefinancePresetChange = {
  id: number;
  slug: string;
  filterRulesJson: PageFilterRulesJson;
  contentJson?: PseoPageContentJson;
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

function isCostExample(value: unknown): value is CostExample {
  if (!value || typeof value !== 'object') return false;
  const example = value as Record<string, unknown>;
  return [example.amountRub, example.termDays, example.zeroPercentReturnRub, example.standardRateReturnRub, example.legalMaxCapTotalRub]
    .every((item) => typeof item === 'number' && Number.isFinite(item));
}

function formatGrouped(amount: number): string {
  return Math.trunc(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function amountForms(amount: number): string[] {
  const grouped = formatGrouped(amount);
  return [...new Set([grouped, grouped.replaceAll(' ', '\u00a0'), grouped.replaceAll(' ', '\u202f')])];
}

function mapCopy(value: unknown, replace: (text: string) => string): unknown {
  if (typeof value === 'string') return replace(value);
  if (Array.isArray(value)) return value.map((item) => mapCopy(item, replace));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [
    key,
    key === 'costExample' ? child : mapCopy(child, replace),
  ]));
}

export function refinanceCostExample(amountRub: number, termDays: number): CostExample {
  const { estimatedReturnRub, legalMaxCapTotalRub } = estimateNewStandardMfoRepayment(amountRub, termDays);
  return {
    amountRub,
    termDays,
    zeroPercentReturnRub: amountRub,
    standardRateReturnRub: estimatedReturnRub,
    legalMaxCapTotalRub,
  };
}

export function alignRefinanceRecord(row: Pick<RefinancePageRow, 'cluster' | 'filterRulesJson' | 'contentJson'>):
  Pick<RefinancePresetChange, 'filterRulesJson' | 'contentJson'> | null {
  if (row.cluster !== 'mfo_intent' || !row.filterRulesJson.categories.includes('refinance')) return null;
  const termDays = row.filterRulesJson.targetTermDays;
  const content = row.contentJson;
  const example = content && typeof content === 'object' && 'costExample' in content ? content.costExample : undefined;
  const staleFilter = row.filterRulesJson.targetAmountRub === staleRefinanceAmountRub;
  const staleExample = isCostExample(example) && example.amountRub === staleRefinanceAmountRub && example.termDays === termDays;
  if (!staleFilter && !staleExample) return null;
  const filterRulesJson = { ...row.filterRulesJson, targetAmountRub: refinancePresetAmountRub };
  if (!staleExample || !isCostExample(example) || termDays === undefined || !content || typeof content !== 'object') {
    return staleFilter ? { filterRulesJson } : null;
  }
  const nextExample = refinanceCostExample(refinancePresetAmountRub, termDays);
  const pairs = [
    [example.standardRateReturnRub, nextExample.standardRateReturnRub],
    [example.legalMaxCapTotalRub, nextExample.legalMaxCapTotalRub],
    [example.amountRub, nextExample.amountRub],
  ] as const;
  const rewritten = mapCopy(structuredClone(content), (text) => pairs.reduce((current, [from, to]) => (
    amountForms(from).reduce((updated, form) => updated.replaceAll(form, formatGrouped(to)), current)
  ), text));
  if (!rewritten || typeof rewritten !== 'object' || Array.isArray(rewritten)) return { filterRulesJson };
  return {
    filterRulesJson,
    contentJson: { ...rewritten, costExample: nextExample } as PseoPageContentJson,
  };
}

export function planRefinancePresetUpdates(rows: readonly RefinancePageRow[]): RefinancePresetChange[] {
  return rows.flatMap((row) => {
    const aligned = alignRefinanceRecord(row);
    return aligned ? [{ id: row.id, slug: row.slug, ...aligned }] : [];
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
  for (const change of planned) {
    write(`${change.slug} ${staleRefinanceAmountRub} -> ${refinancePresetAmountRub}${change.contentJson ? ' content' : ''}`);
  }
  if (!execute) return { mode: 'dry-run', planned: planned.length, updated: 0 };
  const updated = planned.length === 0 ? 0 : await store.apply(planned);
  write(`updated=${updated}`);
  return { mode: 'execute', planned: planned.length, updated };
}

const stillStaleRefinance = sql.raw(
  `(filter_rules_json->'categories') @> '["refinance"]'::jsonb and ((filter_rules_json->>'targetAmountRub') = '30000' or (content_json->'costExample'->>'amountRub') = '30000')`,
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
        contentJson: pages.contentJson,
      }).from(pages).where(eq(pages.cluster, 'mfo_intent'));
    },
    async apply(changes) {
      let updated = 0;
      await db.transaction(async (tx) => {
        for (const change of changes) {
          const rows = await tx.update(pages).set({
            filterRulesJson: change.filterRulesJson,
            ...(change.contentJson ? { contentJson: change.contentJson } : {}),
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
