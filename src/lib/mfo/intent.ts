import type { CostExample, PageFilters } from '../pseo/page-record';
import type { MfoLoanTerms } from '../finance/mfo-offer-repayment';
import type { PublicMfoOffer } from './catalog';

export type MfoIntentPreset = MfoLoanTerms & Pick<PageFilters,
  'minAmountRub' | 'maxAmountRub' | 'zeroPercentOnly' | 'badCreditOk' |
  'roundTheClockOnly' | 'noPhoneCallsOnly' | 'payoutMethod' | 'nonResidentOnly'>;

export type MfoIntentPreferences = { zeroPercent: boolean; sbp: boolean; noCalls: boolean };

export const maxIntentOffers = 12;

export const defaultMfoScoringParams = { amountRub: 10_000, termDays: 14 };

export const intentBoostRules = {
  priorityTag: 'new_mfo',
  prioritySlugs: /(?:^|-)(?:novye|maloizvestnye)-mfo(?:-|$)/,
  prioritySlots: 3,
  residentsSlug: /^nerezidentam(?:-|$)/,
  highLimitSlug: 'do-50000',
  highLimitRub: 50_000,
  promotionSlug: 'pod-0-procentov',
} as const;

export const payoutLabels = {
  card_mir: 'Карта МИР',
  card_visa_mc: 'Карта Visa или Mastercard',
  sbp: 'Перевод по СБП',
  yoomoney: 'ЮMoney',
  bank_account: 'Банковский счёт',
} satisfies Record<NonNullable<PageFilters['payoutMethod']>, string>;

export function getMfoIntentPreset(rules: PageFilters, example?: CostExample): MfoIntentPreset {
  const {
    targetAmountRub, targetTermDays, minAmountRub, maxAmountRub, zeroPercentOnly,
    badCreditOk, roundTheClockOnly, noPhoneCallsOnly, payoutMethod, nonResidentOnly,
  } = rules;
  const amount = targetAmountRub ?? example?.amountRub ?? defaultMfoScoringParams.amountRub;
  return {
    amountRub: Math.min(maxAmountRub ?? Infinity, Math.max(minAmountRub ?? 1, amount)),
    termDays: targetTermDays ?? example?.termDays ?? defaultMfoScoringParams.termDays,
    minAmountRub, maxAmountRub, zeroPercentOnly, badCreditOk, roundTheClockOnly, noPhoneCallsOnly, payoutMethod, nonResidentOnly,
  };
}

export function targetsNonResidents(rules: Pick<PageFilters, 'nonResidentOnly'>, pageSlug: string): boolean {
  return Boolean(rules.nonResidentOnly) || intentBoostRules.residentsSlug.test(pageSlug.replace(/^zaimy-/, ''));
}

export function filterIntentCatalog(catalog: PublicMfoOffer[], preset: MfoIntentPreset, pageSlug = '') {
  const intent = pageSlug.replace(/^zaimy-/, '');
  const { highLimitSlug, highLimitRub, promotionSlug } = intentBoostRules;
  const nonResidentPage = targetsNonResidents(preset, pageSlug);
  const otherCitizenship = /^grazhdanam-(?:belarusi|kazahstana)(?:-|$)/.test(intent);
  return catalog.filter((offer) =>
    (nonResidentPage
      ? offer.intentTags?.some((tag) => tag === 'non_resident' || tag === 'non_resident_only')
      : !offer.intentTags?.includes('non_resident_only')) &&
    (!otherCitizenship || !offer.intentTags?.includes('citizenship_kg_tj_uz')) &&
    (intent !== highLimitSlug || offer.maxAmountRub >= highLimitRub) &&
    (!preset.payoutMethod || offer.payoutMethods.includes(preset.payoutMethod)) &&
    (!preset.badCreditOk || offer.acceptsBadCredit) &&
    (!preset.roundTheClockOnly || offer.isRoundTheClock) &&
    (!preset.noPhoneCallsOnly || offer.noPhoneCalls) &&
    (!(preset.zeroPercentOnly || intent === promotionSlug) || offer.firstLoanPromotion)
  );
}

export function usesPaymentSchedule(offer: PublicMfoOffer): boolean {
  return offer.intentTags?.includes('installment_il') ?? false;
}

export function isPresetZeroPercentEligible(offer: PublicMfoOffer, terms: MfoLoanTerms): boolean {
  const promo = offer.firstLoanPromotion;
  if (!promo || promo.pskPct !== 0 || promo.minAmountRub > promo.maxAmountRub || promo.minTermDays > promo.maxTermDays) return false;
  return terms.amountRub >= promo.minAmountRub && terms.amountRub <= promo.maxAmountRub &&
    terms.termDays >= promo.minTermDays && terms.termDays <= promo.maxTermDays;
}

export function getIntentPreview(catalog: PublicMfoOffer[], preset: MfoIntentPreset, preferences?: MfoIntentPreferences, pageSlug = '') {
  const { amountRub, termDays } = preset;
  const intent = pageSlug.replace(/^zaimy-/, '');
  if (amountRub < (preset.minAmountRub ?? 1) || amountRub > (preset.maxAmountRub ?? Infinity)) return [];

  const ranked = filterIntentCatalog(catalog, preset, pageSlug).filter((offer) => {
    if (usesPaymentSchedule(offer)) return false;
    if (preferences?.sbp && !offer.payoutMethods.includes('sbp')) return false;
    if (preferences?.noCalls && !offer.noPhoneCalls) return false;
    if (amountRub < offer.minAmountRub || amountRub > offer.maxAmountRub ||
        termDays < offer.minTermDays || termDays > offer.maxTermDays) return false;
    return !(preset.zeroPercentOnly || intent === intentBoostRules.promotionSlug || preferences?.zeroPercent) ||
      isPresetZeroPercentEligible(offer, preset);
  }).sort((a, b) => b.epcRub - a.epcRub || b.priorityWeight - a.priorityWeight || a.id - b.id);

  if (!intentBoostRules.prioritySlugs.test(intent)) return ranked;
  const promoted = ranked.filter((offer) => offer.intentTags?.includes(intentBoostRules.priorityTag))
    .slice(0, intentBoostRules.prioritySlots);
  const promotedIds = new Set(promoted.map(({ id }) => id));
  return [...promoted, ...ranked.filter(({ id }) => !promotedIds.has(id))];
}
