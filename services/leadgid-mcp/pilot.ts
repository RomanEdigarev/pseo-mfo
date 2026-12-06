import { z } from 'zod';
import type { Pool } from 'pg';
import type { LeadgidPilotOffer } from '../../src/lib/env';
import { mfoPilotCampaign } from '../../src/lib/mfo/pilot-attribution';
import { rublePayout } from '../../src/lib/partner-tracking';
import { getNetworkClickId, LeadgidError, type InvoiceState, type NetworkConversion } from './client';

const localEntry = z.object({
  click_id: z.string().uuid().nullable(),
  lead_id: z.string().nullable(),
  goal_id: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'rejected']).nullable(),
  payout_rub: rublePayout.nullable(),
});

export type PilotWindow = { from: string; to: string; through: string };
export type LocalConversion = { clickId: string; leadId: string; goalId: string; status: string; payout: string };
export type LocalPilot = { clickIds: ReadonlySet<string>; conversions: LocalConversion[] };

export async function readPilot(
  database: Pick<Pool, 'query'>, slug: string, window: Pick<PilotWindow, 'from' | 'to'>,
): Promise<LocalPilot> {
  const { rows } = await database.query(
    `SELECT c.click_id, lc.lead_id, lc.goal_id, lc.status, lc.payout_rub
       FROM public.offers AS o
       LEFT JOIN public.click_logs AS c ON c.offer_id = o.id
        AND c.campaign = $1
        AND c.network = 'leadgid'
        AND c.created_at >= ($3::date::timestamp AT TIME ZONE 'Europe/Moscow')
        AND c.created_at < ((($4::date + 1)::timestamp AT TIME ZONE 'Europe/Moscow') + interval '30 minutes')
       LEFT JOIN public.leadgid_conversions AS lc ON lc.click_id = c.click_id AND lc.network = 'leadgid'
      WHERE o.slug = $2 AND o.category = 'mfo'`,
    [mfoPilotCampaign, slug, window.from, window.to],
  );
  const result = z.array(localEntry).safeParse(rows);
  if (!result.success) throw new LeadgidError('Неожиданный формат локальных данных пилота.');
  if (result.data.length === 0) throw new LeadgidError('В базе не найден оффер по настроенному slug.');

  const clickIds = new Set<string>();
  const conversions: LocalConversion[] = [];
  for (const row of result.data) {
    if (row.click_id === null) continue;
    clickIds.add(row.click_id);
    if (row.lead_id !== null && row.goal_id !== null && row.status !== null && row.payout_rub !== null) {
      conversions.push({ clickId: row.click_id, leadId: row.lead_id, goalId: row.goal_id, status: row.status, payout: row.payout_rub });
    }
  }
  return { clickIds, conversions };
}

type PilotConversion = NetworkConversion & { clickId: string };
type Discrepancy = {
  clickId: string;
  goalId: string;
  type: 'missing_postback' | 'missing_network' | 'status_mismatch' | 'payout_mismatch' |
    'ambiguous_match' | 'unclassified_paid_goal' | 'invalid_network_value';
  local?: string;
  leadgid?: string;
};

function kopecks(money: string): bigint {
  return BigInt(money.replace('.', ''));
}

function rubles(value: bigint): string {
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}

export function summarizeConversions(rows: NetworkConversion[]) {
  const seen = new Map<string, NetworkConversion>();
  const groups = new Map<string, {
    goalId: string; status: string; currency: string | null; count: number; known: bigint; missing: number;
  }>();
  for (const row of rows) {
    const { conversion_id, goal_id: goalId, status, currency, payout } = row;
    const key = `${conversion_id}/${goalId}`;
    const prior = seen.get(key);
    if (prior) {
      if (prior.status !== status || (prior.currency ?? null) !== (currency ?? null) || prior.payout !== payout) {
        throw new LeadgidError('Leadgid вернул противоречивые записи одной конверсии. Повторите запрос.');
      }
      continue;
    }
    seen.set(key, row);
    const groupKey = `${goalId}/${status}/${currency ?? ''}`;
    const group = groups.get(groupKey) ?? { goalId, status, currency: currency ?? null, count: 0, known: 0n, missing: 0 };
    group.count += 1;
    if (status === 'approved') {
      if (currency && payout !== null) group.known += kopecks(payout);
      else group.missing += 1;
    }
    groups.set(groupKey, group);
  }
  return {
    conversionCount: seen.size,
    groups: [...groups.values()].map(({ known, missing, ...group }) => ({
      ...group,
      confirmedPayout: group.status === 'approved' && missing === 0 ? rubles(known) : null,
      missingPayoutCount: missing,
    })),
  };
}

