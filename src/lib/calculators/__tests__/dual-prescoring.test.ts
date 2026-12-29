import { describe, expect, it } from 'vitest';
import { POST as postPrescoringEvents } from '@/app/api/tools/prescoring-events/route';
import { clickAttribution, trackingUrl } from '@/lib/partner-tracking';
import {
  CARD_FACTOR_MAX_WEIGHTS,
  CARD_PRESCORING_DEFAULTS,
  evaluateCardPrescoring,
} from '../card-prescoring';
import {
  evaluateDualPrescoring,
  findOptimalCardLimitForGreenZone,
  findOptimalMfoAmountForGreenZone,
  selectDualPrescoringOffers,
} from '../dual-prescoring';
import { prescoringInputSchema } from '../loan-prescoring';
import { prescoringEventSchema } from '../prescoring-events';
import type { PrescoringOfferDto } from '../prescoring-offers';

function makeOffer(
  overrides: Partial<PrescoringOfferDto> &
    Pick<PrescoringOfferDto, 'id' | 'slug' | 'category' | 'title'>,
): PrescoringOfferDto {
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
    features: [],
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
    id: 45,
    slug: 'tbank-kreditnaya-karta',
    category: 'credit_card',
    title: 'Т-Банк — Кредитная карта Платинум',
    legalEntity: 'АО «ТБанк»',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    maxTermDays: 120,
    priorityWeight: 80,
    intentTags: ['credit_card', 'zero_pct'],
    features: ['120 дней без % при рефинансировании карты'],
  }),
  makeOffer({
    id: 47,
    slug: 'vtb-karta-vozmozhnostey',
    category: 'credit_card',
    title: 'ВТБ — Карта возможностей',
    legalEntity: 'Банк ВТБ (ПАО)',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    maxTermDays: 200,
    priorityWeight: 79,
    intentTags: ['credit_card', 'zero_pct'],
    features: ['Первый льготный период 200 дней', 'До 300 000 ₽ без справки о доходах'],
  }),
  makeOffer({
    id: 43,
    slug: 'zenit-kreditnaya-karta',
    category: 'credit_card',
    title: 'Банк ЗЕНИТ — Кредитная карта',
    legalEntity: 'ПАО Банк ЗЕНИТ',
    minAmountRub: 10_000,
    maxAmountRub: 1_000_000,
    maxTermDays: 120,
    priorityWeight: 76,
    intentTags: ['credit_card', 'zero_pct'],
    features: ['120 + 120 дней без %'],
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
];

const strongMfoBase = prescoringInputSchema.parse({
  age18Plus: true,
  citizenship: 'rf',
  selfBan: false,
  fz161Block: false,
  activeBankruptcy: false,
  hasEbs: true,
  fz545LimitHit: false,
  creditHistory: 'good',
  monthlyIncomeRub: 75_000,
  monthlyPaymentsRub: 8_000,
  requestedAmountRub: 15_000,
  termDays: 14,
  fsspStatus: 'none',
  activeMfoCount: 0,
  employment: 'official',
  hasGosuslugi: true,
  hasPersonalCard: true,
  referenceDate: '2026-12-29',
});

describe('evaluateCardPrescoring (bank credit card 2-layer engine)', () => {
  it('sums max weights strictly to 100 points', () => {
    const sum = Object.values(CARD_FACTOR_MAX_WEIGHTS).reduce((acc, n) => acc + n, 0);
    expect(sum).toBe(100);
  });

  it('applies 5% CBR PDN rule for dormant credit card limits on shelf', () => {
    const withoutDormant = evaluateCardPrescoring({
      ...CARD_PRESCORING_DEFAULTS,
      monthlyIncomeRub: 60_000,
      monthlyPaymentsRub: 10_000,
      dormantCardLimitsRub: 0,
      requestedLimitRub: 60_000,
    });
    const withDormant = evaluateCardPrescoring({
      ...CARD_PRESCORING_DEFAULTS,
      monthlyIncomeRub: 60_000,
      monthlyPaymentsRub: 10_000,
      dormantCardLimitsRub: 400_000, // +20 000 ₽/мес к ПДН
      requestedLimitRub: 60_000,
    });

    expect(withDormant.dormantCardMonthlyLoadRub).toBe(20_000);
    expect(withDormant.pdnPct).toBeGreaterThan(withoutDormant.pdnPct + 30);
    expect(withDormant.finalScore).toBeLessThan(withoutDormant.finalScore);
  });
});

describe('evaluateDualPrescoring & selectDualPrescoringOffers', () => {
  it('blocks BOTH scales and returns strictly 0 cards on all 4 universal hard stops on both pages', () => {
    const universalFlags = [
      { age18Plus: false },
      { selfBan: true },
      { fz161Block: true },
      { activeBankruptcy: true },
    ] as const;

    for (const flag of universalFlags) {
      const mfoDual = evaluateDualPrescoring('podbor_zaima', { ...strongMfoBase, ...flag });
      expect(mfoDual.mfoPresentation.tone).toBe('danger');
      expect(mfoDual.cardPresentation.tone).toBe('danger');
      expect(mfoDual.recommendedProduct).toBe('none');
      expect(selectDualPrescoringOffers(sampleCatalog, mfoDual, 'mfo')).toEqual([]);
      expect(selectDualPrescoringOffers(sampleCatalog, mfoDual, 'card')).toEqual([]);

      const cardDual = evaluateDualPrescoring('credit_card', {
        ...CARD_PRESCORING_DEFAULTS,
        ...flag,
      });
      expect(cardDual.mfoPresentation.tone).toBe('danger');
      expect(cardDual.cardPresentation.tone).toBe('danger');
      expect(cardDual.recommendedProduct).toBe('none');
      expect(selectDualPrescoringOffers(sampleCatalog, cardDual, 'mfo')).toEqual([]);
      expect(selectDualPrescoringOffers(sampleCatalog, cardDual, 'card')).toEqual([]);
    }
  });

  it('auto-switches from blocked MFO (no EBS after 2027-03-01) to bank credit cards with podbor_dual_switch_to_card', () => {
    const dual = evaluateDualPrescoring('podbor_zaima', {
      ...strongMfoBase,
      hasEbs: false,
      referenceDate: '2027-03-05',
    });

    expect(dual.universalHardStops).toEqual([]);
    expect(dual.mfoPresentation.tone).toBe('danger');
    expect(dual.mfoPresentation.allowOffers).toBe(false);
    expect(dual.cardPresentation.tone).toBe('positive');
    expect(dual.cardPresentation.allowOffers).toBe(true);
    expect(dual.recommendedProduct).toBe('card');
    expect(dual.switchedToAlternative).toBe(true);
    expect(dual.bridgeBanner).toBeTruthy();

    const picked = selectDualPrescoringOffers(sampleCatalog, dual);
    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.length).toBeLessThanOrEqual(3);
    expect(picked.every((item) => item.offer.category === 'credit_card')).toBe(true);
    expect(picked.every((item) => item.placement === 'podbor_dual_switch_to_card')).toBe(true);
    expect(picked.every((item) => item.matchBadges.includes('Без биометрии ЕБС'))).toBe(true);
  });

  it('auto-switches CIS citizen from blocked bank cards to CIS MFOs with card_dual_switch_to_mfo', () => {
    const dual = evaluateDualPrescoring('credit_card', {
      ...CARD_PRESCORING_DEFAULTS,
      citizenship: 'cis',
      referenceDate: '2026-12-29',
    });

    expect(dual.universalHardStops).toEqual([]);
    expect(dual.cardPresentation.tone).toBe('danger');
    expect(dual.cardPresentation.allowOffers).toBe(false);
    expect(dual.mfoPresentation.tone).toBe('constructive');
    expect(dual.mfoPresentation.allowOffers).toBe(true);
    expect(dual.recommendedProduct).toBe('mfo');
    expect(dual.switchedToAlternative).toBe(true);
    expect(dual.bridgeBanner).toContain('СНГ');

    const picked = selectDualPrescoringOffers(sampleCatalog, dual);
    expect(picked.length).toBeGreaterThanOrEqual(2);
    expect(picked.every((item) => item.offer.category === 'mfo')).toBe(true);
    expect(picked.every((item) => item.placement === 'card_dual_switch_to_mfo')).toBe(true);
    expect(picked.every((item) => item.matchBadges.includes('Для граждан СНГ'))).toBe(true);
  });

  it('keeps borderline 40-74 profile constructive with factual badges on shown offers', () => {
    // Borderline 40..74 with healthy PDN (<= 50%) -> constructive MFO cards with factual badges
    const borderline = evaluateDualPrescoring('podbor_zaima', {
      ...strongMfoBase,
      creditHistory: 'past_overdue',
      employment: 'unofficial',
      hasGosuslugi: false,
      monthlyIncomeRub: 60_000,
      monthlyPaymentsRub: 8_000,
      requestedAmountRub: 15_000,
      termDays: 14,
      activeMfoCount: 1,
    });

    expect(borderline.mfo.finalScore).toBeGreaterThanOrEqual(40);
    expect(borderline.mfo.finalScore).toBeLessThanOrEqual(74);
    expect(borderline.mfoPresentation.tone).toBe('constructive');
    expect(borderline.mfoPresentation.allowOffers).toBe(true);

    const pickedMfo = selectDualPrescoringOffers(sampleCatalog, borderline, 'mfo');
    expect(pickedMfo.length).toBeGreaterThanOrEqual(2);
    expect(pickedMfo.every((item) => item.offer.category === 'mfo')).toBe(true);
    expect(pickedMfo[0]?.matchBadges.length).toBeGreaterThan(0);

    // High PDN (>50%) borderline routes to bank refinance offers with refinance badge
    const highPdn = evaluateDualPrescoring('podbor_zaima', {
      ...strongMfoBase,
      creditHistory: 'past_overdue',
      monthlyIncomeRub: 45_000,
      monthlyPaymentsRub: 12_000,
      requestedAmountRub: 25_000,
      termDays: 21,
      activeMfoCount: 1,
    });
    expect(highPdn.mfo.finalScore).toBeGreaterThanOrEqual(40);
    expect(highPdn.mfo.finalScore).toBeLessThanOrEqual(74);
    const pickedRefi = selectDualPrescoringOffers(sampleCatalog, highPdn, 'mfo');
    expect(pickedRefi.length).toBeGreaterThanOrEqual(2);
    expect(pickedRefi.every((item) => item.offer.category === 'refinance')).toBe(true);
    expect(pickedRefi[0]?.matchBadges).toContain('Подходит для рефинансирования');
  });
});

