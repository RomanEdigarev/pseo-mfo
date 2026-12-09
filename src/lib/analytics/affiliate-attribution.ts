import { canonicalPathToCluster, pageSlugToCanonicalPath, type CanonicalCluster } from './canonical-url';

const SESSION_WINDOW_MS = 30 * 60 * 1000;

export type AttributionClickInput = {
  clickId: string;
  offerId: number;
  offerSlug?: string;
  network: string;
  pageSlug: string;
  canonicalPath?: string;
  sessionId?: string | null;
  campaign?: string | null;
  status: 'clicked' | 'pending' | 'approved' | 'rejected';
  payoutRub: number;
  createdAt: Date | string;
  updatedAt?: Date | string;
};

export type AttributionPostbackInput = {
  leadId: string;
  goalId: string;
  network: string;
  clickId: string;
  status: 'pending' | 'approved' | 'paid' | 'rejected';
  payoutRub: number;
  isPaid?: boolean;
  receivedAt?: Date | string;
};

export type MetrikaSessionInput = {
  date: string;
  canonicalPath: string;
  visits: number;
};

export type AttributionConfidence = 'none' | 'low' | 'medium' | 'high';
export type TrafficScope = 'organic_only' | 'all';
export type SessionGroupingMode = 'explicit_session_id' | 'time_window_heuristic_30m';

export type AttributionBucket = {
  key: string;
  outboundClicks: number;
  uniqueOutboundSessions: number;
  metrikaVisits: number;
  outboundRate: number | null;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  approvedPerUniqueOutbound: number;
  approvedRevenueRub: number;
  paidRevenueRub: number;
  pendingRevenueRub: number;
  approvedRevenuePerSession: number | null;
  paidRevenuePerSession: number | null;
  holdDaysMedian: number | null;
  rejectionRate: number;
  epcRub: number;
  sampleSize: number;
  confidence: AttributionConfidence;
};

export type UnmatchedPostback = AttributionPostbackInput & {
  reason: 'CLICK_NOT_FOUND' | 'NETWORK_MISMATCH';
};

export type PaidCampaignSummary = {
  outboundClicks: number;
  uniqueOutboundSessions: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  approvedRevenueRub: number;
  paidRevenueRub: number;
  pendingRevenueRub: number;
  byCampaign: AttributionBucket[];
};

