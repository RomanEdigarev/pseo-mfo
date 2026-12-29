import { describe, expect, it } from 'vitest';
import {
  detectQueryKind,
  evaluateMfoCheckMatches,
  resolveEbsStatus,
  type MfoRegistryCandidate,
  type WarningListCandidate,
} from '../check-mfo';

const activeMfk: MfoRegistryCandidate = {
  regNumber: '2110573000002',
  status: 'active',
  mfoType: 'mfk',
  inn: '7325081622',
  ogrn: '1087325005899',
  fullName: 'ООО МФК «Быстроденьги»',
  shortName: 'МФК «Быстроденьги»',
  officialDomains: ['bistrodengi.ru'],
  officialEtld1: ['bistrodengi.ru'],
  address: 'г. Москва',
  phone: '+7 800 700-43-44',
  email: 'info@bistrodengi.ru',
  registeredAt: '2011-07-08',
  excludedAt: null,
};

const activeMkk: MfoRegistryCandidate = {
  regNumber: '2203045009999',
  status: 'active',
  mfoType: 'mkk',
  inn: '7707123456',
  ogrn: '1227700123456',
  fullName: 'ООО МКК «Северный Кредит»',
  shortName: 'МКК «Северный Кредит»',
  officialDomains: ['sever-credit.ru'],
  officialEtld1: ['sever-credit.ru'],
  address: 'г. Санкт-Петербург',
  phone: null,
  email: null,
  registeredAt: '2023-01-01',
  excludedAt: null,
};

const excludedMfo: MfoRegistryCandidate = {
  regNumber: '651403045005111',
  status: 'excluded',
  mfoType: 'mkk',
  inn: '7701999888',
  ogrn: '1147746001122',
  fullName: 'ООО МКК «Старый Займ»',
  shortName: 'МКК «Старый Займ»',
  officialDomains: [],
  officialEtld1: [],
  address: 'г. Москва',
  phone: null,
  email: null,
  registeredAt: '2014-04-14',
  excludedAt: '2025-05-15',
};

const warningEntry: WarningListCandidate = {
  externalId: '9001',
  name: 'Нелегальный Кредитор «КэшПро»',
  inn: '7700112233',
  domains: ['cashpro-bad.ru'],
  socialHandles: ['t.me/cashpro_bad'],
  signs: ['Признаки нелегального кредитора'],
  region: 'г. Москва',
  address: 'г. Москва',
  isLiquidated: true,
  addedAt: '2026-08-01',
  sourceUpdatedAt: '2026-12-01',
};

describe('detectQueryKind', () => {
  it('classifies INN, OGRN, CBR reg_number, domain, social handle, and name queries', () => {
    expect(detectQueryKind('7325081622').kind).toBe('inn');
    expect(detectQueryKind('770011223344').kind).toBe('inn');
    expect(detectQueryKind('1087325005899').kind).toBe('ogrn');
    expect(detectQueryKind('2110573000002').kind).toBe('reg_number');
    expect(detectQueryKind('№ 211 0573 000002')).toMatchObject({
      kind: 'reg_number',
      digits: '2110573000002',
    });

    const domainQuery = detectQueryKind('https://lk.bistrodengi.ru/apply');
    expect(domainQuery.kind).toBe('domain');
    expect(domainQuery.domain).toBe('lk.bistrodengi.ru');
    expect(domainQuery.etld1).toBe('bistrodengi.ru');
    expect(domainQuery.domainCandidateHosts).toEqual(['lk.bistrodengi.ru', 'bistrodengi.ru']);

    expect(detectQueryKind('@cashpro_bad')).toMatchObject({
      kind: 'social',
      socialHandle: 't.me/cashpro_bad',
    });
    expect(detectQueryKind('https://t.me/cashpro_bad')).toMatchObject({
      kind: 'social',
      socialHandle: 't.me/cashpro_bad',
    });
    expect(detectQueryKind('ООО МФК Быстроденьги')).toMatchObject({
      kind: 'name',
      searchText: 'быстроденьги',
    });
  });
});

