import { z } from 'zod';
import { otherPartnerNetworks, partnerEventId, partnerEventStatus, type OtherPartnerNetwork } from './partner-networks';

const metrikaCounterId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().safe());
const leadgidGoalId = z.string().regex(/^(?:0|[1-9]\d{0,19})$/);
const partnerFields = z.object({
  affiliateUrl: z.string().trim().url(),
  erid: z.string(),
  officialTermsUrl: z.string().trim().url().optional(),
  mfo: z.object({
    trafficSources: z.array(z.string().trim().min(1)).nonempty(),
    firstIssuance: z.string().trim().min(1),
    repeatIssuance: z.string().trim().min(1),
    confirmationDays: z.number().int().nonnegative().nullable(),
  }).optional(),
});

const offerPartner = z.union([
  partnerFields.extend({
    network: z.literal('leadgid').optional(),
    leadgid: z.object({ payoutGoalIds: z.array(leadgidGoalId).nonempty() }).optional(),
    tracking: z.never().optional(),
  }),
  partnerFields.extend({
    network: z.enum(otherPartnerNetworks),
    leadgid: z.never().optional(),
    tracking: z.object({
      clickIdParam: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/).refine((value) => !/^erid$/i.test(value)),
      payoutGoalIds: z.array(partnerEventId).min(1).max(100).refine((ids) => new Set(ids).size === ids.length),
    }).strict(),
  }),
]);

export type OfferPartner = z.infer<typeof offerPartner>;

const networkPostback = z.object({
  secret: z.string().min(32),
  statusMap: z.record(z.string().regex(/^[a-z0-9_-]{1,40}$/), partnerEventStatus).optional(),
}).strict();

export function getPartnerPostback(network: OtherPartnerNetwork): z.infer<typeof networkPostback> | null {
  try {
    const config: unknown = JSON.parse(process.env.PARTNER_POSTBACKS_JSON ?? '{}');
    const parsed = z.record(z.unknown()).safeParse(config);
    if (!parsed.success) return null;
    const entry = networkPostback.safeParse(parsed.data[network]);
    return entry.success ? entry.data : null;
  } catch {
    return null;
  }
}

const leadgidPilotOffer = z.object({
  slug: z.string().max(100).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
  clickSubid: z.enum(['subid1', 'subid4']),
  firstGoalIds: z.array(leadgidGoalId).min(1),
  repeatGoalIds: z.array(leadgidGoalId),
  paidInvoiceStatuses: z.array(z.string().trim().min(1).max(80)).min(1).default(['paid']),
}).strict().refine(({ firstGoalIds, repeatGoalIds }) => {
  const all = [...firstGoalIds, ...repeatGoalIds];
  return new Set(all).size === all.length;
});

export type LeadgidPilotOffer = z.output<typeof leadgidPilotOffer>;

const leadgidMcpEnvSchema = z.object({
  LEADGID_MCP_TOKEN: z.string().trim().regex(/^[A-Za-z0-9._-]+$/),
  LEADGID_MCP_MARKING_PLATFORM_ID: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().safe()).optional(),
  LEADGID_MCP_DATABASE_URL: z.string().url().refine((value) => /^postgres(ql)?:/.test(value)).optional(),
  LEADGID_MCP_PILOT_OFFERS_JSON: z.string().default('{}'),
});

