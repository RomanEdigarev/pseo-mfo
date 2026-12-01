import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { blockedBrandExamples } from '../../src/lib/__tests__/fixtures/blocked-brand-examples';
import { LeadgidClient } from './client';
import { createLeadgidMcp } from './server';

const fakeToken = 'fixture-token';

describe('Leadgid MCP tools', () => {
  it('serves the four read-only tools, searches offers and checks account access', async () => {
    const fetchLeadgid: typeof fetch = vi.fn(async (input, init) => {
      const url = new URL(String(input));
      expect(url.origin).toBe('https://api.leadgid.com');
      expect(new Headers(init?.headers).get('X-ACCOUNT-TOKEN')).toBe(fakeToken);
      expect(init?.redirect).toBe('error');
      if (url.pathname.endsWith('/offers/2973')) {
        expect(url.searchParams.get('legacy_id')).toBe('1');
        expect(url.searchParams.get('show_default_erid')).toBe('true');
        return Response.json({ data: {
          legacy_id: 2973, name: 'Пилотный заём', default_erid: 'Ab012Cd345',
          affiliate_status: 'approved', confirmations: { requires_advertiser_approval: true },
          goals: [{ id: 12478, name: 'Выдача', payout: { model: 'cpa', type: 'fixed', currency: 'RUB', amount: 2185 } }],
          description: '<p>Контекстная реклама разрешена</p> https://partner.invalid/private',
          privateAccount: 'sensitive-fixture',
        } });
      }
      if (url.pathname.endsWith('/offers')) {
        if (url.searchParams.get('work_with') === 'true') {
          expect(url.searchParams.get('search')).toBe('2973');
          return Response.json({ data: [{ legacy_id: 2973, name: 'Пилотный заём' }] });
        }
        expect(url.searchParams.getAll('country[]')).toEqual(['1']);
        return Response.json({
          meta: { total: 3 },
          data: [
            { legacy_id: 2973, name: 'Пилотный заём' },
            { legacy_id: 12, name: blockedBrandExamples[0] },
            { legacy_id: 13, name: 'Иной оффер', offer_url: encodeURIComponent(blockedBrandExamples[2] ?? '') },
          ],
        });
      }
      if (url.pathname.endsWith('/notifications/events')) {
        return Response.json({ data: [{
          category: { value: 'offers', name: 'Офферы' },
          events: [{ value: 'sample_event', name: 'Смена условий' }],
        }] });
      }
      if (url.pathname.endsWith('/notifications')) {
        expect(url.searchParams.getAll('events')).toEqual(['sample_event']);
        expect(url.searchParams.get('is_read')).toBe('false');
        return Response.json({
          data: [{ id: 21, event: 'sample_event', category: 'Офферы', message: '<p>Смена условий</p>', created_at: '2026-12-01' }],
        });
      }
      return Response.json({}, { status: 404 });
    });

    const server = createLeadgidMcp({ api: new LeadgidClient(fakeToken, fetchLeadgid), pilotOffers: new Map() });
    const client = new Client({ name: 'leadgid-mcp-tests', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(['get_offer', 'list_notifications', 'reconcile_pilot', 'search_offers']);
      expect(tools.every(({ annotations }) => annotations?.readOnlyHint === true)).toBe(true);

      const search = await client.callTool({ name: 'search_offers', arguments: { filters: { countries: [1] } } });
      expect(search.structuredContent).toMatchObject({ offers: [{ id: '2973', name: 'Пилотный заём' }], leadgidTotal: 3 });
      const offer = await client.callTool({ name: 'get_offer', arguments: { offerId: '2973' } });
      expect(offer.structuredContent).toMatchObject({
        inMyOffers: true, affiliateStatus: 'approved', requiresAdvertiserApproval: true,
        erid: 'Ab012Cd345', terms: 'Контекстная реклама разрешена',
        goals: [{ id: '12478', name: 'Выдача', currency: 'rub', payout: '2185.00' }],
      });
      expect(JSON.stringify(offer)).not.toContain('sensitive-fixture');
      expect(JSON.stringify(offer)).not.toContain('partner.invalid');

      const events = await client.callTool({ name: 'list_notifications', arguments: { eventCatalog: true } });
      expect(events.structuredContent).toMatchObject({ events: [{ code: 'sample_event', categories: ['Офферы'] }] });
      const notes = await client.callTool({
        name: 'list_notifications', arguments: { unreadOnly: true, events: ['sample_event'] },
      });
      expect(notes.structuredContent).toMatchObject({ notifications: [{ id: '21', message: 'Смена условий' }] });
      const blocked = await client.callTool({ name: 'search_offers', arguments: { query: blockedBrandExamples[0] } });
      expect(blocked.isError).toBe(true);
      const unconfigured = await client.callTool({
        name: 'reconcile_pilot', arguments: { offerId: '2973', from: '2026-12-01', to: '2026-12-01' },
      });
      expect(unconfigured.isError).toBe(true);
      expect(fetchLeadgid).toHaveBeenCalledTimes(5);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it('paginates conversions over the documented report endpoint', async () => {
    const offerId = '2973';
    const headers = { 'content-type': 'application/json' };
    const oneRow = {
      conversion_id: 1, offer_id: Number(offerId), goal_id: 11,
      currency: 'RUB', payout: '25.1200', status: 'approved', subid1: null,
    };
    const fetchLeadgid: typeof fetch = vi.fn(async (input, init) => {
      expect(new URL(String(input)).pathname).toBe('/conversions/v1/affiliates/report');
      const payload = z.object({
        filters: z.array(z.object({ column: z.string(), values: z.array(z.number()) })),
        columns: z.array(z.string()),
        timezone: z.string(),
        paging: z.object({ offset: z.number() }),
      }).parse(JSON.parse(String(init?.body)));
      expect(payload.filters).toEqual([{ column: 'offer_id', values: [2973] }]);
      expect(payload.columns).toContain('subid1');
      expect(payload.columns).not.toContain('client_id');
      expect(payload.timezone).toBe('Europe/Moscow');
      const offset = payload.paging.offset;
      const data = Array.from({ length: offset === 0 ? 100 : 1 }, (_, idx) => ({ ...oneRow, conversion_id: offset + idx + 1 }));
      return Response.json({ meta: { total: 101 }, data }, { headers });
    });
    const rows = await new LeadgidClient(fakeToken, fetchLeadgid).conversions(offerId, '2026-12-01', '2026-12-06', 'subid1');
    expect(rows).toHaveLength(101);
    expect(rows.at(-1)).toMatchObject({ conversion_id: '101', payout: '25.12' });
    expect(fetchLeadgid).toHaveBeenCalledTimes(2);
  });

  it('returns a diagnostic when the network says the report is incomplete', async () => {
    const fetchLeadgid: typeof fetch = async () => Response.json({ meta: { total: 2 }, data: [] });
    await expect(new LeadgidClient(fakeToken, fetchLeadgid).conversions('2973', '2026-12-01', '2026-12-06', 'subid1'))
      .rejects.toThrow('неполную страницу');
  });
});
