import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, eq, inArray } from 'drizzle-orm';
import { pages } from '@/db/schema';
import { hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { pseoPath } from '@/lib/pseo/urls';
import {
  evaluatePreviousWaveGate,
  evaluateWaveCandidates,
  WaveApprovalArtifactSchema,
  type EvaluatedWaveCandidate,
  type PreviousWaveGateEvaluation,
  type WaveApprovalArtifact,
  type WaveCandidateInput,
} from '@/lib/seo/wave-gate';

export interface PublishWaveCliArgs {
  wave: string;
  clusters: string[];
  limit: number;
  dryRun: boolean;
  execute: boolean;
  approvalFile: string | null;
  batchId: string;
}

export interface WaveManifest {
  wave: string;
  batchId: string;
  generatedAt: string;
  dryRun: boolean;
  gate: PreviousWaveGateEvaluation;
  accepted: EvaluatedWaveCandidate[];
  rejected: EvaluatedWaveCandidate[];
}

export interface WaveRollbackArtifact {
  wave: string;
  batchId: string;
  capturedAt: string;
  previousStates: Array<{ slug: string; wasPublished: boolean }>;
}

export function parsePublishWaveArgs(argv: readonly string[]): PublishWaveCliArgs {
  let wave = 'Wave_1';
  let clusters = ['mfo_intent', 'scenario', 'calculator'];
  let limit = 50;
  let execute = false;
  let approvalFile: string | null = null;
  let batchId = new Date().toISOString().slice(0, 10);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--wave') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--wave requires a wave name');
      wave = val;
      i += 1;
    } else if (arg === '--clusters') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--clusters requires a comma-separated list');
      clusters = val.split(',').map((s) => s.trim()).filter(Boolean);
      i += 1;
    } else if (arg === '--limit') {
      const val = Number(argv[i + 1]);
      if (!Number.isInteger(val) || val <= 0) throw new Error('--limit requires a positive integer');
      limit = val;
      i += 1;
    } else if (arg === '--dry-run') {
      execute = false;
    } else if (arg === '--execute') {
      execute = true;
    } else if (arg === '--approval-file') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--approval-file requires a path');
      approvalFile = val;
      i += 1;
    } else if (arg === '--batch-id') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--batch-id requires a value');
      batchId = val;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    wave,
    clusters,
    limit,
    dryRun: !execute,
    execute,
    approvalFile,
    batchId,
  };
}

export function loadAndVerifyApprovalArtifact(
  approvalFile: string | null,
  expectedWave: string,
  expectedBatchId: string,
): WaveApprovalArtifact {
  if (!approvalFile) {
    throw new Error('Refusing --execute without --approval-file <path>');
  }
  const resolved = path.resolve(process.cwd(), approvalFile);
  if (!existsSync(resolved)) {
    throw new Error(`Approval file not found: ${approvalFile}`);
  }
  const raw = JSON.parse(readFileSync(resolved, 'utf8')) as unknown;
  const parsed = WaveApprovalArtifactSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid approval artifact schema: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  }
  if (parsed.data.wave !== expectedWave || parsed.data.batchId !== expectedBatchId) {
    throw new Error(`Approval artifact mismatch: expected wave=${expectedWave}, batchId=${expectedBatchId}`);
  }
  return parsed.data;
}

