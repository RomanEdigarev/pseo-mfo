import { describe, expect, it } from 'vitest';
import {
  buildIntentComparisonMatrixModel,
  getCardTermsMetadata,
  resolveIntentMatrixKind,
  type IntentMatrixOfferInput,
} from '@/lib/mfo/card-terms-metadata';

const vtbCard: IntentMatrixOfferInput = {
  id: 47,
  slug: 'vtb-karta-vozmozhnostey',
  category: 'credit_card',
  title: 'ВТБ — Карта возможностей',
  legalEntity: 'Банк ВТБ (ПАО)',
  inn: '7702070139',
  erid: '2W5zFJ47000',
  minAmountRub: 10_000,
  maxAmountRub: 1_000_000,
  pskText: '9,832% – 24,706% годовых',
  rateText: 'от 9,9% до 24,9% годовых',
  officialTermsUrl: 'https://www.vtb.ru/personal/karty/kreditnye/vozmozhnosti/',
  hasSbp: true,
  isRoundTheClock: true,
};

const tbankCard: IntentMatrixOfferInput = {
  id: 45,
  slug: 'tbank-kreditnaya-karta',
  category: 'credit_card',
  title: 'Т-Банк — Кредитная карта Платинум',
  legalEntity: 'АО «ТБанк»',
  inn: '7710140679',
  erid: '2W5zFJ45000',
  minAmountRub: 10_000,
  maxAmountRub: 1_000_000,
  pskText: '29,9% – 59,9% годовых',
  rateText: 'от 29,9% годовых (0% до 55 дней)',
  officialTermsUrl: 'https://www.tbank.ru/cards/credit-cards/tinkoff-platinum/',
  hasSbp: true,
  isRoundTheClock: true,
};

const tbankRefinance: IntentMatrixOfferInput = {
  id: 48,
  slug: 'tbank-refinansirovanie',
  category: 'refinance',
  title: 'Т-Банк — Рефинансирование кредитов',
  legalEntity: 'АО «ТБанк»',
  inn: '7710140679',
  erid: '2W5zFJ48000',
  minAmountRub: 50_000,
  maxAmountRub: 5_000_000,
  pskText: '19,9% – 39,9% годовых',
  rateText: 'от 19,9% годовых',
  officialTermsUrl: 'https://www.tbank.ru/loans/refinancing/',
  hasSbp: true,
  isRoundTheClock: true,
};

const ptsRefinance: IntentMatrixOfferInput = {
  id: 40,
  slug: 'mkk-tor-pts',
  category: 'refinance',
  title: 'МКК ТОР — Заём под залог ПТС',
  legalEntity: 'ООО МКК «ТОР»',
  inn: '7701122334',
  erid: '2W5zFJ40000',
  minAmountRub: 100_000,
  maxAmountRub: 20_000_000,
  pskText: '66% – 84% годовых',
  rateText: 'от 5,5% в месяц',
  officialTermsUrl: 'https://mkk-tor.ru/terms',
  hasSbp: false,
  isRoundTheClock: false,
};

const dobrozaimMfo: IntentMatrixOfferInput = {
  id: 24,
  slug: 'dobrozaim-mfo',
  category: 'mfo',
  title: 'Доброзайм',
  legalEntity: 'ООО МФК «Саммит»',
  inn: '7728771970',
  erid: '2W5zFJ24000',
  minAmountRub: 1_000,
  maxAmountRub: 15_000,
  pskText: '0,000–292,000% годовых',
  rateText: '0–0,8% в день',
  officialTermsUrl: 'https://dobrozaim.ru/terms',
  hasSbp: true,
  isRoundTheClock: true,
  ageMin: 18,
  ageMax: 90,
  isZeroPercentFirstLoan: true,
  priorityWeight: 160,
  approvalRatePct: 53,
  payoutMethods: ['card_mir', 'sbp'],
};

const ekapustaMfo: IntentMatrixOfferInput = {
  id: 1,
  slug: 'ekapusta-mfo',
  category: 'mfo',
  title: 'Екапуста',
  legalEntity: 'ООО МКК «Русинтерфинанс»',
  inn: '5408292849',
  erid: '2W5zFJ01000',
  minAmountRub: 1_000,
  maxAmountRub: 30_000,
  pskText: 'ПСК 0,000% – 292,000% годовых',
  rateText: '0% первый (до 21 дня), далее до 0,8%/день',
  officialTermsUrl: 'https://ekapusta.com/terms',
  hasSbp: true,
  isRoundTheClock: true,
  ageMin: 18,
  ageMax: 75,
  isZeroPercentFirstLoan: true,
  acceptsBadCredit: true,
  noPhoneCalls: true,
  priorityWeight: 155,
  approvalRatePct: 60,
  payoutMethods: ['card_mir', 'sbp'],
};

const baibolCisMfo: IntentMatrixOfferInput = {
  id: 39,
  slug: 'baibol-mfo',
  category: 'mfo',
  title: 'Байбол',
  legalEntity: 'ООО МКК «Байбол»',
  inn: '7810412345',
  erid: '2W5zFJ39000',
  minAmountRub: 10_000,
  maxAmountRub: 30_000,
  pskText: '230% – 232% годовых',
  rateText: '0% на 14 дней, далее 0,63% в день',
  officialTermsUrl: 'https://baibol.ru/terms',
  hasSbp: true,
  isRoundTheClock: false,
  ageMin: 21,
  ageMax: 70,
  isZeroPercentFirstLoan: true,
  intentTags: ['non_resident', 'citizenship_kg_tj_uz'],
};