function groupByClickGoal<T extends { clickId: string }>(rows: readonly T[], goal: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = `${row.clickId}/${goal(row)}`;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function compareConversions(local: LocalConversion[], network: PilotConversion[], payoutGoals: ReadonlySet<string>) {
  const differences: Discrepancy[] = [];
  let matchedByClickAndGoal = 0;
  function compare(entry: LocalConversion, row: PilotConversion) {
    const { clickId, goalId } = entry;
    if (entry.status !== row.status) {
      differences.push({ clickId, goalId, type: 'status_mismatch', local: entry.status, leadgid: row.status });
      return;
    }
    const networkPayout = row.status === 'approved' && payoutGoals.has(goalId) ? row.payout : '0.00';
    if (networkPayout !== null && entry.payout !== networkPayout) {
      differences.push({ clickId, goalId, type: 'payout_mismatch', local: entry.payout, leadgid: networkPayout });
    }
  }

  const localGroups = groupByClickGoal(local, (row) => row.goalId);
  const networkGroups = groupByClickGoal(network, (row) => row.goal_id);
  for (const key of new Set([...localGroups.keys(), ...networkGroups.keys()])) {
    const localRows = localGroups.get(key) ?? [];
    const networkRows = new Map((networkGroups.get(key) ?? []).map((row) => [row.conversion_id, row]));
    const localUnmatched = localRows.filter((row) => {
      const exact = networkRows.get(row.leadId);
      if (!exact) return true;
      compare(row, exact);
      networkRows.delete(row.leadId);
      return false;
    });
    const networkUnmatched = [...networkRows.values()];
    const [localRow] = localUnmatched;
    const [networkRow] = networkUnmatched;
    if (localRow && networkRow) {
      if (localUnmatched.length === 1 && networkUnmatched.length === 1) {
        compare(localRow, networkRow);
        matchedByClickAndGoal += 1;
      } else {
        differences.push({
          clickId: localRow.clickId, goalId: localRow.goalId, type: 'ambiguous_match',
          local: String(localUnmatched.length), leadgid: String(networkUnmatched.length),
        });
      }
    } else {
      for (const row of localUnmatched) {
        differences.push({ clickId: row.clickId, goalId: row.goalId, type: 'missing_network', local: row.leadId });
      }
      for (const row of networkUnmatched) {
        differences.push({ clickId: row.clickId, goalId: row.goal_id, type: 'missing_postback', leadgid: row.conversion_id });
      }
    }
  }
  return { differences, matchedByClickAndGoal };
}

const unpaidStatuses = new Set(['unpaid', 'not_paid', 'pending', 'new', 'created', 'cancelled', 'canceled', 'rejected']);

export async function reconcilePilot(
  local: LocalPilot, rows: NetworkConversion[], offer: LeadgidPilotOffer, invoice: (id: string) => Promise<InvoiceState>,
) {
  const firstGoals = new Set(offer.firstGoalIds);
  const repeatGoals = new Set(offer.repeatGoalIds);
  const payoutGoals = new Set([...firstGoals, ...repeatGoals]);
  const byConversion = new Map<string, PilotConversion>();
  const unattributed = new Set<string>();
  for (const row of rows) {
    const { conversion_id: id, goal_id: goalId } = row;
    const key = `${id}/${goalId}`;
    const clickId = getNetworkClickId(row, offer.clickSubid);
    if (!clickId) {
      unattributed.add(key);
      continue;
    }
    if (!local.clickIds.has(clickId)) continue;
    const entry = { ...row, clickId };
    const previous = byConversion.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(entry)) {
      throw new LeadgidError('Leadgid вернул противоречивые записи одной конверсии. Повторите сверку.');
    }
    byConversion.set(key, entry);
  }

  const network = [...byConversion.values()];
  const { differences, matchedByClickAndGoal } = compareConversions(local.conversions, network, payoutGoals);
  const confirmed = { first: 0, repeat: 0, amount: 0n };
  const byInvoice = new Map<string, bigint>();
  let uninvoiced = 0n;
  let incomplete = unattributed.size > 0;
  for (const row of network) {
    const { clickId, goal_id: goalId, payout } = row;
    if (row.status === 'pending' || row.status === 'rejected') continue;
    if (row.status !== 'approved' || (payoutGoals.has(goalId) && (row.currency !== 'RUB' || payout === null))) {
      differences.push({ clickId, goalId, type: 'invalid_network_value' });
      incomplete = true;
      continue;
    }
    const amount = payout === null ? 0n : kopecks(payout);
    if (!payoutGoals.has(goalId)) {
      if (amount > 0n) {
        differences.push({ clickId, goalId, type: 'unclassified_paid_goal' });
        incomplete = true;
      }
      continue;
    }
    if (firstGoals.has(goalId)) confirmed.first += 1;
    else confirmed.repeat += 1;
    confirmed.amount += amount;
    if (row.invoiceId) byInvoice.set(row.invoiceId, (byInvoice.get(row.invoiceId) ?? 0n) + amount);
    else uninvoiced += amount;
  }

  const paidStatuses = new Set(offer.paidInvoiceStatuses.map((status) => status.toLowerCase()));
  let paid = 0n;
  let unverifiedPayment = 0n;
  const invoices = [];
  for (const [id, amount] of byInvoice) {
    const result = await invoice(id).catch(() => null);
    const status = result?.status ?? null;
    if (status !== null && paidStatuses.has(status)) paid += amount;
    else if (status === null || !unpaidStatuses.has(status)) unverifiedPayment += amount;
    invoices.push({ id, status, pilotAmountRub: rubles(amount) });
  }
  return {
    clicks: local.clickIds.size,
    networkConversions: network.length,
    unattributedNetworkConversions: unattributed.size,
    matchedByClickAndGoal,
    confirmedFirstIssuances: confirmed.first,
    confirmedRepeatIssuances: confirmed.repeat,
    confirmedRub: rubles(confirmed.amount),
    totalsComplete: !incomplete,
    paidRub: incomplete || unverifiedPayment > 0n ? null : rubles(paid),
    verifiedPaidRub: rubles(paid),
    uninvoicedRub: rubles(uninvoiced),
    unverifiedPaymentRub: rubles(unverifiedPayment),
    invoices,
    discrepancyCount: differences.length,
    discrepancies: differences.slice(0, 100),
  };
}
