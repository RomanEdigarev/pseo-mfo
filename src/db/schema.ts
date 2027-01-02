import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgEnum,
  serial,
  bigserial,
  bigint,
  text,
  integer,
  numeric,
  boolean,
  timestamp,
  date,
  real,
  jsonb,
  uuid,
  index,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  NewsArticleContent,
  NewsMatchedMetadata,
  NewsQualityReport,
} from '../lib/news/types';
import type { OfferMetadata } from '../lib/offer-metadata';
import { partnerNetworks } from '../lib/partner-networks';

export const offerCategoryEnum = pgEnum('offer_category', [
  'bfl',
  'refinance',
  'credit_card',
  'mfo',
  'debit_card',
]);

export const pageClusterEnum = pgEnum('page_cluster', [
  'calculator',
  'bfl_city',
  'scenario',
  'mfo_intent',
]);

export const clickStatusEnum = pgEnum('click_status', [
  'clicked',
  'pending',
  'approved',
  'rejected',
]);
export const partnerNetworkEnum = pgEnum('partner_network', partnerNetworks);

export type PayoutMethod = 'card_mir' | 'card_visa_mc' | 'sbp' | 'yoomoney' | 'bank_account';

export const geoEntities = pgTable(
  'geo_entities',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(),
    cityName: text('city_name').notNull(),
    cityPrepositional: text('city_prepositional').notNull(),
    regionName: text('region_name').notNull(),
    population: integer('population').notNull(),
    arbitrationCourtName: text('arbitration_court_name').notNull(),
    arbitrationCourtAddress: text('arbitration_court_address').notNull(),
    livingWageRub: integer('living_wage_rub').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('geo_entities_slug_idx').on(table.slug)]
);

export const offers = pgTable(
  'offers',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(),
    category: offerCategoryEnum('category').notNull(),
    title: text('title').notNull(),
    badge: text('badge'),
    legalEntity: text('legal_entity').notNull(),
    inn: text('inn').notNull(),
    erid: text('erid').notNull(),
    minAmountRub: integer('min_amount_rub').notNull(),
    maxAmountRub: integer('max_amount_rub').notNull(),
    minTermDays: integer('min_term_days').default(7).notNull(),
    maxTermDays: integer('max_term_days').default(30).notNull(),
    dailyRatePct: numeric('daily_rate_pct', { precision: 6, scale: 4 }).default('0.80').notNull(),
    rateText: text('rate_text').notNull(),
    pskText: text('psk_text').notNull(),
    mfoScoringTerms: jsonb('mfo_scoring_terms'),
    isZeroPercentFirstLoan: boolean('is_zero_percent_first_loan').default(false).notNull(),
    acceptsBadCredit: boolean('accepts_bad_credit').default(false).notNull(),
    isRoundTheClock: boolean('is_round_the_clock').default(true).notNull(),
    noPhoneCalls: boolean('no_phone_calls').default(false).notNull(),
    ageMin: integer('age_min').default(18).notNull(),
    ageMax: integer('age_max').default(75).notNull(),
    approvalRatePct: integer('approval_rate_pct').default(75).notNull(),
    payoutMethods: jsonb('payout_methods').$type<PayoutMethod[]>().default(['card_mir', 'sbp']).notNull(),
    features: jsonb('features').$type<string[]>().default([]).notNull(),
    cbrRegistryNumber: text('cbr_registry_number'),
    cbrComplaintsPer100k: real('cbr_complaints_per_100k'),
    termsVerifiedAt: date('terms_verified_at'),
    intentTags: jsonb('intent_tags').$type<NonNullable<OfferMetadata['intentTags']>>().default([]).notNull(),
    approvalProfile: jsonb('approval_profile').$type<NonNullable<OfferMetadata['approvalProfile']>>(),
    affiliateUrl: text('affiliate_url').notNull(),
    epcRub: numeric('epc_rub', { precision: 10, scale: 2 }).default('0.00').notNull(),
    expectedPayoutRub: numeric('expected_payout_rub', { precision: 10, scale: 2 }).default('0.00').notNull(),
    priorityWeight: integer('priority_weight').default(100).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('offers_slug_idx').on(table.slug),
    index('offers_category_active_idx').on(table.category, table.isActive),
    index('offers_mfo_filters_idx').on(
      table.category,
      table.isActive,
      table.isZeroPercentFirstLoan,
      table.acceptsBadCredit
    ),
  ]
);

