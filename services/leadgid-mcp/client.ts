import { z } from 'zod';
import { isBlockedBrandText } from '../../src/lib/firewall-guard';
import { isPublishableOfferUrl } from '../../src/lib/offer-publication';
import { rublePayout } from '../../src/lib/partner-tracking';

const origin = 'https://api.leadgid.com';
const affiliatePath = '/v1/affiliates';
const offersPath = `/offers${affiliatePath}`;
const invoicesPath = '/payout/v3/affiliates/invoices';
const upstreamObject = z.record(z.unknown());
const integerId = z.union([
  z.number().int().nonnegative().safe(),
  z.string().regex(/^(?:0|[1-9]\d{0,19})$/),
]).transform(String);
const uuid = z.string().uuid().transform((value) => value.toLowerCase());
const totalCount = z.union([z.number().int().nonnegative().safe(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative().safe());
const envelope = z.object({
  meta: z.object({
    success: z.boolean().optional(),
    total: totalCount.optional(),
    offset: totalCount.optional(),
    limit: totalCount.optional(),
  }).optional(),
  data: z.unknown(),
});

export class LeadgidError extends Error {}

function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, data: unknown, context: string): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new LeadgidError(`Leadgid вернул неожиданный формат (${context}).`);
  return parsed.data;
}

function field(row: Record<string, unknown>, names: string[]): unknown {
  return names.map((name) => row[name]).find((value) => value !== null && value !== undefined);
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function plainText(value: unknown, length = 200): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (!code.startsWith('#')) return entities[code.toLowerCase()] ?? entity;
    const hexadecimal = code[1]?.toLowerCase() === 'x';
    const point = Number.parseInt(code.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  }).replace(/<[^>]*>/g, ' ')
    .replace(/(?:https?:\/\/|www\.)[^\s<]+/gi, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  if (!text || isBlockedBrandText(text)) return null;
  return text.slice(0, length);
}

function allowedRow(row: Record<string, unknown>): boolean {
  const raw = JSON.stringify(row);
  if (isBlockedBrandText(raw)) return false;
  try {
    return !isBlockedBrandText(decodeURIComponent(raw));
  } catch {
    return true;
  }
}

function safeId(value: unknown): string | null {
  const id = integerId.safeParse(value);
  return id.success ? id.data : null;
}

function safeCode(value: unknown): string | null {
  const direct = typeof value === 'string' || typeof value === 'number' ? String(value) : null;
  if (direct !== null) return plainText(direct, 80)?.toLowerCase() ?? null;
  const object = upstreamObject.safeParse(value);
  return object.success ? safeCode(field(object.data, ['code', 'value', 'slug', 'id', 'name'])) : null;
}

const offerId = (row: Record<string, unknown>) => safeId(row.legacy_id) ?? safeId(row.id) ?? safeId(row.offer_id);

const metricNumber = z.union([z.number(), z.string().regex(/^\d+(?:\.\d+)?$/).transform(Number)])
  .pipe(z.number().finite().nonnegative()).nullish();
const metricsSchema = z.object({
  cr: metricNumber, ar: metricNumber, epc: metricNumber, epl: metricNumber,
  sale_time: metricNumber, approval_time: metricNumber,
});
const day = z.string().date();
export const trackingHost = z.string().max(253).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/);
const eridSchema = z.string().regex(/^[a-zA-Z0-9]{6,64}$/);
const domainSchema = z.object({
  domain: trackingHost,
  ssl_enabled: z.boolean(),
  google_certified: z.boolean().optional(),
});

function projectMetrics(row: z.output<typeof metricsSchema>) {
  return {
    crPct: row.cr ?? null, arPct: row.ar ?? null, epc: row.epc ?? null, epl: row.epl ?? null,
    saleTimeSeconds: row.sale_time ?? null, approvalTimeSeconds: row.approval_time ?? null,
  };
}

function projectTrackingDomains(data: unknown) {
  return parse(z.array(upstreamObject), data, 'tracking domains').flatMap((row) => {
    const domain = domainSchema.safeParse(row);
    if (!domain.success || !allowedRow(row)) return [];
    return [{ domain: domain.data.domain, sslEnabled: domain.data.ssl_enabled, googleCertified: domain.data.google_certified ?? null }];
  });
}

function landingPage(value: unknown): string | null {
  if (typeof value !== 'string' || !isPublishableOfferUrl(value)) return null;
  const url = new URL(value);
  return `${url.origin}${url.pathname}`;
}