describe('What-if green-zone optimizers', () => {
  it('finds highest MFO amount that lifts a borderline profile into green zone (>= 75)', () => {
    const borderline = prescoringInputSchema.parse({
      ...strongMfoBase,
      creditHistory: 'past_overdue',
      monthlyIncomeRub: 45_000,
      monthlyPaymentsRub: 12_000,
      requestedAmountRub: 35_000,
      termDays: 21,
      activeMfoCount: 0,
      referenceDate: '2026-12-29',
    });

    const baseDual = evaluateDualPrescoring('podbor_zaima', borderline);
    expect(baseDual.mfo.finalScore).toBeLessThan(75);
    expect(baseDual.mfoPresentation.tone).toBe('constructive');

    const optimal = findOptimalMfoAmountForGreenZone(borderline, '2026-12-29');
    expect(optimal).not.toBeNull();
    expect(optimal?.foundGreen).toBe(true);
    expect(optimal?.resultingScore).toBeGreaterThanOrEqual(75);
    expect(optimal?.targetValueRub).toBeLessThan(borderline.requestedAmountRub);
  });

  it('models closing dormant credit cards on shelf to lift bank card profile into green zone (>= 75)', () => {
    const overloadedCards = {
      ...CARD_PRESCORING_DEFAULTS,
      creditHistory: 'clean' as const,
      monthlyIncomeRub: 65_000,
      monthlyPaymentsRub: 16_000,
      dormantCardLimitsRub: 650_000, // +32 500 ₽/мес -> ПДН > 80% (score 68)
      requestedLimitRub: 120_000,
    };

    const base = evaluateCardPrescoring(overloadedCards);
    expect(base.finalScore).toBeLessThan(75);

    const optimal = findOptimalCardLimitForGreenZone(overloadedCards, true);
    expect(optimal).not.toBeNull();
    expect(optimal?.foundGreen).toBe(true);
    expect(optimal?.resultingScore).toBeGreaterThanOrEqual(75);
  });
});

