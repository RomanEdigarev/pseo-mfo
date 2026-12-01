import { describe, expect, it } from 'vitest';
import { assessBflEligibility, type BflInput, type CourtFilingFacts, type MfcFacts } from '../bfl-rules';

const noMfcGround: MfcFacts = {
  enforcementClosedUnderArticle46: false,
  hasLaterOpenMonetaryEnforcement: false,
  qualifyingPensionIsMainIncome: false,
  participatesOrParticipatedInSvo: false,
  receivesChildBenefit: false,
  hasSeizableAssets: false,
  completedYearsSincePreviousProcedure: null,
};

const noCourtGround: CourtFilingFacts = {
  cannotFulfillObligationsOnTime: false,
  hasSignsOfInsolvency: false,
  hasInsufficientAssets: false,
  payingSomeCreditorsPreventsPayingOthers: false,
  isSelfFilingBarredByPriorBankruptcy: false,
};

const insolvent: CourtFilingFacts = {
  ...noCourtGround,
  cannotFulfillObligationsOnTime: true,
  hasSignsOfInsolvency: true,
};

const base: BflInput = {
  totalDebtRub: 420_000,
  monthlyIncomeRub: 0,
  regionLivingWageRub: 16_000,
  dependentsCount: 0,
  mfcFacts: noMfcGround,
  hasSoleResidence: false,
  hasMortgage: false,
  hasAutoOrSecondProperty: false,
  hasRecentAssetTransfers3y: false,
  hasNonDischargeableDebts: false,
};

const documentAtOneYear = {
  completedYearsSinceIssue: 1,
  presentedForEnforcement: true,
  fullySatisfied: false,
};

describe('МФЦ, ст. 223.2 127-ФЗ', () => {
  it.each([
    [24_999.99, false], [25_000, true], [25_000.01, true],
    [999_999.99, true], [1_000_000, true], [1_000_000.01, false],
  ])('при долге %s ₽ доступность МФЦ = %s', (totalDebtRub, eligible) => {
    const result = assessBflEligibility({
      ...base,
      totalDebtRub,
      mfcFacts: { ...noMfcGround, enforcementClosedUnderArticle46: true },
    });
    expect(result.mfcEligible).toBe(eligible);
    expect(result.mfcMissingReasons).toHaveLength(eligible ? 0 : 1);
  });

  it('использует сумму, рассчитанную отдельно для МФЦ', () => {
    const input = { ...base, totalDebtRub: 24_000, mfcFacts: { ...noMfcGround, enforcementClosedUnderArticle46: true } };
    expect(assessBflEligibility(input).mfcEligible).toBe(false);
    expect(assessBflEligibility({ ...input, mfcDebtRub: 25_000 }).mfcEligible).toBe(true);
  });

  it('учитывает открытые денежные производства, возбужденные после возврата документа', () => {
    const mfcFacts = { ...noMfcGround, enforcementClosedUnderArticle46: true };
    expect(assessBflEligibility({ ...base, mfcFacts }).mfcEligible).toBe(true);
    expect(assessBflEligibility({
      ...base, mfcFacts: { ...mfcFacts, hasLaterOpenMonetaryEnforcement: true },
    }).mfcEligible).toBe(false);
  });

  it.each([
    'qualifyingPensionIsMainIncome', 'receivesChildBenefit', 'participatesOrParticipatedInSvo',
  ] satisfies Array<keyof MfcFacts>)('проверяет основание %s с полным годом и отсутствием взыскиваемого имущества', (ground) => {
    const mfcFacts = { ...noMfcGround, [ground]: true, enforcementDocument: documentAtOneYear };
    const result = assessBflEligibility({ ...base, hasSoleResidence: true, mfcFacts });
    expect(result).toMatchObject({
      mfcEligible: true, verdict: 'mfc_free', calcSegment: 'mfc_eligible',
      estimatedDurationMonths: { min: 6, max: 6 },
    });
    expect(result.riskFlags.map(({ code }) => code)).toEqual(['SOLE_RESIDENCE_PROTECTED']);

    expect(assessBflEligibility({
      ...base, mfcFacts: { ...mfcFacts, enforcementDocument: { ...documentAtOneYear, completedYearsSinceIssue: 0 } },
    }).mfcEligible).toBe(false);
    expect(assessBflEligibility({
      ...base, mfcFacts: { ...mfcFacts, hasSeizableAssets: true },
    }).mfcEligible).toBe(false);
  });

  it.each([
    { presentedForEnforcement: false, fullySatisfied: false },
    { presentedForEnforcement: true, fullySatisfied: true },
  ])('отклоняет неподходящий исполнительный документ %o', (document) => {
    expect(assessBflEligibility({
      ...base,
      mfcFacts: {
        ...noMfcGround,
        qualifyingPensionIsMainIncome: true,
        enforcementDocument: { completedYearsSinceIssue: 7, ...document },
      },
    }).mfcEligible).toBe(false);
  });

  it('принимает предъявленный и не исполненный полностью документ с семи полных лет', () => {
    const mfcFacts = { ...noMfcGround, hasSeizableAssets: true };
    const input = { ...base, hasAutoOrSecondProperty: true };
    expect(assessBflEligibility({
      ...input, mfcFacts: { ...mfcFacts, enforcementDocument: { ...documentAtOneYear, completedYearsSinceIssue: 6 } },
    }).mfcEligible).toBe(false);
    const result = assessBflEligibility({
      ...input, mfcFacts: { ...mfcFacts, enforcementDocument: { ...documentAtOneYear, completedYearsSinceIssue: 7 } },
    });
    expect(result.mfcEligible).toBe(true);
    expect(result.riskFlags.map(({ code }) => code)).toContain('PROPERTY_REALIZATION');
  });

  it.each([[4, false], [5, true], [null, true]])('проверяет пятилетний срок повторной подачи (%s)', (years, eligible) => {
    expect(assessBflEligibility({
      ...base,
      mfcFacts: {
        ...noMfcGround, enforcementClosedUnderArticle46: true, completedYearsSincePreviousProcedure: years,
      },
    }).mfcEligible).toBe(eligible);
  });
});