export type PseoPageContentJson = import('../lib/pseo/page-record').PublishedPage['contentJson'];

export interface PageFilterRulesJson {
  categories: Array<'bfl' | 'refinance' | 'credit_card' | 'mfo'>;
  targetAmountRub?: number;
  targetTermDays?: number;
  minAmountRub?: number;
  maxAmountRub?: number;
  zeroPercentOnly?: boolean;
  badCreditOk?: boolean;
  roundTheClockOnly?: boolean;
  noPhoneCallsOnly?: boolean;
  nonResidentOnly?: boolean;
  payoutMethod?: PayoutMethod;
  defaultCalculator: 'bfl' | 'mfo_cap' | 'mfo_scoring';
}

export const pages = pgTable(
  'pages',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(),
    cluster: pageClusterEnum('cluster').notNull(),
    geoSlug: text('geo_slug').references(() => geoEntities.slug, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    h1: text('h1').notNull(),
    contentJson: jsonb('content_json').$type<PseoPageContentJson>().notNull(),
    filterRulesJson: jsonb('filter_rules_json').$type<PageFilterRulesJson>().notNull(),
    isPublished: boolean('is_published').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('pages_slug_idx').on(table.slug),
    index('pages_cluster_pub_idx').on(table.cluster, table.isPublished),
  ]
);

export const clickLogs = pgTable(
  'click_logs',
  {
    id: serial('id').primaryKey(),
    clickId: uuid('click_id').defaultRandom().notNull(),
    offerId: integer('offer_id')
      .notNull()
      .references(() => offers.id, { onDelete: 'cascade' }),
    pageSlug: text('page_slug').notNull(),
    campaign: text('campaign'),
    calcSegment: text('calc_segment').default('direct').notNull(),
    position: integer('position').default(1).notNull(),
    status: clickStatusEnum('status').default('clicked').notNull(),
    payoutRub: numeric('payout_rub', { precision: 10, scale: 2 }).default('0.00').notNull(),
    leadgidPayoutGoalIds: jsonb('leadgid_payout_goal_ids').$type<string[]>(),
    network: partnerNetworkEnum('network').default('leadgid').notNull(),
    payoutGoalIds: jsonb('payout_goal_ids').$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('click_logs_click_id_idx').on(table.clickId),
    index('click_logs_offer_created_idx').on(table.offerId, table.createdAt),
  ]
);

export const leadgidConversions = pgTable(
  'leadgid_conversions',
  {
    id: serial('id').primaryKey(),
    leadId: text('lead_id').notNull(),
    goalId: text('goal_id').notNull(),
    network: partnerNetworkEnum('network').default('leadgid').notNull(),
    clickId: uuid('click_id').notNull().references(() => clickLogs.clickId, { onDelete: 'cascade' }),
    status: clickStatusEnum('status').notNull(),
    payoutRub: numeric('payout_rub', { precision: 10, scale: 2 }).notNull(),
  },
  (table) => [
    uniqueIndex('partner_conversions_network_lead_goal_idx').on(table.network, table.leadId, table.goalId),
    index('leadgid_conversions_click_idx').on(table.clickId),
  ]
);

