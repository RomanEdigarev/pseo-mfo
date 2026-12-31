import { isBlockedBrandText } from '@/lib/firewall-guard';

export type CbrRegistryEventType =
  | 'mfo_excluded'
  | 'mfo_added'
  | 'mfo_type_changed'
  | 'warning_added';

export interface MfoSnapshotRow {
  regNumber: string;
  status: string;
  mfoType: string;
  inn: string | null;
  fullName: string;
  shortName: string | null;
  registeredAt: string | null;
  excludedAt: string | null;
  address?: string | null;
}

export interface WarningSnapshotRow {
  externalId: string;
  name: string;
  inn: string | null;
  signs: readonly string[];
  region: string | null;
  isLiquidated: boolean;
  addedAt: string | null;
}

export interface CbrRegistryEventDraft {
  source: 'mfo_registry' | 'warning_list';
  eventType: CbrRegistryEventType;
  entityKey: string;
  inn: string | null;
  entityName: string;
  eventDate: string | null;
  payloadJson: Record<string, unknown>;
}

const ILLEGAL_LENDER_SIGN_RE = /нелегальн\p{L}*\s+кредитор|займ|микрофинанс|ломбард/iu;

function isRowSafeForEvents(fields: ReadonlyArray<string | null | undefined>): boolean {
  const joined = fields.filter(Boolean).join(' ');
  return !isBlockedBrandText(joined);
}

export function computeMfoRegistryDiff(
  previousRows: readonly MfoSnapshotRow[],
  nextRows: readonly MfoSnapshotRow[],
): CbrRegistryEventDraft[] {
  // На самой первой загрузке таблицы (0 предыдущих строк) не генерируем тысячи ложных событий.
  if (previousRows.length === 0) return [];

  const prevByReg = new Map<string, MfoSnapshotRow>();
  for (const row of previousRows) {
    prevByReg.set(row.regNumber, row);
  }

  const events: CbrRegistryEventDraft[] = [];

  for (const next of nextRows) {
    const displayName = next.shortName || next.fullName;
    if (!isRowSafeForEvents([next.fullName, next.shortName, next.regNumber])) {
      continue;
    }

    const prev = prevByReg.get(next.regNumber);

    if (!prev) {
      if (next.status === 'active') {
        events.push({
          source: 'mfo_registry',
          eventType: 'mfo_added',
          entityKey: next.regNumber,
          inn: next.inn,
          entityName: displayName,
          eventDate: next.registeredAt,
          payloadJson: {
            fullName: next.fullName,
            shortName: next.shortName,
            mfoType: next.mfoType,
            registeredAt: next.registeredAt,
          },
        });
      } else if (next.status === 'excluded' && next.excludedAt) {
        events.push({
          source: 'mfo_registry',
          eventType: 'mfo_excluded',
          entityKey: next.regNumber,
          inn: next.inn,
          entityName: displayName,
          eventDate: next.excludedAt,
          payloadJson: {
            fullName: next.fullName,
            shortName: next.shortName,
            mfoType: next.mfoType,
            excludedAt: next.excludedAt,
            previousStatus: 'unknown',
          },
        });
      }
      continue;
    }

    if (prev.status === 'active' && next.status === 'excluded') {
      events.push({
        source: 'mfo_registry',
        eventType: 'mfo_excluded',
        entityKey: next.regNumber,
        inn: next.inn,
        entityName: displayName,
        eventDate: next.excludedAt,
        payloadJson: {
          fullName: next.fullName,
          shortName: next.shortName,
          mfoType: next.mfoType,
          excludedAt: next.excludedAt,
          previousStatus: prev.status,
        },
      });
    } else if (
      prev.status === 'active' &&
      next.status === 'active' &&
      prev.mfoType !== next.mfoType &&
      (next.mfoType === 'mfk' || next.mfoType === 'mkk')
    ) {
      events.push({
        source: 'mfo_registry',
        eventType: 'mfo_type_changed',
        entityKey: next.regNumber,
        inn: next.inn,
        entityName: displayName,
        eventDate: new Date().toISOString().slice(0, 10),
        payloadJson: {
          fullName: next.fullName,
          shortName: next.shortName,
          previousType: prev.mfoType,
          nextType: next.mfoType,
        },
      });
    }
  }

  return events;
}

export function isIllegalLenderWarning(signs: readonly string[]): boolean {
  if (signs.length === 0) return false;
  return signs.some((s) => ILLEGAL_LENDER_SIGN_RE.test(s));
}

export function computeWarningListDiff(
  previousRows: readonly WarningSnapshotRow[],
  nextRows: readonly WarningSnapshotRow[],
): CbrRegistryEventDraft[] {
  if (previousRows.length === 0) return [];

  const prevIds = new Set(previousRows.map((row) => row.externalId));
  const events: CbrRegistryEventDraft[] = [];

  for (const next of nextRows) {
    if (prevIds.has(next.externalId)) continue;
    if (next.isLiquidated) continue;
    if (!isIllegalLenderWarning(next.signs)) continue;
    if (!isRowSafeForEvents([next.name, next.region, ...next.signs])) continue;

    events.push({
      source: 'warning_list',
      eventType: 'warning_added',
      entityKey: next.externalId,
      inn: next.inn,
      entityName: next.name,
      eventDate: next.addedAt,
      payloadJson: {
        name: next.name,
        region: next.region,
        signs: [...next.signs],
        addedAt: next.addedAt,
      },
    });
  }

  return events;
}
