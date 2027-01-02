import {
  cardPrescoringInputSchema,
  evaluateCardPrescoring,
  type CardPrescoringInput,
  type CardPrescoringResult,
  type ParsedCardPrescoringInput,
} from './card-prescoring';
import {
  evaluateLoanPrescoring,
  prescoringInputSchema,
  type ParsedPrescoringInput,
  type PrescoringInput,
  type PrescoringResult,
} from './loan-prescoring';
import {
  selectPrescoringOffers,
  type PrescoringOfferDto,
  type PrescoringSelectedOffer,
} from './prescoring-offers';
import {
  buildOfferMatchBadges,
  isUniversalHardStop,
  resolveScorePresentation,
  type ScorePresentation,
} from './prescoring-presentation';

export type DualSourcePage = 'podbor_zaima' | 'credit_card';
export type DualRecommendedProduct = 'mfo' | 'card' | 'none';

export type DualPlacementCode =
  | PrescoringSelectedOffer['placement']
  | 'podbor_dual_switch_to_card'
  | 'card_dual_switch_to_mfo'
  | 'card_prescoring_standard'
  | 'debit_fallback'
  | 'bfl_other';

export interface DualSelectedOffer {
  offer: PrescoringOfferDto;
  placement: DualPlacementCode;
  position: number;
  zeroPercentApplied: boolean;
  matchBadges: string[];
}

export interface PrescoringFallbackResult {
  heading: string;
  description: string;
  offers: DualSelectedOffer[];
}

export interface DualPrescoringEvaluation {
  sourcePage: DualSourcePage;
  mfoInput: ParsedPrescoringInput;
  cardInput: ParsedCardPrescoringInput;
  mfo: PrescoringResult;
  card: CardPrescoringResult;
  mfoPresentation: ScorePresentation;
  cardPresentation: ScorePresentation;
  universalHardStops: string[];
  recommendedProduct: DualRecommendedProduct;
  switchedToAlternative: boolean;
  bridgeBanner: string | null;
  derivedAssumptionTooltip: string;
}

export interface GreenZoneOptimization {
  foundGreen: boolean;
  targetValueRub: number;
  resultingScore: number;
  resultingPdnPct: number;
}

function roundToStep(value: number, step: number, min: number, max: number): number {
  const rounded = Math.round(value / step) * step;
  return Math.max(min, Math.min(max, rounded));
}

