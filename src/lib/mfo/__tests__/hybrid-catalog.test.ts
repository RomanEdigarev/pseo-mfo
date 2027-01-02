import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BankruptcyExpressPrescoring } from '@/components/mfo/bankruptcy-express-prescoring';
import {
  CbrComplaintsBadge,
  resolveCbrComplaintsBadge,
} from '@/components/mfo/cbr-complaints-badge';
import {
  buildHybridComparisonRows,
  HybridComparisonTable,
} from '@/components/mfo/hybrid-comparison-table';
import { MfoOfferList } from '@/components/mfo-offer-list';
import { LoanCollectionSchema } from '@/components/pseo/commercial-extras';
import { normalizeInn } from '@/lib/cbr/normalize';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import type { PublicMfoOffer } from '@/lib/mfo/catalog';
import { getAllMfoEntities } from '@/lib/mfo/directory-store';
import {
  getFlagshipBankruptcyMeta,
  getHybridReferenceMfo,
  HYBRID_CATALOG_SLUGS,
  isHybridCatalogSlug,
  sortHybridReferenceMfo,
  SSR_INITIAL_REFERENCE_CARDS,
} from '@/lib/mfo/hybrid-catalog';
import type { MfoEntity } from '@/lib/mfo/types';
import type { PublishedPage } from '@/lib/pseo/page-record';

function makePartnerOffer(overrides: Partial<PublicMfoOffer> = {}): PublicMfoOffer {
  return {
    id: 101,
    slug: 'ekapusta',
    category: 'mfo',
    title: 'Екапуста',
    legalEntity: 'ООО МКК «Русинтерфинанс»',
    inn: '5408292849',
    erid: 'erid-ekapusta',
    minAmountRub: 1_000,
    maxAmountRub: 30_000,
    minTermDays: 7,
    maxTermDays: 21,
    dailyRatePct: 0.8,
    rateText: 'от 0% до 0,8% в день',
    pskText: 'ПСК 0–292% годовых',
    officialTermsUrl: 'https://ekapusta.com/docs',
    firstLoanPromotion: {
      minAmountRub: 1_000,
      maxAmountRub: 30_000,
      minTermDays: 7,
      maxTermDays: 21,
      pskPct: 0,
      availableForRepeat: false,
    },
    isZeroPercentFirstLoan: true,
    acceptsBadCredit: true,
    isRoundTheClock: true,
    noPhoneCalls: true,
    ageMin: 18,
    ageMax: 75,
    approvalRatePct: 85,
    payoutMethods: ['card_mir', 'sbp'],
    hasSbp: true,
    epcRub: 150,
    priorityWeight: 100,
    isActive: true,
    cbrRegistryNumber: '2120754001243',
    termsVerifiedAt: '2026-12-28',
    cbrProfile: {
      regNumber: '2120754001243',
      mfoType: 'mkk',
      mfoTypeLabel: 'МКК',
      status: 'active',
      registeredAt: '2012-03-22',
      tenureYears: 14,
      tenureLabel: 'в реестре 14 лет',
      phone: null,
      officialDomain: 'ekapusta.com',
      cbrSyncedAt: '2026-12-30',
      ebsPhase: 'transition_countdown',
      ebsBadge: 'ЕБС для МКК с 01.03.2027',
      dossierSlug: 'ekapusta',
      complaintsIndexValue: 0.13963,
      complaintsPeriodLabel: '2025',
    },
    ...overrides,
  };
}

