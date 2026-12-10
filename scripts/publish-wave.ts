import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { pages, seoIndexSnapshots, seoSearchDaily } from '@/db/schema';
import { buildAffiliateAttribution } from '@/lib/analytics/affiliate-attribution';
import type { SearchDailyRow } from '@/lib/analytics/types';
import { loadAffiliateDataFromDb } from '@/lib/analytics/warehouse-store';
import { LEGAL_EVIDENCE_REGISTRY, verifyEvidenceChecksum } from '@/lib/content/evidence';
import { hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { calculatorPaths, clusterPaths, pseoPath } from '@/lib/pseo/urls';
import { analyzeQueryUrlGraph } from '@/lib/seo/cannibalization';
import { loadPublicOfferCatalogs } from '@/lib/seo/url-inventory';
import {
  evaluatePreviousWaveGate,
  evaluateWaveCandidates,
  WaveApprovalArtifactSchema,
  type EvaluatedWaveCandidate,
  type PreviousWaveGateEvaluation,
  type PreviousWaveMetrics,
  type WaveApprovalArtifact,
  type WaveCandidateInput,
} from '@/lib/seo/wave-gate';
import { validateMetadataBatch } from './seo/check-metadata';

export interface PublishWaveCliArgs {
  wave: string;
  clusters: string[];
  limit: number;
  dryRun: boolean;
  execute: boolean;
  approvalFile: string | null;
  gateFile: string | null;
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
  let gateFile: string | null = null;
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
    } else if (arg === '--gate-file') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--gate-file requires a path');
      gateFile = val;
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
    gateFile,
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

  const allowToolOnlyCluster = args.clusters.every((c) => c === 'scenario' || c === 'calculator');
  let gate: PreviousWaveGateEvaluation | undefined = overrides?.previousGate;
  const searchImpressionsByPath = new Map<string, number>();
  const dbPublishedSlugs = new Set<string>();
  let dbInstance: Awaited<typeof import('@/db')>['db'] | null = null;

  try {
    if (!gate && args.gateFile) {
      const rawGate = JSON.parse(readFileSync(path.resolve(rootDir, args.gateFile), 'utf8')) as unknown;
      const PreviousWaveMetricsSchema = z.object({
        waveName: z.string().min(1),
        totalUrls: z.number().int().nonnegative(),
        urlsWithImpressions: z.number().int().nonnegative(),
        technicalBlockCount: z.number().int().nonnegative(),
        lowQualityCount: z.number().int().nonnegative(),
        unresolvedCannibalizationCount: z.number().int().nonnegative(),
        commercialCategoriesActiveOffers: z.record(z.string(), z.number().int().nonnegative()),
        allowToolOnlyCluster: z.boolean().optional(),
        organicOutboundSessions: z.number().int().nonnegative(),
        approvedRevenuePerSessionRub: z.number().nonnegative().nullable(),
        proxyRevenuePerSessionRub: z.number().nonnegative().nullable(),
      });
      const gateMetrics: PreviousWaveMetrics = PreviousWaveMetricsSchema.parse(rawGate);
      gate = evaluatePreviousWaveGate(gateMetrics);
    }

    if (hasDatabaseUrl() && (!gate || !overrides?.candidates || (args.execute && !overrides?.applyDbPublish))) {
      const { db } = await import('@/db');
      dbInstance = db;

      const publishedRows = await db.select({ slug: pages.slug }).from(pages).where(eq(pages.isPublished, true));
      for (const row of publishedRows) {
        dbPublishedSlugs.add(row.slug.replace(/^(?:zaimy|bankrotstvo|scenarii|kalkulyator)-/, ''));
      }

      if (!gate) {
        const dbSearchRows = await db.select().from(seoSearchDaily);
        const searchRows: SearchDailyRow[] = dbSearchRows.map((r) => ({
          date: r.date,
          engine: r.engine === 'google' ? 'google' : 'yandex',
          canonicalPath: r.canonicalPath,
          query: r.query,
          device: r.device,
          impressions: r.impressions,
          clicks: r.clicks,
          ctr: r.ctr,
          position: r.position,
        }));
        for (const r of searchRows) {
          if (r.query === null) {
            searchImpressionsByPath.set(r.canonicalPath, (searchImpressionsByPath.get(r.canonicalPath) ?? 0) + r.impressions);
          }
        }

        const cannibalReport = analyzeQueryUrlGraph({ searchRows });
        const snapRows = await db.select().from(seoIndexSnapshots).orderBy(desc(seoIndexSnapshots.checkedAt));
        const latestSnapByPathEngine = new Map<string, typeof snapRows[number]>();
        for (const s of snapRows) {
          const key = `${s.canonicalPath}|${s.engine}`;
          if (!latestSnapByPathEngine.has(key)) {
            latestSnapByPathEngine.set(key, s);
          }
        }

        const { mfoCatalog, partnerOffers } = await loadPublicOfferCatalogs();
        const commercialCategoriesActiveOffers: Record<string, number> = {};
        if (!allowToolOnlyCluster) {
          const seedIntentCategories = new Set<string>();
          if (args.clusters.includes('mfo_intent')) {
            const seedIntentsRaw = JSON.parse(
              readFileSync(path.join(rootDir, 'src/db/seed-mfo-intents.json'), 'utf8'),
            ) as Array<{ slug: string; filterRules?: { categories?: string[] } }>;
            for (const item of seedIntentsRaw) {
              if (dbPublishedSlugs.has(item.slug)) continue;
              for (const cat of item.filterRules?.categories ?? ['mfo']) {
                if (cat === 'mfo' || cat === 'credit_card' || cat === 'refinance') {
                  seedIntentCategories.add(cat);
                }
              }
            }
          }
          if (seedIntentCategories.size === 0) seedIntentCategories.add('mfo');
          if (seedIntentCategories.has('mfo')) {
            commercialCategoriesActiveOffers.mfo = mfoCatalog.length;
          }
          if (seedIntentCategories.has('credit_card')) {
            commercialCategoriesActiveOffers.credit_card = partnerOffers.filter(
              (o) => o.category === 'credit_card',
            ).length;
          }
          if (seedIntentCategories.has('refinance')) {
            commercialCategoriesActiveOffers.refinance = partnerOffers.filter(
              (o) => o.category === 'refinance',
            ).length;
          }
        }
        const t518 = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-t5-18-pages.json'), 'utf8')) as {
          intents: Array<{ slug: string }>;
          guides: Array<{ slug: string; cluster: 'scenario' | 'calculator' }>;
        };
        const t518Paths = new Set([
          ...t518.intents.map((i) => pseoPath('mfo_intent', i.slug.replace(/^zaimy-/, ''))),
          ...t518.guides.map((g) => pseoPath(g.cluster, g.slug.replace(/^(?:scenarii|kalkulyator)-/, ''))),
        ]);
        let urlsWithImpressions = 0;
        for (const p of t518Paths) {
          if ((searchImpressionsByPath.get(p) ?? 0) > 0) urlsWithImpressions += 1;
        }

        let technicalBlockCount = 0;
        let lowQualityCount = 0;
        const countedTechPaths = new Set<string>();
        const countedLowQPaths = new Set<string>();
        for (const s of latestSnapByPathEngine.values()) {
          if (!t518Paths.has(s.canonicalPath)) continue;
          if (s.excludedReason === 'LOW_QUALITY' && !countedLowQPaths.has(s.canonicalPath)) {
            countedLowQPaths.add(s.canonicalPath);
            lowQualityCount += 1;
          }
          if ((s.excludedReason === 'HTTP_ERROR' || s.excludedReason === 'ROBOTS_TXT' || s.excludedReason === 'NO_INDEX') &&
              !countedTechPaths.has(s.canonicalPath)) {
            countedTechPaths.add(s.canonicalPath);
            technicalBlockCount += 1;
          }
        }

        const todayStr = new Date().toISOString().slice(0, 10);
        const fromDate = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
        const affiliateData = await loadAffiliateDataFromDb(fromDate, todayStr);
        const attribution = buildAffiliateAttribution(affiliateData);

        gate = evaluatePreviousWaveGate({
          waveName: 'T5-18',
          totalUrls: t518Paths.size,
          urlsWithImpressions,
          technicalBlockCount,
          lowQualityCount,
          unresolvedCannibalizationCount: cannibalReport.cannibalization.length,
          commercialCategoriesActiveOffers,
          allowToolOnlyCluster,
          organicOutboundSessions: attribution.totals.uniqueOutboundSessions,
          approvedRevenuePerSessionRub: attribution.totals.approvedRevenuePerSession,
          proxyRevenuePerSessionRub: attribution.totals.epcRub,
        });
      }
    }

    if (!gate) {
      gate = evaluatePreviousWaveGate({
        waveName: 'T5-18',
        totalUrls: 125,
        urlsWithImpressions: 0,
        technicalBlockCount: 0,
        lowQualityCount: 0,
        unresolvedCannibalizationCount: 0,
        commercialCategoriesActiveOffers: { mfo: 1 },
        allowToolOnlyCluster,
        organicOutboundSessions: 0,
        approvedRevenuePerSessionRub: null,
        proxyRevenuePerSessionRub: null,
      });
    }

    if (args.execute && gate.decision !== 'GO') {
      throw new Error(`Wave Gate is ${gate.decision}; publication of ${args.wave} is blocked.`);
    }

    let candidates: WaveCandidateInput[] = overrides?.candidates ?? [];
    const publishedIntentKeys = overrides?.publishedIntentKeys ?? new Set<string>();

    if (!overrides?.candidates) {
      const mfoBaseline = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-mfo-pages-preview.json'), 'utf8')) as Array<{
        slug: string;
        data?: { title?: string };
      }>;
      const bflBaseline = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-pages-preview.json'), 'utf8')) as Array<{
        slug: string;
        data?: { title?: string };
      }>;
      const t518 = JSON.parse(readFileSync(path.join(rootDir, 'src/db/generated-t5-18-pages.json'), 'utf8')) as {
        intents: Array<{ slug: string; data?: { title?: string } }>;
        guides: Array<{ slug: string; data?: { title?: string } }>;
      };
      const alreadyPublishedSlugs = new Set([
        ...dbPublishedSlugs,
        ...Object.values(calculatorPaths).map((p) => p.replace(/^\/kalkulyator\//, '')),
        ...mfoBaseline.map((i) => i.slug.replace(/^zaimy-/, '')),
        ...bflBaseline.map((b) => b.slug.replace(/^bankrotstvo-/, '')),
        ...t518.intents.map((i) => i.slug.replace(/^zaimy-/, '')),
        ...t518.guides.map((g) => g.slug.replace(/^(?:scenarii|kalkulyator)-/, '')),
      ]);
      for (const s of alreadyPublishedSlugs) publishedIntentKeys.add(s);

      const evidenceValid = LEGAL_EVIDENCE_REGISTRY.every(verifyEvidenceChecksum);
      const seenCandidateTitles = new Set<string>();
      for (const item of [...mfoBaseline, ...bflBaseline, ...t518.intents, ...t518.guides]) {
        const t = typeof item.data?.title === 'string' ? item.data.title.trim().toLowerCase() : '';
        if (t) seenCandidateTitles.add(t);
      }
      const candidatePool: WaveCandidateInput[] = [];

      const buildSeedCandidate = (
        cluster: 'mfo_intent' | 'scenario' | 'calculator',
        prefix: string,
        item: {
          slug: string;
          title?: string;
          wsExactSum?: number;
          wsBaseSum?: number;
          sources?: string | string[];
          demandStatus?: string;
          filterRules?: unknown;
          relatedCalculator?: string;
          featureTag?: string;
        },
      ): WaveCandidateInput => {
        const canonicalPath = pseoPath(cluster, item.slug);
        const impr = searchImpressionsByPath.get(canonicalPath) ?? 0;
        const title = (item.title ?? item.slug).trim();
        const titleLower = title.toLowerCase();
        const isUniqueTitle = !seenCandidateTitles.has(titleLower);
        seenCandidateTitles.add(titleLower);

        const hasParentHub = Boolean(clusterPaths[cluster]);
        const htmlClickDepth = hasParentHub ? 2 : 999;
        const hasValueBlock =
          cluster === 'mfo_intent'
            ? Boolean(item.filterRules)
            : cluster === 'scenario'
              ? Boolean(item.relatedCalculator)
              : Boolean(item.featureTag);

        const metaCheck = validateMetadataBatch([{
          slug: `${prefix}${item.slug}`,
          title,
          description: `${title}. Проверенные условия, расчёт параметров и ограничения законодательства РФ.`,
        }]);

        const demandScore = impr > 0 ? impr : Math.max(item.wsExactSum ?? 0, item.wsBaseSum ?? 0);
        const hasSources =
          typeof item.sources === 'string'
            ? item.sources.trim().length > 0
            : Array.isArray(item.sources) && item.sources.length > 0;
        const hasExternalSource =
          (hasSources && demandScore > 0) || item.demandStatus === 'confirmed_in_exports';

        return {
          slug: `${prefix}${item.slug}`,
          canonicalPath,
          cluster,
          distinctIntentKey: item.slug,
          passesUniqueness: isUniqueTitle,
          hasValueBlock,
          passesEvidence: evidenceValid,
          passesMetadata: metaCheck.ok,
          passesFirewall: !isBlockedBrandText(`${item.slug} ${title}`),
          hasParentHub,
          htmlClickDepth,
          opportunityScore: Math.min(100, Math.round(Math.log1p(demandScore) * 5)),
          evidenceConfidence: impr > 0 ? 'search_verified' : hasExternalSource ? 'external_export' : 'matrix_only',
          hasProvenDemandOrSource: impr > 0 || hasExternalSource,
        };
      };

      if (args.clusters.includes('mfo_intent')) {
        const seedIntents = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-mfo-intents.json'), 'utf8')) as Array<{
          slug: string;
          title?: string;
          wsExactSum?: number;
          wsBaseSum?: number;
          sources?: string | string[];
          demandStatus?: string;
          filterRules?: unknown;
        }>;
        for (const item of seedIntents) {
          if (!alreadyPublishedSlugs.has(item.slug)) {
            candidatePool.push(buildSeedCandidate('mfo_intent', 'zaimy-', item));
          }
        }
      }

      if (args.clusters.includes('scenario')) {
        const seedScenarios = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-scenarios.json'), 'utf8')) as Array<{
          slug: string;
          title?: string;
          wsExactSum?: number;
          wsBaseSum?: number;
          sources?: string | string[];
          demandStatus?: string;
          relatedCalculator?: string;
        }>;
        for (const item of seedScenarios) {
          if (!alreadyPublishedSlugs.has(item.slug)) {
            candidatePool.push(buildSeedCandidate('scenario', 'scenarii-', item));
          }
        }
      }

      if (args.clusters.includes('calculator')) {
        const seedCalculators = JSON.parse(readFileSync(path.join(rootDir, 'src/db/seed-calculators.json'), 'utf8')) as Array<{
          slug: string;
          title?: string;
          wsExactSum?: number;
          wsBaseSum?: number;
          sources?: string | string[];
          demandStatus?: string;
          featureTag?: string;
        }>;
        for (const item of seedCalculators) {
          if (!alreadyPublishedSlugs.has(item.slug)) {
            candidatePool.push(buildSeedCandidate('calculator', 'kalkulyator-', item));
          }
        }
      }

      candidates = candidatePool;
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

    if (args.execute && !overrides?.applyDbPublish && !dbInstance) {
      throw new Error('DATABASE_URL is required for --execute');
    }

    const isExistingBatch = existsSync(manifestPath) && existsSync(rollbackPath);
    if (isExistingBatch) {
      const existingManifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as typeof manifest;
      const existingRollback = JSON.parse(readFileSync(rollbackPath, 'utf8')) as WaveRollbackArtifact;
      return {
        manifest: existingManifest,
        manifestPath,
        rollbackPath,
        rollbackArtifact: existingRollback,
      };
    }

    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

    let rollbackArtifact: WaveRollbackArtifact | null = null;
    if (args.execute && selectedAccepted.length > 0) {
      const slugs = selectedAccepted.map((a) => a.slug);
      let previousStates: Array<{ slug: string; wasPublished: boolean }> = [];
      if (overrides?.applyDbPublish) {
        previousStates = await overrides.applyDbPublish(slugs);
      } else if (dbInstance) {
        previousStates = await dbInstance.transaction(async (tx) => {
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
      }

      if (existsSync(rollbackPath)) {
        rollbackArtifact = JSON.parse(readFileSync(rollbackPath, 'utf8')) as WaveRollbackArtifact;
      } else {
        rollbackArtifact = {
          wave: args.wave,
          batchId: args.batchId,
          capturedAt: new Date().toISOString(),
          previousStates,
        };
        writeFileSync(rollbackPath, JSON.stringify(rollbackArtifact, null, 2), 'utf8');
      }
    }

    console.log(
      `Wave ${args.wave} (${args.dryRun ? 'dry-run' : 'execute'}): gate=${gate.decision}, accepted=${selectedAccepted.length}, rejected=${rejected.length}. Manifest: ${manifestPath}`,
    );
    return { manifest, rollbackArtifact, manifestPath, rollbackPath };
  } finally {
    if (dbInstance) {
      await dbInstance.$client.end();
    }
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runPublishWave().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'pseo:publish failed');
    process.exitCode = 1;
  });
}
