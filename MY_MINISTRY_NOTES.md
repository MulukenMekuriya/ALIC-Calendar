# My Ministry — running notes (branch `feature/my-ministry`, nothing committed)

## Status — 2 Dec 2026: ALL FIVE WORKSPACES BUILT. Stopped for Mulu's single review.

Checks re-run at the end:
- typecheck gate: unchanged, 38 known errors, none new;
- vitest: 81 files and 872 tests pass;
- `npm run build`: OK;
- local SQL suite: all pass, and both deliberate breaks are caught.

Screenshots (1440 / 390, fictional data) are in `redesign-screenshots/my-ministry/`. **Deploy order: the three
migrations first, then the frontend**, because Administration > Ministries reads `care_type`. Nothing is
committed.

Mulu has answered all eight questions. The same day, church leadership added Youth, True Vine and SMT to the data
model, plus an Impact summary and the rule "one person = one record". Mulu then said **"do all"**: build every
stage back to back (Home cell, Visitation, SMT, Youth, True Vine), keep tests, typecheck and build green, log
every judgement call here, and stop ONCE at the end with screenshots.

Two items from Adme (move "Recent activity" to an Activities tab; investigate the People stat cards) were
**dropped** by Mulu. Nothing had been changed for either.

Nothing has been applied to production or any Supabase project, and nothing is committed. Three migration
files, tested only in a throwaway local Postgres (`supabase/tests/local/my_ministry/run-local.sh`):

- `supabase/migrations/20260322441800_pastoral_care_grant.sql`: the Pastoral care grant (approved).
- `supabase/migrations/20260322441900_my_ministry.sql`: the care-type tag (all five types), team helpers, home
  cells, visitation, member edits, and the RLS rules.
- `supabase/migrations/20260322442000_my_ministry_youth_true_vine_smt.sql`: the Youth / True Vine rosters,
  classes with rooms and teachers, SMT batches, participants and follow-ups with the report,
  `care_add_person` (find before you add), and `ministry_impact`.

**Tests:** 9 groups plus an owner-side check, all passing. Two deliberate-break checks, both caught:
- `--negative`: the whole team can read private prayer requests. Caught as FAIL 6d.
- `--negative-edits`: anyone signed in can edit member records. Caught as FAIL 8b.

**What the tests cannot prove:** the local stub copies only the production objects these files touch. So it
proves the rules, not that the files apply cleanly on top of production's full schema. That check would be a
`BEGIN … ROLLBACK` replay against production, which has NOT been run.

## Mulu's answers (2 Dec 2026)
| # | Question | Answer | Where it lives |
|---|---|---|---|
| 1 | Admins and private prayer requests | **An admin does NOT see private requests unless they also hold Pastoral care.** | `is_pastor()` reads the grant only. Tests 6l and 6p. |
| 2 | Pastoral care grant | **Create it now.** Nobody holds it yet; pastors are added later in Manage access. | `20260322441800` |
| 3 | Care teams reading the branch directory | **Yes:** look people up in their own branch (name, contact, household). **Never medical or pickup.** | Section 3 of 441900. Test 3f checks that person_sensitive, emergency contacts, and pickup authorisations and restrictions stay closed to every care team. |
| 4 | Pastors in the nav | **Pastors get the Visitation workspace of their branch, even when they are on no team.** | `my_care_workspaces()`. Test 2. |
| 5 | Visitation scope = every registered person in the branch | **Yes.** | Coverage view + visitation RLS |
| — | Home cell scope (**changed**) | Home-cell teams see **everyone in ANY home cell / Bible study in their branch**, and can filter by group. | New read policies. Managing (create, edit, archive, roster) stays with the group's own ministry. Tests 4a, 4j, 4k, 4l. |
| 6 | Who is on the coverage board | **Everyone in scope, single people and households alike.** Each person shows under their household if they have one, otherwise on their own. | `visitation_coverage`, now one row per person. Test 7. |
| 7 | Duplicate assignments | **Warn, don't block.** | `open_assignment_count`. Tests 5e and 7f. |
| 8 | Member edits by the visitation team | **Approved.** The team is also cleaning up the member database, so edits should be easy and the full change history kept. | Section 7 of the migration. Test 8. |