describe('resolveIntentMatrixKind', () => {
  it('maps all priority Google Top-10 and Yandex clusters to exact matrix kinds', () => {
    expect(resolveIntentMatrixKind('kreditnye-karty-so-snyatiem-nalichnyh')).toBe(
      'cash_withdrawal_cards',
    );
    expect(resolveIntentMatrixKind('refinansirovanie-kreditnyh-kart-drugih-bankov')).toBe(
      'balance_transfer_refinance',
    );
    expect(resolveIntentMatrixKind('posle-bankrotstva')).toBe('bankruptcy_and_unemployed');
    expect(resolveIntentMatrixKind('bezrabotnym')).toBe('bankruptcy_and_unemployed');
    expect(resolveIntentMatrixKind('grazhdanam-kazahstana')).toBe('cis_non_residents');
    expect(resolveIntentMatrixKind('kirgiziya')).toBe('cis_non_residents');
    expect(resolveIntentMatrixKind('grazhdanam-sng')).toBe('cis_non_residents');
    expect(resolveIntentMatrixKind('tadzhikistan')).toBe('cis_non_residents');
    expect(resolveIntentMatrixKind('uzbekistan')).toBe('cis_non_residents');
    expect(resolveIntentMatrixKind('dlya-migrantov')).toBe('cis_non_residents');
    expect(resolveIntentMatrixKind('pensioneram')).toBe('pensioners');
    expect(resolveIntentMatrixKind('pensioneram-do-80-let')).toBe('pensioners');
    expect(resolveIntentMatrixKind('na-30-dney')).toBeNull();
    expect(resolveIntentMatrixKind(undefined)).toBeNull();
  });
});

describe('buildIntentComparisonMatrixModel', () => {
  it('builds cash_withdrawal_cards table strictly from credit_card offers with verified limits', () => {
    const model = buildIntentComparisonMatrixModel({
      kind: 'cash_withdrawal_cards',
      routeSlug: 'kreditnye-karty-so-snyatiem-nalichnyh',
      offers: [vtbCard, tbankCard, tbankRefinance],
    });
    expect(model).not.toBeNull();
    expect(model?.rows.map((r) => r.offerId)).toEqual([47, 45]);
    expect(model?.rows[0]?.cells[0]).toContain('100 000');
    expect(model?.rows[1]?.cells[1]).toContain('грейс не действует');
    expect(model?.rows[0]?.pskLine).toContain('Полная стоимость кредита (займа)');
  });

  it('builds balance_transfer_refinance prioritizing 0% balance transfer cards and excluding PTs collateral', () => {
    const model = buildIntentComparisonMatrixModel({
      kind: 'balance_transfer_refinance',
      routeSlug: 'refinansirovanie-kreditnyh-kart-drugih-bankov',
      offers: [ptsRefinance, tbankRefinance, tbankCard, vtbCard],
    });
    expect(model).not.toBeNull();
    expect(model?.rows.map((r) => r.offerId)).toEqual([47, 45, 48]);
    expect(model?.rows[0]?.cells[0]).toContain('200 дней');
    expect(model?.rows[1]?.cells[0]).toContain('120 дней');
  });

  it('excludes CIS-only offers from RF bankruptcy/unemployed and pensioner matrices and sorts pensioners by max age', () => {
    const bankruptcyModel = buildIntentComparisonMatrixModel({
      kind: 'bankruptcy_and_unemployed',
      routeSlug: 'posle-bankrotstva',
      offers: [baibolCisMfo, ekapustaMfo, dobrozaimMfo],
    });
    expect(bankruptcyModel?.rows.map((r) => r.offerId)).not.toContain(39);
    expect(bankruptcyModel?.lead).toContain('127-ФЗ');

    const pensionerModel = buildIntentComparisonMatrixModel({
      kind: 'pensioners',
      routeSlug: 'pensioneram-do-80-let',
      offers: [baibolCisMfo, ekapustaMfo, dobrozaimMfo],
    });
    expect(pensionerModel?.rows.map((r) => r.offerId)).toEqual([24, 1]);
    expect(pensionerModel?.rows[0]?.cells[0]).toContain('до 90 лет');
  });

  it('customizes EAEU (no patent) note for Kazakhstan/Kyrgyzstan CIS matrices', () => {
    const kzModel = buildIntentComparisonMatrixModel({
      kind: 'cis_non_residents',
      routeSlug: 'grazhdanam-kazahstana',
      offers: [baibolCisMfo],
    });
    expect(kzModel?.heading).toContain('Казахстана');
    expect(kzModel?.rows[0]?.cells[1]).toContain('патент не требуется');
    expect(kzModel?.rows[0]?.cells[1]).toContain('РКЛ МВД');
  });

  it('provides safe fallback metadata for unknown future card/refinance offers', () => {
    const fallback = getCardTermsMetadata({
      slug: 'future-bank-card',
      category: 'credit_card',
      minAmountRub: 15_000,
      maxAmountRub: 500_000,
    });
    expect(fallback.cashWithdrawalFreeLimit).toContain('тарифе');
    expect(fallback.balanceTransferGrace).toContain('500');
  });
});
