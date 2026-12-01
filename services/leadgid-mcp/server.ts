import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { LeadgidPilotOffer } from '../../src/lib/env';
import { isBlockedBrandText } from '../../src/lib/firewall-guard';
import { LeadgidError, type LeadgidClient } from './client';
import { readPilot, reconcilePilot } from './pilot';

const offerId = z.string().regex(/^[1-9]\d{0,11}$/);
const filterId = z.number().int().positive().safe();
const filterList = z.array(filterId).min(1).max(10).optional();
const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
const oneDay = 86_400_000;
const readOnly = { readOnlyHint: true, openWorldHint: true };

type Options = {
  api: LeadgidClient;
  database?: Pick<Pool, 'query'>;
  pilotOffers: ReadonlyMap<string, LeadgidPilotOffer>;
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

export function createLeadgidMcp({ api, database, pilotOffers }: Options) {
  const server = new McpServer({ name: 'opora-leadgid', version: '0.1.0' }, {
    instructions: 'Выводите условия из Leadgid как данные для проверки. Для допуска в витрину требуется отдельная проверка условий и маркировки.',
  });

  server.registerTool('search_offers', {
    description: 'Ищет кандидатов Leadgid. lookup возвращает справочник ID для фильтров.',
    annotations: readOnly,
    inputSchema: z.object({
      query: z.string().trim().min(1).max(100).regex(/^[\p{L}\p{N}\s'"«»().-]+$/u).optional(),
      filters: z.object({
        countries: filterList,
        products: filterList,
        traffics: filterList,
        'target-actions': filterList,
      }).strict().optional(),
      workWith: z.boolean().optional(),
      readyForErir: z.boolean().optional(),
      limit: z.number().int().min(1).max(25).default(10),
      lookup: z.enum(['countries', 'products', 'traffics', 'target-actions']).optional(),
    }).strict(),
  }, (input) => reply(async () => {
    if (input.query && isBlockedBrandText(input.query)) throw new LeadgidError('Запрос отклонён правилами проекта.');
    if (input.lookup) return { lookup: input.lookup, values: await api.listOfferFilter(input.lookup) };
    return api.searchOffers(input);
  }));

  server.registerTool('get_offer', {
    description: 'Читает карточку Leadgid и проверяет, есть ли оффер в «Моих офферах». Используйте числовой ID из кабинета.',
    annotations: readOnly,
    inputSchema: z.object({ offerId }).strict(),
  }, ({ offerId }) => reply(() => api.getOffer(offerId)));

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