## Earlier decisions (Mulu)
- v1 covers two ministry types: Home cell / Bible study, and Visitation.
- Ministry members have the same rights as leaders. The role on the assignment is ignored; only "currently
  serving" counts.
- Prayer requests and visit notes are visible to the visitation team, pastors and the writer. A request marked
  private is visible to pastors and the writer only.
- Visit assignments, the coverage board and "My visits" (added 2 Dec) follow the same rules: members and leaders
  have the same rights.

## What changed in this revision
- **Q4, pastors' workspace.** `my_care_workspaces()` also returns every Visitation ministry in a branch where the
  user holds Pastoral care. An admin who is also a pastor is not listed twice.
- **Q6, coverage board.** `church.visitation_coverage` is now one row per active, unmerged person.
  - The person's current primary household is attached: `household_id`, `household_name`, `city`, `postal_code`.
    It is null when the person has no household.
  - A person counts as visited by a visit to them, or a visit to their household.
  - New columns: `last_visit_type` and `last_visited_by` (visitor names), for "visited, and by whom".
  - Open assignments count those on the person **and** those on their household. If a person has their own
    assignment and their household has one too, the count is 2, which is the duplicate warning.
  - Also included: `is_child` and `membership_status_id`, so the board can hide children or filter by members.
  - Added an index on `visit_assignments(person_id)`.
- **Q8, member edits** (new section 7). The visitation team and pastors use the **same functions the existing
  forms already use**, with the permission check widened. Each function is generated from its current definition
  (`20260322020000`, `080000`, `170000`). The diff against production touches only the permission check and the
  history wording, and every changed line is marked "My Ministry".
  - **People:** `church.update_person_details`.
    - The team gets the member-editable fields: name, phone, email, birth month/year, gender, status, notes, and
      so on.
    - Archiving, is_child, member number and school grade still need members_admin.
    - Every changed field goes to `people_history` with action `visitation_update`, the user and their name, and
      the old and new values.
    - The existing self-edit and admin-edit labels are unchanged (test 8f).
  - **Household address and phone:** `church.update_my_household`, the existing family form function.
    - Covers name, address lines, city, state, postal code and phone.
    - The family's office notes and active flag stay with the office.
  - **Household history (NEW):** a `church.household_history` table, filled by a **trigger** on
    `church.households`.
    - Every change, by any path (family, office, visitation, import), is logged per field with old/new, who and
      when.
    - The note says who made it: "Updated by the visitation team", "by an adult of the household" or "by an
      administrator".
  - **Children:** `church.add_child_to_household`, so the team gets everything registration does: household link,
    parent links, and pickup permission for the household's adults.
    - **Medical details are refused** for the visitation team (allergies, medications, special needs, medical
      notes). Those are the family's to give, and to sign for, or the office's.
    - The child's history says "Added to this family by the visitation team".
  - **Reading the history:** the visitation team and pastors can now read `people_history` and
    `household_history` for their branch, so they can see what has been changed.
  - **No direct table edits.** The team has no UPDATE right on `church.people`; edits go through the functions,
    and the functions validate (test 8e).

## Scope change from church leadership (2 Dec): Youth, True Vine, SMT, Impact
Built into the data model now (`442000`), so nothing needs reworking later. The screens follow in the order SMT,
Youth, True Vine. **Children Ministry is excluded:** it keeps its own module and is not a care type.

**One person = one record.**
- No ministry table copies a person; every one links to `church.people(id)`.
- "Add someone" is always a directory search first (name, phone, email, household).
- New people come only through `church.care_add_person`. It runs the import's matcher
  (`church.find_duplicate_person`: email; phone + surname; name + birthday; similar name) and refuses on a match
  unless the team member confirms it is someone else. Either way it writes a `care_created` history row.
- Merges stay in Data health > Duplicates.
- A child under their parents' household who joins Youth or True Vine is the same row (test 9e).

**Youth (A)**
- Youth records = people on the Youth ministry's roster (`church.ministry_members`). This is **not** the team: the
  team is who serves (`ministry_assignments`), the roster is who belongs.
- Classes are `church.groups` with new group types: Youth Class, Discipleship Class, Salvation Class.
- Teachers are group memberships with a new **Teacher** role. Reassigning ends one membership and adds another,
  so who taught when is kept.
