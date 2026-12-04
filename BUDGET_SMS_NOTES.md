# Budget SMS: running notes (branch `feature/budget-sms`, nothing committed)

Worktree: `../approval-agenda-budget-sms`, from main `31b6ee4` plus a copy of the uncommitted Children Ministry SMS
work (442400 / 442500 / 442600, `_shared/twilio.ts`, `sms-inbound`, the children_sms harness). Built on top of it.
**Nothing has been applied to production or any Supabase project, and no text or email has been sent.**

## What Mulu approved
Text ONLY these 12 budget events, alongside the existing emails, which stay exactly as they are. Every other budget
notification stays email only. Each text is one GSM-7 segment, ends with a blank line and `Reply STOP to opt out.`,
and links `alic.org/budget`.

## The 12 events: where each is decided, who gets it, what it says
Every text goes to the same logins its email goes to, and is queued only after that email was sent.
`\n\nReply STOP to opt out.` follows every body below.

| # | Event | Where the email (and now the text) is decided | To | Text |
|---|---|---|---|---|
| 1 | expense submitted | trigger `budget.notify_expense_status_change` (20260228000000) → `handle-workflow-notification` → `plan.ts planStatusChange` → `content.ts getExpenseNotificationContent`, `pending_leader`, reviewer role `admin` | every **admin** of the branch except the requester (`getUsersByRole`) | `ALIC Budget: Abel (Worship) submitted an expense: "Office Supplies" $250.00. Please review: alic.org/budget` |
| 2 | leader approved | same, `leader_approved`, role `treasury` | every **treasury** login of the branch, except the requester | `ALIC Budget: "Office Supplies" $250.00 (Worship) was approved by Selam and needs your payment approval: alic.org/budget` |
| 3 | treasury approved | same, `treasury_approved`, role `finance` | every **finance** login, except the requester | `ALIC Budget: Payment for "Office Supplies" $250.00 (Worship) is approved and ready to process: alic.org/budget` |
| 4 | yearly request submitted | trigger `budget.notify_allocation_status_change` → same function → `getAllocationNotificationContent`, `pending`, role `admin` | every **admin** of the branch, except the requester | `ALIC Budget: Abel (Worship) submitted a 2027 budget request for $12,000. Please review: alic.org/budget` |
| 5 | sent to the Board | `budget.send_to_board` (latest 20260322441100) posts `kind: sent_to_board` → `plan.ts planBoardDigest` → `getBoardDigestContent`, one per batch | the email goes to `BOARD_EMAIL` (board@alic.org); the text goes to the login(s) whose `profiles.email` is that address | `ALIC Budget: 2 budget requests for 2027 are ready for Board review: alic.org/budget` |
| 6 | Board sent back | `budget.board_decide_many` (latest 20260322441700) posts `kind: board_returned` → `plan.ts planBoardDecision` → `getBoardDecisionDigestContent`, one per branch | every **admin** of each branch in the batch (the "local leaders") | `ALIC Budget: The Board sent 2 budget requests back with comments: alic.org/budget` |
| 7 | deadline reminder | cron `budget-request-reminders` → `budget.request_reminder_sweep` → `budget.queue_request_reminders` (20260322440000) → `budget.request_reminders` → `send-budget-reminders/index.ts` → `sms.ts reminderText` | each **contributor** whose ministry has not submitted (`request_reminders.user_id`) | `ALIC Budget: Worship's 2027 budget request is due Jan 31. Submit at alic.org/budget` (the real day: "Nov 1") |
| 8 | expense not approved | as #1, `leader_denied` | the **requester** (`expense_requests.requester_id`) | `ALIC Budget: Your expense "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget` |
| 9 | payment not approved | as #1, `treasury_denied` | the requester | `ALIC Budget: Payment for "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget` |
| 10 | payment complete | as #1, `completed` | the requester | `ALIC Budget: Payment for "Office Supplies" $250.00 is complete. Ref: CHK-1042.` |
| 11 | yearly approved / partly approved | as #4, `approved` / `partially_approved` (from `board_decide`, `board_decide_many`, or `release_yellow` once the last Yellow moves) | the requester (`allocation_requests.requester_id`) | `ALIC Budget: Worship's 2027 budget is approved: $10,500 of $12,000. Details: alic.org/budget` |
| 12 | yearly not approved | as #4, `denied` (`council_decide` or `board_decide`) | the requester | `ALIC Budget: Worship's 2027 budget request was not approved. See the notes: alic.org/budget` |

