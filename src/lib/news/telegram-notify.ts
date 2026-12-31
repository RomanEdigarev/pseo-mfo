import { getNewsPipelineConfig, getSiteOrigin } from '@/lib/env';
import type { NewsCategory, NewsQualityReport } from './types';

export interface TelegramDraftNotice {
  articleId: number;
  slug: string;
  category: NewsCategory;
  stream: 'cbr_diff' | 'official_feed';
  h1: string;
  sourceLabel: string;
  qualityReport: NewsQualityReport;
}

export async function notifyTelegramDraft(notice: TelegramDraftNotice): Promise<{ sent: boolean; reason?: string }> {
  const config = getNewsPipelineConfig();
  if (!config.telegram) {
    return { sent: false, reason: 'telegram_not_configured' };
  }

  const origin = getSiteOrigin();
  const statusLine = notice.qualityReport.passed
    ? '✅ Гейты пройдены'
    : `⚠️ Есть замечания (${notice.qualityReport.errors.length + notice.qualityReport.citationViolations.length})`;

  const text = [
    `📰 Новый черновик новости #${notice.articleId} [${notice.stream}]`,
    `Рубрика: ${notice.category}`,
    `Заголовок: ${notice.h1}`,
    `Источник: ${notice.sourceLabel}`,
    statusLine,
    `Будущий URL: ${origin}/novosti/${notice.slug}`,
    `Публикация: npm run news:publish -- --id ${notice.articleId} --revalidate`,
  ].join('\n');

  try {
    const res = await fetch(`https://api.telegram.org/bot${config.telegram.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: config.telegram.chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: 'network_error' };
  }
}
