import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { blockedBrandExamples } from '../../src/lib/__tests__/fixtures/blocked-brand-examples';
import { LeadgidClient } from './client';
import { createLeadgidMcp } from './server';

const fakeToken = 'fixture-token';

describe('Leadgid MCP tools', () => {
  it('discovers the tools, searches offers and checks account access', async () => {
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
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'generate_referral_link', 'get_conversion_summary', 'get_invoice_breakdown', 'get_invoice_status',
        'get_offer', 'get_offer_metrics', 'get_offer_redirects', 'get_payout_overview', 'get_top_offers',
        'get_traffic_stats', 'list_invoices', 'list_notifications', 'list_tracking_domains',
        'lookup_offers', 'reconcile_pilot', 'search_offers',
      ]);
      expect(tools.filter(({ annotations }) => annotations?.readOnlyHint === false).map(({ name }) => name))
        .toEqual(['generate_referral_link']);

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

  it('uses the cabinet offer ID and returns a marked HTTPS link only for that platform', async () => {
    const fetchLeadgid: typeof fetch = vi.fn(async (input, init) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/offers/2973')) {
        return Response.json({ data: {
          id: 18, legacy_id: 2973, name: 'Онлайн-заём', status: 'active', ready_for_erir: true,
          default_erid: 'Ab012Cd345',
        } });
      }
      expect(path).toBe('/offers/v1/affiliates/offers/2973/ref-url');
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({
        tracking_domain: 'go.leadgid.ru',
        marking_link: true,
        marking_platform: 12,
        marking_creative: 14,
        subid1: 'organic',
      });
      return Response.json({ data: { link: 'https://go.leadgid.ru/aff_c?offer_id=2973&p=12&erid=Sp456Xy789' } });
    });
    const server = createLeadgidMcp({ api: new LeadgidClient(fakeToken, fetchLeadgid), pilotOffers: new Map() });
    const client = new Client({ name: 'leadgid-mcp-tests', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    try {
      const result = await client.callTool({
        name: 'generate_referral_link', arguments: { offerId: '2973', platformId: 12, creativeId: 14, subIds: ['organic'] },
      });
      expect(result.structuredContent).toMatchObject({ offerId: '2973', erid: 'Sp456Xy789', matchesDefaultErid: false });
      const missingPlatform = await client.callTool({ name: 'generate_referral_link', arguments: { offerId: '2973' } });
      expect(missingPlatform.isError).toBe(true);
      expect(fetchLeadgid).toHaveBeenCalledTimes(2);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it.each([
    'https://go.leadgid.ru/aff_c?offer_id=2973&p=12',
    'https://go.leadgid.ru/aff_c?offer_id=2973&p=12&p=99&erid=Ab012Cd345',
    'https://go.leadgid.ru/aff_c?offer_id=18&p=12&erid=Ab012Cd345',
    'https://other-tracker.invalid/aff_c?offer_id=2973&p=12&erid=Ab012Cd345',
  ])('rejects an unverified link from Leadgid', async (link) => {
    const api = new LeadgidClient(fakeToken, async (url) => Response.json({
      data: String(url).endsWith('/ref-url') ? { link }
        : { legacy_id: 2973, name: 'Онлайн-заём', status: 'active', ready_for_erir: true },
    }));
    await expect(api.generateReferralLink({ offerId: '2973', platformId: 12, trackingDomain: 'go.leadgid.ru' }))
      .rejects.toThrow('не вернул HTTPS-ссылку с ERID');
  });

  it('paginates the network offer list without skipping offers filtered by the firewall', async () => {
    const api = new LeadgidClient(fakeToken, async (input) => {
      const url = new URL(String(input));
      expect(url.searchParams.get('limit')).toBe('5');
      expect(url.searchParams.get('offset')).toBe('2');
      expect(url.searchParams.get('department[]')).toBe('1');
      return Response.json({ data: [
        { legacy_id: 10, name: blockedBrandExamples[0] },
        { legacy_id: 11, name: 'Предложение номер один' },
        { legacy_id: 12, name: 'Следующее предложение' },
      ] });
    });
    const result = await api.searchOffers({ limit: 2, offset: 2, filters: { departments: [1] } });
    expect(result).toMatchObject({ offset: 2, nextOffset: 4, offers: [{ id: '11' }] });
  });

  it('projects day and hour metrics without returning other provider fields', async () => {
    const api = new LeadgidClient(fakeToken, async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/metrics-hourly')) {
        expect(url.searchParams.get('date')).toBe('2026-12-01');
        return Response.json({ data: { '2026-12-01': [{ hour: 1, approval_time: '22', extra: 'server-only value' }] } });
      }
      if (url.pathname.endsWith('/metrics-daily/days')) {
        expect(url.searchParams.get('days')).toBe('5');
        return Response.json({ data: { '2026-12-01': { cr: 12, epc: '45.12' } } });
      }
      return Response.json({ data: { legacy_id: 2973, name: 'Онлайн-заём' } });
    });
    const days = await api.getOfferMetrics('2973', { kind: 'days', days: 5 });
    expect(days.dates).toMatchObject([{ date: '2026-12-01', crPct: 12, epc: 45.12 }]);
    const hours = await api.getOfferMetrics('2973', { kind: 'hourly', date: '2026-12-01' });
    expect(hours.dates).toMatchObject([{ date: '2026-12-01', hours: [{ hour: 1, approvalTimeSeconds: 22 }] }]);
    expect(JSON.stringify(hours)).not.toContain('server-only value');
  });

  it('strips undesired fields and distinguishes currencies in traffic reports', async () => {
    const api = new LeadgidClient(fakeToken, async (input, init) => {
      expect(new URL(String(input)).pathname).toBe('/stats/v1/affiliates/stats');
      expect(JSON.parse(String(init?.body))).toMatchObject({
        columns: ['dm_offer_id', 'mt_payout_approved', 'dm_offer_currency'],
        filters: [
          { column: 'dm_lead_date', operator: 'between', values: ['2026-12-01', '2026-12-02'] },
          { column: 'dm_offer_id', operator: 'in', values: [2973] },
          { column: 'dm_erir_platform_id', operator: 'eq', values: [12] },
        ],
      });
      expect(new Headers(init?.headers).get('conversions-source-type')).toBe('conversion-click');
      return Response.json({ data: {
        report: [
          { dm_offer_id: 2973, dm_offer_currency: 'RUB', mt_payout_approved: '1456.50', dm_aff_sub1: 'private' },
          { dm_offer_id: 19, dm_offer_name: blockedBrandExamples[0], dm_offer_currency: 'RUB', mt_payout_approved: '23' },
        ],
        summary: { mt_payout_approved: 1479.5 },
      } });
    });
    const report = await api.getStats({
      from: '2026-12-01', to: '2026-12-02', dimensions: ['dm_offer_id'], metrics: ['mt_payout_approved'],
      offerIds: ['2973'], platformId: 12, conversionSource: 'conversion-click', limit: 25,
    });
    expect(report.rows).toEqual([{ dm_offer_id: 2973, dm_offer_currency: 'RUB', mt_payout_approved: '1456.50' }]);
    expect(report.rowCount).toBe(2);
    expect(report.summary).toMatchObject([{ mt_payout_approved: null }]);
  });

  it('projects invoice summaries and omits partner names from the breakdown', async () => {
    const api = new LeadgidClient(fakeToken, async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/affiliates')) {
        return Response.json({ data: [{ affiliate_id: 17, affiliate_name: 'Private identity', leads_num: 2, payout: 42.25 }] });
      }
      return Response.json({ data: [{ id: 71, status: 'paid', currency: 'RUB', total_amount: '42.25' }] });
    });
    const page = await api.listInvoices({ limit: 10, offset: 0 });
    expect(page.invoices).toMatchObject([{ id: '71', status: 'paid', totalAmount: '42.25', currency: 'RUB' }]);
    const result = await api.invoiceBreakdown({ id: '71', by: 'affiliates', limit: 25 });
    expect(result.rows).toEqual([{ affiliateId: '17', leadCount: 2, payout: '42.25' }]);
    expect(JSON.stringify(result)).not.toContain('Private identity');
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
