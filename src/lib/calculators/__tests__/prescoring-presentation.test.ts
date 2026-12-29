import { describe, expect, it } from 'vitest';
import { isBlockedBrandText, isMisleadingPromiseText } from '@/lib/firewall-guard';
import type { PrescoringOfferDto } from '../prescoring-offers';
import {
  buildOfferMatchBadges,
  isUniversalHardStop,
  resolveScorePresentation,
  UNIVERSAL_HARD_STOP_CODES,
} from '../prescoring-presentation';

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

describe('resolveScorePresentation (4-level UX tone & hard stops)', () => {
  it('returns positive green zone for 75..100 without hard stops', () => {
    for (const score of [75, 85, 100]) {
      const p = resolveScorePresentation(score, []);
      expect(p.tone).toBe('positive');
      expect(p.band).toBe('high');
      expect(p.probabilityRangeLabel).toBe('70–85%');
      expect(p.allowOffers).toBe(true);
    }
  });

  it('returns constructive non-scary tone (NEVER danger/red) for borderline zone 40..74', () => {
    for (const score of [40, 58, 74]) {
      const p = resolveScorePresentation(score, []);
      expect(p.tone).toBe('constructive');
      expect(p.band).toBe('medium');
      expect(p.headline).toBe('Шансы есть при правильном подборе');
      expect(p.probabilityRangeLabel).toBe('40–65%');
      expect(p.allowOffers).toBe(true);
    }
  });

  it('returns cautious non-panic tone for 20..39 without hard stops', () => {
    for (const score of [20, 28, 39]) {
      const p = resolveScorePresentation(score, []);
      expect(p.tone).toBe('cautious');
      expect(p.band).toBe('low');
      expect(p.probabilityRangeLabel).toBe('15–35%');
      expect(p.allowOffers).toBe(true);
    }
  });

  it('returns danger tone and allowOffers=false ONLY on hard stops or score < 20', () => {
    const byStop = resolveScorePresentation(88, ['self_ban_active']);
    expect(byStop.tone).toBe('danger');
    expect(byStop.band).toBe('critical');
    expect(byStop.probabilityRangeLabel).toBe('менее 15%');
    expect(byStop.allowOffers).toBe(false);

    const byLowScore = resolveScorePresentation(19, []);
    expect(byLowScore.tone).toBe('danger');
    expect(byLowScore.allowOffers).toBe(false);
  });

  it('classifies exactly the 4 universal 100% refusal stop-factors', () => {
    expect(UNIVERSAL_HARD_STOP_CODES).toEqual([
      'age_under_18',
      'self_ban_active',
      'fz161_fincert',
      'active_bankruptcy',
    ]);
    for (const code of UNIVERSAL_HARD_STOP_CODES) {
      expect(isUniversalHardStop(code)).toBe(true);
    }
    expect(isUniversalHardStop('ebs_required_mkk')).toBe(false);
    expect(isUniversalHardStop('non_rf_citizenship')).toBe(false);
  });
});