export function evaluateDualPrescoring(
  sourcePage: DualSourcePage,
  rawInput: PrescoringInput | CardPrescoringInput,
): DualPrescoringEvaluation {
  let mfoInput: ParsedPrescoringInput;
  let cardInput: ParsedCardPrescoringInput;
  let derivedAssumptionTooltip: string;

  if (sourcePage === 'podbor_zaima') {
    mfoInput = prescoringInputSchema.parse(rawInput);
    const derivedLimit = roundToStep(mfoInput.requestedAmountRub * 2, 5_000, 30_000, 150_000);
    cardInput = cardPrescoringInputSchema.parse({
      age18Plus: mfoInput.age18Plus,
      citizenship: mfoInput.citizenship,
      selfBan: mfoInput.selfBan,
      fz161Block: mfoInput.fz161Block,
      activeBankruptcy: mfoInput.activeBankruptcy,
      creditHistory: mfoInput.creditHistory,
      monthlyIncomeRub: mfoInput.monthlyIncomeRub,
      monthlyPaymentsRub: mfoInput.monthlyPaymentsRub,
      dormantCardLimitsRub: 0,
      requestedLimitRub: derivedLimit,
      fsspStatus: mfoInput.fsspStatus,
      activeMfoCount: mfoInput.activeMfoCount,
      employment: mfoInput.employment,
      hasGosuslugi: mfoInput.hasGosuslugi,
      hasEbs: mfoInput.hasEbs,
      referenceDate: mfoInput.referenceDate,
    });
    derivedAssumptionTooltip = `Оценка для банковской карты с лимитом от ${derivedLimit.toLocaleString('ru-RU')} ₽ (без учёта неиспользуемых лимитов на полке).`;
  } else {
    cardInput = cardPrescoringInputSchema.parse(rawInput);
    const derivedAmount = roundToStep(cardInput.requestedLimitRub * 0.3, 1_000, 5_000, 30_000);
    mfoInput = prescoringInputSchema.parse({
      age18Plus: cardInput.age18Plus,
      citizenship: cardInput.citizenship,
      selfBan: cardInput.selfBan,
      fz161Block: cardInput.fz161Block,
      activeBankruptcy: cardInput.activeBankruptcy,
      hasEbs: cardInput.hasEbs,
      fz545LimitHit: false,
      creditHistory: cardInput.creditHistory,
      monthlyIncomeRub: cardInput.monthlyIncomeRub,
      monthlyPaymentsRub: cardInput.monthlyPaymentsRub,
      requestedAmountRub: derivedAmount,
      termDays: 14,
      fsspStatus: cardInput.fsspStatus,
      activeMfoCount: cardInput.activeMfoCount,
      employment: cardInput.employment,
      hasGosuslugi: cardInput.hasGosuslugi,
      hasPersonalCard: true,
      referenceDate: cardInput.referenceDate,
    });
    derivedAssumptionTooltip = `Оценка для онлайн-МФО на сумму ${derivedAmount.toLocaleString('ru-RU')} ₽ сроком 14 дней.`;
  }

  const mfo = evaluateLoanPrescoring(mfoInput);
  const card = evaluateCardPrescoring(cardInput);

  const mfoStopCodes = mfo.stopFactors.map((s) => s.code);
  const cardStopCodes = card.stopFactors.map((s) => s.code);
  const universalHardStops = [...new Set([...mfoStopCodes, ...cardStopCodes])].filter(
    isUniversalHardStop,
  );

  // Additional citizenship='other' blocks MFO offers too (cap=20, very narrow availability)
  const mfoPresentationRaw = resolveScorePresentation(mfo.finalScore, mfoStopCodes);
  const mfoPresentation: ScorePresentation =
    mfoInput.citizenship === 'other'
      ? { ...mfoPresentationRaw, tone: 'danger', band: 'critical', allowOffers: false }
      : mfoPresentationRaw;

  const cardPresentation = resolveScorePresentation(card.finalScore, cardStopCodes);

  let recommendedProduct: DualRecommendedProduct = 'none';
  let switchedToAlternative = false;
  let bridgeBanner: string | null = null;

  if (
    universalHardStops.length > 0 ||
    (!mfoPresentation.allowOffers && !cardPresentation.allowOffers)
  ) {
    recommendedProduct = 'none';
  } else if (sourcePage === 'podbor_zaima') {
    const mfoWeakOrBlocked =
      !mfoPresentation.allowOffers ||
      mfo.finalScore < 40 ||
      mfoStopCodes.includes('ebs_required_mkk') ||
      mfoStopCodes.includes('fz545_limit_active');

    if (mfoWeakOrBlocked && cardPresentation.allowOffers && card.finalScore >= 50) {
      recommendedProduct = 'card';
      switchedToAlternative = true;
      bridgeBanner =
        'Для онлайн-МФО сейчас высокий риск отказа, зато по банковским кредитным картам шансы значительно выше — ниже подобраны подходящие карты.';
    } else if (mfoPresentation.allowOffers) {
      recommendedProduct = 'mfo';
    } else if (cardPresentation.allowOffers) {
      recommendedProduct = 'card';
      switchedToAlternative = true;
      bridgeBanner =
        'По онлайн-МФО сработали ограничения — переключили подборку на банковские кредитные карты.';
    } else {
      recommendedProduct = 'none';
    }
  } else {
    // sourcePage === 'credit_card'
    const cardWeakOrBlocked = !cardPresentation.allowOffers || card.finalScore < 40;
    if (cardWeakOrBlocked && mfoPresentation.allowOffers && mfo.finalScore >= 40) {
      recommendedProduct = 'mfo';
      switchedToAlternative = true;
      bridgeBanner =
        cardInput.citizenship === 'cis'
          ? 'Российские банковские карты требуют гражданства РФ, зато по специализированным МФО для граждан СНГ шансы сохраняются.'
          : 'По банковским картам сейчас сработали ограничения — ниже доступны подходящие предложения онлайн-МФО.';
    } else if (cardPresentation.allowOffers) {
      recommendedProduct = 'card';
    } else if (mfoPresentation.allowOffers) {
      recommendedProduct = 'mfo';
      switchedToAlternative = true;
      bridgeBanner =
        'По банковским картам высокий риск отказа — вы можете посмотреть доступные варианты МФО.';
    } else {
      recommendedProduct = 'none';
    }
  }

  return {
    sourcePage,
    mfoInput,
    cardInput,
    mfo,
    card,
    mfoPresentation,
    cardPresentation,
    universalHardStops,
    recommendedProduct,
    switchedToAlternative,
    bridgeBanner,
    derivedAssumptionTooltip,
  };
}

