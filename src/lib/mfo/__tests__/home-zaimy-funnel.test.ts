import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HomeOffersShowcase } from '@/components/home/home-offers-showcase';
import { ZaimyHubShowcase } from '@/components/mfo/zaimy-hub-showcase';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { selectTopHomeMfoOffers } from '@/lib/mfo/load-showcase-offers';
import type { CreditOffer } from '@/lib/offer-publication';

function makeMfo(overrides: Partial<PublicMfoOffer> & { id: number; title: string }): PublicMfoOffer {
  return {
    slug: `offer-${overrides.id}`,
    category: 'mfo',
    legalEntity: `ООО МКК «${overrides.title}»`,
    inn: '1215150103',
    erid: `erid-${overrides.id}`,
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 7,
    maxTermDays: 30,
    dailyRatePct: 0.8,
    rateText: 'от 0% до 0,8% в день',
    pskText: 'ПСК 0–292% годовых',
    officialTermsUrl: 'https://example-mfo.ru/terms',
    isZeroPercentFirstLoan: false,
    acceptsBadCredit: true,
    isRoundTheClock: true,
    noPhoneCalls: true,
    ageMin: 18,
    ageMax: 75,
    approvalRatePct: 80,
    payoutMethods: ['card_mir', 'sbp'],
    hasSbp: true,
    epcRub: 100,
    priorityWeight: 100,
    isActive: true,
    cbrRegistryNumber: '2120754001243',
    termsVerifiedAt: '2026-12-30',
    ...overrides,
  };
}

const sampleCard: CreditOffer = {
  id: 90,
  slug: 'zenit-card',
  category: 'credit_card',
  title: 'Кредитная карта 120 дней',
  legalEntity: 'ПАО Банк «Зенит»',
  inn: '7729405872',
  erid: 'erid-card-90',
  rateText: 'от 29,9% годовых',
  pskText: 'ПСК 29,9–49,9% годовых',
  minAmountRub: 25_000,
  maxAmountRub: 2_000_000,
  officialTermsUrl: 'https://www.zenit.ru/personal/cards/credit/',
  hasSbp: true,
  isRoundTheClock: true,
};

describe('UX-HOME-FUNNEL-01: homepage & /zaimy hub showcases', () => {
  it('selectTopHomeMfoOffers ranks by profit score, excludes CIS-only offers, and limits to 6', () => {
    const offers: PublicMfoOffer[] = [
      makeMfo({
        id: 1,
        slug: 'zaymovik-mfo',
        title: 'Займовик',
        priorityWeight: 135,
        approvalRatePct: 6,
        epcRub: 0,
        isZeroPercentFirstLoan: false,
      }),
      makeMfo({
        id: 2,
        slug: 'ekapusta-mfo',
        title: 'еКапуста',
        priorityWeight: 120,
        approvalRatePct: 86,
        epcRub: 0,
        isZeroPercentFirstLoan: true,
      }),
      makeMfo({
        id: 3,
        slug: 'dobrozaim-mfo',
        title: 'Доброзайм',
        priorityWeight: 160,
        approvalRatePct: 53,
        epcRub: 0,
        isZeroPercentFirstLoan: true,
      }),
      makeMfo({
        id: 4,
        slug: 'pigi-mfo',
        title: 'Пиги.ру',
        priorityWeight: 140,
        approvalRatePct: 75,
        epcRub: 0,
        isZeroPercentFirstLoan: false,
      }),
      makeMfo({
        id: 5,
        slug: 'baibol-mfo',
        title: 'Байбол',
        priorityWeight: 200,
        approvalRatePct: 95,
        epcRub: 300,
        intentTags: ['non_resident', 'citizenship_kg_tj_uz'],
      }),
      makeMfo({
        id: 6,
        slug: 'finmi-nerezidentam',
        title: 'ФинМи',
        priorityWeight: 200,
        approvalRatePct: 95,
        epcRub: 300,
        intentTags: ['non_resident_only'],
      }),
      makeMfo({
        id: 7,
        slug: 'cis-tag-only-mfo',
        title: 'СНГ МФО',
        priorityWeight: 200,
        approvalRatePct: 95,
        epcRub: 300,
        intentTags: ['citizenship_kg_tj_uz'],
      }),
    ];

    const top = selectTopHomeMfoOffers(offers, 6);
    // CIS-only offers (#5, #6, #7) excluded; RU offers ranked Dobrozaim (129.88) > eKapusta (124.92) > Pigi (119.0) > Zaymovik (58.86)
    expect(top.map((o) => o.id)).toEqual([3, 2, 4, 1]);
  });

  it('HomeOffersShowcase renders default MFO tab SSR HTML with /api/go/, erid, rel="nofollow sponsored" and CTA to /zaimy', () => {
    const mfo = makeMfo({
      id: 11,
      title: 'Екапуста',
      isZeroPercentFirstLoan: true,
      cbrProfile: {
        regNumber: '2120754001243', mfoType: 'mkk', mfoTypeLabel: 'МКК', status: 'active',
        registeredAt: '2012-03-22', tenureYears: 14, tenureLabel: 'в реестре 14 лет',
        phone: null, officialDomain: 'ekapusta.com', cbrSyncedAt: '2026-12-30',
        ebsPhase: 'transition_countdown', ebsBadge: 'ЕБС с 01.03.2027',
        dossierSlug: 'ekapusta', complaintsIndexValue: 0.13963,
      },
    });

    const html = renderToStaticMarkup(
      createElement(HomeOffersShowcase, {
        topMfoOffers: [mfo],
        totalPartnerMfoCount: 18,
        topCreditCards: [sampleCard],
        totalCreditCardsCount: 1,
        lastVerifiedAt: '2026-12-30',
        metrikaCounterId: null,
      }),
    );

    expect(html).toContain('Проверенные предложения');
    expect(html).toContain('/api/go/11');
    expect(html).toContain('calcSegment=home_showcase');
    expect(html).toContain('calcSegment=home_cards');
    expect(html).toContain('erid: erid-11');
    expect(html).toContain('rel="nofollow sponsored"');
    expect(html).toContain('/mfo/ekapusta');
    expect(html).toContain('Смотреть все 18 займов и сравнить');
    expect(html).toContain('/zaimy/kreditnye-karty-s-lgotnym-periodom');
    expect(html).not.toContain('0,13963');
  });

  it('ZaimyHubShowcase renders full MfoOfferList with filters, 6 sort modes, /api/go/, erid and credit card tab', () => {
    const html = renderToStaticMarkup(
      createElement(ZaimyHubShowcase, {
        mfoOffers: [
          makeMfo({ id: 1, title: 'МФО Один', isZeroPercentFirstLoan: true }),
          makeMfo({ id: 2, title: 'МФО Два', isZeroPercentFirstLoan: false }),
        ],
        creditCards: [sampleCard],
        metrikaCounterId: null,
      }),
    );

    expect(html).toContain('data-zaimy-hub-showcase');
    expect(html).toContain('/api/go/1');
    expect(html).toContain('erid: erid-1');
    expect(html).toContain('rel="nofollow sponsored"');
    expect(html).toContain('Рекомендуемые');
    expect(html).toContain('Минимум жалоб ЦБ');
    expect(html).toContain('Кредитные карты (1)');
    expect(html).toContain('Сравнить');
  });
});
