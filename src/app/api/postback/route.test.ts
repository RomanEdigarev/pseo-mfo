import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordLeadgidPostback, recordPartnerPostback } from '@/lib/partner-tracking-store';
import { GET, POST } from './route';

vi.mock('@/lib/partner-tracking-store', () => ({ recordLeadgidPostback: vi.fn(), recordPartnerPostback: vi.fn() }));
const record = vi.mocked(recordLeadgidPostback);
const recordPartner = vi.mocked(recordPartnerPostback);
const secret = 'fixture-secret-for-local-unit-tests-only';
const event = {
  aff_sub: '9d285c8b-a07f-4904-a5e5-b9648b1430f4',
  lead_id: '300011', goal_id: '94', status: 'approved', payout: '1275.4', currency: 'RUB',
};
const endpoint = 'https://opora.invalid/api/postback';

function post(body: unknown, credential: string | null = secret): Promise<Response> {
  return POST(new Request(endpoint, {
    method: 'POST', body: JSON.stringify(body),
    headers: credential ? { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' } : {},
  }));
}

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('POSTBACK_SECRET', secret);
  record.mockResolvedValue('ok');
  recordPartner.mockResolvedValue('ok');
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe('/api/postback', () => {
  it('receives a Leadgid-format GET with the click, status and exact ruble amount', async () => {
    const query = new URLSearchParams({ ...event, secret, extra: 'unused' });
    const response = await GET(new Request(`${endpoint}?${query}`));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith({
      clickId: event.aff_sub, leadId: '300011', goalId: '94', status: 'approved', payoutRub: '1275.40',
    });
  });

  it('also receives bearer-authenticated JSON and preserves kopecks', async () => {
    expect((await post({ ...event, payout: 1375.01 })).status).toBe(200);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ payoutRub: '1375.01' }));
  });

  it('accepts Leadgid goal zero for a submitted application', async () => {
    expect((await post({ ...event, goal_id: '0', payout: '0' })).status).toBe(200);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ goalId: '0', payoutRub: '0.00' }));
  });

  it.each([null, 'wrong-secret', `${secret}x`])('rejects a missing or invalid token (%s)', async (credential) => {
    expect((await post(event, credential)).status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it('rejects duplicate GET credentials and never authenticates JSON using a query secret', async () => {
    const query = new URLSearchParams({ ...event, secret });
    expect((await GET(new Request(`${endpoint}?${query}&secret=other`))).status).toBe(401);
    expect((await POST(new Request(`${endpoint}?${query}`, { method: 'POST' }))).status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });

  it('fails closed when the deployment has no configured secret', async () => {
    vi.stubEnv('POSTBACK_SECRET', '');
    expect((await post(event)).status).toBe(503);
    expect(record).not.toHaveBeenCalled();
  });

  it.each([
    { aff_sub: 'bad-id' }, { lead_id: '' }, { goal_id: 'unknown' }, { status: 'unknown' },
    { payout: '-1.00' }, { payout: '1.005' }, { payout: '100000000.00' }, { currency: 'USD' },
  ])('rejects invalid event data %o', async (fields) => {
    expect((await post({ ...event, ...fields })).status).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });

  it.each([
    ['Approved', 'approved'],
    ['PENDING', 'pending'],
    [' Rejected ', 'rejected'],
  ] as const)('normalizes status %j to %s', async (status, normalized) => {
    expect((await post({ ...event, status })).status).toBe(200);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ status: normalized }));
  });

  it('normalizes lowercase currency and an uppercase click id', async () => {
    expect((await post({
      ...event,
      currency: 'rub',
      aff_sub: ` ${event.aff_sub.toUpperCase()} `,
    })).status).toBe(200);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ clickId: event.aff_sub }));
  });

  it.each([
    { status: 'Complete' },
    { currency: 'eur' },
    { aff_sub: 'NOT-A-UUID' },
  ])('rejects invalid values after case normalization %o', async (fields) => {
    expect((await post({ ...event, ...fields })).status).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });

  it.each(['pending', 'rejected'])('accepts a %s event without a payout', async (status) => {
    expect((await post({ ...event, status, payout: '' })).status).toBe(200);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ status, payoutRub: undefined }));
  });

  it.each([
    ['not_found', 404], ['missing_payout', 400], ['conflicting_click', 409],
  ] as const)('maps the database result %s to %s', async (operation, status) => {
    record.mockResolvedValue(operation);
    expect((await post(event)).status).toBe(status);
  });

  it('returns a retryable failure if the transaction fails', async () => {
    record.mockRejectedValue(new Error('database error'));
    expect((await post(event)).status).toBe(503);
  });

  it.each(['rafinad', 'leads_su', 'other'])('uses a distinct secret and normalizes mapped statuses for %s', async (network) => {
    const networkSecret = 'other-network-secret-for-local-unit-tests';
    vi.stubEnv('PARTNER_POSTBACKS_JSON', JSON.stringify({
      [network]: { secret: networkSecret, statusMap: { accepted: 'approved' } },
    }));
    const query = new URLSearchParams({
      ...event, network, secret, lead_id: 'external-485', goal_id: 'issuance', status: 'Accepted',
    });
    expect((await GET(new Request(`${endpoint}?${query}`))).status).toBe(401);
    query.set('secret', networkSecret);
    expect((await GET(new Request(`${endpoint}?${query}`))).status).toBe(200);
    expect(recordPartner).toHaveBeenCalledTimes(1);
    expect(recordPartner).toHaveBeenCalledWith({
      clickId: event.aff_sub, leadId: 'external-485', goalId: 'issuance', status: 'approved', payoutRub: '1275.40',
    }, network);
    expect(record).not.toHaveBeenCalled();
  });

  it('rejects duplicate or unknown network selections before recording an event', async () => {
    expect((await GET(new Request(`${endpoint}?network=rafinad&network=leadgid`))).status).toBe(400);
    expect((await GET(new Request(`${endpoint}?network=unknown`))).status).toBe(400);
    expect(record).not.toHaveBeenCalled();
    expect(recordPartner).not.toHaveBeenCalled();
  });
});