export function selectDualPrescoringOffers(
  catalog: readonly PrescoringOfferDto[],
  evaluation: DualPrescoringEvaluation,
  selectedTab: 'mfo' | 'card' = evaluation.recommendedProduct === 'card' ? 'card' : 'mfo',
): DualSelectedOffer[] {
  if (evaluation.universalHardStops.length > 0 || evaluation.recommendedProduct === 'none') {
    return [];
  }

  const isPodbor = evaluation.sourcePage === 'podbor_zaima';

  if (selectedTab === 'card') {
    if (!evaluation.cardPresentation.allowOffers) return [];

    const placement: DualPlacementCode = isPodbor
      ? 'podbor_dual_switch_to_card'
      : 'card_prescoring_standard';

    const creditCards = catalog
      .filter(
        (o) =>
          o.isActive &&
          o.category === 'credit_card' &&
          Boolean(o.officialTermsUrl) &&
          Boolean(o.legalEntity) &&
          Boolean(o.inn) &&
          Boolean(o.erid),
      )
      .sort((a, b) => {
        const aFits =
          evaluation.cardInput.requestedLimitRub >= a.minAmountRub &&
          evaluation.cardInput.requestedLimitRub <= a.maxAmountRub;
        const bFits =
          evaluation.cardInput.requestedLimitRub >= b.minAmountRub &&
          evaluation.cardInput.requestedLimitRub <= b.maxAmountRub;
        const rankDiff = (b.bayesianRankScore ?? 0) - (a.bayesianRankScore ?? 0);
        return (
          Number(bFits) - Number(aFits) ||
          (Math.abs(rankDiff) > 1e-6 ? rankDiff : 0) ||
          b.priorityWeight - a.priorityWeight ||
          b.epcRub - a.epcRub ||
          a.id - b.id
        );
      })
      .slice(0, 3);

    return creditCards.map((offer, idx) => ({
      offer,
      placement,
      position: idx + 1,
      zeroPercentApplied: false,
      matchBadges: buildOfferMatchBadges(offer, {
        requestedAmountOrLimitRub: evaluation.cardInput.requestedLimitRub,
        citizenship: evaluation.cardInput.citizenship,
      }),
    }));
  }

  // selectedTab === 'mfo'
  if (!evaluation.mfoPresentation.allowOffers) {
    // Allow special bank refinance / credit_cards_no_ebs routes from MFO selector only when NOT blocked by universal stops
    if (
      evaluation.mfo.recommendedRoute === 'refinance_and_545fz' &&
      !evaluation.mfo.offersBlockedByHardStop
    ) {
      const refiPicked = selectPrescoringOffers(catalog, evaluation.mfoInput, evaluation.mfo);
      return refiPicked.map((item) => ({
        ...item,
        matchBadges: buildOfferMatchBadges(item.offer, {
          requestedAmountOrLimitRub: evaluation.mfoInput.requestedAmountRub,
          citizenship: evaluation.mfoInput.citizenship,
          zeroPercentApplied: item.zeroPercentApplied,
          isRefinanceRoute: true,
        }),
      }));
    }
    return [];
  }

  const basePicked = selectPrescoringOffers(catalog, evaluation.mfoInput, evaluation.mfo);
  const overridePlacement: DualPlacementCode | null = !isPodbor ? 'card_dual_switch_to_mfo' : null;

  // When both tabs («Показать МФО» / «Показать кредитные карты») are active and route is mfo_and_cards,
  // keep the MFO tab cleanly focused on 2–3 MFO offers so cards live exclusively in the card tab.
  if (
    evaluation.mfo.recommendedRoute === 'mfo_and_cards' &&
    evaluation.cardPresentation.allowOffers
  ) {
    const pureMfos = catalog
      .filter(
        (o) =>
          o.isActive &&
          o.category === 'mfo' &&
          !o.intentTags?.includes('non_resident_only') &&
          !o.intentTags?.includes('installment_il') &&
          Boolean(o.officialTermsUrl) &&
          Boolean(o.legalEntity) &&
          Boolean(o.inn) &&
          Boolean(o.erid),
      )
      .sort((a, b) => {
        const aFits =
          evaluation.mfoInput.requestedAmountRub >= a.minAmountRub &&
          evaluation.mfoInput.requestedAmountRub <= a.maxAmountRub &&
          evaluation.mfoInput.termDays >= (a.minTermDays ?? 1) &&
          evaluation.mfoInput.termDays <= (a.maxTermDays ?? 365);
        const bFits =
          evaluation.mfoInput.requestedAmountRub >= b.minAmountRub &&
          evaluation.mfoInput.requestedAmountRub <= b.maxAmountRub &&
          evaluation.mfoInput.termDays >= (b.minTermDays ?? 1) &&
          evaluation.mfoInput.termDays <= (b.maxTermDays ?? 365);
        const zDiff = Number(Boolean(b.isZeroPercentFirstLoan)) - Number(Boolean(a.isZeroPercentFirstLoan));
        return (
          Number(bFits) - Number(aFits) ||
          zDiff ||
          b.priorityWeight - a.priorityWeight ||
          b.epcRub - a.epcRub ||
          a.id - b.id
        );
      })
      .slice(0, 3);

    if (pureMfos.length >= 2) {
      return pureMfos.map((offer, idx) => {
        const zeroPercentApplied = Boolean(
          offer.isZeroPercentFirstLoan || offer.intentTags?.includes('zero_pct'),
        );
        return {
          offer,
          placement: overridePlacement ?? 'podbor_prescoring_mfo_and_cards',
          position: idx + 1,
          zeroPercentApplied,
          matchBadges: buildOfferMatchBadges(offer, {
            requestedAmountOrLimitRub: evaluation.mfoInput.requestedAmountRub,
            citizenship: evaluation.mfoInput.citizenship,
            zeroPercentApplied,
          }),
        };
      });
    }
  }

  return basePicked.map((item) => ({
    ...item,
    placement: overridePlacement ?? item.placement,
    matchBadges: buildOfferMatchBadges(item.offer, {
      requestedAmountOrLimitRub: evaluation.mfoInput.requestedAmountRub,
      citizenship: evaluation.mfoInput.citizenship,
      zeroPercentApplied: item.zeroPercentApplied,
      isRefinanceRoute: evaluation.mfo.recommendedRoute === 'refinance_and_545fz',
    }),
  }));
}

