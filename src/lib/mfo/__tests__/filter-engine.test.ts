import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CardVitrinaShowcase } from '@/components/mfo/card-vitrina-showcase';
import { CollapsibleIntro } from '@/components/mfo/collapsible-intro';
import { VitrinaFilterBar } from '@/components/mfo/vitrina-filter-bar';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import {
  applyCardFiltersAndSort,
  applyVitrinaFiltersAndSort,
  countActiveVitrinaFilters,
  createDefaultVitrinaFilterState,
  DEFAULT_CARD_VITRINA_FILTER_STATE,
  matchesMkkNoEbs,
  type FilterablePartnerItem,
} from '@/lib/mfo/filter-engine';
import type { HybridReferenceMfoItem } from '@/lib/mfo/hybrid-types';
import type { CreditOffer } from '@/lib/offer-publication';

function makePartner(
  id: number,
  overrides: Partial<PublicMfoOffer> = {},
  zeroPercentApplied = false,
): FilterablePartnerItem {
  const offer: PublicMfoOffer = {
    id,
    slug: `partner-${id}`,
    category: 'mfo',
    title: `МФО ${id}`,
    legalEntity: `ООО МКК «Тест ${id}»`,
    inn: '1215150103',
    erid: `erid-${id}`,
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 7,
    maxTermDays: 30,
    dailyRatePct: 0.8,
    rateText: 'до 0,8% в день',
    pskText: 'ПСК 219–292% годовых',
    officialTermsUrl: 'https://example-mfo.ru/terms',
    isZeroPercentFirstLoan: false,
    acceptsBadCredit: true,
    isRoundTheClock: true,
    noPhoneCalls: true,
    ageMin: 18,
    ageMax: 75,
    approvalRatePct: 80,
    payoutMethods: ['card_mir', 'sbp'],
    hasSbp: true,
    epcRub: 100,
    priorityWeight: 100,
    isActive: true,
    cbrRegistryNumber: `210000000000${id}`,
    termsVerifiedAt: '2026-12-30',
    ...overrides,
  };
  return {
    offer,
    position: id,
    zeroPercentApplied,
    repayment: null,
  };
}

function makeRef(slug: string, overrides: Partial<HybridReferenceMfoItem> = {}): HybridReferenceMfoItem {
  return {
    kind: 'reference',
    slug,
    ogrn: `115774600000${slug.length}`,
    inn: '7701000001',
    regNumber: '1503045000001',
    displayName: `Справочная ${slug}`,
    legalName: `ООО МКК «${slug}»`,
    type: 'MKK',
    wave: 1,
    marketAgeYears: 10,
    registeredAt: '2016-05-01',
    region: 'Москва',
    complaints: { indexValue: null, tier: 'unranked', periodLabel: '2025' },
    ebsRequiredNow: false,
    ebsDeadline: 'С 1 марта 2027 года (МКК)',
    lastVerifiedAt: '2026-12-30',
    erid: null,
    ...overrides,
  };
}

