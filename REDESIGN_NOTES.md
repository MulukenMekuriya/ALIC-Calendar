# Web UI redesign — running notes (branch `redesign/web-ui`, nothing committed)

For Mulu to review in the morning. Nothing has been committed, pushed, merged or deployed.

## Approved changes

- **Logo goes to each user's home (approved by Mulu, 2 Dec 2026).** Checked: sign-in always lands on
  `AFTER_SIGN_IN = "/dashboard"` (`auth/utils/safeNext.ts`, used by `Auth.tsx`), and the `/dashboard`
  route's `ProtectedRoute staffOnly` forwards each role from there: kiosk login → `/kiosk`;
  admin / contributor / treasury / finance / board (`STAFF_ROLES`) → stay on `/dashboard` (Calendar);
  everyone else (member, kids volunteer, offering counter, a member with only module grants) → `/my`.
  So the logo already lands everyone exactly where sign-in does. It stays `to="/dashboard"`; no code change.

- **"Who can use these modules" moved from People > Directory to Administration > Users & roles (approved by Mulu, 2 Dec 2026).**
  Same `ModuleGrantsPanel` component, same dialog, same `canGrant={isAdmin}` check (the panel renders nothing for
  non-admins, and `/users` is admin-only anyway, so exactly the same people see it). It sits above the user list.
  Removed from `MembersDashboard`. Nothing else linked to it; the code comment in `Users.tsx` that said
  "set from Members -> Manage access" now points to this page. The "Set up members from logins" backfill card
  stays in People: it is gated on `members.write`, so a members admin who is not an org admin uses it, and
  `/users` would lock them out (not moved; Mulu to decide).

- **My Church household names stay as built (approved by Mulu, 2 Dec 2026).** Households are named from their adults
  ("Nebiyu's household"), which is how it is said in Ethiopian usage. No code change; the stored-name fallback is not
  wanted. Accepted side effects: renaming a household in the edit dialog doesn't change the on-screen title, and a
  member in 2+ households sees "Household" on each card.

- **Member profile on one page (approved by Mulu, 2 Dec 2026).** All sections stacked on one page, as in My details;
  the Overview / Family / Medical / Serving / Groups tabs are not coming back. No code change. Accepted side effect:
  every section loads its data when the profile opens, not when its tab is opened.

- **Budget Ministry Summary "Used" column kept (approved by Mulu, 2 Dec 2026).** Paid ÷ approved, display only. No code change.

- **Follow-up tab shown only to contributor + members.read (approved by Mulu, 2 Dec 2026).** It lives inside People,
  so it needs the contributor tier and `members.read`; on main the sidebar link showed for any contributor. No real
  loss: `/workflows` already sent anyone without `members.read` to `/my`. No code change.

- **Kids Volunteers "Serving now" keeps its "Since" column (approved by Mulu, 2 Dec 2026).** Shows when each shift
  started (`started_at`, already loaded). Display only; no code change.

- **"Kids" / "Kids Ministry" → "Children Ministry" in visible labels (approved by Mulu, 2 Dec 2026).** Sidebar item,
  top-bar title and the first route tab read "Children Ministry"; the phone bottom bar reads "Children" (new optional
  `shortLabel` on `AppModule`). Every visible "Kids Ministry" in staff/member screens (38 lines in 17 files: kids,
  members, rooms) now says "Children Ministry". One wording test updated (`consentState.test.ts`, same behaviour).
  Unchanged on purpose: routes (`/kids…`), file/component names, permission keys and labels like "Kids volunteer";
  `BOARD_RELEASE_REASON` (written to the database as `override_reason`); the Galaxy Tab kiosk (`KioskPage`,
  `kioskStrings.ts`: 7 "Kids Ministry volunteer/leader" sentences plus the "Kids Check-In" header); Edge Function
  emails/PDFs (`send-kids-notification`, `render-consent-pdf`). Printed name tags contain no "Kids" text; only the
  print window's `<title>Kids labels</title>`, which never prints. Screenshots: `redesign-screenshots/children-rename/`.