function sortFallbackCandidates(
  a: PrescoringOfferDto,
  b: PrescoringOfferDto,
): number {
  const rankDiff = (b.bayesianRankScore ?? 0) - (a.bayesianRankScore ?? 0);
  if (Math.abs(rankDiff) > 1e-6) return rankDiff;
  return b.priorityWeight - a.priorityWeight || b.epcRub - a.epcRub || a.id - b.id;
}

/**
 * Монетизация отказников прескоринга некредитными продуктами (строго без кредитов/МФО):
 * - Активируется, когда кредитные продукты (МФО и кредитные карты) заблокированы или не рекомендованы
 *   (`recommendedProduct === 'none'`), при возрасте 18+.
 * - При долговой нагрузке / ФССП / просрочках приоритизирует активные услуги БФЛ (`bfl_other`).
 * - Для всех (кроме блокировки 161-ФЗ) предлагает дебетовые карты (`debit_fallback`),
 *   на которые не распространяются самозапрет на кредиты (31-ФЗ), ПДН и биометрия ЕБС МКК.
 */
export function selectPrescoringFallbackOffers(
  catalog: readonly PrescoringOfferDto[],
  evaluation: DualPrescoringEvaluation,
): PrescoringFallbackResult | null {
  if (evaluation.recommendedProduct !== 'none' || !evaluation.mfoInput.age18Plus) {
    return null;
  }

  const hasDebtStress =
    evaluation.mfoInput.activeBankruptcy ||
    evaluation.mfoInput.fsspStatus !== 'none' ||
    evaluation.mfoInput.creditHistory === 'open_gt30' ||
    evaluation.mfoInput.creditHistory === 'open_lt30';

  const bflOffers = hasDebtStress
    ? catalog
        .filter(
          (o) =>
            o.isActive &&
            o.category === 'bfl' &&
            Boolean(o.legalEntity) &&
            Boolean(o.inn) &&
            Boolean(o.erid),
        )
        .sort(sortFallbackCandidates)
    : [];

  const debitOffers = !evaluation.mfoInput.fz161Block
    ? catalog
        .filter(
          (o) =>
            o.isActive &&
            o.category === 'debit_card' &&
            Boolean(o.officialTermsUrl) &&
            Boolean(o.legalEntity) &&
            Boolean(o.inn) &&
            Boolean(o.erid),
        )
        .sort(sortFallbackCandidates)
    : [];

  const combined = [...bflOffers.slice(0, 2), ...debitOffers.slice(0, 3)].slice(0, 3);
  if (combined.length === 0) return null;

  const hasBfl = combined.some((o) => o.category === 'bfl');
  const hasDebit = combined.some((o) => o.category === 'debit_card');

  const heading = hasBfl && hasDebit
    ? 'Некредитные решения: правовая помощь по долгам и дебетовые карты'
    : hasBfl
      ? 'Правовые решения при высокой долговой нагрузке'
      : 'Доступно без кредитной проверки: бесплатные дебетовые карты';

  const description = evaluation.mfoInput.selfBan
    ? 'Самозапрет по 31-ФЗ ограничивает только кредиты и займы — дебетовые карты с кэшбэком и бесплатным обслуживанием оформляются без ограничений и без запросов в БКИ.'
    : hasBfl
      ? 'Вместо новых кредитных заявок рассмотрите законные программы урегулирования долгов и повседневные дебетовые карты без долговой нагрузки.'
      : 'На дебетовые карты не влияют ПДН, биометрия ЕБС МКК и кредитная история — оформление происходит без запроса в БКИ.';

  return {
    heading,
    description,
    offers: combined.map((offer, idx) => ({
      offer,
      placement: offer.category === 'bfl' ? 'bfl_other' : 'debit_fallback',
      position: idx + 1,
      zeroPercentApplied: false,
      matchBadges:
        offer.category === 'debit_card'
          ? ['Без запросов в БКИ', 'Не зависит от 31-ФЗ и ЕБС']
          : ['Правовое решение по долгам'],
    })),
  };
}

