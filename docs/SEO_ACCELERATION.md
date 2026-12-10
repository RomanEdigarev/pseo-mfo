# Дорожная карта ускорения SEO и органического трафика `opora-dolg.ru` (`SEO-01` — `SEO-10`)

**Базовый коммит:** `753f03c` (`main`, 180 опубликованных pSEO-страниц, 388 тестов)

**Дата актуализации:** 09.12.2026

**Режим работы:** соло-разработчик (~15 ч/нед.) + ИИ-агенты (Cursor / Codex)

**Главный принцип:** замена календарного выпуска `180 → 415 → 600` на **evidence-driven publication pipeline** (600 URL — это подготовленный инвентарь, а не обязательный KPI).

## 1. Ключевые ограничения и дедлайны

- **Регуляторное окно ЦБ РФ (весна 2027):**
  - **01.03.2027** — обязательная биометрия ЕБС для всех МКК онлайн (41-ФЗ);
  - **01.04.2027** — правило «1 дорогой заём >100% ПСК + 3-дневный период охлаждения (новый заём не ранее 4-го календарного дня после погашения)» (545-ФЗ).
- **Строгий Firewall (**`npm run check:firewall`**):** исключает запрещённые упоминания, код, домены, офферы и банковские реквизиты по правилам `AGENTS.md`.
- **152-ФЗ (Zero-PII):** нулевой сбор и хранение ФИО, телефонов, email, паспортов и сырых IP в БД, логах и аналитике.
- **38-ФЗ / 353-ФЗ / YMYL:** никаких обещаний «100% одобрения / без отказа всем», синтетических рейтингов и вымышленных экспертов; все партнёрские ссылки строго `rel="nofollow sponsored"`; финансовые цифры — только из проверенных источников.
- **Запреты на 90 дней:** не публиковать оставшиеся 420 URL по календарю; не использовать Google Indexing API; не пересылать весь сайт в IndexNow при каждом деплое; не покупать ссылочные пакеты и биржевой крауд (*link spam*); не накручивать поведенческие факторы; не делать клон-домен под МФО (риск аффилиат-фильтра Яндекса).

## 2. Сводная дорожная карта (`SEO-01` — `SEO-10`)

Объём активного бэклога `P0–P2`: **49–78 ч агента** / **12,5–19,5 ч прямого времени владельца** (~20–36 ч с учётом 2-ролевого ревью и настройки OAuth).

|            |            |                                    |                                                                                                                                                                                                                                         |                            |                                                                                                      |
| ---------- | ---------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Статус** | **Код**    | **Фаза и окно**                    | **Содержание задачи**                                                                                                                                                                                                                   | **Часы (Агент / Человек)** | **Целевой эффект**                                                                                   |
| `[x]`      | **SEO-01** | **P0** (09–13.12)                  | Хотфикс `calcSegment="comparison"` + `metrikaCounterId`, `targetAmountRub=150000` на `refinance`, `docs/` в `.dockerignore`, доведение IndexNow `202 → 200`, **EmptyOffersFallback** на 63 пустых витринах                              | 3–5 ч / 1–1,5 ч            | Закрывает HTTP 400 в сравнителе, снимает риск МПК на 35% сайта, подтверждает ключ IndexNow           |
| `[x]`      | **SEO-02** | **P0** (11–15.12)                  | Удаление хеш-рейтинга `88–98%` (`offer-list-scores.ts`), компонент `Provenance`, замена `Product/AggregateOffer` на `CollectionPage/ItemList`, усиление `/about` и `/metodologiya`                                                      | 4–6 ч / 1 ч                | Устраняет главный YMYL-дефект и риск санкций за misleading structured data                           |
| `[x]`      | **SEO-03** | **P0** (13–15.12)                  | GitHub Actions CI (`npm ci && npm run verify` без прод-секретов), `scripts/release/preflight.ts --json`, `/api/health` с `releaseSha`, `docs/RELEASE.md` с rollback                                                                     | 2–4 ч / 0,5–1 ч            | Единая точка правды между `main` и VPS, 0 регрессий деплоя                                           |
| `[x]`      | **SEO-04** | **P1** (16–27.12)                  | Read-only SEO & Revenue Data Plane: GSC (`page` + `query` + кэш URL Inspection) + Вебмастер v4 (ежедневный снапшот из-за 14-дневного лимита!) + **Метрика Reporting API** (без Logs API) + локальная атрибуция `click_logs`/`postbacks` | 8–12 ч / 2–3 ч *(OAuth)*   | Базовая аналитика и `approved/paid revenue per organic session` без потери декабрьского окна Яндекса |
| `[x]`      | **SEO-05** | **P1** (24–31.12)                  | Единый URL Inventory по 180 URL (8 статусов, сбой API = строго `UNKNOWN`), аудит crawl-surface (`canonical`, `robots.txt`, `sitemap`, честный `lastmod` по `contentHash`) и событийная очередь IndexNow                                 | 6–9 ч / 1–1,5 ч            | Прозрачная диагностика индексации 180 URL и нулевые технические исключения                           |
| `[x]`      | **SEO-06** | **P2** (04–16.01)                  | Граф `query × URL` и детектор каннибализации, функциональный similarity-аудит поверх `pseo-uniqueness.ts` (без embeddings), реструктуризация `/zaimy` (70+ ссылок → 8 групп), `OpportunityScore`                                        | 7–11 ч / 1,5–2 ч           | Останавливает внутреннюю конкуренцию `/zaimy/`* и приоритизирует точки роста                         |
| `[x]`      | **SEO-07** | **P2** (15–28.01)                  | Лёгкий реестр фактов (`src/lib/content/evidence.ts`), унификация сроков 545-ФЗ / 41-ФЗ / 9-ФЗ, защита от галлюцинации цифр, крон-проверка `officialTermsUrl` и TTL, Metadata QA в `npm run verify`                                      | 6–10 ч / 1,5–2,5 ч         | 0 неподтверждённых 0%-обещаний и устаревших условий на витринах                                      |
| `[x]`      | **SEO-08** | **P2** (01–15.02)                  | Прокачка `F1` (`/kalkulyator/proverka-545-fz`) и базы жалоб ЦБ: shareable URL-state (zero-PII), экспорт CSV/JSON, embed-блок, ручной трекер SoV Алисы AI (`docs/ALICE_AI_LOG.md`) и белый PR до 01.03.2027                              | 6–10 ч / 3–5 ч *(PR)*      | Естественные упоминания и целевой трафик на пике реформ ЦБ без риска *link spam*                     |
| `[x]`      | **SEO-09** | **P2** (16–28.02)                  | Generic Wave Publisher (`scripts/publish-wave.ts`) с многомерным настраиваемым gate (без хардкода 70%), manifest + rollback + еженедельный Executive Report с флагами Stop/Go                                                           | 7–11 ч / 1–2 ч             | Ручной контроль SEO ≤ 1 ч/нед.; безопасный допуск к волнам `180 → 600`                               |
| `[ ]`      | **SEO-10** | **P3** *(триггер ≥ 3–5k виз./мес)* | Zero-PII Production RUM (`LCP`/`INP`/`CLS`), контролируемый SEO Experiment Framework (`cohort` vs `control`), агрегатор Nginx access logs (crawl budget)                                                                                | 15–24 ч / 3–5 ч            | Статистически корректные эксперименты и оптимизация CWV/краулинга на масштабе                        |

## 3. Go/No-Go гейты и бюджет

### Бюджет

- **Дни 1–30:** внешний spend = **0 ₽** (только бесплатные API и уже оплаченный Keys.so).
- **После baseline (День 30+):** 10–15 тыс. ₽ направлять **не на биржевой крауд и покупку ссылок**, а на подготовку и нативную дистрибуцию бесплатных утилит (`F1`, `F3`, `/issledovaniya/reforma-mfo-2026-2027`) в профильных финансовых Telegram-каналах, на VC/Дзене/Пикабу и в 5–10 модерируемых отраслевых справочниках.

### Контрольные рубежи допуска к `Wave_1` (+125 URL)

1. **День 30 (~08.01.2027 — техническое здоровье):** в индексе ≥ 60% страниц с активным контентом, технические исключения (`4xx`/`5xx`/`canonical`/`robots`) < 2%, статус `LOW_QUALITY` в Вебмастере < 5%, устойчивые показы по 3+ кластерам.
2. **День 60 (~07.02.2027 — спрос и офферы):** закрыты офферами минимум 3 из 4 коммерческих категорий (МФО + карты/рефинанс + СНГ), есть растущие когорты на позициях 4–20, измерим органический `offer_click`.
3. **День 90 (~09.03.2027 — допуск** `Wave_1`**):** ≥ 70% волны `T5-18` получили хотя бы 1 поисковый показ в одном из движков, 0 неразрешённых конфликтов каннибализации в Топ-20, зафиксированы первые подтверждённые органические выдачи (`approved`) с расчётом выручки на сессию (при выборке < 30 выдач допускается прокси `organic_outbound × cluster_approved_EPC` с явной маркировкой `estimate`).

## 4. Протокол оркестрации ИИ-агентов (2 роли)

Для каждой задачи запускаются строго **два чистых чата**:

1. **Builder-сессия:** вставляется Шаблон А + промпт конкретной задачи `SEO-XX` → правки, тесты, `npm run verify`, коммит в ветку и Evidence Report.
2. **Independent Diff-Review-сессия:** в новом контексте применяется Шаблон Б с ID задачи и SHA базы и реализации → ревью диффа без редактирования кода → вердикт `APPROVE` / `REQUEST_CHANGES`.

В Cursor команда `/seo-run` связывает обе роли. После независимого `APPROVE`, выполнения DoD и успешного `npm run verify` она обновляет журналы и автоматически отправляет коммиты проверенной задачи в `origin/main` без принудительной перезаписи истории. При изменении базы команда повторяет проверки и ревью. При отказе из-за прав или защиты ветки она сохраняет результат в ветке задачи и сообщает причину.

### Шаблон А: Системная шапка Builder-сессии

