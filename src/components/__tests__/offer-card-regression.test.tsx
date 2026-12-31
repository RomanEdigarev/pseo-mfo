import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { OfferCard } from '@/components/offer-card';
import { BankruptcyAftermathGuide } from '@/components/pseo/bankruptcy-aftermath-guide';
import { CbrReferenceDirectory } from '@/components/pseo/cbr-reference-directory';
import { DualPrescoringTeaser } from '@/components/pseo/dual-prescoring-teaser';
import { assertNoBlockedBrands, isBlockedBrandText, isMisleadingPromiseText } from '@/lib/firewall-guard';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { OfferCbrProfile } from '@/lib/mfo/cbr-enrichment';
import { buildOfferFeedbackSummary } from '@/lib/mfo/offer-feedback';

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

const enrichedCbrProfile: OfferCbrProfile = {
  regNumber: '2110177000440',
  mfoType: 'mkk',
  mfoTypeLabel: 'МКК',
  status: 'active',
  registeredAt: '2013-07-08',
  tenureYears: 13,
  tenureLabel: 'в реестре 13 лет',
  phone: '+7 (800) 555-35-35',
  officialDomain: 'bystryy-servis.ru',
  cbrSyncedAt: '2026-12-29',
  ebsPhase: 'transition_countdown',
  ebsBadge: 'ЕБС для МКК через 62 дн. (с 01.03.2027)',
};

const secondOffer: PublicMfoOffer = {
  ...offer,
  id: 18,
  slug: 'second-mfo',
  title: 'Второй Сервис',
  legalEntity: 'ООО МФК «Второй Сервис»',
  inn: '7701234567',
  erid: 'erid-test-18',
  maxAmountRub: 50000,
  isZeroPercentFirstLoan: true,
  termsVerifiedAt: '2026-12-20',
  cbrProfile: {
    ...enrichedCbrProfile,
    regNumber: '2120177001999',
    mfoType: 'mfk',
    mfoTypeLabel: 'МФК',
    ebsPhase: 'mandatory_active',
    ebsBadge: 'ЕБС обязательна с 01.03.2026',
  },
};

