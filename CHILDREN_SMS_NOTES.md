# Children Ministry SMS: running notes (branch `feature/children-sms`, nothing committed)

Worktree: `../approval-agenda-children-sms`, from main `31b6ee4`. Kept separate from My Ministry.
**Nothing has been applied to production or any Supabase project, and no text has been sent.**

## What Mulu asked for (2 Dec 2026)
1. **Page parent**, built on the EXISTING parent message (`church.send_parent_message`, RoomRosterSheet's chat
   icon), not on a new button.
   - The 3 preset chips become the 4 approved reasons: needs you, not feeling well, restroom help, other.
   - **A page is a TEXT ONLY** (Mulu, after reviewing the screenshots): the approved SMS to the adults who can be
     texted. **No email, and no free-text note.**
   - The dialog reads "Text <child>'s parents" and shows who will get it ("Texts Selam (301) 555-0111 and Dawit
     …"). With nobody to text, the button is disabled: "No phone to text. Find the parent another way."
   - Cooldown, a log, and a "Paged 10:42 AM by X" note.
   - The same chat icon is added to the Live tab's "Still here" rows.
2. **Pickup confirmation** to the household's OTHER adults: one text per household per checkout, children grouped.
3. **All SMS rewritten** to the approved wording: "ALIC Children Ministry:" first, one GSM-7 segment, local time,
   a blank line, then "Reply STOP to opt out."
4. **Consent checked** on every text. Ways to give it:
   - a **REQUIRED** checkbox inside the existing Parent / Guardian Consent form (portal and kiosk), right after
     "I agree to remain reachable…". It must be ticked to submit, like the other acknowledgments. A signer with no
     phone types one in the form;
   - the office, recording consent a parent gave verbally or on paper (with a note).

   The kiosk prompt, the My Church checkbox and the 90-day "Not now" snooze were built and then **removed** at
   Mulu's direction. A STOP reply still stops texts whatever the form says, and the printed slip and email stay
   the fallback.
5. **STOP / START / HELP webhook**: records STOP and START silently, replies to HELP only.
6. **Room scoping** for volunteers (added mid-build): a volunteer sees the roster of, and pages parents for, only
   the room they serve in today. Directors, the office and team leads are unchanged. The check-in desk is not
   scoped.
7. **Placement stays as today** (option 3): leaders place volunteers in the Volunteers tab, and volunteers can still
   start their own shift in any room ("I'm serving here").
9. **A volunteer's main screen is "Still here" for their own room(s)** on the Live tab:
   - each row has Page parent, a call icon and Check out;
   - no stat cards, no other rooms, no admin tabs;
   - the room picker shows when they aren't serving anywhere yet.

   Before this, a kids_volunteer couldn't open /kids at all (no `kids.read`); they worked from Check-in station >
   My room.
8. **Children Ministry = nursery through Grade 8** for consent coverage, the consent list / Remind, the
   reminders and the household counts (`20260322442600`).

## Go-live blockers
None in this code (Mulu, 2 Dec 2026). There is no separate Terms page and no church phone number:
- **Terms & Privacy** points at **alic.org**;
- the **HELP reply** ends **"Help: alic.org"**.

Both are set in ONE place, the single row of `church.sms_program`. `select * from church.sms_go_live_blockers()`
lists any setting still left as a `[PLACEHOLDER]`; it returns nothing today.

Mulu accepts these as they are for now, so they are **not** tracked as blockers:
- carrier registration;
- the Twilio "A message comes in" webhook;
- Twilio's own HELP setting.

What still has to happen to ship is in the deploy order (migrations, then the app).

## The texts (exact; `\n\n` = a blank line; counts include the two newlines)
| Text | Body | Chars |
|---|---|---|
| Pickup code | `ALIC Children Ministry: Hana and Abel are checked in. Your pickup code is K7M2. Please show it at pickup.\n\nReply STOP to opt out.` | 129 |
| Page: needs you | `ALIC Children Ministry: Please come to Room 3 (Preschool). Hana is asking for you.\n\nReply STOP to opt out.` | 106 |
| Page: not feeling well | `ALIC Children Ministry: Please come to Room 3 (Preschool). Hana isn't feeling well.\n\nReply STOP to opt out.` | 107 |
| Page: restroom | `ALIC Children Ministry: Please come to Room 3 (Preschool). Hana needs a little help in the restroom.\n\nReply STOP to opt out.` | 124 |
| Page: other | `ALIC Children Ministry: Please come to Room 3 (Preschool) for Hana.\n\nReply STOP to opt out.` | 91 |
| Pickup confirmation | `ALIC Children Ministry: Hana and Abel were picked up by Selam at 12:41 PM. Thank you for worshiping with us!\n\nReply STOP to opt out.` | 132 |
| HELP reply | `ALIC Children Ministry alerts: pickup codes and classroom messages. Msg & data rates may apply. Reply STOP to opt out. Help: alic.org` | 133 |

The tests check every worst case (four long names, a long room name, a long name for the person picking up) and
each comes to **160 characters or fewer, in plain GSM-7 characters**.

## Database (new migrations only)
- **`20260322442400_classroom_scope_for_volunteers.sql`**
  - `kids_actor_room_scope`:
    - directors (kids_admin) get every room;
    - team leads get `kids_leader_room_ids`;
    - a volunteer (or a station token) gets only the rooms with an open `kids_session_staffing` row for this
      session. These are the same rows as the Live tab's "serving in rooms now".
  - `my_classroom_scope`: for the screens.
  - `station_room_roster`: scoped. Another room gives 42501 `not_your_classroom`.
  - `station_session_rooms`: gains `_for_roster` (default false). The desk and the kiosk are unchanged; only the
    roster view is scoped.
  - `kids_still_here` (the Live tab list):
    - was leaders-only, and leaders and directors are unchanged;
    - now also serves a signed-in volunteer, but only the children in the room(s) they're serving in right now;
    - the kiosk and everyone else are refused;
    - check-out keeps its own rules.
- **`20260322442500_children_ministry_sms.sql`**
  - New column on people: `sms_consent_phone`.
  - `church.sms_program`, the one config spot: placeholders, consent version, the 5-minute cooldown.
  - `church.sms_can_text(person)`, THE consent rule: notify_by_sms, consent given, not opted out, and the consent
    phone = the current phone.
  - The text builders (`sms_body_*`, `page_reason_sentence`), names made GSM-safe, and the local time.
  - `church.sms_consent_events`, the log: who, when, where (consent_form / office / sms_reply), the exact
    wording and its version. For the form it also records the form's version and the signature.
  - **The consent form** (`publish_consent_form_sms_option`, run by the migration):
    - publishes a NEW VERSION of each branch's live Parent / Guardian Consent form, with the `sms_consent` option
      right after `safety_reachable`;
    - adds `sms_consent` to that version's `required_acknowledgments`. The existing `sign_kids_consent` then
      refuses a signature without it, and older versions keep their own required list;
    - the wording is stored with the token `[phone]`. The screen and the PDF put the signer's number there.
  - **A BEFORE INSERT trigger on `consent_signatures`:**
    - freezes the signer's number into the signature (`answers.sms_consent_phone`);
    - if the signer had no phone, saves the number typed into the form (`answers.sms_phone`). It never overwrites
      an existing number, and the change is logged in people_history;
    - records the consent (source `consent_form`).
  - Office: `office_set_sms_consent`, and `sms_consent_status` for the screens.
  - `queue_pickup_code_sms` rewritten: same signature, consent checked, the approved wording.
  - **`send_parent_message` extended** with an optional `_reason`:
    - a page is **SMS only**, with no email;
    - a page with a note is refused (`pages_carry_no_note`), and a page with nobody to text is refused
      (`no_phone_to_text`);
    - the cooldown, the `kids_parent_pages` log and the room scope all apply;
    - the kiosk is refused;
    - without a reason, the old free-text email works exactly as before, but no screen offers it any more.
  - `kids_page_status`: per child, who a page would text (`recipient_list`: first names and numbers), whether
    anyone can, and the last page and cooldown, for the "Paged … by …" note.
  - The pickup confirmation is a **statement-level** trigger on `kids_check_ins`, so one checkout is one text per
    household. `check_out_children` is untouched.
  - `sms_inbound_keyword`: STOP, START and HELP. Executable by service_role only.
  - `claim_queued_notifications`: a page more than 20 minutes late is skipped, and a confirmation more than 3 hours
    late is skipped.
- **`20260322442600_children_ministry_is_grade_8_and_under.sql`**: one helper, `church.kids_ministry_fit`,
  returning `in`, `out` or `needs_grade`. It uses the same rule check-in already uses
  (`kids_is_past_eighth_grade`): a grade of 8 or under; or, with no grade, under 14 by birth date. Used by:
  - `kids_consent_coverage`, which gains `children_needs_grade`;
  - `kids_consent_roster` (the list and Remind);
  - `kids_queue_consent_reminders` (weekly and Remind).

  New: `kids_needs_grade_list`. Check-in, Youth and People counts are unchanged.
- **The PDF** (`render-consent-pdf`): puts the frozen number where `[phone]` is in the text checkbox's line.
- **Edge function `sms-inbound`** (`verify_jwt = false`): checks `X-Twilio-Signature` with `TWILIO_AUTH_TOKEN`,
  then calls `sms_inbound_keyword`. The signature check lives in `_shared/twilio.ts`, with vitest tests against a
  vector computed independently.

## Tests
`./supabase/tests/local/children_sms/run-local.sh` runs a throwaway Postgres on :55440 and covers 9 groups:
- the wording;
- consent: the new form version, the required checkbox, signing with and without a phone, and the office;
- the pickup code;
- STOP / START / HELP;
- room scope;
- paging;
- pickup confirmation;
- the staleness rules;
- Grade 8: Grade 8 in, Grade 9 out, by age, needs a grade, a household with only a 10th grader not counted or
  reminded.

Three deliberate-break checks must fail the run:
- `--negative-scope` (drop the volunteer room filter) is caught as FAIL 5d;
- `--negative-stop` (ignore STOP) is caught as FAIL 4b;
- `--negative-grade` (count Grade 9+ again) is caught as FAIL 9b.

Not tested locally: `sign_kids_consent`'s own refusal of an unticked required box. It is production code and is
not copied into the stub; the test checks that `sms_consent` is on the version's required list, which that check
reads.

## Judgement calls (database)
- **Consent belongs to a phone number.** A new number voids it until a new yes (`sms_consent_phone`).
- **START clears an opt-out but never creates consent.** If they never said yes, START alone doesn't start texts.
- **Signing the form again with the box ticked after a STOP is a fresh yes.** Twilio may still block the number
  until they text START.
- **The text checkbox is required (Mulu).** The consequence: a parent with no mobile phone at all can't complete the
  form until the office records it some other way. Carriers' campaign review may also ask whether text consent is a
  condition of service. Earlier, the wording said consent was not required; Mulu removed that.
- **Two adults sharing one phone number get one text, not two.**
- **A name that can't be written in plain characters** (Amharic script only) makes the text say "your child". A
  list never mixes names with "your child": one name that can't be written turns it into "Your 2 children".
- **A long text shrinks rather than splitting into two:**
  - first the children's names become "Your N children";
  - then the name of the person picking up is dropped;
  - a room name is cut to 24 characters.
- **No room on file:** the page says "the Children Ministry check-in desk".
- **Pickup confirmation, who gets it:**
  - Someone from outside the family picking up (an authorised friend) means every adult gets it.
  - An auto-expired check-in is not a pickup, so no text.
  - When only a typed name is on file, its first word is used ("Tsion Friend" becomes "Tsion").
- **The cooldown holds pages:** one per child per 5 minutes, from any teacher.
- **Room scope applies to everything `send_parent_message` does** for a volunteer, including the old free-text
  email path.
- **The page shows parents' first names and mobile numbers to the volunteer sending it.** Mulu asked for this; it
  only covers children in that volunteer's own room.
- **The kiosk can no longer reach `send_parent_message`.** It had no button for it anyway.
- **A volunteer on a station shift token** is scoped by their own staffing row, even on a shared tablet.

## Judgement calls (UI)
### The pager (text only)
- **One dialog**, `ParentMessageDialog`, behind every row's "Page parent": Still here, the roster sheet and the
  station room. Title "Text <child>'s parents". The 4 reason chips, then "Text parents". No email, no note box,
  and `_message` is never sent with a reason. It says who will get it, from `kids_page_status.recipient_list`
  ("Texts Selam (301) 555-0111 and Dawit (301) 555-0117").
- **Nobody to text** (`can_page` false): chips and button disabled, "No phone to text. Find the parent another
  way." `no_phone_to_text` maps to the same words. `pages_carry_no_note` gets a generic error, since the screen
  never sends a note.
- **Cooldown**: locks the chips, and the dialog shows "Page again in m:ss". The time is
  `kids_page_status.next_allowed_at`, refreshed every 20 s and after every send. The `page_cooldown` DETAIL is
  Postgres's own timestamptz text, so `parsePgTimestamp` normalises it. Times are shown in organizations.timezone,
  default America/New_York.
- **Row actions**: [Page parent] [call icon] [Check out].
  - The call button is icon-only, with tooltip and aria-label "Call Nebiyu · (301) 675-0779". No number shows a
    disabled icon-sized "No number".
  - "Page parent" is disabled, with the tooltip "No phone to text", when nobody can be texted. It counts down,
    "Page again in 4:04", through the cooldown.
  - "Paged 10:42 AM by Saron" sits under the name.
- **Under 640px the row keeps one line**:
  - Call goes into the "⋯" menu.
  - "Check out" drops its word (the icon stays).
  - The tag number and the allergy/restriction marks move into the line under the name.
  - During the cooldown, "Page parent" shows the countdown alone ("4:04"; the full words are its tooltip and
    aria-label). "· Page again in 4:04" also wraps onto its own line under the name. With the full words, the
    child's name was cut to "Han…".
- **Station room roster**: it has no phone numbers, so it has no Call. Under 640px, Move and the safety card go into
  the "⋯" menu. That makes the safety card two taps on a phone; tablets are wider than 640px.
- **Page parent needs `kids.checkin`**: a read-only viewer (leadership_viewer) is not shown it.

### Room scope and the volunteer's main screen
- The station's "Choose your room" asks `station_session_rooms` for `_for_roster` and lists every room with "I'm
  serving here". The Move dialog uses the desk's unscoped list. CheckInStationPage and the kiosk never pass
  `_for_roster` (verified).
- **/kids for a teacher**:
  - The route takes `kids.checkin` (`KIDS_PAGE_REQUIRES`), and the nav item goes to /kids.
  - Someone without kids.read and kids.write gets only Live, with "Still here in <their rooms> (n)" built from
    `kids_still_here`. No stat cards, tiles or other page tabs. The module's route tabs (Check-in station,
    Check-out, Incident reports) stay, as they were already theirs.
  - Their rooms are `station_session_rooms(_for_roster)`. When it is empty, the station's own `StationRoomsPanel`
    is shown right there; once they start a shift, the view switches to their list.
  - **Check out** for a teacher goes to /checkout, the ordinary code / QR / override flow. The no-code release
    button stays kids_admin-only.
