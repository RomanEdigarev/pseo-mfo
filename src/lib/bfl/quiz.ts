import { z } from 'zod';
import { assessBflEligibility, type BflInput } from '../finance/bfl-rules';
import { rubInput as money } from '../form-values';

export const debtStep = z.object({
  totalDebtRub: money,
  mfcDebtRub: z.union([z.literal('').transform(() => undefined), money]),
});

export const budgetStep = z.object({
  monthlyIncomeRub: money,
  regionLivingWageRub: money.pipe(z.number().positive()),
  dependentsCount: z.string().regex(/^[0-9]+$/).transform(Number).pipe(z.number().max(999)),
});

const answer = z.enum(['yes', 'no', 'unknown']);
export type Answer = z.infer<typeof answer>;

export const mfcStep = z.object({
  mfcGround: z.enum(['closed', 'year', 'seven', 'none', 'unknown']),
  qualifyingGroup: z.enum(['pension', 'svo', 'benefit', '']),
  recentProcedure: z.enum(['both', 'mfc_only', 'none', 'unknown']),
}).refine(({ mfcGround, qualifyingGroup }) => mfcGround !== 'year' || qualifyingGroup !== '');

export const courtStep = z.object({
  cannotPayOnTime: answer,
  hasSignsOfInsolvency: answer,
  hasInsufficientAssets: answer,
  cannotPayOtherCreditors: answer,
});

type PropertyAnswers = Pick<BflInput,
  'hasSoleResidence' | 'hasMortgage' | 'hasAutoOrSecondProperty' |
  'hasRecentAssetTransfers3y' | 'hasNonDischargeableDebts'>;

export type QuizAnswers = z.output<typeof debtStep> & z.output<typeof budgetStep> &
  z.output<typeof mfcStep> & z.output<typeof courtStep> & PropertyAnswers;

export function evaluateQuiz(answers: QuizAnswers) {
  // Evaluate both bounds using the same rules so an unknown answer only affects conclusions that depend on it.
  function assess(assumeGrounds: boolean) {
    const affirmed = (value: Answer, whenUnknown: boolean) =>
      value === 'yes' || (value === 'unknown' && whenUnknown);
    const oneYear = answers.mfcGround === 'year';
    const sevenYears = answers.mfcGround === 'seven';
    const recentProcedure = answers.recentProcedure;
    const assumeRestriction = recentProcedure === 'unknown' && !assumeGrounds;

    return assessBflEligibility({
      ...answers,
      mfcFacts: {
        enforcementClosedUnderArticle46: answers.mfcGround === 'closed' ||
          (answers.mfcGround === 'unknown' && assumeGrounds),
        hasLaterOpenMonetaryEnforcement: false,
        qualifyingPensionIsMainIncome: oneYear && answers.qualifyingGroup === 'pension',
        participatesOrParticipatedInSvo: oneYear && answers.qualifyingGroup === 'svo',
        receivesChildBenefit: oneYear && answers.qualifyingGroup === 'benefit',
        hasSeizableAssets: false, // The one-year choice expressly requires the absence of such assets.
        enforcementDocument: oneYear || sevenYears
          ? { completedYearsSinceIssue: oneYear ? 1 : 7, presentedForEnforcement: true, fullySatisfied: false }
          : undefined,
        completedYearsSincePreviousProcedure: recentProcedure === 'both' || recentProcedure === 'mfc_only' || assumeRestriction
          ? 0
          : null,
      },
      courtFacts: {
        cannotFulfillObligationsOnTime: affirmed(answers.cannotPayOnTime, assumeGrounds),
        hasSignsOfInsolvency: affirmed(answers.hasSignsOfInsolvency, assumeGrounds),
        hasInsufficientAssets: affirmed(answers.hasInsufficientAssets, assumeGrounds),
        payingSomeCreditorsPreventsPayingOthers: affirmed(answers.cannotPayOtherCreditors, assumeGrounds),
        isSelfFilingBarredByPriorBankruptcy: recentProcedure === 'both' || assumeRestriction,
      },
    });
  }

  const confirmed = assess(false);
  const possible = assess(true);
  const known = (lower: boolean | null, upper: boolean | null) => lower === upper ? lower : null;
  return {
    ...confirmed,
    mfcEligible: known(confirmed.mfcEligible, possible.mfcEligible),
    mfcMissingReasons: possible.mfcMissingReasons,
    courtEligible: known(confirmed.courtEligible, possible.courtEligible),
    courtHasVoluntaryGround: known(confirmed.courtHasVoluntaryGround, possible.courtHasVoluntaryGround),
    courtFilingRequired: known(confirmed.courtFilingRequired, possible.courtFilingRequired),
  };
}

export type QuizResult = ReturnType<typeof evaluateQuiz>;