describe('OfferCard and MfoOfferList regression (SEO-02 + SEO-CARD-01)', () => {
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

  it('отображает регномер ЦБ, стаж, бейдж МКК, плашку ЕБС, телефон и обе даты свежести при cbrProfile', () => {
    const enrichedOffer: PublicMfoOffer = {
      ...offer,
      termsVerifiedAt: '2026-12-18',
      cbrProfile: enrichedCbrProfile,
    };

    const html = renderToStaticMarkup(
      <OfferCard
        offer={enrichedOffer}
        pageSlug="na-30-dney"
        calcSegment="direct"
        position={1}
        adMarkingInFooter
      />,
    );

    expect(html).toContain('МКК');
    expect(html).toContain('рег. ЦБ №2110177000440');
    expect(html).toContain('в реестре 13 лет');
    expect(html).toContain('ЕБС для МКК через 62 дн. (с 01.03.2027)');
    expect(html).toContain('/kalkulyator/proverit-mfo');
    expect(html).toContain('+7 (800) 555-35-35');
    expect(html).toContain('Условия проверены: 18.12.2026');
    expect(html).toContain('Реестр ЦБ: 29.12.2026');
  });

  it('рендерит панель сортировки, поповер «Что влияет на порядок» со ссылкой на /metodologiya и кнопки «Сравнить»', () => {
    const html = renderToStaticMarkup(
      <MfoOfferList
        pageSlug="na-30-dney"
        calcSegment="direct"
        loanIntent
        items={[
          { offer: { ...offer, termsVerifiedAt: '2026-12-18', cbrProfile: enrichedCbrProfile }, position: 1, zeroPercentApplied: false },
          { offer: secondOffer, position: 2, zeroPercentApplied: true },
        ]}
      />,
    );

    expect(html).toContain('data-offer-sort-toolbar');
    expect(html).toContain('Минимум жалоб ЦБ');
    expect(html).toContain('Минимум переплаты');
    expect(html).toContain('Минимальная ПСК');
    expect(html).toContain('Ставка от 0%');
    expect(html).toContain('Максимальная сумма');
    expect(html).toContain('Максимальный срок');
    expect(html).toContain('Что влияет на порядок');
    expect(html).toContain('Порядок предложений зависит от параметров подбора и партнёрских условий');
    expect(html).toContain('/metodologiya');
    expect(html).toContain('Сравнить');
  });

  it('рендерит сворачиваемый справочник ЦБ со ссылкой на /kalkulyator/proverit-mfo и без партнёрских ссылок /api/go/', () => {
    const html = renderToStaticMarkup(
      <CbrReferenceDirectory
        data={{
          totalActiveMfo: 842,
          syncedAt: '2026-12-29',
          items: [
            {
              regNumber: '2110177000100',
              name: 'ООО МКК «Справочный Пример»',
              mfoTypeLabel: 'МКК',
              inn: '7701999888',
              registeredAt: '2011-08-01',
              tenureLabel: 'в реестре 15 лет',
              officialDomain: 'spravka-mfo.ru',
              ebsBadge: 'ЕБС для МКК через 62 дн. (с 01.03.2027)',
            },
          ],
        }}
      />,
    );

    expect(html).toContain('Другие действующие МФО из реестра ЦБ РФ');
    expect(html).toContain('ещё 1 организаций из 842 активных');
    expect(html).toContain('Реестр ЦБ от 29.12.2026');
    expect(html).toContain('№2110177000100');
    expect(html).toContain('в реестре 15 лет');
    expect(html).toContain('/kalkulyator/proverit-mfo');
    expect(html).not.toContain('/api/go/');
    expect(isBlockedBrandText(html)).toBe(false);
  });

  it('рендерит zero-PII кнопки «Одобрили»/«Отказали» без чисел при <5 голосах и с реальными числами при >=5, строго без AggregateRating', () => {
    const lowHtml = renderToStaticMarkup(
      <OfferCard
        offer={{ ...offer, feedbackSummary: buildOfferFeedbackSummary(2, 1) }}
        pageSlug="posle-bankrotstva"
        calcSegment="direct"
        position={1}
        adMarkingInFooter
      />,
    );
    expect(lowHtml).toContain('Одобрили');
    expect(lowHtml).toContain('Отказали');
    expect(lowHtml).not.toContain('Одобрили (2)');
    expect(lowHtml).not.toContain('Отказали (1)');
    expect(lowHtml).not.toContain('AggregateRating');

    const highHtml = renderToStaticMarkup(
      <OfferCard
        offer={{ ...offer, feedbackSummary: buildOfferFeedbackSummary(5, 2) }}
        pageSlug="posle-bankrotstva"
        calcSegment="direct"
        position={1}
        adMarkingInFooter
      />,
    );
    expect(highHtml).toContain('Одобрили (5)');
    expect(highHtml).toContain('Отказали (2)');
    expect(highHtml).toContain('по отметкам пользователей');
    expect(highHtml).not.toContain('AggregateRating');
  });

  it('рендерит тизер двойного прескоринга со ссылкой /kalkulyator/podbor-zaima?amount=&term= без обещаний одобрения', () => {
    const html = renderToStaticMarkup(
      <DualPrescoringTeaser
        routeSlug="posle-bankrotstva"
        defaultAmountRub={30_000}
        defaultTermDays={30}
        metrikaCounterId={null}
      />,
    );

    expect(html).toContain('Оценить шансы после банкротства без телефона и паспорта');
    expect(html).toContain('/kalkulyator/podbor-zaima?amount=30000&amp;term=30');
    expect(isMisleadingPromiseText(html)).toBe(false);
    expect(() => assertNoBlockedBrands(html, 'dual-prescoring-teaser')).not.toThrow();
  });

  it('рендерит юридический блок ст. 213.30 127-ФЗ с кросс-ссылками и без запрещённых брендов', () => {
    const htmlLoans = renderToStaticMarkup(
      <BankruptcyAftermathGuide routeSlug="posle-bankrotstva" />,
    );
    expect(htmlLoans).toContain('213.30');
    expect(htmlLoans).toContain('127-ФЗ');
    expect(htmlLoans).toContain('/kalkulyator/proverit-mfo');
    expect(htmlLoans).toContain('/kalkulyator/proverka-545-fz');
    expect(htmlLoans).toContain('/kalkulyator/konstruktor-zayavleniy');
    expect(htmlLoans).toContain('/zaimy/kreditnye-karty-posle-bankrotstva');
    expect(() => assertNoBlockedBrands(htmlLoans, 'bankruptcy-aftermath-loans')).not.toThrow();

    const htmlCards = renderToStaticMarkup(
      <BankruptcyAftermathGuide routeSlug="kreditnye-karty-posle-bankrotstva" />,
    );
    expect(htmlCards).toContain('/zaimy/posle-bankrotstva');
    expect(() => assertNoBlockedBrands(htmlCards, 'bankruptcy-aftermath-cards')).not.toThrow();
  });
});