/**
 * Автоподбор максимальной суммы займа (1 000..50 000 ₽, шаг 1 000 ₽),
 * при которой профиль переходит в зелёную зону (>= 75) или хотя бы ПДН < 50%.
 */
export function findOptimalMfoAmountForGreenZone(
  input: ParsedPrescoringInput,
  referenceDate: string,
): GreenZoneOptimization | null {
  const baseEval = evaluateLoanPrescoring({ ...input, referenceDate });
  if (baseEval.offersBlockedByHardStop || baseEval.cap < 40) return null;

  let bestGreen: GreenZoneOptimization | null = null;
  let bestLowPdn: GreenZoneOptimization | null = null;

  for (let amount = 50_000; amount >= 1_000; amount -= 1_000) {
    const res = evaluateLoanPrescoring({
      ...input,
      requestedAmountRub: amount,
      referenceDate,
    });
    if (res.finalScore >= 75) {
      bestGreen = {
        foundGreen: true,
        targetValueRub: amount,
        resultingScore: res.finalScore,
        resultingPdnPct: res.pdnPct,
      };
      break; // Highest amount reaching green zone!
    }
    if (
      res.pdnPct < 50 &&
      (!bestLowPdn || res.finalScore > bestLowPdn.resultingScore)
    ) {
      bestLowPdn = {
        foundGreen: false,
        targetValueRub: amount,
        resultingScore: res.finalScore,
        resultingPdnPct: res.pdnPct,
      };
    }
  }

  return bestGreen ?? bestLowPdn;
}

/**
 * Автоподбор максимального комфортного лимита кредитной карты (15 000..500 000 ₽, шаг 5 000 ₽),
 * при котором профиль попадает в зелёную зону (>= 75) или снижает ПДН < 50%.
 */
export function findOptimalCardLimitForGreenZone(
  input: ParsedCardPrescoringInput,
  closeDormantCards = false,
): GreenZoneOptimization | null {
  const effectiveInput: ParsedCardPrescoringInput = closeDormantCards
    ? { ...input, dormantCardLimitsRub: 0 }
    : input;

  const baseEval = evaluateCardPrescoring(effectiveInput);
  if (baseEval.stopFactors.length > 0) return null;

  let bestGreen: GreenZoneOptimization | null = null;
  let bestLowPdn: GreenZoneOptimization | null = null;

  for (let limit = 500_000; limit >= 15_000; limit -= 5_000) {
    const res = evaluateCardPrescoring({
      ...effectiveInput,
      requestedLimitRub: limit,
    });
    if (res.finalScore >= 75) {
      bestGreen = {
        foundGreen: true,
        targetValueRub: limit,
        resultingScore: res.finalScore,
        resultingPdnPct: res.pdnPct,
      };
      break;
    }
    if (
      res.pdnPct < 50 &&
      (!bestLowPdn || res.finalScore > bestLowPdn.resultingScore)
    ) {
      bestLowPdn = {
        foundGreen: false,
        targetValueRub: limit,
        resultingScore: res.finalScore,
        resultingPdnPct: res.pdnPct,
      };
    }
  }

  return bestGreen ?? bestLowPdn;
}
