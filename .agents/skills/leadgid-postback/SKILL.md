---
name: leadgid-postback
description: >-
  Autonomously configure, activate, and end-to-end test an individual Leadgid postback
  for an "Опора" offer by its Leadgid offer ID: verify goals and ERID via opora-leadgid MCP,
  sync OFFER_PARTNERS_JSON and offers on VPS over SSH, configure the postback from reference
  #52126 in Leadgid via browser subagent, perform a showcase control click-through, run the
  Leadgid postback tester, and verify click_logs and leadgid_conversions in PostgreSQL.
  Use when the user invokes /leadgid-postback or asks to configure/test a Leadgid postback
  for an offer ID.
---

# Leadgid Postback Setup & E2E Verification (`/leadgid-postback`)

Configure and verify an individual Leadgid postback for the requested Leadgid offer ID (e.g. `/leadgid-postback 7530`).
If the user also specifies a DB `slug`, use it; otherwise locate the matching row in `offers` on the VPS.

Use `update_steps` to track progress across the phases below.

## Security & Privacy Rules (Strict)

- **Never** print, log, or echo `secret=` query parameters, `.env` secrets, or tokens in responses or files. Always mask as `[REDACTED]`.
- In the browser, **never** fill or submit any loan application form on the lender's landing page — stop as soon as the landing page loads with an empty form.
- **Never** bypass login screens or CAPTCHAs; if Leadgid asks for login/CAPTCHA, stop and ask the user.
- Do **not** delete test DB records (`click_logs`, `leadgid_conversions`) automatically unless the user explicitly asks — return their exact IDs for cleanup.

---

## 1. Verify Offer via `opora-leadgid` MCP

1. Read [docs/LEADGID-POSTBACKS.md](../../../docs/LEADGID-POSTBACKS.md) for the project contract.
2. Call `opora-leadgid` → `get_offer` with `{"offerId": "<OFFER_ID>"}`.
   - Confirm `status === "active"`, `affiliateStatus === "approved"`, and `inMyOffers === true`. If not approved/connected, stop and report the current status.
   - List all payable `goals` (`id`, `name`, `payout`, `currency`). Explicitly note whether first and repeat issuance are separated in the tariff.
3. Call `opora-leadgid` → `generate_referral_link` with `{"offerId": "<OFFER_ID>"}` to get the exact `link` (`affiliateUrl`) and `erid`.

---

## 2. Sync `offers` & `OFFER_PARTNERS_JSON` on VPS

Connect via SSH to `root@186.246.14.168` in `/srv/opora`:

1. Inspect `offers` in PostgreSQL (`docker compose exec -T db psql -U app -d app_db`) for the target offer (`id`, `slug`, `title`, `is_active`, `erid`, `affiliate_url`, `mfo_scoring_terms`, `min_amount_rub`, `max_amount_rub`, `min_term_days`, `max_term_days`, `category`, `payout_methods`).
2. Inspect `OFFER_PARTNERS_JSON` inside the live `web` container (`docker compose exec -T web node -e ...`) for that `slug`.
3. Ensure both satisfy [src/lib/offer-publication.ts](../../../src/lib/offer-publication.ts) and [src/lib/mfo/catalog.ts](../../../src/lib/mfo/catalog.ts):
   - In `OFFER_PARTNERS_JSON[slug]`:
     - `network`: `"leadgid"`
     - `affiliateUrl`: exact `link` from `generate_referral_link`
     - `erid`: exact `erid` from `generate_referral_link` (must match `offers.erid`)
     - `leadgid.payoutGoalIds`: array of string IDs for all payable goals (e.g. `["12365", "12366"]`)
     - For `category === "mfo"`, `mfo`: `{ trafficSources, firstIssuance, repeatIssuance, confirmationDays }`
   - In `offers` table:
     - `erid`, `affiliate_url`, `is_active = true`
     - `psk_text` and `rate_text` contain `%`
     - For `mfo`, `mfo_scoring_terms` is valid JSON with at least `{"officialTermsUrl": "<url distinct from affiliateUrl>"}`.
4. If `/srv/opora/.env` needs an update:
   - Back up `.env` first (`cp .env .env.bak-<OFFER_ID>`).
   - Update `OFFER_PARTNERS_JSON` safely (preserve single-quote wrapping and other env vars).
   - Run `docker compose up -d web`.
