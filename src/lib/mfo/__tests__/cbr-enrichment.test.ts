import { describe, expect, it } from 'vitest';
import {
  buildOfferCbrProfile,
  calculateRegistryTenure,
  pickBestRegistryMatch,
} from '../cbr-enrichment';

describe('calculateRegistryTenure', () => {
  const ref = new Date('2026-12-29T12:00:00Z');

  it('formats Russian pluralization accurately across <1, 1, 2-4, 5-20, and 21+ years', () => {
    expect(calculateRegistryTenure('2026-06-15', ref)).toEqual({
      tenureYears: 0,
      tenureLabel: 'в реестре менее года',
    });
    expect(calculateRegistryTenure('2025-12-29', ref)).toEqual({
      tenureYears: 1,
      tenureLabel: 'в реестре 1 год',
    });
    expect(calculateRegistryTenure('2024-03-10', ref)).toEqual({
      tenureYears: 2,
      tenureLabel: 'в реестре 2 года',
    });
    expect(calculateRegistryTenure('2023-05-01', ref)).toEqual({
      tenureYears: 3,
      tenureLabel: 'в реестре 3 года',
    });
    expect(calculateRegistryTenure('2013-07-08', ref)).toEqual({
      tenureYears: 13,
      tenureLabel: 'в реестре 13 лет',
    });
    expect(calculateRegistryTenure('2005-01-10', ref)).toEqual({
      tenureYears: 21,
      tenureLabel: 'в реестре 21 год',
    });
  });

  it('returns null for missing, invalid, or future registration dates', () => {
    expect(calculateRegistryTenure(null, ref)).toBeNull();
    expect(calculateRegistryTenure('invalid', ref)).toBeNull();
    expect(calculateRegistryTenure('2027-02-01', ref)).toBeNull();
  });
});

describe('pickBestRegistryMatch', () => {
  it('strictly prioritizes active over excluded rows for the same INN', () => {
    const picked = pickBestRegistryMatch([
      { regNumber: '2110177000001', status: 'excluded', registeredAt: '2011-07-08' },
      { regNumber: '2190177009999', status: 'active', registeredAt: '2019-04-12' },
    ]);
    expect(picked?.regNumber).toBe('2190177009999');
    expect(picked?.status).toBe('active');
  });

  it('picks the earliest registeredAt among multiple active rows', () => {
    const picked = pickBestRegistryMatch([
      { regNumber: '2220177005555', status: 'active', registeredAt: '2022-09-01' },
      { regNumber: '2140177001111', status: 'active', registeredAt: '2014-02-15' },
      { regNumber: '2250177007777', status: 'active', registeredAt: null },
    ]);
    expect(picked?.regNumber).toBe('2140177001111');
  });
});

describe('buildOfferCbrProfile', () => {
  it('integrates resolveEbsStatus for MFK and decodes punycode .рф domain', () => {
    const ref = new Date('2026-12-29T12:00:00Z');
    const profile = buildOfferCbrProfile(
      {
        regNumber: '2110177000440',
        status: 'active',
        mfoType: 'mfk',
        officialDomains: ['xn--80ajjba0cd9a.xn--p1ai', 'example-mfo.ru'],
        phone: '+7 (800) 555-35-35',
        registeredAt: '2013-07-08',
        syncedAt: '2026-12-28T03:30:00Z',
      },
      ref,
    );

    expect(profile.mfoType).toBe('mfk');
    expect(profile.mfoTypeLabel).toBe('МФК');
    expect(profile.tenureYears).toBe(13);
    expect(profile.tenureLabel).toBe('в реестре 13 лет');
    expect(profile.ebsPhase).toBe('mandatory_active');
    expect(profile.ebsBadge).toBe('ЕБС обязательна с 01.03.2026');
    expect(profile.officialDomain).toMatch(/\.рф$/u);
    expect(profile.officialDomain).not.toContain('xn--');
    expect(profile.phone).toBe('+7 (800) 555-35-35');
    expect(profile.cbrSyncedAt).toBe('2026-12-28');
  });

  it('tracks transition_countdown for MKK before 2027-03-01 and mandatory_active on/after 2027-03-01', () => {
    const row = {
      regNumber: '2200177001234',
      status: 'active',
      mfoType: 'mkk',
      officialDomains: ['mkk-demo.ru'],
      phone: 'нет',
      registeredAt: '2023-03-15',
      syncedAt: new Date('2026-12-29T04:00:00Z'),
    };

    const beforeCutoff = buildOfferCbrProfile(row, new Date('2026-12-29T12:00:00Z'));
    expect(beforeCutoff.mfoTypeLabel).toBe('МКК');
    expect(beforeCutoff.ebsPhase).toBe('transition_countdown');
    expect(beforeCutoff.ebsBadge).toContain('01.03.2027');
    expect(beforeCutoff.phone).toBeNull();

    const afterCutoff = buildOfferCbrProfile(row, new Date('2027-03-02T12:00:00Z'));
    expect(afterCutoff.ebsPhase).toBe('mandatory_active');
    expect(afterCutoff.ebsBadge).toBe('ЕБС обязательна с 01.03.2027');
  });
});
