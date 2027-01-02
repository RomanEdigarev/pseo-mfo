import { z } from 'zod';
import type { PublicOffer } from '@/lib/offer-publication';

export const CLICKED_OFFERS_STORAGE_KEY = 'opora_clicked_offers';
export const DISMISSED_BAR_STORAGE_KEY = 'opora_offer_bar_dismissed';
export const CLICKED_OFFERS_SYNC_EVENT = 'opora:clicked-offers-changed';

const offerIdsSchema = z.array(z.number().int().positive());

const rubFormat = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const intRubFormat = new Intl.NumberFormat('ru-RU');

export interface MulticlickCandidate {
  offer: Pick<
    PublicOffer,
    'id' | 'category' | 'title' | 'legalEntity' | 'erid' | 'maxAmountRub'
  > & {
    slug?: string;
  };
  position: number;
  zeroPercentApplied?: boolean;
  repaymentAmountRub?: number | null;
}

/**
 * Выбирает следующие `limit` некликнутых предложений из витрины,
 * сохраняя порядок показа и исключая дубли по `offer.id`.
 * Не требует наличия `repaymentAmountRub` — работает на всех витринах.
 */
export function pickNextMulticlickOffers<T extends MulticlickCandidate>(
  candidates: readonly T[],
  clickedOfferIds: readonly number[],
  limit = 2,
): T[] {
  if (limit <= 0 || candidates.length === 0) return [];

  const clickedSet = new Set(clickedOfferIds);
  const seen = new Set<number>();
  const picked: T[] = [];

  for (const candidate of candidates) {
    const id = candidate.offer.id;
    if (clickedSet.has(id) || seen.has(id)) continue;
    seen.add(id);
    picked.push(candidate);
    if (picked.length >= limit) break;
  }

  return picked;
}

/**
 * Форматирует компактный текст CTA-кнопки в `PostClickMulticlickBar`.
 */
export function formatMulticlickCtaLabel(
  candidate: MulticlickCandidate,
  compact = false,
): string {
  if (
    candidate.repaymentAmountRub != null &&
    Number.isFinite(candidate.repaymentAmountRub) &&
    candidate.repaymentAmountRub > 0
  ) {
    return `Забрать ${rubFormat.format(candidate.repaymentAmountRub)} →`;
  }

  if (candidate.offer.category === 'credit_card' || candidate.offer.category === 'debit_card') {
    return compact ? 'Оформить →' : 'Оформить карту →';
  }

  if (candidate.offer.category === 'refinance') {
    return compact ? 'Условия →' : 'Перейти к условиям →';
  }

  if (candidate.offer.maxAmountRub > 0 && !compact) {
    return `До ${intRubFormat.format(candidate.offer.maxAmountRub)} ₽ →`;
  }

  return 'Подать заявку →';
}

/**
 * Заголовок панели мультиклика с учётом возврата на вкладку и типа продуктов.
 * Без вводящих в заблуждение обещаний (38-ФЗ / FactGuard).
 */
export function getMulticlickHeading(
  candidates: readonly MulticlickCandidate[],
  returnedFromTab: boolean,
): string {
  const allMfo =
    candidates.length > 0 &&
    candidates.every((candidate) => candidate.offer.category === 'mfo');

  if (returnedFromTab) {
    return allMfo
      ? 'Вернулись с анкеты? Подайте ещё 1–2 заявки в МФО из реестра ЦБ'
      : 'Вернулись с анкеты? Сравните ещё 1–2 проверенных предложения';
  }

  return allMfo
    ? 'Повысьте шанс одобрения — выберите ещё 1–2 МФО из реестра ЦБ'
    : 'Повысьте шанс одобрения — выберите ещё 1–2 предложения';
}

export function readClickedOfferIds(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CLICKED_OFFERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = offerIdsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function recordClickedOfferId(
  offerId: number,
  currentIds: readonly number[] = [],
): number[] {
  const merged = [...new Set([...currentIds, ...readClickedOfferIds(), offerId])].filter(
    (id) => Number.isInteger(id) && id > 0,
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CLICKED_OFFERS_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent(CLICKED_OFFERS_SYNC_EVENT));
    } catch {
      // Переходы работают даже если localStorage недоступен (например, приватный режим).
    }
  }
  return merged;
}

export function isMulticlickBarDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DISMISSED_BAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissMulticlickBar(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(DISMISSED_BAR_STORAGE_KEY, '1');
  } catch {
    // Состояние закрытия удерживается в памяти на текущей странице.
  }
}