describe('SEO-HYBRID-VITRINA-01: Hybrid catalog selection & anti-clone invariants', () => {
  it('defines 33 real RU MFO hybrid slugs excluding credit_card and refinance', () => {
    expect(HYBRID_CATALOG_SLUGS.length).toBeGreaterThanOrEqual(30);
    expect(HYBRID_CATALOG_SLUGS.length).toBeLessThanOrEqual(40);
    expect(isHybridCatalogSlug('posle-bankrotstva')).toBe(true);
    expect(isHybridCatalogSlug('zaimy-posle-bankrotstva')).toBe(true);
    expect(isHybridCatalogSlug('3000-rubley')).toBe(true);
    expect(isHybridCatalogSlug('na-7-dney')).toBe(true);
    expect(isHybridCatalogSlug('na-kartu-mir')).toBe(true);
    expect(isHybridCatalogSlug('bez-strahovki-i-podpisok')).toBe(true);
    expect(isHybridCatalogSlug('samozanyatym')).toBe(true);
    expect(isHybridCatalogSlug('kreditnye-karty-posle-bankrotstva')).toBe(false);
    expect(isHybridCatalogSlug('refinansirovanie-mikrozaymov')).toBe(false);
  });

  it('selects 25–40 eligible reference MFOs with 0 partner duplicates, 0 excluded/blacklist, 0 firewall hits, and 0 >5.0 complaints', () => {
    const allEntities = getAllMfoEntities();
    const partners = [
      makePartnerOffer(),
      makePartnerOffer({
        id: 102,
        slug: 'bystrodengi',
        title: 'Быстроденьги',
        legalEntity: 'ООО МФК «Быстроденьги»',
        inn: '7325081622',
        cbrProfile: {
          regNumber: '2110573000002',
          mfoType: 'mfk',
          mfoTypeLabel: 'МФК',
          status: 'active',
          registeredAt: '2011-07-08',
          tenureYears: 15,
          tenureLabel: 'в реестре 15 лет',
          phone: null,
          officialDomain: 'bystrodengi.ru',
          cbrSyncedAt: '2026-12-30',
          ebsPhase: 'mandatory_active',
          ebsBadge: 'ЕБС обязательна (МФК)',
          dossierSlug: 'bystrodengi',
          complaintsIndexValue: 0.58233,
          complaintsPeriodLabel: '2025',
        },
      }),
    ];
    const partnerInns = new Set(partners.map((p) => normalizeInn(p.inn)));
    const partnerSlugs = new Set(partners.map((p) => p.slug));
    const entityBySlug = new Map(allEntities.map((e) => [e.slug, e]));

    const refs = getHybridReferenceMfo('posle-bankrotstva', partners);

    expect(refs.length).toBeGreaterThanOrEqual(25);
    expect(refs.length).toBeLessThanOrEqual(40);

    const seenSlugs = new Set<string>();
    for (const ref of refs) {
      expect(ref.kind).toBe('reference');
      expect(ref.erid).toBeNull();
      expect(seenSlugs.has(ref.slug)).toBe(false);
      seenSlugs.add(ref.slug);

      expect(partnerInns.has(normalizeInn(ref.inn))).toBe(false);
      expect(partnerSlugs.has(ref.slug)).toBe(false);

      const raw = entityBySlug.get(ref.slug);
      expect(raw).toBeDefined();
      expect(raw?.status).toBe('active');
      expect(raw?.commercial.isPartner).toBe(false);
      expect(raw?.regulation.inBlacklist).toBe(false);
      expect(raw?.website).not.toBeNull();
      expect(raw?.qualityScore).toBeGreaterThanOrEqual(6);
      if (ref.complaints.indexValue !== null) {
        expect(ref.complaints.indexValue).toBeLessThanOrEqual(5.0);
      }
      expect(isBlockedBrandText(ref.legalName)).toBe(false);
      expect(isBlockedBrandText(ref.displayName)).toBe(false);
    }
  });

  it('excludes synthetic blacklisted, excluded, high-complaint (>5.0) and blocked-brand entities', () => {
    const makeEntity = (overrides: Partial<MfoEntity>): MfoEntity => ({
      ogrn: '1157746000001',
      inn: '7701000001',
      slug: 'clean-mkk',
      wave: 1,
      indexable: true,
      qualityScore: 8,
      regNumber: '1503045000001',
      legalName: 'ООО МКК «Чистый Заём»',
      shortName: 'ООО МКК «Чистый Заём»',
      brandName: 'Чистый Заём',
      type: 'MKK',
      status: 'active',
      registeredAt: '2016-05-01',
      marketAgeYears: 10,
      excludedAt: null,
      website: 'https://clean-mkk.ru',
      sroName: null,
      region: 'Москва',
      legalAddress: 'Москва',
      complaints: { indexValue: null, tier: 'unranked', rankPosition: null, periodLabel: '2025' },
      regulation: {
        ebsRequiredNow: false,
        ebsDeadline: 'С 1 марта 2027 года (МКК)',
        inBlacklist: false,
        maxOverpaymentRule: '100%',
      },
      commercial: {
        isPartner: false,
        offerId: null,
        offerSlug: null,
        minAmount: null,
        maxAmount: null,
        pskRange: null,
        rateFrom: null,
        erid: null,
      },
      lastVerifiedAt: '2026-12-30',
      ...overrides,
    });

    const blockedBrandSample = ['ООО «', 'Альфа', '-Банк', ' Партнёр»'].join('');
    const fixture: MfoEntity[] = [
      makeEntity({ slug: 'valid-one', ogrn: '1157746000001', inn: '7701000001' }),
      makeEntity({ slug: 'excluded-one', ogrn: '1157746000002', inn: '7701000002', status: 'excluded' }),
      makeEntity({ slug: 'blacklist-one', ogrn: '1157746000003', inn: '7701000003', regulation: { ebsRequiredNow: false, ebsDeadline: '', inBlacklist: true, maxOverpaymentRule: '' } }),
      makeEntity({ slug: 'high-complaints', ogrn: '1157746000004', inn: '7701000004', complaints: { indexValue: 5.2, tier: 'red', rankPosition: 10, periodLabel: '2025' } }),
      makeEntity({ slug: 'blocked-brand', ogrn: '1157746000005', inn: '7701000005', legalName: blockedBrandSample }),
      makeEntity({ slug: 'partner-dup', ogrn: '1157746000006', inn: '5408292849' }),
    ];

    const refs = getHybridReferenceMfo('posle-bankrotstva', [makePartnerOffer()], {
      entities: fixture,
    });

    expect(refs.map((r) => r.slug)).toEqual(['valid-one']);
  });

  it('is strictly deterministic and produces meaningfully different reference sets across categories', () => {
    const partners = [makePartnerOffer()];
    const pb1 = getHybridReferenceMfo('posle-bankrotstva', partners);
    const pb2 = getHybridReferenceMfo('posle-bankrotstva', partners);
    expect(pb1.map((r) => r.slug)).toEqual(pb2.map((r) => r.slug));

    const highApproval = getHybridReferenceMfo('s-vysokim-odobreniem', partners);
    const zeroPct = getHybridReferenceMfo('pod-0-procentov', partners);
    const large100k = getHybridReferenceMfo('do-100000', partners);

    const pbSet = new Set(pb1.map((r) => r.slug));
    const overlapWithHighApproval = highApproval.filter((r) => pbSet.has(r.slug)).length;
    const overlapWithZeroPct = zeroPct.filter((r) => pbSet.has(r.slug)).length;
    const overlapWithLarge = large100k.filter((r) => pbSet.has(r.slug)).length;

    expect(overlapWithHighApproval).toBeLessThan(pb1.length * 0.7);
    expect(overlapWithZeroPct).toBeLessThan(pb1.length * 0.7);
    expect(overlapWithLarge).toBeLessThan(pb1.length * 0.7);

    // Large-amount showcase prioritizes MFKs (up to 1M RUB by 151-FZ)
    const largeMfkCount = large100k.filter((r) => r.type === 'MFK').length;
    const pbMkkCount = pb1.filter((r) => r.type === 'MKK').length;
    expect(largeMfkCount).toBeGreaterThanOrEqual(10);
    expect(pbMkkCount).toBeGreaterThanOrEqual(20);
  });

  it('sorts reference items cleanly by complaints ascending (unranked -> green -> yellow -> red)', () => {
    const refs = getHybridReferenceMfo('pod-0-procentov', []);
    const sorted = sortHybridReferenceMfo(refs);
    const weights = sorted.map((item) => (item.complaints.indexValue === null ? -1 : item.complaints.indexValue));
    for (let i = 1; i < weights.length; i += 1) {
      expect(weights[i]!).toBeGreaterThanOrEqual(weights[i - 1]!);
    }
  });
});

