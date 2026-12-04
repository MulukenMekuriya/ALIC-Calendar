#!/usr/bin/env bash
# Local-only check of 20260322442800 (the pass), 442900 (scan to check in) and
# 443000 (scan to release). Throwaway postgres:15 on 127.0.0.1:55442; never
# connects to Supabase; the container is removed at the end.
#
# Builds on the Children SMS prelude and runs the real 442400-442600 migrations
# (room scope, the pickup-confirmation trigger, Grade 8), because the QR work
# reuses them. Production functions the QR work calls are COPIED verbatim out
# of their migration files by copy_functions.py.
#
#   run-local.sh                     run the tests
#   run-local.sh --negative-revoked  a revoked pass still releases; MUST fail (FAIL 6c)
#   run-local.sh --negative-room     release from another room; MUST fail (FAIL 7b)
#   run-local.sh --negative-autoprint a restriction no longer stops the kiosk; MUST fail (FAIL 4a)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../../.." && pwd)"
MIG="$ROOT/supabase/migrations"
PSQL="${PSQL:-/opt/homebrew/opt/libpq/bin/psql}"
NAME="qr-checkin-test-$$"; PORT=55442
TMP="$(mktemp -d)"
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=test -p 127.0.0.1:$PORT:5432 postgres:15 >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done; sleep 1
export PGPASSWORD=test
run() { "$PSQL" -h 127.0.0.1 -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
patch() { python3 -I -c 'import sys; t=open(sys.argv[1]).read(); assert t.count(sys.argv[2])==1, "negative patch did not apply"; open(sys.argv[4],"w").write(t.replace(sys.argv[2],sys.argv[3]))' "$@"; }

# COPY: the production functions, verbatim, from their latest migration.
python3 -I "$HERE/copy_functions.py" "$MIG" \
  hash_pickup=20260320001000_kids_check_in_rpcs.sql \
  generate_pickup_code=20260321000100_four_character_pickup_code.sql \
  normalize_pickup_code=20260321001400_normalize_pickup_code_no_collapse.sql \
  kids_batch_is_replayable=20260320011500_finish_checkin.sql \
  child_has_active_restriction=20260320011200_lift_restriction_immediately.sql \
  restriction_names_person=20260320011200_lift_restriction_immediately.sql \
  is_approved_collector=20260320011200_lift_restriction_immediately.sql \
  kids_live_hold_for=20260322200200_a_hold_on_the_next_check_in.sql \
  kids_consent_gate=20260322210800_the_desk_asks_before_it_checks_in.sql \
  pick_room_for_child=20260322220000_the_room_you_chose_is_remembered.sql \
  check_in_one_child=20260320002500_kids_grade_based_classrooms.sql \
  check_in_children=20260322350000_one_letter_per_family.sql \
  check_out_children=20260322200100_the_desk_notices_a_late_collection.sql \
  kiosk_active_station=20260322230000_a_kiosk_a_parent_can_use_alone.sql \
  kiosk_find_household_by_phone=20260322390000_check_in_is_eighth_grade_and_under.sql \
  > "$TMP/copies.sql"

MIG_D="$MIG/20260322442800_parent_pickup_pass.sql"
MIG_E="$MIG/20260322442900_scan_the_pass_to_check_in.sql"
MIG_F="$MIG/20260322443000_scan_the_pass_to_release.sql"
case "${1:-}" in
  --negative-revoked)  # release_by_pass stops checking revoked_at
    patch "$MIG_F" "  IF p.id IS NULL OR p.revoked_at IS NOT NULL OR p.organization_id <> a.organization_id THEN" \
      "  IF p.id IS NULL OR p.organization_id <> a.organization_id THEN" "$TMP/f.sql"
    MIG_F="$TMP/f.sql"; WANT="FAIL 6c" ;;
  --negative-room)
    patch "$MIG_F" "  IF _scope IS NOT NULL AND EXISTS (" "  IF false AND EXISTS (" "$TMP/f.sql"
    MIG_F="$TMP/f.sql"; WANT="FAIL 7b" ;;
  --negative-autoprint)
    patch "$MIG_E" "      WHEN church.child_has_active_restriction(_c)    THEN 'pickup_restriction'" "" "$TMP/e.sql"
    MIG_E="$TMP/e.sql"; WANT="FAIL 4a" ;;
  "") WANT="" ;;
  *) echo "unknown option $1"; exit 2 ;;
esac

run -f "$ROOT/supabase/tests/local/children_sms/prelude.sql"
run -f "$HERE/prelude.sql"
run -f "$TMP/copies.sql"
run -f "$MIG/20260322442400_classroom_scope_for_volunteers.sql"
run -f "$MIG/20260322442500_children_ministry_sms.sql"
run -f "$MIG/20260322442600_children_ministry_is_grade_8_and_under.sql"
run -f "$MIG_D"
run -f "$MIG_E"
run -f "$MIG_F"

if [[ -n "$WANT" ]]; then
  out="$(run -f "$HERE/tests.sql" 2>&1 || true)"
  echo "$out" | grep -E "PASS|FAIL" || true
  if grep -q "$WANT" <<<"$out"; then echo "NEGATIVE CONTROL OK: the broken rule was caught ($WANT)"; exit 0; fi
  echo "NEGATIVE CONTROL FAILED: the tests did not catch the broken rule"; exit 1
fi
run -f "$HERE/tests.sql"
