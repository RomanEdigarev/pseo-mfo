import { z } from 'zod';
import { partnerEventId, partnerEventStatus } from './partner-networks';

export const positiveDatabaseInteger = z.string().regex(/^[1-9]\d{0,9}$/)
  .transform(Number).pipe(z.number().int().max(2_147_483_647));

export const calcSegments = [
  'direct', 'direct_compare',
  'home_showcase', 'home_showcase_compare',
  'home_cards', 'home_cards_compare',
  'mfo_directory', 'mfo_directory_compare',
  'bfl_other', 'mfc_eligible', 'court_high_debt', 'court_mid_debt',
  'court_borderline', 'refinance_only',
  'mfo_cross_bfl', 'mfo_cross_bfl_compare',
  'mfo_zero_pct', 'mfo_zero_pct_compare',
  'mfo_bad_ki', 'mfo_bad_ki_compare',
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
  'fssp_tool', 'mfo_checker', 'doc_builder',
  'news_article', 'scenario_guide', 'otpiska',
  'tg_bot', 'debit_fallback',
] as const;

export type CalcSegment = (typeof calcSegments)[number];

const calcSegmentSet = new Set<string>(calcSegments);

export function toCompareCalcSegment(segment: CalcSegment): CalcSegment {
  const candidate = `${segment}_compare`;
  return calcSegmentSet.has(candidate) ? (candidate as CalcSegment) : segment;
}

const GO_BOT_UA_RE = /(?:googlebot|bingbot|applebot|amazonbot|ahrefs|semrush|mj12|dotbot|bytespider|petalbot|gptbot|claudebot|chatgpt-user|oai-searchbot|mail\.ru_bot|facebookexternalhit|telegrambot|whatsapp|vkshare|twitterbot|discordbot|slackbot|linkedinbot|crawl|spider|slurp|mediapartners|headless|phantom|selenium|playwright|puppeteer|curl|wget|python|aiohttp|httpx|go-http-client|java\/|okhttp|axios|node-fetch|undici|libwww|scrapy|yadirectfetcher|yandex(?:bot|mobilebot|images|video|media|blogs|favicons|webmaster|pagechecker|direct|metrika|news|catalog|antivirus|market|vertis|spravbot|turbo|renderresourcesbot|accessibilitybot|screenshotbot|adnet|sitelinks|calendar|tracker|ontodb|fordomain))/i;
const GENERIC_BOT_UA_RE = /(?:^|[^a-z])(?!cubot(?:$|[^a-z]))[a-z0-9._-]*bot(?:$|[^a-z])/i;

export function isBotUserAgent(userAgent: string | null): boolean {
  const trimmed = userAgent?.trim() ?? '';
  if (trimmed.length < 10) return true;
  return GO_BOT_UA_RE.test(trimmed) || GENERIC_BOT_UA_RE.test(trimmed);
}

export const clickAttribution = z.object({
  pageSlug: z.string().max(100).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).default('direct'),
  calcSegment: z.enum(calcSegments).default('direct'),
  pos: positiveDatabaseInteger.default('1'),
}).transform(({ pos, ...attribution }) => ({ ...attribution, position: pos }));

export type ClickAttribution = z.output<typeof clickAttribution>;

export function partnerGoHref(offerId: number, pageSlug: string, calcSegment: CalcSegment, position: number): string {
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