function nameList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const parsed = upstreamObject.safeParse(item);
    const name = plainText(parsed.success ? field(parsed.data, ['name', 'title', 'value']) : item);
    return name ? [name] : [];
  }).slice(0, 30);
}

function projectOffer(row: Record<string, unknown>, fallbackId?: string) {
  if (!allowedRow(row)) return null;
  const id = offerId(row) ?? fallbackId;
  const name = plainText(field(row, ['name', 'offer_name', 'title']));
  if (!id || !name) return null;
  const goals = field(row, ['goals', 'offer_goals']);
  return {
    id,
    name,
    status: safeCode(field(row, ['status', 'offer_status'])),
    traffic: nameList(field(row, ['traffics', 'traffic', 'traffic_types'])),
    targetActions: nameList(field(row, ['target_actions', 'targetActions'])),
    goals: Array.isArray(goals) ? goals.slice(0, 50).flatMap((goal: unknown) => {
      const { success, data } = upstreamObject.safeParse(goal);
      if (!success) return [];
      const id = safeId(data.goal_id ?? data.id);
      const name = plainText(field(data, ['name', 'goal_name', 'title']));
      if (id === null || name === null) return [];
      const payout = upstreamObject.safeParse(data.payout).data;
      return [{
        id,
        name,
        currency: safeCode(payout?.currency ?? data.currency),
        payout: normalAmount(payout ? payout.amount : field(data, ['payout', 'cost', 'amount'])),
      }];
    }) : [],
    terms: plainText(field(row, ['description', 'offer_description', 'terms']), 4000),
    readyForErir: typeof row.ready_for_erir === 'boolean' ? row.ready_for_erir : null,
    erid: eridSchema.safeParse(row.default_erid).data ?? null,
  };
}

function normalAmount(value: unknown): string | null {
  const input = typeof value === 'string' ? value.replace(/(\.\d{2})0+$/, '$1') : value;
  const parsed = rublePayout.safeParse(input);
  return parsed.success ? parsed.data : null;
}

export const offerFilters = {
  countries: 'country[]',
  products: 'product[]',
  traffics: 'traffic[]',
  'target-actions': 'target_action[]',
  departments: 'department[]',
  campaigns: 'campaign[]',
  payouts: 'payout[]',
  stats: 'stats[]',
} as const;
export type OfferFilter = keyof typeof offerFilters;
export const offerCurrency = z.enum(['RUB', 'USD', 'EUR', 'KZT', 'ZAR', 'USDT']);
export const offerDictionaries = [
  'countries', 'products', 'traffics', 'target-actions', 'departments', 'campaigns', 'payouts',
  'stats', 'contests', 'currencies',
] as const;
export type OfferDictionary = typeof offerDictionaries[number];

export const offerSortColumn = z.string().regex(
  /^(?:legacy_id|name|country|currency|payout|(?:today|yesterday|days7|days14|days30)_(?:cr|ar|epc|sale_time|approval_time))$/,
);
const currencyCode = z.string().regex(/^[A-Z]{3,4}$/);
const paymentAmount = z.union([
  z.number().finite().safe().transform(String), z.string().regex(/^-?\d{1,20}(?:\.\d{1,8})?$/),
]).nullish();

export const statsDateDimensions = [
  'dm_lead_date', 'dm_lead_date_year', 'dm_lead_date_month', 'dm_lead_date_week', 'dm_lead_date_hour',
] as const;
export const statsDimensions = [
  ...statsDateDimensions, 'dm_offer_id', 'dm_offer_name', 'dm_offer_status', 'dm_offer_goal_id',
  'dm_offer_goal_name', 'dm_offer_url_id', 'dm_offer_url_name', 'dm_offer_currency', 'dm_offer_country',
  'dm_geo_country', 'dm_geo_city', 'dm_ua_device', 'dm_ua_os_name', 'dm_ua_browser_name',
  'dm_erir_platform_name', 'dm_erir_platform_url', 'dm_erir_platform_type',
] as const;
export const statsMetrics = [
  'mt_leads_total', 'mt_leads_approved', 'mt_leads_pending', 'mt_leads_rejected',
  'mt_payout_total', 'mt_payout_approved', 'mt_payout_pending', 'mt_payout_rejected',
  'mt_clicks_total', 'mt_clicks_unique', 'mt_cr', 'mt_ar', 'mt_epc', 'mt_epl',
  'mt_bonus_amount', 'mt_bonus_payout_approved', 'mt_bonus_epl', 'mt_bonus_epc', 'mt_bonus_epc_u', 'mt_bonus_epc_t',
] as const;
export const statsSortColumns = [
  ...statsDateDimensions, 'dm_offer_id', 'dm_offer_goal_id', 'dm_offer_url_id', 'dm_offer_url_name',
  'dm_offer_currency', 'dm_geo_country', 'dm_geo_city', 'dm_ua_device', 'dm_ua_os_name', 'dm_ua_browser_name',
  'mt_leads_total', 'mt_leads_approved', 'mt_leads_pending', 'mt_leads_rejected', 'mt_payout_total',
  'mt_payout_approved', 'mt_payout_pending', 'mt_payout_rejected', 'mt_clicks_total', 'mt_clicks_unique',
] as const;