export type AffiliateAttributionReport = {
  trafficScope: TrafficScope;
  sessionGroupingMode: SessionGroupingMode;
  totals: AttributionBucket;
  byUrl: AttributionBucket[];
  byCluster: Record<CanonicalCluster, AttributionBucket>;
  byOffer: AttributionBucket[];
  byNetwork: AttributionBucket[];
  paidCampaignSummary: PaidCampaignSummary;
  unmatchedReconciliationQueue: UnmatchedPostback[];
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return round2(sorted[mid] ?? 0);
  return round2(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

export function classifyConfidence(sampleSize: number): AttributionConfidence {
  if (sampleSize <= 0) return 'none';
  if (sampleSize < 10) return 'low';
  if (sampleSize < 30) return 'medium';
  return 'high';
}

type MutableBucket = {
  key: string;
  outboundClicks: number;
  sessions: Set<string>;
  metrikaVisits: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
  approvedRevenueRub: number;
  paidRevenueRub: number;
  pendingRevenueRub: number;
  holdDays: number[];
};

function createMutableBucket(key: string): MutableBucket {
  return {
    key,
    outboundClicks: 0,
    sessions: new Set<string>(),
    metrikaVisits: 0,
    approvedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
    approvedRevenueRub: 0,
    paidRevenueRub: 0,
    pendingRevenueRub: 0,
    holdDays: [],
  };
}

function finalizeBucket(bucket: MutableBucket): AttributionBucket {
  const uniqueOutboundSessions = bucket.sessions.size;
  const resolvedCount = bucket.approvedCount + bucket.rejectedCount;
  const sampleSize = uniqueOutboundSessions;
  return {
    key: bucket.key,
    outboundClicks: bucket.outboundClicks,
    uniqueOutboundSessions,
    metrikaVisits: bucket.metrikaVisits,
    outboundRate: bucket.metrikaVisits > 0 ? round4(uniqueOutboundSessions / bucket.metrikaVisits) : null,
    approvedCount: bucket.approvedCount,
    pendingCount: bucket.pendingCount,
    rejectedCount: bucket.rejectedCount,
    approvedPerUniqueOutbound: uniqueOutboundSessions > 0 ? round4(bucket.approvedCount / uniqueOutboundSessions) : 0,
    approvedRevenueRub: round2(bucket.approvedRevenueRub),
    paidRevenueRub: round2(bucket.paidRevenueRub),
    pendingRevenueRub: round2(bucket.pendingRevenueRub),
    approvedRevenuePerSession: bucket.metrikaVisits > 0 ? round2(bucket.approvedRevenueRub / bucket.metrikaVisits) : null,
    paidRevenuePerSession: bucket.metrikaVisits > 0 ? round2(bucket.paidRevenueRub / bucket.metrikaVisits) : null,
    holdDaysMedian: median(bucket.holdDays),
    rejectionRate: resolvedCount > 0 ? round4(bucket.rejectedCount / resolvedCount) : 0,
    epcRub: bucket.outboundClicks > 0 ? round2(bucket.approvedRevenueRub / bucket.outboundClicks) : 0,
    sampleSize,
    confidence: classifyConfidence(sampleSize),
  };
}

type EnrichedClick = AttributionClickInput & {
  canonicalPath: string;
  date: string;
  createdAtMs: number;
  sessionKey: string;
  isPaidTraffic: boolean;
};

function assignSessionKeys(clicks: readonly AttributionClickInput[]): {
  enriched: EnrichedClick[];
  sessionGroupingMode: SessionGroupingMode;
} {
  const sorted = [...clicks]
    .map((click) => {
      const canonicalPath = click.canonicalPath ?? pageSlugToCanonicalPath(click.pageSlug);
      const createdAt = toDate(click.createdAt);
      return {
        ...click,
        canonicalPath,
        date: createdAt.toISOString().slice(0, 10),
        createdAtMs: createdAt.getTime(),
        isPaidTraffic: Boolean(click.campaign?.trim()),
      };
    })
    .sort((a, b) => a.createdAtMs - b.createdAtMs);

  let usedTimeWindow = false;
  const lastWindowByPath = new Map<string, { lastMs: number; windowIdx: number }>();

  const enriched: EnrichedClick[] = sorted.map((click) => {
    const explicitSession = click.sessionId?.trim();
    if (explicitSession) {
      return {
        ...click,
        sessionKey: `${click.date}|${click.canonicalPath}|sid:${explicitSession}`,
      };
    }

    usedTimeWindow = true;
    const scopeKey = `${click.isPaidTraffic ? `paid:${click.campaign?.trim()}` : 'organic'}|${click.canonicalPath}`;
    const prev = lastWindowByPath.get(scopeKey);
    const windowIdx = prev && click.createdAtMs - prev.lastMs <= SESSION_WINDOW_MS ? prev.windowIdx : (prev?.windowIdx ?? 0) + 1;
    lastWindowByPath.set(scopeKey, { lastMs: click.createdAtMs, windowIdx });

    return {
      ...click,
      sessionKey: `${scopeKey}|win:${windowIdx}`,
    };
  });

  return {
    enriched,
    sessionGroupingMode: usedTimeWindow ? 'time_window_heuristic_30m' : 'explicit_session_id',
  };
}

export function buildAffiliateAttribution(options: {
  clicks: readonly AttributionClickInput[];
  postbacks: readonly AttributionPostbackInput[];
  metrikaSessions?: readonly MetrikaSessionInput[];
  trafficScope?: TrafficScope;
}): AffiliateAttributionReport {
  const trafficScope = options.trafficScope ?? 'organic_only';
  const { enriched, sessionGroupingMode } = assignSessionKeys(options.clicks);

  const clicksById = new Map<string, EnrichedClick>();
  for (const click of enriched) {
    clicksById.set(click.clickId, click);
  }

  // Deduplicate postbacks by (network, leadId, goalId), keeping latest status.
  const latestPostbacks = new Map<string, AttributionPostbackInput>();
  for (const pb of options.postbacks) {
    const key = `${pb.network}|${pb.leadId}|${pb.goalId}`;
    latestPostbacks.set(key, pb);
  }

  const unmatchedReconciliationQueue: UnmatchedPostback[] = [];
  const conversionsByClick = new Map<string, AttributionPostbackInput[]>();

  for (const pb of latestPostbacks.values()) {
    const click = clicksById.get(pb.clickId);
    if (!click) {
      unmatchedReconciliationQueue.push({ ...pb, reason: 'CLICK_NOT_FOUND' });
      continue;
    }
    if (click.network !== pb.network) {
      unmatchedReconciliationQueue.push({ ...pb, reason: 'NETWORK_MISMATCH' });
      continue;
    }
    const list = conversionsByClick.get(pb.clickId) ?? [];
    list.push(pb);
    conversionsByClick.set(pb.clickId, list);
  }

  const totals = createMutableBucket('total');
  const byUrlMap = new Map<string, MutableBucket>();
  const byOfferMap = new Map<string, MutableBucket>();
  const byNetworkMap = new Map<string, MutableBucket>();
  const byClusterMap: Record<CanonicalCluster, MutableBucket> = {
    mfo_intent: createMutableBucket('mfo_intent'),
    bfl_city: createMutableBucket('bfl_city'),
    scenario: createMutableBucket('scenario'),
    calculator: createMutableBucket('calculator'),
    hub: createMutableBucket('hub'),
    other: createMutableBucket('other'),
  };

  const paidTotals = createMutableBucket('paid_total');
  const byCampaignMap = new Map<string, MutableBucket>();

  const getOrCreate = (map: Map<string, MutableBucket>, key: string) => {
    let bucket = map.get(key);
    if (!bucket) {
      bucket = createMutableBucket(key);
      map.set(key, bucket);
    }
    return bucket;
  };

  // Attach Metrika visits per URL and cluster
  for (const session of options.metrikaSessions ?? []) {
    totals.metrikaVisits += session.visits;
    getOrCreate(byUrlMap, session.canonicalPath).metrikaVisits += session.visits;
    const cluster = canonicalPathToCluster(session.canonicalPath);
    byClusterMap[cluster].metrikaVisits += session.visits;
  }

  for (const click of enriched) {
    const pbs = conversionsByClick.get(click.clickId) ?? [];
    const clickCreatedAt = toDate(click.createdAt);

    if (click.isPaidTraffic) {
      const campaignKey = click.campaign?.trim() || 'unknown';
      const campaignBucket = getOrCreate(byCampaignMap, campaignKey);
      for (const bucket of [paidTotals, campaignBucket]) {
        bucket.outboundClicks += 1;
        bucket.sessions.add(click.sessionKey);
      }
      for (const pb of pbs) {
        const receivedAt = pb.receivedAt ? toDate(pb.receivedAt) : click.updatedAt ? toDate(click.updatedAt) : null;
        const holdDays = receivedAt && receivedAt.getTime() >= clickCreatedAt.getTime()
          ? (receivedAt.getTime() - clickCreatedAt.getTime()) / 86_400_000
          : null;
        for (const bucket of [paidTotals, campaignBucket]) {
          if (pb.status === 'pending') {
            bucket.pendingCount += 1;
            bucket.pendingRevenueRub += pb.payoutRub;
          } else if (pb.status === 'approved' || pb.status === 'paid') {
            bucket.approvedCount += 1;
            bucket.approvedRevenueRub += pb.payoutRub;
            if (pb.status === 'paid' || pb.isPaid) bucket.paidRevenueRub += pb.payoutRub;
            if (holdDays !== null) bucket.holdDays.push(holdDays);
          } else if (pb.status === 'rejected') {
            bucket.rejectedCount += 1;
            if (holdDays !== null) bucket.holdDays.push(holdDays);
          }
        }
      }
      if (trafficScope === 'organic_only') continue;
    }

    const cluster = canonicalPathToCluster(click.canonicalPath);
    const offerKey = click.offerSlug ? `${click.offerId}:${click.offerSlug}` : String(click.offerId);
    const buckets = [
      totals,
      getOrCreate(byUrlMap, click.canonicalPath),
      byClusterMap[cluster],
      getOrCreate(byOfferMap, offerKey),
      getOrCreate(byNetworkMap, click.network),
    ];

    for (const bucket of buckets) {
      bucket.outboundClicks += 1;
      bucket.sessions.add(click.sessionKey);
    }

    for (const pb of pbs) {
      const receivedAt = pb.receivedAt ? toDate(pb.receivedAt) : click.updatedAt ? toDate(click.updatedAt) : null;
      const holdDays = receivedAt && receivedAt.getTime() >= clickCreatedAt.getTime()
        ? (receivedAt.getTime() - clickCreatedAt.getTime()) / 86_400_000
        : null;

      for (const bucket of buckets) {
        if (pb.status === 'pending') {
          bucket.pendingCount += 1;
          bucket.pendingRevenueRub += pb.payoutRub;
        } else if (pb.status === 'approved' || pb.status === 'paid') {
          bucket.approvedCount += 1;
          bucket.approvedRevenueRub += pb.payoutRub;
          if (pb.status === 'paid' || pb.isPaid) {
            bucket.paidRevenueRub += pb.payoutRub;
          }
          if (holdDays !== null) bucket.holdDays.push(holdDays);
        } else if (pb.status === 'rejected') {
          bucket.rejectedCount += 1;
          if (holdDays !== null) bucket.holdDays.push(holdDays);
        }
      }
    }
  }

  const finalizedPaidTotals = finalizeBucket(paidTotals);

  return {
    trafficScope,
    sessionGroupingMode,
    totals: finalizeBucket(totals),
    byUrl: [...byUrlMap.values()].map(finalizeBucket).sort((a, b) => b.outboundClicks - a.outboundClicks),
    byCluster: {
      mfo_intent: finalizeBucket(byClusterMap.mfo_intent),
      bfl_city: finalizeBucket(byClusterMap.bfl_city),
      scenario: finalizeBucket(byClusterMap.scenario),
      calculator: finalizeBucket(byClusterMap.calculator),
      hub: finalizeBucket(byClusterMap.hub),
      other: finalizeBucket(byClusterMap.other),
    },
    byOffer: [...byOfferMap.values()].map(finalizeBucket).sort((a, b) => b.approvedRevenueRub - a.approvedRevenueRub),
    byNetwork: [...byNetworkMap.values()].map(finalizeBucket).sort((a, b) => b.outboundClicks - a.outboundClicks),
    paidCampaignSummary: {
      outboundClicks: finalizedPaidTotals.outboundClicks,
      uniqueOutboundSessions: finalizedPaidTotals.uniqueOutboundSessions,
      approvedCount: finalizedPaidTotals.approvedCount,
      pendingCount: finalizedPaidTotals.pendingCount,
      rejectedCount: finalizedPaidTotals.rejectedCount,
      approvedRevenueRub: finalizedPaidTotals.approvedRevenueRub,
      paidRevenueRub: finalizedPaidTotals.paidRevenueRub,
      pendingRevenueRub: finalizedPaidTotals.pendingRevenueRub,
      byCampaign: [...byCampaignMap.values()].map(finalizeBucket).sort((a, b) => b.outboundClicks - a.outboundClicks),
    },
    unmatchedReconciliationQueue,
  };
}
