import {
  pgTable,
  pgEnum,
  serial,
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
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { OfferMetadata } from '../lib/offer-metadata';
import { partnerNetworks } from '../lib/partner-networks';

export const offerCategoryEnum = pgEnum('offer_category', [
  'bfl',
  'refinance',
  'credit_card',
  'mfo',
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

export interface BflPageContentJson {
  kind: 'bfl';
  introLead: string;
  keyTakeaways: string[];
  comparisonRows: Array<{
    criterion: string;
    mfcOption: string;
    courtOption: string;
  }>;
  pitfalls: string[];
  faq: Array<{
    question: string;
    answer: string;
  }>;
}

export interface MfoIntentContentJson {
  kind: 'mfo_intent';
  introLead: string;
  selectionCriteria: string[];
  costExample: {
    amountRub: number;
    termDays: number;
    zeroPercentReturnRub: number;
    standardRateReturnRub: number;
    legalMaxCapTotalRub: number;
  };
  borrowingPitfalls: string[];
  faq: Array<{
    question: string;
    answer: string;
  }>;
}

export type PseoPageContentJson = BflPageContentJson | MfoIntentContentJson;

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
