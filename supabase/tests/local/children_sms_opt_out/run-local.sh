#!/usr/bin/env bash
# LOCAL ONLY: runs the opt-out break tests in the local preview database (rolls back).
#   ./run-local.sh              the checks (must pass)
#   ./run-local.sh --negative   with 20260322442500's opt-in rule put back: must FAIL
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
CONTAINER="${CONTAINER:-supabase_db_alic_preview}"
run() { docker exec -i "$CONTAINER" psql -U postgres -X -q -A -t -v ON_ERROR_STOP=1; }
if [ "${1:-}" = "--negative" ]; then
  { echo "begin;"; sed -n '/^CREATE OR REPLACE FUNCTION church.sms_can_text(/,/^\$\$;/p' "$HERE/../../../migrations/20260322442500_children_ministry_sms.sql";
    sed -e '/^begin;$/d' "$HERE/tests.sql"; } | run
else
  run < "$HERE/tests.sql"
fi
