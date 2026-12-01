import { describe, expect, it } from 'vitest';
import { budgetStep, debtStep, evaluateQuiz, type QuizAnswers } from '../quiz';

const base: QuizAnswers = {
  totalDebtRub: 420_000,
  monthlyIncomeRub: 0,
  regionLivingWageRub: 16_000,
  dependentsCount: 0,
  mfcGround: 'none',
  qualifyingGroup: '',
  recentProcedure: 'none',
  cannotPayOnTime: 'no',
  hasSignsOfInsolvency: 'no',
  hasInsufficientAssets: 'no',
  cannotPayOtherCreditors: 'no',
  hasSoleResidence: false,
  hasMortgage: false,
  hasAutoOrSecondProperty: false,
  hasRecentAssetTransfers3y: false,
  hasNonDischargeableDebts: false,
};

describe('Калькулятор банкротства', () => {
  it('принимает суммы с пробелом и десятичной запятой, включая границу в копейках', () => {
    expect(debtStep.parse({ totalDebtRub: '500 000', mfcDebtRub: '24 999,99' })).toEqual({
      totalDebtRub: 500_000,
      mfcDebtRub: 24_999.99,
    });
    expect(debtStep.safeParse({ totalDebtRub: '1e6', mfcDebtRub: '' }).success).toBe(false);
    expect(budgetStep.safeParse({ monthlyIncomeRub: '0', regionLivingWageRub: '0', dependentsCount: '0' }).success).toBe(false);
  });

  it('аудит: при 500 000 ₽ долга и 1 млн ₽ дохода выводы не следуют только из суммы долга', () => {
    expect(evaluateQuiz({ ...base, totalDebtRub: 500_000, monthlyIncomeRub: 1_000_000 })).toMatchObject({
      courtEligible: false,
      courtFilingRequired: false,
      canRepayIn36Months: true,
      verdict: 'restructure_or_negotiate',
    });
  });

  it('аудит: при долге 149 999 ₽ добровольная подача доступна при наличии оснований', () => {
    expect(evaluateQuiz({
      ...base, totalDebtRub: 149_999, cannotPayOnTime: 'yes', hasSignsOfInsolvency: 'yes',
    })).toMatchObject({
      courtEligible: true,
      courtHasVoluntaryGround: true,
      courtFilingRequired: false,
      canRepayIn36Months: false,
    });
  });

  it('сохраняет известный вывод об обязанности при неизвестном добровольном основании', () => {
    expect(evaluateQuiz({
      ...base, totalDebtRub: 500_000, cannotPayOnTime: 'unknown',
      hasSignsOfInsolvency: 'yes', cannotPayOtherCreditors: 'yes',
    })).toMatchObject({ courtHasVoluntaryGround: null, courtFilingRequired: true, courtEligible: true });
  });

  it('различает неизвестное ограничение повторной подачи и отсутствие основания', () => {
    expect(evaluateQuiz({
      ...base, totalDebtRub: 500_000, cannotPayOtherCreditors: 'yes', recentProcedure: 'unknown',
    })).toMatchObject({ courtHasVoluntaryGround: false, courtFilingRequired: true, courtEligible: null });
  });

  it('различает ограничения на повторную подачу в МФЦ и суд', () => {
    const input: QuizAnswers = {
      ...base,
      mfcGround: 'closed',
      cannotPayOnTime: 'yes',
      hasSignsOfInsolvency: 'yes',
      recentProcedure: 'mfc_only',
    };
    expect(evaluateQuiz(input)).toMatchObject({ mfcEligible: false, courtEligible: true });
    expect(evaluateQuiz({ ...input, recentProcedure: 'both' })).toMatchObject({
      mfcEligible: false,
      courtHasVoluntaryGround: true,
      courtEligible: false,
    });
  });

  it('использует отдельную сумму для МФЦ и не считает неизвестный срок подтверждённым', () => {
    const input: QuizAnswers = {
      ...base, totalDebtRub: 24_000, mfcDebtRub: 25_000, mfcGround: 'year', qualifyingGroup: 'pension',
    };
    expect(evaluateQuiz(input)).toMatchObject({ mfcEligible: true, verdict: 'mfc_free' });
    expect(evaluateQuiz({ ...input, recentProcedure: 'unknown' }).mfcEligible).toBeNull();
    expect(evaluateQuiz({ ...input, mfcDebtRub: 24_999.99, mfcGround: 'unknown' }).mfcEligible).toBe(false);
  });
});
