import { and, eq, ne, sql } from 'drizzle-orm';
import type { db as database } from '../db';
import { clickLogs, leadgidConversions, offers, pages } from '../db/schema';
import { getOfferPartners } from './env';
import { getPublicMfoOffer } from './mfo/catalog';
import type { mfoPilotCampaign } from './mfo/pilot-attribution';
import { getOfferForPublication } from './offer-publication';
import type { PartnerNetwork } from './partner-networks';
import { trackingUrl, type ClickAttribution, type LeadgidPostback } from './partner-tracking';

type Transaction = Parameters<Parameters<typeof database.transaction>[0]>[0];

const staticPageSlugs = new Set([
  'direct',
  'home',
  'zaimy-hub',
  'bankrotstvo',
  'pereplata-mfo',
  'podbor-zaima',
  'kalkulyator-kreditnoy-karty',
  'mfo-directory',
  'fssp-pm',
  'proverit-mfo',
  'konstruktor-zayavleniy',
  'novosti',
  'otpiska',
  'tg-bot',
  'proverka-545-fz',
]);

const dynamicPageSlugPrefixes = ['mfo-', 'doc-', 'news-', 'otpiska-'] as const;

export function isAllowedStaticOrPrefixedPageSlug(pageSlug: string): boolean {
  if (staticPageSlugs.has(pageSlug)) return true;
  return dynamicPageSlugPrefixes.some(
    (prefix) => pageSlug.startsWith(prefix) && pageSlug.length > prefix.length,
  );
}

async function updateEpc(tx: Transaction, offerId: number): Promise<void> {
  await tx.execute(sql`
    WITH epc AS (
      SELECT coalesce(round(sum(${clickLogs.payoutRub}) / nullif(count(*), 0), 2), 0) AS rub
      FROM ${clickLogs}
      WHERE ${clickLogs.offerId} = ${offerId}
        AND ${clickLogs.createdAt} >= statement_timestamp() - interval '720 hours'
        AND ${clickLogs.createdAt} <= statement_timestamp()
    )
    UPDATE ${offers} SET epc_rub = epc.rub, updated_at = statement_timestamp() FROM epc
    WHERE ${offers.id} = ${offerId} AND ${offers.epcRub} IS DISTINCT FROM epc.rub
  `);
}

export async function recordPartnerClick(
  offerId: number, attribution: ClickAttribution, campaign?: typeof mfoPilotCampaign,
): Promise<{ destination: URL; clickId: string } | null> {
  const partners = getOfferPartners();
  if (partners.size === 0) return null;
  const { db } = await import('../db');
  return db.transaction(async (tx) => {
    // Сериализуем запись перехода и постбэков по офферу перед пересчётом EPC.
    const [offer] = await tx.select().from(offers).where(eq(offers.id, offerId)).for('update');
    if (!offer) return null;
    const partner = partners.get(offer.slug);
    if (!partner) return null;
    if (offer.category === 'mfo' ? !getPublicMfoOffer(offer, partner) : !getOfferForPublication(offer, partner)) return null;

    const knownPage = isAllowedStaticOrPrefixedPageSlug(attribution.pageSlug) || (await tx.select({ id: pages.id }).from(pages)
      .where(and(eq(pages.slug, attribution.pageSlug), eq(pages.isPublished, true)))).length > 0;
    const source = knownPage ? attribution : { ...attribution, pageSlug: 'direct' };
    const network = partner.network ?? 'leadgid';
    const [click] = await tx.insert(clickLogs).values({
      offerId, ...source, network, campaign: offer.category === 'mfo' ? campaign : undefined,
      leadgidPayoutGoalIds: partner.leadgid?.payoutGoalIds,
      payoutGoalIds: partner.tracking?.payoutGoalIds,
    }).returning({ clickId: clickLogs.clickId });
    if (!click) throw new Error('Click insert returned no identifier');
    await updateEpc(tx, offerId);
    const destination = trackingUrl(partner.affiliateUrl, click.clickId, source, Boolean(partner.leadgid), partner.tracking?.clickIdParam);
    return { destination, clickId: click.clickId };
  });
}

