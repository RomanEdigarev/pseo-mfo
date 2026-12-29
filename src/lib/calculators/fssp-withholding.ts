import { z } from 'zod';
import {
  FSSP_PM_DATASET_2027,
  resolveEffectivePmRub,
  type AppliedPmSource,
  type DebtorGroup,
  type FsspPmDataset2027,
} from './fssp-pm-data';

export type DebtWithholdingType = 'standard' | 'privileged_70';

export type FsspScenarioCode =
  | 'income_below_pm'
  | 'pm_reduces_withholding'
  | 'income_high_pm_no_effect'
  | 'privileged_no_pm';

export const fsspWithholdingInputSchema = z.object({
  netIncomeRub: z.number().finite().min(0).max(100_000_000),
  debtType: z.enum(['standard', 'privileged_70']),
  group: z.enum(['working', 'pensioner']),
  regionCode: z.string().trim().min(1),
  customPmRub: z.number().finite().min(0).max(1_000_000).optional(),
  dependentsCount: z.number().int().min(0).max(5),
});

export type FsspWithholdingInput = z.infer<typeof fsspWithholdingInputSchema>;

export interface CourtDependentsResult {
  readonly dependentsCount: number;
  readonly dependentPmRub: number;
  /** Консервативный расчёт (0,5 ПМ на иждивенца — когда суд делит содержание между двумя родителями) */
  readonly minProtectedRub: number;
  /** Максимальный расчёт (1,0 ПМ на каждого иждивенца) */
  readonly maxProtectedRub: number;
  /** Полная защищаемая сумма (эквивалент maxProtectedRub) */
  readonly courtProtectedRub: number;
  /** Удержание при защите 0,5 ПМ на иждивенца (верхняя граница удержания) */
  readonly maxWithheldViaCourt: number;
  /** Удержание при защите 1,0 ПМ на иждивенца (нижняя граница удержания) */
  readonly minWithheldViaCourt: number;
  readonly withheldViaCourt: number;
  /** Остаток на руках при защите 0,5 ПМ на иждивенца */
  readonly minLeftViaCourt: number;
  /** Остаток на руках при защите 1,0 ПМ на иждивенца */
  readonly maxLeftViaCourt: number;
  readonly leftViaCourt: number;
  readonly additionalMonthlySavingMinRub: number;
  readonly additionalMonthlySavingMaxRub: number;
}

export interface FsspWithholdingResult {
  readonly netIncomeRub: number;
  readonly debtType: DebtWithholdingType;
  readonly group: DebtorGroup;
  readonly baseRate: 0.5 | 0.7;
  readonly pmApplicable: boolean;
  readonly effectivePmRub: number;
  readonly appliedSource: AppliedPmSource;
  readonly federalWorkingRub: number;
  readonly regionalGroupPmRub: number | null;
  readonly regionName: string;
  readonly legalSource: string;
  readonly withheldWithoutPm: number;
  readonly leftWithoutPm: number;
  readonly withheldWithPm: number;
  readonly leftWithPm: number;
  readonly monthlySavingRub: number;
  readonly yearlySavingRub: number;
  readonly scenarioCode: FsspScenarioCode;
  readonly courtDependents: CourtDependentsResult | null;
}

export function calculateFsspWithholding(
  rawInput: FsspWithholdingInput,
  dataset: FsspPmDataset2027 = FSSP_PM_DATASET_2027,
): FsspWithholdingResult {
  const input = fsspWithholdingInputSchema.parse(rawInput);
  const netIncomeRub = Math.round(input.netIncomeRub);
  const baseRate: 0.5 | 0.7 = input.debtType === 'privileged_70' ? 0.7 : 0.5;

  const pm = resolveEffectivePmRub({
    group: input.group,
    regionCode: input.regionCode,
    customPmRub: input.customPmRub,
    dataset,
  });

  const withheldWithoutPm = Math.round(netIncomeRub * baseRate);
  const leftWithoutPm = netIncomeRub - withheldWithoutPm;

  if (input.debtType === 'privileged_70') {
    return {
      netIncomeRub,
      debtType: input.debtType,
      group: input.group,
      baseRate,
      pmApplicable: false,
      effectivePmRub: pm.effectivePmRub,
      appliedSource: pm.appliedSource,
      federalWorkingRub: pm.federalWorkingRub,
      regionalGroupPmRub: pm.regionalGroupPmRub,
      regionName: pm.regionName,
      legalSource: pm.legalSource,
      withheldWithoutPm,
      leftWithoutPm,
      withheldWithPm: withheldWithoutPm,
      leftWithPm: leftWithoutPm,
      monthlySavingRub: 0,
      yearlySavingRub: 0,
      scenarioCode: 'privileged_no_pm',
      courtDependents: null,
    };
  }

  const withheldWithPm = Math.min(withheldWithoutPm, Math.max(0, netIncomeRub - pm.effectivePmRub));
  const leftWithPm = netIncomeRub - withheldWithPm;
  const monthlySavingRub = withheldWithoutPm - withheldWithPm;
  const yearlySavingRub = monthlySavingRub * 12;

  const scenarioCode: FsspScenarioCode = netIncomeRub <= pm.effectivePmRub
    ? 'income_below_pm'
    : monthlySavingRub > 0
      ? 'pm_reduces_withholding'
      : 'income_high_pm_no_effect';

  let courtDependents: CourtDependentsResult | null = null;
  if (input.dependentsCount > 0) {
    const minProtectedRub = Math.round(pm.effectivePmRub + input.dependentsCount * pm.dependentPmRub * 0.5);
    const maxProtectedRub = pm.effectivePmRub + input.dependentsCount * pm.dependentPmRub;
    const maxWithheldViaCourt = Math.min(withheldWithoutPm, Math.max(0, netIncomeRub - minProtectedRub));
    const minWithheldViaCourt = Math.min(withheldWithoutPm, Math.max(0, netIncomeRub - maxProtectedRub));
    const minLeftViaCourt = netIncomeRub - maxWithheldViaCourt;
    const maxLeftViaCourt = netIncomeRub - minWithheldViaCourt;

    courtDependents = {
      dependentsCount: input.dependentsCount,
      dependentPmRub: pm.dependentPmRub,
      minProtectedRub,
      maxProtectedRub,
      courtProtectedRub: maxProtectedRub,
      maxWithheldViaCourt,
      minWithheldViaCourt,
      withheldViaCourt: minWithheldViaCourt,
      minLeftViaCourt,
      maxLeftViaCourt,
      leftViaCourt: maxLeftViaCourt,
      additionalMonthlySavingMinRub: Math.max(0, withheldWithPm - maxWithheldViaCourt),
      additionalMonthlySavingMaxRub: Math.max(0, withheldWithPm - minWithheldViaCourt),
    };
  }

  return {
    netIncomeRub,
    debtType: input.debtType,
    group: input.group,
    baseRate,
    pmApplicable: true,
    effectivePmRub: pm.effectivePmRub,
    appliedSource: pm.appliedSource,
    federalWorkingRub: pm.federalWorkingRub,
    regionalGroupPmRub: pm.regionalGroupPmRub,
    regionName: pm.regionName,
    legalSource: pm.legalSource,
    withheldWithoutPm,
    leftWithoutPm,
    withheldWithPm,
    leftWithPm,
    monthlySavingRub,
    yearlySavingRub,
    scenarioCode,
    courtDependents,
  };
}
