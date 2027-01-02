import { and, gte, inArray, sql } from 'drizzle-orm';
import { clickLogs } from '@/db/schema';
import { hasDatabaseUrl } from '@/lib/env';
import type { OfferPerformanceStats } from './epc-rotator';

/**
 * Загружает 30-дневную статистику кликов и подтверждённых (`approved`) выплат по офферам
 * для серверного байесовского eEPC-ротатора. Безопасно возвращает пустую Map без БД.
 */
export async function loadOffer30dPerformanceStats(
  offerIds: readonly number[],
): Promise<Map<number, OfferPerformanceStats>> {
  const map = new Map<number, OfferPerformanceStats>();
  if (offerIds.length === 0 || !hasDatabaseUrl()) return map;

  const uniqueIds = [...new Set(offerIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (uniqueIds.length === 0) return map;

  try {
    const { db } = await import('@/db');
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const rows = await db
      .select({
        offerId: clickLogs.offerId,
        clicks: sql<number>`count(*)::int`,
        approvedRub: sql<string>`coalesce(sum(case when ${clickLogs.status} = 'approved' then ${clickLogs.payoutRub} else 0 end), 0)::text`,
      })
      .from(clickLogs)
      .where(and(inArray(clickLogs.offerId, uniqueIds), gte(clickLogs.createdAt, cutoff)))
      .groupBy(clickLogs.offerId);

    for (const row of rows) {
      const approved = Number.parseFloat(row.approvedRub);
      map.set(row.offerId, {
        real30dClicks: Number.isFinite(row.clicks) ? Math.max(0, row.clicks) : 0,
        real30dApprovedRub: Number.isFinite(approved) ? Math.max(0, approved) : 0,
      });
    }
  } catch {
    // Отказ статистики не должен блокировать показ витрины.
  }

  return map;
}
