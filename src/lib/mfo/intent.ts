import type { CostExample, PageFilters } from '../pseo/page-record';
import type { MfoLoanTerms } from '../finance/mfo-offer-repayment';
import type { PublicMfoOffer } from './catalog';

export type MfoIntentPreset = MfoLoanTerms & Pick<PageFilters,
  'minAmountRub' | 'maxAmountRub' | 'zeroPercentOnly' | 'badCreditOk' |
  'roundTheClockOnly' | 'noPhoneCallsOnly' | 'payoutMethod'>;

export type MfoIntentPreferences = { zeroPercent: boolean; sbp: boolean; noCalls: boolean };

export const defaultMfoScoringParams = { amountRub: 10_000, termDays: 14 };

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
    badCreditOk, roundTheClockOnly, noPhoneCallsOnly, payoutMethod,
  } = rules;
  const amount = targetAmountRub ?? example?.amountRub ?? defaultMfoScoringParams.amountRub;
  return {
    amountRub: Math.min(maxAmountRub ?? Infinity, Math.max(minAmountRub ?? 1, amount)),
    termDays: targetTermDays ?? example?.termDays ?? defaultMfoScoringParams.termDays,
    minAmountRub, maxAmountRub, zeroPercentOnly, badCreditOk, roundTheClockOnly, noPhoneCallsOnly, payoutMethod,
  };
}

export function filterIntentCatalog(catalog: PublicMfoOffer[], preset: MfoIntentPreset) {
  return catalog.filter((offer) =>
    (!preset.payoutMethod || offer.payoutMethods.includes(preset.payoutMethod)) &&
    (!preset.badCreditOk || offer.acceptsBadCredit) &&
    (!preset.roundTheClockOnly || offer.isRoundTheClock) &&
    (!preset.noPhoneCallsOnly || offer.noPhoneCalls) &&
    (!preset.zeroPercentOnly || offer.firstLoanPromotion)
  );
}

export function isPresetZeroPercentEligible(offer: PublicMfoOffer, terms: MfoLoanTerms): boolean {
  const promo = offer.firstLoanPromotion;
  if (!promo || promo.pskPct !== 0 || promo.minAmountRub > promo.maxAmountRub || promo.minTermDays > promo.maxTermDays) return false;
  return terms.amountRub >= promo.minAmountRub && terms.amountRub <= promo.maxAmountRub &&
    terms.termDays >= promo.minTermDays && terms.termDays <= promo.maxTermDays;
}

export function getIntentPreview(catalog: PublicMfoOffer[], preset: MfoIntentPreset, preferences?: MfoIntentPreferences) {
  const { amountRub, termDays } = preset;
  if (amountRub < (preset.minAmountRub ?? 1) || amountRub > (preset.maxAmountRub ?? Infinity)) return [];

  return catalog.filter((offer) => {
    if (preferences?.sbp && !offer.payoutMethods.includes('sbp')) return false;
    if (preferences?.noCalls && !offer.noPhoneCalls) return false;
    if (amountRub < offer.minAmountRub || amountRub > offer.maxAmountRub ||
        termDays < offer.minTermDays || termDays > offer.maxTermDays) return false;
    return !(preset.zeroPercentOnly || preferences?.zeroPercent) || isPresetZeroPercentEligible(offer, preset);
  }).sort((a, b) => b.priorityWeight - a.priorityWeight || b.epcRub - a.epcRub || a.id - b.id);
}
