import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnvConfig } from '@next/env';
import { and, eq, gte } from 'drizzle-orm';
import { newsArticles, offers, seoSearchDaily } from '@/db/schema';
import { getOfferPartners, hasDatabaseUrl } from '@/lib/env';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { isEvidenceExpired, LEGAL_EVIDENCE_REGISTRY, type EvidenceFact } from '@/lib/content/evidence';

export type RefreshTrigger =
  | 'STALE_TERMS'
  | 'BROKEN_TERMS_URL'
  | 'TRAFFIC_DECAY'
  | 'UNCOVERED_QUERY'
  | 'LAW_UPDATE_NEWS';

export interface FreshnessLawNewsInput {
  slug: string;
  h1: string;
  publishedAt: string;
  evidenceFactIds: readonly string[];
  stream?: string;
  category?: string;
}

export function isLawUpdateNewsEligible(
  article: Pick<FreshnessLawNewsInput, 'stream' | 'category'>,
): boolean {
  if (article.category !== undefined && article.category !== 'zakony') return false;
  if (article.stream !== undefined && article.stream !== 'official_feed') return false;
  return true;
}

export interface RefreshQueueItem {
  target: string;
  trigger: RefreshTrigger;
  detail: string;
  requiresHumanApproval: boolean;
}

export interface FreshnessOfferInput {
  slug: string;
  termsVerifiedAt: string | null;
  officialTermsUrl: string | null;
}

export interface FreshnessTrafficInput {
  canonicalPath: string;
  curr28dImpressions: number;
  prev28dImpressions: number;
}

export interface FreshnessQueryInput {
  canonicalPath: string;
  query: string;
  impressions: number;
  coveredInFaqOrH1: boolean;
}

export interface FreshnessEvaluationResult {
  generatedAt: string;
  stateHash: string;
  diffCount: number;
  lastmodChanged: boolean;
  requiresHumanApproval: boolean;
  items: RefreshQueueItem[];
  urlChecks: Array<{ slug: string; url: string; status: number | 'timeout' | 'error' }>;
}

export function evaluateRefreshQueue(input: {
  evidenceFacts?: readonly EvidenceFact[];
  offers: readonly FreshnessOfferInput[];
  urlCheckResults?: ReadonlyMap<string, number | 'timeout' | 'error'>;
  trafficComparisons?: readonly FreshnessTrafficInput[];
  uncoveredQueries?: readonly FreshnessQueryInput[];
  lawUpdateNews?: readonly FreshnessLawNewsInput[];
  previousStateHash?: string | null;
  now?: Date;
}): FreshnessEvaluationResult {
  const now = input.now ?? new Date();
  const facts = input.evidenceFacts ?? LEGAL_EVIDENCE_REGISTRY;
  const items: RefreshQueueItem[] = [];

  for (const fact of facts) {
    if (isEvidenceExpired(fact, now)) {
      items.push({
        target: `evidence:${fact.id}`,
        trigger: 'STALE_TERMS',
        detail: `Fact ${fact.id} expired (retrievedAt=${fact.retrievedAt}, ttlDays=${fact.ttlDays})`,
        requiresHumanApproval: true,
      });
    }
  }

  for (const offer of input.offers) {
    if (!offer.termsVerifiedAt) {
      items.push({
        target: `offer:${offer.slug}`,
        trigger: 'STALE_TERMS',
        detail: 'Missing termsVerifiedAt',
        requiresHumanApproval: true,
      });
    } else {
      const verifiedMs = new Date(offer.termsVerifiedAt).getTime();
      const ageDays = (now.getTime() - verifiedMs) / 86_400_000;
      if (Number.isNaN(verifiedMs) || ageDays > 30) {
        items.push({
          target: `offer:${offer.slug}`,
          trigger: 'STALE_TERMS',
          detail: `termsVerifiedAt is ${Math.floor(ageDays)} days old (> 30 days)`,
          requiresHumanApproval: true,
        });
      }
    }

    const urlStatus = input.urlCheckResults?.get(offer.slug);
    if (urlStatus !== undefined && (urlStatus === 'timeout' || urlStatus === 'error' || urlStatus >= 400)) {
      items.push({
        target: `offer:${offer.slug}`,
        trigger: 'BROKEN_TERMS_URL',
        detail: `officialTermsUrl ${offer.officialTermsUrl ?? ''} returned ${urlStatus}`,
        requiresHumanApproval: true,
      });
    }
  }

  for (const t of input.trafficComparisons ?? []) {
    if (t.prev28dImpressions >= 20) {
      const dropRatio = (t.prev28dImpressions - t.curr28dImpressions) / t.prev28dImpressions;
      if (dropRatio >= 0.3) {
        items.push({
          target: t.canonicalPath,
          trigger: 'TRAFFIC_DECAY',
          detail: `Impressions dropped ${(dropRatio * 100).toFixed(1)}% (${t.prev28dImpressions} -> ${t.curr28dImpressions})`,
          requiresHumanApproval: false,
        });
      }
    }
  }

  for (const q of input.uncoveredQueries ?? []) {
    if (q.impressions >= 50 && !q.coveredInFaqOrH1) {
      items.push({
        target: q.canonicalPath,
        trigger: 'UNCOVERED_QUERY',
        detail: `High-frequency query "${q.query}" (${q.impressions} impr) not covered in FAQ/H1`,
        requiresHumanApproval: false,
      });
    }
  }

  for (const article of input.lawUpdateNews ?? []) {
    if (!isLawUpdateNewsEligible(article)) continue;
    for (const factId of article.evidenceFactIds) {
      items.push({
        target: `evidence:${factId}`,
        trigger: 'LAW_UPDATE_NEWS',
        detail: `Published news /novosti/${article.slug} (${article.publishedAt.slice(0, 10)}) references ${factId}: "${article.h1}"`,
        requiresHumanApproval: true,
      });
    }
  }

  items.sort((a, b) => a.target.localeCompare(b.target) || a.trigger.localeCompare(b.trigger));
  const stateHash = createHash('sha256').update(JSON.stringify(items)).digest('hex');
  const diffCount = input.previousStateHash && input.previousStateHash === stateHash ? 0 : items.length;
  const lastmodChanged = diffCount > 0 && items.some((i) => !i.requiresHumanApproval);

  const urlChecks = [...(input.urlCheckResults?.entries() ?? [])].map(([slug, status]) => ({
    slug,
    url: input.offers.find((o) => o.slug === slug)?.officialTermsUrl ?? '',
    status,
  }));

  return {
    generatedAt: now.toISOString(),
    stateHash,
    diffCount,
    lastmodChanged,
    requiresHumanApproval: items.some((i) => i.requiresHumanApproval),
    items,
    urlChecks,
  };
}

