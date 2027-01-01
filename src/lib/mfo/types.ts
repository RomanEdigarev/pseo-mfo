export type MfoType = 'MFK' | 'MKK';
export type MfoStatus = 'active' | 'excluded' | 'blacklist';
export type ComplaintsTier = 'green' | 'yellow' | 'red' | 'unranked';
export type MfoWave = 1 | 2 | 3;

export interface MfoEntity {
  ogrn: string;
  inn: string;
  slug: string;
  wave: MfoWave;
  indexable: boolean;
  qualityScore: number; // 0..8

  // 1. Реестр ЦБ РФ
  regNumber: string;
  legalName: string;
  shortName?: string | null;
  brandName: string | null;
  type: MfoType;
  status: MfoStatus;
  registeredAt: string | null; // YYYY-MM-DD
  marketAgeYears: number | null;
  excludedAt?: string | null;
  website: string | null; // нормализованный URL (https://...) или null
  sroName: string | null;
  region: string | null;
  legalAddress: string | null;

  // 2. Индекс жалоб ЦБ РФ
  complaints: {
    indexValue: number | null; // null = вне антирэнкинга
    tier: ComplaintsTier;
    rankPosition: number | null;
    periodLabel: string;
  };

  // 3. Регуляторика 2026–2027 (545-ФЗ и ЕБС)
  regulation: {
    ebsRequiredNow: boolean;
    ebsDeadline: string;
    inBlacklist: boolean;
    maxOverpaymentRule: string;
  };

  // 4. Коммерческий слой
  commercial: {
    isPartner: boolean;
    offerId: string | null;
    offerSlug?: string | null;
    minAmount?: number | null;
    maxAmount?: number | null;
    pskRange?: string | null;
    rateFrom?: number | null;
    erid?: string | null;
    /** Дополнительные партнёрские бренды, работающие на том же юрлице ЦБ РФ (общий ИНН/регномер). */
    additionalOffers?: Array<{
      offerId: string;
      offerSlug: string;
      brandName: string;
      minAmount: number;
      maxAmount: number;
      pskRange: string;
      rateFrom: number;
      erid: string;
    }>;
  };

  lastVerifiedAt: string; // YYYY-MM-DD
}

export interface MfoSearchIndexItem {
  slug: string;
  brandName: string | null;
  legalName: string;
  inn: string;
  ogrn: string;
  regNumber: string;
  type: MfoType;
  status: MfoStatus;
  tier: ComplaintsTier;
  isPartner: boolean;
  indexable: boolean;
  marketAgeYears: number | null;
  region: string | null;
}

export type MfoSliceKey = 'mfk' | 'mkk' | 'bez-zhalob' | 's-ebs';
