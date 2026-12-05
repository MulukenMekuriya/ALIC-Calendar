-- LOCAL ONLY (preview database; rolls back). 20260322443200: a batch made by
-- kiosk_check_in_by_pass is marked, a phone/desk check-in batch is not, and
-- kids_batch_checked_in_by_pass says so for a reprint.
-- Uses the preview's Scanwell pass and Demoson family (supabase/preview-passes.sh).
\set ON_ERROR_STOP 1
begin;
create temp table _t as select
  (select id from church.kids_sessions where status = 'open' order by session_date desc limit 1) sess,
  (select id from auth.users where email = 'children-director@preview.test') director,
  (select array_agg(c.id) from church.people c join church.household_members hm on hm.person_id = c.id and hm.end_date is null
     join church.households h on h.id = hm.household_id where h.name = 'Scanwell family' and c.is_child) pass_kids,
  (select array_agg(c.id) from church.people c join church.household_members hm on hm.person_id = c.id and hm.end_date is null
     join church.households h on h.id = hm.household_id where h.name = 'Demoson family' and c.is_child and c.first_name = 'Eyob') phone_kids;
grant select on _t to authenticated;
select set_config('request.jwt.claim.sub', (select director::text from _t), true);
select set_config('request.jwt.claims', json_build_object('sub', (select director from _t), 'role', 'authenticated')::text, true);
set local role authenticated;
create temp table _pass as select * from church.kiosk_check_in_by_pass((select sess from _t),
  'ALICPASS1.XVaWrR70vJakM1FEXIXyXQEH6J-soUQp', (select pass_kids from _t), null, null, 'nps-pass', '{}');
create temp table _phone as select * from church.check_in_children((select sess from _t), (select phone_kids from _t),
  null, null, 'nps-phone', null, true, 'test');
DO $t$
DECLARE pb uuid; fb uuid;
BEGIN
  SELECT batch_id INTO pb FROM _pass WHERE NOT refused LIMIT 1;
  SELECT batch_id INTO fb FROM _phone WHERE NOT refused LIMIT 1;
  IF pb IS NULL OR fb IS NULL THEN RAISE EXCEPTION 'SETUP: a check-in was refused (pass %, phone %)', pb, fb; END IF;
  IF NOT church.kids_batch_checked_in_by_pass(pb) THEN RAISE EXCEPTION 'FAIL: pass batch not marked'; END IF;
  IF church.kids_batch_checked_in_by_pass(fb) THEN RAISE EXCEPTION 'FAIL: phone batch marked as pass'; END IF;
  RAISE NOTICE 'PASS-BATCH CHECKS PASSED';
END $t$;
rollback;
