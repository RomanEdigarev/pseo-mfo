---
name: seo-run
description: >-
  Autonomously execute one task from docs/SEO_ACCELERATION.md (SEO-01 through SEO-10)
  end-to-end in Antigravity: preflight, branch setup, implementation, npm run verify,
  independent read-only diff-review via subagent, status/journal updates, push to origin/main,
  and production release on VPS (when reviewer returns APPROVE).
  Use when the user invokes /seo-run or asks to execute the next SEO acceleration task.
---

# Autonomous SEO Task Runner (`/seo-run`)

Execute strictly **ONE** task from [docs/SEO_ACCELERATION.md](../../../docs/SEO_ACCELERATION.md) per run, then stop.
If the user provides an ID (e.g. `/seo-run SEO-02`), work only on that task. Otherwise, select the first uncompleted `[ ]` task whose dependencies and preconditions are satisfied.

Use `update_steps` to track progress across the phases below.

---

## 1. Preflight & Task Selection

1. Read [AGENTS.md](../../../AGENTS.md), [docs/PRD.md](../../../docs/PRD.md), [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md), [docs/TASKS.md](../../../docs/TASKS.md), [docs/ROADMAP_600.md](../../../docs/ROADMAP_600.md), and [docs/SEO_ACCELERATION.md](../../../docs/SEO_ACCELERATION.md).
2. Run `git status --short --branch` and `git rev-parse --short HEAD`.
   - If the working tree has unexplained changes, stop and report them to the user.
   - If the user explicitly explained unrelated changes, leave them untouched and exclude them from commits; if they conflict with the task, stop and report the conflict.
3. Run `git fetch origin main`.
   - Determine task statuses `[ ]` / `[x]` from the summary table and task heading in `docs/SEO_ACCELERATION.md` on `origin/main` (or the local copy if `docs/SEO_ACCELERATION.md` is not yet tracked on `origin/main`, with user permission from step 2). Report any mismatch between the table and heading.
   - If the requested task is already `[x]` or blocked by unfinished dependencies, stop and explain why.
   - For `SEO-10`, verify the precondition in the latest `reports/weekly/*.json` (`>= 3,000` organic visits/month); stop if not met.
4. Check `docs/TASKS.md` and existing code for any partial work.
   - Start a fresh branch `codex/seo-xx` from `origin/main` (or continue an existing `codex/seo-xx` branch if it contains only changes for this task).
   - Record the base commit SHA as `baseSha`.
   - If the branch already has a local closing commit not yet in `origin/main`, resume from independent review (if verdict is missing) and publication.

---

## 2. Шаблон А: Системная шапка Builder-сессии (выполнять дословно)

````text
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
````

### Execution Steps
1. Briefly state the plan (files to change, migrations, tests, risks).
2. Implement the task requirements from `docs/SEO_ACCELERATION.md` and Vitest tests (including negative/edge cases). Test external writes and migrations on fixtures, mocks, or isolated local environments.
3. Run `npm run verify` (`check:firewall`, `typecheck`, `lint`, `test`, `build`) and all task-specific DoD checks. Fix any task-related failures and re-run. If a mandatory criterion cannot pass, stop and report the blocker while keeping `[ ]`.
4. Run `git diff --check` and create a local implementation commit staging only the task's files. Verify `git diff <baseSha>..HEAD` contains only changes for this task. Leave `[ ]` statuses open until independent review passes. Record `headSha`.

---

## 3. Independent Read-Only Diff Review (Шаблон Б)

Self-review does NOT replace independent review. Launch an isolated read-only subagent in a fresh context:

1. Define the reviewer subagent using `define_subagent`:
   - `Name`: `"seo-diff-review"`
   - `EnableWriteTools`: `false`
   - `EnableMCPTools`: `false`
   - `EnableSubagentTools`: `false`
   - `Description`: `"Independent Senior Reviewer and QA auditor for SEO-XX diff review (read-only)."`
   - `SystemPrompt` (передать **дословно Шаблон Б**):

````text
Ты независимый Senior Reviewer и QA-аудитор репозитория romanedigarev/pseo-mfo. Твоя задача — найти баги, регрессии, скрытые допущения, нарушения firewall/152-ФЗ/38-ФЗ и пробелы в критериях приёмки. Код НЕ редактируй.

Прочитай `AGENTS.md`, критерии приёмки задачи <TASK_ID> в `docs/SEO_ACCELERATION.md` и проанализируй `git diff <baseSha>...<headSha>` для переданных SHA. Проверь по четырём осям:
1. Безопасность и комплаенс: firewall по правилам `AGENTS.md`, отсутствие секретов в коде/логах, отсутствие PII (152-ФЗ), отсутствие `any`, корректность маркировки 38-ФЗ.
2. Надёжность: `--dry-run` гарантированно не делает внешних записей; 429/5xx имеют bounded retry + jitter; 401/403 сразу останавливают job; отсутствие данных API маркируется `UNKNOWN`, а не `0`.
3. SEO и UX: мобильная вёрстка 360px/393px (на `/zaimy/*` кнопка первой карточки выше сгиба), отсутствие горизонтального скролла, валидный SSR и self-canonical.
4. Качество тестов: проверяют реальную логику и негативные сценарии, а не тривиальные моки.

Выведи `taskId`, `baseSha`, `headSha`, список находок (`BLOCKER` / `MAJOR` / `MINOR`, файл, строка, причина) и итоговый вердикт: `APPROVE` или `REQUEST_CHANGES`.
````

