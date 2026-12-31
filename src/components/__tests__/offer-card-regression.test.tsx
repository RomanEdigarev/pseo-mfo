import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { MfoRepaymentEstimate } from '@/components/mfo-repayment-estimate';
import { OfferAdPopover } from '@/components/offer-ad-popover';
import { OfferCard } from '@/components/offer-card';
import type { OfferCardOffer } from '@/components/offer-card';
import { OfferLogo } from '@/components/offer-logo';
import { BankruptcyAftermathGuide } from '@/components/pseo/bankruptcy-aftermath-guide';
import { CbrReferenceDirectory } from '@/components/pseo/cbr-reference-directory';
import { DualPrescoringTeaser } from '@/components/pseo/dual-prescoring-teaser';
import { assertNoBlockedBrands, isBlockedBrandText, isMisleadingPromiseText } from '@/lib/firewall-guard';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import type { OfferCbrProfile } from '@/lib/mfo/cbr-enrichment';
import { buildOfferFeedbackSummary } from '@/lib/mfo/offer-feedback';
import { OFFER_LOGO_ASSETS, resolveOfferVisual } from '@/lib/mfo/offer-logos';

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

  it('отображает регномер ЦБ, стаж, бейдж МКК, плашку ЕБС и обе даты свежести при cbrProfile и НЕ выводит телефон ЦБ внутри OfferCard', () => {
    const enrichedOffer: PublicMfoOffer = {
      ...offer,
      termsVerifiedAt: '2026-12-18',
      cbrProfile: {
        ...enrichedCbrProfile,
        phone: '8 (800) 700-77-06, 8 (800) 700-91-15',
        dossierSlug: 'bystryy-servis',
      },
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
    expect(html).toContain('/mfo/bystryy-servis');
    expect(html).toContain('Условия проверены: 18.12.2026');
    expect(html).toContain('Реестр ЦБ: 29.12.2026');
    // Телефон ЦБ полностью убран из OfferCard (UX-OFFER-CARD-01)
    expect(html).not.toContain('8 (800) 700-77-06');
    expect(html).not.toContain('8 (800) 700-91-15');
    expect(html).not.toContain('+7 (800) 555-35-35');
    expect(html).not.toContain('Тел. ЦБ');
  });

  it('UX-OFFER-CARD-01: соблюдает порядок 38-ФЗ (ПСК строго до Ставки, 0 %/день выше ПСК) и держит оба предупреждения вне спойлера', () => {
    const enrichedOffer: PublicMfoOffer = {
      ...offer,
      termsVerifiedAt: '2026-12-18',
      cbrProfile: {
        ...enrichedCbrProfile,
        phone: '8 (800) 700-77-06',
        dossierSlug: 'bystryy-servis',
      },
      feedbackSummary: buildOfferFeedbackSummary(6, 2),
    };

    const html = renderToStaticMarkup(
      <OfferCard
        offer={enrichedOffer}
        pageSlug="posle-bankrotstva"
        calcSegment="direct"
        position={1}
        compareControl={{ selected: false, disabled: false, onToggle: () => {} }}
        repaymentEstimate={
          <MfoRepaymentEstimate
            estimate={{
              amountRub: 15000,
              termDays: 14,
              dailyRatePct: 0.8,
              overpaymentRub: 1680,
              totalReturnRub: 16680,
              adjusted: false,
            }}
            zeroPercent={false}
          />
        }
      />,
    );

    const pskIdx = html.indexOf('Полная стоимость кредита (займа)');
    const rateIdx = html.indexOf('Ставка');
    const spoilerIdx = html.indexOf('data-offer-details-panel');
    const termsLinkIdx = html.indexOf('Изучите все условия кредита (займа)');
    const riskWarningIdx = html.indexOf('Оценивайте свои финансовые возможности и риски');

    expect(pskIdx).toBeGreaterThan(-1);
    expect(rateIdx).toBeGreaterThan(-1);
    expect(pskIdx).toBeLessThan(rateIdx);

    // В верхнем расчётном блоке выше ПСК нет упоминаний %/день и «Ставка»
    const beforePsk = html.slice(0, pskIdx);
    expect(beforePsk).toContain('К возврату за 14 дн.:');
    expect(beforePsk).not.toMatch(/%\s*\/\s*день/i);
    expect(beforePsk).not.toContain('Ставка');
    expect(beforePsk).not.toContain('0,8%');

    // Оба обязательных предупреждения 38-ФЗ строго видимы (до закрытого спойлера)
    expect(spoilerIdx).toBeGreaterThan(-1);
    expect(termsLinkIdx).toBeGreaterThan(pskIdx);
    expect(termsLinkIdx).toBeLessThan(spoilerIdx);
    expect(riskWarningIdx).toBeGreaterThan(pskIdx);
    expect(riskWarningIdx).toBeLessThan(spoilerIdx);

    // Спойлер свёрнут по умолчанию (hidden), но его контент присутствует в SSR HTML
    const spoilerHtml = html.slice(spoilerIdx);
    expect(html).toContain('data-offer-details-toggle');
    expect(html).toContain('Показать всё');
    expect(html).toContain('data-offer-compare-checkbox');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('data-offer-ad-popover-trigger');
    expect(html).toContain('hidden=""');
    expect(spoilerHtml).toContain('рег. ЦБ №2110177000440');
    expect(spoilerHtml).toContain('ЕБС для МКК через 62 дн.');
    expect(spoilerHtml).toContain('Условия проверены: 18.12.2026');
    expect(spoilerHtml).toContain('Реестр ЦБ: 29.12.2026');
    expect(spoilerHtml).toContain(`ИНН ${offer.inn}`);
    expect(spoilerHtml).toContain(`erid: ${offer.erid}`);
    expect(spoilerHtml).toContain('Одобрили (6)');
    expect(spoilerHtml).toContain('Отказали (2)');
    expect(spoilerHtml).toContain('Открыть полное досье в реестре ЦБ');
    expect(html).not.toContain('8 (800) 700-77-06');
  });

  it('UX-OFFER-CARD-01: OfferAdPopover рендерит кнопку «Реклама», а в открытом состоянии показывает юрлицо, ИНН, erid и копирование', () => {
    const closedHtml = renderToStaticMarkup(
      <OfferAdPopover legalEntity={offer.legalEntity} inn={offer.inn} erid={offer.erid} />,
    );
    expect(closedHtml).toContain('data-offer-ad-popover-trigger');
    expect(closedHtml).toContain('aria-expanded="false"');
    expect(closedHtml).toContain('Реклама');
    expect(closedHtml).not.toContain('data-offer-ad-popover=""');

    const openHtml = renderToStaticMarkup(
      <OfferAdPopover legalEntity={offer.legalEntity} inn={offer.inn} erid={offer.erid} defaultOpen />,
    );
    expect(openHtml).toContain('aria-expanded="true"');
    expect(openHtml).toContain('data-offer-ad-popover');
    expect(openHtml).toContain(offer.legalEntity);
    expect(openHtml).toContain(`ИНН ${offer.inn}`);
    expect(openHtml).toContain(`erid: ${offer.erid}`);
    expect(openHtml).toContain('Скопировать erid');
  });

  it('UX-OFFER-CARD-01: корректно отображает кредитную карту с лимитом, ПСК до ставки и предупреждениями 38-ФЗ', () => {
    const creditCardOffer: OfferCardOffer = {
      id: 42,
      slug: 'bank-credit-card',
      category: 'credit_card',
      title: 'Кредитная карта 120 дней',
      legalEntity: 'ПАО «Тестовый Банк»',
      inn: '7707083893',
      erid: 'erid-card-42',
      minAmountRub: 10000,
      maxAmountRub: 1000000,
      rateText: 'от 29,9% годовых',
      pskText: 'ПСК 29,900% – 49,900% годовых',
      officialTermsUrl: 'https://example-bank.ru/card-terms',
      isRoundTheClock: true,
      hasSbp: true,
      features: ['Льготный период до 120 дней', 'Бесплатное обслуживание'],
    };

    const html = renderToStaticMarkup(
      <OfferCard offer={creditCardOffer} pageSlug="kreditnye-karty-posle-bankrotstva" calcSegment="direct" position={1} />,
    );

    const pskIdx = html.indexOf('Полная стоимость кредита (займа)');
    const rateIdx = html.indexOf('Ставка');
    const spoilerIdx = html.indexOf('data-offer-details-panel');
    expect(html).toContain('Кредитная карта');
    expect(html).toContain('Лимит');
    expect(pskIdx).toBeGreaterThan(-1);
    expect(pskIdx).toBeLessThan(rateIdx);
    expect(html.indexOf('Изучите все условия кредита (займа)')).toBeLessThan(spoilerIdx);
    expect(html.indexOf('Оценивайте свои финансовые возможности и риски')).toBeLessThan(spoilerIdx);
    expect(html.slice(spoilerIdx)).toContain('Льготный период до 120 дней');
    expect(html).toContain('rel="noopener noreferrer nofollow sponsored"');
  });

  it('OfferLogo и OFFER_LOGO_ASSETS: все локальные логотипы существуют в public/, а бренды без файла получают монограмму', () => {
    for (const [key, publicUrl] of Object.entries(OFFER_LOGO_ASSETS)) {
      const diskPath = path.resolve(process.cwd(), 'public', publicUrl.replace(/^\//, ''));
      expect(existsSync(diskPath), `Missing logo file for ${key}: ${diskPath}`).toBe(true);
      const size = statSync(diskPath).size;
      expect(size).toBeGreaterThan(100);
      expect(size).toBeLessThan(250_000);
      expect(isBlockedBrandText(publicUrl)).toBe(false);
    }

    const pigiVisual = resolveOfferVisual({ slug: 'pigi-mfo', title: 'Пиги.ру', category: 'mfo' });
    expect(pigiVisual.kind).toBe('image');
    if (pigiVisual.kind === 'image') {
      expect(pigiVisual.src).toBe('/logos/offers/pigi.webp');
    }

    const baibolVisual = resolveOfferVisual({ slug: 'baibol-mfo', title: 'Байбол', category: 'mfo' });
    expect(baibolVisual.kind).toBe('monogram');
    if (baibolVisual.kind === 'monogram') {
      expect(baibolVisual.letters).toBe('ББ');
    }

    const tbankVisual = resolveOfferVisual({ slug: 'tbank-kreditnaya-karta', title: 'Т-Банк — Платинум', category: 'credit_card' });
    expect(tbankVisual.kind).toBe('monogram');
    if (tbankVisual.kind === 'monogram') {
      expect(tbankVisual.letters).toBe('Т');
    }

    const imgLogoHtml = renderToStaticMarkup(<OfferLogo slug="dobrozaim-mfo" title="Доброзайм" category="mfo" />);
    expect(imgLogoHtml).toContain('data-offer-logo="image"');
    expect(imgLogoHtml).toContain('src="/logos/offers/dobrozaim.svg"');

    const cardWithLogoHtml = renderToStaticMarkup(
      <OfferCard
        offer={{ ...offer, slug: 'pigi-mfo', title: 'Пиги.ру' }}
        pageSlug="posle-bankrotstva"
        calcSegment="direct"
        position={1}
      />,
    );
    expect(cardWithLogoHtml).toContain('data-offer-logo="image"');
    expect(cardWithLogoHtml).toContain('/logos/offers/pigi.webp');
    expect(cardWithLogoHtml).toContain('МИР');
    expect(cardWithLogoHtml).toContain('СБП');
    expect(cardWithLogoHtml.indexOf('Полная стоимость кредита (займа)')).toBeLessThan(
      cardWithLogoHtml.indexOf('Ставка'),
    );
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