describe('SEO-HYBRID-VITRINA-01: CbrComplaintsBadge', () => {
  it('rounds to 2 Russian decimal places and maps null, 0.13963, 1.51761, 5.2 to exact tiers', () => {
    const unranked = resolveCbrComplaintsBadge(null);
    expect(unranked.tier).toBe('unranked');
    expect(unranked.label).toBe('Жалобы ЦБ: вне антирэнкинга');
    expect(unranked.subtitle).toBe('низкий уровень обращений');

    const green = resolveCbrComplaintsBadge(0.13963);
    expect(green.tier).toBe('green');
    expect(green.formattedValue).toBe('0,14');
    expect(green.label).toBe('Надёжность ЦБ: высокая · 0,14 / 100 тыс.');
    expect(green.label).not.toContain('0,13963');

    const yellow = resolveCbrComplaintsBadge(1.51761);
    expect(yellow.tier).toBe('yellow');
    expect(yellow.formattedValue).toBe('1,52');
    expect(yellow.label).toBe('Жалобы ЦБ: средние · 1,52 / 100 тыс.');
    expect(yellow.label).not.toContain('1,51761');

    const red = resolveCbrComplaintsBadge(5.2);
    expect(red.tier).toBe('red');
    expect(red.formattedValue).toBe('5,20');
    expect(red.label).toBe('Жалобы ЦБ: повышенные · 5,20 / 100 тыс.');
  });

  it('renders sm and md sizes cleanly without 5-digit decimals', () => {
    const htmlSm = renderToStaticMarkup(createElement(CbrComplaintsBadge, { indexValue: 0.13963, size: 'sm' }));
    const htmlMd = renderToStaticMarkup(createElement(CbrComplaintsBadge, { indexValue: null, size: 'md' }));
    expect(htmlSm).toContain('0,14');
    expect(htmlSm).not.toContain('0,13963');
    expect(htmlMd).toContain('Жалобы ЦБ: вне антирэнкинга');
    expect(htmlMd).toContain('низкий уровень обращений');
  });
});

