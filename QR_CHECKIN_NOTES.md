# QR check-in and check-out: running notes (branch `feature/qr-checkin`, nothing committed)

Worktree: `../approval-agenda-qr-checkin`, from main `31b6ee4` plus copies of the uncommitted Children SMS and
Budget SMS work (migrations `20260322442400`–`442700`, their local harnesses, their notes).
**Nothing has been applied to production or any Supabase project. No text was sent. Nobody signed in.**

Goal (Mulu): make check-in and pick-up very easy for teachers. **Pilot: 1–2 classrooms, Sunday 13 Dec 2026.**

## What was built

### 1. The parent pass (`20260322442800_parent_pickup_pass.sql`)
- **My Church > My household** shows **My check-in pass**: a QR, the holder's name, the children it covers, Print
  and "Get a new pass". It is issued the first time it is opened. Every active adult in a household gets one.
- **Passes for your pickup list**: the people on `kids_pickup_authorizations` for the household's children. A
  household adult can make, show (to share or print) and cancel each one.
- **Office** (member profile, adults): status (issued when, by whom, last used, scans, last revoked), **Reissue and
  print** (the old one dies, the new one is shown to print) and **Revoke** (with a reason). Shown to an org admin,
  members.write or kids.override; the database allows members_admin or kids_admin, the same line as the pickup list.
- **Logging**: `pass_issued`, `pass_reissued`, `pass_revoked`, `pass_used`, `pass_refused` in
  `church.check_in_audit` (actor, time, station, `detail.where` = my_church / household / office / kiosk /
  release, the pass id; never the token). A household adult opening a pickup person's pass writes a
  `sensitive_viewed` row.

### 2. Kiosk: scan the pass (`20260322442900_scan_the_pass_to_check_in.sql`, `KioskPage.tsx`)
- The lobby kiosk's welcome screen now shows the **front camera** with "Hold your pass up to the camera". Start
  (phone number), "First time here?" and "Lost your slip?" are unchanged below it.
- After a scan:
  - **Pre-checked on the phone** and nothing needs a person: checked in and printed **with no taps**.
  - Otherwise: the household's Children Ministry children (Grade 8 and under, `kids_ministry_fit`), all selected,
    **"Printing in 5… [Change]"**, then checked in and printed. Change stops the clock for good.
  - **Stop and ask** (nothing prints by itself) for any of: a hold, consent refused by the rule, a pickup
    restriction, needs a grade, no open classroom, a full room, an allergy not yet confirmed today. Plus an
    unknown, revoked or child-less pass, and a pickup slip held up by mistake.
- **"Who dropped off"** = the scanned adult (`_dropped_off_by_person_id`).
- **Every check is the existing one, called**: `kids_live_hold_for`, `kids_consent_gate`,
  `child_has_active_restriction`, `kids_ministry_fit`, `pick_room_for_child` and `check_in_one_child`'s capacity
  arithmetic, in one helper (`kids_pass_child_stops`) used by both the scan and the commit. The check-in itself is
  `check_in_children`, unchanged.
- **The server refuses to auto-check-in what must stop**: `kiosk_check_in_by_pass` re-checks the pass (a revoke
  between scan and print wins) and raises `stop_and_ask` for a restriction, an unconfirmed allergy, a full room, or
  a needs-grade child with no classroom chosen. A hold and the consent rule are refused by `check_in_children`.
- Rate limit: the phone search's own counter (20 misses / 10 minutes / device) counts pass misses too.

### 3. Phone pre-check-in: NEW
Nothing like it existed (`a_hold_on_the_next_check_in` is a leader's refusal, not a parent's request). The smallest
version: **My Church > My children > "Check in on my phone"**, shown only while today's service is open. Tick who
is coming and confirm an allergy on file; scanning the pass at the kiosk then prints at once. Table
`church.kids_pre_check_ins`; an `AFTER INSERT` trigger on `kids_check_ins` marks the request consumed whichever
way the child is checked in (kiosk, desk, phone number).

### 4. Teacher: "Scan to release" (`20260322443000_scan_the_pass_to_release.sql`, `ScanToRelease.tsx`)
- A **Scan to release** button in the header of the Still here card (volunteer and leader Live), for anyone with
  kids.checkin during an open service. **Back camera.**
- The scan lights up the family's children **in this teacher's room(s)** (room scope from `20260322442400`), all
  ticked; **one tap** releases them: `checkout_method = 'parent_pass'`, **picked up by = the scanned adult**.
