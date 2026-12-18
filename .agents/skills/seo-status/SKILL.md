---
name: seo-status
description: >-
  Check the current status of the SEO acceleration backlog (SEO-01 through SEO-10)
  in docs/SEO_ACCELERATION.md, verify git branch state and dependencies, and identify
  the next eligible task. Use when the user invokes /seo-status or asks what SEO task is next.
---

# SEO Acceleration Backlog Status (`/seo-status`)

Read-only status check for [docs/SEO_ACCELERATION.md](../../../docs/SEO_ACCELERATION.md). Do NOT edit files.

## Steps

1. Run `git status --short --branch` and `git fetch origin main` (if remote is reachable; otherwise note offline state).
2. Read the summary table (Section 2) and task headings (Section 5) in `docs/SEO_ACCELERATION.md`, plus `docs/TASKS.md` for completed items.
3. For each task `SEO-01` through `SEO-10`, check:
   - Status (`[ ]` vs `[x]`) and whether summary table and heading match.
   - Dependencies (e.g., `SEO-04` depends on `SEO-03`; `SEO-10` requires `>= 3,000` organic visits/month in the latest `reports/weekly/*.json`).
4. Summarize clearly:
   - Current git branch & dirty files (if any).
   - Completed vs open tasks (`SEO-01`..`SEO-10`).
   - **Next eligible task** to run with `/seo-run`.
   - Any active blockers or pending manual owner actions (e.g., OAuth setup, VPS deploy, CPA approvals).