describe('SEO-HYBRID-VITRINA-01: SSR Hybrid MfoOfferList, HybridComparisonTable, 38-FZ & JSON-LD', () => {
  it('enforces 38-FZ separation: reference cards have no erid, no /api/go/, and SSR renders >= 15 reference cards', () => {
    const partners = [makePartnerOffer()];
    const refs = getHybridReferenceMfo('posle-bankrotstva', partners);

    const html = renderToStaticMarkup(
      createElement(MfoOfferList, {
        pageSlug: 'zaimy-posle-bankrotstva',
        calcSegment: 'direct',
        loanIntent: true,
        items: [{ offer: partners[0]!, position: 1, zeroPercentApplied: true }],
        referenceItems: refs,
      }),
    );

    const refCardCount = (html.match(/data-hybrid-reference-card/g) ?? []).length;
    expect(refCardCount).toBe(SSR_INITIAL_REFERENCE_CARDS);
    expect(refCardCount).toBeGreaterThanOrEqual(15);

    const refSectionIdx = html.indexOf('data-hybrid-reference-section');
    expect(refSectionIdx).toBeGreaterThan(-1);
    const refSectionHtml = html.slice(refSectionIdx);
    expect(refSectionHtml).toContain('Другие легальные МФО из реестра ЦБ РФ (справочный каталог без рекламы)');
    expect(refSectionHtml).toContain('Справочно · реестр ЦБ РФ');
    expect(refSectionHtml).toContain('Досье и реквизиты');
    expect(refSectionHtml).not.toContain('/api/go/');
    expect(refSectionHtml).not.toContain('erid:');
    expect(refSectionHtml).not.toContain('Реклама ·');
    expect(refSectionHtml).not.toContain('0,13963');
  });

  it('renders semantic HybridComparisonTable with 15–20 rows, 6 columns, and zero raw 5-digit complaint decimals', () => {
    const partners = [makePartnerOffer()];
    const refs = getHybridReferenceMfo('posle-bankrotstva', partners);
    const rows = buildHybridComparisonRows(partners, refs, 20);
    expect(rows.length).toBe(20);
    expect(rows[0]?.kind).toBe('partner');
    expect(rows.slice(1).every((r) => r.kind === 'reference')).toBe(true);

    const html = renderToStaticMarkup(
      createElement(HybridComparisonTable, {
        categoryShortTitle: 'Займы после банкротства',
        partnerOffers: partners,
        referenceItems: refs,
        lastVerifiedAt: '2026-12-30',
      }),
    );

    expect(html).toContain('<table');
    expect(html).toContain('<thead');
    expect(html).toContain('<tbody');
    expect(html).toContain('Сравнение условий и надёжности МФО в подборке «Займы после банкротства»');
    expect(html).toContain('30.12.2026');
    expect(html).toContain('/metodologiya');
    expect(html).toContain('Уточняется на сайте МФО (справочно)');
    expect(html).not.toContain('0,13963');
    expect(html).not.toContain('/api/go/');
    const tbodyRows = (html.match(/data-comparison-row-kind=/g) ?? []).length;
    expect(tbodyRows).toBe(20);
  });

  it('renders BankruptcyExpressPrescoring with 3 zero-PII toggles and calculator links', () => {
    const html = renderToStaticMarkup(createElement(BankruptcyExpressPrescoring));
    expect(html).toContain('Процедура банкротства завершена');
    expect(html).toContain('Нет активного самозапрета на кредиты (31-ФЗ)');
    expect(html).toContain('Подтверждена биометрия в ЕБС');
    expect(html).toContain('/kalkulyator/podbor-zaima');
    expect(html).toContain('/kalkulyator/proverka-545-fz');
  });

  it('builds flagship bankruptcy metadata within SEO length bounds and generates valid hybrid ItemList JSON-LD without null or aggregateRating', async () => {
    const meta = getFlagshipBankruptcyMeta(44, 12);
    expect(meta.title.length).toBeLessThanOrEqual(68);
    expect(meta.description.length).toBeLessThanOrEqual(165);
    expect(meta.h1).toBe('Займы для банкротов: проверенные МФО после процедуры банкротства');
    expect(meta.title.toLowerCase()).toContain('займы для банкротов');

    const partners = [makePartnerOffer()];
    const refs = getHybridReferenceMfo('posle-bankrotstva', partners);
    const page: PublishedPage = {
      slug: 'zaimy-posle-bankrotstva',
      title: meta.title,
      description: meta.description,
      h1: meta.h1,
      city: null,
      filterRulesJson: {
        categories: ['mfo'],
        targetAmountRub: 10_000,
        targetTermDays: 14,
        defaultCalculator: 'mfo_scoring',
      },
      contentJson: {
        kind: 'mfo_intent',
        introLead: 'Ориентир.',
        selectionCriteria: ['Критерий'],
        borrowingPitfalls: ['Риск'],
        costExample: {
          amountRub: 10_000,
          termDays: 14,
          zeroPercentReturnRub: 10_000,
          standardRateReturnRub: 11_120,
          legalMaxCapTotalRub: 20_000,
        },
        faq: [{ question: 'Вопрос?', answer: 'Ответ.' }],
      },
    };

    const schemaNode = await LoanCollectionSchema({
      page,
      catalog: partners,
      hybridReferenceItems: refs,
      routeSlug: 'posle-bankrotstva',
    });
    const html = renderToStaticMarkup(createElement(Fragment, null, schemaNode));

    expect(html).not.toContain('aggregateRating');
    expect(html).not.toContain(':null');
    const jsonRaw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    expect(jsonRaw).toBeDefined();
    const parsed = JSON.parse(jsonRaw!) as {
      '@type': string;
      mainEntity: { numberOfItems: number; itemListElement: Array<{ item: Record<string, unknown> }> };
    };
    expect(parsed['@type']).toBe('CollectionPage');
    expect(parsed.mainEntity.numberOfItems).toBe(20);
    expect(parsed.mainEntity.itemListElement[0]?.item['@type']).toBe('LoanOrCredit');
    expect(parsed.mainEntity.itemListElement[1]?.item['@type']).toBe('FinancialService');
    expect(String(parsed.mainEntity.itemListElement[1]?.item.url)).toContain('/mfo/');
  });
});
