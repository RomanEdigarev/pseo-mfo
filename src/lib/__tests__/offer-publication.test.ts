import { describe, expect, it } from 'vitest';
import seedOffers from '../../db/seed-offers.json';
import { getOfferForPublication } from '../offer-publication';
import { blockedBrandExamples } from './fixtures/blocked-brand-examples';

const row = {
  id: 1,
  slug: 'legal-service',
  category: 'bfl',
  isActive: true,
  title: 'Правовая помощь',
  legalEntity: 'ООО «Правовая помощь»',
  inn: '1234567894',
  erid: '2VtzFiction42',
  rateText: 'Стоимость по договору',
  pskText: 'Не применяется',
  minAmountRub: 250_000,
  maxAmountRub: 2_000_000,
  payoutMethods: ['sbp'],
  isRoundTheClock: true,
  affiliateUrl: 'https://legacy.internal/click',
};
const partner = { affiliateUrl: 'https://partner.internal/click', erid: row.erid };
const credit = { ...row, rateText: '28% годовых', pskText: '30,1–32,1% годовых' };
const officialTermsUrl = 'https://lender.internal/terms';

describe('Публикация партнёрских карточек', () => {
  it('проверяет реквизиты и использует серверный адрес без передачи его в карточку', () => {
    const result = getOfferForPublication(row, partner);
    expect(result?.affiliateUrl).toBe(partner.affiliateUrl);
    expect(result?.offer).toMatchObject({ id: row.id, erid: row.erid, hasSbp: true, isRoundTheClock: true });
    expect(result?.offer).not.toHaveProperty('affiliateUrl');
  });

  it.each(['refinance', 'credit_card'])('принимает %s с реквизитами и официальными условиями', (category) => {
    const entry = { ...credit, category };
    expect(getOfferForPublication(entry, { ...partner, officialTermsUrl })?.offer).toMatchObject({ category, officialTermsUrl });
    expect(getOfferForPublication(entry, partner)).toBeNull();
    expect(getOfferForPublication({ ...entry, pskText: 'Уточняется' }, { ...partner, officialTermsUrl })).toBeNull();
  });

  it('принимает debit_card без кредитной ПСК и не пропускает expectedPayoutRub в публичную карточку', () => {
    const debitRow = {
      ...row,
      slug: 'vtb-debetovaya-karta',
      category: 'debit_card',
      title: 'ВТБ — Дебетовая карта для жизни',
      pskText: 'Не применяется',
      rateText: 'Обслуживание 0 ₽ · кэшбэк до 15%',
      minAmountRub: 0,
      maxAmountRub: 0,
      expectedPayoutRub: '2500.00',
    };
    const published = getOfferForPublication(debitRow, { ...partner, officialTermsUrl });
    expect(published?.offer).toMatchObject({
      category: 'debit_card',
      officialTermsUrl,
      erid: row.erid,
    });
    expect(published?.offer).not.toHaveProperty('expectedPayoutRub');
    expect(published?.offer).not.toHaveProperty('affiliateUrl');
    expect(getOfferForPublication(debitRow, partner)).toBeNull();
  });

  it.each([
    { isActive: false },
    { erid: 'REPLACE_WITH_REAL_ERID_FROM_CPA' },
    { erid: '' },
    { erid: 'DEMOERID123' },
    { inn: '0000000000' },
    { legalEntity: '' },
    { title: 'Гарантированное списание' },
    { title: 'Без отказа всем' },
    { title: 'Гарантируем выдачу' },
    { minAmountRub: 3_000_000 },
  ])('скрывает непригодную запись %o', (fields) => {
    const entry = { ...row, ...fields };
    expect(getOfferForPublication(entry, { ...partner, erid: entry.erid })).toBeNull();
  });

  it('скрывает оффер без серверной конфигурации или с несовпадающим ERID', () => {
    expect(getOfferForPublication(row, undefined)).toBeNull();
    expect(getOfferForPublication(row, { ...partner, erid: '2VtzAnother' })).toBeNull();
  });

  it.each(['https://partner.example/click', 'https://partner.internal/replace_with_real_url'])('скрывает заполнители ссылки %s', (affiliateUrl) => {
    expect(getOfferForPublication(row, { ...partner, affiliateUrl })).toBeNull();
  });

  it('скрывает все исходные демо-записи даже при ручном включении', () => {
    for (const demo of seedOffers) {
      expect(demo.isActive).toBe(false);
      expect(demo.affiliateUrl).toBe('');
      expect(demo.erid).toBe('');
      expect(getOfferForPublication({ ...demo, id: 1, isActive: true }, { ...partner, erid: demo.erid })).toBeNull();
    }
  });

  it('применяет firewall к тексту карточки и закодированному адресу', () => {
    for (const blocked of blockedBrandExamples) {
      expect(getOfferForPublication({ ...row, title: blocked }, partner)).toBeNull();
      const encoded = Array.from(Buffer.from(blocked), (byte) => `%${byte.toString(16).padStart(2, '0')}`).join('');
      expect(getOfferForPublication(row, { ...partner, affiliateUrl: `https://partner.internal/${encoded}` })).toBeNull();
    }
  });
});