export function parseFreshnessArgs(argv: readonly string[]): {
  dryRun: boolean;
  checkUrls: boolean;
  out: string;
} {
  let dryRun = true;
  let checkUrls = false;
  let out = 'tmp/freshness-report.md';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--check-urls') {
      checkUrls = true;
    } else if (arg === '--out') {
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error('--out requires a file path');
      out = val;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { dryRun, checkUrls, out };
}

export async function runCheckFreshness(argv: readonly string[] = process.argv.slice(2)) {
  loadEnvConfig(process.cwd());
  const args = parseFreshnessArgs(argv);
  const offersInput: FreshnessOfferInput[] = [];
  const trafficComparisons: FreshnessTrafficInput[] = [];
  const lawUpdateNews: FreshnessLawNewsInput[] = [];

  if (hasDatabaseUrl()) {
    const { db } = await import('@/db');
    try {
      const partners = getOfferPartners();
      const activeOffers = await db.select().from(offers).where(eq(offers.isActive, true));
      for (const o of activeOffers) {
        if (isBlockedBrandText(o.slug)) continue;
        const partner = partners.get(o.slug);
        offersInput.push({
          slug: o.slug,
          termsVerifiedAt: o.termsVerifiedAt ?? null,
          officialTermsUrl: partner?.officialTermsUrl ?? null,
        });
      }

      const now = new Date();
      const d56 = new Date(now);
      d56.setUTCDate(d56.getUTCDate() - 56);
      const d28 = new Date(now);
      d28.setUTCDate(d28.getUTCDate() - 28);
      const d28Str = d28.toISOString().slice(0, 10);

      const rows = await db
        .select()
        .from(seoSearchDaily)
        .where(gte(seoSearchDaily.date, d56.toISOString().slice(0, 10)));

      const byPath = new Map<string, { curr: number; prev: number }>();
      for (const r of rows) {
        if (r.query !== null) continue;
        const entry = byPath.get(r.canonicalPath) ?? { curr: 0, prev: 0 };
        if (r.date >= d28Str) entry.curr += r.impressions;
        else entry.prev += r.impressions;
        byPath.set(r.canonicalPath, entry);
      }
      for (const [canonicalPath, stats] of byPath.entries()) {
        trafficComparisons.push({
          canonicalPath,
          curr28dImpressions: stats.curr,
          prev28dImpressions: stats.prev,
        });
      }

      try {
        const d14 = new Date(now);
        d14.setUTCDate(d14.getUTCDate() - 14);
        const recentNews = await db
          .select({
            slug: newsArticles.slug,
            h1: newsArticles.h1,
            stream: newsArticles.stream,
            category: newsArticles.category,
            publishedAt: newsArticles.publishedAt,
            evidenceFactIds: newsArticles.evidenceFactIds,
          })
          .from(newsArticles)
          .where(and(eq(newsArticles.status, 'published'), gte(newsArticles.publishedAt, d14)));
        for (const item of recentNews) {
          if (item.evidenceFactIds.length > 0 && item.publishedAt && isLawUpdateNewsEligible(item)) {
            lawUpdateNews.push({
              slug: item.slug,
              h1: item.h1,
              stream: item.stream,
              category: item.category,
              publishedAt: item.publishedAt.toISOString(),
              evidenceFactIds: item.evidenceFactIds,
            });
          }
        }
      } catch {
        // news_articles table may not exist before migration 0013
      }
    } finally {
      await db.$client.end();
    }
  }

  const urlCheckResults = new Map<string, number | 'timeout' | 'error'>();
  if (args.checkUrls) {
    const requestHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/pdf,*/*',
    };
    for (const offer of offersInput) {
      if (!offer.officialTermsUrl) continue;
      let status: number | 'timeout' | 'error' = 'error';
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          let res: Response | null = null;
          let headFailed = false;
          try {
            res = await fetch(offer.officialTermsUrl, {
              method: 'HEAD',
              headers: requestHeaders,
              redirect: 'follow',
              signal: AbortSignal.timeout(8_000),
            });
          } catch {
            headFailed = true;
          }
          if (headFailed || !res || res.status === 403 || res.status === 404 || res.status === 405) {
            res = await fetch(offer.officialTermsUrl, {
              method: 'GET',
              headers: requestHeaders,
              redirect: 'follow',
              signal: AbortSignal.timeout(10_000),
            });
          }
          status = res.status;
          if (status !== 429 && status < 500) break;
        } catch (err) {
          const msg = err instanceof Error ? err.name : '';
          status = msg === 'TimeoutError' ? 'timeout' : 'error';
        }
        await new Promise((r) => setTimeout(r, 200 + Math.floor(Math.random() * 150)));
      }
      urlCheckResults.set(offer.slug, status);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  const outPath = path.resolve(process.cwd(), args.out);
  const jsonOutPath = /\.md$/i.test(outPath) ? outPath.replace(/\.md$/i, '.json') : `${outPath}.json`;
  let previousStateHash: string | null = null;
  if (existsSync(jsonOutPath)) {
    try {
      const prev = JSON.parse(readFileSync(jsonOutPath, 'utf8')) as { stateHash?: unknown };
      if (typeof prev.stateHash === 'string') previousStateHash = prev.stateHash;
    } catch {
      // Ignore malformed previous report
    }
  }

  const result = evaluateRefreshQueue({
    offers: offersInput,
    urlCheckResults,
    trafficComparisons,
    lawUpdateNews,
    previousStateHash,
  });

  const md = [
    '# SEO Freshness & Decay Report',
    '',
    `- **Mode:** ${args.dryRun ? 'dry-run' : 'live'}`,
    `- **Items in Refresh Queue:** ${result.items.length}`,
    `- **Diff Count:** ${result.diffCount}`,
    `- **Requires Human Approval:** ${result.requiresHumanApproval}`,
    `- **State Hash:** \`${result.stateHash}\``,
    '',
    '| Target | Trigger | Human Approval | Detail |',
    '| --- | --- | --- | --- |',
    ...result.items.map((i) => `| ${i.target} | ${i.trigger} | ${i.requiresHumanApproval} | ${i.detail} |`),
    '',
  ].join('\n');

  mkdirSync(path.dirname(outPath), { recursive: true });
  writeFileSync(outPath, md, 'utf8');
  writeFileSync(jsonOutPath, JSON.stringify(result, null, 2), 'utf8');

  console.log(`Freshness check complete: ${result.items.length} items queued. Report written to ${args.out}`);
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runCheckFreshness().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : 'seo:check-freshness failed');
    process.exitCode = 1;
  });
}