type PostbackResult = 'ok' | 'not_found' | 'missing_payout' | 'conflicting_click';

export function recordLeadgidPostback(event: LeadgidPostback): Promise<PostbackResult> {
  return recordPartnerPostback(event, 'leadgid');
}

export async function recordPartnerPostback(event: LeadgidPostback, network: PartnerNetwork): Promise<PostbackResult> {
  const { db } = await import('../db');
  return db.transaction(async (tx) => {
    const [click] = await tx.select().from(clickLogs).where(eq(clickLogs.clickId, event.clickId));
    if (!click || click.network !== network) return 'not_found';
    const goals = network === 'leadgid' ? click.leadgidPayoutGoalIds : click.payoutGoalIds;
    if (!goals?.length) return 'not_found';
    const [offer] = await tx.select({ id: offers.id }).from(offers)
      .where(eq(offers.id, click.offerId)).for('update');
    if (!offer) return 'not_found';

    const { clickId, leadId, goalId } = event;
    const payable = goals.includes(goalId);
    const confirmed = payable && event.status === 'approved';
    const payoutRub = confirmed ? event.payoutRub : '0.00';
    if (payoutRub === undefined) return 'missing_payout';
    const status = event.status;

    const [written] = await tx.insert(leadgidConversions).values({ clickId, leadId, goalId, network, status, payoutRub })
      .onConflictDoUpdate({
        target: [leadgidConversions.network, leadgidConversions.leadId, leadgidConversions.goalId],
        set: { status, payoutRub },
        // Отказ может отменить начисление. Запоздалый дубль не открывает его заново.
        setWhere: and(eq(leadgidConversions.clickId, clickId), ne(leadgidConversions.status, status), sql`
          (${leadgidConversions.status} = 'pending' OR excluded.status = 'rejected')
        `),
      }).returning({ clickId: leadgidConversions.clickId });

    if (written) {
      await updateClickFromConversions(tx, clickId, goals);
    } else {
      const [existing] = await tx.select({ clickId: leadgidConversions.clickId }).from(leadgidConversions)
        .where(and(eq(leadgidConversions.network, network), eq(leadgidConversions.leadId, leadId), eq(leadgidConversions.goalId, goalId)));
      if (existing?.clickId !== clickId) return 'conflicting_click';
    }
    await updateEpc(tx, offer.id);
    return 'ok';
  });
}

async function updateClickFromConversions(tx: Transaction, clickId: string, payoutGoalIds: string[]): Promise<void> {
  const payableGoal = sql`${leadgidConversions.goalId} IN (${sql.join(payoutGoalIds.map((id) => sql`${id}`), sql`, `)})`;
  await tx.execute(sql`
    WITH conversion AS (
      SELECT sum(${leadgidConversions.payoutRub}) AS payout,
        (CASE
          WHEN bool_or(${payableGoal} AND ${leadgidConversions.status} = 'approved') THEN 'approved'
          WHEN bool_or(${payableGoal} AND ${leadgidConversions.status} = 'pending') THEN 'pending'
          WHEN bool_or(${payableGoal} AND ${leadgidConversions.status} = 'rejected') THEN 'rejected'
          WHEN bool_or(${leadgidConversions.status} IN ('pending', 'approved')) THEN 'pending'
          ELSE 'rejected'
        END)::click_status AS status
      FROM ${leadgidConversions} WHERE ${leadgidConversions.clickId} = ${clickId}
    )
    UPDATE ${clickLogs} SET status = conversion.status, payout_rub = conversion.payout, updated_at = statement_timestamp()
    FROM conversion WHERE ${clickLogs.clickId} = ${clickId}
      AND (${clickLogs.status}, ${clickLogs.payoutRub}) IS DISTINCT FROM (conversion.status, conversion.payout)
  `);
}