export async function runPublishWave(
  argv: readonly string[] = process.argv.slice(2),
  overrides?: {
    candidates?: WaveCandidateInput[];
    publishedIntentKeys?: Set<string>;
    previousGate?: PreviousWaveGateEvaluation;
    applyDbPublish?: (slugs: string[]) => Promise<Array<{ slug: string; wasPublished: boolean }>>;
  },
) {
  loadEnvConfig(process.cwd());
  const args = parsePublishWaveArgs(argv);
  const rootDir = process.cwd();

  if (args.execute) {
    loadAndVerifyApprovalArtifact(args.approvalFile, args.wave, args.batchId);
  }

  const gate = overrides?.previousGate ?? evaluatePreviousWaveGate({
    waveName: 'T5-18',
    totalUrls: 125,
    urlsWithImpressions: 0,
    technicalBlockCount: 0,
    lowQualityCount: 0,
    unresolvedCannibalizationCount: 0,
    commercialCategoriesActiveOffers: { mfo: 1 },
    allowToolOnlyCluster: args.clusters.every((c) => c === 'scenario' || c === 'calculator'),
    organicOutboundSessions: 0,
    approvedRevenuePerSessionRub: null,
    proxyRevenuePerSessionRub: null,
  });

  if (args.execute && gate.decision !== 'GO') {
    throw new Error(`Wave Gate is ${gate.decision}; publication of ${args.wave} is blocked.`);
  }

  let candidates: WaveCandidateInput[] = overrides?.candidates ?? [];
  const publishedIntentKeys = overrides?.publishedIntentKeys ?? new Set<string>();

  if (!overrides?.candidates) {
    const seedIntents = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-mfo-intents.json'), 'utf8')) as Array<{
      slug: string;
      wave?: string;
      mainKeyword?: string;
      wsExactSum?: number;
    }>;
    const t518 = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-t5-18-pages.json'), 'utf8')) as {
      intents: Array<{ slug: string }>;
      guides: Array<{ slug: string }>;
    };
    const alreadyPublishedSlugs = new Set([
      ...t518.intents.map((i) => i.slug.replace(/^zaimy-/, '')),
      ...t518.guides.map((g) => g.slug),
    ]);
    for (const s of alreadyPublishedSlugs) publishedIntentKeys.add(s);

    candidates = seedIntents
      .filter((item) => !alreadyPublishedSlugs.has(item.slug) && args.clusters.includes('mfo_intent'))
      .slice(0, args.limit * 2)
      .map((item) => ({
        slug: `zaimy-${item.slug}`,
        canonicalPath: pseoPath('mfo_intent', item.slug),
        cluster: 'mfo_intent',
        distinctIntentKey: item.slug,
        passesUniqueness: true,
        hasValueBlock: true,
        passesEvidence: true,
        passesMetadata: true,
        passesFirewall: !isBlockedBrandText(item.slug),
        hasParentHub: true,
        htmlClickDepth: 2,
        opportunityScore: Math.min(100, Math.round(Math.log1p(item.wsExactSum ?? 0) * 5)),
        evidenceConfidence: 'matrix_only',
        hasProvenDemandOrSource: false,
      }));
  }

  const { accepted, rejected } = evaluateWaveCandidates(candidates, publishedIntentKeys);
  const selectedAccepted = accepted.slice(0, args.limit);

  const manifest: WaveManifest = {
    wave: args.wave,
    batchId: args.batchId,
    generatedAt: new Date().toISOString(),
    dryRun: args.dryRun,
    gate,
    accepted: selectedAccepted,
    rejected,
  };

  const manifestDir = path.resolve(rootDir, 'tmp/manifests');
  mkdirSync(manifestDir, { recursive: true });
  const manifestPath = path.join(manifestDir, `${args.wave}-${args.batchId}.json`);
  const rollbackPath = path.join(manifestDir, `${args.wave}-${args.batchId}.rollback.json`);

  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  let previousStates: Array<{ slug: string; wasPublished: boolean }> = [];
  if (args.execute && selectedAccepted.length > 0) {
    const slugs = selectedAccepted.map((a) => a.slug);
    if (overrides?.applyDbPublish) {
      previousStates = await overrides.applyDbPublish(slugs);
    } else if (hasDatabaseUrl()) {
      const { db } = await import('@/db');
      try {
        previousStates = await db.transaction(async (tx) => {
          const current = await tx
            .select({ slug: pages.slug, isPublished: pages.isPublished })
            .from(pages)
            .where(inArray(pages.slug, slugs));
          const toPublish = current.filter((c) => !c.isPublished).map((c) => c.slug);
          if (toPublish.length > 0) {
            await tx
              .update(pages)
              .set({ isPublished: true, updatedAt: new Date() })
              .where(and(inArray(pages.slug, toPublish), eq(pages.isPublished, false)));
          }
          return current.map((c) => ({ slug: c.slug, wasPublished: c.isPublished }));
        });
      } finally {
        await db.$client.end();
      }
    }
  } else {
    previousStates = selectedAccepted.map((a) => ({ slug: a.slug, wasPublished: false }));
  }

  const rollbackArtifact: WaveRollbackArtifact = {
    wave: args.wave,
    batchId: args.batchId,
    capturedAt: new Date().toISOString(),
    previousStates,
  };
  writeFileSync(rollbackPath, JSON.stringify(rollbackArtifact, null, 2), 'utf8');

  console.log(
    `Wave ${args.wave} (${args.dryRun ? 'dry-run' : 'execute'}): gate=${gate.decision}, accepted=${selectedAccepted.length}, rejected=${rejected.length}. Manifest: ${manifestPath}`,
  );
  return { manifest, rollbackArtifact, manifestPath, rollbackPath };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runPublishWave().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'pseo:publish failed');
    process.exitCode = 1;
  });
}