- **All selected children go in ONE `UPDATE`**, so the statement-level pickup-confirmation trigger queues **one
  text per household, naming every child, to the other adults** (and the `442500` same-transaction merge would
  also hold).
- **Big red STOP** (no release button, no override): a cancelled or unknown pass, a person a restriction names,
  someone not on the approved list, children only in another room. The override stays on /checkout, for a leader.
- `release_by_pass` reuses `check_out_children`'s rules (`20260322200100`): copied lines are marked
  `-- COPY check_out_children (20260322200100)`; helpers are called (`restriction_names_person`,
  `is_approved_collector`, `child_has_active_restriction`, `kids_record_late_pickup`, `kids_actor_room_scope`).
  Another room is `42501 not_your_classroom`; every other denial is an audit row and zero rows, as
  `check_out_children` does (a RAISE would roll the audit row back).
- `'parent_pass'` added to `chk_kids_check_ins_method`.

### 5. Transition
Phone-number check-in at the kiosk, the desk, the pickup code and the slip's QR at /checkout are untouched and are
the fallbacks. The tests prove they still work after these migrations.

## The token
- `ALICPASS1.` + 24 bytes from `gen_random_bytes` in base64url (32 characters, **192 bits**). Never a phone number
  or a person id. The prefix lets the scanners tell a pass from the pickup slip's QR.
- **Stored as sha256(token)**, unique index; every scan looks up by hash only (`kids_pass_lookup`). A token shorter
  than 20 characters is never looked up.
- **Shown again**: the raw token is kept beside its hash in `church.kids_pickup_passes`, a table closed to every role
  (REVOKE ALL, RLS on, no policies), the same pattern as `kids_check_in_secrets.pickup_token`. Only three doors hand
  it out: its owner (`my_pickup_pass`), a household adult for its pickup people (`household_pickup_pass`, logged),
  and the office on a reissue. **Why not reissue-on-view**: a parent who opens My Church twice on Sunday morning
  would kill the screenshot they already took; and why not hash-only: then nobody could ever see it again.
- **Revoke / reissue wipe the raw token** (`token := NULL`, enforced by a CHECK) and the hash stays, so a dead pass
  is recognised as "revoked" and can never be shown again. One live pass per person (partial unique index).
- A lifted pickup authorisation needs no revoke to stop working: release checks `is_approved_collector` every
  time, and the kiosk lists only children on a live authorisation.

## Printing: the reality
- **Desktop Chrome / Chromium** started with `--kiosk-printing` (with `--kiosk`): `window.print()` goes straight to
  the default printer with no dialog. The kiosk already calls `window.print()` immediately after the database
  commits, with no extra UI step, so on such a device the pilot path is truly tap-free.
- **ChromeOS**: Google documents silent printing in **kiosk mode** only through the `chrome.printing` extension API
  (ChromeOS 128+: "When the extension is loaded in kiosk mode the print confirmation is not shown"). I could not
  verify that a plain web page's `window.print()` is silent on ChromeOS; it would need a small kiosk extension.
- **Android (the Galaxy tablet): there is NO silent printing from Chrome.** `window.print()` always opens the
  Android print dialog. Samsung documents a "silent printing" policy, but for **Samsung Internet on Windows**, not
  Android. I found no verifiable silent-print setting in Android kiosk browsers (Fully Kiosk's docs say nothing
  about printing); I am not claiming one.
- **What the pilot gets on the Galaxy tablet: one tap on Print in the Android print dialog** (after the first-time
  paper setup below). Everything before that — scan, countdown, check-in — needs no tap.
- The real ways to remove that tap, in order of effort:
  1. **A ChromeOS device or a small Windows/Mac/Linux box** running Chrome with `--kiosk --kiosk-printing` as the
     kiosk (desktop Chrome: documented and widely used; ChromeOS: needs the extension, see above).
  2. **A small print relay** on the church network that receives the label and sends raster to the QL-820NWB on
     port 9100 (the answer `LABEL_PRINTING.md` already names). Removes the browser from printing on every device.
  3. **A native Android wrapper** using Brother's Mobile SDK (Brother lists the QL-820NWB as SDK-supported), which
     can print without a dialog. A real app to build and maintain; not for 13 Dec.

### Tablet setup for the pilot (Galaxy tablet + Brother QL-820NWB over Wi-Fi)
1. **Printer on the church Wi-Fi** (Infrastructure mode, not Wi-Fi Direct): Menu > WLAN > Infrastructure Mode.
   Note its IP address (Menu > WLAN > WLAN Status). Load **DK-1202 (62 × 100 mm)** labels.
