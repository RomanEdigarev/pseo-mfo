import { z } from 'zod';
import { isBlockedBrandText } from '@/lib/firewall-guard';
import { generateStructuredWithGrounding } from '@/lib/llm';
import type { OfficialRawFeedItem } from './sources';

const TRUSTED_PRIMARY_DOMAINS: readonly string[] = [
  'cbr.ru',
  'pravo.gov.ru',
  'sozd.duma.gov.ru',
  'duma.gov.ru',
  'government.ru',
  'kremlin.ru',
  'fssp.gov.ru',
  'nalog.gov.ru',
  'fedresurs.ru',
  'vsrf.ru',
  'rospotrebnadzor.ru',
  'gosuslugi.ru',
  'npmir.ru',
  'consultant.ru',
  'garant.ru',
  'interfax.ru',
  'tass.ru',
  'ria.ru',
  'rbc.ru',
  'kommersant.ru',
  'vedomosti.ru',
];

const STRICT_OFFICIAL_DOMAINS: readonly string[] = [
  'cbr.ru',
  'pravo.gov.ru',
  'sozd.duma.gov.ru',
  'duma.gov.ru',
  'government.ru',
  'fssp.gov.ru',
  'nalog.gov.ru',
  'fedresurs.ru',
  'vsrf.ru',
  'rospotrebnadzor.ru',
  'gosuslugi.ru',
];

function matchesDomainList(urlString: string, domains: readonly string[]): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('vertexaisearch.cloud.google.com')) return false;
    return domains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

export function isTrustedNewsSourceUrl(urlString: string): boolean {
  if (isBlockedBrandText(urlString)) return false;
  return matchesDomainList(urlString, TRUSTED_PRIMARY_DOMAINS);
}

export function isStrictOfficialSourceUrl(urlString: string): boolean {
  if (isBlockedBrandText(urlString)) return false;
  return matchesDomainList(urlString, STRICT_OFFICIAL_DOMAINS);
}

const DiscoveredNewsItemSchema = z.object({
  title: z.string().trim().min(18).max(200),
  summary: z.string().trim().min(40).max(900),
  facts: z.string().trim().min(40).max(2400),
  sourceName: z.string().trim().min(3).max(120),
  sourceUrl: z.string().trim().url(),
  publishedDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  documentNumber: z.string().trim().max(80).nullable().optional(),
});

const DiscoveryResponseSchema = z.object({
  items: z.array(DiscoveredNewsItemSchema).max(6),
});

interface DiscoveryTopic {
  id: string;
  label: string;
  queryHint: string;
}

const DISCOVERY_TOPICS: readonly DiscoveryTopic[] = [
  {
    id: 'mfo_laws',
    label: 'МФО, микрозаймы, ПСК, 545-ФЗ, 353-ФЗ, 41-ФЗ (ЕБС)',
    queryHint:
      'Найди официальные новости Банка России, Госдумы и pravo.gov.ru о микрофинансовых организациях (МФО), микрозаймах, ПСК, лимитах переплаты 353-ФЗ/545-ФЗ, биометрии ЕБС 41-ФЗ и периоде охлаждения.',
  },
  {
    id: 'bki_antifraud',
    label: 'БКИ, самозапрет на кредиты, антифрод и 161-ФЗ',
    queryHint:
      'Найди официальные новости Банка России о бюро кредитных историй (БКИ), самозапрете на кредиты и займы через Госуслуги, базе ФинЦЕРТ и антифрод-обмене между банками и МФО по 161-ФЗ.',
  },
  {
    id: 'bfl_fssp',
    label: 'Банкротство граждан 127-ФЗ, ФССП, прожиточный минимум, коллекторы 230-ФЗ',
    queryHint:
      'Найди официальные новости о банкротстве физлиц (127-ФЗ, внесудебное через МФЦ, Федресурс, Верховный Суд РФ), удержаниях приставов ФССП, сохранении прожиточного минимума и правилах работы коллекторов (230-ФЗ).',
  },
];

function buildMockDiscoveryItems(topicId: string, todayIso: string): z.infer<typeof DiscoveryResponseSchema> {
  if (topicId === 'mfo_laws') {
    return {
      items: [
        {
          title: 'ЦБ уточнил порядок применения лимита переплаты 100% по займам МФО по 545-ФЗ',
          summary:
            'Банк России опубликовал разъяснения для микрофинансовых организаций по применению потолка начислений 100% по новым договорам потребительского займа с 1 апреля 2026 года.',
          facts:
            'По данным Банка России (cbr.ru), для новых потребительских займов сроком до одного года, заключённых с 1 апреля 2026 года, предел всех процентов, штрафов и неустоек по 545-ФЗ и 353-ФЗ составляет 100% от суммы займа при максимальной дневной ставке 0,8% в день.',
          sourceName: 'Банк России',
          sourceUrl: 'https://www.cbr.ru/microfinance/',
          publishedDate: todayIso,
          documentNumber: '545-ФЗ',
        },
      ],
    };
  }
  return { items: [] };
}