describe('Expanded analytics & LeadGid attribution for dual-scale events', () => {
  it('accepts podbor_dual_switch_to_card and card_dual_switch_to_mfo in clickAttribution', () => {
    const cardSwitch = clickAttribution.parse({
      pageSlug: 'podbor-zaima',
      calcSegment: 'podbor_dual_switch_to_card',
      pos: '1',
    });
    const mfoSwitch = clickAttribution.parse({
      pageSlug: 'kalkulyator-kreditnoy-karty',
      calcSegment: 'card_dual_switch_to_mfo',
      pos: '2',
    });

    const url = trackingUrl(
      'https://go.leadgid.ru/aff_c?offer_id=7652&aff_id=12345',
      '11111111-2222-4333-8444-555555555555',
      cardSwitch,
      true,
    );
    expect(url.searchParams.get('aff_sub2')).toBe('podbor_dual_switch_to_card');
    expect(mfoSwitch.calcSegment).toBe('card_dual_switch_to_mfo');
  });

  it('accepts whatif_upgraded_to_green and dual_scale_switched on both pages and rejects invalid payloads', async () => {
    expect(
      prescoringEventSchema.safeParse({
        page_path: '/kalkulyator/podbor-zaima',
        event_type: 'whatif_upgraded_to_green',
        score_band: 'high',
        route_code: 'mfo_and_cards',
      }).success,
    ).toBe(true);

    expect(
      prescoringEventSchema.safeParse({
        page_path: '/kalkulyator/kalkulyator-kreditnoy-karty',
        event_type: 'dual_scale_switched',
        score_band: 'medium',
        route_code: 'card_dual_mfo_bridge',
        stop_factor_code: 'non_rf_citizenship',
      }).success,
    ).toBe(true);

    const badReq = new Request('https://opora-dolg.ru/api/tools/prescoring-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.88' },
      body: JSON.stringify({
        page_path: '/kalkulyator/kalkulyator-kreditnoy-karty',
        event_type: 'dual_scale_switched',
        score_band: 'high',
        route_code: 'card_approved_showcase',
        fio: 'PII should be blocked',
      }),
    });
    expect((await postPrescoringEvents(badReq)).status).toBe(400);
  });
});