- Classroom = new `groups.room_id`, pointing at the existing Rooms.

**True Vine (B)**
- The same roster table, with a congregation-style status: member / regular / visitor / inactive, plus joined
  date and notes.
- Their own group type (True Vine Group); Bible studies are allowed too.
- The person's household, and parents in the church where they exist, come from the directory.
- See "True Vine becoming a branch" below.

**SMT (C)**
- `smt_batches`: number, name, dates.
- `smt_participants`: person, preferred ministry, current status (serving + which ministry / not yet / serving
  elsewhere + where).
- `smt_follow_ups`: dated check-ins by SMT leaders, each keeping the status it found (the history).
- `smt_record_follow_up()`: saves a check-in and moves the current status. A late-entered older check-in does
  not undo a newer one.
- Report: `smt_batch_report` gives % serving here, % serving anywhere, and `assigned_now`, which cross-checks
  the real team lists so a stale status shows up. `smt_serving_where` says where they serve.

**Impact (D)**
- `church.ministry_impact(ministry)` returns a small summary per type:
  - Visitation: visits this month, coverage % over the last 12 months, follow-ups due, open and overdue
    assignments.
  - Home cell: group sizes, people in groups, adults in no group.
  - Youth / True Vine: headcount, by status, joined this month, not in a group, and per-class students and
    teachers.
  - SMT: % serving per batch and overall.
- It runs as the caller, so nobody learns a count they could not list themselves (test 9y).

**Who may do what for the new types.**
- Same rule: the ministry's team (any role) and the branch's admins.
- **Scoped to that ministry**, not the whole branch, unlike Visitation.
- Teams can't delete; they end a membership or set `left_on`. Admins can delete.
- SMT follow-ups are history: the writer may fix their own, and nobody else edits them.

## True Vine becoming a branch: how the model makes it possible
Today True Vine is a ministry inside its branch. To move it to a new branch later without a painful migration:
1. **Everything True Vine owns says so.** The roster (`ministry_members.ministry_id`), its groups
   (`groups.ministry_id`), and its batches and visits all carry the ministry id **and** the organization id.
   "What moves" is therefore one query, not a judgement.
2. **Every new foreign key is composite** `(id, organization_id)` **and DEFERRABLE.** A move is one transaction:
   - `SET CONSTRAINTS ALL DEFERRED`.
   - Create the new branch (organization), and move the True Vine ministry row into it.
   - Update `organization_id` on True Vine's people, their roster rows, groups, group memberships and history.
   - Commit. Postgres checks every link at the end, so nothing is left pointing across branches.
   - The older tables' keys (people, households, group memberships) are not deferrable today. The move function
     would make them deferrable first (`ALTER CONSTRAINT … DEFERRABLE`, a metadata-only change), which is one
     line per key.
3. **The hard part is people, not tables.** One person = one record, so a young adult whose parents stay in the
   old branch can't be in both. The move function has to decide per person, and the screen would show the list
   first:
   - Adults in True Vine only: they move.
   - Young adults in a parent's household in the old branch: their household link ends in the old branch, and
     they start a household of their own in the new one. The parents' record is untouched; the parent/child
     relationship is recorded the way it is today.
   - Someone who also serves in an old-branch ministry: flagged for a human decision.
4. **Not built now** (nothing to move yet). When leadership decides, it is one reviewed function plus a dry-run
   report, in the same style as the member import's dry run.

## Judgement calls (database)
- **One care-type tag, five values,** rather than a table of ministry types: there are five, and each needs its
  own screens anyway.
- **Roster ≠ team.** `ministry_members` (who belongs: youth, True Vine) is separate from `ministry_assignments`
  (who serves). Otherwise a youth would get the team's rights.
- **Classes are groups.** Youth and True Vine reuse `church.groups` and `group_memberships`, so "who is in which
  group" and the existing "Your groups" on My details keep working. Each care type may create only its own group
  types.
- **Home-cell teams read the whole branch's home cells and Bible studies but edit only their own ministry's.** A
  branch-wide view was asked for; branch-wide editing was not.
- **New group types and the Teacher role are seeded for every branch that exists when the migration runs.** A
  branch created later needs them added, as with the existing home_cell / bible_study seed.
