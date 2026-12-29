import { describe, expect, it } from 'vitest';
import { POST as postPrescoringEvents } from '@/app/api/tools/prescoring-events/route';
import { clickAttribution, trackingUrl } from '@/lib/partner-tracking';
import { evaluateLoanPrescoring, prescoringInputSchema } from '../loan-prescoring';
import { prescoringEventSchema } from '../prescoring-events';
import {
  selectPrescoringOffers,
  type PrescoringOfferDto,
} from '../prescoring-offers';

function makeOffer(overrides: Partial<PrescoringOfferDto> & Pick<PrescoringOfferDto, 'id' | 'slug' | 'category' | 'title'>): PrescoringOfferDto {
  return {
    legalEntity: 'ООО МКК «ТестКредит»',
    inn: '7701234567',
    erid: 'LjN8K1234',
    rateText: 'до 0,8% в день',
    pskText: 'ПСК 0–292% годовых',
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 5,
    maxTermDays: 30,
    officialTermsUrl: 'https://test-lender.ru/terms',
    hasSbp: true,
    isRoundTheClock: true,
    isActive: true,
    priorityWeight: 100,
    epcRub: 0,
    intentTags: [],
    isZeroPercentFirstLoan: false,
    acceptsBadCredit: false,
    ...overrides,
  };
}

const sampleCatalog: PrescoringOfferDto[] = [
  makeOffer({
    id: 20,
    slug: 'zaimix-mfo',
    category: 'mfo',
    title: 'Займикс',
    isZeroPercentFirstLoan: true,
    priorityWeight: 150,
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 7,
    maxTermDays: 30,
  }),
  makeOffer({
    id: 27,
    slug: 'hurmacredit-mfo',
    category: 'mfo',
    title: 'Хурма Кредит',
    isZeroPercentFirstLoan: true,
    priorityWeight: 110,
    minAmountRub: 1_000,
    maxAmountRub: 50_000,
    minTermDays: 5,
    maxTermDays: 30,
    intentTags: ['zero_pct'],
  }),
  makeOffer({
    id: 1,
    slug: 'ekapusta-mfo',
    category: 'mfo',
    title: 'Екапуста',
    isZeroPercentFirstLoan: true,
    acceptsBadCredit: true,
    priorityWeight: 120,
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 7,
    maxTermDays: 21,
  }),
  makeOffer({
    id: 28,
    slug: 'finmi-nerezidentam',
    category: 'mfo',
    title: 'ФинМи',
    priorityWeight: 100,
    intentTags: ['non_resident_only', 'sbp'],
  }),
  makeOffer({
    id: 32,
    slug: 'tezfinance-mfo',
    category: 'mfo',
    title: 'TezFinance',
    priorityWeight: 95,
    maxAmountRub: 100_000,
    maxTermDays: 365,
    intentTags: ['non_resident', 'sbp'],
  }),
  makeOffer({
    id: 37,
    slug: 'dopoluchkino-mfo',
    category: 'mfo',
    title: 'Дополучкино',
    priorityWeight: 85,
    intentTags: ['zero_pct', 'non_resident', 'sbp'],
  }),
  makeOffer({
    id: 45,
    slug: 'tbank-kreditnaya-karta',
    category: 'credit_card',
    title: 'Т-Банк — Кредитная карта Платинум',
    legalEntity: 'АО «ТБанк»',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    priorityWeight: 80,
    intentTags: ['credit_card', 'zero_pct'],
  }),
  makeOffer({
    id: 47,
    slug: 'vtb-karta-vozmozhnostey',
    category: 'credit_card',
    title: 'ВТБ — Карта возможностей',
    legalEntity: 'Банк ВТБ (ПАО)',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    priorityWeight: 79,
    intentTags: ['credit_card', 'zero_pct'],
  }),
  makeOffer({
    id: 30,
    slug: 'vtb-kreditnaya-karta-rezerv',
    category: 'credit_card',
    title: 'ВТБ — Кредитная карта с резервным лимитом',
    legalEntity: 'Банк ВТБ (ПАО)',
    minAmountRub: 10_000,
    maxAmountRub: 49_999,
    priorityWeight: 75,
    intentTags: ['credit_card', 'zero_pct'],
  }),
  makeOffer({
    id: 48,
    slug: 'tbank-refinansirovanie',
    category: 'refinance',
    title: 'Т-Банк — Рефинансирование кредитов',
    legalEntity: 'АО «ТБанк»',
    minAmountRub: 50_000,
    maxAmountRub: 5_000_000,
    priorityWeight: 75,
  }),
  makeOffer({
    id: 44,
    slug: 'zenit-kredit-nalichnymi',
    category: 'refinance',
    title: 'Банк ЗЕНИТ — Кредит наличными',
    legalEntity: 'ПАО Банк ЗЕНИТ',
    minAmountRub: 100_000,
    maxAmountRub: 5_000_000,
    priorityWeight: 76,
  }),
  makeOffer({
    id: 49,
    slug: 'akbars-kredit-nalichnymi',
    category: 'refinance',
    title: 'Ак Барс — Кредит наличными',
    legalEntity: 'ПАО «АК БАРС» БАНК',
    minAmountRub: 30_000,
    maxAmountRub: 5_000_000,
    priorityWeight: 69,
  }),
  // PTS MKK under refinance category must NEVER be mixed into bank refinance
  makeOffer({
    id: 40,
    slug: 'mkk-tor-pts',
    category: 'refinance',
    title: 'МКК ТОР — Заём под залог ПТС',
    legalEntity: 'ООО МКК «ТОР»',
    minAmountRub: 100_000,
    maxAmountRub: 20_000_000,
    priorityWeight: 99,
  }),
];

