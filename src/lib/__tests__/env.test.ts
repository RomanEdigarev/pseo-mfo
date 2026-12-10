import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDatabaseUrl, getEnv, getOfferPartners, getSiteContactEmail, getSiteOrigin } from '../env';

beforeEach(() => {
  for (const key of ['DATABASE_URL', 'LLM_API_KEY', 'LLM_MOCK_MODE', 'POSTBACK_SECRET', 'OFFER_PARTNERS_JSON', 'NEXT_PUBLIC_SITE_URL']) {
    vi.stubEnv(key, undefined);
  }
  vi.stubEnv('NODE_ENV', 'test');
});

afterEach(() => vi.unstubAllEnvs());

describe('environment validation', () => {
  it('defaults to mock mode without requiring database access', () => {
    expect(getEnv().LLM_MOCK_MODE).toBe('true');
    expect(getEnv().POSTBACK_SECRET).toBeUndefined();
    expect(() => getDatabaseUrl()).toThrow('DATABASE_URL');
  });

  it('requires a PostgreSQL URL when accessing the database', () => {
    vi.stubEnv('DATABASE_URL', 'https://example.com');
    expect(() => getDatabaseUrl()).toThrow('DATABASE_URL');
    vi.stubEnv('DATABASE_URL', 'postgresql://localhost:5432/test');
    expect(getDatabaseUrl()).toBe('postgresql://localhost:5432/test');
  });

  it('normalizes the configured canonical origin and rejects URLs with credentials, paths or parameters', () => {
    expect(getSiteOrigin()).toBe('http://localhost:3000');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://Example.ORG:443/');
    expect(getSiteOrigin()).toBe('https://example.org');

    for (const url of ['https://user@example.org', 'https://example.org/path', 'https://example.org/?preview=1', 'ftp://example.org']) {
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', url);
      expect(() => getSiteOrigin()).toThrow('NEXT_PUBLIC_SITE_URL');
    }
  });

  it('rejects production without a private postback secret', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => getEnv()).toThrow('POSTBACK_SECRET');
    vi.stubEnv('POSTBACK_SECRET', 'x'.repeat(32));
    expect(getEnv().NODE_ENV).toBe('production');
  });

  it('publishes contacts for the configured domain only', () => {
    expect(getSiteContactEmail()).toBeNull();
    for (const origin of ['http://127.0.0.1:3000', 'https://example.com', 'https://www.example-bfl.ru']) {
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', origin);
      expect(getSiteContactEmail()).toBeNull();
    }
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://OPORA-AUDIT.RU:443/');
    expect(getSiteContactEmail()).toBe('info@opora-audit.ru');
  });

  it('requires an API key before enabling live LLM calls', () => {
    vi.stubEnv('LLM_MOCK_MODE', 'false');
    expect(() => getEnv()).toThrow('LLM_API_KEY');
    vi.stubEnv('LLM_API_KEY', 'test-credential');
    expect(getEnv().LLM_MOCK_MODE).toBe('false');
  });

  it('accepts empty optional values from the example environment', () => {
    vi.stubEnv('POSTBACK_SECRET', '');
    vi.stubEnv('LLM_API_KEY', '');
    expect(getEnv().POSTBACK_SECRET).toBeUndefined();
    expect(getEnv().LLM_API_KEY).toBeUndefined();
  });

  it('does not expose invalid secret values in diagnostics', () => {
    vi.stubEnv('POSTBACK_SECRET', 'private-value');
    expect(() => getEnv()).toThrow('Invalid environment: POSTBACK_SECRET');
    try { getEnv(); } catch (error: unknown) {
      expect(String(error)).not.toContain('private-value');
    }
  });

  it('parses complete partner records independently and keeps the catalog unconfigured by default', () => {
    expect(getOfferPartners().size).toBe(0);
    vi.stubEnv('OFFER_PARTNERS_JSON', '{wrong');
    expect(getOfferPartners().size).toBe(0);

    const base = { affiliateUrl: 'https://partner.internal/click', erid: '2VtzQw12' };
    const mfo = { trafficSources: ['SEO'], firstIssuance: 'За выдачу', repeatIssuance: 'Без оплаты', confirmationDays: 30 };
    vi.stubEnv('OFFER_PARTNERS_JSON', JSON.stringify({
      complete: { ...base, mfo },
      missingRepeat: { ...base, mfo: { ...mfo, repeatIssuance: undefined } },
      noTraffic: { ...base, mfo: { ...mfo, trafficSources: [] } },
      missingTime: { ...base, mfo: { ...mfo, confirmationDays: undefined } },
    }));
    expect([...getOfferPartners()]).toEqual([['complete', { ...base, mfo }]]);
  });

  it('accepts zero as a valid Leadgid goal ID in payoutGoalIds', () => {
    const base = { affiliateUrl: 'https://go.leadgid.ru/aff_c?offer_id=6308', erid: 'LjN8KZ1ZS', network: 'leadgid' };
    vi.stubEnv('OFFER_PARTNERS_JSON', JSON.stringify({
      validZero: { ...base, leadgid: { payoutGoalIds: ['0', '7343'] } },
      invalidLeadingZero: { ...base, leadgid: { payoutGoalIds: ['01'] } },
    }));
    expect([...getOfferPartners()].map(([slug, partner]) => [slug, partner.leadgid?.payoutGoalIds])).toEqual([
      ['validZero', ['0', '7343']],
    ]);
  });
});