- **`care_add_person` creates adults and youth only.** Children are added under their family
  (`add_child_to_household`), so a child always has a household and pickup rules.
- **The SMT status is recorded by leaders, not inferred.** "Serving elsewhere" can't be inferred at all, and the
  report also shows `assigned_now` from the real team lists so the two can be compared.
- **Ministry teams other than Visitation can't read the change history** (`people_history`). Only the office,
  Visitation and pastors can. Youth, True Vine and SMT add people but don't clean up records.

## Things to flag for Mulu (not blocking)
- **Moving a person between households is NOT included.** A household's adults may collect its children at the
  check-in desk, so a visitation volunteer moving an adult into a family would give them pickup rights. That stays
  with the office. Say if the team needs it; the safer version is "request a move" that the office approves.
- **Visitation edits reach everyone in the branch,** including staff and people with logins. They get the same
  fields a member can change on their own record.
- **Household history logs imports too.** A bulk import that touches households writes one history row per
  changed field. This is intended (full history), but the table will grow with every import.
- **Pastoral care in Manage access** (the ModuleGrantsPanel list) is UI work. It is done in Stage 2, alongside
  the type regeneration.

## Data model (what exists vs what is new)

**Reused, not duplicated**
- Team membership is the existing `church.ministry_assignments` (person → `budget.ministries`, with dates).
- Groups are the existing `church.groups` / `church.group_memberships`, already behind "Your groups" on My
  details.
  - Group types `home_cell` and `bible_study` are already seeded.
  - `groups.location` is the address.
- Member edits go through the existing `update_person_details`, `update_my_household` and
  `add_child_to_household`.

**New**
| Object | Purpose |
|---|---|
| `budget.ministries.care_type` (`home_cell` / `visitation` / null) | An admin tags each ministry on Administration > Ministries. Nothing depends on ministry names. |
| `church.groups.host_person_id` | Whose home the group meets in. |
| `church.visits` + `church.visit_visitors` | A visit: person or household, date, type (home/hospital/phone/other), notes, follow-up and date, and who went. |
| `church.prayer_requests` | A separate table, so a private request can be hidden on its own. The writer can never be changed (trigger). |
| `church.visit_assignments` + `church.visit_assignment_visitors` | Who should visit whom. The window is a day, between two dates, a week or a month. Also: an optional scheduled date, a note, cancel with a reason, and the visit that closed it. |
| view `church.visit_assignment_status` | Status is worked out when read: cancelled › visited › **overdue** › scheduled › assigned › unassigned. It is never stored, so "overdue" can't go out of date. |
| view `church.visitation_coverage` | **One row per person**, under their household or alone. Shows the last visit (date, type, who went), the open assignment, and the open-assignment count (2 or more means a duplicate). |
| `church.log_visit(jsonb)` | One call saves the visit, who went and an optional prayer request, and closes the named assignment. If none is named, it closes every open one for that household or person in that ministry. It runs as the caller, so RLS decides. |
| `church.household_history` + trigger | Per-field change history for households, from every path. |
| `church.my_care_workspaces()` | Drives the nav item and the ministry switcher. |
| helpers `my_care_ministries`, `is_care_team`, `is_pastor`, `my_care_orgs`, `can_care_edit`, … | Used by the policies. |

## Who can do what (enforced by RLS and the functions, tested)
| | Home-cell team | Visitation team | Pastor (grant) | Admin | Anyone else |
|---|---|---|---|---|---|
| My Ministry workspace | their ministry | their ministry | Visitation of their branch | every tagged ministry | — |
| Read the branch directory (name, contact, household; never medical/pickup) | ✓ | ✓ | ✓ | ✓ (already) | unchanged |
| Every home cell / Bible study in the branch, and its roster: view | ✓ | — | — | ✓ (already) | — |
| Their ministry's groups: create, edit, archive | ✓ (home_cell / bible_study only; no delete) | — | — | ✓ (already) | — |
| Rosters of their ministry's groups | ✓ | — | — | ✓ | — |
| Visits, visitors, assignments: view / add / edit | — | ✓ | ✓ | ✓ | — |
| Delete a visit or assignment | — | — (cancel instead) | — | ✓ | — |
| Shared prayer request | — | ✓ read; write own | ✓ | ✓ read | — |
| Private prayer request | — | writer only | ✓ | **only with Pastoral care** | — |
| Edit a person's details (member fields) | — | ✓ logged | ✓ logged | ✓ (already) | self only (already) |
| Edit household name / address / phone | — | ✓ logged | ✓ logged | ✓ logged | adults of that household (already, now logged) |
| Add a child to a family (no medical) | — | ✓ logged | ✓ logged | ✓ (already, with medical) | adults of that household (already) |
| Read the change history | — | ✓ | ✓ | ✓ | members_viewer / leadership_viewer (already) |
| Another branch's data | ✗ | ✗ | ✗ | ✗ | ✗ |

