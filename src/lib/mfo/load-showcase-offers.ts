import { readFileSync } from 'node:fs';
import path from 'node:path';
import { hasDatabaseUrl } from '@/lib/env';
import { loadPartnerOffers } from '@/lib/load-partner-offers';
import { resolveEbsStatus } from '@/lib/cbr/check-mfo';
import type { CreditOffer, PublicOffer } from '@/lib/offer-publication';
import { listPublishedPages } from '@/lib/pseo/load-page';
import { parsePublishedPage, type PublishedPage } from '@/lib/pseo/page-record';
import { calculateRegistryTenure, type OfferCbrProfile } from './cbr-enrichment';
import type { PublicMfoOffer } from './catalog';
import { getMfoEntityByInn } from './directory-store';
import { loadMfoCatalog } from './load-catalog';
import { computeOfferProfitScore, resolveOfferComplaintsSortWeight } from './offer-sorting';
import { FALLBACK_PARTNER_MFO_RECORDS } from './partner-directory-catalog';

export interface ShowcaseOffersBundle {
  mfoOffers: PublicMfoOffer[];
  creditCards: CreditOffer[];
}

function isCreditCardOffer(offer: PublicOffer): offer is CreditOffer {
  return offer.category === 'credit_card';
}

const HOME_EXCLUDED_CIS_SLUGS = new Set(['baibol-mfo', 'finmi-nerezidentam']);
const HOME_EXCLUDED_CIS_TAGS = new Set(['non_resident_only', 'citizenship_kg_tj_uz']);

/**
 * Определяет чисто СНГ-офферы, которые не должны показываться в общероссийском топе
 * на главной `/` и в общих альтернативах `/mfo/[slug]`.
 */
export function isCisOnlyHomeOffer(
  offer: Pick<PublicMfoOffer, 'slug' | 'intentTags'>,
): boolean {
  if (HOME_EXCLUDED_CIS_SLUGS.has(offer.slug)) return true;
  return Boolean(offer.intentTags?.some((tag) => HOME_EXCLUDED_CIS_TAGS.has(tag)));
}

/**
 * Отбирает и сортирует активные партнёрские МФО для главной `/`:
 * исключает чисто СНГ-офферы и ранжирует по доходному скору `computeOfferProfitScore`
 * (бленд подтверждённого eEPC, `priorityWeight`, `approvalRatePct` и акции 0%).
 */
export function selectTopHomeMfoOffers(
  offers: readonly PublicMfoOffer[],
  limit = 6,
): PublicMfoOffer[] {
  return offers
    .filter((offer) => !isCisOnlyHomeOffer(offer))
    .sort((a, b) => {
      const scoreDiff = computeOfferProfitScore(b) - computeOfferProfitScore(a);
      if (scoreDiff !== 0) return scoreDiff;

      const complaintsDiff =
        resolveOfferComplaintsSortWeight(a) - resolveOfferComplaintsSortWeight(b);
      if (complaintsDiff !== 0) return complaintsDiff;

      return b.priorityWeight - a.priorityWeight || a.id - b.id;
    })
    .slice(0, Math.max(0, limit));
}

