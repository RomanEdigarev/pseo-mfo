import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAffiliateAttribution } from '@/lib/analytics/affiliate-attribution';
import { runPublishWave } from '../../../../scripts/publish-wave';
import {
  buildWave1DecisionFlag,
  buildWeeklyExecutiveReport,
  computeAlignedWindowTotals,
  evaluateIndexQualityFlags,
  formatWeeklyExecutiveMarkdown,
  parseLastAliceAiEntry,
} from '../../../../scripts/seo/weekly-report';
import { evaluatePreviousWaveGate, evaluateWaveCandidates } from '../wave-gate';

describe('SEO-09 Wave Gate, publish-wave, and Weekly Report', () => {
  const approvalPath = path.resolve(process.cwd(), 'tmp/test-wave-approval.json');
  const manifestPath = path.resolve(process.cwd(), 'tmp/manifests/Wave_Test-2026-12-09.json');
  const rollbackPath = path.resolve(process.cwd(), 'tmp/manifests/Wave_Test-2026-12-09.rollback.json');

  afterEach(() => {
    for (const f of [approvalPath, manifestPath, rollbackPath]) {
      if (existsSync(f)) rmSync(f);
    }
  });

  it('sets HOLD when LOW_QUALITY_SIGNAL >= 5% and marks proxy revenue with INSUFFICIENT_SAMPLE_ESTIMATE', () => {
    const gate = evaluatePreviousWaveGate({
      waveName: 'T5-18',
      totalUrls: 100,
      urlsWithImpressions: 80,
      technicalBlockCount: 1,
      lowQualityCount: 5, // 5% >= 0.05
      unresolvedCannibalizationCount: 0,
      commercialCategoriesActiveOffers: { mfo: 3 },
      organicOutboundSessions: 12, // < 30
      approvedRevenuePerSessionRub: null,
      proxyRevenuePerSessionRub: 18.5,
    });

    expect(gate.decision).toBe('HOLD');
    expect(gate.revenueSignal.status).toBe('INSUFFICIENT_SAMPLE_ESTIMATE');
    expect(gate.revenueSignal.valueRub).toBe(18.5);
  });

  it('rejects matrix_only candidate without proven demand and blocks duplicate intent', () => {
    const { accepted, rejected } = evaluateWaveCandidates(
      [
        {
          slug: 'zaimy-good',
          canonicalPath: '/zaimy/good',
          cluster: 'mfo_intent',
          distinctIntentKey: 'good-intent',
          passesUniqueness: true,
          hasValueBlock: true,
          passesEvidence: true,
          passesMetadata: true,
          passesFirewall: true,
          hasParentHub: true,
          htmlClickDepth: 2,
          opportunityScore: 60,
          evidenceConfidence: 'search_verified',
          hasProvenDemandOrSource: true,
        },
        {
          slug: 'zaimy-matrix',
          canonicalPath: '/zaimy/matrix',
          cluster: 'mfo_intent',
          distinctIntentKey: 'matrix-intent',
          passesUniqueness: true,
          hasValueBlock: true,
          passesEvidence: true,
          passesMetadata: true,
          passesFirewall: true,
          hasParentHub: true,
          htmlClickDepth: 2,
          opportunityScore: 50,
          evidenceConfidence: 'matrix_only',
          hasProvenDemandOrSource: false,
        },
        {
          slug: 'zaimy-dup',
          canonicalPath: '/zaimy/dup',
          cluster: 'mfo_intent',
          distinctIntentKey: 'existing-intent',
          passesUniqueness: true,
          hasValueBlock: true,
          passesEvidence: true,
          passesMetadata: true,
          passesFirewall: true,
          hasParentHub: true,
          htmlClickDepth: 2,
          opportunityScore: 70,
          evidenceConfidence: 'search_verified',
          hasProvenDemandOrSource: true,
        },
      ],
      new Set(['existing-intent']),
    );

    expect(accepted.map((a) => a.slug)).toEqual(['zaimy-good']);
    expect(rejected).toHaveLength(2);
    expect(rejected.find((r) => r.slug === 'zaimy-matrix')?.rejectReasons[0]).toContain('UNPROVEN_MATRIX_CANDIDATE');
    expect(rejected.find((r) => r.slug === 'zaimy-dup')?.rejectReasons[0]).toContain('DUPLICATE_INTENT_CLUSTER');
  });

  it('throws on --execute without --approval-file and writes rollback artifact when approved', async () => {
    await expect(runPublishWave(['--wave', 'Wave_Test', '--execute'])).rejects.toThrow(/--approval-file/);

    mkdirSync(path.dirname(approvalPath), { recursive: true });
    writeFileSync(
      approvalPath,
      JSON.stringify({
        wave: 'Wave_Test',
        batchId: '2026-12-09',
        approvedBy: 'owner',
        approvedAt: '2026-12-09T20:00:00.000Z',
      }),
    );

    let publishedOnce = false;
    const goGate = evaluatePreviousWaveGate({
      waveName: 'T5-18',
      totalUrls: 100,
      urlsWithImpressions: 85,
      technicalBlockCount: 0,
      lowQualityCount: 0,
      unresolvedCannibalizationCount: 0,
      commercialCategoriesActiveOffers: { mfo: 2 },
      organicOutboundSessions: 40,
      approvedRevenuePerSessionRub: 25,
      proxyRevenuePerSessionRub: null,
    });

    const candidate = {
      slug: 'zaimy-new-wave',
      canonicalPath: '/zaimy/new-wave',
      cluster: 'mfo_intent',
      distinctIntentKey: 'new-wave',
      passesUniqueness: true,
      hasValueBlock: true,
      passesEvidence: true,
      passesMetadata: true,
      passesFirewall: true,
      hasParentHub: true,
      htmlClickDepth: 2,
      opportunityScore: 80,
      evidenceConfidence: 'search_verified' as const,
      hasProvenDemandOrSource: true,
    };

    const res1 = await runPublishWave(
      ['--wave', 'Wave_Test', '--batch-id', '2026-12-09', '--execute', '--approval-file', approvalPath],
      {
        candidates: [candidate],
        publishedIntentKeys: new Set(),
        previousGate: goGate,
        applyDbPublish: async (slugs) => {
          const prev = slugs.map((slug) => ({ slug, wasPublished: publishedOnce }));
          publishedOnce = true;
          return prev;
        },
      },
    );

    expect(res1.manifest.accepted).toHaveLength(1);
    expect(res1.rollbackArtifact?.previousStates).toEqual([{ slug: 'zaimy-new-wave', wasPublished: false }]);
    expect(existsSync(manifestPath)).toBe(true);
    expect(existsSync(rollbackPath)).toBe(true);

    // Repeat run with same wave & batchId must NOT overwrite original rollback artifact
    const res2 = await runPublishWave(
      ['--wave', 'Wave_Test', '--batch-id', '2026-12-09', '--execute', '--approval-file', approvalPath],
      {
        candidates: [candidate],
        publishedIntentKeys: new Set(),
        previousGate: goGate,
        applyDbPublish: async (slugs) => slugs.map((slug) => ({ slug, wasPublished: true })),
      },
    );
    expect(res2.rollbackArtifact?.previousStates).toEqual([{ slug: 'zaimy-new-wave', wasPublished: false }]);

    // HOLD gate must block --execute even with valid approval file
    const holdGate = evaluatePreviousWaveGate({
      waveName: 'T5-18',
      totalUrls: 100,
      urlsWithImpressions: 50,
      technicalBlockCount: 0,
      lowQualityCount: 0,
      unresolvedCannibalizationCount: 0,
      commercialCategoriesActiveOffers: { mfo: 2 },
      organicOutboundSessions: 40,
      approvedRevenuePerSessionRub: 25,
      proxyRevenuePerSessionRub: null,
    });
    await expect(
      runPublishWave(
        ['--wave', 'Wave_Test', '--batch-id', '2026-12-09', '--execute', '--approval-file', approvalPath],
        { candidates: [candidate], publishedIntentKeys: new Set(), previousGate: holdGate },
      ),
    ).rejects.toThrow(/Wave Gate is HOLD/);

    // Dry-run on real seed files excludes existing_55 baseline slugs (e.g. pod-0-procentov)
    // and classifies seed items with string sources + wsBaseSum/wsExactSum as external_export
    const dryRes = await runPublishWave(['--wave', 'Wave_1', '--batch-id', 'real-seed-check', '--dry-run', '--limit', '5']);
    expect(dryRes.manifest.rejected.some((r) => r.slug === 'zaimy-pod-0-procentov')).toBe(false);
    expect(dryRes.manifest.accepted.length).toBeGreaterThan(0);
    expect(dryRes.manifest.accepted.some((a) => a.evidenceConfidence === 'external_export')).toBe(true);

    // Invalid --gate-file schema must be rejected by Zod
    const badGatePath = path.join(path.dirname(approvalPath), 'bad-gate.json');
    writeFileSync(badGatePath, JSON.stringify({ waveName: 'T5-18', totalUrls: -5 }), 'utf8');
    await expect(
      runPublishWave(['--wave', 'Wave_BadGate', '--batch-id', '2026-12-09', '--dry-run', '--gate-file', badGatePath], {
        candidates: [candidate],
        publishedIntentKeys: new Set(),
      }),
    ).rejects.toThrow();

    // Candidate with external_export evidence and proven demand is accepted in dry-run
    const externalExportCandidate = {
      ...candidate,
      slug: 'zaimy-external-export-test',
      canonicalPath: '/zaimy/external-export-test',
      distinctIntentKey: 'external-export-test',
      evidenceConfidence: 'external_export' as const,
      hasProvenDemandOrSource: true,
    };
    const extRes = await runPublishWave(
      ['--wave', 'Wave_ExtTest', '--batch-id', '2026-12-09', '--dry-run'],
      { candidates: [externalExportCandidate], publishedIntentKeys: new Set(), previousGate: goGate },
    );
    expect(extRes.manifest.accepted.map((a) => a.slug)).toContain('zaimy-external-export-test');

    // --execute without DATABASE_URL (and without applyDbPublish override) must fail explicitly
    const noDbApprovalPath = path.join(path.dirname(approvalPath), 'approval-nodb.json');
    writeFileSync(
      noDbApprovalPath,
      JSON.stringify({
        wave: 'Wave_NoDb',
        batchId: '2026-12-09',
        approvedBy: 'owner',
        approvedAt: '2026-12-09T10:00:00Z',
      }),
      'utf8',
    );
    const prevDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      await expect(
        runPublishWave(
          ['--wave', 'Wave_NoDb', '--batch-id', '2026-12-09', '--execute', '--approval-file', noDbApprovalPath],
          { candidates: [candidate], publishedIntentKeys: new Set(), previousGate: goGate },
        ),
      ).rejects.toThrow(/DATABASE_URL is required for --execute/);
    } finally {
      if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    }
  });

  it('outputs UNKNOWN for missing API sources and excludes pending from paidRevenue in Weekly Report', () => {
    const report = buildWeeklyExecutiveReport({
      reportDate: '2026-12-09',
      acquisition: {
        gscImpressions: {
          current: 'UNKNOWN',
          prevComparablePeriod: 'UNKNOWN',
          cohort: 'all',
          sampleSize: 0,
          confidence: 'none',
          sourceFreshness: 'UNKNOWN',
        },
        gscClicks: {
          current: 'UNKNOWN',
          prevComparablePeriod: 'UNKNOWN',
          cohort: 'all',
          sampleSize: 0,
          confidence: 'none',
          sourceFreshness: 'UNKNOWN',
        },
        yandexImpressions: {
          current: 'UNKNOWN',
          prevComparablePeriod: 'UNKNOWN',
          cohort: 'all',
          sampleSize: 0,
          confidence: 'none',
          sourceFreshness: 'UNKNOWN',
        },
        yandexClicks: {
          current: 'UNKNOWN',
          prevComparablePeriod: 'UNKNOWN',
          cohort: 'all',
          sampleSize: 0,
          confidence: 'none',
          sourceFreshness: 'UNKNOWN',
        },
        metrikaOrganicVisits: {
          current: 'UNKNOWN',
          prevComparablePeriod: 'UNKNOWN',
          cohort: 'all',
          sampleSize: 0,
          confidence: 'none',
          sourceFreshness: 'UNKNOWN',
        },
      },
      indexation: {
        totalUrls: 'UNKNOWN',
        byStatus: {},
        byWave: {
          existing_55: { total: 'UNKNOWN', byStatus: {} },
          'T5-18': { total: 'UNKNOWN', byStatus: {} },
          static: { total: 'UNKNOWN', byStatus: {} },
          other: { total: 'UNKNOWN', byStatus: {} },
        },
        sourceFreshness: 'UNKNOWN',
      },
      emptyShowcases: { emptyCount: 'UNKNOWN', brokenTermsUrls: 'UNKNOWN', staleVerifiedOffers: 'UNKNOWN' },
      contentQuality: { refreshQueueCount: 'UNKNOWN', triggers: {} },
      cannibalizationAlerts: [],
      affiliateRevenue: {
        attribution: buildAffiliateAttribution({
          clicks: [
            { clickId: 'c1', offerId: 1, offerSlug: 'o1', network: 'leadgid', pageSlug: 'zaimy-na-30-dney', status: 'clicked', payoutRub: 0, createdAt: '2026-12-01T10:00:00Z' },
            { clickId: 'c2', offerId: 1, offerSlug: 'o1', network: 'leadgid', pageSlug: 'zaimy-po-sbp', status: 'clicked', payoutRub: 0, createdAt: '2026-12-02T10:00:00Z' },
          ],
          postbacks: [
            { leadId: 'l1', goalId: 'g1', network: 'leadgid', clickId: 'c1', status: 'paid', payoutRub: 2000 },
            { leadId: 'l2', goalId: 'g1', network: 'leadgid', clickId: 'c2', status: 'pending', payoutRub: 9000 },
          ],
        }),
        sourceFreshness: '2026-12-09',
      },
      topOpportunities: [],
      aliceAiLastEntry: parseLastAliceAiEntry(path.resolve(process.cwd(), 'docs/ALICE_AI_LOG.md')),
      spendLedger: { totalSpendRub: 'UNKNOWN', period: '2026-12' },
      decisionFlags: [{ flag: 'HOLD', scope: 'Wave_1', reason: 'Awaiting API', metricRef: 'gsc' }],
    });

    expect(report.acquisition.gscImpressions.current).toBe('UNKNOWN');
    expect(report.indexation.totalUrls).toBe('UNKNOWN');
    expect(report.emptyShowcases.emptyCount).toBe('UNKNOWN');
    expect(report.revenueSummary.paidRevenueRub).toBe(2000);
    expect(report.revenueSummary.pendingRevenueRub).toBe(9000);
    expect(report.aliceAiLastEntry?.tier).toBe('baseline');

    const md = formatWeeklyExecutiveMarkdown(report);
    expect(md).toContain('Paid Revenue (RUB):** 2000');
    expect(md).toContain('Pending Revenue (RUB, excluded from paid):** 9000');
  });

  it('flags HOLD Wave_1 when T5-18 impressionCoverage < 70% and GO when all gate criteria pass', () => {
    const holdFlag = buildWave1DecisionFlag({
      waveName: 'T5-18',
      totalUrls: 125,
      urlsWithImpressions: 28,
      technicalBlockCount: 0,
      lowQualityCount: 0,
      unresolvedCannibalizationCount: 0,
      commercialCategoriesActiveOffers: { mfo: 20 },
      organicOutboundSessions: 0,
      approvedRevenuePerSessionRub: null,
      proxyRevenuePerSessionRub: null,
    });
    expect(holdFlag.flag).toBe('HOLD');
    expect(holdFlag.scope).toBe('Wave_1');
    expect(holdFlag.reason).toContain('T5-18 impressionCoverage 22.4% < 70%');

    const goFlag = buildWave1DecisionFlag({
      waveName: 'T5-18',
      totalUrls: 125,
      urlsWithImpressions: 90,
      technicalBlockCount: 0,
      lowQualityCount: 0,
      unresolvedCannibalizationCount: 0,
      commercialCategoriesActiveOffers: { mfo: 20 },
      organicOutboundSessions: 35,
      approvedRevenuePerSessionRub: 25,
      proxyRevenuePerSessionRub: 25,
    });
    expect(goFlag.flag).toBe('GO');
    expect(goFlag.scope).toBe('Wave_1');
  });

  it('aligns 7-day current vs previous windows to source maxDate despite API lag', () => {
    const rows = [
      // Previous 7d window: 2026-12-16 .. 2026-12-22 (sum = 700)
      { date: '2026-12-16', impressions: 100 },
      { date: '2026-12-17', impressions: 100 },
      { date: '2026-12-18', impressions: 100 },
      { date: '2026-12-19', impressions: 100 },
      { date: '2026-12-20', impressions: 100 },
      { date: '2026-12-21', impressions: 100 },
      { date: '2026-12-22', impressions: 100 },
      // Current 7d window: 2026-12-23 .. 2026-12-29 (sum = 420)
      { date: '2026-12-23', impressions: 60 },
      { date: '2026-12-24', impressions: 60 },
      { date: '2026-12-25', impressions: 60 },
      { date: '2026-12-26', impressions: 60 },
      { date: '2026-12-27', impressions: 60 },
      { date: '2026-12-28', impressions: 60 },
      { date: '2026-12-29', impressions: 60 },
    ];

    const metric = computeAlignedWindowTotals(rows, (r) => r.impressions, 'all_published', 7);
    expect(metric.current).toBe(420);
    expect(metric.prevComparablePeriod).toBe(700);
    expect(metric.sourceFreshness).toBe('2026-12-29');
    expect(metric.currWindow).toBe('2026-12-23..2026-12-29');
    expect(metric.prevWindow).toBe('2026-12-16..2026-12-22');
    expect(metric.confidence).toBe('high');
  });

  it('prevents UNKNOWN directory URLs from diluting IndexQuality STOP threshold', () => {
    const flags = evaluateIndexQualityFlags({
      totalUrls: 269,
      byStatus: {
        HEALTHY: 116,
        LOW_QUALITY_SIGNAL: 36,
        CRAWLED_NOT_INDEXED: 25,
        DISCOVERED_NOT_CRAWLED: 1,
        UNKNOWN: 91,
      },
      byWave: {
        existing_55: { total: 30, byStatus: { LOW_QUALITY_SIGNAL: 22 } },
        'T5-18': { total: 124, byStatus: { LOW_QUALITY_SIGNAL: 13 } },
        mfo_dir: { total: 91, byStatus: { UNKNOWN: 91 } },
        static: { total: 21, byStatus: { LOW_QUALITY_SIGNAL: 1 } },
        other: { total: 3, byStatus: { CRAWLED_NOT_INDEXED: 3 } },
      },
      sourceFreshness: '2027-01-02',
    });

    // 36 / (269 - 91) = 36 / 178 = 20.2% >= 15% => STOP must remain active
    expect(flags).toHaveLength(1);
    expect(flags[0]?.flag).toBe('STOP');
    expect(flags[0]?.scope).toBe('IndexQuality');
    expect(flags[0]?.reason).toContain('20.2%');
    expect(flags[0]?.reason).toContain('36/178 evaluated');
  });
});