2. On the tablet, install **Brother Print Service Plugin** from Google Play (its 1.5.0 release notes list the
   QL-820NWB as newly supported; check the current Play listing before Sunday). On Android 12+, allow it "Nearby
   devices".
3. Settings > Connected devices (or Connections) > More connection settings > **Printing**: turn **Brother Print
   Service Plugin** on; the QL-820NWB should appear (same Wi-Fi). If not, add it by IP. If Samsung's own "Default
   Print Service" or Mopria also lists it, turn those off so the dialog opens on the right driver.
4. Open the app's **/kiosk** in Chrome, sign in with the kiosk account, register the station, and allow the
   **camera** when asked (front camera). Pin the tab or "Add to Home screen"; use Android's **App pinning** (Settings
   > Security > Pin windows/apps) so a parent cannot leave it.
5. **Test check-in**: scan a test pass. In the Android print dialog, choose the **QL-820NWB**, set **Paper size
   62 × 100 mm** (the important one; the app cannot choose it), Copies 1, then **Print**. Android remembers the
   printer and paper per printer, so from then on it is **one tap on Print**.
6. Check the tag against a desk-printed one. If it prints small or with margins, the paper size is wrong (step 5).
7. If printing stops after the tablet sleeps (reported on managed kiosks), keep the screen on and exempt the
   print service from battery optimisation.

## Judgement calls
- **The raw token is retrievable** (by its owner, the household for its pickup people, the office on reissue) rather
  than re-shown by reissuing. See "The token".
- **Owners can reissue their own pass** ("Get a new pass"), not only the office: a lost phone on Sunday morning
  should not wait for the office.
- **A pass is one person, not the family's code.** So release by pass requires an **approved collector for every
  child** (`is_approved_collector`: household adult, pickup list, or guardian), even for a child with no restriction.
  `check_out_children` lets anyone with the family's code collect an unrestricted child; a pass cannot do that.
- **needs_grade (no grade, no birth month): listed, and stop-and-ask** — the parent must choose a classroom on the
  kiosk (or see a volunteer); never auto-printed. Hard-stopping would make the pass useless for the ~398 children
  in that state today; silently guessing a room is what the grade rule exists to avoid.
- **Room full**: a soft stop — the parent may pick another open classroom (the kiosk already lets parents choose
  classrooms and never offers a full one), or see a volunteer.
- **Allergy**: any allergy on file (`allergy_severity <> 'none'`) is a soft stop: "Yes, PEANUT is right" on the
  kiosk, or ticked on the phone at pre-check-in (which then keeps the no-tap path).
- **Hold, consent refused, restriction, no open classroom: hard stops** — that child cannot be selected; siblings
  can still be checked in by a tap.
- **Consent**: the stop follows the rule exactly (`kids_consent_gate.allow`). Before 3 Jan 2027 a missing form is
  a warning, not a stop. The date is data; no migration sets it.
- **Pre-check-in only stops for the children the parent pre-checked.** A sibling with a restriction the parent did
  not pre-check does not block the no-tap print of the others.
- **A sibling in another room does not turn the teacher's screen red**: the children in their room are
  highlighted, the sibling is shown greyed ("In Shine 4th Grade, not yours"). Only when nobody is in their room is
  it a STOP. The preview names an other-room child by first name and room only.
- **A restriction that names the scanned adult stops the whole family** at the door, as `check_out_children` does.
- **Release spans batches but not sessions** (a family checked in at the kiosk and at the desk has two batches).
  Each batch's pickup code is spent once nobody in it is still in a room.
- **The kiosk camera runs only on the welcome screen**, only while a service is open and no dialog is up; it reads
  QR codes and keeps nothing.
- **Pickup-person passes at the kiosk** list only the children they are authorised for (a grandmother can drop off).
- **A revoke between scan and commit** raises `pass_not_valid` (the audit row of that one attempt is lost with the
  RAISE; the scan itself was logged).
- **New package: `jsqr@1.4.0`** (zero dependencies, own types), the fallback decoder for browsers without
  `BarcodeDetector` — notably Safari on iPhones, which many teachers carry. To add it, the `node_modules` symlink
  in this worktree was replaced by a real `npm ci` + `npm install jsqr`; `package.json` and `package-lock.json`
  changed (+1 / +7 lines). The main checkout must run `npm install` after merging.
- **Dev-only fake scanner** (`?fakeScan=` / `window.__ALIC_FAKE_SCAN__`) for headless screenshots, guarded by
  `import.meta.env.DEV`; verified absent from the production build.

