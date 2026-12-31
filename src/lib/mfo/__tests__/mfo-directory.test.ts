import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as getRobotsTxt } from '@/app/robots.txt/route';
import { GET as getSitemapMfo } from '@/app/sitemap-mfo.xml/route';
import {
  buildMfoAnalysisParagraphs,
  buildMfoContextualFaq,
  formatComplaintsSummary,
} from '../content';
import { buildMfoEntityJsonLdGraph } from '../directory-schema';
import { getIndexableMfoEntities, invalidateMfoDirectoryCache } from '../directory-store';
import {
  calculateMfoQualityScore,
  classifyComplaintsTier,
  extractRegionFromLegalAddress,
  resolveMfoSlug,
} from '../directory-utils';
import type { MfoEntity } from '../types';

const mockRevalidatePath = vi.hoisted(() => vi.fn<(path: string, type?: string) => void>());

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

import { POST as postRevalidateMfo } from '@/app/api/revalidate-mfo/route';

const sampleMfk: MfoEntity = {
  ogrn: '1117746442670',
  inn: '7704784072',
  slug: 'mani-men',
  wave: 1,
  indexable: true,
  qualityScore: 7,
  regNumber: '2110177000478',
  legalName: 'ООО МФК «Мани Мен»',
  shortName: 'ООО МФК «Мани Мен»',
  brandName: 'Манимен',
  type: 'MFK',
  status: 'active',
  registeredAt: '2011-10-25',
  marketAgeYears: 15,
  excludedAt: null,
  website: 'https://moneyman.ru',
  sroName: null,
  region: 'Москва',
  legalAddress: '123290, Г. МОСКВА, УЛ. ЕРМАКОВА РОЩА, Д. 1',
  complaints: {
    indexValue: 0.32597,
    tier: 'green',
    rankPosition: 17,
    periodLabel: '2025',
  },
  regulation: {
    ebsRequiredNow: true,
    ebsDeadline: 'Уже действует (МФК)',
    inBlacklist: false,
    maxOverpaymentRule: 'Не более 0,8% в день; предел начислений 100%',
  },
  commercial: {
    isPartner: false,
    offerId: null,
  },
  lastVerifiedAt: '2026-12-30',
};

describe('MFO directory slug map, region, quality score, and tiers', () => {
  it('never overwrites an existing slug in slug-map even if legalName changes', () => {
    const existingMap = { '1101215004593': 'pigi' };
    const usedSlugs = new Set(['pigi']);

    const res = resolveMfoSlug({
      key: '1101215004593',
      inn: '1215150103',
      ogrn: '1101215004593',
      brandName: 'Совершенно Другой Бренд',
      legalName: 'ООО МКК «Новое Юрлицо»',
      existingMap,
      usedSlugs,
    });
    expect(res).toEqual({ slug: 'pigi', collided: false });
  });

  it('appends last 4 digits of INN on slug collision and guards reserved slice slugs', () => {
    const usedSlugs = new Set<string>(['finans-grupp']);
    const collided = resolveMfoSlug({
      key: '1227700000001',
      inn: '7701239876',
      ogrn: '1227700000001',
      brandName: null,
      legalName: 'ООО МКК «Финанс Групп»',
      existingMap: {},
      usedSlugs,
    });
    expect(collided).toEqual({ slug: 'finans-grupp-9876', collided: true });

    const reserved = resolveMfoSlug({
      key: '1227700000002',
      inn: '7701231111',
      ogrn: '1227700000002',
      brandName: 'mfk',
      legalName: 'ООО МФК',
      existingMap: {},
      usedSlugs,
    });
    expect(reserved.slug).toBe('mfk-mfo');
  });

  it('extracts normalized regions, classifies complaints tiers, and computes qualityScore 0..8', () => {
    expect(extractRegionFromLegalAddress('123290, Г. МОСКВА, УЛ. ТВЕРСКАЯ, Д. 1')).toBe('Москва');
    expect(extractRegionFromLegalAddress('625026, ТЮМЕНСКАЯ ОБЛАСТЬ, Г. ТЮМЕНЬ')).toBe('Тюменская область');
    expect(extractRegionFromLegalAddress('424038, РЕСПУБЛИКА МАРИЙ ЭЛ, Г. ЙОШКАР-ОЛА')).toBe('Республика Марий Эл');

    expect(classifyComplaintsTier(null)).toBe('unranked');
    expect(classifyComplaintsTier(0.13963)).toBe('green');
    expect(classifyComplaintsTier(1.0)).toBe('green');
    expect(classifyComplaintsTier(1.52)).toBe('yellow');
    expect(classifyComplaintsTier(3.0)).toBe('yellow');
    expect(classifyComplaintsTier(3.01)).toBe('red');

    expect(
      calculateMfoQualityScore({
        ogrn: '1117746442670',
        inn: '7704784072',
        regNumber: '2110177000478',
        registeredAt: '2011-10-25',
        type: 'MFK',
        website: 'https://moneyman.ru',
        sroName: 'СРО «МиР»',
        legalAddress: '123290, Москва',
      }),
    ).toBe(8);
  });
});