Youth, True Vine and SMT teams (any role = leader) get, **for their own ministry only**: the roster
(Youth / True Vine), groups and classes of their own types with teachers and rooms, SMT batches, participants and
follow-ups, the Impact summary, adding people through `care_add_person`, and directory read. They get nothing from
another ministry (tests 9g–9m, 9u). Admins see all of it. Pastors get nothing extra here.

## Still open
Nothing on the data model. Waiting only on the final review at the end.

## Stages (Mulu: do all, back to back, one review at the end)
1. ✅ Data model, RLS and local tests, for all five workspaces + Impact + find-before-add.
2. ✅ Home cell UI, plus the nav item and switcher, the Administration > Ministries care-type select, and Pastoral
   care in Manage access.
3. ✅ Visitation UI.
4. ✅ SMT UI.
5. ✅ Youth UI.
6. ✅ True Vine UI.
7. ✅ Screenshots (1440 / 390 per workspace), then the single review.

## Judgement calls (UI)
Stage 2, 2 Dec 2026. Built by Claude. Nothing is committed, and nothing touched any database.

- **Types are hand-added.** The new tables, views, functions and columns, plus `pastoral_care` in the enum, are in
  `src/integrations/supabase/types.ts`. Each insertion is marked `// My Ministry (hand-added until
  20260322441800–442000 are applied; regenerate after)`. Regenerate after the migration is applied, and the markers
  go away.
- **Deploy order matters.** Administration > Ministries now selects `care_type`. That page fails if the frontend
  ships before `20260322441900`, so apply the migration first. Before the migration, the nav item stays hidden
  (`my_care_workspaces` returns 404, which is treated as "no workspaces", with no retries).
- **Pastoral care carries no app capability** (`ROLE_CAPABILITIES.pastoral_care = []`). It is listed in Manage
  access as "Pastoral care". The workspace comes from `my_care_workspaces()`. It deliberately does not grant
  `members.read`.
- **Nav scoped to the current branch.** `my_care_workspaces()` returns every branch. The nav item and the switcher
  show only the current branch's workspaces. The item sits in the Ministry group, so it is also a bottom-bar tab
  ("Ministry") on phones.
- **`/my-ministry` is an auth-only route.** With no workspace it shows a sentence. With no `:ministryId`, or an
  unknown one, it redirects to the first workspace.
- **"Editable" in the UI** means the group's `ministry_id` is the workspace's ministry, or the user is the branch
  admin. Admins edit through the existing membership-admin policies. Other ministries' home cells / Bible studies are
  shown with a "Read-only · <ministry>" badge. Youth and True Vine list only their own ministry's groups.
- **Group roles.** Home-cell rosters can add someone as member, or under any leadership role (leader / host).
  Classes have Teachers (role `teacher`) and Students (role `member`). Reassigning a teacher ends the old membership
  and adds the new one. Removing anyone sets `end_date` to today; nothing is deleted.
- **Reused member forms.** The visitation team edits through:
  - `MemberDetailsDialog` with `canAdmin=false` (`update_person_details`);
  - the portal's `HouseholdDialog` (`update_my_household`);
  - the portal's `ChildDialog` in add mode (`add_child_to_household`, which has no medical fields).

  `ChildDialog` gained one optional prop, `byTeam`, which changes only the wording ("this household" rather than
  "your household"). "Change history" reads `people_history` and `household_history`.