## Before the 13 Dec pilot (in this order)
1. Apply the earlier uncommitted work this builds on: `20260322442400`, `442500`, `442600` (and `442700`, Budget
   SMS, independent).
2. Apply **`20260322442800`**, **`20260322442900`**, **`20260322443000`**, in order (`db push --linked`, per the
   shipping notes). Validate first with the BEGIN/ROLLBACK harness against production.
3. Regenerate `src/integrations/supabase/types.ts`. (`passService.ts` calls the new functions untyped until then;
   it can then switch to the typed client.)
4. `npm install` in the main checkout (new `jsqr`), build, deploy the app.
5. Set up the Galaxy tablet (steps above) and do one test print with DK-1202 labels.
6. Teachers: the pilot classroom's volunteers must be **serving in that room** (Volunteers tab or "I'm serving
   here"), or Scan to release finds no children. Allow the camera on their phones once.
7. Tell the pilot families: open **My Church > My household** for the pass (screenshot it); optionally "Check in on
   my phone" before they arrive. The phone number and pickup code keep working.
8. Optional: confirm with one real pass that the kiosk's front camera reads a phone screen at arm's length
   (screen brightness up).

## Tests
- **SQL** `./supabase/tests/local/qr_checkin/run-local.sh` (throwaway postgres:15 on :55442; builds on the Children
  SMS prelude, runs the real 442400–442600, and **copies** 15 production functions verbatim from their latest
  migrations at run time via `copy_functions.py`): **9 groups PASS** —
  1 the token (format, 192 bits, sha256 storage, 500 distinct, lookup by hash only, closed tables);
  2 issue by household and office (and refusals); 3 scan to check in (Grade 8 only, dropper recorded);
  4 every stop condition (restriction, allergy, needs grade, room full, consent ON/AFTER 3 Jan 2027-style dates and
  not before, hold, unknown QR, rate limit) at scan AND at commit; 5 pre-check-in prints with no confirmation;
  6 revoke and reissue kill parent and pickup passes at once (kiosk and door); 7 release: other room 42501,
  kiosk refused, unauthorised adult and restricted person refused and logged, one tap, **one confirmation text
  per household naming both children, to the other adult**, code spent, pickup person releases their child;
  8 fallbacks: phone search + check-in, pickup code, slip QR; 9 the log (who, when, where; no token logged).
- **Deliberate breaks** (each must fail the run, and does): `--negative-revoked` (FAIL 6c), `--negative-room`
  (FAIL 7b), `--negative-autoprint` (restriction no longer stops: FAIL 4a).
- **Children SMS** and **Budget SMS** suites: still ALL PASS.
- **vitest**: 94 files, 1020 tests pass. New: `qrScanner.test.ts` (BarcodeDetector mocked, jsQR fallback, camera
  errors, de-duplication, stop), `kioskPassDecision.test.ts`, `KioskPassPanel.test.tsx` (countdown, Change, every
  stop), `ScanToRelease.test.tsx`, `KioskPage.pass.test.tsx` (no-tap print, countdown print, each stop prints
  nothing, revoked/unknown/slip, revoke between scan and print). The last one caught a real bug, fixed.
- `./scripts/typecheck-gate.sh`: unchanged, 38 known errors, none new. `npm run build`: OK.

## Screenshots (fictional mocks, no sign-in)
`redesign-screenshots/qr-checkin/`, each at `-1440`, `-tablet` (1280×800) and `-390`; 26 shots, 78 images, all
reviewed. Harness: scratchpad `shoot-qr.mjs` (dev server on :8083, since stopped; Chromium's synthetic camera for
the live-scan screens, the dev-only `?fakeScan=` for the rest).
- My Church: `mychurch-pass`, `mychurch-pickup-pass`, `printable-pass` (print media), `mychurch-precheckin`.
- Office: `office-pass`, `office-reissue`, `office-revoke`.
- Kiosk: `kiosk-scan`, `kiosk-countdown`, `kiosk-auto-printed`, `kiosk-stop-restriction`, `kiosk-stop-allergy`,
  `kiosk-stop-allergy-confirmed`, `kiosk-stop-needs-grade`, `kiosk-stop-room-full`, `kiosk-stop-consent`,
  `kiosk-stop-hold`, `kiosk-revoked`, `kiosk-unknown`.
- Teacher: `teacher-button`, `teacher-camera`, `teacher-highlight`, `teacher-released`, `teacher-stop`
  (restricted), `teacher-stop-other-room`, `teacher-stop-cancelled`.