function buildOfflineFallbackMfoOffers(): PublicMfoOffer[] {
  const referenceDate = new Date();
  const result: PublicMfoOffer[] = [];

  for (let i = 0; i < FALLBACK_PARTNER_MFO_RECORDS.length; i += 1) {
    const rec = FALLBACK_PARTNER_MFO_RECORDS[i]!;
    const entity = getMfoEntityByInn(rec.inn);
    const id = Number.parseInt(rec.offerId, 10);
    if (!Number.isFinite(id) || id <= 0) continue;

    const isZero = rec.rateFrom === 0;
    const mfoType = entity?.type === 'MFK' ? 'mfk' : 'mkk';
    const ebs = resolveEbsStatus(mfoType, referenceDate);
    const tenure = calculateRegistryTenure(entity?.registeredAt ?? null, referenceDate);
    const cbrProfile: OfferCbrProfile = {
      regNumber: entity?.regNumber ?? rec.regNumber ?? '',
      mfoType,
      mfoTypeLabel: mfoType === 'mfk' ? 'МФК' : 'МКК',
      status: 'active',
      registeredAt: entity?.registeredAt ?? null,
      tenureYears: tenure?.tenureYears ?? entity?.marketAgeYears ?? null,
      tenureLabel: tenure?.tenureLabel ?? null,
      phone: null,
      officialDomain: entity?.website ? entity.website.replace(/^https?:\/\//, '') : null,
      cbrSyncedAt: entity?.lastVerifiedAt ?? '2026-12-30',
      ebsPhase:
        ebs.phase === 'mandatory_active'
          ? 'mandatory_active'
          : ebs.phase === 'transition_countdown'
            ? 'transition_countdown'
            : 'unknown',
      ebsBadge: ebs.badge,
      dossierSlug: entity?.slug ?? rec.preferredSlug,
      complaintsIndexValue: entity?.complaints.indexValue ?? null,
      complaintsPeriodLabel: entity?.complaints.periodLabel ?? '2025',
    };

    result.push({
      id,
      slug: rec.offerSlug,
      category: 'mfo',
      title: rec.brandName,
      legalEntity: entity?.legalName ?? rec.brandName,
      inn: rec.inn,
      erid: rec.erid,
      minAmountRub: rec.minAmount,
      maxAmountRub: rec.maxAmount,
      minTermDays: 7,
      maxTermDays: 30,
      dailyRatePct: isZero ? 0.8 : Math.min(0.8, rec.rateFrom),
      rateText: isZero ? 'от 0% до 0,8% в день' : `до ${String(rec.rateFrom).replace('.', ',')}% в день`,
      pskText: `ПСК ${rec.pskRange}`,
      officialTermsUrl: entity?.website ?? 'https://opora-dolg.ru/metodologiya',
      firstLoanPromotion: isZero
        ? {
            minAmountRub: rec.minAmount,
            maxAmountRub: Math.min(rec.maxAmount, 30_000),
            minTermDays: 7,
            maxTermDays: 21,
            pskPct: 0,
            availableForRepeat: false,
          }
        : undefined,
      isZeroPercentFirstLoan: isZero,
      acceptsBadCredit: true,
      isRoundTheClock: true,
      noPhoneCalls: true,
      ageMin: 18,
      ageMax: 75,
      approvalRatePct: 80,
      payoutMethods: ['card_mir', 'sbp'],
      hasSbp: true,
      epcRub: 100,
      priorityWeight: 100 - i,
      isActive: true,
      cbrRegistryNumber: cbrProfile.regNumber || null,
      termsVerifiedAt: entity?.lastVerifiedAt ?? '2026-12-30',
      cbrProfile,
    });
  }

  return result;
}

/**
 * Загружает активные партнёрские МФО и кредитные карты для витрин `/` и `/zaimy`.
 * В проде (при наличии DATABASE_URL) читает строго живую PostgreSQL без хардкода.
 * При офлайн-превью без БД использует несекретные справочные метаданные из `FALLBACK_PARTNER_MFO_RECORDS` + `data/mfo-entities.json`.
 */
export async function loadShowcaseOffers(): Promise<ShowcaseOffersBundle> {
  if (!hasDatabaseUrl()) {
    return {
      mfoOffers: buildOfflineFallbackMfoOffers(),
      creditCards: [],
    };
  }

  const [catalog, rawCards] = await Promise.all([
    loadMfoCatalog(false),
    loadPartnerOffers(['credit_card']),
  ]);

  return {
    mfoOffers: catalog ?? [],
    creditCards: (rawCards ?? []).filter(isCreditCardOffer),
  };
}

/**
 * Загружает список опубликованных подборок `/zaimy/*` для рубрикатора хаба `/zaimy`.
 * В проде читает строго БД; при офлайн-превью без DATABASE_URL подгружает структуру рубрикатора из локальных seed JSON.
 */
export async function loadZaimyDirectoryPages(): Promise<Array<{ slug: string; page: PublishedPage }>> {
  const live = await listPublishedPages('mfo_intent');
  if (live.length > 0 || hasDatabaseUrl()) {
    return live;
  }

  try {
    type SeedRow = {
      slug: string;
      filterRules: unknown;
      data: {
        title: string;
        description: string;
        h1: string;
        [key: string]: unknown;
      };
    };

    const rootDir = process.cwd();
    const mfoPreview = JSON.parse(
      readFileSync(path.join(rootDir, 'src/db/generated-mfo-pages-preview.json'), 'utf8'),
    ) as SeedRow[];
    const t518 = JSON.parse(
      readFileSync(path.join(rootDir, 'src/db/generated-t5-18-pages.json'), 'utf8'),
    ) as { intents: SeedRow[] };

    const seen = new Set<string>();
    const pages: Array<{ slug: string; page: PublishedPage }> = [];

    for (const row of [...mfoPreview, ...t518.intents]) {
      const routeSlug = row.slug.replace(/^zaimy-/u, '');
      if (seen.has(routeSlug)) continue;
      seen.add(routeSlug);
      const parsed = parsePublishedPage(
        {
          slug: row.slug,
          title: row.data.title,
          description: row.data.description,
          h1: row.data.h1,
          filterRulesJson: row.filterRules,
          contentJson: { kind: 'mfo_intent', ...row.data },
          city: null,
        },
        'mfo_intent',
      );
      if (parsed) {
        pages.push({ slug: routeSlug, page: parsed });
      }
    }

    return pages;
  } catch {
    return [];
  }
}
