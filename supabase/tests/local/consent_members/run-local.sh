#!/usr/bin/env bash
# LOCAL ONLY. Tests 20260322441750 (consent is for member families) against a
# local Supabase built from production's migrations. Refuses anything that is
# not on 127.0.0.1.
#
#   ./run-local.sh --seed               create the two logins + seed.sql (once)
#   ./run-local.sh                      the assertions (all roll back)
#   ./run-local.sh --negative-coverage  production's old coverage function: must FAIL
#   ./run-local.sh --negative-reminders production's old reminder function: must FAIL
#   ./run-local.sh --negative-age       the under-18 rule switched off: must FAIL
#
# Env: DB_URL (default the local test project on 45722), API_URL, SERVICE_KEY
# (the LOCAL service key from `supabase status`, used only to create the two
# local logins), MIGRATION (path to the migration, re-applied after a control).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:45722/postgres}"
API_URL="${API_URL:-http://127.0.0.1:45721}"
MIGRATION="${MIGRATION:-$HERE/../../../migrations/20260322441750_consent_is_for_member_and_regular_families.sql}"
PSQL="${PSQL:-psql}"
for u in "$DB_URL" "$API_URL"; do
  case "$u" in *@127.0.0.1:*|http://127.0.0.1:*) ;; *) echo "refusing non-local target: $u" >&2; exit 2;; esac
done
run() { "$PSQL" "$DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

case "${1:-}" in
  --seed)
    : "${SERVICE_KEY:?set SERVICE_KEY to the LOCAL service key}"
    : "${TEST_PASSWORD:?set TEST_PASSWORD for the two local logins}"
    for e in admin@consent.test leader@consent.test; do
      curl -s -o /dev/null -w "%{http_code} $e\n" -X POST "$API_URL/auth/v1/admin/users" \
        -H "apikey: $SERVICE_KEY" -H "Authorization: Bearer $SERVICE_KEY" -H "Content-Type: application/json" \
        -d "{\"email\":\"$e\",\"password\":\"$TEST_PASSWORD\",\"email_confirm\":true}"
    done
    run -f "$HERE/seed.sql"
    echo "seeded"
    ;;
  --negative-coverage|--negative-reminders|--negative-age)
    f="$HERE/before_${1#--negative-}.sql"
    run -f "$f"
    set +e; out="$(run -f "$HERE/assertions.sql" 2>&1)"; rc=$?; set -e
    run -f "$MIGRATION"   # put the new functions back
    echo "$out" | grep -E "ok |FAIL" || true
    if [ $rc -eq 0 ]; then echo "NEGATIVE CONTROL DID NOT BITE ($1)"; exit 1; fi
    echo "negative control bit as it should ($1)"
    ;;
  "")
    run -f "$HERE/assertions.sql" 2>&1 | sed 's/^psql:[^ ]* NOTICE:  /  /'
    ;;
  *) echo "unknown option $1" >&2; exit 2;;
esac