```
Ты работаешь в репозитории romanedigarev/pseo-mfo (Next.js 15 App Router, TypeScript strict, PostgreSQL 16 + Drizzle ORM, Zod, Vitest, Docker standalone, Nginx).

### Обязательный префлайт перед любыми правками
1. Прочитай AGENTS.md, docs/PRD.md, docs/ARCHITECTURE.md, docs/TASKS.md и docs/ROADMAP_600.md.
2. Выполни `git status` и `git rev-parse --short HEAD`. Если рабочее дерево грязное без явного пояснения пользователя — остановись и сообщи об этом.
3. Строгий firewall (`src/lib/firewall-guard.ts`, `scripts/check-firewall.mjs`): соблюдай запреты на упоминания, код, домены, офферы и банковские реквизиты из `AGENTS.md`.
4. 152-ФЗ (zero-PII): не сохраняй в БД, логи, JSON-отчёты и аналитику ФИО, телефоны, email, паспорта, сырые IP-адреса или чувствительные query-параметры.
5. 38-ФЗ / 353-ФЗ / 545-ФЗ / 41-ФЗ / 9-ФЗ: никаких обещаний «100% одобрения / без отказа всем»; все партнёрские и рекламные ссылки обязаны иметь `rel="nofollow sponsored"`; ставки, ПСК, ИНН, ERID и даты законов запрещено выдумывать или изменять через LLM — только детерминированные проверенные источники.
6. Инженерные стандарты: TypeScript `strict: true` (тип `any` запрещён — только `unknown` + Zod); секреты исключительно через `src/lib/env.ts`; mobile-first 360–430px без горизонтального скролла; детерминированная бизнес-логика покрывается unit-тестами Vitest.
7. Без явного HUMAN_APPROVAL и флага `--execute` не деплой на VPS, не меняй боевую БД, не отправляй POST в IndexNow / recrawl / CPA API и не применяй массовые `noindex` или `301`-редиректы. Запуск `/seo-run` разрешает публикацию коммитов выбранной задачи в `origin/main` после выполнения описанных выше условий. Для других способов публикации в `main` требуется явное разрешение владельца.

### Рабочий цикл
ANALYZE -> PLAN (список файлов, миграций и рисков) -> IMPLEMENT -> TEST (`npm run verify`) -> EVIDENCE REPORT.

### Обязательный Evidence Report в конце ответа
Выведи структурированный отчёт:
- `taskId`, `baseSha`, `headSha`
- `changedFiles` и `migrations`
- `verificationCommands` (точные результаты `npm run verify`: firewall, typecheck, lint, test count, build)
- `negativeTestsAdded` (список проверенных сбоев и edge cases)
- `externalWritesExecuted` (перечисли фактические внешние записи; для `/seo-run` укажи push в `origin/main` и SHA, если публикация подтверждена)
- `knownRisksAndLimits`
- `rollbackProcedure` (точные команды отката)
- `humanApprovalRequired` (конкретные действия за владельцем)

Выполни строго ОДНУ задачу и остановись.


```

### Шаблон Б: Независимый Diff-Reviewer

