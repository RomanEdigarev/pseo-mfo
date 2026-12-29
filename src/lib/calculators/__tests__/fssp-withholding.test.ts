import { describe, expect, it } from 'vitest';
import {
  FEDERAL_REGION_CODE,
  FSSP_PM_DATASET_2027,
  resolveEffectivePmRub,
} from '../fssp-pm-data';
import { calculateFsspWithholding } from '../fssp-withholding';

describe('FSSP PM-2027 dataset and withholding calculation engine', () => {
  it('contains verified 2027 federal values and regional decrees with non-empty legal sources', () => {
    expect(FSSP_PM_DATASET_2027.year).toBe(2027);
    expect(FSSP_PM_DATASET_2027.effectiveFrom).toBe('2027-01-01');
    expect(FSSP_PM_DATASET_2027.federal).toEqual({
      perCapita: 20_227,
      working: 22_047,
      pensioner: 17_395,
      child: 19_620,
    });
    expect(FSSP_PM_DATASET_2027.regions.length).toBeGreaterThanOrEqual(15);
    for (const region of FSSP_PM_DATASET_2027.regions) {
      expect(region.working).toBeGreaterThan(0);
      expect(region.pensioner).toBeGreaterThan(0);
      expect(region.child).toBeGreaterThan(0);
      expect(region.legalSource.length).toBeGreaterThan(15);
    }
  });

  it('case 1: income <= PM reduces standard withholding to 0 RUB with income_below_pm verdict', () => {
    const res = calculateFsspWithholding({
      netIncomeRub: 20_000,
      debtType: 'standard',
      group: 'working',
      regionCode: FEDERAL_REGION_CODE,
      dependentsCount: 0,
    });

    expect(res.effectivePmRub).toBe(22_047);
    expect(res.appliedSource).toBe('federal_working');
    expect(res.withheldWithoutPm).toBe(10_000);
    expect(res.leftWithoutPm).toBe(10_000);
    expect(res.withheldWithPm).toBe(0);
    expect(res.leftWithPm).toBe(20_000);
    expect(res.monthlySavingRub).toBe(10_000);
    expect(res.yearlySavingRub).toBe(120_000);
    expect(res.scenarioCode).toBe('income_below_pm');
    expect(res.courtDependents).toBeNull();
  });

  it('case 2: average income reduces standard withholding to excess above federal working PM', () => {
    const res = calculateFsspWithholding({
      netIncomeRub: 35_000,
      debtType: 'standard',
      group: 'working',
      regionCode: FEDERAL_REGION_CODE,
      dependentsCount: 0,
    });

    expect(res.withheldWithoutPm).toBe(17_500);
    expect(res.withheldWithPm).toBe(12_953);
    expect(res.leftWithPm).toBe(22_047);
    expect(res.monthlySavingRub).toBe(4_547);
    expect(res.yearlySavingRub).toBe(54_564);
    expect(res.scenarioCode).toBe('pm_reduces_withholding');
  });

  it('case 3: enforces ч. 1.1 ст. 99 ФЗ-229 max(federal.working, regionalGroupPm) across regions and groups', () => {
    // Moscow working (30 184 > 22 047) -> uses regional
    const moscowWorking = calculateFsspWithholding({
      netIncomeRub: 45_000,
      debtType: 'standard',
      group: 'working',
      regionCode: 'RU-MOW',
      dependentsCount: 0,
    });
    expect(moscowWorking.appliedSource).toBe('regional');
    expect(moscowWorking.effectivePmRub).toBe(30_184);
    expect(moscowWorking.withheldWithoutPm).toBe(22_500);
    expect(moscowWorking.withheldWithPm).toBe(14_816);
    expect(moscowWorking.monthlySavingRub).toBe(7_684);

    // Moscow pensioner (19 787 < 22 047) -> falls back to federal working PM (22 047)
    const moscowPensioner = resolveEffectivePmRub({ group: 'pensioner', regionCode: 'RU-MOW' });
    expect(moscowPensioner.appliedSource).toBe('federal_working');
    expect(moscowPensioner.effectivePmRub).toBe(22_047);
    expect(moscowPensioner.regionalGroupPmRub).toBe(19_787);

    // Yamalo-Nenets pensioner (23 831 > 22 047) -> uses regional pensioner PM
    const yanaoPensioner = resolveEffectivePmRub({ group: 'pensioner', regionCode: 'RU-YAN' });
    expect(yanaoPensioner.appliedSource).toBe('regional');
    expect(yanaoPensioner.effectivePmRub).toBe(23_831);

    // Tatarstan working (18 740 < 22 047) -> falls back to federal working PM
    const tatarstanWorking = resolveEffectivePmRub({ group: 'working', regionCode: 'RU-TA' });
    expect(tatarstanWorking.appliedSource).toBe('federal_working');
    expect(tatarstanWorking.effectivePmRub).toBe(22_047);
  });

  it('case 4: high income where 50% already leaves more than PM produces income_high_pm_no_effect', () => {
    const res = calculateFsspWithholding({
      netIncomeRub: 100_000,
      debtType: 'standard',
      group: 'working',
      regionCode: FEDERAL_REGION_CODE,
      dependentsCount: 0,
    });

    expect(res.withheldWithoutPm).toBe(50_000);
    expect(res.withheldWithPm).toBe(50_000);
    expect(res.leftWithPm).toBe(50_000);
    expect(res.monthlySavingRub).toBe(0);
    expect(res.yearlySavingRub).toBe(0);
    expect(res.scenarioCode).toBe('income_high_pm_no_effect');
  });

  it('case 5: privileged_70 debt withholds 70% without PM preservation or court dependents block', () => {
    const res = calculateFsspWithholding({
      netIncomeRub: 40_000,
      debtType: 'privileged_70',
      group: 'working',
      regionCode: 'RU-MOW',
      dependentsCount: 2,
    });

    expect(res.pmApplicable).toBe(false);
    expect(res.baseRate).toBe(0.7);
    expect(res.withheldWithoutPm).toBe(28_000);
    expect(res.withheldWithPm).toBe(28_000);
    expect(res.leftWithPm).toBe(12_000);
    expect(res.monthlySavingRub).toBe(0);
    expect(res.yearlySavingRub).toBe(0);
    expect(res.scenarioCode).toBe('privileged_no_pm');
    expect(res.courtDependents).toBeNull();
  });

  it('case 6: computes court dependents protection range (0.5..1.0 child PM per dependent)', () => {
    const res = calculateFsspWithholding({
      netIncomeRub: 70_000,
      debtType: 'standard',
      group: 'working',
      regionCode: 'RU-MOW',
      dependentsCount: 2,
    });

    // Moscow working = 30 184, child = 22 845
    // 0.5 * 2 = 1.0 child PM -> 30 184 + 22 845 = 53 029
    // 1.0 * 2 = 2.0 child PM -> 30 184 + 45 690 = 75 874
    expect(res.courtDependents).not.toBeNull();
    expect(res.courtDependents).toMatchObject({
      dependentsCount: 2,
      dependentPmRub: 22_845,
      minProtectedRub: 53_029,
      maxProtectedRub: 75_874,
      courtProtectedRub: 75_874,
      maxWithheldViaCourt: 16_971,
      minWithheldViaCourt: 0,
      withheldViaCourt: 0,
      minLeftViaCourt: 53_029,
      maxLeftViaCourt: 70_000,
      leftViaCourt: 70_000,
    });
  });

  it('handles customPmRub correctly (uses custom only when above federal working PM)', () => {
    const higherCustom = calculateFsspWithholding({
      netIncomeRub: 50_000,
      debtType: 'standard',
      group: 'working',
      regionCode: FEDERAL_REGION_CODE,
      customPmRub: 35_000,
      dependentsCount: 0,
    });
    expect(higherCustom.appliedSource).toBe('custom');
    expect(higherCustom.effectivePmRub).toBe(35_000);
    expect(higherCustom.withheldWithPm).toBe(15_000);

    const lowerCustom = calculateFsspWithholding({
      netIncomeRub: 50_000,
      debtType: 'standard',
      group: 'working',
      regionCode: FEDERAL_REGION_CODE,
      customPmRub: 18_000,
      dependentsCount: 0,
    });
    expect(lowerCustom.appliedSource).toBe('federal_working');
    expect(lowerCustom.effectivePmRub).toBe(22_047);
  });

  it('handles zero income and rejects invalid/negative inputs via Zod', () => {
    const zero = calculateFsspWithholding({
      netIncomeRub: 0,
      debtType: 'standard',
      group: 'working',
      regionCode: FEDERAL_REGION_CODE,
      dependentsCount: 0,
    });
    expect(zero.withheldWithoutPm).toBe(0);
    expect(zero.withheldWithPm).toBe(0);
    expect(zero.leftWithPm).toBe(0);
    expect(zero.scenarioCode).toBe('income_below_pm');

    expect(() =>
      calculateFsspWithholding({
        netIncomeRub: -100,
        debtType: 'standard',
        group: 'working',
        regionCode: FEDERAL_REGION_CODE,
        dependentsCount: 0,
      }),
    ).toThrow();

    expect(() =>
      calculateFsspWithholding({
        netIncomeRub: 40_000,
        debtType: 'standard',
        group: 'working',
        regionCode: FEDERAL_REGION_CODE,
        dependentsCount: 6,
      }),
    ).toThrow();

    expect(() =>
      calculateFsspWithholding({
        netIncomeRub: Number.NaN,
        debtType: 'standard',
        group: 'working',
        regionCode: FEDERAL_REGION_CODE,
        dependentsCount: 0,
      }),
    ).toThrow();
  });
});