export const seoSyncRuns = pgTable(
  'seo_sync_runs',
  {
    id: serial('id').primaryKey(),
    runId: text('run_id').notNull(),
    source: text('source').notNull(),
    status: text('status').notNull(),
    watermarkDate: date('watermark_date'),
    rowsUpserted: integer('rows_upserted').default(0).notNull(),
    errorCode: text('error_code'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('seo_sync_runs_run_id_idx').on(table.runId),
    index('seo_sync_runs_source_started_idx').on(table.source, table.startedAt),
  ]
);

export const seoSearchDaily = pgTable(
  'seo_search_daily',
  {
    id: serial('id').primaryKey(),
    date: date('date').notNull(),
    engine: text('engine').notNull(),
    canonicalPath: text('canonical_path').notNull(),
    query: text('query'),
    device: text('device').default('ALL').notNull(),
    impressions: integer('impressions').default(0).notNull(),
    clicks: integer('clicks').default(0).notNull(),
    ctr: real('ctr').default(0).notNull(),
    position: real('position').default(0).notNull(),
  },
  (table) => [
    unique('seo_search_daily_natural_idx').on(table.date, table.engine, table.canonicalPath, table.query, table.device).nullsNotDistinct(),
    index('seo_search_daily_path_date_idx').on(table.canonicalPath, table.date),
  ]
);

export const seoIndexSnapshots = pgTable(
  'seo_index_snapshots',
  {
    id: serial('id').primaryKey(),
    checkedAt: timestamp('checked_at', { withTimezone: true }).notNull(),
    engine: text('engine').notNull(),
    canonicalPath: text('canonical_path').notNull(),
    verdict: text('verdict').notNull(),
    excludedReason: text('excluded_reason'),
    canonicalDeclared: text('canonical_declared'),
    canonicalSelected: text('canonical_selected'),
    lastCrawlAt: timestamp('last_crawl_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('seo_index_snapshots_natural_idx').on(table.checkedAt, table.engine, table.canonicalPath),
    index('seo_index_snapshots_path_idx').on(table.canonicalPath, table.checkedAt),
  ]
);

export const seoMetrikaDaily = pgTable(
  'seo_metrika_daily',
  {
    id: serial('id').primaryKey(),
    date: date('date').notNull(),
    canonicalPath: text('canonical_path').notNull(),
    trafficSource: text('traffic_source').notNull(),
    device: text('device').default('all').notNull(),
    visits: integer('visits').default(0).notNull(),
    users: integer('users').default(0).notNull(),
    offerClickReaches: integer('offer_click_reaches').default(0).notNull(),
    bounceRate: real('bounce_rate').default(0).notNull(),
  },
  (table) => [
    uniqueIndex('seo_metrika_daily_natural_idx').on(table.date, table.canonicalPath, table.trafficSource, table.device),
    index('seo_metrika_daily_path_date_idx').on(table.canonicalPath, table.date),
  ]
);

export const seoIndexnowEvents = pgTable(
  'seo_indexnow_events',
  {
    id: serial('id').primaryKey(),
    canonicalPath: text('canonical_path').notNull(),
    eventType: text('event_type').notNull(),
    contentHash: text('content_hash').notNull(),
    batchId: text('batch_id').notNull(),
    httpStatus: integer('http_status'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('seo_indexnow_events_path_submitted_idx').on(table.canonicalPath, table.submittedAt),
    index('seo_indexnow_events_batch_idx').on(table.batchId),
  ]
);

export const cbrMfoRegistry = pgTable(
  'cbr_mfo_registry',
  {
    id: serial('id').primaryKey(),
    regNumber: text('reg_number').notNull(),
    status: text('status').notNull(), // 'active' | 'excluded'
    mfoType: text('mfo_type').notNull(), // 'mfk' | 'mkk' | 'unknown'
    inn: text('inn'),
    ogrn: text('ogrn'),
    fullName: text('full_name').notNull(),
    shortName: text('short_name'),
    officialDomains: text('official_domains').array().default(sql`'{}'::text[]`).notNull(),
    officialEtld1: text('official_etld1').array().default(sql`'{}'::text[]`).notNull(),
    address: text('address'),
    phone: text('phone'),
    email: text('email'),
    registeredAt: date('registered_at'),
    excludedAt: date('excluded_at'),
    searchText: text('search_text').notNull(),
    syncedAt: timestamp('synced_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('cbr_mfo_registry_reg_number_idx').on(table.regNumber),
    index('cbr_mfo_registry_inn_idx').on(table.inn),
    index('cbr_mfo_registry_ogrn_idx').on(table.ogrn),
    index('cbr_mfo_registry_status_idx').on(table.status),
    index('cbr_mfo_registry_official_domains_gin_idx').using('gin', table.officialDomains),
    index('cbr_mfo_registry_official_etld1_gin_idx').using('gin', table.officialEtld1),
    index('cbr_mfo_registry_search_text_trgm_idx').using('gin', sql`${table.searchText} gin_trgm_ops`),
  ]
);

export const cbrWarningList = pgTable(
  'cbr_warning_list',
  {
    id: serial('id').primaryKey(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    inn: text('inn'),
    domains: text('domains').array().default(sql`'{}'::text[]`).notNull(),
    socialHandles: text('social_handles').array().default(sql`'{}'::text[]`).notNull(),
    signs: text('signs').array().default(sql`'{}'::text[]`).notNull(),
    region: text('region'),
    address: text('address'),
    isLiquidated: boolean('is_liquidated').default(false).notNull(),
    addedAt: date('added_at'),
    sourceUpdatedAt: date('source_updated_at'),
    searchText: text('search_text').notNull(),
    syncedAt: timestamp('synced_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('cbr_warning_list_external_id_idx').on(table.externalId),
    index('cbr_warning_list_inn_idx').on(table.inn),
    index('cbr_warning_list_domains_gin_idx').using('gin', table.domains),
    index('cbr_warning_list_social_handles_gin_idx').using('gin', table.socialHandles),
    index('cbr_warning_list_search_text_trgm_idx').using('gin', sql`${table.searchText} gin_trgm_ops`),
  ]
);

export const cbrSyncRuns = pgTable(
  'cbr_sync_runs',
  {
    id: serial('id').primaryKey(),
    source: text('source').notNull(),
    status: text('status').notNull(),
    rowsTotal: integer('rows_total').default(0).notNull(),
    rowsActive: integer('rows_active').default(0).notNull(),
    rowsExcluded: integer('rows_excluded').default(0).notNull(),
    checksum: text('checksum'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    errorMessage: text('error_message'),
  },
  (table) => [
    index('cbr_sync_runs_source_started_idx').on(table.source, table.startedAt),
  ]
);

export const docBuilderEvents = pgTable(
  'doc_builder_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    templateSlug: text('template_slug').notNull(),
    eventType: text('event_type').notNull(),
    metaVariant: text('meta_variant'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('doc_builder_events_slug_type_created_idx').on(
      table.templateSlug,
      table.eventType,
      table.createdAt,
    ),
  ]
);

export const prescoringEvents = pgTable(
  'prescoring_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    pagePath: text('page_path').default('/kalkulyator/podbor-zaima').notNull(),
    eventType: text('event_type').notNull(),
    scoreBand: text('score_band').notNull(),
    routeCode: text('route_code').notNull(),
    stopFactorCode: text('stop_factor_code'),
    offerSlug: text('offer_slug'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('prescoring_events_type_band_created_idx').on(
      table.eventType,
      table.scoreBand,
      table.createdAt,
    ),
  ]
);

export const offerFeedbackEvents = pgTable(
  'offer_feedback_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    offerSlug: text('offer_slug').notNull(),
    pageSlug: text('page_slug').notNull(),
    outcome: text('outcome').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('offer_feedback_events_offer_outcome_created_idx').on(
      table.offerSlug,
      table.outcome,
      table.createdAt,
    ),
  ]
);

export const newsStatusEnum = pgEnum('news_status', [
  'draft',
  'published',
  'archived',
  'rejected',
]);

export const newsStreamEnum = pgEnum('news_stream', [
  'cbr_diff',
  'official_feed',
]);

export const cbrRegistryEvents = pgTable(
  'cbr_registry_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    syncRunId: integer('sync_run_id').references(() => cbrSyncRuns.id, { onDelete: 'set null' }),
    source: text('source').notNull(), // 'mfo_registry' | 'warning_list'
    eventType: text('event_type').notNull(), // 'mfo_excluded' | 'mfo_added' | 'mfo_type_changed' | 'warning_added'
    entityKey: text('entity_key').notNull(),
    inn: text('inn'),
    entityName: text('entity_name').notNull(),
    mfoSlug: text('mfo_slug'),
    eventDate: date('event_date'),
    payloadJson: jsonb('payload_json').notNull(),
    detectedAt: timestamp('detected_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('cbr_registry_events_dedup_idx')
      .on(table.source, table.eventType, table.entityKey, table.eventDate)
      .nullsNotDistinct(),
    index('cbr_registry_events_detected_idx').on(table.source, table.detectedAt),
  ]
);

export const newsSourcesRaw = pgTable(
  'news_sources_raw',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    stream: newsStreamEnum('stream').notNull(),
    sourceKey: text('source_key').notNull(),
    externalId: text('external_id').notNull(),
    externalUrl: text('external_url').notNull(),
    titleRaw: text('title_raw').notNull(),
    summaryRaw: text('summary_raw').default('').notNull(),
    bodyRaw: text('body_raw').default('').notNull(),
    documentNumber: text('document_number'),
    sourcePublishedAt: timestamp('source_published_at', { withTimezone: true }).notNull(),
    contentHash: text('content_hash').notNull(),
    triageScore: integer('triage_score').default(0).notNull(),
    triageCategory: text('triage_category'),
    triageStatus: text('triage_status').default('new').notNull(),
    triageReason: text('triage_reason'),
    matchedMetadataJson: jsonb('matched_metadata_json').$type<NewsMatchedMetadata>(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('news_sources_raw_source_ext_idx').on(table.sourceKey, table.externalId),
    index('news_sources_raw_status_score_idx').on(table.triageStatus, table.triageScore),
    index('news_sources_raw_doc_num_idx').on(table.documentNumber),
  ]
);

export const newsArticles = pgTable(
  'news_articles',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull(),
    stream: newsStreamEnum('stream').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    h1: text('h1').notNull(),
    lead: text('lead').notNull(),
    contentJson: jsonb('content_json').$type<NewsArticleContent>().notNull(),
    effectiveDate: date('effective_date'),
    readingTimeMin: integer('reading_time_min').default(2).notNull(),
    linkedMfoSlugs: text('linked_mfo_slugs').array().default(sql`'{}'::text[]`).notNull(),
    linkedToolPaths: text('linked_tool_paths').array().default(sql`'{}'::text[]`).notNull(),
    linkedIntentSlugs: text('linked_intent_slugs').array().default(sql`'{}'::text[]`).notNull(),
    evidenceFactIds: text('evidence_fact_ids').array().default(sql`'{}'::text[]`).notNull(),
    sourceRawId: bigint('source_raw_id', { mode: 'number' }).references(() => newsSourcesRaw.id, {
      onDelete: 'set null',
    }),
    sourceLabel: text('source_label').notNull(),
    sourceUrl: text('source_url').notNull(),
    qualityReportJson: jsonb('quality_report_json').$type<NewsQualityReport>(),
    contentHash: text('content_hash').notNull(),
    status: newsStatusEnum('status').default('draft').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('news_articles_slug_idx').on(table.slug),
    index('news_articles_status_pub_idx').on(table.status, table.publishedAt),
    index('news_articles_cat_status_pub_idx').on(table.category, table.status, table.publishedAt),
    index('news_articles_mfo_slugs_gin_idx').using('gin', table.linkedMfoSlugs),
  ]
);