export async function discoverOfficialNewsViaWebSearch(options: {
  days?: number;
  now?: Date;
  maxTopics?: number;
} = {}): Promise<{
  items: OfficialRawFeedItem[];
  queriesRun: string[];
  errors: Array<{ topicId: string; error: string }>;
}> {
  const now = options.now ?? new Date();
  const days = Math.max(1, Math.min(30, options.days ?? 7));
  const since = new Date(now.getTime() - days * 86_400_000);
  const sinceIso = since.toISOString().slice(0, 10);
  const todayIso = now.toISOString().slice(0, 10);
  const topics = DISCOVERY_TOPICS.slice(0, options.maxTopics ?? DISCOVERY_TOPICS.length);

  const collected: OfficialRawFeedItem[] = [];
  const seenUrls = new Set<string>();
  const queriesRun: string[] = [];
  const errors: Array<{ topicId: string; error: string }> = [];

  for (const topic of topics) {
    const system = [
      'Ты — аналитик официального финансового мониторинга для российского справочного портала «Опора».',
      'Используй встроенный веб-поиск Google Search, чтобы найти ТОЛЬКО реальные свежие официальные новости за указанный период.',
      'ПРАВИЛА ОТБОРА:',
      '1. Ищи только проверяемые новости с официальных ресурсов (cbr.ru, publication.pravo.gov.ru, sozd.duma.gov.ru, fssp.gov.ru, nalog.gov.ru, fedresurs.ru, vsrf.ru, rospotrebnadzor.ru) или авторитетных деловых агентств (interfax.ru, tass.ru, ria.ru, rbc.ru, kommersant.ru, consultant.ru, garant.ru), ссылающихся на официальный документ.',
      '2. НЕ включай рекламные обзоры банков, коммерческие акции, подборки займов, памятные монеты, ОСАГО и курсы валют.',
      '3. Указывай реальный прямой URL статьи или документа (НЕ временные прокси-ссылки и НЕ выдуманные URL).',
      '4. Если за период нет значимых официальных новостей по теме, верни {"items": []}.',
      'Формат JSON: { "items": [{ "title", "summary", "facts", "sourceName", "sourceUrl", "publishedDate" ("YYYY-MM-DD"), "documentNumber" (string | null) }] }.',
    ].join('\n');

    const user = [
      `Период поиска: с ${sinceIso} по ${todayIso}.`,
      `Тематика: ${topic.label}.`,
      topic.queryHint,
      'Верни до 3 самых значимых для заёмщиков событий за этот период в виде JSON.',
    ].join('\n');

    try {
      const { data, grounding } = await generateStructuredWithGrounding({
        system,
        user,
        schema: DiscoveryResponseSchema,
        temperature: 0.15,
        maxCompletionTokens: 2000,
        webSearch: true,
        mockData: buildMockDiscoveryItems(topic.id, todayIso),
        mockGrounding: {
          usedWebSearch: true,
          searchQueries: [`cbr.ru ${topic.label} ${todayIso.slice(0, 4)}`],
          sources: [{ title: 'Банк России', url: 'https://www.cbr.ru/microfinance/' }],
        },
      });

      queriesRun.push(...grounding.searchQueries);

      for (const item of data.items) {
        const cleanUrl = item.sourceUrl.replace(/#.*$/, '');
        if (seenUrls.has(cleanUrl)) continue;
        if (!isTrustedNewsSourceUrl(cleanUrl)) continue;
        if (isBlockedBrandText(`${item.title}\n${item.summary}\n${item.facts}\n${item.sourceName}`)) {
          continue;
        }
        const parsedDate = new Date(`${item.publishedDate}T09:00:00+03:00`);
        if (Number.isNaN(parsedDate.getTime())) continue;
        // Отсеиваем откровенно старые материалы, если поиск вернул архивную страницу
        if (parsedDate.getTime() < since.getTime() - 2 * 86_400_000) continue;

        seenUrls.add(cleanUrl);
        collected.push({
          sourceKey: 'gemini_web_search',
          sourceLabel: item.sourceName,
          externalId: cleanUrl,
          externalUrl: cleanUrl,
          titleRaw: item.title,
          summaryRaw: item.summary,
          bodyRaw: [
            item.summary,
            item.facts,
            item.documentNumber ? `Документ: ${item.documentNumber}` : '',
          ]
            .filter(Boolean)
            .join('\n\n'),
          sourcePublishedAt: parsedDate,
        });
      }
    } catch (err) {
      errors.push({
        topicId: topic.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { items: collected, queriesRun, errors };
}