describe('Самостоятельная подача в суд, ст. 213.4 127-ФЗ', () => {
  it('аудит: 500 000 ₽ и доход 1 млн ₽ сами по себе не дают оснований и обязанности', () => {
    const result = assessBflEligibility({
      ...base, totalDebtRub: 500_000, monthlyIncomeRub: 1_000_000, courtFacts: noCourtGround,
    });
    expect(result).toMatchObject({
      courtEligible: false, courtHasVoluntaryGround: false, courtFilingRequired: false,
      canRepayIn36Months: true, verdict: 'restructure_or_negotiate',
    });
  });

  it('аудит: должник с долгом 149 999 ₽ и признаками неплатёжеспособности вправе подать заявление', () => {
    const result = assessBflEligibility({ ...base, totalDebtRub: 149_999, courtFacts: insolvent });
    expect(result).toMatchObject({
      courtEligible: true, courtHasVoluntaryGround: true, courtFilingRequired: false,
      canRepayIn36Months: false, verdict: 'court_possible_low_margin',
    });
  });

  it.each([
    [false, true, true, false],
    [true, false, false, false],
    [true, true, false, true],
    [true, false, true, true],
  ])('не может платить в срок %s, неплатёжеспособность %s, недостаточность имущества %s', (cannotPay, insolvent, insufficient, eligible) => {
    const result = assessBflEligibility({
      ...base,
      courtFacts: {
        ...noCourtGround,
        cannotFulfillObligationsOnTime: cannotPay,
        hasSignsOfInsolvency: insolvent,
        hasInsufficientAssets: insufficient,
      },
    });
    expect(result.courtHasVoluntaryGround).toBe(eligible);
  });

  it('не выводит право из отсутствия дохода при неизвестных юридических фактах', () => {
    expect(assessBflEligibility({ ...base, totalDebtRub: 500_000 })).toMatchObject({
      courtEligible: null, courtHasVoluntaryGround: null, courtFilingRequired: null,
      canRepayIn36Months: false,
    });
  });

  it.each([
    [499_999.99, true, false], [500_000, false, false],
    [500_000, true, true], [500_000.01, true, true],
  ])('обязанность при %s ₽ и невозможности платить остальным %s: %s', (totalDebtRub, preventsPayingOthers, required) => {
    const result = assessBflEligibility({
      ...base,
      totalDebtRub,
      courtFacts: { ...noCourtGround, payingSomeCreditorsPreventsPayingOthers: preventsPayingOthers },
    });
    expect(result).toMatchObject({
      courtFilingRequired: required, courtHasVoluntaryGround: false, courtEligible: required,
    });
  });

  it('учитывает ограничение на возбуждение дела по повторному заявлению должника', () => {
    expect(assessBflEligibility({
      ...base, courtFacts: { ...insolvent, isSelfFilingBarredByPriorBankruptcy: true },
    })).toMatchObject({ courtHasVoluntaryGround: true, courtEligible: false });
  });

  it('при нулевом долге не выводит право на обращение', () => {
    expect(assessBflEligibility({ ...base, totalDebtRub: 0, courtFacts: insolvent })).toMatchObject({
      courtEligible: false, courtFilingRequired: false,
    });
  });
});

describe('Бюджет и имущественные риски', () => {
  it.each([
    [299_999.99, 'court_possible_low_margin'],
    [300_000, 'court_recommended'],
  ])('применяет ориентир %s ₽ только к экономическому вердикту', (totalDebtRub, verdict) => {
    expect(assessBflEligibility({ ...base, totalDebtRub, courtFacts: insolvent })).toMatchObject({
      courtEligible: true, verdict,
    });
  });

  it.each([[25_999.99, false], [26_000, true], [26_000.01, true]])('проверяет бюджет на 36 месяцев при доходе %s ₽', (monthlyIncomeRub, canRepayIn36Months) => {
    expect(assessBflEligibility({ ...base, monthlyIncomeRub, totalDebtRub: 360_000, courtFacts: insolvent })).toMatchObject({
      courtEligible: true, canRepayIn36Months,
      verdict: canRepayIn36Months ? 'court_possible_low_margin' : 'court_recommended',
    });
  });

  it('показывает расходы на одну процедуру и имущественные риски', () => {
    const result = assessBflEligibility({
      ...base, totalDebtRub: 1_350_000, monthlyIncomeRub: 55_000, regionLivingWageRub: 17_500,
      dependentsCount: 1, courtFacts: insolvent, hasSoleResidence: true, hasMortgage: true,
      hasAutoOrSecondProperty: true, hasRecentAssetTransfers3y: true, hasNonDischargeableDebts: true,
    });
    expect(result).toMatchObject({
      mfcEligible: false, courtEligible: true, verdict: 'court_possible_low_margin',
      protectedMonthlyIncomeRub: 35_000,
      estimatedCourtMandatoryCostsRub: {
        stateDutyRub: 0, financialManagerDepositRub: 25_000,
        publicationsAndMailMinRub: 15_000, publicationsAndMailMaxRub: 22_000,
        totalMandatoryMinRub: 40_000, totalMandatoryMaxRub: 47_000,
      },
    });
    expect(result.riskFlags.map(({ code }) => code)).toEqual([
      'MORTGAGE_PLEDGE', 'PROPERTY_REALIZATION', 'TRANSACTIONS_CHALLENGE_3Y', 'NON_DISCHARGEABLE',
    ]);
  });
});