- Leaders' Live is unchanged; the room tiles also follow `my_classroom_scope`.

### Consent
- **Kiosk step and My Church checkbox: removed.** Consent is the **required** "I agree to receive Children Ministry
  text messages at [phone]…" tick in section 3 of the Parent / Guardian Consent form. It is validated through
  `required_acknowledgments` like the others, and shows "(needed)".
- **"[phone]"** is filled with the signer's number:
  - **My Church**: the full number from their own record.
  - **Desk**: the masked number from `station_household_adults`, the only number the desk ever sees. If the adults
    can't be read there, the signer is treated as having no number.
  - Until the number is known, the box can't be ticked.
- **No number on file**: an inline phone input under the option. The box stays locked until it is a whole US
  number (10 digits, area code 2–9). It is sent as `answers.sms_phone` = "301-555-0144", and only when the box is
  ticked. A number that stops being whole unticks the box.
- **"Terms & Privacy: alic.org"** is shown as a link to https://alic.org (a `[PLACEHOLDER]` would stay plain text).
- **Office card** on the member profile (adults only), for an org admin, members.write or kids.override (kids_admin).
  A kids_admin without members.read cannot open /members/:id. A yes requires "How did they give consent?".

### Grade 8
- The Reports > Consent card says "Children Ministry children only: nursery to Grade 8". "Needs a grade: N" opens
  `kids_needs_grade_list`: name, family and last check-in. The name links to /members/:id for members.read holders,
  and is plain text for anyone else.