describe('buildOfferMatchBadges (strictly factual DB-derived badges)', () => {
  it('builds factual MFO badges without claiming no-EBS', () => {
    const mfo = makeOffer({
      id: 20,
      slug: 'zaimix-mfo',
      category: 'mfo',
      title: 'Займикс',
      isZeroPercentFirstLoan: true,
      minAmountRub: 1_000,
      maxAmountRub: 30_000,
    });

    const badges = buildOfferMatchBadges(mfo, {
      requestedAmountOrLimitRub: 15_000,
      citizenship: 'rf',
      zeroPercentApplied: true,
    });

    expect(badges).toContain('Подходит под сумму');
    expect(badges).toContain('Первый займ 0%');
    expect(badges).not.toContain('Без биометрии ЕБС');
    expect(badges.length).toBeLessThanOrEqual(3);
  });

  it('builds factual bank credit card badges (limit match, no-EBS, grace days, 2-NDFL from real DB features)', () => {
    const vtbCard = makeOffer({
      id: 47,
      slug: 'vtb-karta-vozmozhnostey',
      category: 'credit_card',
      title: 'ВТБ — Карта возможностей',
      legalEntity: 'Банк ВТБ (ПАО)',
      minAmountRub: 10_000,
      maxAmountRub: 1_000_000,
      maxTermDays: 200,
      features: ['Первый льготный период 200 дней', 'До 300 000 ₽ без справки о доходах'],
    });

    const badgesInRange = buildOfferMatchBadges(vtbCard, {
      requestedAmountOrLimitRub: 80_000,
      citizenship: 'rf',
    });
    expect(badgesInRange).toEqual([
      'Подходит под лимит',
      'Без биометрии ЕБС',
      'Льготный период до 200 дн.',
    ]);

    const badgesWithNo2Ndfl = buildOfferMatchBadges(vtbCard, {
      requestedAmountOrLimitRub: 5_000,
      citizenship: 'rf',
    });
    expect(badgesWithNo2Ndfl).toEqual([
      'Без биометрии ЕБС',
      'Льготный период до 200 дн.',
      'Без справки 2-НДФЛ',
    ]);
  });

  it('adds CIS badge strictly when citizenship is cis and offer has non_resident tag', () => {
    const cisMfo = makeOffer({
      id: 32,
      slug: 'tezfinance-mfo',
      category: 'mfo',
      title: 'TezFinance',
      maxAmountRub: 100_000,
      intentTags: ['non_resident', 'sbp'],
    });

    const cisBadges = buildOfferMatchBadges(cisMfo, {
      requestedAmountOrLimitRub: 20_000,
      citizenship: 'cis',
      zeroPercentApplied: false,
    });
    expect(cisBadges).toContain('Для граждан СНГ');

    const rfBadges = buildOfferMatchBadges(cisMfo, {
      requestedAmountOrLimitRub: 20_000,
      citizenship: 'rf',
      zeroPercentApplied: false,
    });
    expect(rfBadges).not.toContain('Для граждан СНГ');
  });

  it('adds refinance badge for bank refinance offers and excludes no-EBS on PTS MKK', () => {
    const bankRefi = makeOffer({
      id: 48,
      slug: 'tbank-refinansirovanie',
      category: 'refinance',
      title: 'Т-Банк — Рефинансирование',
      legalEntity: 'АО «ТБанк»',
      minAmountRub: 50_000,
      maxAmountRub: 5_000_000,
    });

    const badges = buildOfferMatchBadges(bankRefi, {
      requestedAmountOrLimitRub: 100_000,
      citizenship: 'rf',
      isRefinanceRoute: true,
    });
    expect(badges).toEqual([
      'Подходит под сумму',
      'Без биометрии ЕБС',
      'Подходит для рефинансирования',
    ]);
  });

  it('never produces forbidden 38-FZ promises or blocked brands across all badge branches', () => {
    const offers: PrescoringOfferDto[] = [
      makeOffer({
        id: 1,
        slug: 'test-mfo',
        category: 'mfo',
        title: 'МФО',
        intentTags: ['non_resident'],
        features: ['Только по паспорту'],
      }),
      makeOffer({
        id: 2,
        slug: 'test-card',
        category: 'credit_card',
        title: 'Карта',
        legalEntity: 'ПАО «ТестБанк»',
        maxTermDays: 120,
        features: ['120 дней без %', 'Без справки о доходах'],
      }),
      makeOffer({
        id: 3,
        slug: 'test-refi',
        category: 'refinance',
        title: 'Рефинансирование',
        legalEntity: 'ПАО «ТестБанк»',
      }),
    ];

    for (const offer of offers) {
      const badges = buildOfferMatchBadges(offer, {
        requestedAmountOrLimitRub: 15_000,
        citizenship: 'cis',
        zeroPercentApplied: true,
        isRefinanceRoute: true,
      });
      for (const badge of badges) {
        expect(isMisleadingPromiseText(badge)).toBe(false);
        expect(isBlockedBrandText(badge)).toBe(false);
      }
    }
  });
});