**Not texted (email only, unchanged):** the requester's own copies of #1–#3 ("submitted", "approved", "payment
approved"); recalls; cancellations; the Council's conditional approval; the Board's final-approval digest to admins;
Yellow released later; ministry flags (`handle-ministry-flag-notification`); the August "it opens on 1 September"
reminders. `send-budget-notification` is the old client-side email: nothing in `src` or the migrations calls it, and
it is untouched. Nothing else can text: the database accepts only the 12 kinds.

Worth knowing: **"the ministry leader" in #1 is the branch's admins**, because that is who the email goes to
(`reviewerRole: "admin"`), not `budget.ministries.leader_id`. A single-request Board "return" (`board_decide`) sends
no email today (the status becomes `under_review`, which is silent), so it sends no text either; only the bulk
`board_decide_many` return emails the admins.

## How it works
- **The words**: ONE place, `supabase/functions/_shared/budgetSms.ts` (12 builders, the GSM-safe name helper ported
  from `church.sms_safe_name`, money and dates). On the TS side, because that is where every recipient list is built.
- **Who**: `handle-workflow-notification/plan.ts`. The recipient code from `index.ts` moved there unchanged, and each
  email entry may carry its text. A text exists only on an email entry, to that email's login.
  `send-budget-reminders/sms.ts` does #7 for each reminder row.
- **When**: after the emails are sent. `index.ts` queues only the texts whose email Resend accepted
  (`textsToQueue(planned, result.sent)`); the reminder queues its text only when `result.ok`. Queuing never throws and
  never changes the emails' result.
- **The send**: `church.queue_budget_sms(kind, org, user_ids, body)` (service role only) maps each login to its member
  record, applies THE RULE, gives one text per phone, and inserts `church.notification_log` rows (channel `sms`,
  `sent_by_name 'ALIC Budget'`). The existing `send-kids-notification` cron sends them through Twilio. It refuses any
  kind but the 12, and any body that is not one plain GSM-7 segment in the `ALIC Budget: … Reply STOP to opt out.`
  frame. It never cuts or splits a body.
- **Timing**: a text that would land between **9 PM and 8 AM** (branch time zone) gets `not_before` = 8 AM. In
  `claim_queued_notifications` (copied from 442500, lines marked `-- 442700`), a budget text more than **12 hours**
  past its send time is skipped. Children rows are unchanged.
- **Privacy**: the log's only read policy ("Kids team can view notification log") is re-created to exclude
  `budget_%` rows. Otherwise every Children Ministry volunteer could read expense titles, amounts and leaders' numbers.

## Consent design
- **Separate from Children consent.** Two new columns on `church.people`: `budget_sms_consent_at` and
  `budget_sms_consent_phone`, next to the Children ones. Columns rather than a table: one yes per program, read on
  every text, the same "consent belongs to a phone number" rule.
- **THE RULE**, `church.sms_can_text_budget(person)`, mirrors `church.sms_can_text`:
  - active, not merged, not a child;
  - `budget_sms_consent_at` is set;
  - `sms_opted_out_at` is null;
  - the phone has 10 digits;
  - the phone is still the number they said yes for.

  `notify_by_sms` (the Children yes) is deliberately not read.
- **Login → phone.** Budget recipients are logins (`profiles.id`). A phone and a consent live on `church.people`,
  linked by `people.profile_id` (at most one per branch). `church.budget_sms_person(login, branch)` picks the record
  that can be texted first, then the one in the event's branch. The Board login is in every branch.
  `profiles.phone_number` is not used: STOP is recorded on `church.people` by number, and texting a number that has
  no person record would put it out of STOP's reach. **No linked member record, or no mobile on it: no text.**
