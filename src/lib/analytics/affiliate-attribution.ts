import { canonicalPathToCluster, pageSlugToCanonicalPath, type CanonicalCluster } from './canonical-url';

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

export type AffiliateAttributionReport = {
  totals: AttributionBucket;
  byUrl: AttributionBucket[];
  byCluster: Record<CanonicalCluster, AttributionBucket>;
  byOffer: AttributionBucket[];
  byNetwork: AttributionBucket[];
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

export function buildAffiliateAttribution(options: {
  clicks: readonly AttributionClickInput[];
  postbacks: readonly AttributionPostbackInput[];
  metrikaSessions?: readonly MetrikaSessionInput[];
}): AffiliateAttributionReport {
  const clicksById = new Map<string, AttributionClickInput & { canonicalPath: string; date: string; sessionKey: string }>();
  for (const click of options.clicks) {
    const canonicalPath = click.canonicalPath ?? pageSlugToCanonicalPath(click.pageSlug);
    const createdAt = toDate(click.createdAt);
    const date = createdAt.toISOString().slice(0, 10);
    const sessionToken = click.sessionId?.trim() || click.campaign?.trim() || click.clickId;
    const sessionKey = `${date}|${canonicalPath}|${sessionToken}`;
    clicksById.set(click.clickId, { ...click, canonicalPath, date, sessionKey });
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

  for (const click of clicksById.values()) {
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

    const pbs = conversionsByClick.get(click.clickId) ?? [];
    const clickCreatedAt = toDate(click.createdAt);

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

  return {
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
    unmatchedReconciliationQueue,
  };
}