5. If `offers` or `web` changed, clear Nginx cache and reload:
   `rm -rf /var/cache/nginx/pseo/* && nginx -s reload`
   Verify health: `curl -fsS https://opora-dolg.ru/api/health`.

---

## 3. Configure Postback in Leadgid (`browser` subagent)

Delegate to `browser` subagent:

1. Open `https://my.leadgid.com/offers/6769/postback` and copy the full URL from reference postback `#52126` (containing `secret` and Leadgid macros) in browser context without printing `secret`.
2. Open `https://my.leadgid.com/offers/<OFFER_ID>/postback`.
3. Check if an enabled «Опора» individual postback already exists without conflicting duplicates. If not, create/enable it:
   - **URL**: reference URL from `#52126`, method **GET**
   - **Цель**: specific payable goal (if only one) or **Любая** (if multiple payable goals)
   - **События**: **Новая конверсия** and **Обновление статуса** (plus **Обновление выплаты** if present)
   - **Статусы**: all three (`Подлежит оплате` / `approved`, `На проверке` / `pending`, `Отклонён` / `rejected`)
4. Save and record the postback ID.

---

## 4. Control Click-Through from Showcase (`browser` subagent)

1. Identify a showcase page on `https://opora-dolg.ru` where the card is rendered given its `min_term_days` / `max_term_days` / `min_amount_rub` / `max_amount_rub` (e.g. `/zaimy/onlayn-na-kartu`, `/zaimy/na-30-dney`, `/zaimy/na-14-dney`, `/zaimy/nerezidentam`). Quick-check presence with `curl -fsS` if needed.
2. In a new browser tab with Network recording enabled, click the CTA on the target card (expanding «Ещё предложения» if needed) and **stop immediately** when the lender's landing page loads with an empty form.
3. From Network logs, verify:
   - `/api/go/<id>` returned `HTTP 302`
   - Tracking request to Leadgid (`go.leadgid.ru`, etc.) has `offer_id=<OFFER_ID>` and `aff_sub === aff_sub4` (UUID).

---

## 5. Run Leadgid Postback Tester (`browser` subagent)

1. Switch to `https://my.leadgid.com/offers/<OFFER_ID>/postback` and open the tester modal for the saved postback.
2. For each payable goal (using a **fresh positive numeric `lead_id`** per goal), submit:
   - **Статус конверсии**: `На проверке` (`pending`)
   - **Тип события**: `Новая конверсия`
   - `aff_sub`: UUID from Step 4
   - `lead_id`: unique positive integer
   - `goal_id`: payable goal ID
   - `payout`: `0.00`
   - `currency`: `RUB`
3. Record HTTP status (expect `200`), response body (expect `{"ok":true}`), and Moscow time.

---

## 6. Verify in PostgreSQL & Report

1. Query VPS PostgreSQL for `click_id = '<aff_sub>'`:
   - `click_logs`: verify `id`, `offer_id`, `network = 'leadgid'`, `leadgid_payout_goal_ids`, `status = 'pending'`, `payout_rub = 0.00`.
   - `leadgid_conversions`: verify `id`, `lead_id`, `goal_id`, `status = 'pending'`, `payout_rub = 0.00`.
2. Present a concise final report containing:
   - Offer summary (connection status, payable goals, first vs repeat issuance);
   - Postback summary table (`https://my.leadgid.com/offers/<OFFER_ID>/postback`, postback ID, reference `#52126`, goal, events, statuses, tester values);
   - What was confirmed by the Leadgid tester vs PostgreSQL verification;
   - Exact DB record IDs (`leadgid_conversions.id`, `click_logs.id`) for cleanup.

---

## 7. Publish to Git (When All Checks Pass)

If all previous steps succeeded (`HTTP 200` with `{"ok":true}` in Leadgid tester and verified in PostgreSQL):

1. Check `git status --short`.
   - Never stage or commit `.env*`, secrets, `reports/`, or unrelated dirty files.
   - Only stage tracked/intentional repository changes related to the offer (for example `src/db/seed-offers.json` or documentation updates, if modified).
2. If there are repository changes to commit:
   - Run `npm run verify` (mandatory per [AGENTS.md](../../../AGENTS.md)) and confirm it passes.
   - Commit the offer-related changes with a clear message (e.g. `chore(offers): configure leadgid postback for offer <OFFER_ID>`) and push to `origin` (`git push origin HEAD`).
3. If all changes were external only (VPS `.env`, VPS PostgreSQL, Leadgid cabinet) and there are no offer-related changes in the repo, report that no git commit was needed.