- **The toggle**: "Text me budget alerts", a "Budget texts" card on **My Church > My details**.
  - Shown only to a linked login holding a budget role (admin, contributor, treasury, finance or board) in any branch
    (`church.budget_sms_eligible`). Everyone else never sees it.
  - Turning it on IS the consent. The sentence under it comes from the database (`church.budget_sms_consent_text`)
    with their number in it:
    `I agree to receive ALIC Budget text messages at (301) 555-0137: alerts when an expense or budget request needs my
    review or is decided, and budget request deadline reminders. Message frequency varies. Message and data rates may
    apply. Reply STOP to opt out, HELP for help. Terms & Privacy: alic.org`
  - States: off, on ("On since … Texts go to …"), number changed, replied STOP, and no mobile number (switch
    disabled).
- **Recording it**: `church.set_my_budget_sms_consent(bool)`.
  - It applies to every member record linked to the login (one per branch), each on its own number.
  - Each one is logged in the SAME `church.sms_consent_events`: `program 'budget'`, `source 'profile'`, the exact
    words, `sms_program.budget_consent_version`, and who.
  - New: the column `program` (`'children'` by default for existing rows, `'budget'`, and `'all'` for STOP / START /
    HELP replies), and the source `'profile'`.
- **STOP is global**: it sets `sms_opted_out_at` on every record with that number, which stops Children and budget
  texts alike. START clears it.
  - **A budget yes does NOT undo a STOP** (unlike the Children form). Otherwise turning on budget texts would quietly
    restart Children texts someone had stopped. The card says "Text START to our number to get them again".
- **HELP** now names both programs, since they share one number:
  `ALIC alerts: Children Ministry and budget messages. Msg & data rates may apply. Reply STOP to opt out. Help: alic.org`
  (117 characters; no church phone number, Mulu 2 Dec). A leader who only gets budget texts should not be told only about pickup codes.

## Go-live blockers
Inherited from Children SMS: none in this code (Mulu, 2 Dec 2026).
- Terms & Privacy is **alic.org**, and the HELP reply ends **"Help: alic.org"**. There is no church phone number.
- Mulu accepts carrier registration, the Twilio inbound webhook and Twilio's HELP setting as they are, so they are
  not tracked as blockers.