const partnersFixture: readonly FilterablePartnerItem[] = [
  makePartner(
    1,
    {
      title: 'МФК Лидер (с ЕБС)',
      legalEntity: 'ООО МФК «Лидер»',
      minAmountRub: 5_000,
      maxAmountRub: 100_000,
      minTermDays: 14,
      maxTermDays: 180,
      dailyRatePct: 0.6,
      pskText: 'ПСК 120–219% годовых',
      isZeroPercentFirstLoan: false,
      cbrProfile: {
        regNumber: '1', mfoType: 'mfk', mfoTypeLabel: 'МФК', status: 'active',
        registeredAt: '2011-05-01', tenureYears: 15, tenureLabel: 'в реестре 15 лет',
        phone: null, officialDomain: null, cbrSyncedAt: '2026-12-30',
        ebsPhase: 'mandatory_active', ebsBadge: 'ЕБС обязательна',
        complaintsIndexValue: 0.45, complaintsPeriodLabel: '2025',
      },
    },
    false,
  ),
  makePartner(
    2,
    {
      title: 'МКК Екапуста (0%, зелёная)',
      legalEntity: 'ООО МКК «Русинтерфинанс»',
      inn: '5408292849',
      minAmountRub: 1_000,
      maxAmountRub: 30_000,
      minTermDays: 7,
      maxTermDays: 21,
      dailyRatePct: 0.8,
      pskText: 'ПСК 0–292% годовых',
      isZeroPercentFirstLoan: true,
      firstLoanPromotion: {
        minAmountRub: 1_000,
        maxAmountRub: 30_000,
        minTermDays: 7,
        maxTermDays: 21,
        pskPct: 0,
      },
      cbrProfile: {
        regNumber: '2', mfoType: 'mkk', mfoTypeLabel: 'МКК', status: 'active',
        registeredAt: '2012-03-22', tenureYears: 14, tenureLabel: 'в реестре 14 лет',
        phone: null, officialDomain: null, cbrSyncedAt: '2026-12-30',
        ebsPhase: 'transition_countdown', ebsBadge: 'ЕБС с 01.03.2027',
        complaintsIndexValue: 0.14, complaintsPeriodLabel: '2025',
      },
    },
    true,
  ),
  makePartner(
    3,
    {
      title: 'МКК Жёлтая (средние жалобы)',
      legalEntity: 'ООО МКК «Жёлтая»',
      inn: '5262390614',
      minAmountRub: 2_000,
      maxAmountRub: 50_000,
      minTermDays: 7,
      maxTermDays: 30,
      dailyRatePct: 0.7,
      pskText: 'ПСК 180–255% годовых',
      isZeroPercentFirstLoan: false,
      cbrProfile: {
        regNumber: '3', mfoType: 'mkk', mfoTypeLabel: 'МКК', status: 'active',
        registeredAt: '2018-04-01', tenureYears: 8, tenureLabel: 'в реестре 8 лет',
        phone: null, officialDomain: null, cbrSyncedAt: '2026-12-30',
        ebsPhase: 'transition_countdown', ebsBadge: 'ЕБС с 01.03.2027',
        complaintsIndexValue: 1.52, complaintsPeriodLabel: '2025',
      },
    },
    false,
  ),
  makePartner(
    4,
    {
      title: 'МКК Вне антирэнкинга (0%)',
      legalEntity: 'ООО МКК «Чистая»',
      minAmountRub: 1_000,
      maxAmountRub: 15_000,
      minTermDays: 5,
      maxTermDays: 14,
      dailyRatePct: 0.8,
      pskText: 'ПСК 0–292% годовых',
      isZeroPercentFirstLoan: true,
      firstLoanPromotion: {
        minAmountRub: 1_000,
        maxAmountRub: 15_000,
        minTermDays: 5,
        maxTermDays: 14,
        pskPct: 0,
      },
      cbrProfile: {
        regNumber: '4', mfoType: 'mkk', mfoTypeLabel: 'МКК', status: 'active',
        registeredAt: '2020-01-01', tenureYears: 6, tenureLabel: 'в реестре 6 лет',
        phone: null, officialDomain: null, cbrSyncedAt: '2026-12-30',
        ebsPhase: 'transition_countdown', ebsBadge: 'ЕБС с 01.03.2027',
        complaintsIndexValue: null, complaintsPeriodLabel: '2025',
      },
    },
    true,
  ),
];

const referencesFixture: readonly HybridReferenceMfoItem[] = [
  makeRef('ref-mkk-clean', { type: 'MKK', ebsRequiredNow: false, complaints: { indexValue: null, tier: 'unranked', periodLabel: '2025' } }),
  makeRef('ref-mfk-clean', { type: 'MFK', ebsRequiredNow: true, complaints: { indexValue: 0.33, tier: 'green', periodLabel: '2025' } }),
  makeRef('ref-mkk-yellow', { type: 'MKK', ebsRequiredNow: false, complaints: { indexValue: 1.8, tier: 'yellow', periodLabel: '2025' } }),
];

