#!/usr/bin/env bash
# Local-only check of the My Ministry migrations. Starts a throwaway
# postgres:15 container on 127.0.0.1:55439, applies prelude.sql (a stub of the
# production objects these migrations touch), the three migrations, then tests.sql.
# It never connects to Supabase. The container is removed at the end.
#
#   ./supabase/tests/local/my_ministry/run-local.sh            run the tests
#   ./supabase/tests/local/my_ministry/run-local.sh --negative  break the prayer-privacy
#                                                                rule; the run MUST fail
#   ./supabase/tests/local/my_ministry/run-local.sh --negative-recursion  the old roster policy;
#                                the run MUST fail with "infinite recursion"
#   ./supabase/tests/local/my_ministry/run-local.sh --negative-edits  let ANY signed-in
#                                user edit member records; the run MUST fail (FAIL 8b)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
PSQL="${PSQL:-/opt/homebrew/opt/libpq/bin/psql}"
NAME="my-ministry-test-$$"
PORT=55439
MIG_A="$ROOT/supabase/migrations/20260322441800_pastoral_care_grant.sql"
MIG_B="$ROOT/supabase/migrations/20260322441900_my_ministry.sql"
MIG_C="$ROOT/supabase/migrations/20260322442000_my_ministry_youth_true_vine_smt.sql"

docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test -p 127.0.0.1:$PORT:5432 postgres:15 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
sleep 1

export PGPASSWORD=test
run() { "$PSQL" -h 127.0.0.1 -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }

run -f "$HERE/prelude.sql"
run -f "$MIG_A"
negative() {  # $1 = python find, $2 = replace, $3 = the FAIL that must fire
  python3 -I -c 'import sys; t=open(sys.argv[1]).read(); assert t.count(sys.argv[2])==1, "negative patch did not apply"; open(sys.argv[4],"w").write(t.replace(sys.argv[2],sys.argv[3]))' \
    "$MIG_B" "$1" "$2" "/tmp/$NAME.sql" || exit 2
  run -f "/tmp/$NAME.sql"; rm -f "/tmp/$NAME.sql"; run -f "$MIG_C"
  out="$(run -f "$HERE/tests.sql" 2>&1 || true)"
  echo "$out" | grep -E "PASS|FAIL" || true
  if grep -q "$3" <<<"$out"; then
    echo "NEGATIVE CONTROL OK: the broken rule was caught ($3)"; exit 0
  fi
  echo "NEGATIVE CONTROL FAILED: the tests did not catch the broken rule"; exit 1
}
case "${1:-}" in
  --negative)        # let the whole team read private prayer requests
    negative "OR (NOT is_private AND church.is_care_team(organization_id, 'visitation')));" \
             "OR church.is_care_team(organization_id, 'visitation'));" "FAIL 6d" ;;
  --negative-recursion)  # put back the roster policy that read church.groups through RLS
    negative "  USING (church.care_can_view_group_roster(group_id));" \
             "  USING (group_id IN (SELECT g.id FROM church.groups g WHERE g.ministry_id IN (SELECT church.my_care_ministries(NULL))));" \
             "infinite recursion" ;;
  --negative-edits)  # let anyone signed in edit any member record
    negative "_is_care  := coalesce(church.can_care_edit(_before.organization_id), false);" \
             "_is_care  := true;" "FAIL 8b" ;;
esac
run -f "$MIG_B"
run -f "$MIG_C"
run -f "$HERE/tests.sql"
