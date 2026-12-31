import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { complaintsReport, getCbrComplaintIndicator } from '@/lib/mfo/cbr-complaints';
import { isPresetZeroPercentEligible, type MfoIntentPreset } from '@/lib/mfo/intent';
import type { PublicOffer } from '@/lib/offer-publication';

const complaintNumber = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type OfferMatchFactsInput = PublicOffer &
  Partial<Pick<PublicMfoOffer, 'minTermDays' | 'maxTermDays' | 'firstLoanPromotion' | 'cbrProfile'>>;

export type OfferMatchFacts = {
  matchesAmount: boolean;
  matchesDays: boolean;
  hasVerifiedZeroPromo: boolean;
  cbrVerifiedLabel: string;
  cbrComplaintsBadge: {
    indexValue: number | null;
    periodLabel: string;
    label: string;
    tone: 'green' | 'amber' | 'red';
    url: string;
  } | null;
};

export function formatVerifiedDate(dateIso?: string | null): string | null {
  if (!dateIso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso.trim());
  if (!match) return null;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function getOfferMatchFacts(
  offer: OfferMatchFactsInput,
  preset?: MfoIntentPreset | null,
): OfferMatchFacts {
  const matchesAmount = preset
    ? offer.minAmountRub <= preset.amountRub && preset.amountRub <= offer.maxAmountRub
    : false;
  const matchesDays = preset && offer.minTermDays != null && offer.maxTermDays != null
    ? offer.minTermDays <= preset.termDays && preset.termDays <= offer.maxTermDays
    : false;

  const hasVerifiedZeroPromo = preset
    ? offer.category === 'mfo' && isPresetZeroPercentEligible(
      offer as PublicMfoOffer,
      preset,
    )
    : Boolean(offer.category === 'mfo' && offer.firstLoanPromotion);

  const formattedDate = offer.cbrRegistryNumber ? formatVerifiedDate(offer.termsVerifiedAt) : null;
  const cbrVerifiedLabel = formattedDate
    ? `Реестр ЦБ · проверено ${formattedDate}`
    : 'Дата сверки не указана';

  const indicator = offer.category === 'mfo' ? getCbrComplaintIndicator(offer.inn) : null;
  const profileComplaints =
    offer.category === 'mfo' && offer.cbrProfile && 'complaintsIndexValue' in offer.cbrProfile
      ? {
          value: offer.cbrProfile.complaintsIndexValue ?? null,
          periodLabel: offer.cbrProfile.complaintsPeriodLabel ?? String(complaintsReport.year),
        }
      : null;

  const resolvedComplaint =
    indicator !== null
      ? { value: indicator.value, periodLabel: String(complaintsReport.year) }
      : profileComplaints;

  const cbrComplaintsBadge = resolvedComplaint === null
    ? null
    : {
        indexValue: resolvedComplaint.value,
        periodLabel: resolvedComplaint.periodLabel,
        label: resolvedComplaint.value === null
          ? `Вне антирэнкинга жалоб ЦБ (${resolvedComplaint.periodLabel} г.)`
          : `${complaintNumber.format(resolvedComplaint.value)} жалоб на 100 тыс. договоров · ЦБ, ${resolvedComplaint.periodLabel}`,
        tone: resolvedComplaint.value === null
          ? ('green' as const)
          : resolvedComplaint.value <= 1
            ? ('green' as const)
            : resolvedComplaint.value <= 3
              ? ('amber' as const)
              : ('red' as const),
        url: complaintsReport.url,
      };

  return {
    matchesAmount,
    matchesDays,
    hasVerifiedZeroPromo,
    cbrVerifiedLabel,
    cbrComplaintsBadge,
  };
}