- The line is hidden when the coverage row has no `children_needs_grade` (an older database), and is a disabled
  "Needs a grade: 0" when nobody needs one.

### Deploy order
The screens need 20260322442400, 442500 and 442600 applied first. Then regenerate types.ts and drop the
hand-added blocks (marked "Children SMS (hand-added …)" and "Children SMS / Grade 8 (hand-added …)").

## Placing volunteers in rooms: today's behaviour kept (Mulu, 2 Dec, option 3)
- **Leaders** place volunteers in Children Ministry > Volunteers (`VolunteersTab`): `assign_session_staff` /
  `end_session_staff`.
- **Volunteers** can still start their own shift in any room on Check-in station > My room ("I'm serving here",
  `start_my_shift`, unchanged).
- Both write `church.kids_session_staffing`, which is what the room scope reads. A volunteer sees and pages only the
  room they are serving in right now.
- The "not assigned, ask the director" dead end is gone:
  - the station lists every open room with "I'm serving here", and a roster opens only for the room they serve in;
  - the Live tab sends a volunteer serving nowhere to that picker ("Choose your room", `/checkin?rooms=1`).

## Children Ministry is nursery through Grade 8 (Mulu, 2 Dec)
Computed from the code only; production was not queried. The migration comment of 20260322390000 recorded, on
9 October:
- **23 children in Grades 9–12.** They leave the consent counts, the list and the reminders.
- **398 children with no grade and no birth month.** These become **"Needs a grade"**: not counted and not
  reminded until the office adds a grade or birth month.

**This is the big one.** Until those records are fixed, roughly half of today's consent list moves to the
"Needs a grade" list, and those families get no reminders.

## Fixed 2 Dec: one pickup text per family, not per child
- **The bug (found in the local preview):** `check_out_children` releases children one statement at a time, so the
  statement-level trigger sent the other parent a separate "picked up" text for each child.
- **The fix, in `queue_pickup_confirmation_sms` (442500):** a confirmation already queued in the same transaction,
  for the same household, the same person picking up and the same recipient, is extended to name the next child.
  No second text is queued. A later, separate checkout is still a new text.
- **Tests:** test 7a now releases the children one statement at a time, as the real function does.
  `--negative-perchild` (one text per child again) must fail the run (FAIL 7a).
