#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"

VPS_HOST="${VPS_HOST:-root@186.246.14.168}"
VPS_DIR="${VPS_DIR:-/srv/opora}"
REPORT_DATE="${REPORT_DATE:-$(date -u +%Y-%m-%d)}"

LOCAL_WEEKLY_DIR="$ROOT_DIR/reports/weekly"
LOCAL_TMP_DIR="$ROOT_DIR/reports/tmp"
LOCAL_FILE="$LOCAL_WEEKLY_DIR/$REPORT_DATE.md"
REMOTE_FILE="$VPS_DIR/reports/weekly/$REPORT_DATE.md"

mkdir -p "$LOCAL_WEEKLY_DIR" "$LOCAL_TMP_DIR"

echo "Running seo:report on $VPS_HOST ($REPORT_DATE)..."
ssh -o BatchMode=yes "$VPS_HOST" \
  "cd '$VPS_DIR' && mkdir -p '$VPS_DIR/reports/tmp' && docker compose --profile tools run --rm -v '$VPS_DIR/reports:$VPS_DIR/reports' -v '$VPS_DIR/reports/tmp:/app/tmp' db-tools npm run seo:report -- --refresh-inputs --out-dir '$VPS_DIR/reports/weekly'"

echo "Fetching $REMOTE_FILE -> $LOCAL_FILE..."
ssh -o BatchMode=yes "$VPS_HOST" "cat '$REMOTE_FILE'" > "$LOCAL_FILE"

for name in index-audit.md freshness-report.md opportunity-queue.md; do
  remote_tmp="$VPS_DIR/reports/tmp/$name"
  local_tmp="$LOCAL_TMP_DIR/$name"
  if ssh -o BatchMode=yes "$VPS_HOST" "test -f '$remote_tmp'"; then
    ssh -o BatchMode=yes "$VPS_HOST" "cat '$remote_tmp'" > "$local_tmp"
    echo "Saved tmp report to: $local_tmp"
  fi
done

echo "Saved weekly report to: $LOCAL_FILE"