const idealBase = prescoringInputSchema.parse({
  age18Plus: true,
  citizenship: 'rf',
  selfBan: false,
  fz161Block: false,
  activeBankruptcy: false,
  hasEbs: true,
  fz545LimitHit: false,
  creditHistory: 'good',
  monthlyIncomeRub: 60_000,
  monthlyPaymentsRub: 8_000,
  requestedAmountRub: 10_000,
  termDays: 14,
  fsspStatus: 'none',
  activeMfoCount: 0,
  employment: 'official',
  hasGosuslugi: true,
  hasPersonalCard: true,
  referenceDate: '2026-12-29',
});

describe('selectPrescoringOffers (conditional LeadGid showcase)', () => {
  it('selects 2-4 mixed MFO + credit card offers for ideal RF profile with podbor_prescoring_mfo_and_cards placement', () => {
    const res = evaluateLoanPrescoring(idealBase);
    const picked = selectPrescoringOffers(sampleCatalog, idealBase, res);

    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.length).toBeLessThanOrEqual(4);
    expect(picked.some((p) => p.offer.category === 'mfo')).toBe(true);
    expect(picked.some((p) => p.offer.category === 'credit_card')).toBe(true);
    expect(picked.every((p) => p.placement === 'podbor_prescoring_mfo_and_cards')).toBe(true);
    // Must never include non_resident_only offer for RF user
    expect(picked.some((p) => p.offer.slug === 'finmi-nerezidentam')).toBe(false);
  });

  it('returns STRICTLY 0 offer cards for every hard stop factor', () => {
    const hardStopCases = [
      { ...idealBase, selfBan: true },
      { ...idealBase, fz161Block: true },
      { ...idealBase, activeBankruptcy: true },
      { ...idealBase, age18Plus: false },
      { ...idealBase, hasPersonalCard: false },
      { ...idealBase, creditHistory: 'open_gt30' as const, fsspStatus: 'arrest' as const },
      { ...idealBase, citizenship: 'other' as const },
    ];

    for (const scenario of hardStopCases) {
      const res = evaluateLoanPrescoring(scenario);
      expect(res.offersBlockedByHardStop).toBe(true);
      const picked = selectPrescoringOffers(sampleCatalog, scenario, res);
      expect(picked).toEqual([]);
    }
  });

  it('selects ONLY bank credit cards (0 MFOs) when EBS is missing after 2027-03-01', () => {
    const noEbs = {
      ...idealBase,
      monthlyIncomeRub: 70_000,
      monthlyPaymentsRub: 5_000,
      hasEbs: false,
      referenceDate: '2027-03-05',
    };
    const res = evaluateLoanPrescoring(noEbs);
    expect(res.recommendedRoute).toBe('credit_cards_no_ebs');

    const picked = selectPrescoringOffers(sampleCatalog, noEbs, res);
    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.length).toBeLessThanOrEqual(3);
    expect(picked.every((p) => p.offer.category === 'credit_card')).toBe(true);
    expect(picked.every((p) => p.placement === 'podbor_prescoring_credit_cards_no_ebs')).toBe(true);
  });

  it('selects ONLY bank refinance/cash loans (0 MFOs, 0 PTS MKK) when 545-FZ limit hits after 2027-04-01', () => {
    const hit545 = {
      ...idealBase,
      fz545LimitHit: true,
      referenceDate: '2027-04-02',
    };
    const res = evaluateLoanPrescoring(hit545);
    expect(res.recommendedRoute).toBe('refinance_and_545fz');

    const picked = selectPrescoringOffers(sampleCatalog, hit545, res);
    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.length).toBeLessThanOrEqual(3);
    expect(picked.every((p) => p.offer.category === 'refinance')).toBe(true);
    expect(picked.some((p) => p.offer.slug === 'mkk-tor-pts')).toBe(false);
    expect(picked[0]?.offer.slug).toBe('tbank-refinansirovanie');
    expect(picked.every((p) => p.placement === 'podbor_prescoring_refinance_and_545fz')).toBe(true);
  });

  it('selects 2-3 CIS offers for CIS citizen profile', () => {
    const cis = { ...idealBase, citizenship: 'cis' as const };
    const res = evaluateLoanPrescoring(cis);
    expect(res.recommendedRoute).toBe('cis_showcase');

    const picked = selectPrescoringOffers(sampleCatalog, cis, res);
    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.length).toBeLessThanOrEqual(3);
    expect(
      picked.every((p) =>
        p.offer.intentTags?.some((t) => t === 'non_resident' || t === 'non_resident_only'),
      ),
    ).toBe(true);
    expect(picked.every((p) => p.placement === 'podbor_prescoring_cis_showcase')).toBe(true);
  });

  it('handles empty DB catalog gracefully without throwing', () => {
    const res = evaluateLoanPrescoring(idealBase);
    expect(selectPrescoringOffers([], idealBase, res)).toEqual([]);
  });

  it('passes podbor_prescoring_{route} cleanly through LeadGid click attribution and trackingUrl', () => {
    const parsed = clickAttribution.parse({
      pageSlug: 'podbor-zaima',
      calcSegment: 'podbor_prescoring_credit_cards_no_ebs',
      pos: '2',
    });
    const dest = trackingUrl(
      'https://go.leadgid.ru/aff_c?offer_id=7652&aff_id=12345',
      '11111111-2222-4333-8444-555555555555',
      parsed,
      true,
    );
    expect(dest.searchParams.get('sub1')).toBe('podbor-zaima');
    expect(dest.searchParams.get('sub2')).toBe('podbor_prescoring_credit_cards_no_ebs');
    expect(dest.searchParams.get('aff_sub2')).toBe('podbor_prescoring_credit_cards_no_ebs');
    expect(dest.searchParams.get('aff_sub3')).toBe('2');
    expect(dest.searchParams.get('aff_sub')).toBe('11111111-2222-4333-8444-555555555555');
  });

  it('validates offer_clicked with valid offer_slug and rejects invalid offer_slug or extra fields in /api/tools/prescoring-events', async () => {
    expect(
      prescoringEventSchema.safeParse({
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'offer_clicked',
        score_band: 'high',
        route_code: 'mfo_and_cards',
        offer_slug: 'zaimix-mfo',
      }).success,
    ).toBe(true);

    // offer_clicked without offer_slug -> rejected
    expect(
      prescoringEventSchema.safeParse({
        event_type: 'offer_clicked',
        score_band: 'high',
        route_code: 'mfo_and_cards',
      }).success,
    ).toBe(false);

    // Invalid slug characters (PII attempt) -> 400
    const badSlugReq = new Request('https://opora-dolg.ru/api/tools/prescoring-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.70' },
      body: JSON.stringify({
        event_type: 'offer_clicked',
        score_band: 'high',
        route_code: 'mfo_and_cards',
        offer_slug: 'Иван Иванов',
      }),
    });
    expect((await postPrescoringEvents(badSlugReq)).status).toBe(400);
  });
});
