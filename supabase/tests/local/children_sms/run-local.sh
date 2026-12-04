#!/usr/bin/env bash
# Local-only check of 20260322442400, 442500 and 442600. Throwaway postgres:15 on
# 127.0.0.1:55440; never connects to Supabase; the container is removed at the end.
#   run-local.sh                    run the tests
#   run-local.sh --negative-scope   drop the volunteer room filter; MUST fail (FAIL 5d)
#   run-local.sh --negative-stop    ignore STOP in the consent rule; MUST fail (FAIL 4b)
#   run-local.sh --negative-grade   let every child count again; MUST fail (FAIL 9b)
#   run-local.sh --negative-perchild one pickup text per child again; MUST fail (FAIL 7a)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
PSQL="${PSQL:-/opt/homebrew/opt/libpq/bin/psql}"
NAME="children-sms-test-$$"; PORT=55440
MIG_A="$ROOT/supabase/migrations/20260322442400_classroom_scope_for_volunteers.sql"
MIG_B="$ROOT/supabase/migrations/20260322442500_children_ministry_sms.sql"
MIG_C="$ROOT/supabase/migrations/20260322442600_children_ministry_is_grade_8_and_under.sql"
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test -p 127.0.0.1:$PORT:5432 postgres:15 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -f "/tmp/$NAME".sql' EXIT
until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done; sleep 1
export PGPASSWORD=test
run() { "$PSQL" -h 127.0.0.1 -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
patch() { python3 -I -c 'import sys; t=open(sys.argv[1]).read(); assert t.count(sys.argv[2])==1, "negative patch did not apply"; open(sys.argv[4],"w").write(t.replace(sys.argv[2],sys.argv[3]))' "$@"; }
negative() {  # $1 file, $2 find, $3 replace, $4 the FAIL that must fire
  run -f "$HERE/prelude.sql"
  if [[ "$1" == A ]]; then patch "$MIG_A" "$2" "$3" "/tmp/$NAME.sql"; run -f "/tmp/$NAME.sql"; run -f "$MIG_B"
  else run -f "$MIG_A"; patch "$MIG_B" "$2" "$3" "/tmp/$NAME.sql"; run -f "/tmp/$NAME.sql"; fi
  run -f "$MIG_C"
  out="$(run -f "$HERE/tests.sql" 2>&1 || true)"
  echo "$out" | grep -E "PASS|FAIL" || true
  if grep -q "$4" <<<"$out"; then echo "NEGATIVE CONTROL OK: the broken rule was caught ($4)"; exit 0; fi
  echo "NEGATIVE CONTROL FAILED: the tests did not catch the broken rule"; exit 1
}
case "${1:-}" in
  --negative-scope) negative A "    AND (_scope IS NULL OR c.room_id = ANY(_scope))                 -- 442400" "" "FAIL 5d" ;;
  --negative-grade)
    run -f "$HERE/prelude.sql"; run -f "$MIG_A"; run -f "$MIG_B"
    patch "$MIG_C" "      THEN 'out'" "      THEN 'in'" "/tmp/$NAME.sql"; run -f "/tmp/$NAME.sql"
    out="$(run -f "$HERE/tests.sql" 2>&1 || true)"; echo "$out" | grep -E "PASS|FAIL" || true
    if grep -q "FAIL 9b" <<<"$out"; then echo "NEGATIVE CONTROL OK: the broken rule was caught (FAIL 9b)"; exit 0; fi
    echo "NEGATIVE CONTROL FAILED: the tests did not catch the broken rule"; exit 1 ;;
  --negative-perchild)  # one text per child again (never extend the same checkout's text)
    negative B "           AND n.created_at = now()" "           AND false" "FAIL 7a" ;;
  --negative-stop)  negative B "       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10" "       AND length(church.sms_digits10(p.phone)) = 10" "FAIL 4b" ;;
esac
run -f "$HERE/prelude.sql"
run -f "$MIG_A"
run -f "$MIG_B"
run -f "$MIG_C"
run -f "$HERE/tests.sql"