2. Invoke it via `invoke_subagent` (`TypeName: "seo-diff-review"`, `Role: "Independent Diff Reviewer"`, `Model: "inherit"`) passing **only** `taskId`, `baseSha`, and `headSha`. Wait for the verdict without polling.
   - If subagent invocation is unavailable, keep the task `[ ]`, output Шаблон Б instructions for a separate chat, and stop.
3. If the verdict is `REQUEST_CHANGES`:
   - Fix valid findings, re-run `npm run verify`, commit the fixes (updating `headSha`), and re-run `invoke_subagent` for the new `baseSha..headSha` pair.
   - If a finding blocks progress, report it and keep `[ ]`.

---

## 4. Closing, Publication to `origin/main` & Production Release

Only after `npm run verify` is green, DoD criteria are met, and the independent reviewer returned `APPROVE`:

1. Update `[ ]` -> `[x]` in `docs/SEO_ACCELERATION.md` (both summary table and task heading).
2. Sync the task status in `docs/TASKS.md` (add an entry before the journal if not present) and append a log entry to both journals (`docs/TASKS.md` and `docs/SEO_ACCELERATION.md`) with date, `taskId`, verification results, and reviewed `headSha`. Leave all other task statuses untouched.
   - Note: if committing status updates would sweep in unrelated user edits, ask the user for confirmation before committing/pushing.
3. Run `npm run verify` again and commit the status/journal updates as a separate local commit (`publishSha`). If final verification fails, keep `[ ]` and stop.
4. Check `git diff <headSha>..<publishSha>` — only status checkboxes and journal entries for this task are allowed.
5. Run `git fetch origin main` and compare `origin/main` against `baseSha`:
   - If `origin/main` moved, rebase/cherry-pick only this task's commits onto the new `origin/main` and repeat `npm run verify`, independent review, and closing. If a conflict cannot be safely resolved within the task scope, keep the branch and report.
6. Push automatically without `--force`:
   ```bash
   git push origin <publishSha>:refs/heads/main
   ```
   - If push is rejected due to branch protection or permissions, keep the branch and report the exact reason (and skip production deploy).
7. Confirm publication:
   ```bash
   git fetch origin main && git merge-base --is-ancestor <publishSha> origin/main
   ```

---

## 5. Production Release on VPS (`186.246.14.168`)

Only after Step 4 confirms `publishSha` is in `origin/main` and the independent reviewer returned `APPROVE`:

1. Create a rollback directory on VPS, back up PostgreSQL, and save the current `compose.override.yml`:
   ```bash
   ssh -o BatchMode=yes root@186.246.14.168 'cd /srv/opora && mkdir -p .rollback-<task>-<shortSha> && ./scripts/backup-db.sh /srv/opora/.rollback-<task>-<shortSha> && cp compose.override.yml .rollback-<task>-<shortSha>/compose.override.yml'
   ```
2. Upload the clean `git archive` of `<publishSha>` to `/srv/opora/<task>-release-<shortSha>` and build the `web` and `db-tools` images (`--build-arg APP_RELEASE_SHA=<shortSha>` if supported by `Dockerfile`):
   ```bash
   git archive --format=tar.gz <publishSha> | ssh -o BatchMode=yes root@186.246.14.168 'rm -rf /srv/opora/<task>-release-<shortSha> && mkdir -p /srv/opora/<task>-release-<shortSha> && tar -xzf - -C /srv/opora/<task>-release-<shortSha>'
   ssh -o BatchMode=yes root@186.246.14.168 'cd /srv/opora/<task>-release-<shortSha> && docker build -t opora-web:<task>-<shortSha> . && docker build --target db-tools -t opora-db-tools:<task>-<shortSha> .'
   ```
3. Update `/srv/opora/compose.override.yml` to `opora-web:<task>-<shortSha>` and `opora-db-tools:<task>-<shortSha>`, restart `web`, clear Nginx cache, and reload Nginx:
   ```bash
   ssh -o BatchMode=yes root@186.246.14.168 'cd /srv/opora && cat << "EOF" > compose.override.yml
   services:
     web:
       image: opora-web:<task>-<shortSha>
       pull_policy: never
     db-tools:
       image: opora-db-tools:<task>-<shortSha>
       pull_policy: never
   EOF
   docker compose up -d web && rm -rf /var/cache/nginx/pseo/* && nginx -t && nginx -s reload'
   ```
4. Smoke-check HTTP `200` on `http://127.0.0.1:3000/` and key routes affected by the task (plus `/api/health` once implemented).
5. Keep external API/IndexNow `--execute` jobs and destructive DB migrations gated behind explicit `HUMAN_APPROVAL=true` unless already authorized by the user.

---

## 6. Evidence Report (Required Output)

End your response with the structured **Evidence Report** from Template A:
- `taskId`, `branch`, `baseSha`, `headSha`, `publishSha`
- `changedFiles` and `migrations`
- `verificationCommands` (exact `npm run verify` results: firewall, typecheck, lint, test count, build)
- `negativeTestsAdded`
- `reviewVerdict` (`APPROVE` / `REQUEST_CHANGES` + summary)
- `externalWritesExecuted` (include confirmed `origin/main` push + SHA, VPS release tag, DB backup path, or `none`)
- `knownRisksAndLimits`
- `rollbackProcedure`
- `humanApprovalRequired` (e.g., OAuth setup, IndexNow `--execute`)
