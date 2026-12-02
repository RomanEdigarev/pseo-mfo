# MCP-сервер Leadgid для «Опоры»

Отдельный процесс Node.js предоставляет инструменты Leadgid через MCP по `stdio`. Он запускается локальным MCP-клиентом и использует `X-ACCOUNT-TOKEN` для запросов к Leadgid. Публичный сайт ведёт переходы через `/api/go` и принимает постбэки через `/api/postback`. [Документация Leadgid](https://my.leadgid.com/tools/api-docs) · [Транспорт MCP](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## Инструменты

| Инструмент | Аргументы и результат |
|---|---|
| `search_offers` | Каталог с фильтрами, сортировкой и пагинацией через `nextOffset`. `workWith=true` выбирает «Мои офферы». `lookup` возвращает справочник стран, валют, направлений, продуктов, трафика, целей, акций, конкурсов, выплат или статистики. |
| `lookup_offers` | Быстрый поиск по части названия или ID. |
| `get_offer` | Детали оффера по числовому ID из кабинета. Возвращает условия, статус подключения, оплачиваемые цели, ERID по умолчанию, трекинговые домены, посадочные и сетевые показатели. |
| `get_offer_metrics` | Дневные показатели за указанный месяц или последние дни, почасовые показатели за выбранный день и предыдущий. |
| `get_top_offers` | Рейтинг Leadgid по EPC. Передайте код страны, период и при необходимости ID продукта. |
| `list_tracking_domains` | Домены Leadgid и поддержка HTTPS. Можно указать направление. |
| `get_offer_redirects` | Читает глобальный редирект или переадресации отдельных офферов. |
| `generate_referral_link` | Генерирует маркированную HTTPS-ссылку на указанную площадку. В ответе возвращает ссылку и итоговый ERID. Поддерживает трекинговый домен, креатив, дополнительную посадочную и технические SubID. |
| `get_traffic_stats` | Агрегированные отчёты по кликам, лидам, выплатам и маркировке. Доступны выбор измерений и метрик, фильтры по офферам, целям, валютам и площадке, сортировка и конвертация валюты. |
| `get_conversion_summary` | Сводка по целям, статусам и валютам за указанные даты. Идентификаторы лидов и SubID в результат не попадают. |
| `get_payout_overview` | Баланс по валютам, ближайшие выплаты и достижение минимальной суммы. |
| `list_invoices` | Список счетов с пагинацией через `nextOffset`, валютой, суммой, периодами и статусом. |
| `get_invoice_status` | Детали отдельного счёта по ID. |
| `get_invoice_breakdown` | Разбивка счёта по офферам и целям или по ID партнёров. |
| `list_notifications` | `eventCatalog=true` возвращает коды и названия событий. Для ленты можно указать `events`, `unreadOnly`, `personalOnly` и `limit`. Метки прочтения и подписки в кабинете не меняются. |
| `reconcile_pilot` | `offerId`, `from`, `to` и опциональный `through` в формате `YYYY-MM-DD`. Возвращает число отмеченных кликов, первые и повторные выдачи, подтверждённое вознаграждение, оплату по счетам и расхождения с локальными постбэками. |

Данные Leadgid проходят фильтр проекта. Для публикации оператор сверяет разрешённые источники трафика, официальные условия кредитора и маркировку. Заявка на доступ к офферу и настройка постбэка выполняются в кабинете Leadgid. Активация карточки выполняется через каталог и приватную конфигурацию «Опоры». [Offers API](https://my.leadgid.com/tools/api-docs/offers/doc/ru) · [Stats API](https://my.leadgid.com/tools/api-docs/stats/doc/ru) · [Conversions API](https://my.leadgid.com/tools/api-docs/conversions/doc/ru) · [Payout API](https://my.leadgid.com/tools/api-docs/payout/doc/ru) · [Notifications API](https://my.leadgid.com/tools/api-docs/notifications/doc/ru)

### Маркированная ссылка

Передайте номер из кабинета Leadgid, например `{"offerId":"7555"}`. ID площадки берётся из `LEADGID_MCP_MARKING_PLATFORM_ID`. Для другой зарегистрированной площадки укажите `platformId` в вызове. Токен должен иметь доступ к Offers API. MCP передаёт `marking_link=true` и проверяет, что в ответе есть HTTPS-ссылка с этим номером оффера, запрошенной площадкой и ERID. Для выбранного креатива используйте ERID именно из ответа генератора. [Генерация ссылки в Offers API](https://my.leadgid.com/tools/api-docs/offers/doc/ru)

### Отчёт по трафику

Для `get_traffic_stats` укажите `from` и `to` в формате `YYYY-MM-DD`. Схема инструмента перечисляет допустимые измерения, метрики и поля сортировки. При денежной метрике MCP добавляет валюту в группировку, если конвертация не задана. Сводная денежная метрика без указанной валюты приходит как `null`. Если `rowCount` больше числа возвращённых строк, уточните период или фильтры. [Stats API](https://my.leadgid.com/tools/api-docs/stats/doc/ru)

## Локальный запуск

Установите зависимости из корня проекта через `npm ci`. Создайте приватный файл окружения за пределами репозитория и укажите в нём действующий токен Leadgid. Для генерации ссылок можно указать ID площадки по умолчанию. Для сверки пилота нужен отдельный доступ к PostgreSQL.

~~~dotenv
LEADGID_MCP_TOKEN=
LEADGID_MCP_MARKING_PLATFORM_ID=
LEADGID_MCP_DATABASE_URL=
LEADGID_MCP_PILOT_OFFERS_JSON='{}'
~~~

Для ручного запуска из корня проекта используйте команду ниже. Готовый процесс ожидает сообщения MCP на stdin.

~~~sh
node --env-file=/absolute/path/to/leadgid-mcp.env --import tsx services/leadgid-mcp/index.ts
~~~

Если значения уже передаются процессу через окружение, можно запустить `npm run --silent leadgid:mcp`.

Для подключения в Codex укажите абсолютные пути к исполняемому Node.js, файлу окружения и рабочей копии. Этот вариант работает при запуске Codex из любого каталога.

~~~sh
codex mcp add opora-leadgid -- /absolute/path/to/node \
  --env-file=/absolute/path/to/leadgid-mcp.env \
  --import /absolute/path/to/project/node_modules/tsx/dist/loader.mjs \
  /absolute/path/to/project/services/leadgid-mcp/index.ts
~~~

Другим локальным MCP-клиентам передайте те же `command` и `args`. Токен остаётся в приватном файле окружения и не передаётся агенту. [Подключение MCP к Codex](https://developers.openai.com/codex/mcp)

## Настройка сверки пилота

1. В `LEADGID_MCP_PILOT_OFFERS_JSON` задайте объект, где ключ — ID оффера Leadgid, а `slug` — соответствующее значение в `offers.slug`.
2. По контрольному переходу с постбэком проверьте, где отчёт Leadgid возвращает наш UUID. Укажите проверенное поле `clickSubid` со значением `subid1` или `subid4`.
3. Укажите подтверждённые в кабинете ID оплачиваемых целей в `firstGoalIds` и `repeatGoalIds`. Если оффер оплачивает только первую выдачу, оставьте `repeatGoalIds` пустым. Для фактически оплаченных счетов проверьте код статуса в ответе финансового API. При необходимости задайте `paidInvoiceStatuses`. По умолчанию распознаётся статус `paid`.
4. Укажите отдельный URL PostgreSQL с ролью, у которой есть права чтения перечисленных ниже колонок. Учетные данные боевого приложения для MCP не нужны.

Пример структуры с условным оффером и условными целями:

~~~json
{
  "123": {
    "slug": "pilot-mfo",
    "clickSubid": "subid1",
    "firstGoalIds": ["101"],
    "repeatGoalIds": ["102"],
    "paidInvoiceStatuses": ["paid"]
  }
}
~~~

Минимальные разрешения для заранее созданной роли `opora_mcp_reader`:

~~~sql
GRANT CONNECT ON DATABASE app_db TO opora_mcp_reader;
GRANT USAGE ON SCHEMA public TO opora_mcp_reader;
GRANT SELECT (id, slug, category) ON public.offers TO opora_mcp_reader;
GRANT SELECT (click_id, offer_id, campaign, created_at) ON public.click_logs TO opora_mcp_reader;
GRANT SELECT (click_id, lead_id, goal_id, status, payout_rub)
  ON public.leadgid_conversions TO opora_mcp_reader;
~~~

Сверка включает только клики кампании `opora-mfo-pilot` по выбранному офферу, включая 30 минут после окончания последнего дня привлечения. Границы считаются по Москве. `through` задаёт конец периода запроса конверсий, по умолчанию это текущая московская дата. Отчёт возвращает статусы, которые Leadgid отдаёт при запросе. [Конверсии Leadgid](https://my.leadgid.com/tools/api-docs/conversions/doc/ru)

Сумма `confirmedRub` включает подтверждённые оплачиваемые цели в рублях. `verifiedPaidRub` включает относящиеся к пилоту суммы конверсий в счётах, чей статус подтверждён как оплаченный. Если часть строк не привязалась к нашему UUID или статус счёта остался неизвестным, `paidRub` возвращается как `null`. При `totalsComplete=false` итог по конверсиям частичный. Фактическое поступление на банковский счёт можно дополнительно сверить по выписке. [Финансы Leadgid](https://my.leadgid.com/tools/api-docs/payout/doc/ru)

Пример запроса к агенту:

> Проверь, есть ли оффер № 2973 среди подключённых. Найди три резерва для российского МФО-пилота с оплатой за выдачу. Для каждого выведи условия трафика и отметь, что нужно сверить перед запуском.