describe('UX-FILTERS-BAR-01: filter-engine.ts', () => {
  it('filters by each of the 4 quick checkboxes accurately', () => {
    // 1. mkkNoEbs
    const mkkRes = applyVitrinaFiltersAndSort({
      partners: partnersFixture,
      references: referencesFixture,
      state: createDefaultVitrinaFilterState({ quick: { mkkNoEbs: true } }),
    });
    expect(mkkRes.isFallback).toBe(false);
    expect(mkkRes.partners.map((p) => p.offer.id)).toEqual([4, 2, 3]);
    expect(mkkRes.references.map((r) => r.slug)).toEqual(['ref-mkk-clean', 'ref-mkk-yellow']);

    // Unmatched legacy offer without cbrProfile is not silently dropped
    const legacyOffer = makePartner(99, { legalEntity: 'ООО «Старый Партнёр»', cbrProfile: undefined }).offer;
    expect(matchesMkkNoEbs(legacyOffer)).toBe(true);

    // 2. zeroFirstLoan
    const zeroRes = applyVitrinaFiltersAndSort({
      partners: partnersFixture,
      references: referencesFixture,
      state: createDefaultVitrinaFilterState({ quick: { zeroFirstLoan: true } }),
    });
    expect(zeroRes.isFallback).toBe(false);
    expect(zeroRes.partners.map((p) => p.offer.id)).toEqual([4, 2]);
    expect(zeroRes.references).toEqual([]);

    // 3. cbrGreenOnly (unranked | indexValue <= 1.0)
    const greenRes = applyVitrinaFiltersAndSort({
      partners: partnersFixture,
      references: referencesFixture,
      state: createDefaultVitrinaFilterState({ quick: { cbrGreenOnly: true } }),
    });
    expect(greenRes.isFallback).toBe(false);
    expect(greenRes.partners.map((p) => p.offer.id)).toEqual([4, 2, 1]);
    expect(greenRes.references.map((r) => r.slug)).toEqual(['ref-mkk-clean', 'ref-mfk-clean']);

    // 4. onlinePartnersOnly
    const onlineRes = applyVitrinaFiltersAndSort({
      partners: partnersFixture,
      references: referencesFixture,
      state: createDefaultVitrinaFilterState({ quick: { onlinePartnersOnly: true } }),
    });
    expect(onlineRes.isFallback).toBe(false);
    expect(onlineRes.partners.length).toBe(4);
    expect(onlineRes.references).toEqual([]);
    expect(countActiveVitrinaFilters(createDefaultVitrinaFilterState({ quick: { onlinePartnersOnly: true } }), true)).toBe(1);
    expect(countActiveVitrinaFilters(createDefaultVitrinaFilterState({ quick: { onlinePartnersOnly: true } }), false)).toBe(0);
  });

  it('filters by amount and termDays accurately', () => {
    const res = applyVitrinaFiltersAndSort({
      partners: partnersFixture,
      references: [],
      state: createDefaultVitrinaFilterState({ amount: 40_000, termDays: 25 }),
    });
    expect(res.isFallback).toBe(false);
    expect(res.partners.map((p) => p.offer.id)).toEqual([1, 3]);
    expect(res.activeFilterCount).toBe(2);
  });

  it('defaults to recommended sort, supports all 7 sort modes, and respects pinnedOfferId in recommended mode', () => {
    expect(createDefaultVitrinaFilterState().sort).toBe('recommended');

    const run = (
      sort: ReturnType<typeof createDefaultVitrinaFilterState>['sort'],
      amount: number | null = null,
      termDays: number | null = null,
      pinnedOfferId?: number,
    ) =>
      applyVitrinaFiltersAndSort({
        partners: partnersFixture,
        references: [],
        state: createDefaultVitrinaFilterState({ sort, amount, termDays }),
        pinnedOfferId,
      }).partners.map((p) => p.offer.id);

    // 0. recommended: #2 & #4 have 0% bonus (tie-broken by complaints: #4 then #2), then #1 & #3
    expect(run('recommended')).toEqual([4, 2, 1, 3]);
    // Pinned #3 stays at #1 in recommended mode
    expect(run('recommended', null, null, 3)).toEqual([3, 4, 2, 1]);
    // Higher real EPC lifts offer #3 to #1 even without pinning
    const boostedFixture = partnersFixture.map((item) =>
      item.offer.id === 3 ? { ...item, offer: { ...item.offer, epcRub: 250 } } : item,
    );
    expect(
      applyVitrinaFiltersAndSort({
        partners: boostedFixture,
        references: [],
        state: createDefaultVitrinaFilterState({ sort: 'recommended' }),
      }).partners.map((p) => p.offer.id),
    ).toEqual([3, 4, 2, 1]);

    // 1. complaints_asc: unranked (-1: #4) -> 0.14 (#2) -> 0.45 (#1) -> 1.52 (#3)
    expect(run('complaints_asc', null, null, 3)).toEqual([4, 2, 1, 3]);

    // 2. overpayment_asc on default 10 000 / 14d: #2 and #4 are 0% promo (0 RUB), #1 is 0.6%/d, #3 is 0.7%/d
    expect(run('overpayment_asc')).toEqual([2, 4, 1, 3]);

    // 3. psk_asc: 0% promos (#2, #4) -> 120-219 (#1) -> 180-255 (#3)
    expect(run('psk_asc')).toEqual([2, 4, 1, 3]);

    // 4. rate_asc: 0% applied (#2, #4) -> 0.6% (#1) -> 0.7% (#3)
    expect(run('rate_asc')).toEqual([2, 4, 1, 3]);

    // 5. amount_desc: 100k (#1) -> 50k (#3) -> 30k (#2) -> 15k (#4)
    expect(run('amount_desc')).toEqual([1, 3, 2, 4]);

    // 6. term_desc: 180d (#1) -> 30d (#3) -> 21d (#2) -> 14d (#4)
    expect(run('term_desc')).toEqual([1, 3, 2, 4]);
  });

  it('activates Zero-Results Fallback when filters yield 0 exact partner matches and never returns empty list', () => {
    // Request 90 000 RUB + 0% first loan + MKK no EBS -> 0 exact partner matches
    const res = applyVitrinaFiltersAndSort({
      partners: partnersFixture,
      references: referencesFixture,
      state: createDefaultVitrinaFilterState({
        amount: 90_000,
        termDays: 60,
        quick: { mkkNoEbs: true, zeroFirstLoan: true, cbrGreenOnly: true },
      }),
    });

    expect(res.isFallback).toBe(true);
    expect(res.exactMatchCount).toBe(0);
    expect(res.partners.length).toBeGreaterThan(0);
    expect(res.partners.length).toBeLessThanOrEqual(6);
    // Clean MKKs (#2, #4) must be preserved in fallback
    expect(res.partners.map((p) => p.offer.id)).toContain(2);
    expect(res.partners.map((p) => p.offer.id)).toContain(4);
  });

  it('renders CollapsibleIntro with full text in raw SSR HTML and VitrinaFilterBar with 3 clean rows and no query-param links', () => {
    const fullText = 'Полный вводный SEO-абзац про займы после банкротства и проверку в реестре ЦБ РФ.';
    const introHtml = renderToStaticMarkup(createElement(CollapsibleIntro, { text: fullText }));
    expect(introHtml).toContain(fullText);
    expect(introHtml).toContain('line-clamp-2');
    expect(introHtml).toContain('aria-expanded="false"');
    expect(introHtml).toContain('Подробнее');

    const barHtml = renderToStaticMarkup(
      createElement(VitrinaFilterBar, {
        state: createDefaultVitrinaFilterState(),
        onChange: () => {},
        onSortChange: () => {},
        onReset: () => {},
        matchedCount: 44,
        partnersCount: 12,
        referencesCount: 32,
        activeFilterCount: 0,
        hasReferences: true,
        navChips: [
          { href: '/zaimy/pod-0-procentov', label: '0% первый заём' },
          { href: '/zaimy/po-sbp', label: 'По СБП' },
        ],
      }),
    );

    expect(barHtml).toContain('data-vitrina-nav-row');
    expect(barHtml).toContain('data-vitrina-actions-row');
    expect(barHtml).toContain('data-vitrina-quick-row');
    expect(barHtml).toContain('Фильтры');
    expect(barHtml).toContain('Без ЕБС до 2027 (МКК)');
    expect(barHtml).toContain('0% первый заём');
    expect(barHtml).toContain('Зелёный уровень ЦБ');
    expect(barHtml).toContain('Только с условиями онлайн');
    expect(barHtml).not.toMatch(/href="[^"]*\?[^"]*(?:mkk|sort|zero)=/i);

    // Without references, onlinePartnersOnly checkbox is automatically hidden
    const noRefBarHtml = renderToStaticMarkup(
      createElement(VitrinaFilterBar, {
        state: createDefaultVitrinaFilterState(),
        onChange: () => {},
        onSortChange: () => {},
        onReset: () => {},
        matchedCount: 12,
        partnersCount: 12,
        referencesCount: 0,
        activeFilterCount: 0,
        hasReferences: false,
      }),
    );
    expect(noRefBarHtml).not.toContain('Только с условиями онлайн');
  });

  it('hides MFO-specific checkboxes on CardVitrinaShowcase and supports card fallback', () => {
    const cards: CreditOffer[] = [
      {
        id: 31,
        slug: 'card-1',
        category: 'credit_card',
        title: 'Кредитная карта 120 дней без %',
        legalEntity: 'ПАО Банк «Пример»',
        inn: '7729405872',
        erid: 'erid-c1',
        rateText: 'от 29,9% годовых',
        pskText: 'ПСК 29,9–49,9% годовых',
        minAmountRub: 25_000,
        maxAmountRub: 1_000_000,
        officialTermsUrl: 'https://example-bank.ru/card',
        hasSbp: true,
        isRoundTheClock: true,
      },
    ];

    const html = renderToStaticMarkup(
      createElement(CardVitrinaShowcase, {
        offers: cards,
        pageSlug: 'zaimy-kreditnye-karty-posle-bankrotstva',
        metrikaCounterId: null,
        navChips: [{ href: '/zaimy/kreditnye-karty-120-dney', label: '120 дней без %' }],
      }),
    );

    expect(html).toContain('Льготный период');
    expect(html).toContain('Бесплатное обслуживание');
    expect(html).not.toContain('Без ЕБС до 2027 (МКК)');
    expect(html).not.toContain('Зелёный уровень ЦБ');

    const fallbackRes = applyCardFiltersAndSort(cards, {
      ...DEFAULT_CARD_VITRINA_FILTER_STATE,
      amount: 5_000_000,
    });
    expect(fallbackRes.isFallback).toBe(true);
    expect(fallbackRes.offers.length).toBe(1);
  });
});
