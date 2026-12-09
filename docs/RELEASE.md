# Релиз и откат (VPS `opora-dolg.ru`)

## 1. Настройка Branch Protection на `main` (GitHub)

В репозитории **Settings → Branches → Branch protection rules** для ветки `main` включите:
- **Require a pull request before merging** (опционально для PR-потока).
- **Require status checks to pass before merging**:
  - Обязательный check: `Verify (firewall, typecheck, lint, test, build)` (workflow `.github/workflows/ci.yml`).
- **Do not allow bypassing the above settings**.
- **Disable force pushes** и **Disable deletions**.

---

## 2. Пошаговый чек-лист ручного релиза на VPS

1. **Локальный preflight (без сетевых вызовов по умолчанию):**
   ```bash
   npm run verify
   npm run release:preflight -- --json
   ```
   При необходимости сравнить локальный `HEAD` с текущим продом:
   ```bash
   npm run release:preflight -- --json --deployed-url https://opora-dolg.ru/api/health
   ```
   Убедитесь, что `readyForRelease: true` и `migrations.journalInSync: true`.

2. **Резервная копия БД и конфигурации на VPS (`/srv/opora`):**
   ```bash
   SHORT_SHA=$(git rev-parse --short=7 HEAD)
   ssh root@186.246.14.168 "cd /srv/opora && mkdir -p .rollback-${SHORT_SHA} && ./scripts/backup-db.sh /srv/opora/.rollback-${SHORT_SHA} && cp compose.override.yml .rollback-${SHORT_SHA}/compose.override.yml"
   ```

3. **Доставка чистого архива и сборка Docker-образа с SHA:**
   ```bash
   BUILD_TIME=$(date -u +%Y-%m-%dT%H:%M:%SZ)
   git archive --format=tar.gz HEAD | ssh root@186.246.14.168 "rm -rf /srv/opora/release-${SHORT_SHA} && mkdir -p /srv/opora/release-${SHORT_SHA} && tar -xzf - -C /srv/opora/release-${SHORT_SHA}"
   ssh root@186.246.14.168 "cd /srv/opora/release-${SHORT_SHA} && docker build --build-arg APP_RELEASE_SHA=${SHORT_SHA} --build-arg APP_BUILD_TIME=${BUILD_TIME} -t opora-web:${SHORT_SHA} . && docker build --target db-tools -t opora-db-tools:${SHORT_SHA} ."
   ```

4. **Миграции БД (только если в релизе есть новые файлы `drizzle/*.sql`):**
   ```bash
   ssh root@186.246.14.168 "cd /srv/opora && docker compose --profile tools run --rm db-tools npm run db:migrate"
   ```

5. **Переключение контейнера `web` и сброс кэша Nginx:**
   ```bash
   ssh root@186.246.14.168 "cd /srv/opora && cat << 'EOF' > compose.override.yml
   services:
     web:
       image: opora-web:${SHORT_SHA}
       pull_policy: never
     db-tools:
       image: opora-db-tools:${SHORT_SHA}
       pull_policy: never
   EOF
   docker compose up -d web && rm -rf /var/cache/nginx/pseo/* && nginx -t && nginx -s reload"
   ```

6. **Проверка `/api/health` и ключевых маршрутов:**
   ```bash
   curl -fsS -D - https://opora-dolg.ru/api/health
   # Ожидается: HTTP 200, Cache-Control: no-store, {"status":"ok","releaseSha":"<SHORT_SHA>","buildTime":"..."}
   ```

---

## 3. Процедура отката (Rollback)

### А. Быстрый откат приложения (без отката миграций БД)
```bash
ssh root@186.246.14.168 "cd /srv/opora && cp .rollback-${SHORT_SHA}/compose.override.yml compose.override.yml && docker compose up -d web && rm -rf /var/cache/nginx/pseo/* && nginx -s reload"
curl -fsS https://opora-dolg.ru/api/health
```
При необходимости переключения на конкретный предыдущий тег `opora-web:<prevSha>`:
укажите `image: opora-web:<prevSha>` в `/srv/opora/compose.override.yml`, выполните `docker compose up -d web` и очистите `/var/cache/nginx/pseo/*`.

### Б. Откат PostgreSQL из бэкапа (если в релизе применялись миграции)
1. Остановите `web`, чтобы исключить запись в БД во время восстановления:
   ```bash
   ssh root@186.246.14.168 "cd /srv/opora && docker compose stop web"
   ```
2. Восстановите дамп из `.rollback-${SHORT_SHA}/app-db-*.dump`:
   ```bash
   ssh root@186.246.14.168 "cd /srv/opora && DUMP=\$(ls -1t .rollback-${SHORT_SHA}/app-db-*.dump | head -n 1) && docker compose exec -T db pg_restore --clean --if-exists --no-owner --username=app --dbname=app_db < \"\$DUMP\""
   ```
3. Восстановите `compose.override.yml` на предыдущий образ `opora-web:<prevSha>`, запустите `docker compose up -d web`, сбросьте `/var/cache/nginx/pseo/*` и проверьте `/api/health`.