- **Budget request dialog keeps the approval-path stepper (approved by Mulu, 2 Dec 2026).** Display only (Submitted →
  Under review → Conditional approval → Board review → Final approval, from the request's current status). No code change.

## Functionality audit (morning of 2 Dec 2026)

Full diff vs `main` audited file by file. 10 behaviour changes found that the notes did not cover; all reverted:
- Shell: logo link back to `/dashboard`; branch switcher back on phones; User guide link back on phones (drawer); Escape no longer clears the search.
- `index.css`: stacked tables no longer hide checkbox cells on phones.
- Calendar: event status badge threshold back to 50px (was 80px).
- People: phone row selection + "select this page" restored in the Directory; Import / Add member back on every Members view; profile back arrow back on phones.
- Kids: station search results no longer list children's names on the shared desk screen (count only, as before).

Flagged, left as is (decide):
- ~~Follow-up tab now needs contributor **and** members.read~~ → **APPROVED** (see Approved changes).
- ~~My Church no longer shows the stored household name~~ → **APPROVED as is** (see Approved changes).
- ~~Member profile on one page~~ → **APPROVED** (see Approved changes); loading every card at once is accepted.
- ~~Budget "Used" column~~ → **APPROVED** (see Approved changes); the 100%-when-approved-is-$0 case is accepted as is.
- ~~Kids Volunteers "Serving now" gained a "Since" column~~ → **APPROVED** (see Approved changes).

Pre-existing on `main` — FIXED (approved by Mulu, 2 Dec 2026):
- **Budget spending chart months out of order** (`/budget`, "Monthly Trend"): `BudgetSection.tsx` grouped by a `YYYY-MM`
  key but sorted by the "Apr 2026" label, i.e. alphabetically. Now sorted by the key; labels unchanged. Verified with
  fixture data: Jan → Nov in order at 1440 (and Jan, Apr, Jul, Nov ticks at 390). The same bug remains in the unused
  `BudgetOverviewCharts`, `ContributorBudgetCharts` and `AllocationOverviewCharts` (left alone on purpose).
- **React key warning in `GoogleCalendarView`**: `hours.map` returned a keyless `<>` fragment. Now `<Fragment key={hour}>`.
  Console sweep (7 pages × 1440/390) shows no key warning.

Known pre-existing issue — NOT ours to fix (for the inventory app's developer):
- **`POST /api/session` 404, 3× per page load** (plus Chrome's `session:1` lines, same requests). Cause:
  `AuthContext.syncSessionWithExternalApp` (added Nov 2025, "session exchange") posts the Supabase access/refresh tokens
  to `/api/session` on each auth event (the `onAuthStateChange` listener and the initial `getSession()`), so that the
  separate inventory app (Next.js, own repo, proxied under `/inventory` by `vercel.json`) can share the login. Nothing
  answers that path: there is no Vite proxy locally, and `vercel.json` forwards only `/api/inventory/*` and `/api/admin/*`
  to the inventory app, not `/api/session`. The call fails quietly (caught; no user impact). `AuthContext.tsx` is left
  exactly as on `main` by decision. Options for that developer: add an `/api/session` route in the inventory app plus a
  `vercel.json` rewrite to it, or confirm the sync is no longer needed so it can be removed here.

## Status at end of night (2 Dec 2026)
- **All modules restyled**: shell, Calendar, People, Kids, Giving, Budget, Inventory + Administration, My Church, 404. Pre-login pages, `/kiosk` and native apps untouched (out of scope).
- **Checks**: `npx vitest run` → 75 files / 841 tests passed. `scripts/typecheck-gate.sh` → "typecheck unchanged: 38 known errors, none new." ESLint on every changed file: no new errors (the 12 reported are identical on `main`).
- ~107 changed/new files, all uncommitted on `redesign/web-ui`. Run `git status` / `git diff --stat` to review.
- **Top decisions to make** (details per module below): ① ~~Member profile tabs → one page?~~ APPROVED ② `/public` calendar picking up the new look? ③ ~~Budget's display-only stepper~~ APPROVED ("Used" column APPROVED) ④ Event requests / Batches / expense side panels not built — want them? ⑤ the three removed 404 admin links. ⑥ Pre-login pages: separate task?

## Shell changes made after the first review
- My Church moved to its own sidebar row above the user card (the user's name was being truncated).
- Desktop content top padding 32 → 28px (mockup).
- `TopBarTabsList inPage` option: renders page tabs as an underline row in the page. Used where a module already has route tabs in the top bar (Event requests, People views) so two tabs are never active in one row.
- Page tabs now come before route links in the top row; Kids hides its own "Kids Ministry" route tab on /kids.
- Status colours (`ok/warn/bad/tint/navy/cross/page`) accept opacity modifiers.

## How to see it
- `npm run dev` → http://localhost:8080 (sign in as usual).
- Screenshots: `redesign-screenshots/<module>/<screen>-1440.png` and `-390.png` (git-excluded via `.git/info/exclude`, not `.gitignore`, so no tracked file changed).
- The screenshots come from a headless Playwright harness that plants a FAKE session and answers every Supabase request locally — no password used, nothing sent to production. So **data screens render empty**; they show layout, not real rows. Harness: the session scratchpad `shoot.mjs` (not in the repo).

## Decisions taken overnight (provisional — please confirm)
1. **Home** — no new Home page (would be new functionality). `/dashboard` stays the calendar. Phone bottom bar: Calendar · People · Kids · More.
2. **404 nav links removed** — "Users & Roles" (`/admin/users`), "Branches" (`/admin/branches`) and "Ministries" (`/admin/ministries`) pointed at pages that do not exist. They are out of the nav. The working OLD pages (`/users`, `/branch-ministries`) are the Administration tabs "Users & roles" and "Ministries". **Decision for Mulu.**
3. **Kids for volunteers** — a kids_volunteer (no `kids.read`) gets Kids → Check-out, with tabs Check-in station · Check-out · Incident reports.

## Shell (done)
- Tokens: handoff palette in `src/index.css` (+ Tailwind names `page`, `navy`, `cross`, `tint`, `ok/warn/bad`), Inter + Noto Sans Ethiopic.
- The pre-login pages (`/auth`, `/welcome`, reset) also pick up the new blue because they share `--primary`. The public landing site is unaffected (own CSS).
- Sidebar visibility rules unchanged (moved to `src/shared/components/layout/navigation.ts`).
- Page tabs now render in the top bar via `TopBarTabsList` / `TopBarTabsTrigger` (`PageTabs.tsx`); tab state/behaviour unchanged.
- Sidebar hide state is remembered per browser (localStorage).
- The old "Admin" role badge in the top bar moved to the user card under the name.
- The ⌘K hint in the mockup search box is not built (would be a new shortcut).
- Search placeholder stays "Search events and budget…" because that is all it searches today; the mockup's "people, families, events" would promise more than it does.

## Open questions
(added per module below)

### Administration + Inventory (done — `redesign-screenshots/admin/`)
- **Users "Staff & leaders | Members" switch**: the mockup shows two separate views; today's toggle *adds* members to the staff list. Kept the single "Show members (N)" toggle, restyled. Want the two-view switch? (That's a behaviour change.)
- **Ministries "Active | Hidden" switch**: not added (would be a new filter). Hidden ministries still list under active ones.
- Count wording kept as today ("Users (6 staff · 2 members)") rather than the mockup's longer sentence — tests assert it.
- Users table: the separate phone card list was removed; the same table now stacks into cards on phones. Ministries' Leader column now shows on phones (was hidden).
- Inventory stays "Coming soon": restyled placeholder with four "Planned" cards (Assets, Verifications, Transfers, Disposals). Mockup's Add asset / Print labels / Start yearly count / KPIs / table not built.
- RESEARCH.md mentions a Module Grants panel on Users — it actually lives on People → Manage access (members module), not on /users.

### My Church + 404 (done — `redesign-screenshots/mychurch/`)
- Tabs in the top bar; `?tab=` syncing unchanged. Overview laid out like the desktop mockup (tiles → "Waiting on you" + "Recent activity" | "What's on" + birthdays).
- Households named by their adults ("Selam & Dawit's household") via new `src/modules/portal/utils/householdLabel.ts` (+ test). A member in more than one household gets plain "Household" on each card. **APPROVED by Mulu, 2 Dec 2026: keep as is.**
- **Phone mockup not followed in places**: it is a separate member-app design (own bottom nav Home/Family/Giving/Me, "Show check-in code" QR pass, "Serving & groups" card). Those are new features / native-app work, so the phone uses the shared shell. Confirm that's what you want for the web.
- Desktop mockup puts My Church in its own navy header with a "Church office ↗" link — kept the shared shell instead.
- Phone tabs are now the shell's ~32px pills; the old page used 44px-tall tabs for thumbs. Want bigger tab pills on phones everywhere?
- 404: mockup says "Back to the dashboard" but the button goes to `/public`; label is "Go home" so it stays true.
- Small rewordings: "since 2019" → "Member since 2019", "What is on" → "What's on".
- **Pre-login pages (/auth, /welcome, reset) are out of scope and untouched**, and they are far from the member mockups (warm cream/maroon, Fraunces, Amharic switch, "Text me a sign-in code" = new functionality). Decide whether that's a separate task.

### Giving (done — `redesign-screenshots/giving/`)
- Tabs in the top bar; Year / Import / Record a gift kept in the header row. KPI tiles, chart + By fund side by side, stacked tables on phones.
- "Unmatched only" is now a checkbox (was a toggle button) — same state, same effect.
- Gifts has a Status column (Refunded / Unmatched / Posted) built only from fields already shown; "Refunded"/"posted" moved there from the Amount/Batch columns.
- **Not built (data not loaded / new behaviour)**: Batches side detail panel (clicking a batch still opens Gifts filtered to it), Statements "Email statements" + Email column, Funds year-total column + colour dots, Overview last-year comparison bars, Import "Recent imports" table + Finance-role note, Statements' own tax-year select (still uses the page Year).
- New explanatory copy: Import "How it works" steps (written from the real flow, not the mockup's matching claims), Statements hint "Then print the statements or download the address list." Import says "Choose CSV" (no drag-and-drop exists).

### Calendar (done — `redesign-screenshots/calendar/`)
- Header = the date range on screen ("November 29 – December 5" + "This week" badge), Day/Week/Month, ‹ Today ›, Export, "+ New event". Week grid restyled; month grid kept.
- **Phones**: Day/Week become a week strip + agenda list built from the same events (tapping an event does what it did). Each agenda day has "+ Add", which calls the same create-on-a-date the grid's time slot did (9 AM) — otherwise phones would lose create-on-a-date. Month view stays a grid. "+ New event" floats above the tab bar.
- **Event requests**: restyled list (date tile, status badge, room · date · time, requested by), every action and gate unchanged per tab. The mockup's list + detail side panel was NOT built — it would move actions into a panel and add selection state (workflow change). Want it? Status tabs sit inside the page (not the top bar) so two tabs are never active in one row.
- **Rooms**: card grid → table (stacked cards on phones). Mockup's search, type chips, "Type" and "Today" columns not built (no data).
- **Heads-up: the public calendar `/public` shares GoogleCalendarView + CalendarViewSwitcher, so it picks up the new look too.** It's a public page (out of scope) — check it's acceptable, or I can keep the old look there.
- Not built: category colour legend (no category data), "3 requests waiting" link (the Event requests tab already sits next to it), "List" view, recurrence as a chip row (still the existing dropdown).
- Relabels: "Pending Review" → "Pending"; "Create & Submit"/"Publish Event" → sentence case; "Add Room" → "Add room".

### Budget (done — `redesign-screenshots/budget/`; `before-home-*` is the old page for comparison)
- Home | Expenses | Allocations in the top bar (with counts); `?tab=` / `?request=` handling unchanged. Year, Export Report, Request menu kept on the right.
- Budget / Spent / Remaining are now always-visible KPI tiles (before, they only showed while "Budget Metrics" was collapsed). Budget Metrics still expands with Show details.
- **Two small display-only additions — please confirm**: (1) an approval-path stepper in the Budget request dialog (Submitted → Under review → Conditional approval → Board review → Final approval), showing the current status only — **APPROVED by Mulu, 2 Dec 2026**; (2) a "Used" bar in Ministry Summary (paid ÷ approved, both already loaded) — **APPROVED by Mulu, 2 Dec 2026**. Easy to remove if you consider them new features.
- Status badge colours (text unchanged): expenses draft/pending_leader grey, leader/treasury approved blue, pending treasury/finance amber, completed green, denied red; allocations pending grey, under review blue, conditional/board review amber, approved/partially approved green, denied red, carried over grey.
- Not built: "Waiting on someone [N]" tile (placeholder), ministry filter (doesn't exist), expense and request-review side panels (dialogs kept), separate review-note textarea (dialogs already take notes). Tab label "Overview" → "Home" (as today).
- RESEARCH.md mismatch: no Alerts panel renders today (`BudgetAlertsPanel` exists but nothing imports it); "Returned to Council" is an action, not a status.
- The request-review dialog was checked at 1440 only (the harness couldn't click into it at 390).

### People (done — `redesign-screenshots/people/`)
- **⚠ Member profile: the Overview / Family / Medical / Serving / Groups tabs are now ONE page** (3-column grid, every section visible), as the mockup shows. All sections and actions survive; "Add a child" moved into the header (same condition). This conflicts with the handoff's "keep every tab" rule — **APPROVED by Mulu, 2 Dec 2026: keep the one-page layout; do not restore the tabs.**
- /members views: "All people | Data health N | Duplicates N | Birthdays" sit in an underline row INSIDE the page (not merged into the top row as the mockup shows), so "Directory" appears once and only one tab is ever active. The in-page "Directory" view is renamed "All people". Can be merged into the top row later if you prefer the mockup exactly.
- Stats tiles + the two setup cards now show only on the "All people" view (they used to sit above every view; the mockup shows them only on the directory).
- "Families" → "Households" in labels (tiles, column, "Register a household", "In no household" — that last one is also the directory's "Needs attention" filter label). CSV export headers still say "Family" (file format unchanged). Households side panel is titled by the parents ("Selam & Dawit's household"), falling back to the record name.
- `StatusBadge` colours changed (Member green, Regular attendee blue, Visitor amber, No status grey) — anything that imports it changes too.
- Not built (new features): Duplicates search box, "Log call" per follow-up row, birthday tiles linking to profiles, profile "Login linked" badge + address line. "Mine only" stays a toggle (mockup shows a checkbox).
- Follow-up's route tab is only shown to the contributor tier (unchanged rule), so it isn't in the admin screenshots.

### Kids Ministry (done — `redesign-screenshots/kids/`; `before/` has the old screens)
- /kids tabs (Live … Messages) are in the top bar, followed by the leader links Check-in station · Check-out · Incident reports (kept because /kids only has a header button for the station — the other two would otherwise be unreachable from the page). The duplicate "Kids Ministry" route tab is hidden on /kids.
- Header: the big title became a status line ("Session open · service · date · branch" / "No session open"); Refresh, Check-in station, Open today's session kept. The mockup's opened-at time isn't in the data, so the date shows instead.
- Volunteers: role picker is four buttons instead of a dropdown (same four roles, same value). Added a one-line note explaining the existing disabled state for restricted people.
- Check-in station: navy header, big search with Visiting family / Check out a child / Lost slip / My room as large buttons; child tiles + 64px main button; single column on phones. Check-out: big code box, tickable child cards, 56px green release.
- **Household naming at the station**: the selected household's heading is built from its adults ("Selam & Dawit's household", new `src/modules/kids/utils/householdLabel.ts` + test). Search results and check-out still show the stored household name (the search data has no parents). **If production household names read "X family", those two places will still say it — fixing that needs data/DB work.** (Note: People and My Church each also have their own small household-label helper; worth merging into one shared helper later.)
- Search hint is now "Phone number, parent's or child's name" (the search does match household adults).
- Copy: consent "Families" → "Households"; Messages chip "All families" → "All households" (its accessible group name stays "Families" because a test uses it); attendance filter keeps "Family" as in the mockup; check-in button reads "Tap at least one child" when nothing is ticked (it was already disabled).
- Not built: extra header buttons from the mockups (Check-out / Parent kiosk / Exit / My room in the station header). Reports sub-tabs are an underline row, not the mockup's segmented control.
- RESEARCH.md mismatch: "lead-only release without code" isn't on /checkout — it lives in Live's "Still here" panel and the station. Left where it is.
- The kiosk (`/kiosk`) is untouched.
