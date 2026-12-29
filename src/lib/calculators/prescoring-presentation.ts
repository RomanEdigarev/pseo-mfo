import type { PrescoringBand } from './loan-prescoring';
import type { PrescoringOfferDto } from './prescoring-offers';

export const UNIVERSAL_HARD_STOP_CODES = [
  'age_under_18',
  'self_ban_active',
  'fz161_fincert',
  'active_bankruptcy',
] as const;

export const MFO_PRODUCT_STOP_CODES = [
  'no_personal_card',
  'ebs_required_mkk',
  'fz545_limit_active',
  'combined_high_risk',
] as const;

export const CARD_PRODUCT_STOP_CODES = [
  'non_rf_citizenship',
  'open_overdue_gt30',
  'fssp_arrest',
] as const;

export type ScoreTone = 'positive' | 'constructive' | 'cautious' | 'danger';

export interface ScorePresentation {
  tone: ScoreTone;
  band: PrescoringBand;
  headline: string;
  probabilityRangeLabel: string;
  subtitle: string;
  allowOffers: boolean;
}

const UNIVERSAL_STOP_SET = new Set<string>(UNIVERSAL_HARD_STOP_CODES);

export function isUniversalHardStop(code: string): boolean {
  return UNIVERSAL_STOP_SET.has(code);
}

/**
 * Единая шкала презентации уровня:
 * - Красный стоп (`danger`) и `allowOffers: false` — ТОЛЬКО при hardStops.length > 0 или score < 20.
 * - Пограничная зона `40..74` — спокойный конструктивный тон (`constructive`, без красного).
 * - Зона `20..39` — осторожный непанический тон (`cautious`).
 * - Зона `75..100` — зелёная зона (`positive`).
 */
export function resolveScorePresentation(
  score: number,
  hardStops: readonly string[],
): ScorePresentation {
  const safeScore = Math.max(0, Math.min(100, Math.round(score)));

  if (hardStops.length > 0 || safeScore < 20) {
    return {
      tone: 'danger',
      band: 'critical',
      headline: 'Высокий риск отказа — подавать заявку сейчас невыгодно',
      probabilityRangeLabel: 'менее 15%',
      subtitle:
        'Сработали жёсткие ограничения по этому продукту: подача заявок сейчас почти гарантированно приведёт к отказу. Проверьте альтернативную шкалу или шаги ниже.',
      allowOffers: false,
    };
  }

  if (safeScore >= 75) {
    return {
      tone: 'positive',
      band: 'high',
      headline: 'Высокие шансы на одобрение',
      probabilityRangeLabel: '70–85%',
      subtitle: 'Профиль соответствует типовым требованиям — ниже отобраны подходящие предложения.',
      allowOffers: true,
    };
  }

  if (safeScore >= 40) {
    return {
      tone: 'constructive',
      band: 'medium',
      headline: 'Шансы есть при правильном подборе',
      probabilityRangeLabel: '40–65%',
      subtitle:
        'Стандартная заявка может быть отклонена, но при выборе подходящего продукта и комфортной суммы вероятность заметно выше.',
      allowOffers: true,
    };
  }

  return {
    tone: 'cautious',
    band: 'low',
    headline: 'Одобрение возможно с ограничениями',
    probabilityRangeLabel: '15–35%',
    subtitle:
      'Попробуйте снизить сумму/лимит на ползунке ниже или рассмотрите рефинансирование.',
    allowOffers: true,
  };
}

export interface OfferMatchBadgeContext {
  requestedAmountOrLimitRub: number;
  citizenship: 'rf' | 'cis' | 'other';
  zeroPercentApplied?: boolean;
  isRefinanceRoute?: boolean;
}

const NO_2NDFL_RE = /(?:без\s+справк|только\s+по\s+паспорту)/iu;
const MKK_MFK_RE = /(?:мкк|мфк)/iu;

function extractGraceDays(offer: PrescoringOfferDto): number | null {
  if (offer.category !== 'credit_card') return null;
  const combined = `${offer.rateText} ${(offer.features ?? []).join(' ')}`;
  const explicit = /(\d{2,3})\s*дн(?:ей|я)/iu.exec(combined);
  if (explicit) {
    const n = Number(explicit[1]);
    if (Number.isFinite(n) && n >= 30 && n <= 365) return n;
  }
  if (offer.maxTermDays && offer.maxTermDays >= 50 && offer.maxTermDays <= 365) {
    return offer.maxTermDays;
  }
  return null;
}

/**
 * Строго фактологические бейджи соответствия из реальных свойств оффера в БД (до 3 шт.).
 * Никаких обещаний одобрения (38-ФЗ / check:firewall).
 */
export function buildOfferMatchBadges(
  offer: PrescoringOfferDto,
  context: OfferMatchBadgeContext,
): string[] {
  const badges: string[] = [];

  // 1. Amount / limit match
  if (
    context.requestedAmountOrLimitRub >= offer.minAmountRub &&
    context.requestedAmountOrLimitRub <= offer.maxAmountRub
  ) {
    badges.push(
      offer.category === 'credit_card' ? 'Подходит под лимит' : 'Подходит под сумму',
    );
  }

  // 2. No EBS biometry requirement (bank credit cards & bank loans only — never MFO/MKK)
  if (
    offer.category === 'credit_card' ||
    (offer.category === 'refinance' && !MKK_MFK_RE.test(offer.legalEntity))
  ) {
    badges.push('Без биометрии ЕБС');
  }

  // 3. 0% first loan or real grace period days from DB
  if (offer.category === 'mfo' && context.zeroPercentApplied) {
    badges.push('Первый займ 0%');
  } else if (offer.category === 'credit_card') {
    const graceDays = extractGraceDays(offer);
    if (graceDays) {
      badges.push(`Льготный период до ${graceDays} дн.`);
    }
  }

  // 4. CIS citizen support strictly from DB intentTags
  if (
    context.citizenship === 'cis' &&
    offer.intentTags?.some((t) => t === 'non_resident' || t === 'non_resident_only')
  ) {
    badges.push('Для граждан СНГ');
  }

  // 5. Refinance branch match
  if (context.isRefinanceRoute && offer.category === 'refinance') {
    badges.push('Подходит для рефинансирования');
  }

  // 6. No 2-NDFL certificate confirmed by real DB features
  const featuresText = (offer.features ?? []).join(' ');
  if (featuresText && NO_2NDFL_RE.test(featuresText)) {
    badges.push('Без справки 2-НДФЛ');
  }

  return [...new Set(badges)].slice(0, 3);
}
