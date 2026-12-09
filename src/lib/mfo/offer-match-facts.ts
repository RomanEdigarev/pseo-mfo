import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { complaintsReport, getCbrComplaintIndicator } from '@/lib/mfo/cbr-complaints';
import { isPresetZeroPercentEligible, type MfoIntentPreset } from '@/lib/mfo/intent';
import type { PublicOffer } from '@/lib/offer-publication';

const complaintNumber = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 5,
});

export type OfferMatchFactsInput = PublicOffer &
  Partial<Pick<PublicMfoOffer, 'minTermDays' | 'maxTermDays' | 'firstLoanPromotion'>>;

export type OfferMatchFacts = {
  matchesAmount: boolean;
  matchesDays: boolean;
  hasVerifiedZeroPromo: boolean;
  cbrVerifiedLabel: string;
  cbrComplaintsBadge: {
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
  const cbrComplaintsBadge = indicator === null
    ? null
    : {
        label: indicator.value === null
          ? `Вне антирэнкинга жалоб ЦБ (${complaintsReport.year} г.)`
          : `${complaintNumber.format(indicator.value)} жалоб на 100 тыс. договоров · ЦБ, ${complaintsReport.year}`,
        tone: indicator.tone,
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
