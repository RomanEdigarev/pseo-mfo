import { z } from 'zod';
import { isBlockedBrandText } from '../../src/lib/firewall-guard';
import { rublePayout } from '../../src/lib/partner-tracking';

const origin = 'https://api.leadgid.com';
const affiliatePath = '/v1/affiliates';
const upstreamObject = z.record(z.unknown());
const integerId = z.union([
  z.number().int().nonnegative().safe(),
  z.string().regex(/^(?:0|[1-9]\d{0,19})$/),
]).transform(String);
const uuid = z.string().uuid().transform((value) => value.toLowerCase());
const totalCount = z.union([z.number().int().nonnegative().safe(), z.string().regex(/^\d+$/).transform(Number)])
  .pipe(z.number().int().nonnegative().safe());
const envelope = z.object({
  meta: z.object({ success: z.boolean().optional(), total: totalCount.optional() }).optional(),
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
    erid: typeof row.default_erid === 'string' && /^[a-zA-Z0-9]{6,64}$/.test(row.default_erid) ? row.default_erid : null,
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
} as const;
export type OfferFilter = keyof typeof offerFilters;

export interface OfferSearch {
  query?: string;
  filters?: Partial<Record<OfferFilter, number[]>>;
  workWith?: boolean;
  readyForErir?: boolean;
  limit: number;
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
  status: z.string().trim().min(1).max(40).transform((value) => value.toLowerCase()),
  currency: z.string().regex(/^[A-Za-z]{3}$/).transform((value) => value.toUpperCase()).nullish(),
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

  private async request(path: string, params = new URLSearchParams(), body?: object) {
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
    for (const [dictionary, key] of Object.entries(offerFilters)) {
      for (const id of input.filters?.[dictionary as OfferFilter] ?? []) query.append(key, String(id));
    }
    const result = await this.request(`/offers${affiliatePath}/offers`, query);
    return { data: parse(z.array(upstreamObject), result.data, 'offers'), total: result.meta?.total };
  }

  async searchOffers(input: OfferSearch) {
    const { data, total } = await this.offerRows(input);
    return {
      offers: data.flatMap((row) => {
        const offer = projectOffer(row);
        return offer ? [{ id: offer.id, name: offer.name, status: offer.status, traffic: offer.traffic, targetActions: offer.targetActions }] : [];
      }).slice(0, input.limit),
      leadgidTotal: total ?? null,
    };
  }

  async getOffer(id: string) {
    const [result, connected] = await Promise.all([
      this.request(`/offers${affiliatePath}/offers/${id}`, new URLSearchParams({ lang: 'ru', legacy_id: '1', show_default_erid: 'true' })),
      this.offerRows({ query: id, workWith: true, limit: 5 }),
    ]);
    const row = parse(upstreamObject, result.data, 'offer');
    const returnedId = offerId(row);
    if (returnedId && returnedId !== id) throw new LeadgidError('Leadgid вернул другой оффер.');
    const offer = projectOffer(row, id);
    if (!offer) throw new LeadgidError('Оффер недоступен для просмотра.');
    const confirmations = upstreamObject.safeParse(row.confirmations);
    const approvalRequired = confirmations.data?.requires_advertiser_approval;
    return {
      ...offer,
      affiliateStatus: safeCode(row.affiliate_status),
      requiresAdvertiserApproval: typeof approvalRequired === 'boolean' ? approvalRequired : null,
      inMyOffers: connected.data.some((item) => offerId(item) === id),
    };
  }

  async listOfferFilter(name: OfferFilter) {
    const { data } = await this.request(`/offers${affiliatePath}/${name}`, new URLSearchParams({ lang: 'ru' }));
    return parse(z.array(upstreamObject), data, name).flatMap((row) => {
      if (!allowedRow(row)) return [];
      const id = safeId(row.id);
      const name = plainText(field(row, ['name', 'title', 'value']));
      return id && name ? [{ id, name }] : [];
    });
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

  async conversions(offerId: string, from: string, through: string, clickSubid: 'subid1' | 'subid4') {
    const limit = 100;
    const rows: NetworkConversion[] = [];
    for (let offset = 0; offset < 10_000; offset += limit) {
      const { data, meta } = await this.request(`/conversions${affiliatePath}/report`, undefined, {
        columns: ['conversion_id', 'offer_id', 'goal_id', 'status', 'currency', 'payout', 'affiliate_invoice_id', clickSubid],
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

  async invoice(id: string): Promise<InvoiceState> {
    const { data } = await this.request(`/payout/v3/affiliates/invoices/${id}`);
    const row = parse(upstreamObject, data, 'invoice');
    const returnedId = safeId(row.id ?? row.invoice_id);
    if (returnedId !== id) throw new LeadgidError('Leadgid не подтвердил ID счета.');
    return { id, status: safeCode(field(row, ['payment_status', 'status', 'status_id'])) };
  }
}

export function getNetworkClickId(row: NetworkConversion, clickSubid: 'subid1' | 'subid4'): string | null {
  const parsed = uuid.safeParse(row[clickSubid]);
  return parsed.success ? parsed.data : null;
}