describe('resolveEbsStatus (EBS-2027 dynamic rules)', () => {
  it('returns mandatory_active since 01.03.2026 for MFK regardless of 2026/2027 date', () => {
    const status = resolveEbsStatus('mfk', new Date('2026-12-29T10:00:00Z'));
    expect(status.phase).toBe('mandatory_active');
    expect(status.effectiveDate).toBe('2026-03-01');
    expect(status.daysUntilMandatory).toBe(0);
    expect(status.headline).toContain('обязательна');
  });

  it('returns exact day countdown for MKK before 2027-03-01 and mandatory_active on/after 2027-03-01', () => {
    const before = resolveEbsStatus('mkk', new Date('2026-12-29T10:00:00Z'));
    expect(before.phase).toBe('transition_countdown');
    expect(before.effectiveDate).toBe('2027-03-01');
    expect(before.daysUntilMandatory).toBe(62);
    expect(before.headline).toContain('62 дн.');

    const oneDayBefore = resolveEbsStatus('mkk', new Date('2027-02-28T12:00:00+03:00'));
    expect(oneDayBefore.phase).toBe('transition_countdown');
    expect(oneDayBefore.daysUntilMandatory).toBe(1);

    const onCutoff = resolveEbsStatus('mkk', new Date('2027-03-01T00:05:00+03:00'));
    expect(onCutoff.phase).toBe('mandatory_active');
    expect(onCutoff.daysUntilMandatory).toBe(0);
    expect(onCutoff.detail).toContain('признак нелегального кредитора или платного брокера');

    const afterCutoff = resolveEbsStatus('mkk', new Date('2027-05-10T10:00:00Z'));
    expect(afterCutoff.phase).toBe('mandatory_active');
    expect(afterCutoff.daysUntilMandatory).toBe(0);
  });
});

describe('evaluateMfoCheckMatches (all 5 verdicts & card priority)', () => {
  const refDate = new Date('2026-12-29T10:00:00Z');

  it('1. ACTIVE_OFFICIAL for active MFO domain and attaches EBS block', () => {
    const res = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('lk.bistrodengi.ru'),
      registryMatches: [activeMfk],
      warningMatches: [],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(res.verdict).toBe('ACTIVE_OFFICIAL');
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0]?.cardType).toBe('ACTIVE_OFFICIAL');
    expect(res.cards[0]?.ebsStatus?.effectiveDate).toBe('2026-03-01');
  });

  it('2. BLACKLIST_WARNING for blacklisted domain and Telegram handle (including liquidated)', () => {
    const res = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('t.me/cashpro_bad'),
      registryMatches: [],
      warningMatches: [warningEntry],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(res.verdict).toBe('BLACKLIST_WARNING');
    expect(res.cards).toHaveLength(1);
    expect(res.cards[0]?.cardType).toBe('BLACKLIST_WARNING');
    expect(res.cards[0]?.isLiquidated).toBe(true);
  });

  it('3. EXCLUDED_FROM_REGISTRY when matched only among excluded MFOs', () => {
    const res = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('7701999888'),
      registryMatches: [excludedMfo],
      warningMatches: [],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(res.verdict).toBe('EXCLUDED_FROM_REGISTRY');
    expect(res.cards[0]?.excludedAt).toBe('2025-05-15');
    expect(res.cards[0]?.ebsStatus).toBeNull();
  });

  it('4. DOMAIN_MISMATCH_CLONE for suspicious loan domain or lookalike of active MFO', () => {
    const suspicious = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('zaim-podbor-24.ru'),
      registryMatches: [],
      warningMatches: [],
      similarActiveForDomain: [],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(suspicious.verdict).toBe('DOMAIN_MISMATCH_CLONE');
    expect(suspicious.cloneHint?.hasSuspiciousKeyword).toBe(true);

    const lookalike = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('bistrodengi-lk.ru'),
      registryMatches: [],
      warningMatches: [],
      similarActiveForDomain: [activeMfk],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(lookalike.verdict).toBe('DOMAIN_MISMATCH_CLONE');
    expect(lookalike.cloneHint?.similarActiveMfo[0]?.officialDomains).toEqual(['bistrodengi.ru']);
  });

  it('5. NOT_FOUND for unrelated domain or unknown organization', () => {
    const res = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('bakery-fresh-bread.ru'),
      registryMatches: [],
      warningMatches: [],
      similarActiveForDomain: [],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(res.verdict).toBe('NOT_FOUND');
    expect(res.cards).toEqual([]);
  });

  it('orders mixed name matches strictly as ACTIVE_OFFICIAL -> BLACKLIST_WARNING -> EXCLUDED_FROM_REGISTRY and caps at 10 cards', () => {
    const res = evaluateMfoCheckMatches({
      parsedQuery: detectQueryKind('Кредит'),
      registryMatches: [excludedMfo, activeMkk, activeMfk],
      warningMatches: [warningEntry],
      syncedAt: '2026-12-29T03:15:00.000Z',
      referenceDate: refDate,
    });
    expect(res.verdict).toBe('ACTIVE_OFFICIAL');
    expect(res.cards.map((c) => c.cardType)).toEqual([
      'ACTIVE_OFFICIAL',
      'ACTIVE_OFFICIAL',
      'BLACKLIST_WARNING',
      'EXCLUDED_FROM_REGISTRY',
    ]);
  });
});
