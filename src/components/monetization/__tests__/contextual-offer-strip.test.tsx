import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MfoChecker } from '@/components/calculators/mfo-checker';
import { ContextualOfferStrip } from '@/components/monetization/contextual-offer-strip';
import type { OfferCardOffer } from '@/components/offer-card';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';

const mfoOffer: PublicMfoOffer = {
  id: 24,
  slug: 'dobrozaim-mfo',
  category: 'mfo',
  title: 'Доброзайм',
  legalEntity: 'ООО МФК «Саммит»',
  inn: '7728771970',
  erid: '2W5zFJ12345',
  minAmountRub: 1000,
  maxAmountRub: 100000,
  minTermDays: 7,
  maxTermDays: 365,
  dailyRatePct: 0.8,
  rateText: 'от 0% до 0,8% в день',
  pskText: 'ПСК 0–292% годовых',
  officialTermsUrl: 'https://dobrozaim.ru/terms',
  firstLoanPromotion: {
    minAmountRub: 1000,
    maxAmountRub: 15000,
    minTermDays: 7,
    maxTermDays: 7,
    pskPct: 0,
  },
  isZeroPercentFirstLoan: true,
  acceptsBadCredit: true,
  isRoundTheClock: true,
  noPhoneCalls: true,
  ageMin: 18,
  ageMax: 75,
  approvalRatePct: 53,
  payoutMethods: ['card_mir', 'sbp'],
  hasSbp: true,
  epcRub: 0,
  priorityWeight: 160,
  isActive: true,
};

const cardOffer: OfferCardOffer = {
  id: 45,
  slug: 'tbank-kreditnaya-karta',
  category: 'credit_card',
  title: 'Т-Банк Платинум',
  legalEntity: 'АО «ТБанк»',
  inn: '7710140679',
  erid: '2W5zFG98765',
  minAmountRub: 15000,
  maxAmountRub: 1000000,
  rateText: 'от 12% до 59,9% годовых',
  pskText: 'ПСК 29,8–59,9% годовых',
  officialTermsUrl: 'https://tbank.ru/cards/credit-cards/tinkoff-platinum/',
  hasSbp: true,
  isRoundTheClock: true,
};

describe('ContextualOfferStrip', () => {
  it('returns empty markup when no offers are provided', () => {
    const html = renderToStaticMarkup(
      <ContextualOfferStrip
        offers={[]}
        pageSlug="fssp-pm"
        calcSegment="fssp_tool"
        heading="Решения"
      />,
    );
    expect(html).toBe('');
  });

  it('renders 38-FZ compliant OfferCards with valid /api/go links and no synthetic ratings', () => {
    const html = renderToStaticMarkup(
      <ContextualOfferStrip
        offers={[mfoOffer, cardOffer]}
        pageSlug="doc-vozvrat-podpiski-brokera"
        calcSegment="doc_builder"
        heading="Прямые предложения из реестра ЦБ РФ"
        subheading="Без платных подписок"
        ctaHref="/zaimy/bez-strahovki-i-podpisok"
        ctaLabel="Все прямые МФО"
      />,
    );

    expect(html).toContain('data-contextual-offer-strip="doc_builder"');
    expect(html).toContain(
      '/api/go/24?pageSlug=doc-vozvrat-podpiski-brokera&amp;calcSegment=doc_builder&amp;pos=1',
    );
    expect(html).toContain(
      '/api/go/45?pageSlug=doc-vozvrat-podpiski-brokera&amp;calcSegment=doc_builder&amp;pos=2',
    );
    expect(html).toContain('rel="nofollow sponsored"');
    expect(html).toContain('2W5zFJ12345');
    expect(html).toContain('2W5zFG98765');

    // 38-FZ strict order: ПСК before Ставка
    const pskIdx = html.indexOf('Полная стоимость кредита (займа)');
    const rateIdx = html.indexOf('Ставка');
    expect(pskIdx).toBeGreaterThan(-1);
    expect(rateIdx).toBeGreaterThan(pskIdx);

    // Zero fake ratings or AggregateRating
    expect(html).not.toContain('AggregateRating');
    expect(html).not.toContain('условный балл');
  });

  it('renders fallback contextual offers in SSR markup of MfoChecker', () => {
    const html = renderToStaticMarkup(
      <MfoChecker partnerMfoOffers={[mfoOffer]} fallbackOffers={[mfoOffer, cardOffer]} />,
    );
    expect(html).toContain('data-contextual-offer-strip="mfo_checker"');
    expect(html).toContain(
      '/api/go/24?pageSlug=proverit-mfo&amp;calcSegment=mfo_checker&amp;pos=1',
    );
  });
});
