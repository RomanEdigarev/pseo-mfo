import { describe, expect, it } from 'vitest';
import { blockedBrandExamples } from '@/lib/__tests__/fixtures/blocked-brand-examples';
import {
  computeMfoRegistryDiff,
  computeWarningListDiff,
  type MfoSnapshotRow,
  type WarningSnapshotRow,
} from '../registry-diff';

describe('CBR registry diff engine', () => {
  it('returns empty diff when previous snapshot is empty (protects initial seed)', () => {
    const next: MfoSnapshotRow[] = [
      {
        regNumber: '2103045000001',
        status: 'active',
        mfoType: 'mkk',
        inn: '7701234567',
        fullName: 'ООО МКК «Пример»',
        shortName: 'МКК Пример',
        registeredAt: '2026-12-20',
        excludedAt: null,
      },
    ];
    expect(computeMfoRegistryDiff([], next)).toEqual([]);
  });

  it('detects excluded MFO, newly added active MFO, and mkk->mfk type change while blocking employer brands', () => {
    const blocked = blockedBrandExamples[0] ?? 'blocked';
    const prev: MfoSnapshotRow[] = [
      {
        regNumber: '1001',
        status: 'active',
        mfoType: 'mkk',
        inn: '7701000001',
        fullName: 'ООО МКК «Первая»',
        shortName: 'МКК Первая',
        registeredAt: '2021-01-01',
        excludedAt: null,
      },
      {
        regNumber: '1002',
        status: 'active',
        mfoType: 'mkk',
        inn: '7701000002',
        fullName: 'ООО МКК «Рост»',
        shortName: 'МКК Рост',
        registeredAt: '2022-05-01',
        excludedAt: null,
      },
      {
        regNumber: '1003',
        status: 'active',
        mfoType: 'mkk',
        inn: '7701000003',
        fullName: `ООО МКК «${blocked}»`,
        shortName: blocked,
        registeredAt: '2022-05-01',
        excludedAt: null,
      },
    ];

    const next: MfoSnapshotRow[] = [
      {
        ...prev[0]!,
        status: 'excluded',
        excludedAt: '2026-12-28',
      },
      {
        ...prev[1]!,
        mfoType: 'mfk',
      },
      {
        ...prev[2]!,
        status: 'excluded',
        excludedAt: '2026-12-28',
      },
      {
        regNumber: '1004',
        status: 'active',
        mfoType: 'mkk',
        inn: '7701000004',
        fullName: 'ООО МКК «Новая»',
        shortName: 'МКК Новая',
        registeredAt: '2026-12-29',
        excludedAt: null,
      },
    ];

    const events = computeMfoRegistryDiff(prev, next);
    expect(events.map((e) => `${e.eventType}:${e.entityKey}`)).toEqual([
      'mfo_excluded:1001',
      'mfo_type_changed:1002',
      'mfo_added:1004',
    ]);
  });

  it('detects new active illegal lender warnings and skips liquidated or unrelated signs', () => {
    const prev: WarningSnapshotRow[] = [
      {
        externalId: 'w-1',
        name: 'Старый проект',
        inn: null,
        signs: ['Признаки нелегального кредитора'],
        region: 'г. Москва',
        isLiquidated: false,
        addedAt: '2026-12-01',
      },
    ];

    const next: WarningSnapshotRow[] = [
      prev[0]!,
      {
        externalId: 'w-2',
        name: 'Новый НелегалЗайм',
        inn: null,
        signs: ['Признаки нелегального кредитора'],
        region: 'Московская область',
        isLiquidated: false,
        addedAt: '2026-12-28',
      },
      {
        externalId: 'w-3',
        name: 'Ликвидированный проект',
        inn: null,
        signs: ['Признаки нелегального кредитора'],
        region: null,
        isLiquidated: true,
        addedAt: '2026-12-28',
      },
      {
        externalId: 'w-4',
        name: 'Крипто-форекс без займов',
        inn: null,
        signs: ['Признаки нелегального профессионального участника рынка ценных бумаг'],
        region: null,
        isLiquidated: false,
        addedAt: '2026-12-28',
      },
    ];

    const events = computeWarningListDiff(prev, next);
    expect(events).toHaveLength(1);
    expect(events[0]?.eventType).toBe('warning_added');
    expect(events[0]?.entityKey).toBe('w-2');
  });
});