- **Visitation assignments list.** Shows every open assignment, plus those closed in the last 90 days ("Include
  closed").
- **Week windows** run Monday to Sunday, and month windows run 1st to last. This is computed in the browser and
  stored as start/end.
- **Coverage board.** Children are hidden by default. "Not visited in N months" includes people never visited.
  The duplicate warning shows when `open_assignment_count >= 2`, both on the person's row and as a total in the
  filter bar. The board pages 30 entries at a time.
- **"My visits"** needs the login to be linked to a person record (`people.profile_id`). Without one, it says so.
- **PersonPicker** searches `people.search_name`, `preferred_name`, `email` and `phone_digits` (4+ digits), and
  household names. Results are filtered client-side so that every typed word must match. "Add a new person" is
  disabled until a search has run. On `possible_duplicate` it fetches and shows the match. If RLS hides that person,
  it says "ask the church office" instead. The merge link points to People (Data health / Duplicates); there is no
  new merge UI.
- **True Vine "Parent"** = the adults (`household_role='adult'`) of the person's primary household, shown only when
  the person is a `child` in it. `person_relationships` is not read, because care teams have no policy on it.
- **Roster rejoin.** Adding someone who left updates their existing row (`left_on` null, `joined_on` today), because
  of the one-row-per-person unique key.
- **SMT cross-check** shows "N on a team roster now vs M recorded as serving here". It turns amber when they differ
  by 2 or more.
- **Not built:** a "request a household move" flow (the office keeps moves, as flagged above), and editing or
  deleting a logged visit. RLS allows editing a visit, but no screen does it yet.

## Simple Visitation (2 Dec)
Approved by Mulu for the visitation leader, an older gentleman: plain, few choices. This is a UI change only:
**no migration, no RLS or permission change**, nothing committed. It was applied to the preview
(`~/alic-preview`, localhost:8080) too.

**Revised the same day.** A first version opened on three big stacked buttons with 18px text. Mulu: "not my
style". It was replaced with **top tabs in the app's normal style**, at normal type sizes and in normal cards.
Buttons are 44–48px tall. The big-button start screen and the 18px base text are gone.

**What changed**
- **Tabs, left to right** (`VisitationWorkspace.tsx`), using the existing TopBarTabs pattern.
  1. **Who needs a visit** (the default) (`simple/NeedsVisitList.tsx`).
     - One line per household (adults named beside it) or per person on their own.
     - Sorted by longest wait: never visited first, then the oldest last visit, then by name. Shown in plain
       words, "Never visited" / "Not visited in 8 months".
     - No badges. "Assign" switches to the Assign tab, prefilled; "Visited" switches to the I made a visit tab,
       prefilled.
     - An open assignment is a sentence: "Tsion is already going."
     - Children stay hidden, and a household with only children is left out.
     - "Find a name" box; "Show more" (25 at a time).
  2. **Assign a visit**: one inline form (`simple/AssignVisitScreen.tsx`).
     - The person, prefilled or found with the existing PersonPicker.
     - "Who will go" is the team only, as multi-select name buttons.
     - This week / Next 2 weeks / This month, with "Pick dates" behind a link.
     - "Scheduled for" and "Note" are under "More options". One Assign button.
     - A duplicate is a sentence, "Tsion is already going (this week).", and is still allowed.
  3. **I made a visit**: one inline form (`simple/MadeVisitScreen.tsx`).
     - How: Home visit / Phone call / At church.
     - "Who went" starts with me chosen; tap teammates to add them.
     - The date defaults to today.
     - "Any prayer request?" No / Yes. Yes shows a text box and a "Private, pastors only" switch.
     - Save uses the existing `church.log_visit`, so it still closes the matching open assignment(s).
  4. **More ▾**: a dropdown tab with Coverage board, Assignments, My visits, Visits & follow-ups and Prayer
     requests. Each opens the old view unchanged, with its sheet and dialogs. While one is open the tab reads
     "More: <view>". Nothing was removed.
- After a successful Assign or Save, the workspace returns to "Who needs a visit".
- **The team** = a current `church.ministry_assignments` row in THIS ministry (start_date <= today, end_date null
  or >= today): `visitationService.team()` and `useTeam()`. It is read under the existing "Care teams can view
  their ministry assignments" policy.

**The "At church" mapping.** `church.visits.visit_type` allows home / hospital / phone / other. "At church" is
saved as **`other`, with "At church" at the start of the notes**: "At church", or "At church. <note>" when a note
is added under "More options" (`howToVisit`). No migration. Hospital is still offered in the office Log visit
dialog.

**Fixes**
- **"X household household".** `householdLabel()` adds "household" only when the name does not already end in
  household/family. It is used by the service's target names, the coverage board and the household picker.
- **Meeting days.** These are stored lowercase ("friday") and now display as "Friday 6:30 PM": `displayDay` and
  `displayMeeting` in the Groups table, and My Church `describeMeeting` ("Fridays at 6:30 PM"). Stored values are
  untouched.
  - The group dialog's day select now keeps a stored "friday" selected; it showed "Not set" before.
- **Workspace switcher.** The type badge shows only when it differs from the name (`switcherType`; "Visitation
  Ministry" counts as the same as "Visitation"). The closed switcher shows the name alone, on one line.

**Judgement calls**
- The simple person search does **not** offer "Add a new person". That stays in the office views (More >
  Coverage board > Assign / Log visit).
- "Who went" shows me first, even for a pastor or admin who is not on the team. Assign does not preselect anyone.
- "Next 2 weeks" = today through today + 13 days ('between'). "This week" = Monday to Sunday ('week'). "This
  month" = the calendar month ('month').
- The follow-up option is not on the simple form; it is still in the office Log visit dialog. Notes are under
  "More options".
- On phones the More tab shares its name with the bottom bar's "More" (a different item). Kept as asked.
- The office tab once labelled "Coverage" is now "Coverage board" in the More menu, as the coordinator listed it.

**Tests:** `utils/simpleVisit.test.ts`, `utils/labels.test.ts`, `components/workspaces/VisitationWorkspace.test.tsx`
and one case in `portal/utils/whenIsIt.test.ts`. They cover:
- the tab order and the default tab;
- each More item opening its old view;
- Assign / Visited switching tabs, prefilled;
- the three windows;
- me as the default visitor;
- team-only buttons;
- prayer Yes/No and the private switch;
- the sort order and the plain-words labels;
- the duplicate sentence;
- the capitalised day;
- the switcher label.

Results:
- Main checkout: typecheck gate unchanged (38 known errors, none new); vitest 86 files / 920 tests pass; build OK.
- Preview: gate unchanged; vitest 100 files / 1,034 tests pass; build OK.

Screenshots (local preview, visitation-leader@preview.test, real local data, nothing saved) are in
`~/alic-preview/preview-shots/simple-visitation/`.

## Landing after sign-in, and only your own workspaces (2 Dec)
- **The bug:** signing out as an admin on `/my-ministry/<id>` and signing in as a volunteer reopened that page, with
  "You are not on the team…".
- **The cause:** the route guard sends a signed-out tab to `/auth?next=<page>`, and sign-in followed `next` for
  whoever signed in.
- **The fix** (no change to AuthContext or `/api/session`):
  - `src/shared/lib/roleHome.ts` sets each person's home, reached through the new `/home` route:
    - kiosk → `/kiosk`;
    - admin → `/dashboard`;
    - ministry team or pastor → `/my-ministry`;
    - Children Ministry → `/kids`;
    - other staff → `/dashboard`;
    - everyone else → `/my`.
  - `src/shared/lib/returnTo.ts` records, per tab, whose page `next` was. After sign-in it is honoured only for that
    same person, or for a fresh visitor (an email link).
  - Every "not for you" redirect goes to `/home`, and `/my-ministry` with no workspace goes to `/home`.
- **Merge note:** `KIDS_ROUTE_CAPS` here is read/write. The Children SMS branch also lets volunteers in (`kids.checkin`,
  as `KIDS_PAGE_REQUIRES`). When merging, `KIDS_ROUTE_CAPS` must equal `KIDS_PAGE_REQUIRES`, as the preview already
  does.
- **Only your own workspaces:** the preview showed all five to visitation-leader because its SEED put that login on
  all five teams. The code was already right: `my_care_workspaces()` returns only your teams (pastors also get
  Visitation, admins get all), the switcher shows only with two or more, and a one-team person lands on theirs.
  - The seed is fixed: visitation-leader is on Visitation only, and `homecell-leader@preview.test` was added for Home
    Cell.
  - Screen test: `pages/MyMinistryPage.workspaces.test.tsx`.