export function getLeadgidMcpEnv() {
  const result = leadgidMcpEnvSchema.safeParse({
    LEADGID_MCP_TOKEN: process.env.LEADGID_MCP_TOKEN,
    LEADGID_MCP_MARKING_PLATFORM_ID: process.env.LEADGID_MCP_MARKING_PLATFORM_ID || undefined,
    LEADGID_MCP_DATABASE_URL: process.env.LEADGID_MCP_DATABASE_URL || undefined,
    LEADGID_MCP_PILOT_OFFERS_JSON: process.env.LEADGID_MCP_PILOT_OFFERS_JSON || undefined,
  });
  if (!result.success) {
    throw new Error(`Invalid MCP environment: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  const env = result.data;
  const pilotOffers = z.record(z.string().regex(/^[1-9]\d{0,11}$/), leadgidPilotOffer);
  try {
    const data: unknown = JSON.parse(env.LEADGID_MCP_PILOT_OFFERS_JSON);
    return {
      token: env.LEADGID_MCP_TOKEN,
      markingPlatformId: env.LEADGID_MCP_MARKING_PLATFORM_ID,
      databaseUrl: env.LEADGID_MCP_DATABASE_URL,
      pilotOffers: new Map(Object.entries(pilotOffers.parse(data))),
    };
  } catch {
    throw new Error('Invalid MCP environment: LEADGID_MCP_PILOT_OFFERS_JSON');
  }
}

export function getOfferPartners(): ReadonlyMap<string, OfferPartner> {
  const configured = new Map<string, OfferPartner>();
  const raw = process.env.OFFER_PARTNERS_JSON;
  if (!raw) return configured;

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return configured;
  }

  const entries = z.record(z.unknown()).safeParse(data);
  if (entries.success) {
    for (const [slug, entry] of Object.entries(entries.data)) {
      const result = offerPartner.safeParse(entry);
      if (result.success) configured.set(slug, result.data);
    }
  }
  return configured;
}

const siteOrigin = z.string().url().transform((value, context) => {
  const url = new URL(value);
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password ||
    url.href !== `${url.origin}/`) {
    context.addIssue({ code: 'custom', message: 'Expected an HTTP(S) origin' });
    return z.NEVER;
  }
  return url.origin;
}).default('http://localhost:3000');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url().refine((value) => /^postgres(ql)?:/.test(value), 'Expected PostgreSQL URL').optional(),
  NEXT_PUBLIC_SITE_URL: siteOrigin,
  NEXT_PUBLIC_METRIKA_ID: z.string().optional(),
  LLM_PROVIDER: z.enum(['auto', 'gemini', 'openai']).default('auto'),
  LLM_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  LLM_MODEL: z.string().default('openai/gpt-4o-mini'),
  LLM_MOCK_MODE: z.enum(['true', 'false']).default('true'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_BASE_URL: z.string().url().default('https://generativelanguage.googleapis.com/v1beta'),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  NEWS_WEB_SEARCH_ENABLED: z.enum(['true', 'false']).default('true'),
  POSTBACK_SECRET: z.string().min(32).optional(),
}).superRefine((env, context) => {
  if (env.NODE_ENV === 'production' && !env.POSTBACK_SECRET) {
    context.addIssue({ code: 'custom', path: ['POSTBACK_SECRET'], message: 'Required in production' });
  }
  if (env.LLM_MOCK_MODE === 'false' && !env.LLM_API_KEY && !env.GEMINI_API_KEY) {
    context.addIssue({ code: 'custom', path: ['LLM_API_KEY'], message: 'Required for live LLM calls' });
  }
});

export type AppEnv = z.infer<typeof envSchema>;

export function resolveLlmProvider(env: AppEnv, requestedModel?: string): 'gemini' | 'openai' {
  if (env.LLM_PROVIDER === 'gemini') return 'gemini';
  if (env.LLM_PROVIDER === 'openai') return 'openai';
  if (env.GEMINI_API_KEY) return 'gemini';
  if (env.LLM_BASE_URL.includes('generativelanguage.googleapis.com')) return 'gemini';
  const effectiveModel = (requestedModel ?? env.LLM_MODEL).toLowerCase();
  if (effectiveModel.startsWith('gemini') || effectiveModel.startsWith('models/gemini')) {
    return 'gemini';
  }
  return 'openai';
}

export function getIndexNowKey(): string | null {
  const key = process.env.INDEXNOW_KEY;
  if (key === undefined || key === '') return null;
  if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) throw new Error('Invalid INDEXNOW_KEY');
  return key;
}

export function getMfoDirMaxWave(): 1 | 2 | 3 {
  const raw = process.env.MFO_DIR_MAX_WAVE?.trim();
  if (raw === '2') return 2;
  if (raw === '3') return 3;
  return 1;
}

export function getRevalidateSecret(): string | null {
  const secret = process.env.REVALIDATE_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

export interface NewsPipelineConfig {
  autoPublishCbrDigest: boolean;
  minCategoryIndexCount: number;
  webSearchEnabled: boolean;
  telegram: { botToken: string; chatId: string } | null;
}

export function getNewsPipelineConfig(): NewsPipelineConfig {
  const autoPublishCbrDigest = process.env.NEWS_AUTO_PUBLISH_CBR_DIGEST?.trim() === 'true';
  const webSearchEnabled = process.env.NEWS_WEB_SEARCH_ENABLED?.trim() !== 'false';
  const rawMin = process.env.NEWS_MIN_CATEGORY_INDEX_COUNT?.trim();
  const parsedMin = rawMin && /^[1-9]\d{0,2}$/.test(rawMin) ? Number.parseInt(rawMin, 10) : 5;
  const botToken = process.env.NEWS_TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.NEWS_TELEGRAM_CHAT_ID?.trim();
  return {
    autoPublishCbrDigest,
    minCategoryIndexCount: parsedMin,
    webSearchEnabled,
    telegram: botToken && chatId ? { botToken, chatId } : null,
  };
}

export function getSiteOrigin(): string {
  const { NEXT_PUBLIC_SITE_URL } = process.env;
  const result = siteOrigin.safeParse(NEXT_PUBLIC_SITE_URL || undefined);
  if (!result.success) throw new Error('Invalid environment: NEXT_PUBLIC_SITE_URL');
  return result.data;
}

export function getSiteContactEmail(): string | null {
  const { hostname } = new URL(getSiteOrigin());
  const domain = hostname.replace(/\.$/, '');
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/i.test(domain) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|example\.(?:com|org|net)|example-bfl\.ru)$/i.test(domain)) return null;
  return `info@${domain}`;
}

export function getMetrikaCounterId(): number | null {
  const { NEXT_PUBLIC_METRIKA_ID } = process.env;
  const value = metrikaCounterId.safeParse(NEXT_PUBLIC_METRIKA_ID);
  return value.success ? value.data : null;
}

export function hasDatabaseUrl(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getReleaseInfo(): { releaseSha: string; buildTime: string } {
  const releaseSha = process.env.APP_RELEASE_SHA?.trim() || 'unknown';
  const buildTime = process.env.APP_BUILD_TIME?.trim() || 'unknown';
  return { releaseSha, buildTime };
}

export type GscAuthConfig =
  | {
      mode: 'refresh_token';
      siteUrl: string;
      clientId: string;
      clientSecret: string;
      refreshToken: string;
    }
  | {
      mode: 'service_account';
      siteUrl: string;
      serviceAccountJson?: string;
      keyPath?: string;
    }
  | {
      mode: 'access_token';
      siteUrl: string;
      accessToken: string;
    };

export type SeoAnalyticsConfig = {
  gsc: GscAuthConfig | null;
  yandexWebmaster: { token: string; userId: string; hostId: string } | null;
  metrika: { token: string; counterId: number; offerClickGoalId: number } | null;
};

export function getSeoAnalyticsConfig(): SeoAnalyticsConfig {
  const gscSiteUrl = process.env.GSC_SITE_URL?.trim();
  const gscClientId = process.env.GSC_CLIENT_ID?.trim();
  const gscClientSecret = process.env.GSC_CLIENT_SECRET?.trim();
  const gscRefreshToken = process.env.GSC_REFRESH_TOKEN?.trim();
  const gscServiceAccountKeyPath = process.env.GSC_SERVICE_ACCOUNT_KEY_PATH?.trim();
  const gscServiceAccountJsonEnv = process.env.GSC_SERVICE_ACCOUNT_JSON?.trim();
  const gscAccessToken = process.env.GSC_ACCESS_TOKEN?.trim();

  let gsc: GscAuthConfig | null = null;
  if (gscSiteUrl) {
    if (gscClientId && gscClientSecret && gscRefreshToken) {
      gsc = {
        mode: 'refresh_token',
        siteUrl: gscSiteUrl,
        clientId: gscClientId,
        clientSecret: gscClientSecret,
        refreshToken: gscRefreshToken,
      };
    } else if (gscServiceAccountJsonEnv) {
      gsc = { mode: 'service_account', siteUrl: gscSiteUrl, serviceAccountJson: gscServiceAccountJsonEnv };
    } else if (gscServiceAccountKeyPath) {
      gsc = { mode: 'service_account', siteUrl: gscSiteUrl, keyPath: gscServiceAccountKeyPath };
    } else if (gscAccessToken) {
      gsc = { mode: 'access_token', siteUrl: gscSiteUrl, accessToken: gscAccessToken };
    }
  }

  const wmToken = process.env.YANDEX_WEBMASTER_TOKEN?.trim() || process.env.YW_TOKEN?.trim();
  const wmUserId = process.env.YANDEX_WEBMASTER_USER_ID?.trim();
  const wmHostId = process.env.YANDEX_WEBMASTER_HOST_ID?.trim();

  const metrikaToken = process.env.YANDEX_METRIKA_TOKEN?.trim() || process.env.YW_TOKEN?.trim();
  const rawCounterId = process.env.YANDEX_METRIKA_COUNTER_ID?.trim() || process.env.NEXT_PUBLIC_METRIKA_ID?.trim();
  const parsedCounterId = metrikaCounterId.safeParse(rawCounterId);
  const rawGoalId = process.env.YANDEX_METRIKA_OFFER_CLICK_GOAL_ID?.trim();
  const parsedGoalId = metrikaCounterId.safeParse(rawGoalId);

  return {
    gsc,
    yandexWebmaster: wmToken && wmUserId && wmHostId ? { token: wmToken, userId: wmUserId, hostId: wmHostId } : null,
    metrika:
      metrikaToken && parsedCounterId.success && parsedGoalId.success
        ? { token: metrikaToken, counterId: parsedCounterId.data, offerClickGoalId: parsedGoalId.data }
        : null,
  };
}

export function getEnv(): AppEnv {
  // Empty values in .env.example behave like missing optional settings.
  const values = Object.fromEntries(Object.entries(process.env).map(([key, value]) => [key, value === '' ? undefined : value]));
  const result = envSchema.safeParse(values);
  if (!result.success) {
    // Do not include input values (URLs and credentials) in diagnostics.
    throw new Error(`Invalid environment: ${result.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }
  return result.data;
}

export function getDatabaseUrl(): string {
  const url = getEnv().DATABASE_URL;
  if (!url) throw new Error('Missing environment variable: DATABASE_URL');
  return url;
}