type StatsDimension = typeof statsDimensions[number];
type StatsMetric = typeof statsMetrics[number];
type StatsInput = {
  from: string;
  to: string;
  dimensions: StatsDimension[];
  metrics: StatsMetric[];
  offerIds?: string[];
  goalIds?: string[];
  currencies?: string[];
  platformId?: number;
  sort?: Array<{ column: typeof statsSortColumns[number]; direction: 'asc' | 'desc' }>;
  conversionSource?: 'conversion' | 'conversion-click';
  convertCurrency?: 'RUB' | 'USD' | 'EUR' | 'KZT';
  limit: number;
};

function currency(value: unknown) {
  return currencyCode.safeParse(value).data ?? null;
}

function isMoneyMetric(item: string) {
  return /payout|epc|epl|bonus/.test(item);
}

function projectInvoice(row: Record<string, unknown>) {
  const id = safeId(row.id ?? row.invoice_id);
  if (!id || id === '0') throw new LeadgidError('Leadgid вернул счёт без ID.');
  return {
    id,
    status: safeCode(field(row, ['payment_status', 'status', 'status_id'])),
    currency: currency(row.currency),
    totalAmount: paymentAmount.safeParse(row.total_amount).data ?? null,
    partialAmount: paymentAmount.safeParse(row.partials_amount).data ?? null,
    advanceAmount: paymentAmount.safeParse(row.advance_amount).data ?? null,
    itemCount: totalCount.safeParse(row.items_num).data ?? null,
    leadCount: totalCount.safeParse(row.leads_num).data ?? null,
    paymentPeriod: day.safeParse(row.pay_period).data ?? null,
    payoutPeriod: day.safeParse(row.payout_period).data ?? null,
  };
}

function projectStats(row: Record<string, unknown>, columns: Array<StatsDimension | StatsMetric>) {
  return Object.fromEntries(columns.map((column) => {
    const value = row[column];
    if (column.startsWith('mt_')) return [column, paymentAmount.safeParse(value).data ?? null];
    if (column === 'dm_erir_platform_url') return [column, landingPage(value)];
    if (Array.isArray(value)) return [column, nameList(value)];
    if (typeof value === 'number' && Number.isSafeInteger(value)) return [column, value];
    return [column, plainText(value)];
  }));
}

export interface OfferSearch {
  query?: string;
  filters?: Partial<Record<OfferFilter, number[]>>;
  workWith?: boolean;
  readyForErir?: boolean;
  privateOffer?: boolean;
  checkerUsed?: boolean;
  contestId?: number;
  currencies?: string[];
  convertCurrency?: z.output<typeof offerCurrency>;
  sort?: { column: string; direction: 'asc' | 'desc' };
  offset?: number;
  limit: number;
}

type OfferMetricsPeriod =
  | { kind: 'days'; days: number }
  | { kind: 'month' | 'hourly'; date: string };

type ReferralLinkInput = {
  offerId: string;
  platformId: number;
  creativeId?: number;
  trackingDomain: string;
  landingId?: number;
  googleAds?: boolean;
  subIds?: string[];
};

function projectRedirect(row: Record<string, unknown>) {
  if (!allowedRow(row)) return [];
  const nested = upstreamObject.safeParse(row.redirect).data;
  return [{
    id: safeId(row.id),
    offerId: safeId(row.offer_id),
    redirectOfferId: safeId(row.redirect_offer_id ?? nested?.offer_id ?? nested?.id),
    name: plainText(row.name ?? nested?.name),
    status: safeCode(row.status ?? nested?.status),
    landingUrl: landingPage(row.url ?? nested?.url),
  }];
}

