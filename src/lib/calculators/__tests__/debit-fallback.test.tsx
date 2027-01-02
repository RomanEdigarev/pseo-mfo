import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OfferCard } from '@/components/offer-card';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import {
  evaluateDualPrescoring,
  selectDualPrescoringOffers,
  selectPrescoringFallbackOffers,
} from '../dual-prescoring';
import { prescoringInputSchema } from '../loan-prescoring';
import type { PrescoringOfferDto } from '../prescoring-offers';

const debitOffer: PrescoringOfferDto = {
  id: 91,
  slug: 'vtb-debit-card',
  category: 'debit_card',
  isActive: true,
  title: 'ВТБ — Дебетовая карта для жизни',
  legalEntity: 'Банк ВТБ (ПАО)',
  inn: '7702070139',
  erid: '2W5zFJ91000',
  rateText: 'Обслуживание 0 ₽ · кэшбэк до 15%',
  pskText: 'Не применяется',
  minAmountRub: 0,
  maxAmountRub: 0,
  officialTermsUrl: 'https://www.vtb.ru/personal/karty/debetovye/',
  hasSbp: true,
  isRoundTheClock: true,
  priorityWeight: 120,
  epcRub: 0,
};

const bflOffer: PrescoringOfferDto = {
  id: 92,
  slug: 'pravo-bfl',
  category: 'bfl',
  isActive: true,
  title: 'Правовой центр — Списание долгов по 127-ФЗ',
  legalEntity: 'ООО «Правовой центр»',
  inn: '7701234567',
  erid: '2W5zFJ92000',
  rateText: 'от 8 000 ₽/мес по договору',
  pskText: 'Не применяется',
  minAmountRub: 250_000,
  maxAmountRub: 5_000_000,
  hasSbp: false,
  isRoundTheClock: false,
  priorityWeight: 130,
  epcRub: 0,
};

const baseInput = prescoringInputSchema.parse({
  age18Plus: true,
  citizenship: 'rf',
  selfBan: false,
  fz161Block: false,
  activeBankruptcy: false,
  hasEbs: true,
  fz545LimitHit: false,
  creditHistory: 'good',
  monthlyIncomeRub: 70_000,
  monthlyPaymentsRub: 10_000,
  requestedAmountRub: 15_000,
  termDays: 14,
  fsspStatus: 'none',
  activeMfoCount: 0,
  employment: 'official',
  hasGosuslugi: true,
  hasPersonalCard: true,
  referenceDate: '2026-12-30',
});

describe('Prescoring non-credit fallback (debit_fallback + bfl) and DebitCard OfferCard', () => {
  it('offers debit_fallback under selfBan while keeping credit offers strictly empty', () => {
    const dual = evaluateDualPrescoring('podbor_zaima', { ...baseInput, selfBan: true });
    expect(selectDualPrescoringOffers([debitOffer, bflOffer], dual, 'mfo')).toEqual([]);
    expect(selectDualPrescoringOffers([debitOffer, bflOffer], dual, 'card')).toEqual([]);

    const fallback = selectPrescoringFallbackOffers([debitOffer, bflOffer], dual);
    expect(fallback).not.toBeNull();
    expect(fallback?.description).toContain('31-ФЗ');
    expect(fallback?.offers.map((i) => i.offer.id)).toEqual([91]);
    expect(fallback?.offers[0]?.placement).toBe('debit_fallback');
  });

  it('prioritizes bfl + debit_card when activeBankruptcy or FSSP debt stress blocks credit', () => {
    const dual = evaluateDualPrescoring('podbor_zaima', {
      ...baseInput,
      activeBankruptcy: true,
      fsspStatus: 'arrest',
    });
    const fallback = selectPrescoringFallbackOffers([debitOffer, bflOffer], dual);
    expect(fallback?.offers.map((i) => i.placement)).toEqual(['bfl_other', 'debit_fallback']);
  });

  it('blocks debit cards on fz161Block and returns null for underage or credit-eligible users', () => {
    const fz161 = evaluateDualPrescoring('podbor_zaima', { ...baseInput, fz161Block: true });
    expect(selectPrescoringFallbackOffers([debitOffer], fz161)).toBeNull();

    const underage = evaluateDualPrescoring('podbor_zaima', { ...baseInput, age18Plus: false });
    expect(selectPrescoringFallbackOffers([debitOffer, bflOffer], underage)).toBeNull();

    const eligible = evaluateDualPrescoring('podbor_zaima', baseInput);
    expect(selectPrescoringFallbackOffers([debitOffer, bflOffer], eligible)).toBeNull();
  });

  it('renders DebitCard OfferCard with 38-FZ marking, nofollow sponsored, and non-credit footer without PSK', () => {
    const html = renderToStaticMarkup(
      <OfferCard
        offer={debitOffer}
        pageSlug="podbor-zaima"
        calcSegment="debit_fallback"
        position={1}
      />,
    );

    expect(html).toContain('Дебетовая карта');
    expect(html).toContain('data-debit-card-footer');
    expect(html).toContain('/api/go/91?pageSlug=podbor-zaima&amp;calcSegment=debit_fallback&amp;pos=1');
    expect(html).toContain('rel="noopener noreferrer nofollow sponsored"');
    expect(html).toContain('erid: 2W5zFJ91000');
    expect(html).toContain('Изучите все условия обслуживания карты на сайте банка');
    expect(html).not.toContain('Полная стоимость кредита (займа)');
    expect(isBlockedBrandText(html)).toBe(false);
  });
});