describe('MFO deterministic content, FAQ, and JSON-LD @graph', () => {
  it('formats complaints visually and warns when index > 5.0', () => {
    const green = formatComplaintsSummary(sampleMfk);
    expect(green.badgeText).toContain('Зелёный уровень надёжности');
    expect(green.failsOporaFilter).toBe(false);

    const highRed = formatComplaintsSummary({
      ...sampleMfk,
      complaints: { indexValue: 12.45, tier: 'red', rankPosition: 2, periodLabel: '2025' },
    });
    expect(highRed.badgeText).toContain('Повышенный уровень жалоб ЦБ');
    expect(highRed.failsOporaFilter).toBe(true);
    expect(highRed.warningText).toContain('не проходит фильтр отбора');
  });

  it('generates 3 analysis paragraphs, 4 FAQ items, and clean @graph JSON-LD with zero nulls and zero aggregateRating', () => {
    const paragraphs = buildMfoAnalysisParagraphs(sampleMfk, 7);
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs[0]).toContain('15 лет');
    expect(paragraphs[1]).toContain('1 марта 2026');

    const faq = buildMfoContextualFaq(sampleMfk);
    expect(faq).toHaveLength(4);
    expect(faq[0].question).toContain('Легальна ли компания');

    const graph = buildMfoEntityJsonLdGraph(sampleMfk, faq, 'https://opora-dolg.ru');
    const serialized = JSON.stringify(graph);
    expect(serialized).not.toContain(':null');
    expect(serialized).not.toContain('aggregateRating');
    expect(serialized).not.toContain('AggregateRating');
    expect(serialized).not.toContain('"Review"');

    const nodes = (graph['@graph'] as Array<Record<string, unknown>>) ?? [];
    expect(nodes.map((n) => n['@type'])).toEqual(['BreadcrumbList', 'FinancialService', 'FAQPage']);
  });
});

describe('sitemap-mfo.xml, robots.txt, and /api/revalidate-mfo', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    mockRevalidatePath.mockReset();
    invalidateMfoDirectoryCache();
  });

  it('respects MFO_DIR_MAX_WAVE dynamically in sitemap-mfo.xml and includes sitemap-mfo.xml + Disallow: /api/go/ in robots.txt', async () => {
    vi.stubEnv('MFO_DIR_MAX_WAVE', '1');
    const wave1Entities = getIndexableMfoEntities();
    expect(wave1Entities.length).toBeGreaterThanOrEqual(60);
    expect(wave1Entities.length).toBeLessThanOrEqual(100);

    const xml1 = await getSitemapMfo().text();
    expect(xml1).toContain('/mfo</loc>');
    expect(xml1).toContain('/mfo/mfk</loc>');
    expect(xml1).toContain('/mfo/mkk</loc>');
    expect(xml1).toContain('/mfo/bez-zhalob</loc>');
    expect(xml1).toContain('/mfo/s-ebs</loc>');

    vi.stubEnv('MFO_DIR_MAX_WAVE', '2');
    const wave2Entities = getIndexableMfoEntities();
    expect(wave2Entities.length).toBeGreaterThanOrEqual(300);
    expect(wave2Entities.length).toBeLessThanOrEqual(500);

    const robots = await getRobotsTxt().text();
    expect(robots).toContain('Disallow: /api/go/');
    expect(robots).toContain('Sitemap: http://localhost:3000/sitemap-mfo.xml');
  });

  it('protects POST /api/revalidate-mfo with Bearer REVALIDATE_SECRET', async () => {
    vi.stubEnv('REVALIDATE_SECRET', '');
    const noSecretRes = await postRevalidateMfo(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', { method: 'POST' }),
    );
    expect(noSecretRes.status).toBe(503);

    vi.stubEnv('REVALIDATE_SECRET', 'super-secret-revalidate-token-2026');
    const badTokenRes = await postRevalidateMfo(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
      }),
    );
    expect(badTokenRes.status).toBe(401);

    const okRes = await postRevalidateMfo(
      new Request('https://opora-dolg.ru/api/revalidate-mfo', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-secret-revalidate-token-2026',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ slugs: ['ekapusta', 'pigi'] }),
      }),
    );
    expect(okRes.status).toBe(200);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo/ekapusta');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/mfo/pigi');
  });
});
