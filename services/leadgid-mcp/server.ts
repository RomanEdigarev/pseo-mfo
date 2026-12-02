import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { LeadgidPilotOffer } from '../../src/lib/env';
import { isBlockedBrandText } from '../../src/lib/firewall-guard';
import {
  LeadgidError, offerCurrency, offerDictionaries, offerSortColumn,
  statsDateDimensions, statsDimensions, statsMetrics, statsSortColumns, trackingHost, type LeadgidClient,
} from './client';
import { readPilot, reconcilePilot, summarizeConversions } from './pilot';

const offerId = z.string().regex(/^[1-9]\d{0,11}$/);
const invoiceId = z.string().regex(/^[1-9]\d{0,19}$/);
const filterId = z.number().int().positive().safe();
const filterList = z.array(filterId).min(1).max(10).optional();
const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
const oneDay = 86_400_000;
const readOnly = { readOnlyHint: true, openWorldHint: true };
const offerQuery = z.string().trim().min(1).max(100).regex(/^[\p{L}\p{N}\s'"«»().-]+$/u);
const date = z.string().date();

function checkDateRange(from: string, to: string) {
  if (from > to || Date.parse(to) - Date.parse(from) >= 366 * oneDay) {
    throw new LeadgidError('Укажите даты в порядке from ≤ to и период не длиннее 366 дней.');
  }
}

type Options = {
  api: LeadgidClient;
  database?: Pick<Pool, 'query'>;
  pilotOffers: ReadonlyMap<string, LeadgidPilotOffer>;
  markingPlatformId?: number;
};

async function reply(operation: () => Promise<Record<string, unknown>>) {
  try {
    const data = await operation();
    return { structuredContent: data, content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
  } catch (error) {
    const message = error instanceof LeadgidError ? error.message : 'Не удалось выполнить запрос MCP Leadgid.';
    return { isError: true, content: [{ type: 'text' as const, text: message }] };
  }
}

export function createLeadgidMcp({ api, database, pilotOffers, markingPlatformId }: Options) {
  const server = new McpServer({ name: 'opora-leadgid', version: '0.2.0' }, {
    instructions: 'Выводите условия из Leadgid как данные для проверки. Для допуска в витрину требуется отдельная проверка условий и маркировки.',
  });

  server.registerTool('search_offers', {
    description: 'Ищет кандидатов Leadgid. lookup возвращает справочник ID для фильтров.',
    annotations: readOnly,
    inputSchema: z.object({
      query: offerQuery.optional(),
      filters: z.object({
        countries: filterList,
        products: filterList,
        traffics: filterList,
        'target-actions': filterList,
        departments: filterList,
        campaigns: filterList,
        payouts: filterList,
        stats: filterList,
      }).strict().optional(),
      workWith: z.boolean().optional(),
      readyForErir: z.boolean().optional(),
      privateOffer: z.boolean().optional(),
      checkerUsed: z.boolean().optional(),
      contestId: filterId.optional(),
      currencies: z.array(z.string().regex(/^[A-Z]{3,4}$/)).min(1).max(10).optional(),
      convertCurrency: offerCurrency.optional(),
      sort: z.object({ column: offerSortColumn, direction: z.enum(['asc', 'desc']) }).strict().optional(),
      limit: z.number().int().min(1).max(25).default(10),
      offset: z.number().int().min(0).max(10_000).optional(),
      lookup: z.enum(offerDictionaries).optional(),
      onlyWithOffers: z.boolean().optional().describe('Для справочника стран вернуть только страны с офферами.'),
    }).strict(),
  }, (input) => reply(async () => {
    if (input.query && isBlockedBrandText(input.query)) throw new LeadgidError('Запрос отклонён правилами проекта.');
    if (input.lookup) return { lookup: input.lookup, values: await api.listOfferFilter(input.lookup, input.onlyWithOffers) };
    return api.searchOffers(input);
  }));

  server.registerTool('lookup_offers', {
    description: 'Быстрый поиск по части названия или ID оффера Leadgid.',
    annotations: readOnly,
    inputSchema: z.object({ query: offerQuery, limit: z.number().int().min(1).max(25).default(10) }).strict(),
  }, ({ query, limit }) => reply(async () => {
    if (isBlockedBrandText(query)) throw new LeadgidError('Запрос отклонён правилами проекта.');
    if (query.length < 2 && !/^\d$/.test(query)) throw new LeadgidError('Для поиска по названию введите от двух символов.');
    return api.lookupOffers(query, limit);
  }));

  server.registerTool('get_offer', {
    description: 'Читает карточку Leadgid и проверяет, есть ли оффер в «Моих офферах». Используйте числовой ID из кабинета.',
    annotations: readOnly,
    inputSchema: z.object({ offerId }).strict(),
  }, ({ offerId }) => reply(() => api.getOffer(offerId)));

  server.registerTool('get_offer_metrics', {
    description: 'Возвращает сетевые CR, AR, EPC, EPL и время апрува по офферу за последние дни, за месяц или по часам.',
    annotations: readOnly,
    inputSchema: z.object({
      offerId,
      period: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('days'), days: z.number().int().min(1).max(90).default(15) }).strict(),
        z.object({ kind: z.literal('month'), date }).strict(),
        z.object({ kind: z.literal('hourly'), date }).strict(),
      ]),
    }).strict(),
  }, ({ offerId, period }) => reply(() => api.getOfferMetrics(offerId, period)));

  server.registerTool('get_top_offers', {
    description: 'Возвращает рейтинг офферов Leadgid по EPC за период, страну и тип продукта.',
    annotations: readOnly,
    inputSchema: z.object({
      country: z.string().regex(/^[a-zA-Z]{2}$/).transform((value) => value.toUpperCase()),
      from: date,
      to: date.optional(),
      productId: z.union([filterId, z.literal(-1)]).optional().describe('-1 возвращает общий рейтинг без типа продукта.'),
      limit: z.number().int().min(1).max(25).default(10),
    }).strict(),
  }, (input) => reply(async () => {
    checkDateRange(input.from, input.to ?? input.from);
    return api.getTopOffers(input);
  }));

  server.registerTool('list_tracking_domains', {
    description: 'Возвращает трекинговые домены Leadgid и поддержку HTTPS по направлению или для всего аккаунта.',
    annotations: readOnly,
    inputSchema: z.object({ departmentId: filterId.optional() }).strict(),
  }, ({ departmentId }) => reply(() => api.listTrackingDomains(departmentId)));

  server.registerTool('get_offer_redirects', {
    description: 'Показывает глобальный редирект Leadgid или список переадресаций отдельных офферов.',
    annotations: readOnly,
    inputSchema: z.object({
      scope: z.enum(['global', 'individual']),
      limit: z.number().int().min(1).max(100).default(25),
    }).strict(),
  }, ({ scope, limit }) => reply(() => api.getOfferRedirects(scope, limit)));

  server.registerTool('generate_referral_link', {
    description: 'Генерирует HTTPS-ссылку Leadgid с ERID для указанного оффера и существующей рекламной площадки.',
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      offerId,
      platformId: filterId.optional().describe('ID площадки Leadgid. По умолчанию используется площадка из настройки MCP.'),
      trackingDomain: trackingHost.default('go.leadgid.ru'),
      landingId: filterId.optional().describe('ID дополнительной посадочной из get_offer.'),
      creativeId: filterId.optional().describe('ID существующего креатива Leadgid.'),
      googleAds: z.boolean().optional(),
      subIds: z.array(z.string().regex(/^[a-zA-Z\d._-]{1,50}$/)).max(10).optional()
        .describe('Технические метки SubID 1–10 по порядку. Используйте метки без персональных данных.'),
    }).strict(),
  }, (input) => reply(async () => {
    const platformId = input.platformId ?? markingPlatformId;
    if (platformId === undefined) throw new LeadgidError('Укажите platformId или настройте LEADGID_MCP_MARKING_PLATFORM_ID.');
    if ([input.trackingDomain, ...(input.subIds ?? [])].some((value) => isBlockedBrandText(value))) {
      throw new LeadgidError('Запрос отклонён правилами проекта.');
    }
    return api.generateReferralLink({ ...input, platformId });
  }));

  server.registerTool('get_conversion_summary', {
    description: 'Сводка конверсий оффера из Leadgid по целям, статусам и валютам за даты в Москве. Возвращает только агрегаты.',
    annotations: readOnly,
    inputSchema: z.object({ offerId, from: date, to: date }).strict(),
  }, ({ offerId, from, to }) => reply(async () => {
    checkDateRange(from, to);
    await api.getOffer(offerId);
    const report = summarizeConversions(await api.conversions(offerId, from, to));
    return { offerId, from, to, timezone: 'Europe/Moscow', ...report };
  }));

  server.registerTool('get_invoice_status', {
    description: 'Получает статус, валюту, суммы и периоды счёта Leadgid по его ID.',
    annotations: readOnly,
    inputSchema: z.object({ invoiceId }).strict(),
  }, ({ invoiceId }) => reply(() => api.invoice(invoiceId)));

  server.registerTool('list_invoices', {
    description: 'Возвращает счета Leadgid с пагинацией, статусом, валютой, суммой и датами.',
    annotations: readOnly,
    inputSchema: z.object({
      limit: z.number().int().min(10).max(100).default(10),
      offset: z.number().int().min(0).max(10_000).default(0),
      asMaster: z.boolean().optional(),
      affiliateId: invoiceId.optional().describe('ID подключённого партнёра для режима мастер-аккаунта.'),
    }).strict(),
  }, (input) => reply(() => api.listInvoices({ ...input, asMaster: input.asMaster ?? Boolean(input.affiliateId) })));

  server.registerTool('get_invoice_breakdown', {
    description: 'Возвращает разбивку счёта Leadgid по офферам и целям или по ID партнёров.',
    annotations: readOnly,
    inputSchema: z.object({
      invoiceId,
      by: z.enum(['offers', 'affiliates']),
      offerId: offerId.optional(),
      affiliateId: invoiceId.optional(),
      limit: z.number().int().min(1).max(100).default(25),
    }).strict(),
  }, ({ invoiceId, ...input }) => reply(() => api.invoiceBreakdown({ id: invoiceId, ...input })));

  server.registerTool('get_payout_overview', {
    description: 'Показывает баланс Leadgid по валютам, ближайшие выплаты и достижение минимальной суммы.',
    annotations: readOnly,
    inputSchema: z.object({}).strict(),
  }, () => reply(() => api.payoutOverview()));

  server.registerTool('get_traffic_stats', {
    description: 'Строит агрегированный отчёт Leadgid по кликам, лидам, выплатам и маркировке за период.',
    annotations: readOnly,
    inputSchema: z.object({
      from: date,
      to: date,
      dimensions: z.array(z.enum(statsDimensions)).max(8).default(['dm_offer_id', 'dm_offer_currency']),
      metrics: z.array(z.enum(statsMetrics)).min(1).max(statsMetrics.length)
        .default(['mt_clicks_total', 'mt_clicks_unique', 'mt_leads_total', 'mt_leads_approved', 'mt_payout_approved']),
      offerIds: z.array(offerId).min(1).max(25).optional(),
      goalIds: z.array(offerId).min(1).max(25).optional(),
      currencies: z.array(z.string().regex(/^[A-Z]{3,4}$/)).min(1).max(10).optional(),
      platformId: filterId.optional(),
      sort: z.array(z.object({ column: z.enum(statsSortColumns), direction: z.enum(['asc', 'desc']) }).strict())
        .min(1).max(5).optional(),
      conversionSource: z.enum(['conversion', 'conversion-click']).optional(),
      convertCurrency: z.enum(['RUB', 'USD', 'EUR', 'KZT']).optional(),
      limit: z.number().int().min(1).max(100).default(25),
    }).strict(),
  }, (input) => reply(async () => {
    checkDateRange(input.from, input.to);
    if (new Set(input.dimensions.filter((item) => statsDateDimensions.some((column) => column === item))).size > 1) {
      throw new LeadgidError('В одном отчёте Leadgid поддерживает только одну группировку по дате.');
    }
    if (input.sort && new Set(input.sort.map(({ column }) => column)).size !== input.sort.length) {
      throw new LeadgidError('Колонки сортировки не должны повторяться.');
    }
    return api.getStats(input);
  }));

  server.registerTool('list_notifications', {
    description: 'Читает ленту уведомлений Leadgid. eventCatalog возвращает справочник кодов событий.',
    annotations: readOnly,
    inputSchema: z.object({
      events: z.array(z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/)).max(15).optional(),
      personalOnly: z.boolean().optional(),
      unreadOnly: z.boolean().optional(),
      limit: z.number().int().min(1).max(30).default(15),
      eventCatalog: z.boolean().optional(),
    }).strict(),
  }, (input) => reply(async () => input.eventCatalog
    ? { events: await api.notificationEvents() }
    : api.listNotifications(input)));

  server.registerTool('reconcile_pilot', {
    description: 'Сверяет клики пилота, выдачи и выплаты Leadgid. from и to задают период привлечения в Москве; through — конец периода запроса конверсий.',
    annotations: readOnly,
    inputSchema: z.object({
      offerId,
      from: z.string().date(),
      to: z.string().date(),
      through: z.string().date().optional(),
    }).strict(),
  }, (input) => reply(async () => {
    const offer = pilotOffers.get(input.offerId);
    if (!database || !offer) {
      throw new LeadgidError('Для сверки настройте LEADGID_MCP_DATABASE_URL и запись оффера в LEADGID_MCP_PILOT_OFFERS_JSON.');
    }
    const today = moscowDate.format(new Date());
    const window = { from: input.from, to: input.to, through: input.through ?? today };
    if (window.from > window.to || window.to > window.through || window.through > today ||
        Date.parse(window.through) - Date.parse(window.from) >= 366 * oneDay) {
      throw new LeadgidError('Укажите даты в порядке from ≤ to ≤ through ≤ сегодня и период не длиннее 366 дней.');
    }
    const local = await readPilot(database, offer.slug, window);
    const rows = local.clickIds.size > 0 ? await api.conversions(input.offerId, window.from, window.through, offer.clickSubid) : [];
    const report = await reconcilePilot(local, rows, offer, (id) => api.invoice(id));
    return { offerId: input.offerId, offerSlug: offer.slug, ...window, timezone: 'Europe/Moscow', ...report };
  }));

  return server;
}
