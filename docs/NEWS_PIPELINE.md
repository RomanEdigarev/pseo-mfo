# Автоматический новостной конвейер «Опоры» (`/novosti`)

## 1. Потоки данных

1. **Поток A (`cbr_diff`, 100% детерминированный):**
   - Источник: `cbr_registry_events` (заполняется в `scripts/seo/sync-cbr-mfo.ts` до перезаписи таблиц `cbr_mfo_registry` и `cbr_warning_list`) с fallback-выборкой по окну дат `excluded_at` / `added_at`.
   - Формирует еженедельные сводки исключённых из госреестра МФО (с прямыми ссылками на `/mfo/[slug]`) и пополнения чёрного списка нелегальных кредиторов ЦБ РФ.
   - Не использует LLM — исключён риск галлюцинаций.

2. **Поток B (`official_feed`, официальные первоисточники + Google Search Grounding + структурированный разбор):**
   - Источники: RSS Банка России (`cbr.ru/rss/RssPress`, `RssNews`, `eventrss`), JSON API официального портала правовой информации (`publication.pravo.gov.ru`) и **веб-поиск через Google AI Studio (`gemini_web_search`)** с `tools: [{ google_search: {} }]` (`src/lib/news/web-search-discovery.ts`) по 3 тематическим контурам (МФО/законы, БКИ/антифрод, БФЛ/ФССП/коллекторы) со строгим белым списком авторитетных доменов.
   - Детерминированный триаж (`src/lib/news/triage.ts`): доменный скоринг (`>= 30`), кросс-источниковая дедупликация по URL / номеру закона / шинглам заголовка, матчинг МФО (`directory-store.ts`), фактов (`LEGAL_EVIDENCE_REGISTRY`) и разрешённых инструментов/интентов.
   - Генерация через `src/lib/llm.ts` (**нативный Google AI Studio / Gemini API** с заголовком `x-goog-api-key` + `google_search` grounding для уточнения дат и деталей документа) со строгими гейтами (`src/lib/news/quality-gates.ts`):
     1. Employer Firewall (`firewall-guard.ts`) → при нарушении авто-отказ `rejected`.
     2. YMYL / 38-ФЗ Fact Guard (`fact-guard.ts`).
     3. Metadata QA (`check-metadata.ts`).
     4. Citation Guard (`citation-guard.ts`) — сверка всех чисел/процентов, дат и `NNN-ФЗ` с текстом первоисточника, подтверждёнными `groundingMetadata` и `LEGAL_EVIDENCE_REGISTRY`.
     5. Антидубли по 4-шинглам и проверка каннибализации коммерческих интентов.

## 2. Переменные окружения (Google AI Studio + опции новостей)

- `GEMINI_API_KEY` — API-ключ из Google AI Studio (при его наличии провайдер `gemini` выбирается автоматически; можно также задать `LLM_PROVIDER=gemini` и использовать `LLM_API_KEY`).
- `GEMINI_MODEL=gemini-2.5-flash` — модель Google AI Studio с поддержкой `google_search` grounding.
- `GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta` — базовый URL API (можно указать свой прокси-endpoint, если с российского VPS включено гео-ограничение Google).
- `LLM_MOCK_MODE=false` — включение боевых вызовов Gemini (в CI/тестах по умолчанию `true`).
- `NEWS_WEB_SEARCH_ENABLED=true` — включает Google Search Grounding как для поиска свежих новостей (`news:ingest --stream web-search`), так и для уточнения фактов при написании черновиков (`news:draft`).
- `NEWS_AUTO_PUBLISH_CBR_DIGEST=true` — разрешает автопубликацию детерминированных сводок Потока A командой `npm run news:publish -- --auto-cbr-digest` (по умолчанию `false` — все материалы попадают в `draft`).
- `NEWS_MIN_CATEGORY_INDEX_COUNT=5` — порог опубликованных новостей, после которого рубрика `/novosti/rubrika/[category]` открывается к индексации (`index, follow`) и попадает в `/sitemap-novosti.xml`.
- `NEWS_TELEGRAM_BOT_TOKEN` + `NEWS_TELEGRAM_CHAT_ID` — опциональная отправка превью нового черновика в Telegram.

## 3. Команды CLI

```bash
# Сбор обоих потоков (офлайн-проверка на фикстурах)
LLM_MOCK_MODE=true npm run news:ingest -- --fixtures --dry-run
LLM_MOCK_MODE=true npm run news:draft -- --fixtures --dry-run

# Боевой прогон на VPS (через контейнер db-tools)
docker compose --profile tools run --rm db-tools npm run seo:sync-cbr-mfo
docker compose --profile tools run --rm db-tools npm run news:ingest -- --stream all --days 7
docker compose --profile tools run --rm db-tools npm run news:ingest -- --stream web-search --days 7
docker compose --profile tools run --rm db-tools npm run news:draft -- --limit 5

# Публикация проверенного черновика с ревалидацией и IndexNow
docker compose --profile tools run --rm db-tools npm run news:publish -- --id <ARTICLE_ID> --revalidate --submit-indexnow

# Автопубликация сводок Потока A (только при NEWS_AUTO_PUBLISH_CBR_DIGEST=true)
docker compose --profile tools run --rm db-tools npm run news:publish -- --auto-cbr-digest --revalidate --submit-indexnow
```

## 4. Рекомендуемое расписание cron на VPS (`/srv/opora`)

```cron
# Понедельник 09:00 МСК (06:00 UTC): синхронизация реестров ЦБ + сводка Потока A
0 6 * * 1 cd /srv/opora && docker compose --profile tools run --rm db-tools sh -lc "npm run seo:sync-cbr-mfo && npm run news:ingest -- --stream cbr-diff --days 7 && npm run news:draft -- --stream cbr-diff"

# Ежедневно в 10:00 и 16:00 МСК (07:00 и 13:00 UTC): официальные ленты Потока B (в черновики)
0 7,13 * * * cd /srv/opora && docker compose --profile tools run --rm db-tools sh -lc "npm run news:ingest -- --stream official-feeds && npm run news:draft -- --stream official-feeds --limit 3"
```

## 5. SEO и кэш

- Карта новостей: `/sitemap-novosti.xml` (зарегистрирована в `/sitemap.xml` и `/robots.txt`).
- RSS-лента: `/novosti/rss.xml` (последние 30 публикаций + OG-обложка `1200×630`).
- Обложки OpenGraph: `/novosti/[slug]/opengraph-image` (офлайн `next/og` + `public/fonts/Roboto-*.ttf`).
- Ревалидация: `POST /api/revalidate-news` (`Authorization: Bearer <REVALIDATE_SECRET>`).
- Свежесть законов: `npm run seo:check-freshness` автоматически добавляет триггер `LAW_UPDATE_NEWS` при публикации новостей, связанных с `LEGAL_EVIDENCE_REGISTRY`.