- Twilio sending must be configured for any text to leave (today every SMS row is released with "no provider
  configured").

New for budget:
- **Deploy order**:
  1. 442400, 442500, 442600, then **20260322442700**;
  2. then deploy `handle-workflow-notification` and `send-budget-reminders` (and `send-kids-notification`, which only
     has a type change);
  3. then regenerate `types.ts` and drop the blocks marked "Budget SMS (hand-added …)".

  Deployed early, the functions' queue call fails and is logged, and the emails still go.
- **Logins must be linked to member records with a mobile number.** Many staff logins may not be. **The Board login
  (board@alic.org) is a shared login and probably has no member record**, so #5 texts nobody until the office links
  one (a person whose phone should get Board texts). Separate Board logins would each get their own text.
- Nobody has budget consent on day one, so no budget texts go until leaders turn the toggle on.

## Judgement calls
- **Builders in TS, the rule in SQL.** The recipient lists are built in the edge functions, so the text is built
  beside them. Whether someone may be texted is one SQL function, like Children.
- **Text only for an email that was actually sent.** If Resend refuses the batch, no text goes either.
- **index.ts's recipient code moved to plan.ts** so it could be tested. A vitest copy of the OLD code, verbatim from
  main, is run against it for every status pair (more than 500) and both Board digests: same emails, same people,
  same content, same order.
- **Shrink, never split.** Names are capped first: title 40, ministry 24, first name 20. Then:
  1. the title is cut at a word with "..." (never below 8 letters);
  2. then dropped ("An expense of $250.00");
  3. then the person's name (or the payment Ref) is dropped;
  4. then the ministry.

  A name with no plain letters (Amharic only) becomes "A ministry" / "Your". First names only ("Abel" from
  "Abel Tesfaye").
- **"See the notes" only when there are notes**; otherwise "Details:", so the text never points at notes that do not
  exist.
- **#10** has no link, as approved; with no payment reference, "Ref" is left out.
- **#11** gives the amount approved now: Green when there is a split. "$X of $Y" only when part is approved, else
  "$Y". **All Yellow (nothing Green) sends no text**: the email says "waiting on giving", and a text saying
  "approved: $0" would mislead. A text follows when the status changes.
- **#7**: no text for the August "upcoming" stage, because the form is locked and "Submit at …" would send a leader
  to a refusal. The date is the real last day ("Nov 1"). Several ministries: "Your 2027 budget requests are due
  Nov 1".
- **#5**: the Board text goes to the login(s) whose email IS the Board inbox, the same "people" as the email. It is
  queued in the branch of the batch's first request.
- **Amounts**: expenses `$250.00`; yearly budgets in whole dollars (`$12,000`), with cents only when there are cents.
- **Quiet hours and staleness**: not in the brief; added because budget news is never urgent and leaders are texted
  by other people's late-night clicks.
- **The log's read policy** is narrowed so budget rows are not visible to the Children Ministry team.
- **program `'all'`** for keyword replies (the brief named `'children' | 'budget'`): a STOP is about the number, not
  one program. `sms_inbound_keyword` is copied from 442500 with its changed lines marked `-- 442700`.

## Tests
- **Local SQL** `./supabase/tests/local/budget_sms/run-local.sh`. A throwaway postgres:15 on **:55441**: the
  Children prelude, then `budget_sms/prelude.sql`, then 442400/442500/442600, then 442700. ALL BUDGET SMS TESTS
  PASSED:
  1. the toggle: yes, no, not staff, no phone, not linked, number changed; the log; the programs kept separate
     (Children consent alone gives no budget text, and the reverse);
  2. each of the 12 events queues exactly one text, word for word, to the one right person. Not to the admin with
     Children consent only, the one with no yes, no record, no phone, a changed number, or a shared number. Each is
     one plain segment;
  3. only the 12 kinds, and only one plain segment in the frame:
     - 161 characters, curly quotes, a missing STOP line or a missing prefix are refused;
     - a signed-in user cannot queue;
     - every old kind is still accepted;
  4. STOP stops budget texts (and Children); a budget yes does not undo it; START does; HELP;
  5. quiet hours; the 12-hour staleness; Children rows claimed as before;
  6. the Children team cannot read budget rows.

  Deliberate breaks, each caught:
  - `--negative-consent` (text without a yes) → FAIL 1a;
  - `--negative-children` (Children consent counts) → FAIL 1m;
  - `--negative-stop` (ignore STOP) → FAIL 4a.
- **vitest**:
  - `_shared/budgetSms.test.ts`: the 12 texts word for word, the variants, the worst cases, and a sweep of 14,400
    combinations, all one GSM-7 segment; the port of the safe-name helper.
  - `handle-workflow-notification/plan.test.ts`: every event's emails and texts, and the old-code comparison.
  - `send-budget-reminders/sms.test.ts`.
  - `src/modules/portal/services/budgetSmsService.test.ts`.
- **Gates**:

  | | Before | After |
  |---|---|---|
  | `./scripts/typecheck-gate.sh` | 38 known, none new | 38 known, none new |
  | `npx vitest run` | 85 files / 903 tests | 89 files / 954 tests |
  | `npm run build` | ok | ok |
  | Children SMS local suite | passes | passes |
  | `deno check` | | passes on the three edge functions touched |

- **Screenshots** (fictional mocks, no sign-in, every Supabase request answered locally):
  `redesign-screenshots/budget-sms/budget-sms-{off,on,changed,stopped,nophone}-{1440,390}.png`.

## Fixed 2 Dec: the Children message log no longer lists budget texts
- **The bug:** `church.kids_notification_log()` (20260320002000) is SECURITY DEFINER, so the table policy hiding
  budget rows didn't apply to it. Any Children Ministry leader calling it got each budget text's kind, recipient
  name and phone (not the body). No screen calls it yet.
- **The fix:** 442700 redefines it, unchanged apart from `AND n.kind NOT LIKE 'budget\_%'`.
- **Tests:** 6c / 6d (the RPC shows no budget rows, and still shows Children rows). `--negative-logleak` must fail
  the run (FAIL 6c).
