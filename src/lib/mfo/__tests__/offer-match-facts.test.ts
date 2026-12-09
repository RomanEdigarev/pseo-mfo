import { describe, expect, it } from 'vitest';
import { getOfferMatchFacts } from '../offer-match-facts';
import type { PublicMfoOffer } from '../catalog';

function sampleOffer(overrides: Partial<PublicMfoOffer> = {}): PublicMfoOffer {
  return {
    id: 101,
    slug: 'sample-mfo',
    category: 'mfo',
    title: 'Тест Займ',
    legalEntity: 'ООО МКК «Тест Займ»',
    inn: '5262390614',
    erid: 'erid-test-101',
    minAmountRub: 3000,
    maxAmountRub: 30000,
    minTermDays: 7,
    maxTermDays: 30,
    dailyRatePct: 0.8,
    rateText: 'до 0,8% в день',
    pskText: 'ПСК 0–292% годовых',
    officialTermsUrl: 'https://example-mfo.ru/terms',
    firstLoanPromotion: {
      minAmountRub: 3000,
      maxAmountRub: 15000,
      minTermDays: 7,
      maxTermDays: 21,
      pskPct: 0,
      availableForRepeat: false,
    },
    isZeroPercentFirstLoan: true,
    acceptsBadCredit: true,
    isRoundTheClock: true,
    noPhoneCalls: false,
    ageMin: 18,
    ageMax: 70,
    approvalRatePct: 80,
    payoutMethods: ['card_mir', 'sbp'],
    hasSbp: true,
    epcRub: 100,
    priorityWeight: 100,
    isActive: true,
    cbrRegistryNumber: '2103045009999',
    termsVerifiedAt: '2026-12-07',
    ...overrides,
  };
}

describe('getOfferMatchFacts', () => {
  it('проверяет совпадение суммы, срока и подтверждённой акции 0%', () => {
    const facts = getOfferMatchFacts(sampleOffer(), { amountRub: 10000, termDays: 14 });
    expect(facts.matchesAmount).toBe(true);
    expect(facts.matchesDays).toBe(true);
    expect(facts.hasVerifiedZeroPromo).toBe(true);
    expect(facts.cbrVerifiedLabel).toBe('Реестр ЦБ · проверено 07.12.2026');
    expect(facts.cbrComplaintsBadge?.label).toContain('жалоб на 100 тыс. договоров');
  });

  it('возвращает false при выходе за границы суммы, срока или акции 0%', () => {
    const facts = getOfferMatchFacts(sampleOffer(), { amountRub: 25000, termDays: 45 });
    expect(facts.matchesAmount).toBe(true);
    expect(facts.matchesDays).toBe(false);
    expect(facts.hasVerifiedZeroPromo).toBe(false);
  });

  it('никогда не подставляет текущую дату при пустом termsVerifiedAt', () => {
    const facts = getOfferMatchFacts(sampleOffer({ termsVerifiedAt: null }));
    expect(facts.cbrVerifiedLabel).toBe('Дата сверки не указана');
    expect(facts.cbrVerifiedLabel).not.toMatch(/\d{2}\.\d{2}\.\d{4}/);
  });

  it('не показывает ложных «0 жалоб» при отсутствии ИНН в отчёте ЦБ', () => {
    const knownClean = getOfferMatchFacts(sampleOffer({ inn: '1215150103' }));
    expect(knownClean.cbrComplaintsBadge?.label).toBe('Вне антирэнкинга жалоб ЦБ (2025 г.)');
    expect(knownClean.cbrComplaintsBadge?.label).not.toContain('0 жалоб');

    const unknownInn = getOfferMatchFacts(sampleOffer({ inn: '0000000000' }));
    expect(unknownInn.cbrComplaintsBadge).toBeNull();
  });
});