const notification = z.object({
  id: integerId,
  event: z.string(),
  category: z.string(),
  message: z.string(),
  created_at: z.string(),
  is_read: z.boolean().optional(),
  is_personal: z.boolean().optional(),
});

const eventLabel = z.object({ name: z.string(), value: z.string() });
const eventCategory = z.object({
  category: eventLabel,
  events: z.array(eventLabel),
});

export const networkConversionSchema = z.object({
  conversion_id: integerId,
  offer_id: integerId,
  goal_id: integerId,
  status: z.string().trim().regex(/^[a-zA-Z0-9_-]{1,40}$/).transform((value) => value.toLowerCase()),
  currency: z.string().regex(/^[A-Za-z]{3,4}$/).transform((value) => value.toUpperCase()).nullish(),
  payout: z.unknown(),
  affiliate_invoice_id: integerId.nullish(),
  subid1: z.string().nullish(),
  subid4: z.string().nullish(),
}).transform((item) => ({
  ...item,
  payout: normalAmount(item.payout),
  invoiceId: item.affiliate_invoice_id === '0' ? null : item.affiliate_invoice_id ?? null,
}));

export type NetworkConversion = z.output<typeof networkConversionSchema>;
export type InvoiceState = { id: string; status: string | null };

export class LeadgidClient {
  constructor(private readonly token: string, private readonly transport: typeof fetch = fetch) {}