```
Ты независимый Senior Reviewer и QA-аудитор репозитория romanedigarev/pseo-mfo. Твоя задача — найти баги, регрессии, скрытые допущения, нарушения firewall/152-ФЗ/38-ФЗ и пробелы в критериях приёмки. Код НЕ редактируй.

Прочитай `AGENTS.md`, критерии приёмки задачи <TASK_ID> в `docs/SEO_ACCELERATION.md` и проанализируй `git diff <baseSha>...<headSha>` для переданных SHA. Проверь по четырём осям:
1. Безопасность и комплаенс: firewall по правилам `AGENTS.md`, отсутствие секретов в коде/логах, отсутствие PII (152-ФЗ), отсутствие `any`, корректность маркировки 38-ФЗ.
2. Надёжность: `--dry-run` гарантированно не делает внешних записей; 429/5xx имеют bounded retry + jitter; 401/403 сразу останавливают job; отсутствие данных API маркируется `UNKNOWN`, а не `0`.
3. SEO и UX: мобильная вёрстка 360px/393px (на `/zaimy/*` кнопка первой карточки выше сгиба), отсутствие горизонтального скролла, валидный SSR и self-canonical.
4. Качество тестов: проверяют реальную логику и негативные сценарии, а не тривиальные моки.

Выведи `taskId`, `baseSha`, `headSha`, список находок (`BLOCKER` / `MAJOR` / `MINOR`, файл, строка, причина) и итоговый вердикт: `APPROVE` или `REQUEST_CHANGES`.


```

## 5. Подробный бэклог и промпты задач (`SEO-01` — `SEO-10`)

### `[x]` SEO-01 (P0): Хотфикс прода, Graceful Fallback на 63 пустых витринах и верификация IndexNow

- **Окно:** 09–13.12.2026 | **Зависимости:** нет | **Оценка:** 3–5 ч агент / 1–1,5 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-01 (P0): устранить баги продакшена (трекинг в сравнителе, пресет refinance, вес Docker-контекста), внедрить детерминированный Graceful Fallback на 63 опубликованных страницах без активных офферов и реализовать верификацию ключа IndexNow (доведение с HTTP 202 до HTTP 200).

### Файлы для анализа перед правками
- `src/lib/partner-tracking.ts`
- `src/app/api/go/[offerId]/route.ts` и `src/app/api/go/[offerId]/route.test.ts`
- `src/components/tools/loan-card-comparison.tsx`
- `src/components/pseo/calculator-tool.tsx` и `src/components/pseo/page-tool.tsx`
- `src/components/pseo/intent-offers.tsx` и `src/components/pseo/pseo-page.tsx`
- `src/components/pseo/schema-page.tsx`
- `src/app/[indexNowFile]/route.ts` и `src/lib/pseo/index-now.ts`
- `src/db/seed-mfo-intents.json` и `src/db/generated-t5-18-pages.json`
- `.dockerignore` и `Dockerfile`

### Требования к реализации
1. **Проверить и починить трекинг сравнительного калькулятора (`/kalkulyator/mfo-ili-kreditnaya-karta`):**
   - Проверь `src/lib/partner-tracking.ts`: если `'comparison'` отсутствует в enum `clickAttribution.calcSegment` (Zod-схема и TypeScript-типы), добавь его, чтобы `/api/go/[offerId]?calcSegment=comparison` возвращал HTTP 302, а не HTTP 400.
   - Проверь `src/components/tools/loan-card-comparison.tsx`: добавь проп `metrikaCounterId?: number | null`, передай его во все вызовы `OfferCard` и прокинь из `calculator-tool.tsx` / `page-tool.tsx` через helper из `src/lib/env.ts`.
2. **Поднять пресет суммы на страницах рефинансирования (`30000` -> `150000`):**
   - Для всех `mfo_intent` записей с категорией `'refinance'` в `src/db/seed-mfo-intents.json` и `src/db/generated-t5-18-pages.json` обнови `targetAmountRub` с `30000` на `150000`, чтобы потребительские и залоговые кредиты с минимумом от 50 000–100 000 ₽ проходили фильтр `preset.amountRub >= offer.minAmountRub`.
   - Создай идемпотентный CLI-скрипт `scripts/fix-refinance-presets.ts` с флагами `--dry-run` (по умолчанию) и `--execute` для безопасного обновления `pages.filter_rules_json` в PostgreSQL на VPS без ручного SQL.
3. **Внедрить `EmptyOffersFallback` для 63 пустых страниц (15 СНГ, 15 кредитных карт, 8 рефинансирования, 25 БФЛ):**
   - Создай компонент `src/components/pseo/empty-offers-fallback.tsx` и подключи его в `intent-offers.tsx`, `/bankrotstvo/[city]` и `loan-card-comparison.tsx` строго для ветки `offers.length === 0`.
   - Контекстные сценарии (без выдуманных офферов и без пустой заглушки):
     - `non_resident` (СНГ, с обязательной локализацией интерфейса под `ru`, `uz`, `tg`, `ky`!): честное уведомление о проверке предложений по 38-ФЗ + краткий чек-лист документов (паспорт/ID, миграционная карта/патент/ВНЖ/РВП) + памятка проверки РКЛ МВД + ссылка на `/kalkulyator/proverka-545-fz`;
     - `credit_card`: честное уведомление + CTA-блок перехода в `/kalkulyator/mfo-ili-kreditnaya-karta` (расчёт грейс-периода) и `/kalkulyator/pereplata-mfo`;
     - `refinance`: честное уведомление + ссылки на `/kalkulyator/pereplata-mfo` и `/kalkulyator/konstruktor-zayavleniy` (кредитные каникулы 353-ФЗ / лимит 100%);
     - `bfl`: честное уведомление + прямой блок перехода в `/kalkulyator/bankrotstvo` (МФЦ vs Суд по 127-ФЗ) и чек-лист документов.
   - Жёсткие запреты: при `offers.length === 0` НЕ рендерить пустую `AggregateOffer` JSON-LD разметку; НЕ подставлять РФ-МФО на страницы `nonResidentOnly: true`; НЕ добавлять массовый `noindex`.
4. **Исключить `docs/` из Docker build context:**
   - Добавь `docs/` (и `tmp/`, если отсутствует) в `.dockerignore`, чтобы `docs/TOP_FEATURES.docx` (4,64 МБ) не попадал в Docker-сборку. Убедись, что `next build` и `npm run verify` не зависят от файлов внутри `docs/`.
5. **Скрипт верификации ключа IndexNow (`scripts/seo/verify-indexnow.ts`):**
   - Режим `--check-key` (read-only): `GET https://opora-dolg.ru/${INDEXNOW_KEY}.txt`, проверка HTTP 200, `Content-Type: text/plain`, точное совпадение тела с `INDEXNOW_KEY` (без редиректов и HTML).
   - Режим `--probe-url <canonicalUrl> --execute`: требует одновременного `--execute` и env `HUMAN_APPROVAL=true`; отправляет ровно 1 валидный URL в `https://yandex.com/indexnow` и печатает точный HTTP-статус (`200 OK` vs `202 Accepted` vs `403`/`422`), никогда не выводя значение ключа в stdout/логи.

### Автотесты (Vitest)
- `src/app/api/go/[offerId]/route.test.ts`: успешный `302` при `calcSegment=comparison` и `400` при неизвестном значении.
- `src/components/pseo/__tests__/empty-offers-fallback.test.tsx`: все 4 контекста (включая `uz`/`tg`/`ky`), проверка отсутствия РФ-МФО при `nonResidentOnly: true`.
- Unit-тесты для `fix-refinance-presets.ts` (`--dry-run` без записи, повторный запуск идемпотентен) и `verify-indexnow.ts` (mocked fetch для 200, 202, 403, 422, отказ при `--execute` без `HUMAN_APPROVAL=true`).

### Приёмка (DoD)
- `npm run verify` полностью зелёный. На VPS самостоятельно не деплоить; приложить в Evidence Report точные команды для ручного деплоя и проверки `verify-indexnow.ts`.


```

### `[x]` SEO-02 (P0): Удаление синтетического рейтинга 88–98%, Provenance, аудит Schema.org и E-E-A-T `/about`

- **Окно:** 11–15.12.2026 | **Зависимости:** нет | **Оценка:** 4–6 ч агент / 1 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-02 (P0): полностью удалить синтетический хеш-рейтинг «88–98%» из кода и UI, внедрить честный Provenance-компонент, убрать рискованную товарную разметку Product/AggregateOffer со страниц займов и усилить E-E-A-T-прозрачность на `/about` и `/metodologiya`.

### Файлы для анализа перед правками
- `src/lib/mfo/offer-list-scores.ts` и `src/lib/mfo/__tests__/offer-list-scores.test.ts`
- `src/components/offer-card.tsx`, `src/components/mfo-offer-list.tsx`, `src/components/pseo/intent-offers.tsx`
- `src/lib/mfo/cbr-complaints.ts`, `src/lib/offer-metadata.ts`, `src/lib/offer-publication.ts`
- `src/components/pseo/schema-page.tsx` и `src/components/pseo/pseo-page.tsx`
- `src/app/about/page.tsx` и `src/app/metodologiya/page.tsx`

### Требования к реализации
1. **Полное удаление синтетического рейтинга (87–98%):**
   - Найди все упоминания `getOfferListScores`, `offer-list-scores`, «Рейтинг 88..98%», «условный балл» во всём репозитории.
   - Удали вычисление хеш-скора полностью. Замени его на детерминированный `src/lib/mfo/offer-match-facts.ts`, возвращающий ТОЛЬКО проверяемые факты:
     - `matchesAmount: boolean`, `matchesDays: boolean` (под выбранные параметры);
     - `hasVerifiedZeroPromo: boolean` (строго при наличии и актуальности `firstLoanPromotion`);
     - `cbrVerifiedLabel`: «Реестр ЦБ · проверено ДД.ММ.ГГГГ» строго из `termsVerifiedAt` (если дата отсутствует — явное «Дата сверки не указана», НИКОГДА не подставлять `new Date()`!);
     - `cbrComplaintsBadge`: только при наличии источника в `cbr-complaints.ts` (иначе нейтрально «Вне антирэнкинга жалоб ЦБ» или скрыть; не писать «0 жалоб» без подтверждения).
   - **Мобильный инвариант:** при `393×852` и `360×800` зелёная кнопка первой карточки на `/zaimy/na-30-dney` обязана оставаться целиком выше линии сгиба.
   - `epcRub` и `priorityWeight` применяются только для внутренней сортировки и НИКОГДА не показываются пользователю под видом «рейтинга качества».
2. **Компонент Provenance (`src/components/provenance-badge.tsx`):**
   - Компактный переиспользуемый блок на `/zaimy/[slug]`, `/kalkulyator/*` и `/scenarii/*`: «Источники: реестр ЦБ РФ и официальные тарифы кредиторов · Свежие данные от <дата из метаданных> · Методика (`/metodologiya`)».
3. **Очистка и аудит Schema.org JSON-LD (`src/components/pseo/schema-page.tsx`):**
   - Проверь сырой HTML-вывод JSON-LD на `/zaimy/*`. Удали розничную связку `Product + AggregateOffer` со страниц микрозаймов/кредитов (сумма займа не является ценой покупки товара и создаёт риск предупреждений/санкций за misleading markup).
   - Используй валидную разметку, на 100% совпадающую с видимым HTML:
     - `Organization` + `WebSite` (в корне/layout),
     - `BreadcrumbList` (на всех вложенных маршрутах),
     - `CollectionPage` + `ItemList` со списком видимых активных предложений (`FinancialProduct` / `LoanOrCredit`, без `AggregateRating` и `Review`),
     - `Article` на `/scenarii/[slug]` (честные `datePublished` и `dateModified` из БД),
     - `FAQPage` — оставить только там, где есть видимый блок FAQ (зафиксировать в комментарии, что Google отключил FAQ rich results в 2026 году, но схема безопасна для структурирования и Яндекса).
   - Жёсткое правило: `AggregateRating` и `Review` полностью запрещены до появления настоящей верифицированной базы пользовательских отзывов.
4. **Усиление YMYL E-E-A-T на `/about` и `/metodologiya` (Google «Who, How, Why»):**
   - На `/about` добавь раздел «Кто готовит материалы и как проверяются расчёты»: прозрачное описание редакции информационного сервиса «Опора», разделение ролей (детерминированные формулы законов 353-ФЗ / 545-ФЗ / 41-ФЗ / 161-ФЗ / 127-ФЗ покрыты автотестами; условия офферов сверяются с официальными сайтами кредиторов и реестром ЦБ РФ; ИИ используется только для текстовых черновиков с обязательной проверкой фактов). **Строго запрещено** выдумывать фиктивных людей, ФИО экспертов или AI-аватары!
   - На `/metodologiya` зафиксируй отказ от искусственных процентных рейтингов, открыто опиши логику порядка карточек (соответствие параметрам пользователя, коммерческое партнёрство и наличие подтверждённых условий) и политику исключения МФО с аномальными жалобами ЦБ.

### Автотесты (Vitest)
- Regression-тест рендера `OfferCard` / `MfoOfferList`: HTML не содержит шаблонов «Рейтинг 8..9%» и «условный балл».
- `src/lib/pseo/schema-validation.test.ts`: парсинг всех JSON-LD, отсутствие `AggregateRating`, `Review` и розничного `Product`/`AggregateOffer` на `/zaimy/*`, 100% совпадение видимого FAQ и JSON-LD, отсутствие подстановки текущей даты при пустом `termsVerifiedAt`.

### Приёмка (DoD)
- `npm run verify` зелёный; поиск `getOfferListScores` по `src/` возвращает 0 совпадений. Обновить запись в `docs/TASKS.md`, на VPS не деплоить.


```

### `[x]` SEO-03 (P0): GitHub Actions CI, `preflight.ts`, `/api/health` и `docs/RELEASE.md`

- **Окно:** 13–15.12.2026 | **Зависимости:** нет | **Оценка:** 2–4 ч агент / 0,5–1 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-03 (P0): настроить обязательный CI в GitHub Actions, создать детерминированный `scripts/release/preflight.ts`, добавить наблюдаемость deployed SHA через `/api/health` и документировать процедуру Rollback.

### Файлы для анализа перед правками
- `AGENTS.md`, `package.json`, `Dockerfile`, `docker-compose.yml`, `nginx/site.conf`, `drizzle.config.ts`, `drizzle/meta/_journal.json`, `src/lib/env.ts`, `scripts/backup-db.sh`.

### Требования к реализации
1. **GitHub Actions CI (`.github/workflows/ci.yml`):**
   - Триггеры: `push` в `main`, `pull_request` в `main`, `workflow_dispatch`.
   - `ubuntu-latest`, версия Node.js строго как в `Dockerfile`, кэш npm.
   - Шаги: `npm ci`, `npm run verify` строго **без production secrets** (передать только безопасные build-time заглушки, если нужны сборке; убедиться, что `next build` не падает без БД и API-ключей), а также smoke-проверка `npm run release:preflight -- --json`.
   - Никаких SSH-ключей, деплоев или сетевых вызовов на VPS из CI.
2. **Скрипт `scripts/release/preflight.ts` + npm-скрипт `"release:preflight"`:**
   - Флаги: `--json`, `--target-branch main`, опциональный `--deployed-url https://opora-dolg.ru/api/health` (по умолчанию сеть НЕ дёргает).
   - Выводит валидированный Zod-объект:
     - `gitSha` (full + short 7 chars), `branch`, `isDirty`, `dirtyFiles[]`,
     - `divergenceFromMain`: `{ ahead, behind, baseSha, status: 'in_sync'|'ahead'|'behind'|'diverged'|'detached' }`,
     - `migrations`: список `drizzle/*.sql`, сверка с `drizzle/meta/_journal.json` (`journalInSync: boolean`, `untrackedSql[]`),
     - `expectedDockerTag`: `opora-web:<shortSha>`,
     - `dockerfileSafetyCheck`: проверка, что `Dockerfile` не копирует `.env*` и `docs/` исключена в `.dockerignore`,
     - `deployedSha` (`string | null`) и `deployedDiffWarning` (если передан `--deployed-url` и `deployedSha !== shortSha`),
     - `readyForRelease: boolean` и `blockers: string[]`.
   - Никакого авто-мёрджа веток!
3. **Наблюдаемость deployed SHA без секретов:**
   - В `Dockerfile` добавь `ARG APP_RELEASE_SHA=unknown` и `ENV APP_RELEASE_SHA=$APP_RELEASE_SHA` (плюс `ARG APP_BUILD_TIME=unknown`).
   - Создай read-only endpoint `src/app/api/health/route.ts`, отдающий HTTP 200 и `{ status: 'ok', releaseSha, buildTime }` с заголовком `Cache-Control: no-store` — строго без версий БД, env-переменных и PII.
   - Проверь `nginx/site.conf`: убедись, что `/api/health` не попадает в `proxy_cache`.
4. **Документация `docs/RELEASE.md`:**
   - Пошаговый чек-лист ручного релиза на VPS: `release:preflight --json` → `scripts/backup-db.sh` → `docker build --build-arg APP_RELEASE_SHA=$(git rev-parse --short HEAD) ...` → проверка `/api/health` → сброс `/var/cache/nginx/pseo`.
   - Точная процедура **Rollback** до предыдущего образа `opora-web:<prevSha>` и отката PostgreSQL из бэкапа при наличии миграций.
   - Инструкция по включению Branch Protection на `main` в GitHub (обязательный статус CI).

### Автотесты (Vitest)
- `scripts/release/preflight.test.ts`: парсинг `git status` и `rev-list`, проверка рассинхрона миграций (`readyForRelease: false`), проверка отсутствия секретов в JSON-выводе.
- `src/app/api/health/route.test.ts`: HTTP 200, `Cache-Control: no-store`, валидный JSON без утечки `process.env`.

### Приёмка (DoD)
- `npm run verify` и `npm run release:preflight -- --json` зелёные; никаких изменений на VPS.


```

### `[x]` SEO-04 (P1): Облегчённый SEO & Revenue Data Plane

- **Окно:** 16–27.12.2026 | **Зависимости:** `SEO-03` | **Оценка:** 8–12 ч агент / 2–3 ч человек *(OAuth)*.
- **Промпт для Builder-сессии:**

```
Задача SEO-04 (P1): реализовать read-only слой сбора SEO- и доходных данных (GSC + Яндекс Вебмастер v4 + Яндекс Метрика Reporting API + локальная атрибуция `click_logs`/`postbacks`) с единым каноническим ключом URL и расчётом `approved/paid revenue per organic session` без двойного счёта мультикликов.

### Файлы для анализа перед правками
- `src/db/schema.ts`, `src/db/index.ts`, `src/lib/env.ts`
- `src/lib/partner-tracking.ts`, `src/lib/partner-tracking-store.ts`, `services/leadgid-mcp/pilot.ts`
- `src/lib/pseo/urls.ts`

### Жёсткие архитектурные рамки (без over-engineering)
- Использовать **ТОЛЬКО Metrica Reporting API (`/stat/v1/data`)**; Metrica Logs API НЕ подключать.
- Nginx access logs в этой задаче НЕ парсить (перенесено в `SEO-10`).
- Платный Yandex Webmaster Enhanced Export (`pro/serp/queries/download/`) НЕ использовать по умолчанию (бесплатная квота 100 URL×дней/сутки < 180 URL).
- Все внешние адаптеры строго **READ-ONLY**.

### Требования к реализации
1. **Нормализация URL (`src/lib/analytics/canonical-url.ts`):**
   - `normalizeCanonicalPath(rawUrl: string): string` — приводит любые URL `opora-dolg.ru` (с http/https, www, trailing slash, `?ysclid=...`, `?utm_...`, `#hash`) к единому каноническому пути (например `/zaimy/na-30-dney`, корень `/`).
2. **Устойчивый HTTP-клиент (`src/lib/analytics/http-client.ts`):**
   - Таймаут (15с), rate limiter (конфигурируемый QPS/QPM на адаптер), bounded retry с exponential backoff + jitter строго для `429`, `408`, `5xx` и сетевых сбоев.
   - `401` / `403` НЕ ретраить: немедленный abort с типизированной `AnalyticsAuthError` для алерта.
   - Все ответы валидируются через Zod; при malformed JSON выбрасывается `AnalyticsSchemaError` без частичной записи в БД.
   - OAuth-секреты/ключи читаются опционально через `src/lib/env.ts` (сборка `next build` без них проходит) и маскируются во всех логах.
3. **Четыре read-only адаптера + фикстуры в `src/lib/analytics/__fixtures__/`:**
   - **`src/lib/analytics/gsc.ts`:**
     - `fetchGscSearchAnalytics`: два запроса — (1) `dimensions: ['date', 'page']` (полные итоги по URL включая anonymized queries) и (2) `dimensions: ['date', 'query', 'page', 'device']`; явный `rowLimit: 25000`, пагинация `startRow` (защита потолка 50 000 строк/день), `dataState: 'final'`, учёт Pacific Time (`America/Los_Angeles`) и скользящий перезабор `[watermark - 4d .. today - 3d]`.
     - `fetchGscUrlInspection`: инкрементальный опрос URL Inspection с предохранителем max 500 URL/запуск (квота API 2 000 QPD / 600 QPM).
   - **`src/lib/analytics/yandex-webmaster.ts`:**
     - `fetchYandexQueryAnalytics`: `POST /v4/user/{userId}/hosts/{hostId}/query-analytics/list` (`limit: 500`, `search_location: 'WEB_LOCATION'`) — два прохода: `text_indicator: 'URL'` и `text_indicator: 'QUERY'`. Выводить предупреждение `RETENTION_GAP_WARNING`, если с прошлого прогона прошло > 12 дней (окно API — ровно 14 дней!).
     - `fetchYandexIndexSamples`: `GET /search-urls/in-search/samples`, `GET /search-urls/events/samples` (`limit: 100`, пагинация), `GET /diagnostics/`, `GET /sitemaps/`.
   - **`src/lib/analytics/metrika-reporting.ts`:**
     - `GET https://api-metrika.yandex.net/stat/v1/data` (rate limit: макс. 2 параллельных, <= 30 req/мин при квоте 200 req/5 мин):
       - `dimensions=ym:s:date,ym:s:startURL,ym:s:lastsignTrafficSource,ym:s:deviceCategory`
       - `metrics=ym:s:visits,ym:s:users,ym:s:bounceRate,ym:s:pageDepth,ym:s:avgVisitDurationSeconds,ym:s:goal<OFFER_CLICK_ID>reaches`
       - отдельный органический срез и сводный срез по источникам.
   - **`src/lib/analytics/affiliate-attribution.ts`:**
     - Склейка локальных `click_logs` + `postbacks` по `clickId` с дедупликацией исходных визитов/сессий: 1 визит с 3 мультикликами считается как 1 уникальная outbound-сессия и 3 исходящих клика.
     - Поздние постбэки (через 14–30 дней) доатрибутируются к исходной дате и `canonicalPath` клика.
     - Расчёт: `outboundRate`, `approvedPerUniqueOutbound`, `approvedRevenuePerSession`, `paidRevenuePerSession`, `holdDaysMedian`, `rejectionRate`, `epcRub` (по URL, кластеру, офферу, сети) + `sampleSize` и `confidence: 'none'|'low'|'medium'|'high'`.
     - Строго: `pending` НЕ суммируется в `paidRevenue`; несопоставленные постбэки выносятся в `unmatchedReconciliationQueue`.
4. **Drizzle-миграция (`drizzle/0006_seo_warehouse.sql`):**
   - Таблицы с natural unique keys (идемпотентный upsert) и хранением всех timestamp в UTC:
     - `seo_sync_runs` (`runId`, `source`, `status`, `watermarkDate`, `rowsUpserted`, `errorCode`, `startedAt`, `finishedAt`),
     - `seo_search_daily` (`date`, `engine`, `canonicalPath`, `query` nullable для page-totals, `device`, `impressions`, `clicks`, `ctr`, `position`),
     - `seo_index_snapshots` (`checkedAt`, `engine`, `canonicalPath`, `verdict`, `excludedReason`, `canonicalDeclared`, `canonicalSelected`, `lastCrawlAt`),
     - `seo_metrika_daily` (`date`, `canonicalPath`, `trafficSource`, `device`, `visits`, `users`, `offerClickReaches`, `bounceRate`).
5. **CLI `scripts/seo/sync.ts` (`npm run seo:sync`):**
   - Флаги: `--sources gsc,yandex,metrika,affiliate`, `--from YYYY-MM-DD --to YYYY-MM-DD`, `--dry-run`, `--report-out tmp/seo-baseline.md` (JSON + Markdown).
   - Отсутствие кредов одного источника → статус `SKIPPED_NO_CREDENTIALS`, без падения остальных источников и без записи нулей.

### Автотесты (Vitest)
- Фикстурные тесты всех 4 адаптеров: 429 → bounded retry; 401/403 → immediate abort; malformed payload → Zod reject; повторный sync того же диапазона не удваивает строки; `--dry-run` не пишет в БД.
- Тесты `affiliate-attribution.ts`: мультиклик 3 оффера в 1 сессии = 1 сессия; late postback корректно обновляет статус; `pending` отделён от `paid`; unmatched в отдельной очереди.

### Приёмка (DoD)
- `npm run verify` зелёный, миграция `0006` чисто накатывается на PostgreSQL, `--dry-run` на фикстурах генерирует полный baseline-отчёт.


```

### `[x]` SEO-05 (P1): URL Inventory, Crawl-Surface QA и событийная очередь IndexNow

- **Окно:** 24–31.12.2026 | **Зависимости:** `SEO-04` | **Оценка:** 6–9 ч агент / 1–1,5 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-05 (P1): создать единый URL Inventory всех опубликованных страниц `opora-dolg.ru`, детерминированный аудит crawl-surface (`canonical`, `robots.txt`, `sitemap`, честный `lastmod`) и безопасную событийную очередь IndexNow (только NEW/UPDATED/DELETED по изменению `contentHash`).

### Файлы для анализа перед правками
- `src/lib/pseo/sitemap.ts`, `src/lib/pseo/urls.ts`, `src/lib/pseo/index-now.ts`, `src/lib/pseo/load-page.ts`
- `src/app/robots.txt/route.ts`, `src/app/sitemap.xml/route.ts` и все `sitemap-*.xml`
- `scripts/release-t5-18.ts`
- Таблицы SEO-04 (`seo_index_snapshots`, `seo_search_daily`).

### Требования к реализации
1. **URL Inventory (`src/lib/seo/url-inventory.ts`):**
   - Собирает полный перечень canonical URL из `pages` (`status = 'published'`), статических страниц (`/`, `/zaimy`, `/bankrotstvo`, `/scenarii`, `/kalkulyator`, `/about`, `/metodologiya`, `/contacts`, `/privacy`, встроенных калькуляторов) и XML-карт сайта.
   - По каждому URL выводит: `canonicalPath`, `cluster`, `wave`, `publishedAt`, `contentHash`, `activeOffersCount`, `hasEmptyShowcase`, `inSitemap`, `declaredCanonical`, `httpStatus`, `redirectChain`, `yandexInSearch`, `yandexExcludedReason` (точные 14 кодов Вебмастера: `LOW_QUALITY`, `DUPLICATE`, `NOT_CANONICAL`, `CLEAN_PARAMS`, `NO_INDEX` и др.), `googleVerdict`, `googleCanonical`, `lastCrawlAt`, `impressions28d`, `clicks28d`.
   - Классификация `indexHealthStatus` (детерминированная):
     `HEALTHY`, `DISCOVERED_NOT_CRAWLED`, `CRAWLED_NOT_INDEXED`, `DUPLICATE_CANONICAL`, `LOW_QUALITY_SIGNAL`, `TECHNICAL_BLOCK`, `NO_DEMAND_YET`, `UNKNOWN`.
   - **Инвариант:** отсутствие данных API или ошибка проверки ВСЕГДА дают `UNKNOWN` (никогда не «not indexed» и не `0`); любые `3xx`/`4xx`/`5xx`, `robots` mismatch или выпадение из sitemap блокируют `HEALTHY`.
2. **Crawl-Surface Audit & Честный `lastmod` (`src/lib/seo/crawl-audit.ts` + `scripts/seo/audit-index.ts`):**
   - Детерминированные проверки:
     - 100% совпадение множества published URL и всех `sitemap-*.xml` (0 черновиков/удалённых/редиректов в sitemap);
     - `robots.txt` содержит `Clean-param: ysclid&utm&etext`, разрешает обход всех индексируемых разделов, закрывает `/api/` и ссылается на `https://opora-dolg.ru/sitemap.xml`;
     - URL с рекламными/метрическими параметрами (`?ysclid=1&utm_source=yandex`) каноникализируются на чистый URL без query;
     - **Честный `lastmod`:** вычисление `contentHash` (SHA-256 от значимых полей: `title`, `description`, `h1`, основные секции, `faq`, список/условия активных офферов). Косметический деплой кода или пересборка контейнера НЕ меняют `lastmod` в `sitemap-*.xml`!
   - Скрипт `scripts/seo/audit-index.ts` (`npm run seo:audit-index`) формирует Markdown + JSON отчёт `tmp/index-audit.md` с отдельным срезом по волнам (`existing_55` vs `T5-18`) и по 63 страницам с `hasEmptyShowcase`.
3. **Безопасная событийная очередь IndexNow (`src/lib/seo/indexnow-queue.ts` + `scripts/seo/submit-indexnow.ts`):**
   - Таблица/журнал `seo_indexnow_events` (`canonicalPath`, `eventType: 'NEW'|'UPDATED'|'DELETED'`, `contentHash`, `batchId`, `httpStatus`, `submittedAt`).
   - В очередь попадают ТОЛЬКО URL, у которых изменился `contentHash` или статус публикации с момента последнего HTTP 200. Повторный запуск без изменений отправляет 0 URL.
   - По умолчанию строго `--dry-run`. Реальный HTTP POST разрешён ТОЛЬКО при `--execute` + env `HUMAN_APPROVAL=true`. Батчинг <= 1 000 URL за запрос. Google Indexing API не добавлять.

### Автотесты (Vitest)
- Тесты всех 8 статусов `url-inventory.ts` (API failure -> `UNKNOWN`; 301 в sitemap -> `TECHNICAL_BLOCK`; `LOW_QUALITY` -> `LOW_QUALITY_SIGNAL`).
- Тест `lastmod`: косметическая правка не меняет `contentHash` и `lastmod`; правка FAQ или ставки оффера обновляет `contentHash`.
- Тест `indexnow-queue`: `--dry-run` без HTTP; повтор того же `contentHash` игнорируется; `--execute` без `HUMAN_APPROVAL=true` падает с ошибкой.

### Приёмка (DoD)
- `npm run verify` и `npm run seo:audit-index` зелёные; внешних POST-запросов не выполнялось.


```

### `[x]` SEO-06 (P2): Антиканнибализация, функциональная уникальность, пересборка `/zaimy` и Opportunity Queue

- **Окно:** 04–16.01.2027 | **Зависимости:** `SEO-04`, `SEO-05` | **Оценка:** 7–11 ч агент / 1,5–2 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-06 (P2): построить детерминированный детектор каннибализации (`query × URL`), аудит функциональной уникальности 180 страниц поверх существующего `pseo-uniqueness.ts` (без vector embeddings), реструктурировать плоский блок 70+ ссылок на `/zaimy` и реализовать воспроизводимый скоринг `OpportunityScore`.

### Файлы для анализа перед правками
- `scripts/pseo-uniqueness.ts` и `scripts/check-uniqueness.ts`
- `src/app/zaimy/page.tsx`, `src/lib/mfo/intent-directory.ts`, `src/lib/mfo/related-intents.ts`
- `src/db/seed-mfo-intents.json`, `src/db/seed-scenarios.json`, `src/db/seed-calculators.json`
- Модули из SEO-04 и SEO-05.

### Требования к реализации
1. **Граф `query × URL` и детектор каннибализации (`src/lib/seo/cannibalization.ts`):**
   - По данным `seo_search_daily` за последние 28–60 дней строит двудольный граф `normalizedQuery <-> canonicalPath` раздельно по `google` и `yandex`.
   - Выявляет 6 категорий:
     - `CANNIBALIZATION`: >= 2 собственных URL ранжируются по одному запросу/кластеру с долей вторичного URL >= 15%;
     - `MULTI_INTENT_PAGE`: один URL собирает показы по 2+ разнородным коммерческим интентам;
     - `STRIKING_DISTANCE`: запросы на позициях 4–20 с реальными показами;
     - `CTR_GAP`: показы выше порога при CTR ниже ожидаемой кривой для текущей позиции;
     - `ZERO_IMPRESSIONS`: опубликованный и проиндексированный URL с 0 показов > 30 дней;
     - `UNPROVEN_MATRIX`: неопубликованные кандидаты из 420 страниц матрицы T5-19 (`evidence: 'matrix_only'`).
2. **Аудит функциональной уникальности (`src/lib/seo/value-audit.ts`):**
   - Использует существующий шингловый движок `scripts/pseo-uniqueness.ts` (без тяжёлых ML-эмбеддингов!) и дополняет его проверкой **реальной пользы**:
     - совпадение H1/title/ключевых токенов;
     - Jaccard-пересечение множества активных `offerId` на витринах пары страниц;
     - совпадение дефолтного состояния калькулятора (`amountRub`, `days`, `ilMode`);
     - наличие уникального utility/data-блока (`OverdueSimulator`, `EligibilityCheck`, `DocumentBuilder`, `LoanCardComparison`, локаль `uz`/`tg`/`ky`, региональные ПМ).
   - Формирует рекомендации `KEEP`, `IMPROVE`, `MERGE_CANDIDATE`, `NOINDEX_CANDIDATE` с обязательным полем `declaredValueProposition`. **Никаких автоматических merge/noindex — только diff-план для владельца.**
3. **Реструктуризация плоского каталога `/zaimy` и аудит перелинковки:**
   - В `src/lib/mfo/intent-directory.ts` и `src/app/zaimy/page.tsx` разбей неструктурированный список «Другие условия» (70+ ссылок вперемешку) на 8 чистых семантических групп: (1) По сумме, (2) По сроку (PDL и длинные IL), (3) Первый заём под 0% и новые/малоизвестные МФО, (4) Способы получения (СБП, МИР, ЮMoney, виртуальные карты), (5) Категории заёмщиков и условия, (6) Кредитные карты с грейс-периодом, (7) Рефинансирование и консолидация долгов, (8) Займы нерезидентам СНГ (RU + отдельный компактный подблок `uz`/`tg`/`ky`). Убери лишнее дублирование одних и тех же URL в нескольких секциях.
   - В `src/lib/seo/link-graph-audit.ts` проверь HTML-граф всех 180 страниц: `orphanUrls === 0`, глубина кликов от `/` или хаба <= 3–4, разнообразие анкоров (отсутствие шаблонного exact-match спама).
4. **Детерминированный `OpportunityScore` (`src/lib/seo/opportunity-score.ts`, `src/lib/seo/opportunity-config.ts`, `scripts/seo/build-opportunities.ts`):**
   - **LLM запрещён для числового скоринга** (допустим только для текстовой маркировки интента после детерминированной кластеризации, если потребуется).
   - Веса вынесены в конфиг. Факторы: `impressions`, `positionHeadroom` (пик в зоне 4–20), `ctrGap`, `clusterRevenuePerSession` (или proxy `outbound × cluster_epc` с флагом `isEstimate`), `activeOffersPenalty` (штраф за пустую витрину), `cannibalizationPenalty`, `evidenceConfidence` (`search_verified > external_export > matrix_only`).
   - Вывод отчёта `tmp/opportunity-queue.md` (+ JSON) с прозрачной формулой и вкладом каждого фактора по топ-N задачам (`IMPROVE` / `MERGE` / `CREATE`).

### Автотесты (Vitest)
- Синтетические фикстуры: 2 конкурирующих URL попадают в `CANNIBALIZATION`; матричный URL без поисковых данных получает `evidence: 'matrix_only'`; повторный расчёт с тем же входом даёт идентичный `OpportunityScore`.
- Тесты `intent-directory.test.ts` и `link-graph-audit.test.ts`: 0 сирот среди 180 URL, в каталоге `/zaimy` ни одна секция не превращается в плоскую простыню > 25 ссылок.

### Приёмка (DoD)
- `npm run verify` зелёный; мобильная вёрстка обновлённого `/zaimy` на 360px без горизонтального скролла; массовых merge/noindex не применялось.


```

### `[x]` SEO-07 (P2): Легковесный Evidence Layer, Content Refresh Scheduler и Metadata QA

- **Окно:** 15–28.01.2027 | **Зависимости:** `SEO-02` | **Оценка:** 6–10 ч агент / 1,5–2,5 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-07 (P2): разделить проверенные финансовые/правовые факты и формулировки LLM через лёгкий Evidence Layer, добавить мониторинг свежести условий и битых URL тарифов (Refresh Queue) и встроить автоматический Metadata QA в `npm run verify`.

### Файлы для анализа перед правками
- `src/lib/llm.ts`, `src/lib/schemas/pseo-page.ts`, `scripts/generate-pages.ts`
- `src/lib/offer-publication.ts`, `src/lib/mfo/cbr-complaints.ts`, `src/lib/finance/mfo-cap.ts`, `src/lib/finance/mfo-scoring.ts`
- `src/app/kalkulyator/proverka-545-fz/eligibility-check.tsx`, `src/components/mfo/overdue-simulator.tsx`

### Требования к реализации
1. **Легковесный Evidence Registry (`src/lib/content/evidence.ts`):**
   - Типизированный Zod-реестр структурированных фактов с источниками: `CBR_REGISTRY`, `CBR_COMPLAINTS`, `LENDER_TERMS`, `LAW_PRIMARY_SOURCE`, `PARTNER_FEED`.
   - Поля каждого факта: `id`, `value`, `unit`, `sourceType`, `sourceUrl`, `retrievedAt` (ISO UTC), `validFrom`, `validTo?`, `ttlDays`, `checksum` (SHA-256).
   - Обязательно зафиксировать и унифицировать по всему коду ключевые нормы 2026–2027 (со ссылками на номера ФЗ и статьи):
     - **545-ФЗ от 29.12.2025:** лимит переплаты 100% с 01.04.2026; не более 2 займов с ПСК >200% (01.10.2026–31.03.2027); с 01.04.2027 — не более 1 займа с ПСК >100% и **трёхдневный период охлаждения (оформление нового займа не ранее 4-го календарного дня после полного погашения)** — устранить разночтения «3 vs 4 дня» во всех компонентах и промптах;
     - **41-ФЗ от 01.04.2025:** обязательная ЕБС для МФК с 01.03.2026, для МКК с 01.03.2027;
     - **9-ФЗ от 13.02.2025:** период охлаждения 4 ч (50 000–200 000 ₽) и 48 ч (свыше 200 000 ₽) — унифицировать граничное правило для ровно 200 000 ₽ в `overdue-simulator.tsx` и сценариях со ссылкой на норму закона;
     - **161-ФЗ (ФинЦЕРТ):** 6 полей проверки (СБП, ИНН, паспорт, телефон, СНИЛС, банковский счёт).
2. **Защита от галлюцинации цифр (`src/lib/content/fact-guard.ts` + интеграция в `scripts/generate-pages.ts`):**
   - LLM получает сериализованный immutable-контекст фактов и не имеет права создавать новые числовые ставки, лимиты или даты законов.
   - Пост-валидатор `validateClaimsAgainstEvidence`:
     - блокирует упоминание «0%» в коммерческом блоке/H1/title, если у страницы нет активного оффера с действующим (непросроченным по TTL) `firstLoanPromotion`;
     - блокирует недоказуемые обещания «лучший», «гарантированно», «100% одобрение», «без отказа всем» (38-ФЗ + YMYL);
     - при просроченном факте (`retrievedAt + ttlDays < now`) скрывает просроченное промо-утверждение, добавляет URL в Refresh Queue и пишет warning.
   - Метка «Проверено <дата>» берётся исключительно из `retrievedAt` / `termsVerifiedAt`.
3. **Refresh & Decay Scheduler (`scripts/seo/check-freshness.ts` + `npm run seo:check-freshness`):**
   - Флаги: `--dry-run` (по умолчанию), опциональный `--check-urls` (rate-limited HEAD/GET проверка `officialTermsUrl` активных офферов на 200/3xx/404/timeout).
   - Триггеры очереди рефреша: (а) истёк TTL факта или `termsVerifiedAt` > 30 дней; (б) `officialTermsUrl` вернул 404/5xx; (в) падение показов >= 30% за 28д к пред. 28д; (г) новый высокочастотный запрос без покрытия в FAQ.
   - Сначала строится diff; неизменившиеся источники не переписывают текст и не трогают `lastmod`; любые material financial changes запрещено автопубликовать без `HUMAN_APPROVAL`.
4. **Metadata QA Gate (`scripts/seo/check-metadata.ts`, встроить в `npm run verify`):**
   - Проверяет все опубликованные и сид-страницы: уникальность `title` и `description` (0 дублей и шаблонных клонов), длины (`title` 35–68 симв., `description` 90–165 симв.), отсутствие стоп-фраз 38-ФЗ, валидность `lang`/`hreflang` на страницах СНГ (`ru`/`uz`/`tg`/`ky`).

### Автотесты (Vitest)
- Mock-LLM, пытающийся поменять ставку 0,8% на 0,5% или вставить «0%» без подтверждённой акции, отклоняется `fact-guard.ts`.
- Истёкший TTL факта поднимает alert и скрывает промо-бейдж.
- Повторный запуск `check-freshness` при неизменных данных даёт 0 diff и не меняет `lastmod`.
- Дубль `title` или фраза «100% одобрение» валит `check-metadata.ts`.

### Приёмка (DoD)
- `npm run verify` включает `check-metadata` и проходит целиком; 0 неподтверждённых финансовых claims.


```

### `[x]` SEO-08 (P2): Усиление утилит под окно ЦБ РФ (01.03 / 01.04.2027) и Linkable Assets для белого PR

- **Окно:** 01–15.02.2027 | **Зависимости:** `SEO-07` | **Оценка:** 6–10 ч агент / 3–5 ч человек *(PR)*.
- **Промпт для Builder-сессии:**

```
Задача SEO-08 (P2): доработать ключевые регуляторные инструменты (`F1` Чекер 545-ФЗ/ЕБС/161-ФЗ и базу жалоб ЦБ `F4`) до уровня цитируемых Linkable Assets с shareable URL-state (100% zero-PII), открытым экспортом CSV/JSON и embed-блоком — чтобы успеть к волне спроса 1 марта и 1 апреля 2027 года и запустить белый digital PR.

### Файлы для анализа перед правками
- `src/app/kalkulyator/proverka-545-fz/page.tsx` и `eligibility-check.tsx`
- `src/lib/mfo/cbr-complaints.ts`
- `src/app/metodologiya/page.tsx`
- `src/lib/content/evidence.ts` (из SEO-07)

### Требования к реализации
1. **Zero-PII Shareable URL State в `/kalkulyator/proverka-545-fz`:**
   - Поддержать восстановление состояния чекера из строгого whitelist query-параметров (Zod): `regime` (`2026 | 2027_mar | 2027_apr`), `activeExpensiveLoans` (`0..5`), `daysSinceClose` (`0..30`), `hasEbs` (`yes|no`), `hasSelfBan` (`yes|no`), `fincertRisk` (`yes|no`).
   - Кнопка «Скопировать ссылку на этот сценарий» с визуальным подтверждением.
   - **Защита 152-ФЗ и от дублей:** любые посторонние query-параметры (например `phone`, `name`, `inn`) полностью игнорируются и не попадают в DOM/логи; `<link rel="canonical">` всегда указывает на чистый `https://opora-dolg.ru/kalkulyator/proverka-545-fz`.
2. **Публичная страница-исследование `/issledovaniya/reforma-mfo-2026-2027` + экспорт датасета:**
   - Воспроизводимая из `evidence.ts` и `cbr-complaints.ts` сводка: (а) точная хронология ограничений ЦБ 2025–2027 (9-ФЗ, 31-ФЗ, 41-ФЗ ЕБС, 545-ФЗ, 161-ФЗ ФинЦЕРТ) со ссылками на законы; (б) открытая таблица рэнкинга жалоб ЦБ РФ с прозрачной методикой (строго официальные данные, 0 вымышленных цифр, полное прохождение `check:firewall`).
   - Read-only endpoint `src/app/api/datasets/mfo-reform-2027/route.ts` (`?format=csv|json`): отдаёт валидный CSV (UTF-8 с BOM для Excel) или JSON с метаданными первоисточников, датой проверки и полем `attribution: "https://opora-dolg.ru/issledovaniya/reforma-mfo-2026-2027"`. Без секретов и PII!
   - Компактный embed-блок «Встроить чек-лист реформы ЦБ 2027 на сайт/в статью» (чистый HTML-сниппет без трекинговых скриптов).
   - Добавить новый URL в `sitemap-site.xml` и перелинковать из `/kalkulyator/proverka-545-fz`, `/metodologiya` и профильных сценариев 545-ФЗ/41-ФЗ.
3. **Готовность к цитированию в Алисе AI и Google AI Overviews (без «GEO-хаков»):**
   - В верхней части страницы дать чёткий фактологический ответ по датам и границам применимости законов (без воды, переспама и скрытых ИИ-инструкций).
4. **Трекер видимости в Алисе AI (`docs/ALICE_AI_LOG.md`):**
   - Так как у инструмента Яндекс Вебмастера «Видимость сайта в Алисе AI» нет публичного API, создай чистый Markdown-шаблон еженедельной ручной фиксации (`Дата | SoV % | Тир (Топ-3/10/20/нет) | Цитируемые URL | Основные конкуренты в ответах`) + заметку с перечнем 5–10 качественных модерируемых площадок/форматов белого PR (без покупки ссылок).

### Автотесты (Vitest)
- Тест URL-state F1: валидные параметры восстанавливают форму; параметры с потенциальными ПДн (`?phone=7999...&name=Ivan`) отбрасываются; canonical чистый без query.
- Тест `/api/datasets/mfo-reform-2027`: валидный JSON и CSV, наличие `sourceUrl` и `retrievedAt`, прохождение `firewall-guard`.

### Приёмка (DoD)
- `npm run verify` зелёный; никаких выдуманных исследований, фейковых отзывов и покупки ссылок.


```

### `[x]` SEO-09 (P2): Evidence-Driven Wave Publisher (`180 → 600`) и Weekly Executive Report

- **Окно:** 16–28.02.2027 | **Зависимости:** `SEO-04`, `SEO-05`, `SEO-06`, `SEO-07` | **Оценка:** 7–11 ч агент / 1–2 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-09 (P2): заменить одноразовый скрипт `scripts/release-t5-18.ts` универсальным evidence-driven публикатором волн (`scripts/publish-wave.ts`) с конфигурируемым многомерным гейтом и реализовать еженедельный автоматический Executive SEO Report (`scripts/seo/weekly-report.ts`).

### Файлы для анализа перед правками
- `scripts/release-t5-18.ts`, `scripts/t5-18-wave.ts`, `scripts/import-pages.ts`
- Модули из SEO-04..SEO-07: `url-inventory.ts`, `cannibalization.ts`, `value-audit.ts`, `opportunity-score.ts`, `evidence.ts`, `indexnow-queue.ts`, `affiliate-attribution.ts`.

### Требования к реализации
1. **Многомерный конфигурируемый Wave Gate (`src/lib/seo/wave-gate.ts` + `src/lib/seo/wave-gate-config.ts`):**
   - Никакого хардкода «70% = абсолютная истина» в логике: все пороги вынесены в конфиг с явной пометкой «операционная гипотеза».
   - Проверка **предыдущей сопоставимой волны** (например `T5-18` перед `Wave_1`):
     1. `impressionCoverage`: доля URL с >= 1 поисковым показом к 60–90 дню (дефолт конфига `0.70`);
     2. `technicalFailureRate`: доля `TECHNICAL_BLOCK < 0.05`;
     3. `lowQualityRate`: доля `LOW_QUALITY_SIGNAL < 0.05`;
     4. `unresolvedCannibalization`: 0 критичных конфликтов в целевом кластере;
     5. `commercialReadiness`: >= 1 активный оффер для коммерческих категорий новой волны (калькуляторы/сценарии допускаются через флаг `allowToolOnlyCluster`);
     6. `revenueSignal`: при >= 30 органических outbound-сессий проверяется `approvedRevenuePerSession`; при меньшей выборке выводится proxy-оценка со строгим флагом `INSUFFICIENT_SAMPLE_ESTIMATE`.
   - Проверка **каждого кандидата URL** для Wave Manifest:
     - уникальный `distinctIntentCluster` (0 каннибализации с опубликованными);
     - пройден `check-uniqueness` (шинглы) + наличие уникального value-блока;
     - валидные факты `evidence.ts`, пройден `check-metadata` и `check:firewall`;
     - существует родительский хаб и путь <= 3–4 HTML-кликов;
     - `OpportunityScore >= minCandidateScore` (матричные кандидаты без доказанного спроса/источника получают явный `rejectReason`).
2. **Универсальный публикатор `scripts/publish-wave.ts` (`npm run pseo:publish`):**
   - Флаги: `--wave Wave_1`, `--clusters mfo_intent,scenario,calculator`, `--limit 50`, `--dry-run` (строго по умолчанию!), `--execute --approval-file <path>` (проверяет наличие явного JSON-артефакта одобрения от владельца с `wave`, `batchId`, `approvedBy`, `approvedAt`).
   - Создаёт `tmp/manifests/<wave>-<batchId>.json` (принятые URL, отклонённые URL с причинами, статус Wave Gate) и **rollback-артефакт** (прежние статусы URL в БД до релиза).
   - Идемпотентен: повторный запуск того же манифеста не создаёт дубли.
   - IndexNow НЕ вызывается автоматически внутри `publish-wave` без отдельного явного запуска `scripts/seo/submit-indexnow.ts --execute` + `HUMAN_APPROVAL=true`.
3. **Weekly Executive SEO Report (`scripts/seo/weekly-report.ts` + `npm run seo:report`):**
   - Генерирует `reports/weekly/YYYY-MM-DD.md` и `.json` из 10 разделов:
     1. Acquisition (GSC + Вебмастер + Метрика органика);
     2. Indexation (8 статусов `url-inventory.ts`, отдельно по `existing_55` и `T5-18`);
     3. Empty Showcases & Offer Health (кол-во пустых страниц, битые `officialTermsUrl`, просроченные `termsVerifiedAt`);
     4. Content Quality & Refresh Queue;
     5. Cannibalization Alerts;
     6. Affiliate Revenue & EPC-by-Cluster (`paid`, `approved`, `pending` раздельно, `sampleSize`, `confidence`);
     7. Top-10 Opportunities (`IMPROVE` / `MERGE` / `CREATE`);
     8. Alice AI Manual Log (последняя запись из `docs/ALICE_AI_LOG.md`, если есть);
     9. Spend Ledger (из локального JSON-файла учёта расходов, если задан);
     10. Stop / Go Decision Flags (машиночитаемые `GO` / `HOLD` / `STOP` с причиной и ссылкой на метрику).
   - **Инварианты отчёта:** каждая метрика содержит `current`, `prevComparablePeriod`, `cohort`, `sampleSize`, `confidence`, `sourceFreshness`; missing/stale API ВСЕГДА выводится как `UNKNOWN`, никогда не `0`; отчёт не совершает никаких автоматических действий.

### Автотесты (Vitest)
- Тесты Wave Gate: матричный URL без evidence отклоняется с `rejectReason`; дубль интента блокируется; `LOW_QUALITY_SIGNAL >= 5%` выставляет `HOLD`; `--execute` без `--approval-file` завершается ошибкой; проверка идемпотентности и rollback-артефакта.
- Тесты Weekly Report: отсутствие источника API -> `UNKNOWN` (не `0`); `pending` не попадает в `paidRevenue`.

### Приёмка (DoD)
- `npm run verify` зелёный; `npm run pseo:publish -- --wave Wave_1 --dry-run` и `npm run seo:report` выполняются детерминированно без публикаций и внешних записей.


```

### `[ ]` SEO-10 (P3): Production RUM (CWV), SEO Experiment Framework и Nginx Access Logs

- **Триггер старта:** строго после выхода на **≥ 3 000–5 000 органических визитов/мес** | **Зависимости:** `SEO-04`, `SEO-09` | **Оценка:** 15–24 ч агент / 3–5 ч человек.
- **Промпт для Builder-сессии:**

```
Задача SEO-10 (P3 — активировать ТОЛЬКО после достижения >= 3 000–5 000 органических визитов/мес): добавить zero-PII production RUM для Core Web Vitals (LCP, INP, CLS), регистр контролируемых SEO-экспериментов (cohort vs control) и агрегатор Nginx access logs для контроля crawl budget на 400–600 URL.

### Предусловие старта
Перед началом проверь последний `reports/weekly/*.json`: подтверди, что органический трафик >= 3 000 визитов/мес; при меньшем трафике остановись и сообщи, что статистической мощности недостаточно.

### Требования к реализации
1. **Zero-PII Production RUM и Performance Budgets (`src/lib/rum/`, `src/app/api/rum/route.ts`):**
   - Лёгкий клиентский сборщик LCP, INP, CLS с конфигурируемым sampling (20–50%), отправка через `navigator.sendBeacon` на `/api/rum`.
   - Строгое соответствие 152-ФЗ: принимать ТОЛЬКО `{ template: 'zaimy_intent'|'scenario'|'calculator'|'bfl_city'|'hub', device: 'mobile'|'desktop', metric: 'LCP'|'INP'|'CLS', value: number, rating: 'good'|'needs-improvement'|'poor' }` — никаких полных URL с query, IP, User-Agent или идентификаторов пользователя.
   - Отказоустойчивость: сбой `/api/rum` тихо гасится на клиенте и не влияет на UX или SSR.
   - Агрегация `p75` по шаблону и устройству в weekly-отчёте (ориентир >= 75% мобильных pageviews в `good`: LCP <= 2500ms, INP <= 200ms, CLS <= 0.1).
   - CI smoke-проверка: бюджет размера клиентского JS + проверка отсутствия CLS-регрессии (CLS < 0.1) на `/zaimy/na-30-dney` при `393×852`.
2. **SEO Experiment Registry (`src/lib/seo/experiments.ts` + `scripts/seo/eval-experiments.ts`):**
   - Zod-схема эксперимента: `id`, `hypothesis`, `type` (`title_description|internal_links|utility_block|content_refresh|template_layout`), `treatmentPaths[]`, `controlPaths[]`, `startDate`, `freezeWindowDays` (>= 28), `minSampleImpressions`, `primaryMetric`, `guardrails`, `stopRules`.
   - Жёсткие правила:
     - один URL не может быть одновременно в `treatmentPaths` двух несовместимых активных экспериментов;
     - **запрет клоакинга:** боты и пользователи получают абсолютно одинаковый HTML-контент (сравнение строго между когортами URL, не по User-Agent);
     - невозможно закрыть эксперимент статусом `WIN` до истечения `freezeWindowDays` и набора `minSampleImpressions` — до этого статус строго `INSUFFICIENT_DATA`;
     - оценка через difference-in-differences (отдельно `absoluteChange`, `relativeChange`, поправка на сезонность по control и `guardrailStatus`).
3. **Агрегатор Nginx Access Logs (`src/lib/analytics/server-log.ts`):**
   - Потоковый парсинг ротируемых логов без сохранения IP-адресов в БД — сразу агрегация по `(date, botFamily: 'googlebot'|'yandexbot'|'other_bot'|'human', canonicalPath, statusClass, medianTtfbMs)`.
   - Отчёт о перерасходе crawl budget на параметрические/404 URL и ответах > 500 мс для ботов.

### Автотесты (Vitest)
- RUM: запрос с query/PII отвергается Zod; ошибка сети не бросает исключение; корректный расчёт `p75`.
- Experiments: попытка выставить `WIN` раньше 28 дней отклоняется; пересечение `treatmentPaths` блокируется; отсутствует UA-ветвление.
- Server log parser: IP не сохраняются; корректное распознавание YandexBot и Googlebot.

### Приёмка (DoD)
- `npm run verify` зелёный; `weekly-report.ts` подхватывает секции CWV `p75`, активных экспериментов и статистики краулинга.


```

## 6. План действий на ближайшие 7 дней

1. **Дни 1–2 (**`SEO-01`**):** прогнать промпт `SEO-01` в Builder-сессии Cursor → Independent Diff-Review → деплой на VPS → выполнить `--check-key` и `--probe-url` для IndexNow (`202 → 200 OK`).
2. **Дни 3–5 (**`SEO-02` **+** `SEO-03`**):** удалить хеш-рейтинги `88–98%`, заменить `Product/AggregateOffer` на финансовый `ItemList`, усилить `/about` и `/metodologiya`, включить GitHub Actions CI.
3. **Параллельно (руками, 15 мин):** дожать ответы менеджеров LeadGid, Rafinad и Leads.su по заявкам на СНГ (`7530`, `7094`), кредитные карты (`6440`, `1967`) и кредиты/рефинанс (`6439`, `6598`, `2803`, `6212`) и залить одобренные через `npm run offer:sync`.
4. **Недели 2–3 (**`SEO-04` **+** `SEO-05`**):** настроить read-only OAuth (GSC, Вебмастер, Метрика) и запустить ежедневный `npm run seo:sync` **до истечения 14-дневного окна Вебмастера** по декабрьской волне `T5-18`.

## Журнал выполненных задач

*(Заполняется ИИ-агентом после прохождения* `npm run verify` *и Independent Diff-Review)*

### 2026-12-09 — SEO-01: Хотфикс прода, EmptyOffersFallback и верификация IndexNow (`4e1ce8f`)

- Проверены и закреплены хотфиксы: `calcSegment="comparison"` в `src/lib/partner-tracking.ts`, передача `metrikaCounterId` через `CalculatorTool` в `LoanCardComparison`, пресет `targetAmountRub=150000` для `refinance` в `src/db/seed-mfo-intents.json` и `src/db/generated-t5-18-pages.json`, а также исключение `docs/` и `tmp/` в `.dockerignore`.
- Добавлен компонент `EmptyOffersFallback` (`src/components/pseo/empty-offers-fallback.tsx`) для 4 контекстов (`non_resident` с локализацией `ru`/`uz`/`tg`/`ky`, `credit_card`, `refinance`, `bfl`), подключённый при `offers.length === 0` без рендера пустой `AggregateOffer` JSON-LD и без подстановки РФ-МФО нерезидентам; отделён сбой загрузки каталога (`null`) от пустой выдачи (`[]`).
- Добавлены идемпотентные CLI-скрипты `scripts/fix-refinance-presets.ts` (`--dry-run` по умолчанию, `--execute` с `HUMAN_APPROVAL=true`) и `scripts/seo/verify-indexnow.ts` (`--check-key` и `--probe-url --execute` с `HUMAN_APPROVAL=true`, без вывода ключа в stdout).
- Прошёл полный `npm run verify` (firewall, typecheck, lint, 34 тест-файла / 413 тестов, production build + postbuild) и независимый read-only diff-review (`APPROVE` для `695270d...4e1ce8f`). На VPS не деплоилось.

### 2026-12-09 — SEO-02: Удаление синтетического рейтинга 88–98%, Provenance, Schema.org и E-E-A-T (`0790920`)

- Полностью удалены `src/lib/mfo/offer-list-scores.ts`, `src/lib/mfo/__tests__/offer-list-scores.test.ts` и отображение «Рейтинг 87–98%» / «условный балл» в `OfferCard` и `MfoOfferList` (поиск `getOfferListScores` по `src/` — 0 совпадений). Внедрён детерминированный `src/lib/mfo/offer-match-facts.ts` (только проверяемые факты без подстановки `new Date()`).
- Создан `src/components/provenance-badge.tsx` и подключён на `/zaimy/[slug]`, `/scenarii/[slug]`, `/kalkulyator/[slug]` и четырёх страницах калькуляторов.
- Проведён аудит Schema.org: удалена розничная связка `Product` + `AggregateOffer` со страниц займов; добавлены `Organization` + `WebSite` в `src/app/layout.tsx`, `BreadcrumbList`, `CollectionPage` + `ItemList` (`LoanOrCredit`) на `/zaimy/[slug]`, `Article` с датами из БД на `/scenarii/[slug]` и `FAQPage` только при наличии видимого FAQ.
- Усилены разделы E-E-A-T на `/about` и `/metodologiya` без вымышленных экспертов. Прошли `npm run verify` (36 тест-файлов, 418 тестов) и независимый read-only diff-review (`APPROVE` для `d079217...0790920`). На VPS не деплоилось.

### 2026-12-09 — SEO-03: GitHub Actions CI, `preflight.ts`, `/api/health` и `docs/RELEASE.md` (`272e803`)

- Настроен CI в `.github/workflows/ci.yml` (`push`/`pull_request` в `main`, `workflow_dispatch`, Node 22, кэш npm, `npm ci`, `npm run verify` без прод-секретов, `npm run release:preflight -- --json`).
- Создан `scripts/release/preflight.ts` (npm-скрипт `release:preflight`) с Zod-валидацией, сверкой `drizzle/*.sql` и `drizzle/meta/_journal.json`, проверкой безопасности `Dockerfile`/`.dockerignore` и опциональным `--deployed-url` (по умолчанию без сети).
- Добавлена наблюдаемость deployed SHA: `ARG APP_RELEASE_SHA` / `APP_BUILD_TIME` в `Dockerfile`, read-only `GET /api/health` (`Cache-Control: no-store`, без утечки секретов и PII), `location = /api/health` с `proxy_cache off` в `nginx/site.conf` и документация `docs/RELEASE.md`.
- Прошли `npm run verify` (38 тест-файлов, 425 тестов), `npm run release:preflight -- --json` и независимый diff-review (`APPROVE` для `de78010...272e803`). Направлен на публикацию в `origin/main` и релиз на VPS.

### 2026-12-09 — SEO-04: Read-only SEO & Revenue Data Plane и миграция `0006` (`a756414`)

- Реализованы `normalizeCanonicalPath`, устойчивый HTTP-клиент (`AnalyticsHttpClient` с 429/408/5xx retry+jitter, немедленным abort на 401/403, Zod-валидацией и маскировкой секретов), 4 read-only адаптера (`gsc.ts`, `yandex-webmaster.ts`, `metrika-reporting.ts`, `affiliate-attribution.ts`) с фикстурами и дедупликацией нормализованных строк (`mergeSearchDailyRows`).
- Добавлена миграция `drizzle/0006_seo_warehouse.sql` (`seo_sync_runs`, `seo_search_daily`, `seo_index_snapshots`, `seo_metrika_daily`), таблицы в `src/db/schema.ts`, `warehouse-store.ts` и CLI `scripts/seo/sync.ts` (`npm run seo:sync`).
- Прошли `npm run verify` (40 тест-файлов, 435 тестов), `--dry-run --fixtures` с генерацией baseline-отчёта и независимый diff-review (`APPROVE` для `62e4dde...a756414`). Направлен на публикацию в `origin/main` и накатку миграции `0006` на VPS.

### 2026-12-09 — SEO-04-fix & Единый релиз SEO-01..SEO-04 на VPS (`3ea9483`)

- Устранены дефекты `SEO-04`: добавлен `drizzle/meta/0006_snapshot.json` и `.nullsNotDistinct()` в `schema.ts`, усилен `preflight.ts` проверкой снапшотов, для общесайтовых запросов Яндекса введена константа `__SITE_WIDE__`, в `affiliate-attribution.ts` добавлены `trafficScope: 'organic_only'` и 30-минутное окно группировки сессий без `sessionId`.
- Добавлена нативная поддержка `GSC_REFRESH_TOKEN` / Service Account в `resolveGscAccessToken`, обработаны `DEMAND` и `404 HOST_NOT_LOADED` в Яндекс Вебмастере, обновлены `.env.example` и `.gitignore`.
- Выкачен релиз `3ea9483` на VPS (`opora-web:3ea9483`), `/api/health` → `200`, IndexNow `--check-key` → `200`, `--probe-url` → `200 OK`, выполнен первый боевой `seo:sync` за `2026-12-01..2026-12-08` (`246` строк поиска, `59` строк Метрики, идемпотентность подтверждена), установлен ежедневный cron (`20 4 * * *`).

### 2026-12-09 — SEO-05: URL Inventory, Crawl-Surface QA и событийная очередь IndexNow (`074dd7b`)

- Реализован `src/lib/seo/url-inventory.ts` (14 кодов Вебмастера, 8 статусов `indexHealthStatus`, инвариант `UNKNOWN` при сбое или отсутствии данных API без приведения к `0`, блокировка `HEALTHY` при `3xx/4xx/5xx`, `robots` mismatch или выпадении из sitemap).
- Реализованы `src/lib/seo/content-hash.ts` (`computePageContentHash`, `resolveHonestLastmod`) и интеграция честного `lastmod` в `src/lib/pseo/sitemap.ts` с опорой на `seo_indexnow_events` и БД-таймстампы страниц/офферов.
- Реализован `src/lib/seo/crawl-audit.ts` и CLI `scripts/seo/audit-index.ts` (`npm run seo:audit-index`) с проверкой sitemap, `robots.txt` (`Clean-param`), query-каноникализации и срезами `existing_55` vs `T5-18` и `hasEmptyShowcase`.
- Добавлена миграция `drizzle/0007_seo_indexnow_events.sql` (`seo_indexnow_events`), модуль `src/lib/seo/indexnow-queue.ts` и CLI `scripts/seo/submit-indexnow.ts` (`--dry-run` по умолчанию, `--execute` только с `HUMAN_APPROVAL=true`, батчинг `<= 1000`).
- Прошли `npm run verify` (44 тест-файла, 455 тестов), `npm run seo:audit-index` (193 URL) и независимый read-only diff-review (`APPROVE`, `4d20c0d...074dd7b`). Направлен на публикацию в `origin/main` и релиз на VPS.

### 2026-12-09 — SEO-06: Антиканнибализация, функциональный аудит, `/zaimy` (8 групп) и `OpportunityScore` (`536307a`)

- Реализован `src/lib/seo/cannibalization.ts`: двудольный граф `normalizedQuery <-> canonicalPath` раздельно для `google` и `yandex`, детектор 6 категорий (`CANNIBALIZATION` с порогом доли >= 15%, `MULTI_INTENT_PAGE`, `STRIKING_DISTANCE`, `CTR_GAP`, `ZERO_IMPRESSIONS`, `UNPROVEN_MATRIX` с `evidence: 'matrix_only'`).
- Реализован `src/lib/seo/value-audit.ts` поверх `scripts/pseo-uniqueness.ts` (без ML-эмбеддингов): проверка H1/title-токенов, Jaccard-пересечения `activeOfferIds`, дефолтного состояния калькулятора и utility-блоков с рекомендациями `KEEP` / `IMPROVE` / `MERGE_CANDIDATE` / `NOINDEX_CANDIDATE` и `declaredValueProposition` (без авто-правок).
- Реструктурирован каталог `/zaimy` (`src/lib/mfo/intent-directory.ts`, `src/app/zaimy/page.tsx`): 8 семантических групп без дублирования URL между секциями (`<= 25` ссылок в каждой), компактный подблок `uz`/`tg`/`ky` внутри СНГ, mobile-first вёрстка на 360px. Добавлен `src/lib/seo/link-graph-audit.ts` (0 сирот среди 180 pSEO URL, `maxDepth <= 3`).
- Реализованы `src/lib/seo/opportunity-config.ts`, детерминированный `src/lib/seo/opportunity-score.ts` (без LLM) и CLI `scripts/seo/build-opportunities.ts` (`npm run seo:opportunities`) с отчётом `tmp/opportunity-queue.md` / `.json`.
- Прошли `npm run verify` (46 тест-файлов, 460 тестов), `npm run seo:opportunities -- --fixtures` и независимый diff-review (`APPROVE`, `470b5b8...536307a`). Направлен на публикацию в `origin/main` и релиз на VPS.

### 2026-12-09 — SEO-07: Evidence Layer, Fact Guard, Refresh Scheduler и Metadata QA (`897aa2c`)

- Реализован `src/lib/content/evidence.ts` (Zod-реестр 11 фактов с `CBR_REGISTRY`/`CBR_COMPLAINTS`/`LENDER_TERMS`/`LAW_PRIMARY_SOURCE`/`PARTNER_FEED`, SHA-256 `checksum`, `ttlDays`, `retrievedAt` без подстановки `new Date()`). Унифицированы формулы и формулировки 545-ФЗ (потолок 100%, лимит 2/1 займа, 3-дневное охлаждение / не ранее 4-го календарного дня), 41-ФЗ (ЕБС МФК/МКК), 9-ФЗ (4 ч до 200 000 ₽ включительно, 48 ч свыше 200 000 ₽) и 161-ФЗ (6 полей ФинЦЕРТ) в `evidence.ts`, `eligibility-check.tsx` и `overdue-simulator.tsx`.
- Реализован `src/lib/content/fact-guard.ts` (`validateClaimsAgainstEvidence`) и интегрирован в `src/lib/schemas/pseo-page.ts` (`immutableEvidence`) и `scripts/generate-pages.ts` (блокировка неподтверждённого `0%`, неразрешённых ставок и стоп-фраз 38-ФЗ с Unicode-границами, скрытие промо-бейджа при истёкшем TTL). Очищен `title` у `zaimy-luchshie-kreditnye-karty` в `src/db/generated-t5-18-pages.json`.
- Реализован `scripts/seo/check-freshness.ts` (`npm run seo:check-freshness`, `--dry-run` по умолчанию, `--check-urls` с `redirect: 'manual'` и bounded retry+jitter, 4 триггера очереди рефреша, 0 diff при повторном запуске) и `scripts/seo/check-metadata.ts` (`npm run seo:check-metadata`, встроен в `npm run verify`).
- Прошли `npm run verify` (180 страниц Metadata QA, 48 тест-файлов, 465 тестов), `npm run seo:check-freshness` и независимый diff-review (`APPROVE`, `3485437...897aa2c`). Направлен на публикацию в `origin/main` и релиз на VPS.

### 2026-12-09 — SEO-08: Linkable Assets (`F1` + база жалоб ЦБ), zero-PII URL-state, CSV/JSON API и `ALICE_AI_LOG.md` (`fdc41a7`)

- Реализован `src/lib/finance/eligibility-url-state.ts` (строгий Zod-whitelist 6 query-параметров: `regime`, `activeExpensiveLoans`, `daysSinceClose`, `hasEbs`, `hasSelfBan`, `fincertRisk`; посторонние/ПДн-параметры отбрасываются, self-canonical чистый). Интегрирован в `/kalkulyator/proverka-545-fz` с кнопкой «Скопировать ссылку на этот сценарий».
- Созданы публичная страница-исследование `/issledovaniya/reforma-mfo-2026-2027` (сводка дат, хронология 2025–2027 из `evidence.ts`, таблица жалоб из `cbr-complaints.ts`, embed-сниппет без трекеров `EmbedReformWidget`), read-only endpoint `GET /api/datasets/mfo-reform-2027?format=csv|json` (UTF-8 BOM для CSV, `attribution`, без ПДн) и перелинковка из `/kalkulyator/proverka-545-fz`, `/metodologiya` и `sitemap-site.xml`.
- Создан `docs/ALICE_AI_LOG.md` (шаблон еженедельной фиксации SoV и список площадок белого PR).
- Прошли `npm run verify` (50 тест-файлов, 470 тестов) и независимый diff-review (`APPROVE`, `488b55e...fdc41a7`). Направлен на публикацию в `origin/main` и релиз на VPS.

### 2026-12-09 — SEO-09: Evidence-Driven Wave Publisher (`180 → 600`) и Weekly Executive Report (`028efb0`)

- Реализован многомерный конфигурируемый Wave Gate (`src/lib/seo/wave-gate-config.ts`, `src/lib/seo/wave-gate.ts`) с явной пометкой `operationalHypothesis: true`: оценка предыдущей сопоставимой волны по 6 критериям (`impressionCoverage`, `technicalFailureRate`, `lowQualityRate`, `unresolvedCannibalization`, `commercialReadiness` с флагом `allowToolOnlyCluster`, `revenueSignal` с `INSUFFICIENT_SAMPLE_ESTIMATE` при `n < 30`) и покандидатная проверка (уникальность, value-блок, `evidence.ts`, Metadata QA, firewall, хаб/глубина <= 4, `OpportunityScore`, запрет `matrix_only` без доказанного спроса/источника).
- Реализован универсальный публикатор волн `scripts/publish-wave.ts` (`npm run pseo:publish`, `--dry-run` по умолчанию, `--execute --approval-file <path>` с Zod-валидацией и обязательным `DATABASE_URL`, `--gate-file` с Zod-валидацией, manifest + идемпотентный rollback-артефакт в `tmp/manifests/`, без автовызова IndexNow).
- Реализован еженедельный Executive SEO Report `scripts/seo/weekly-report.ts` (`npm run seo:report`) с генерацией `reports/weekly/YYYY-MM-DD.md` и `.json` из 10 разделов, разделением `paid`/`approved`/`pending` и строгим `UNKNOWN` при отсутствии/устаревании API-данных.
- Прошли `npm run verify` (51 тест-файл, 474 теста), `npm run pseo:publish -- --wave Wave_1 --dry-run`, `npm run seo:report` и независимый diff-review (`APPROVE`, `f8bee4b...028efb0`). Направлен на публикацию в `origin/main` и релиз на VPS.

### 2026-12-10 — SEO-09-fix (`8d6c0e0`), T5-16-audit (`1d55408`) и SEO-09-polish

- **SEO-09-fix (`8d6c0e0`):** исправлены 7 интеграционных дефектов по контуру SEO-05..SEO-09 (единый `run-seo-sync.sh`, корректные пути отчётов и синхронизация источников).
- **T5-16-audit (`1d55408`):** на боевом VPS выкачен релиз `1d55408` с поддержкой `goal_id = 0` и полным словарём 19 ИНН активных МФО в `src/lib/mfo/cbr-complaints.ts`; в `loadPublicOfferCatalogs()` видны все `30/30` активных офферов (`0` пустых витрин `mfo_intent`, все `/api/go/<offerId>` → `302`); закрыты пустые `terms_verified_at` у 6 МФО (обновлён `officialTermsUrl` `zaymovik-mfo`); пройдены 4 прогона `GSC URL Inspection` (`194/194` URL без `UNKNOWN`: `59 HEALTHY`, `129 CRAWLED_NOT_INDEXED`, `6 DISCOVERED_NOT_CRAWLED`).
- **SEO-09-polish:** в `/srv/opora/.env` исправлена опечатка `officialTermsUrl` у `vtb-karta-vozmozhnostey`, для `db-tools` подключены корневой и промежуточный сертификаты НУЦ Минцифры РФ через `NODE_EXTRA_CA_CERTS`, в `scripts/seo/check-freshness.ts` добавлены браузерные заголовки и fallback `HEAD -> GET` с `redirect: 'follow'` (`0` ложных `BROKEN_TERMS_URL`). В `scripts/seo/weekly-report.ts` подключён `evaluatePreviousWaveGate` по волне `T5-18` (вывод `[HOLD] Wave_1` вместо дефолтного `[GO]` при `impressionCoverage < 70%`), в `build-opportunities.ts` и `publish-wave.ts` исключены 4 статических калькулятора из `[CREATE]`, а в `scripts/seo/sync.ts` добавлено закрытие `db.$client.end()`. Настроен автосбор `latest-weekly.md` в утреннем cron и выполнена отправка диффа в `IndexNow`.
