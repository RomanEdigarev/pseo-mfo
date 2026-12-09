import { z } from 'zod';
import { calculatorPaths } from '@/lib/pseo/urls';

export const eligibilityRegimeSchema = z.enum(['2026', '2027_mar', '2027_apr']);
export type EligibilityRegime = z.infer<typeof eligibilityRegimeSchema>;

const yesNoSchema = z.enum(['yes', 'no']);

export const eligibilityQuerySchema = z.object({
  regime: eligibilityRegimeSchema.optional(),
  pskPct: z.coerce.number().min(0).max(365).optional(),
  activeExpensiveLoans: z.coerce.number().int().min(0).max(5).optional(),
  daysSinceClose: z.coerce.number().int().min(0).max(30).optional(),
  hasEbs: yesNoSchema.optional(),
  hasSelfBan: yesNoSchema.optional(),
  fincertRisk: yesNoSchema.optional(),
});

export type EligibilityUrlState = z.infer<typeof eligibilityQuerySchema>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseEligibilitySearchParams(
  raw: Record<string, string | string[] | undefined>,
): EligibilityUrlState {
  const result: EligibilityUrlState = {};

  const regime = eligibilityRegimeSchema.safeParse(firstValue(raw.regime));
  if (regime.success) result.regime = regime.data;

  const pskRaw = firstValue(raw.pskPct);
  if (pskRaw !== undefined && /^\d+(?:\.\d+)?$/.test(pskRaw)) {
    const psk = z.coerce.number().min(0).max(365).safeParse(pskRaw);
    if (psk.success) result.pskPct = psk.data;
  }

  const activeRaw = firstValue(raw.activeExpensiveLoans);
  if (activeRaw !== undefined && /^\d+$/.test(activeRaw)) {
    const active = z.coerce.number().int().min(0).max(5).safeParse(activeRaw);
    if (active.success) result.activeExpensiveLoans = active.data;
  }

  const daysRaw = firstValue(raw.daysSinceClose);
  if (daysRaw !== undefined && /^\d+$/.test(daysRaw)) {
    const days = z.coerce.number().int().min(0).max(30).safeParse(daysRaw);
    if (days.success) result.daysSinceClose = days.data;
  }

  const hasEbs = yesNoSchema.safeParse(firstValue(raw.hasEbs));
  if (hasEbs.success) result.hasEbs = hasEbs.data;

  const hasSelfBan = yesNoSchema.safeParse(firstValue(raw.hasSelfBan));
  if (hasSelfBan.success) result.hasSelfBan = hasSelfBan.data;

  const fincertRisk = yesNoSchema.safeParse(firstValue(raw.fincertRisk));
  if (fincertRisk.success) result.fincertRisk = fincertRisk.data;

  return result;
}

export function buildEligibilityShareUrl(origin: string, state: EligibilityUrlState): string {
  const url = new URL(calculatorPaths.mfo_eligibility, origin);
  const parsed = eligibilityQuerySchema.safeParse(state);
  if (!parsed.success) return url.href;

  const { regime, pskPct, activeExpensiveLoans, daysSinceClose, hasEbs, hasSelfBan, fincertRisk } = parsed.data;
  if (regime !== undefined) url.searchParams.set('regime', regime);
  if (pskPct !== undefined) url.searchParams.set('pskPct', String(pskPct));
  if (activeExpensiveLoans !== undefined) url.searchParams.set('activeExpensiveLoans', String(activeExpensiveLoans));
  if (daysSinceClose !== undefined) url.searchParams.set('daysSinceClose', String(daysSinceClose));
  if (hasEbs !== undefined) url.searchParams.set('hasEbs', hasEbs);
  if (hasSelfBan !== undefined) url.searchParams.set('hasSelfBan', hasSelfBan);
  if (fincertRisk !== undefined) url.searchParams.set('fincertRisk', fincertRisk);

  return url.href;
}

export function regimeToPeriodValue(regime?: EligibilityRegime): string {
  if (regime === '2027_mar') return '2027-03-01';
  if (regime === '2027_apr') return '2027-04-01';
  return 'now';
}

export function periodValueToRegime(period: string): EligibilityRegime {
  if (period === '2027-03-01') return '2027_mar';
  if (period === '2027-04-01') return '2027_apr';
  return '2026';
}
