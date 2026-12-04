#!/usr/bin/env bash
# Local-only check of 20260322442700 (budget SMS), on top of the Children SMS
# migrations it builds on (442400, 442500, 442600). Throwaway postgres:15 on
# 127.0.0.1:55441; never connects to Supabase; the container is removed at the end.
#   run-local.sh                       run the tests
#   run-local.sh --negative-consent    text without a budget yes; MUST fail (FAIL 1a)
#   run-local.sh --negative-children   let Children consent count; MUST fail (FAIL 1m)
#   run-local.sh --negative-logleak     the log RPC shows budget rows again; MUST fail (FAIL 6c)
#   run-local.sh --negative-stop       ignore STOP; MUST fail (FAIL 4a)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
PSQL="${PSQL:-/opt/homebrew/opt/libpq/bin/psql}"
NAME="budget-sms-test-$$"; PORT=55441
KIDS="$HERE/../children_sms"
MIG_A="$ROOT/supabase/migrations/20260322442400_classroom_scope_for_volunteers.sql"
MIG_B="$ROOT/supabase/migrations/20260322442500_children_ministry_sms.sql"
MIG_C="$ROOT/supabase/migrations/20260322442600_children_ministry_is_grade_8_and_under.sql"
MIG_D="$ROOT/supabase/migrations/20260322442700_budget_sms.sql"
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test -p 127.0.0.1:$PORT:5432 postgres:15 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -f "/tmp/$NAME".sql' EXIT
until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done; sleep 1
export PGPASSWORD=test
run() { "$PSQL" -h 127.0.0.1 -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
patch() { python3 -I -c 'import sys; t=open(sys.argv[1]).read(); assert t.count(sys.argv[2])==1, "negative patch did not apply"; open(sys.argv[4],"w").write(t.replace(sys.argv[2],sys.argv[3]))' "$@"; }
base() { run -f "$KIDS/prelude.sql"; run -f "$HERE/prelude.sql"; run -f "$MIG_A"; run -f "$MIG_B"; run -f "$MIG_C"; }
negative() {  # $1 find, $2 replace, $3 the FAIL that must fire
  base
  patch "$MIG_D" "$1" "$2" "/tmp/$NAME.sql"; run -f "/tmp/$NAME.sql"
  out="$(run -f "$HERE/tests.sql" 2>&1 || true)"
  echo "$out" | grep -E "PASS|FAIL" || true
  if grep -q "$3" <<<"$out"; then echo "NEGATIVE CONTROL OK: the broken rule was caught ($3)"; exit 0; fi
  echo "NEGATIVE CONTROL FAILED: the tests did not catch the broken rule"; exit 1
}
RULE="       AND p.budget_sms_consent_at IS NOT NULL
       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10
       AND church.sms_digits10(p.phone) = church.sms_digits10(p.budget_sms_consent_phone)"
case "${1:-}" in
  --negative-consent)  negative "$RULE" "       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10" "FAIL 1a" ;;
  --negative-children) negative "$RULE" "       AND ((p.budget_sms_consent_at IS NOT NULL
             AND church.sms_digits10(p.phone) = church.sms_digits10(p.budget_sms_consent_phone))
            OR (p.notify_by_sms AND p.sms_consent_at IS NOT NULL))
       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10" "FAIL 1m" ;;
  --negative-stop)     negative "$RULE" "       AND p.budget_sms_consent_at IS NOT NULL
       AND length(church.sms_digits10(p.phone)) = 10
       AND church.sms_digits10(p.phone) = church.sms_digits10(p.budget_sms_consent_phone)" "FAIL 4a" ;;
  --negative-logleak)  negative "    AND n.kind NOT LIKE 'budget\\_%'                                     -- 442700
" "" "FAIL 6c" ;;
esac
base
run -f "$MIG_D"
run -f "$HERE/tests.sql"