  private async request(
    path: string, params = new URLSearchParams(), body?: object,
    headers?: Partial<Record<'conversions-source-type' | 'convert-currency', string>>,
  ) {
    const url = new URL(path, origin);
    url.search = params.toString();
    let response: Response;
    try {
      response = await this.transport(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          'X-ACCOUNT-TOKEN': this.token,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new LeadgidError('Не удалось получить ответ от Leadgid.');
    }
    if (!response.ok) throw new LeadgidError(`Leadgid вернул HTTP ${response.status} (${path}).`);
    const data: unknown = await response.json().catch(() => undefined);
    const result = parse(envelope, data, path);
    if (result.meta?.success === false || result.data === undefined) {
      throw new LeadgidError(`Leadgid не вернул данные (${path}).`);
    }
    return result;
  }

  private async offerRows(input: OfferSearch) {
    const query = new URLSearchParams({ lang: 'ru', limit: String(Math.max(input.limit, 5)) });
    if (input.query) query.set('search', input.query);
    if (input.workWith !== undefined) query.set('work_with', String(input.workWith));
    if (input.readyForErir !== undefined) query.set('ready_for_erir', String(input.readyForErir));
    if (input.privateOffer !== undefined) query.set('private', String(input.privateOffer));
    if (input.checkerUsed !== undefined) query.set('is_checker_used', String(input.checkerUsed));
    if (input.contestId !== undefined) query.set('contest', String(input.contestId));
    if (input.offset !== undefined) query.set('offset', String(input.offset));
    if (input.convertCurrency) query.set('convert-currency', input.convertCurrency);
    if (input.sort) {
      query.set('sorting_column', input.sort.column);
      query.set('sorting_direction', input.sort.direction);
    }
    for (const currency of input.currencies ?? []) query.append('currency[]', currency);
    for (const [dictionary, key] of Object.entries(offerFilters)) {
      for (const id of input.filters?.[dictionary as OfferFilter] ?? []) query.append(key, String(id));
    }
    const { data, meta } = await this.request(`${offersPath}/offers`, query);
    return { data: parse(z.array(upstreamObject), data, 'offers'), meta };
  }

  async searchOffers(input: OfferSearch) {
    const { data, meta } = await this.offerRows(input);
    const offset = meta?.offset ?? input.offset ?? 0;
    const consumed = Math.min(input.limit, data.length);
    const nextOffset = offset + consumed;
    return {
      offers: data.slice(0, consumed).flatMap((row) => {
        const offer = projectOffer(row);
        const metrics = metricsSchema.safeParse(row.metrics).data;
        return offer ? [{
          id: offer.id, name: offer.name, status: offer.status, traffic: offer.traffic,
          targetActions: offer.targetActions, metrics: metrics ? projectMetrics(metrics) : null,
        }] : [];
      }),
      leadgidTotal: meta?.total ?? null,
      offset,
      nextOffset: consumed > 0 && nextOffset <= 10_000 &&
        (meta?.total === undefined ? data.length > consumed || data.length >= Math.max(input.limit, 5) : nextOffset < meta.total)
        ? nextOffset : null,
    };
  }

  async lookupOffers(query: string, limit: number) {
    const { data, meta } = await this.request(`${offersPath}/offers/search`, new URLSearchParams({ q: query, limit: String(limit) }));
    return {
      offers: parse(z.array(upstreamObject), data, 'offer lookup').flatMap((row) => {
        const offer = projectOffer(row);
        return offer ? [{ id: offer.id, name: offer.name }] : [];
      }).slice(0, limit),
      leadgidTotal: meta?.total ?? null,
    };
  }

  private async offerDetails(id: string) {
    const params = new URLSearchParams({ lang: 'ru', legacy_id: '1', show_default_erid: 'true' });
    const { data } = await this.request(`${offersPath}/offers/${id}`, params);
    const row = parse(upstreamObject, data, 'offer');
    const returnedId = offerId(row);
    if (returnedId && returnedId !== id) throw new LeadgidError('Leadgid вернул другой оффер.');
    const offer = projectOffer(row, id);
    if (!offer) throw new LeadgidError('Оффер недоступен для просмотра.');
    return { row, offer };
  }

  async getOffer(id: string) {
    const [{ row, offer }, connected] = await Promise.all([
      this.offerDetails(id),
      this.offerRows({ query: id, workWith: true, limit: 5 }),
    ]);
    const confirmations = upstreamObject.safeParse(row.confirmations);
    const approvalRequired = confirmations.data?.requires_advertiser_approval;
    const metrics = metricsSchema.safeParse(row.metrics).data;
    const metricsByPeriod = z.record(z.enum(['today', 'yesterday', '7days', '14days', '30days']), metricsSchema)
      .safeParse(row.metrics_detailed).data ?? {};
    const landings = z.array(upstreamObject).safeParse(row.additional_urls).data ?? [];
    return {
      ...offer,
      affiliateStatus: safeCode(row.affiliate_status),
      requiresAdvertiserApproval: typeof approvalRequired === 'boolean' ? approvalRequired : null,
      inMyOffers: connected.data.some((item) => offerId(item) === id),
      countries: nameList(row.countries),
      paymentSchedule: nameList(row.payouts),
      trackingType: safeCode(row.tracking_type),
      trackingDomains: projectTrackingDomains(z.array(upstreamObject).safeParse(row.tracking_domains).data ?? []),
      defaultLandingUrl: landingPage(row.default_url),
      previewLandingUrl: landingPage(row.preview_url),
      additionalLandings: landings.flatMap((item) => {
        const id = safeId(item.legacy_id ?? item.id);
        const name = plainText(item.name);
        return id && name && allowedRow(item)
          ? [{ id, internalId: safeId(item.id), name, previewUrl: landingPage(item.preview) }] : [];
      }).slice(0, 30),
      metrics: metrics ? projectMetrics(metrics) : null,
      metricsByPeriod: Object.fromEntries(Object.entries(metricsByPeriod).map(([period, row]) => [period, projectMetrics(row)])),
    };
  }

  async listOfferFilter(name: OfferDictionary, onlyWithOffers?: boolean) {
    const query = new URLSearchParams({ lang: 'ru' });
    if (name === 'countries' && onlyWithOffers !== undefined) query.set('only_offers', String(onlyWithOffers));
    const { data } = await this.request(`${offersPath}/${name}`, query);
    return parse(z.array(upstreamObject), data, name).flatMap((row) => {
      if (!allowedRow(row)) return [];
      const id = safeId(row.id);
      const name = plainText(field(row, ['name', 'title', 'value']));
      const code = plainText(row.code, 6);
      const status = safeCode(row.status);
      const verticalId = safeId(row.vertical);
      const symbol = plainText(row.symbol, 10);
      return name && (id || code) ? [{ id, name, code, status, verticalId, symbol }] : [];
    });
  }

  async listTrackingDomains(departmentId?: number) {
    const query = new URLSearchParams();
    if (departmentId !== undefined) query.set('department_id', String(departmentId));
    const { data } = await this.request(`${offersPath}/tracking-domains`, query);
    return { domains: projectTrackingDomains(data) };
  }

  async getOfferMetrics(offerId: string, period: OfferMetricsPeriod) {
    await this.offerDetails(offerId);
    const query = new URLSearchParams({ legacy_id: '1' });
    const path = period.kind === 'days' ? 'metrics-daily/days' : period.kind === 'month' ? 'metrics-daily/date' : 'metrics-hourly';
    if (period.kind === 'days') query.set('days', String(period.days));
    else query.set('date', period.date);
    const { data } = await this.request(`${offersPath}/offers/${offerId}/${path}`, query);
    if (period.kind === 'hourly') {
      const hourly = metricsSchema.extend({ hour: z.number().int().min(0).max(23) });
      const dates = parse(z.union([z.record(day, z.array(hourly)), z.tuple([])]), data, path);
      return { offerId, period, dates: Object.entries(dates).map(([date, rows]) => ({
        date, hours: rows.map((row) => ({ hour: row.hour, ...projectMetrics(row) })),
      })) };
    }
    const dates = parse(z.union([z.record(day, metricsSchema), z.tuple([])]), data, path);
    return { offerId, period, dates: Object.entries(dates).map(([date, row]) => ({ date, ...projectMetrics(row) })) };
  }

  async getTopOffers(input: { country: string; from: string; to?: string; productId?: number; limit: number }) {
    const { country, from, to = from, productId, limit } = input;
    const query = new URLSearchParams({ lang: 'ru', country, period_from: from, period_to: to, limit: String(limit) });
    if (productId !== undefined) query.set('product_id', String(productId));
    const { data, meta } = await this.request(`${offersPath}/offers/top`, query);
    const rows = parse(z.union([z.array(upstreamObject), upstreamObject]), data, 'top offers');
    return {
      country, from, to, leadgidTotal: meta?.total ?? null,
      offers: (Array.isArray(rows) ? rows : [rows]).flatMap((row) => {
        const offer = projectOffer(row);
        return offer ? [{
          id: offer.id, name: offer.name, status: offer.status,
          epc: metricNumber.safeParse(row.epc).data ?? null,
          currency: safeCode(row.currency)?.toUpperCase() ?? null,
          productId: safeId(row.product_id), product: plainText(row.product),
        }] : [];
      }).slice(0, limit),
    };
  }

  async getOfferRedirects(scope: 'global' | 'individual', limit: number) {
    const path = scope === 'global' ? 'global-redirect' : 'redirect-offers';
    const { data, meta } = await this.request(`${offersPath}/${path}`, new URLSearchParams({ lang: 'ru' }));
    const rows = parse(z.union([z.array(upstreamObject), upstreamObject, z.null()]), data, path);
    return {
      scope, leadgidTotal: meta?.total ?? null,
      redirects: (Array.isArray(rows) ? rows : rows ? [rows] : []).flatMap(projectRedirect).slice(0, limit),
    };
  }

  async generateReferralLink(input: ReferralLinkInput) {
    const { offerId, platformId, creativeId, trackingDomain, landingId, googleAds, subIds = [] } = input;
    const { offer } = await this.offerDetails(offerId);
    if ((offer.status && offer.status !== 'active') || offer.readyForErir === false) {
      throw new LeadgidError('Оффер не активен или не готов к маркировке.');
    }
    const { data } = await this.request(`${offersPath}/offers/${offerId}/ref-url`, undefined, {
      tracking_domain: trackingDomain,
      url_id: landingId,
      google_ads_link: googleAds,
      marking_link: true,
      marking_platform: platformId,
      marking_creative: creativeId,
      ...Object.fromEntries(subIds.map((value, index) => [`subid${index + 1}`, value])),
    });
    const { link } = parse(z.object({ link: z.string().max(4096).url() }), data, 'referral link');
    const url = new URL(link);
    const matches = (name: string, value: string) => {
      const values = url.searchParams.getAll(name);
      return values.length === 1 && values[0] === value;
    };
    const erid = eridSchema.safeParse(url.searchParams.get('erid'));
    if (!isPublishableOfferUrl(link) || url.hostname !== trackingDomain || url.port || url.hash ||
        !matches('offer_id', offerId) || !matches('p', String(platformId)) ||
        url.searchParams.getAll('erid').length !== 1 || !erid.success) {
      throw new LeadgidError('Leadgid не вернул HTTPS-ссылку с ERID для указанного оффера и площадки.');
    }
    return { offerId, platformId, trackingDomain, link: url.href, erid: erid.data, matchesDefaultErid: offer.erid === erid.data };
  }

  async listNotifications(input: { events?: string[]; personalOnly?: boolean; unreadOnly?: boolean; limit: number }) {
    const query = new URLSearchParams();
    if (input.personalOnly) query.set('is_personal', 'true');
    if (input.unreadOnly) query.set('is_read', 'false');
    for (const event of input.events ?? []) query.append('events', event);
    const { data, meta } = await this.request(`/notifications${affiliatePath}/notifications`, query);
    return {
      notifications: parse(z.array(notification), data, 'notifications').flatMap((item) => {
        const message = plainText(item.message, 1200);
        const event = plainText(item.event);
        const category = plainText(item.category);
        if (!message || !event || !category) return [];
        return [{ id: item.id, event, category, message, createdAt: item.created_at, read: item.is_read, personal: item.is_personal }];
      }).slice(0, input.limit),
      leadgidTotal: meta?.total ?? null,
    };
  }

  async notificationEvents() {
    const { data } = await this.request(`/notifications${affiliatePath}/notifications/events`, new URLSearchParams({ lang: 'ru' }));
    return parse(z.array(eventCategory), data, 'notification events').flatMap(({ events, category }) =>
      events.flatMap((event) => {
        const code = plainText(event.value);
        const name = plainText(event.name);
        return code && name ? [{ code, name, categories: nameList([category]) }] : [];
      }),
    );
  }

  async conversions(offerId: string, from: string, through: string, clickSubid?: 'subid1' | 'subid4') {
    const limit = 100;
    const rows: NetworkConversion[] = [];
    for (let offset = 0; offset < 10_000; offset += limit) {
      const { data, meta } = await this.request(`/conversions${affiliatePath}/report`, undefined, {
        columns: ['conversion_id', 'offer_id', 'goal_id', 'status', 'currency', 'payout', 'affiliate_invoice_id',
          ...(clickSubid ? [clickSubid] : [])],
        filters: [{ column: 'offer_id', values: [Number(offerId)] }],
        period: { from, to: through },
        paging: { limit, offset },
        timezone: 'Europe/Moscow',
      });
      const page = parse(z.array(networkConversionSchema), data, 'conversion report');
      if (page.some((row) => row.offer_id !== offerId) || page.length > limit) {
        throw new LeadgidError('Ответ Leadgid вышел за пределы запроса отчёта.');
      }
      rows.push(...page);
      if (meta?.total !== undefined && rows.length === meta.total) return rows;
      if (meta?.total === undefined && page.length < limit) return rows;
      if (page.length < limit) throw new LeadgidError('Leadgid вернул неполную страницу отчёта.');
    }
    throw new LeadgidError('Отчёт Leadgid превышает лимит в 10 000 строк. Сократите период.');
  }

  async invoice(id: string) {
    const { data } = await this.request(`${invoicesPath}/${id}`);
    const row = parse(upstreamObject, data, 'invoice');
    const invoice = projectInvoice(row);
    if (invoice.id !== id) throw new LeadgidError('Leadgid не подтвердил ID счета.');
    return invoice;
  }

  async listInvoices(input: { limit: number; offset: number; asMaster?: boolean; affiliateId?: string }) {
    const { limit, offset, asMaster, affiliateId } = input;
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (asMaster) params.set('as_master', '1');
    if (affiliateId) params.set('slave_id', affiliateId);
    const { data, meta } = await this.request(invoicesPath, params);
    const rows = parse(z.array(upstreamObject), data, 'invoices');
    const pageOffset = meta?.offset ?? offset;
    const nextOffset = pageOffset + Math.min(limit, rows.length);
    return {
      invoices: rows.slice(0, limit).map(projectInvoice),
      leadgidTotal: meta?.total ?? null,
      offset: pageOffset,
      nextOffset: rows.length > 0 && nextOffset <= 10_000 &&
        (meta?.total === undefined ? rows.length >= limit : nextOffset < meta.total) ? nextOffset : null,
    };
  }

  async invoiceBreakdown(input: { id: string; by: 'offers' | 'affiliates'; affiliateId?: string; offerId?: string; limit: number }) {
    const { id, by, affiliateId, offerId, limit } = input;
    const params = new URLSearchParams({ lang: 'ru' });
    if (affiliateId) params.set('affiliate_id', affiliateId);
    if (offerId) params.set('offer_id', offerId);
    const { data } = await this.request(`${invoicesPath}/${id}/${by}`, params);
    const rows = parse(z.array(upstreamObject), data, 'invoice breakdown').filter(allowedRow);
    return {
      invoiceId: id, by, rowCount: rows.length,
      rows: rows.slice(0, limit).map((row) => ({
        ...(by === 'offers' ? { offerId: safeId(row.offer_id), goalId: safeId(row.goal_id), name: plainText(row.name) }
          : { affiliateId: safeId(row.affiliate_id) }),
        leadCount: totalCount.safeParse(row.leads_num).data ?? null,
        payout: paymentAmount.safeParse(row.payout).data ?? null,
      })),
    };
  }

  async payoutOverview() {
    const [balance, scheduled] = await Promise.all([
      this.request(`/payout${affiliatePath}/balance`),
      this.request(`/payout${affiliatePath}/nearest-payouts`),
    ]);
    const balances = parse(z.array(z.object({ currency: currencyCode, approved: paymentAmount })), balance.data, 'balance');
    const payouts = parse(z.array(z.object({
      currency: currencyCode, amount: paymentAmount, limit: paymentAmount,
      is_enough: z.boolean().nullish(), payout_date: day.nullish(),
    })), scheduled.data, 'nearest payouts');
    return {
      balances: balances.map((row) => ({ currency: row.currency, approved: row.approved ?? null })),
      nearestPayouts: payouts.map((row) => ({
        currency: row.currency, amount: row.amount ?? null, minimum: row.limit ?? null,
        meetsMinimum: row.is_enough ?? null, payoutDate: row.payout_date ?? null,
      })),
    };
  }

  async getStats(input: StatsInput) {
    const { from, to, dimensions, metrics, offerIds, goalIds, currencies, platformId, sort, conversionSource, convertCurrency, limit } = input;
    const columns = [...new Set([...dimensions, ...metrics])];
    if (!convertCurrency && metrics.some(isMoneyMetric) && !columns.includes('dm_offer_currency')) {
      columns.push('dm_offer_currency');
    }
    if (sort?.some((item) => !columns.includes(item.column))) {
      throw new LeadgidError('Колонки сортировки должны присутствовать в отчёте.');
    }
    const filters: Array<{ column: string; operator: string; values: (string | number)[] }> = [
      { column: 'dm_lead_date', operator: 'between', values: [from, to] },
    ];
    if (offerIds?.length) filters.push({ column: 'dm_offer_id', operator: 'in', values: offerIds.map(Number) });
    if (goalIds?.length) filters.push({ column: 'dm_offer_goal_id', operator: 'in', values: goalIds.map(Number) });
    if (currencies?.length) filters.push({ column: 'dm_offer_currency', operator: 'in', values: currencies });
    if (platformId !== undefined) filters.push({ column: 'dm_erir_platform_id', operator: 'eq', values: [platformId] });
    const { data } = await this.request('/stats/v1/affiliates/stats', undefined, { columns, filters, sorting: sort, lang: 'ru' }, {
      ...(conversionSource ? { 'conversions-source-type': conversionSource } : {}),
      ...(convertCurrency ? { 'convert-currency': convertCurrency } : {}),
    });
    const { report, summary } = parse(z.object({
      report: z.array(upstreamObject),
      summary: z.union([z.array(upstreamObject), upstreamObject, z.null()]).optional(),
    }), data, 'stats');
    const summaries = Array.isArray(summary) ? summary : summary ? [summary] : [];
    return {
      from, to, columns, currency: convertCurrency ?? null,
      rowCount: report.length,
      rows: report.filter(allowedRow).slice(0, limit).map((row) => projectStats(row, columns)),
      summary: summaries.filter(allowedRow).slice(0, limit).map((row) => {
        const projected = projectStats(row, columns);
        if (!convertCurrency && !currency(row.dm_offer_currency)) {
          for (const metric of metrics.filter(isMoneyMetric)) projected[metric] = null;
        }
        return projected;
      }),
    };
  }
}

export function getNetworkClickId(row: NetworkConversion, clickSubid: 'subid1' | 'subid4'): string | null {
  const parsed = uuid.safeParse(row[clickSubid]);
  return parsed.success ? parsed.data : null;
}
