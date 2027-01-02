import { z } from 'zod';
import { offerCategoryEnum } from '../db/schema';
import type { OfferPartner } from './env';
import { isBlockedBrandText, isMisleadingPromiseText } from './firewall-guard';
import { offerMetadata, type OfferMetadata } from './offer-metadata';
import type { OfferFeedbackSummary } from './mfo/offer-feedback';

const publicOfferFields = z.object({
  id: z.number().int().positive(),
  title: z.string().trim().min(1).max(120),
  legalEntity: z.string().trim().min(1).max(160),
  inn: z.string().regex(/^(?!0+$)(?:[0-9]{10}|[0-9]{12})$/),
  erid: z.string().regex(/^[a-zA-Z0-9]{6,64}$/),
  rateText: z.string().trim().min(1).max(160),
  pskText: z.string().trim().min(1).max(160),
  minAmountRub: z.number().int().nonnegative(),
  maxAmountRub: z.number().int().nonnegative(),
});

const offerRow = publicOfferFields.merge(offerMetadata).extend({
  slug: z.string().min(1),
  category: z.enum(offerCategoryEnum.enumValues),
  isActive: z.literal(true),
  isRoundTheClock: z.boolean(),
  payoutMethods: z.array(z.enum(['card_mir', 'card_visa_mc', 'sbp', 'yoomoney', 'bank_account'])),
});

type OfferDetails = z.infer<typeof publicOfferFields> & OfferMetadata & {
  hasSbp: boolean;
  isRoundTheClock: boolean;
  slug?: string;
  feedbackSummary?: OfferFeedbackSummary | null;
};
export type CreditOffer = OfferDetails & {
  category: 'mfo' | 'refinance' | 'credit_card';
  officialTermsUrl: string;
};
export type DebitCardOffer = OfferDetails & {
  category: 'debit_card';
  officialTermsUrl: string;
};
export type PublicOffer = (OfferDetails & { category: 'bfl' }) | CreditOffer | DebitCardOffer;

const placeholder = /(?:\b(?:replace|example|placeholder|demo|test)\b|replace_with|шаблон|подставить|заглушка)/iu;
const placeholderErid = /^(?:0+|(?:erid)?(?:demo|placeholder|replace|test)(?:erid|token)?\d*)$/i;

export function getOfferForPublication(
  row: unknown,
  partner: OfferPartner | undefined,
  mfoOfficialTermsUrl?: string,
): { offer: PublicOffer; affiliateUrl: string } | null {
  const parsed = offerRow.safeParse(row);
  if (!parsed.success || !partner || !isPublishableOfferUrl(partner.affiliateUrl)) return null;

  const { slug, category, isRoundTheClock, payoutMethods } = parsed.data;
  const details = publicOfferFields.parse(parsed.data);
  const metadata = offerMetadata.parse(parsed.data);
  if ((category !== 'debit_card' && details.maxAmountRub <= 0) ||
      details.minAmountRub > details.maxAmountRub || details.erid !== partner.erid ||
      placeholderErid.test(details.erid) || isBlockedBrandText(JSON.stringify({ slug, ...details, ...metadata })) ||
      [details.title, details.legalEntity, details.erid, details.rateText, details.pskText,
        ...(metadata.approvalProfile?.bestFor ?? []), ...(metadata.approvalProfile?.rejectReasons ?? [])].some((value) =>
        placeholder.test(value) || isMisleadingPromiseText(value))) {
    return null;
  }

  const { affiliateUrl } = partner;
  const offer = { ...details, ...metadata, isRoundTheClock, hasSbp: payoutMethods.includes('sbp') };
  if (category === 'bfl') return { affiliateUrl, offer: { ...offer, category } };

  if (category === 'debit_card') {
    const officialTermsUrl = partner.officialTermsUrl;
    if (!officialTermsUrl || !isPublishableOfferUrl(officialTermsUrl) ||
        new URL(officialTermsUrl).href === new URL(affiliateUrl).href) {
      return null;
    }
    return { affiliateUrl, offer: { ...offer, category, officialTermsUrl } };
  }

  const officialTermsUrl = category === 'mfo' ? mfoOfficialTermsUrl : partner.officialTermsUrl;
  if (!officialTermsUrl || !isPublishableOfferUrl(officialTermsUrl) ||
      new URL(officialTermsUrl).href === new URL(affiliateUrl).href ||
      !/\d\s*%/.test(offer.pskText) || !/\d\s*%/.test(offer.rateText)) return null;

  if (category === 'mfo') {
    const terms = partner.mfo;
    if (!terms || [terms.firstIssuance, terms.repeatIssuance, ...terms.trafficSources].some((value) =>
      placeholder.test(value) || isBlockedBrandText(value))) return null;
  }

  return { affiliateUrl, offer: { ...offer, category, officialTermsUrl } };
}

export function isPublishableOfferUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/\.$/, '');
    const decoded = decodeURIComponent(value);
    return url.protocol === 'https:' && !url.username && !url.password && hostname.includes('.') &&
      !/\.(?:example|test|invalid|localhost)$/i.test(hostname) &&
      !/^(?:www\.)?example\.(?:com|net|org)$/i.test(hostname) &&
      !isBlockedBrandText(value) && !isBlockedBrandText(decoded) && !placeholder.test(decoded);
  } catch {
    return false;
  }
}
