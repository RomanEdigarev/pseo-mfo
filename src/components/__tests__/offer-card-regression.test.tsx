import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { OfferCard } from '@/components/offer-card';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';

const offer: PublicMfoOffer = {
  id: 17,
  slug: 'test-mfo',
  category: 'mfo',
  title: 'Быстрый Сервис',
  legalEntity: 'ООО МКК «Быстрый Сервис»',
  inn: '1215150103',
  erid: 'erid-test-17',
  minAmountRub: 1000,
  maxAmountRub: 30000,
  minTermDays: 7,
  maxTermDays: 30,
  dailyRatePct: 0.8,
  rateText: 'до 0,8% в день',
  pskText: 'ПСК 0–292% годовых',
  officialTermsUrl: 'https://example-mfo.ru/terms',
  firstLoanPromotion: undefined,
  isZeroPercentFirstLoan: false,
  acceptsBadCredit: true,
  isRoundTheClock: true,
  noPhoneCalls: false,
  ageMin: 18,
  ageMax: 70,
  approvalRatePct: 75,
  payoutMethods: ['card_mir', 'sbp'],
  hasSbp: true,
  epcRub: 100,
  priorityWeight: 100,
  isActive: true,
  cbrRegistryNumber: '2103045001111',
  termsVerifiedAt: null,
};

describe('OfferCard and MfoOfferList regression (SEO-02)', () => {
  it('не содержит синтетического рейтинга 87-98% и текста про условный балл', () => {
    const cardHtml = renderToStaticMarkup(
      <OfferCard offer={offer} pageSlug="na-30-dney" calcSegment="direct" position={1} adMarkingInFooter />,
    );
    const listHtml = renderToStaticMarkup(
      <MfoOfferList
        pageSlug="na-30-dney"
        calcSegment="direct"
        loanIntent
        items={[{ offer, position: 1, zeroPercentApplied: false }]}
      />,
    );

    for (const html of [cardHtml, listHtml]) {
      expect(html).not.toMatch(/Рейтинг\s+(?:8[7-9]|9[0-8])%/);
      expect(html).not.toContain('условный балл');
      expect(html).not.toContain('data-offer-list-score');
    }

    expect(cardHtml).toContain('Дата сверки не указана');
    expect(listHtml).toContain('Порядок предложений зависит от параметров подбора и партнёрских условий');
  });
});
