import { z } from 'zod';
import { partnerEventId, partnerEventStatus } from './partner-networks';

export const positiveDatabaseInteger = z.string().regex(/^[1-9]\d{0,9}$/)
  .transform(Number).pipe(z.number().int().max(2_147_483_647));

export const clickAttribution = z.object({
  pageSlug: z.string().max(100).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).default('direct'),
  calcSegment: z.enum([
    'direct', 'direct_compare', 'bfl_other', 'mfc_eligible', 'court_high_debt', 'court_mid_debt',
    'court_borderline', 'refinance_only', 'mfo_cross_bfl', 'mfo_cross_bfl_compare',
    'mfo_zero_pct', 'mfo_zero_pct_compare', 'mfo_bad_ki', 'mfo_bad_ki_compare',
    'mfo_standard', 'mfo_standard_compare',
    'comparison',
    'podbor_prescoring_mfo_and_cards',
    'podbor_prescoring_credit_cards_no_ebs',
    'podbor_prescoring_cis_showcase',
    'podbor_prescoring_refinance_and_545fz',
    'podbor_prescoring_improve_ch_and_tools',
    'podbor_dual_switch_to_card',
    'card_dual_switch_to_mfo',
    'card_prescoring_standard',
  ]).default('direct'),
  pos: positiveDatabaseInteger.default('1'),
}).transform(({ pos, ...attribution }) => ({ ...attribution, position: pos }));

export type ClickAttribution = z.output<typeof clickAttribution>;

export function partnerGoHref(offerId: number, pageSlug: string, calcSegment: string, position: number): string {
  const query = new URLSearchParams({ pageSlug, calcSegment, pos: String(position) });
  return `/api/go/${offerId}?${query}`;
}

export function readQueryFields(query: URLSearchParams, fields: readonly string[]): Record<string, string | undefined> | null {
  const entries: Record<string, string | undefined> = {};
  for (const field of fields) {
    const values = query.getAll(field);
    if (values.length > 1) return null;
    entries[field] = values[0];
  }
  return entries;
}

export function trackingUrl(affiliateUrl: string, clickId: string, attribution: ClickAttribution, leadgid: boolean, clickIdParam?: string): URL {
  const url = new URL(affiliateUrl);
  url.searchParams.set('sub1', attribution.pageSlug);
  url.searchParams.set('sub2', attribution.calcSegment);
  url.searchParams.set('sub3', String(attribution.position));
  url.searchParams.set('sub4', clickId);
  if (leadgid) {
    // Leadgid uses SubID 1 in the existing conversion postback.
    url.searchParams.set('aff_sub', clickId);
    url.searchParams.set('aff_sub2', attribution.calcSegment);
    url.searchParams.set('aff_sub3', String(attribution.position));
    url.searchParams.set('aff_sub4', clickId);
  }
  if (clickIdParam) url.searchParams.set(clickIdParam, clickId);
  return url;
}

export const rublePayout = z.union([z.string(), z.number().finite().transform(String)])
  .pipe(z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/))
  .transform((amount) => {
    const [rubles, kopecks = ''] = amount.split('.');
    return `${Number(rubles)}.${kopecks.padEnd(2, '0')}`;
  });

const postbackFields = {
  aff_sub: z.string().trim().toLowerCase().uuid(),
  payout: z.union([rublePayout, z.literal('').transform(() => undefined)]).optional(),
  currency: z.string().trim().toUpperCase().pipe(z.literal('RUB')),
};

function normalizePostback({ aff_sub, lead_id, goal_id, status, payout }: {
  aff_sub: string; lead_id: string; goal_id: string; status: z.infer<typeof partnerEventStatus>; payout?: string;
}) {
  return {
    clickId: aff_sub,
    leadId: lead_id,
    goalId: goal_id,
    status,
    payoutRub: payout,
  };
}

export const leadgidPostback = z.object({
  ...postbackFields,
  lead_id: z.string().regex(/^[1-9]\d{0,19}$/),
  goal_id: z.string().regex(/^(?:0|[1-9]\d{0,19})$/),
  status: z.string().trim().toLowerCase().pipe(partnerEventStatus),
}).transform(normalizePostback);

export function partnerPostback(statusMap: Record<string, z.infer<typeof partnerEventStatus>> = {}) {
  return z.object({
    ...postbackFields,
    lead_id: partnerEventId,
    goal_id: partnerEventId,
    status: z.string().trim().toLowerCase().transform((status) =>
      Object.hasOwn(statusMap, status) ? statusMap[status] : status).pipe(partnerEventStatus),
  }).transform(normalizePostback);
}

export type LeadgidPostback = z.output<typeof leadgidPostback>;
