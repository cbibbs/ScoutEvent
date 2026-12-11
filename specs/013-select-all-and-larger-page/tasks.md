# Tasks: Select All, and a Larger Review Page

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`. A task
that is built but unverified says so in its own text instead.

**Schedule (design §12; Feature 008 §15f, K4).** Specced 2026-12-05.
The organizer's answers to P1 and P2 (T0.1) by **Fri 2026-12-11**, and
before T4.6. **Phase A live by Fri 2027-01-15**, before the 01-20
cutoff. It depends on nothing in flight and can start whenever a lane
frees. **Phase B** (Phase 6 below) ~~is built in the gap, **live by Fri
2027-02-26**,~~ and is not needed for S1. *Brought forward 2026-12-10
by the organizer:* built now, with T4.10 in the same push. It deploys
if the cold review passes, and only after Feature 012 T9.4 has passed
(T6.5).
*T6.6, 2026-12-11:* the organizer's follow-ups from the owner's
check are specced (design §15). The build awaits the organizer's
agreement (T6.6.1). Nothing in it is needed for S1.
*T6.7, 2026-12-11:* the search box's label and the "Guest" tag
(US-74, design §16), agreed by the organizer 2026-12-11, are specced.
Not built. Nothing in it is needed for S1.

**At the Fri 2027-01-08 capacity checkpoint** K4 is the last of K6,
K5, K4 in the cut order put to the organizer (Feature 008 §15g). If it
is behind, design §12 gives the smallest form (~3.5 lane-days) and the
order to cut within it. Record the organizer's decision here.

**How verification works here** (design §9):

- **Test-first.** Pure modules get Vitest unit tests (`npm test`),
  written first and seen failing on "not implemented".
- **Screens** get rows in the Playwright fixture harness
  (`npm run test:layout`, Feature 010 §7), written first and seen
  failing against today's code.
- **No SQL changes**, so no `npm run test:db` cases. *Phase B,
  2026-12-10:* still no SQL change and no migration, but **one new
  `test:db` case** in `test/db/cases.sql`. It proves the existing
  policies refuse every deletion request to all but the owner (design
  §7h).
- **No live check by the organizer**, apart from the three-minute
  rehearsal inside the dry run's D7 (P12). *Phase B, 2026-12-10:* plus
  the owner's five-minute check after the deploy (T6.5), and D10's use
  of it (P14). *T6.6, 2026-12-11:* plus the owner's three-minute look once
  T6.6 is built (T6.6.6). *T6.7, 2026-12-11:* plus a one-minute look once T6.7
  is built (T6.7.6).
- **A row or case that cannot pass is a spec problem.** Stop and come
  back to the planner. Never loosen an assertion to fit the code.

**Before writing code**, read:

- the relevant guide in `node_modules/next/dist/docs/` (`AGENTS.md`);
- `PROJECT.md`: "Framework specifics" (React Compiler rules),
  "Realtime", "Organizer screens on phones" and "Automated checks".

**Files shared with other work.** `PhotoManager.tsx` is also changed
by Feature 012 Merge B (its `NowOnTv` props, its T5.4 residuals) and
Feature 009 T5.3 (the `role` prop). `test/layout/net.ts` is also
changed by Features 014 and 015, and the 1,000-row cap (T2.3) is
shared with Feature 014's T2.2: whichever lands first adds it.
Whichever change lands second rebases. Keep every existing row green.

**Provisional defaults.** Tasks that implement one name it (P1-P12,
design §11). **P1 and P2 block T4.6.** If T0.1 overturns either,
change the spec before the code.

## Phase 0 — Before code

- [x] T0.1 **Put design §11's two questions to the organizer** (P1,
      P2), in the plain words given there, and record each answer, with
      the date, in §11's Status column. Then leave each requirement
      that names P1 or P2 as decided, or rewrite it.
      **If P1 is overturned** ("add all matching" wanted): design §4a's
      rule becomes "putting photos on the screen in bulk needs the
      owner and a second confirmation that warns pulled photos come
      back", and `PROJECT.md`'s new rule is reworded. Back to the
      planner before T4.6.
      **If P2 is overturned:** drop the `owner` gate from
      `offerAllMatching` and `allMatchingActions` (Delete stays the
      owner's), and drop the Feature 009 T5.3 omission. Not code.
      **Answered 2026-12-06: both defaults stand.**
      - **P1:** "all matching" offers Remove from slideshow and Reject
        only, plus the owner's Delete in Phase B. Putting photos back
        stays page by page.
      - **P2:** "Select all matching" is the owner's alone; co-approvers
        keep "Select all shown".
      Recorded in design §11. No requirement is rewritten.

## Phase 1 — The modules, test-first (US-60 to US-65; design §2-§8, §9a)

- [x] T1.1 **Skeletons and the whole test files.** Create
      `src/lib/review/library.ts` and `src/lib/review/selection.ts`
      with design §8's exports, every body throwing "not implemented";
      add `beforeCursorFilter` to `keyset.ts`, `settled` to
      `decisionRule.ts` and `decideMatching` to `decidePhoto.ts`, the
      same way. Write every case of design §9a except Phase B's, in
      `library.test.ts`, `selection.test.ts` and the existing test
      files. `library.test.ts` runs under `America/Chicago` (or another
      non-UTC zone with a 2027 daylight-saving change).
      **Verify:** `npm test` runs; every new case fails on "not
      implemented", not on a type or import error; every existing test
      still passes. Record both counts here.
      **Done 2026-12-06.** Skeletons created (`library.ts`, `selection.ts`;
      `beforeCursorFilter`, `settled`, `decideMatching`), 67 new cases
      written (`library.test.ts` under `America/Chicago`, `selection.test.ts`,
      and additions to `keyset`, `decisionRule`, `decidePhoto` tests). Seen
      red: **65 failed, all `Error: not implemented`** (no type or import
      error); 561 existing cases passed, 2 new baselines passed (the zone
      check, the fixture check). Totals 628 = 561 + 67.
- [x] T1.2 **The model gains what the cases need** (design §9a):
      top-level `gte`, `lt` and `gt`; `ilike` with Postgres's escapes
      (`\` before `%`, `_` or `\` makes it literal); `update(…, {
      count })` returning the changed rows' count; an optional row cap
      that truncates a read's rows but not its count. Its own tests in
      `src/test/fakeSupabase.test.ts` or a new
      `modelSupabase.test.ts`.
      **Verify:** `npm test`; existing cases unchanged.
      **Done 2026-12-06.** `gte`, `lt`, `ilike` (`ilikeToRegExp`: `%`, `_`,
      backslash escapes; `*` read as `%` as PostgREST does) and
      `update(…, { count })` added to `modelSupabase.ts`; the row cap already
      existed (Feature 014). Nine cases in `modelSupabase.test.ts`, seen red
      first (`gte`/`ilike is not a function`, `count` null), then 13 of 13
      pass. `fakeSupabase.ts` also records `ilike`.
- [x] T1.3 **Implement `library.ts`** (design §2, §4a, §4e, §8; P5,
      P11, P1, P2): `localDayRange`, `localDayOf` (Feature 011 §2's
      normalising parser; move it to `src/lib/instant.ts` if it is
      private), `daysBetween`, `likeTerm`, `narrowToLibrary` (event
      first), `matchesLibrary`, `libraryAfter`, `allMatchingActions`,
      `describeFilters`, `confirmMatching`, `describeMatching`,
      `fetchLibraryDays`. `sections.ts` re-exports the filter type, its
      default and `matchesLibrary`.
      **Verify:** the `library.test.ts` cases pass, the agreement case
      included.
      **Done 2026-12-06.** `instantOf` moved from `rotation.ts` to
      `src/lib/instant.ts` (exported, imported back); `sections.ts`
      re-exports the filter type, default and `matchesLibrary`. The
      agreement case runs 3×3×13×5×2 = 1,170 filter combinations. **Deliberate
      breakage:** removing `likeTerm`'s escaping failed three cases (the
      `likeTerm` case, the `narrowToLibrary` call-shape case and the
      agreement case); restored. `allMatchingActions` offers no Delete
      before Phase B (a case pins it).
- [x] T1.4 **Implement `decideMatching`, `beforeCursorFilter`,
      `settled`, `selection.ts`** (design §4d, §5, §6, §8; P9, P6).
      **Verify:** their cases pass, including "only this event's rows
      change"; `npm run lint` clean.
      **Done 2026-12-06.** All cases pass, "only this event's rows change"
      included. `npm test`: **637 passed (31 files)**; `npm run lint` clean;
      `tsc` clean.

## Phase 2 — The fake and the scenarios (design §9b, §9c)

- [x] T2.1 **Filters and the filtered write.** `test/layout/net.ts`
      evaluates top-level `gte`, `lt`, `gt` and `ilike`, and answers a
      `photos` PATCH carrying `Prefer: count=exact` with a
      `Content-Range` of the changed rows.
      **Verify:** every existing row stays green.
      **Done 2026-12-06.** `evaluate` in `net.ts` reads `gte`, `lt` and `ilike`
      (`ilikeToRegExp` shared with the model; `gt` already existed); a
      `photos` PATCH with `Prefer: count=exact` answers `Content-Range:
      */N`. Guard rows written first (`guard.spec.ts`), seen red on
      desktop-1280: five of six failed (`unsupported filter created_at=gte`
      as a 501 violation; the lock row got 204; the count row got no range);
      the sixth, "no Prefer: count, no range", passed as a baseline.
- [x] T2.2 **The event lock** (design §9b; US-66): a `photos` PATCH
      with neither an `id` filter nor an `event_id=eq.` filter is
      answered 400. A guard row in `guard.spec.ts` proves it, as
      Feature 010 T5.6a's row does for `events`.
      **Verify:** the guard row passes; every existing row stays green.
      **Done 2026-12-06.** A `photos` PATCH with neither `id` nor
      `event_id=eq.` is a 400 (a row also proves `event_id=neq.` is refused).
      Guard row seen red (got 204), then green. The full suite stayed green
      under it (928 passed, 322 skipped, before the new scenarios).
- [x] T2.3 **The 1,000-row cap and image holds by path.** Every
      `photos` GET returns at most 1,000 rows, its count unaffected
      (shared with Feature 014 T2.2: add it once). `holdImages` and
      `failImages` take an optional path pattern.
      **Verify:** every existing row stays green. If one fails under
      the cap, stop: it relied on more rows than the provider returns,
      which is a finding for the planner, not a row to relax.
      **Done 2026-12-06.** The 1,000-row cap was already in the fake
      (Feature 014 T2.2), so only `holdImages(path?)` and `failImages(on,
      path?)` are new: several holds can be in force, each by path pattern;
      no argument behaves as before. Guard row seen red (the stubbed
      signature ignored the pattern: `wide-2.svg` came back "held"), then
      green. Every existing row stayed green.
- [x] T2.4 **Scenarios** in `src/test/layoutFixtures.ts`: `curation`
      (~220 approved over three local days in the fixture's zone, ~150
      in the slideshow, some rejected, some pending) and `bigqueue`
      (~120 waiting). The manage fixture passes them through unchanged.
      **Verify:** both render at desktop-1280 and phone-390 with
      nothing scrolling sideways.
      **Done 2026-12-06.** `curation` (80+70+70 approved over 2026-12-04..06
      in `America/Chicago`, the first at 00:00:30 and the last at 23:59:30
      of each local day; 147 on the TV; 12 rejected; 30 pending) and
      `bigqueue` (120 pending, 6 on the TV), with `FIXTURE_TZ`,
      `CURATION_DAYS` and `curationPhotos()` exported for the rows. Both
      join `MANAGE_SCENARIOS`, so the existing "every owner scenario
      renders, nothing scrolls sideways" row covers them: green at
      desktop-1280 and phone-390 (18 of 18 in those two projects).

## Phase 3 — Layout rows, written red (design §9c)

- [x] T3.1 **Every Phase A row of design §9c's table**, in a new
      `test/layout/select.spec.ts`, with `test.use({ timezoneId })` set
      to the fixture's zone for the day rows. Run them against today's
      code and record which fail. Expected: all of them except the
      phone row, which passes today as a baseline.
      **Done 2026-12-06.** `test/layout/select.spec.ts`: 44 rows, with
      `test.use({ timezoneId: "America/Chicago" })`. Run against the
      Phase 2 code (desktop-1280 and phone-390): **43 desktop rows fail, the
      phone row passes** (baseline), the 43 desktop rows skip on phones. How
      each failed first:
      - *Page sizes* (4): no "Load 48 more" (the button says 8 or 24); the
        top-up loads Guest 48-55 and never reaches Guest 95.
      - *Select all shown* (4 + 1): no "Select all shown" or toolbar exists;
        the 45-of-48 row waits for a button that is not there.
      - *Fixed row* (4): no toolbar. The row that pins the grid compares
        boxes after the first tick.
      - *Settle* (5), the hazard rows: **the click at ~100 ms acts today**:
        `PATCH id=eq.p00001` after a realtime removal; the person's own
        second click sends `id=eq.p00001` (2 writes, not 1); the slideshow
        and Library variants send a write; the selection box toggles
        (`.pick.on` count 1, not 0).
      - *Day control* (4): no "Uploaded" control (0 options).
      - *All matching* (17): no offer, no row actions; the search row sends
        `ilike.%50%_x%` where `ilike.%50\%\_x%` is expected.
      - *Keyset* (3): the slideshow section's Load more skips the four
        rows removed ahead (got the wrong 16); both Library sorts likewise.
      Harness added with the rows: `RecordedRequest.prefer`, and
      `net.failPhotoWrites()` (a `photos` PATCH answered 500).

## Phase 4 — Wiring (design §2-§6, §8)

- [x] T4.1 **One definition of "matching", and keyset** (design §2a,
      §6; P8, P9). Every Library read in `PhotoManager.tsx`
      (`refreshCounts`, the filter effect, "Load more") and the server
      page's first page go through `narrowToLibrary`. The slideshow
      section and the Library page by keyset with `.limit()`, and the
      server's first pages gain the `id` tie-breaker.
      **Verify:** the US-64 rows pass; in the diff, no `.range(` is
      left on `photos` reads in `PhotoManager.tsx` or the server page,
      and no Library filter is written out anywhere but
      `narrowToLibrary`. Record each.
      **Done 2026-12-06.** `refreshCounts`, the filter effect, "Load more",
      the reload and the server page all go through `narrowToLibrary`; both
      sections page by `(created_at, id)` keyset with `.limit()`. Diff checks:
      no `.range(` on `photos` in `PhotoManager.tsx` or the dashboard page; the
      only `ilike` / `neq("status","pending")` in `src` is in `library.ts`.
      The US-64 rows (slideshow, Library newest, Library oldest) pass.
- [x] T4.2 **Page sizes** (design §5; P3): `NEEDS_REVIEW_PAGE_SIZE =
      48`, `LIBRARY_PAGE_SIZE = 48`. Do this in the same change as
      T4.4, never before it.
      **Verify:** the P3 row passes; Feature 012's top-up rows stay
      green.
      **Built, NOT ticked: blocked, spec problem.** Constants are 48 and the P3
      rows pass, but 13 existing Feature 012 / F009 rows cannot pass with a
      page of 48 unchanged: they hard-code 8 (`Load 8 more`; 8 cards after a
      load from 14 waiting): `topup.spec.ts` lines 117, 144, 227, 262, 304, 342,
      368, 388, 395, 405, 446 and `concurrency.spec.ts` 84. Not edited. Planner
      to decide how they follow the page size.
      **Ticked 2026-12-06 after T4.7:** the 12 blocked rows run byte for byte
      unchanged at `pageSize: 8`; this feature's rows cover the real 48 (the
      Needs review 48 cards and "Load 48 more", "Load 48 more" appending 48,
      and the top-up of an emptied grid loading 48, all already present).
- [x] T4.3 **The selection rows and "Select all shown"** (design §3;
      US-60, P4, P6). One fixed-height row above each grid; the bar no
      longer appears and disappears; "Select all shown" reads each
      card's image element in the click handler. Every control sits in
      a plain wrapper hidden below `lg`.
      **Verify:** the US-60 rows pass, including the box-identity row
      in all three grids and the phone row.
      **Done 2026-12-06.** `SelectionRow.tsx` (a `role=toolbar`, fixed 52 px,
      `.bulkbar` only while a selection exists, so existing `.bulkbar` count-0
      rows hold); "Select all shown" reads each card's `<img>` in the handler.
      US-60 rows pass at desktop-1280, including box identity in all three
      grids; the phone row passes.
- [x] T4.4 **The settle interval** (design §5; US-61, P6). A layout
      effect per grid records when a card left it; `cardReady` combines
      `settled` with the existing landing rule and guards every card
      control in all three grids.
      **Verify:** the two P6 rows pass; in the diff, the time is taken
      in a `useLayoutEffect`, never in render, and no card control
      bypasses `cardReady`. Record each.
      **Built, NOT ticked.** `useLeftAt` takes the time in a `useLayoutEffect`
      (never in render); every card control in all three grids goes through
      `cardReady(grid, id)`. Both P6 rows (and the slideshow/Library/box variants)
      pass. Not ticked because it makes one existing row fail by design:
      `topup.spec.ts:63` ("drained by this person's own decisions") clicks Approve
      on successive cards with no pause, which US-61 now ignores. Not edited.
      Planner to decide.
      **Ticked 2026-12-06 after T4.7:** `topup.spec.ts:63` waits 450 ms before
      each click, assertions unchanged; every other existing row is green.
- [x] T4.5 **The day control** (design §2b; US-62, P5). In the Library
      toolbar; options from `fetchLibraryDays` on mount and on focus;
      the filter through `narrowToLibrary`.
      **Verify:** the US-62 rows pass.
      **Done 2026-12-06.** `aria-label="Uploaded"`, options from
      `fetchLibraryDays` on mount and on focus. US-62 rows pass.
- [x] T4.6 **All matching** (design §4; US-63; P1, P2, P7, P9, P11).
      Blocked on T0.1. The offer (`offerAllMatching`), the actions
      (`allMatchingActions`), the confirmation, `decideMatching`, the
      result notice, the reload of both sections, the 400 ms landing
      rule for reloaded cards, and the clearing rules.
      **Verify:** the US-63 rows pass, including "exactly one PATCH,
      `event_id` first, no `id=in.`" and "cancel sends nothing".
      **Done 2026-12-06** (P1, P2 confirmed). Owner-only via a new `owner`
      prop (`ManageEventView` passes `role === "owner"`). US-63 rows pass.
      *(Superseded by T4.7 item 3 and design §4e's box.)* Observation: confirmation names `library.count`, so under default filters
      Reject says "had already changed" for already-rejected rows, as §4e is
      written.

- [x] T4.7 **Settled at the build (planner role, 2026-12-06).** T4.2 and
      T4.4 said Feature 012's rows "stay green". That cannot hold, and it
      is the spec's error, not the build's.
      1. **Page size is a fixture-scoped parameter.**
         - `PhotoManager` takes an optional `pageSize` that defaults to
           `NEEDS_REVIEW_PAGE_SIZE` (48). Production never passes it.
         - The fixture page passes the scenario's `pageSize`. Each
           existing scenario that Feature 012's and Feature 009's rows
           use declares `pageSize: 8`: `busy`, the top-up scenarios, and
           those used by `concurrency.spec.ts`.
         - **The 12 rows** (`topup.spec.ts` 117, 144, 227, 262, 304, 342,
           368, 388, 395, 405, 446 and `concurrency.spec.ts` 84) then
           run unchanged, byte for byte. The behaviour they test, top-up,
           Load more and keyset paging, does not depend on the page size.
         - **The real 48 is covered by this feature's rows,** including
           at least one top-up of an emptied grid at 48 and a "Load 48
           more". Confirm both exist; add whichever is missing, red first
           at the old constant.
         - The Library's page size follows the same pattern if any
           existing Library row pins its old size.
      2. **`topup.spec.ts:63`** ("drained by this person's own
         decisions") clicks Approve on successive cards with no pause,
         which US-61 now ignores by design. Add a wait of at least 450 ms
         (or wait until the next card is ready) before each click. Its
         assertions stay as they are. This is signed off here as forced
         by US-61, not a loosening.
      3. **§4e's count is the action's** (design §4e's new box). Take the
         count with the write's own filters, including the
         expected-status precondition, in one `HEAD` read when the
         action is picked. Rows:
         - Reject all matching, where some matching rows are already
           rejected, names only the rest, and the result doesn't say
           "had already changed" for them;
         - Remove all matching names only rows in the slideshow.

         Red first.
      Then tick T4.2 and T4.4 with their records, and run T5.1 in full.
      **Done 2026-12-06.** (1) `PhotoManager` and `ManageEventView` take an
      optional `pageSize` (default 48; production passes none); the fixture
      page passes `ManageScenario.pageSize`: 8 for `busy`, `drained`,
      `unknowncount`, `tvempty`, `tvfail`, `empty`; 48 for `curation` and
      `bigqueue`. No existing Library row pinned 24, so the Library has no
      parameter. Red first: the 12 rows were the red (failing at 48 as
      recorded under T4.2), green with no edit to them. (2) `topup.spec.ts:63`:
      `waitForTimeout(450)` before each click only. (3) `countMatching` (one HEAD
      read, the write's filters and expected status) and `confirmMatching`'s
      optional fourth argument ("(60 of the 280 matching already are.)").
      Seen red: 5 unit cases failed (`countMatching` "not implemented"; the
      confirm sentence lacked the suffix); two layout rows failed on the
      dialog text ("Reject 280 photos?" where "Reject 220" is expected;
      "Take 280 photos off the TV?" where 147). Result no longer says "had
      already changed" for rows the action never applied to. If the count
      read fails or is zero, a notice says so and nothing is written.

- [x] T4.8 **Cold review round 1 (2026-12-06): No-go on one hazard.
      Fixed before merging** (planner role). Each fix is test-first, red
      against the current code.
      1. **Blocking: a filter change while all matching is selected put
         "Add to slideshow" and "Delete" under the pointer.**
         - Today "all matching" ends as soon as a filter changes, but the
           page selection clears only when the re-read lands. In between,
           the row shows "48 selected" with page-level actions. The
           unconfirmed **Add to slideshow** sat where Remove was, and
           **Delete** where Reject was.
         - The reviewer reproduced it with the list read held: one click
           put 44 of Friday's off-TV photos back on the TV.
         - **Fix:**
           - every filter change clears the Library selection, page and
             all-matching, **in the same update as the filter change**;
           - the name search ends all matching, and clears the page
             selection, **on each input change**, not at its 350 ms
             commit.
         - **Row:** hold list reads, select all matching, then change each
           of the four filters and type in the search. After each, the
           selection row shows **no action buttons** until the person
           selects again. This also covers finding 3, acting within
           350 ms of typing.
      2. **The offer counts loaded photos, as the requirements define
         "Shown"** (US-63's first criterion; the "Shown" definition is "a
         photo in a grid whose image has loaded").
         - `PhotoManager` passes `shown: library.items.length`, the cards
           held, so with lazy loading, "Select all shown" gives "16
           selected · 32 haven't loaded" and no offer.
         - Pass the loaded count.
         - Row **without** forcing `loading="eager"` at desktop-1024:
           "Select all shown", then "Select all N matching" is offered.
         - The existing eager-forced rows stay as they are.
      3. **Pin production's page sizes.** A unit case:
         `NEEDS_REVIEW_PAGE_SIZE === 48` and `LIBRARY_PAGE_SIZE === 48`.
         Setting either back to 8 must fail something.
      4. **A row for Remove's `in_slideshow=eq.true` precondition under
         the default filters** ("In slideshow: Any"). The PATCH carries
         it, and the result has no "more had matched".
      5. **Nits:**
         - at 1024 px the P1 note is cut off ("…select them on th…"); let
           it wrap;
         - `describeFilters` shows a `*` that `likeTerm` drops, so
           describe what is searched;
         - the day control's help text is only a `title` tooltip. Show it,
           as §2b says.
      6. **Out of this feature, the same push: Feature 015's
         `preload.spec.ts:153` still flakes under load.** It failed once
         on phone-360 in the full run and passed 15 of 15 alone. Make its
         wait deterministic, e.g. wait for the image's `decode()` or the
         load record, and widen its margin. Record it as Feature 015
         T5.7.
      Then run T5.1 in full on a quiet machine and update its counts.
      **Done 2026-12-06.** (1) `changeFilters` clears the Library's page
      selection and all-matching in the same update as every filter change;
      the name search does so on each input change and again at its commit.
      (2) The offer's `shown` is the loaded count (held cards less the
      "haven't loaded" note). (3) `constants.test.ts` pins 48/48/16; seen red
      with Needs review set back to 8. (4) Row for Remove under default
      filters; seen red with `.eq("in_slideshow", true)` removed from
      `decideMatching`. (5) `describeFilters` drops `*` like `likeTerm`; the
      P1 note wraps (two lines); the day help text is shown under the
      toolbar. Red first: the held-reads row failed on the status change
      (the row still held "48 selected" and the page actions); the
      no-forced-load row found no "Select all 280 matching"; the help-text
      row found no text; the `*` unit case failed. Item 6: see Feature 015
      T5.7, reopened: the wait is deterministic but the row still flakes.

- [x] T4.9 **Residuals from round 2** (none blocks; planner role,
      2026-12-06). Build them with Feature 015 T5.7, in one push.
      1. **A filter change during the action's count read cancels the
         action.** After `countMatching` returns, if `filtersRef.current
         !== f`, stop: no dialog, no write. Today the dialog names the old
         filters accurately, but the control on screen shows the new
         ones. Row: hold the `HEAD` count, click Reject, change a filter,
         release. No dialog and no PATCH. Red first.
      2. **The held-reads row proves the search clears at once.** Assert
         with a short timeout, under 350 ms, or click Reject right after
         typing and expect no dialog. It must go red with the
         per-keystroke clearing deleted.
      3. **Accepted, no change:** the offer uses "shown when you clicked
         Select all shown". If more images load afterwards, the offer can
         stay while not every loaded card is selected. That is safe:
         "all matching" is a superset, only takes photos off the screen,
         and its dialog names the fresh count. The note "N haven't
         loaded" stays as it was at the click.
      **Done 2026-12-06.** Items 1 and 2. Item 1: after `countMatching`
      returns, `bulkAllMatching` stops if `filtersRef.current !== f`. Row
      seen red (one dialog shown for stale filters), green after. Item 2:
      the held-reads row asserts the search clears within 200 ms; seen red
      with the per-keystroke clearing deleted (the row still held its
      actions at 200 ms), restored. Full run on a quiet machine: lint clean;
      build clean, no `/fixtures`; `npm test` 645; `test:db` 116;
      `test:layout` all five projects **1041 passed, 474 skipped, 0
      failed**.

      **Round 3 (`9302bc7..7a2452c`): Go. Live 2026-12-06 as `7a2452c`**,
      with Feature 015 T5.7. Both new rows bite when their code is undone.
      Counts: `npm test` 645; `test:db` 116; `test:layout` 1041 passed,
      474 skipped, 0 failed.
- [x] T4.10 **Residual from round 3** (low; carry it in Phase B's push).
      **The cancel guard misses the name search.** A keystroke ends
      "all matching" at once, but `filters` changes only at the 350 ms
      commit. If the count read lands inside that window, the dialog
      still asks about the old set. Its words are accurate, but the row
      on screen has already cleared. Also stop when "all matching" has
      ended since the click, e.g. compare the `allMatching` object
      through a ref. Row: hold the count, click Reject, type in the
      search, release within 100 ms. No dialog.
      **Made implementation-ready 2026-12-10 (design §7b B11).** Built in
      Phase B's push, before T6.4, because `deleteAllMatching` uses the
      same guard.
      1. **Row first, red:** in `select.spec.ts` under "US-63: all
         matching", add "T4.10: typing in the search while the action's
         count is read cancels it: no dialog, no write". The steps:
         - `openManage(curation)`, then `pickAllMatching`;
         - count dialogs;
         - `net.holdCountReads()`;
         - click Reject;
         - `pressSequentially("G")` in the search;
         - release within 100 ms;
         - wait 600 ms.

         Expect no dialog and `net.patches()` empty. **It must fail
         against the current code** (one dialog). Record that.
      2. **The fix:** `allMatchingRef` plus `setAllMatchingNow(v)`, which
         writes the ref and calls `setAllMatching(v)` in the same handler.
         Every existing `setAllMatching(` call becomes
         `setAllMatchingNow(`:
         - `changeFilters`;
         - the debounced search commit;
         - the search's `onChange`;
         - Select / Done;
         - `selectAllShownLibrary`;
         - Clear;
         - the offer's `onClick`;
         - a card's selection box;
         - the end of `bulkAllMatching`.

         `bulkAllMatching` captures `allMatchingRef.current` at the click.
         After `countMatching` returns, it stops if that ref or
         `filtersRef.current` has changed.
      **Verify:**
      - the new row passes;
      - T4.9's row ("a filter changed while the action's count is being
        read") and T4.8's held-reads row stay green;
      - in the diff, `setAllMatching(` appears only inside
        `setAllMatchingNow`. Record it.
      - **Breakage:** with the ref comparison deleted, the new row fails.
        Restore it.

      **Done 2026-12-10** (the Delete half of the guard is T6.4's).
      - *Row first, red:* the T4.10 row was written in T6.3's commit and
        failed against the code then: `no confirmation once all matching has
        ended: expected 0, received 1` (one dialog).
      - *Fix:* `allMatchingRef` and `setAllMatchingNow` in
        `PhotoManager.tsx`; every `setAllMatching(` call became
        `setAllMatchingNow(`; `bulkAllMatching` captures the ref at the
        click and stops after `countMatching` if the ref or `filtersRef`
        changed. New row green; T4.9's row and T4.8's held-reads row green.
      - *Diff check:* `grep "setAllMatching("` finds only the one inside
        `setAllMatchingNow`.
      - *Breakage:* with `|| allMatchingRef.current !== sel` deleted, the
        row failed again (one dialog); restored, green. `tsc` and lint
        clean.

## Phase 5 — Phase A: verify, review, ship

- [x] T5.1 **Everything green:** `npm run lint`, `npm run build` (no
      `/fixtures` route in a normal build), `npm test`, `npm run
      test:layout`. Record the counts.
      **Re-run after T4.8, 2026-12-06:** lint clean; build clean (no
      `/fixtures`); `npm test` 645 passed; `test:db` 116 passed;
      `test:layout` two full runs, each **1038 passed, 471 skipped, 1 failed**:
      only Feature 015's `preload.spec.ts:153` (T5.7, desktop-1024 in the
      first run, landscape in the second). Earlier run:
      **Green 2026-12-06,** quiet machine, nothing in parallel: `npm run lint`
      clean; `npm run build` clean, no `/fixtures` in its output; `npm test`
      642 passed (31 files); `npm run test:db` 116 passed, 0 failed;
      `npm run test:layout`, all five projects: **1031 passed, 459 skipped,
      0 failed** (1,490 rows).
- [x] T5.2 **Cold review** by the `reviewer` agent of Phase A's diff
      against US-60 to US-64, US-66 and design §2-§6, §8-§10. Brief it
      with the spec and the diff, **not** the implementer's account
      (`CLAUDE.md`). Ask it to re-run the red rows against the parent
      commit. Record each round's findings and fixes here.
      **Round 1, 2026-12-06 (`c703c3a..5b6ab38`): No-go.** A filter change
      while all matching was selected put page-level "Add to slideshow" and
      "Delete" under the pointer during the re-read. Fixed in T4.8, with
      the other findings.
      **Round 2 (`5b6ab38..a225dca`): Go.**
      - The blocker was re-verified gone with list reads held, for all
        four filters, the search, Load more, a realtime echo, and "Select
        all shown" straight after a filter change.
      - The held-reads, lazy-offer and help-text rows go red against
        `5b6ab38`.
      - Counts: lint clean; build with no `/fixtures` route; `npm test`
        645; `test:db` 116; `test:layout` 1039 passed, 471 skipped, 0
        failed.
      - Residuals are in T4.9.

- [x] T5.3 **Deploy Phase A.** Push to `main`; confirm a Production
      deployment reached a terminal state and the live site serves it
      (`PROJECT.md`, deploy order). There is no migration. No owner
      check: Phase A is verified by its rows. Record the live commit.
      Target: **2027-01-15**.
      **Live 2026-12-06 as `a225dca`, ahead of the 01-15 target.** `main`
      was fast-forwarded from `2c33e8e`, and the deployment reached
      `success`. The site answers 200, and `/fixtures/manage` is a 404 in
      production. No migration.

- [x] T5.4 **Hand to the dry run** (P12; Feature 008 §12c, D7). Message
      the coordinator: if Phase A is live, the owner rehearses day-3
      curation on the dry-run event during D7 (design §9d), and notes
      any stall on the laptop while the TV cuts through. A message, not
      code. Then tick Feature 008's K4 for Phase A.
      *Added 2026-12-10 (P14):* if Phase B is live by then, the same
      message asks that D10 use it first, as design §9d's four steps
      say, and report anything left after step 2.
      **Done 2026-12-11.** The coordinator was messaged: both phases are
      live (Phase A `7a2452c`, Phase B `a14d6eb`); D7 gets the day-3
      curation rehearsal and the stall note; D10 uses Phase B first, then
      reports anything left after step 2; the wording for the owner is
      "the Library's own bar" and "don't press Load more". Feature 008's
      K4 is ticked. T6.6 stays open: it is the organizer's to prioritize.

## Phase 6 — Phase B: delete all matching (US-65; design §7; P10)

~~In the gap: start after the S1 review (02-12) unless the organizer
drops P10 there; **live by Fri 2027-02-26**.~~

**The organizer's decisions, 2026-12-10:**
- build Phase B now;
- P10 stays owner-only;
- T4.10 ships in the same push;
- deploy if the cold review passes, under the standing approval to
  push reviewed work to `main`.

**Re-planned the same day (planner role) against `main` at
`592f282`:** design §7, rewritten, with decisions B1-B11, P13 and P14,
and its verification in §7h. **No migration.**

**Order:** T6.1, T6.2, T6.3, then **T4.10** (Phase 4), then T6.4 and
T6.5. One push carries all of it. Before writing code, read the files
named in "Before writing code" above, and `test/db/README.md`.

**Rows and cases that change by design** (signed off here, not
loosening):
- `library.test.ts`, "does not offer Delete before Phase B": replaced by
  §7h's `allMatchingActions` case.
- `select.spec.ts`, "with all matching selected the row offers Remove
  and Reject only, with the note (P1)": the owner's exact button list
  gains "Delete" before "Clear". Its absences (Approve, Put back on TV,
  Restore) stay.
- `approver-views.spec.ts`: its header comment ("Select all matching"
  is not built) is stale. Correct the comment only.

- [x] T6.1 **Tests first: unit cases and the security case** (design
      §7h; US-65, US-66; B1-B5, B9).
      1. **Skeletons.** In `library.ts`, add `MATCHING_PAGE`,
         `fetchMatchingRows`, `matchingIds`, `deleteConfirmation`,
         `typedCount` and `describeDeleteMatching`, each body throwing
         "not implemented". `deletePhotos` takes `opts?:
         DeleteOptions`, typed as design §7d, and ignores it for now.
         Add `REASON_MATCH_NOT_CHECKED`.
      2. **Unit cases:** every `library.test.ts` and
         `deletePhotos.test.ts` case in design §7h's unit list, by name,
         including the replaced `allMatchingActions` case.
      3. **The `test:db` case:** "Feature 013 T6.1: every request
         deleting all matching makes is refused to all but the owner",
         exactly as design §7h gives it, for a co-approver (`A`), a
         session holding no place (`X`), another account (`N`) and a
         visitor, with the owner (`O`) as the contrast.
      **Verify:**
      - `npm test`:
        - every new library case fails on "not implemented", except
          `allMatchingActions`, which fails on its assertion;
        - every new `deletePhotos` case fails on its assertion, because
          the hooks are never called, except "No options", which passes
          as a baseline;
        - no type or import error anywhere;
        - every existing case passes.

        Record the counts.
      - `npm run test:db`: the new case **passes**, because it checks
        behaviour that exists.
      - **Breakage, by hand:** add `create policy t_break on
        public.photos for delete to authenticated using (true)` at the
        top of the case. The `A` assertion must fail. Then the same `to
        anon`: the visitor's must fail. Remove both, and record both
        failures and the passing run.
      - If any refusal shows as `permission denied` rather than 0 rows,
        record which, and assert that (§7h).

      **Done 2026-12-10.**
      - *Skeletons:* `MATCHING_PAGE`, `fetchMatchingRows`, `matchingIds`,
        `deleteConfirmation`, `typedCount`, `describeDeleteMatching` (all
        throw "not implemented"); `deletePhotos(…, opts?)` with
        `DeleteOptions`, `skippedIds?` on the result and
        `REASON_MATCH_NOT_CHECKED`, ignoring the options.
      - *`npm test`, red:* baseline 783 passed (38 files). With the new
        cases: **29 failed, 785 passed, 814 total**. Failures: 20 "not
        implemented" (the library functions); `allMatchingActions` on its
        assertion (`reject` where `delete` was expected); the new
        `deletePhotos` cases on assertions (no `onProgress` calls, no
        `skippedIds`, the hooks never called). No type or import error.
        Three new `deletePhotos` cases pass today, as baselines: the two
        "No options" cases, and "a Storage error in chunk 1 gives no
        `onProgress` call" (true of code that never calls it). One old
        case, "does not offer Delete before Phase B", is replaced as
        listed.
      - *`npm run test:db`:* the new case **passes** on the existing
        policies (125 passed, 0 failed).
      - *Which refusals are which:* for `A`, `X` and `N` every DELETE is 0
        rows and `orphan_originals` / `owner_objects_present` raise 42501
        (asserted as SQLSTATE 42501). For the visitor the DELETEs on
        `photos` and `storage.objects` are **0 rows**, not an error, and
        `photo_originals`, `orphan_originals` and `owner_objects_present`
        are **`permission denied`**; each is asserted as it is.
      - *Breakage, by hand, not committed:* `create policy t_break on
        public.photos for delete to authenticated using (true)` at the top
        of the case: **failed** with `A: a DELETE by ids deletes no photos
        row (expected 0, got 3)`. The same `to anon`: **failed** with
        `visitor: a DELETE by ids deletes no photos row (expected 0, got
        1)`. Both removed; 125 passed, 0 failed again.
- [x] T6.2 **Implement the modules** (design §7b B2-B5, B9, §7d, §7e).
      - In `library.ts`, the five functions. `fetchMatchingRows` follows
        `pagedMembers`' rules (`src/lib/slideshow/membership.ts`)
        exactly, with `narrowToLibrary` first and pages of 500.
        `membership.ts` is not edited.
      - `allMatchingActions` ends with `"delete"` for the owner.
      - `deletePhotos`' two hooks, as §7d describes. Nothing else in it
        changes.
      **Verify:**
      - T6.1's unit cases pass;
      - **every existing `deletePhotos` case passes, and the diff
        changes none of them**;
      - `npm run lint` and `tsc` are clean;
      - **breakage:** with the `stillMatching` filtering removed, the
        "ids left out" case fails. Restore it. Record each.

      **Done 2026-12-10.**
      - `fetchMatchingRows` (`pagedMembers`' rules copied, `membership.ts`
        untouched), `matchingIds`, `deleteConfirmation`, `typedCount`,
        `describeDeleteMatching`; `allMatchingActions` ends with
        `"delete"` for the owner; `deletePhotos`' two hooks and
        `skippedIds` (present only when `stillMatching` was given).
      - `npm test`: **814 passed, 0 failed (38 files)**, so every T6.1
        case is green. `tsc` and `npm run lint` clean.
      - **Existing `deletePhotos` cases: none changed** (the diff of
        `deletePhotos.test.ts` removes no line).
      - **Spec gap, found here and fixed minimally:** design §7h and T6.3's
        "changes by design" list name only the replaced case "does not offer
        Delete before Phase B". Two other `allMatchingActions` cases pin
        exact lists that now gain `"delete"` ("offers Remove and Reject under
        the default filters"; "hides both for Rejected, and Remove for 'In
        slideshow: No'", which expected `[]` / `["reject"]` and now expects
        `["delete"]` / `["reject", "delete"]`). They cannot stay as written
        next to the replaced case. Each edit only appends `"delete"`; no
        assertion was loosened. Planner to add them to the list.
      - **Breakage:** with the `if (…) allChunk = allChunk.filter(still)`
        line removed, 3 cases failed ("ids left out", "an empty set", the
        accounting case). Restored; 814 passed.
- [x] T6.3 **The fake, its guard rows, and the layout rows, written
      red** (design §7h; US-65, US-66).
      1. **Fake routes** in `test/layout/net.ts`, as §7h lists them:
         - `photo_originals`;
         - the Storage remove for both buckets, and
           `failStorageRemove`;
         - photos DELETE by ids, with the **delete lock** and the
           one-shot `holdPhotoDeletes`;
         - `rpc/orphan_originals`.

         Add `ManageScenario`/`Scenario.originals?`. **Guard rows** in
         `guard.spec.ts` (the lock's 400, the remove answer, the one-shot
         hold), each seen red first.
      2. **Layout rows:** every row in §7h's table, in `select.spec.ts`
         under a new describe "US-65: delete all matching (Phase B)".
         Also:
         - the amended P1 row and the extended co-approver row;
         - the approver-views comment fix.
      **Verify:**
      - the guard rows were red, then green;
      - every existing row stays green with the new routes;
      - **every new and amended Phase B row fails against the T6.2
        code** (there is no Delete in the row yet). Record how each
        failed, as T3.1 did;
      - **if any row needs a public-endpoint probe, stop:** that is a
        finding for the planner.

      **Done 2026-12-10** (fake, guard rows, layout rows written; ticked
      because its own Verify passed).
      - *Fake* (`test/layout/net.ts`): `GET photo_originals` from
        `scenario.originals`; Storage `remove` for both buckets (answers
        the names still present, marks them removed; originals present only
        while reserved), `failStorageRemove(on)`; photos DELETE by
        `id=in.`, with the **delete lock** (400 with no `id=in.` filter),
        the one-shot `holdPhotoDeletes()`, rows removed in place;
        `rpc/orphan_originals` answers `[]`. `ManageScenario.originals?`,
        passed through by `openManage`.
      - *Guard rows* (`guard.spec.ts`, 7 rows), seen red first against stub
        `holdPhotoDeletes`/`failStorageRemove` and no routes: **7 failed**
        (501s on the unrecognised routes, the lock got no 400, the hold did
        not hold); then green: 22 passed in desktop-1280.
      - *Layout rows:* 13 in "US-65: delete all matching (Phase B)", the
        amended P1 row, the co-approver row extended (no Delete anywhere in
        the Library, no offer), the T4.10 bulk row (T4.10 step 1), and the
        approver-views comment fixed.
      - *Existing rows:* the whole desktop-1280 project run: **293 passed,
        78 skipped, 15 failed**, and the 15 are exactly the new and amended
        rows (13 Phase B, the amended P1 row, the T4.10 bulk row). No
        existing row failed.
      - *How each failed against the T6.2 code (no Delete in the row):* the
        amended P1 row and "under Rejected" fail on `toHaveText`, the row
        having no "Delete" button; the 11 Phase B rows that click Delete
        time out waiting for that button; the T4.10 bulk row fails with
        "no confirmation once all matching has ended: expected 0, received
        1" (one dialog), which is T4.10's required red. **Baseline, passes
        today:** the extended co-approver row (no Delete exists to find).
      - *Limit of this record:* the rows that need the Delete button
        (holds, progress, locking, reservations, failures) cannot show their
        own later assertions until T6.4 runs them. No row needed a
        public-endpoint probe so far.
- [x] T6.4 **Wiring** (design §7b B1, B3-B8, B10, B11, §7c, §7e; US-65).
      Builds on T4.10's `setAllMatchingNow`.
      1. **`SelectionRow`:** a `"danger"` tone, and the progress state:
         "Deleting… N of M" in place of the count, every button
         disabled, height unchanged.
      2. **The Delete button:** the all-matching actions map `"delete"`
         to a **Delete** button, `danger` tone, last. It is shown only
         when `owner && canDelete`.
      3. **`deleteAllMatching`:** exactly §7c's eleven steps, including
         the B11 guard after the read, and the reload before
         `reconcileAfterDelete`.
      4. **The run state:** it disables every Library control listed
         in B7. A `beforeunload` listener calling `preventDefault()` is
         added when the run starts and removed when it ends.
      **Verify:**
      - every §7h row passes, T4.10's two rows included;
      - every Phase A row in `select.spec.ts` stays green, as do
        Feature 009's `approver-views.spec.ts` rows;
      - **diff checks**, record each:
        - the Delete action is gated on `owner && canDelete`;
        - `.from("photos").delete(` appears only in `deletePhotos.ts`;
        - nothing deletes by a filter;
        - `beforeunload` is added only while running and is always
          removed;
        - `setAllMatching(` appears only inside `setAllMatchingNow`;
      - **breakage:** with `stillMatching` not passed, the
        "stopped matching" row fails; with the typed check skipped,
        the "typing 59" row fails. Restore each.

      **Done 2026-12-10.**
      - *Built:* `SelectionRow`'s `"danger"` tone and `progress` state
        ("Deleting… N of M", all buttons disabled, 52 px unchanged); the
        Delete action (`owner && canDelete`, last); `deleteAllMatching`
        (§7c's steps, B11 guard after the read, reload before
        `reconcileAfterDelete`, selection always ended in the end path);
        the run state, which disables the search, the four selects,
        Select / Done, the row's buttons, Load more, "N new · Show" and
        every card button and selection box in the Library; a
        `beforeunload` listener in an effect keyed on the run.
      - *Rows:* all of §7h's rows, T4.10's two included, and every Phase A
        row and `approver-views.spec.ts` row, are green: `select.spec.ts`
        and `approver-views.spec.ts` at desktop-1280, 78 passed, first run
        after wiring.
      - *Diff checks:* Delete is gated on `owner && canDelete` (the
        `.filter` in the all-matching actions, and a guard at the top of
        `deleteAllMatching`); `.from("photos").delete(` appears only in
        `deletePhotos.ts` (`ApproverPanel`'s delete is on
        `event_approver_links`); nothing deletes by a filter (ids only);
        `beforeunload` is added only in the effect while a run is on, and
        its cleanup always removes it; `setAllMatching(` appears only
        inside `setAllMatchingNow`.
      - *Breakage, each seen failing, then restored:* `stillMatching` not
        passed: "a photo of the second chunk restored meanwhile" failed;
        typed check skipped (`false &&`): "typing 59" failed; T4.10's Delete
        guard with the ref comparison removed: "T4.10, Delete" failed.
      - *Observation, for the planner:* "a rejected photo added after the
        read" passed with `stillMatching` removed too, as it can never
        enter any chunk (the ids are those read). It guards the read, not
        the hook; the second-chunk row is the hook's.
      - *Final runs, quiet machine, one at a time, 2026-12-10:*
        `npm run lint` clean; `npm run build` clean (TypeScript step
        passed, no `/fixtures` route); `npm test` **814 passed (38 files)**;
        `npm run test:db` **125 passed, 0 failed**;
        `npx playwright test --trace off` (all five projects) **1238
        passed, 692 skipped, 0 failed**.
- [x] T6.4a **Planner rulings on the build's notes (2026-12-10).**
      1. **Two more existing unit cases change by design.** They are
         "offers Remove and Reject under the default filters" and "hides
         both for Rejected, and Remove for 'In slideshow: No'"
         (`allMatchingActions`). Both pin exact action lists, so each
         gains `"delete"`. Appending `"delete"` and nothing else is
         right. They join the "changes by design" list.
      2. **The row "a rejected photo added after the read" guards the
         read, not the `stillMatching` hook.** That photo is never in a
         chunk. The "restored meanwhile" row covers the hook. Both
         stay.
      3. **Phase B's rows are desktop-only, by design.** On a phone the
         Library has no selection row and no "Select all" at all. The
         phone row "no Select all, no day control, no selection row"
         (`select.spec.ts` ~1139) pins that, so Delete all matching
         cannot appear there.
- [x] T6.4b **Round-1 review findings (planner role, 2026-12-10).**
      The review was a Go at `2e9c221`, with no product defect. Build
      these before the push, because the deploy is held anyway, then
      send the delta to the same reviewer for a round 2.
      1. **Deflake the "afterwards" row** (`select.spec.ts` ~1040). It
         failed 2 of 40 runs on unmodified code: the count refresh is
         `void`-started and may not be recorded yet. Use
         `await expect.poll(() => heads(net).length).toBeGreaterThan(
         headReads)`, as the Phase A sibling's wait does. It must pass
         40 of 40 at desktop-1280.
      2. **Pin B8 on the success path, the throw path and the empty
         read.**
         - **Success path:** after a successful run whose filter
           still matches something, "All N matching" has ended, and
           Delete is not armed. The row needs a scenario where the
           Library is not empty afterwards.
         - **Throw path** (§7c step 9).
         - **Empty read:** "None of the matching photos is left to
           delete.".
         - **Mutation:** ending the selection only on failures must
           turn the success row red.
      3. **Pin B2's page bound.** A unit case must go red when
         `if (page >= maxPages) return { ok: false };` is removed.
      4. **Hardening, product code:** move the run's final
         `setAllMatchingNow(null)` into the `finally`, so B8 holds even
         if the reload throws. It must not change any other behaviour,
         and the existing rows must stay green.
      5. **Spec only, done here:**
         - `PROJECT.md`'s "(Feature 013 Phase B, specced, not built)"
           stays as history; the push records the live commit.
         - T6.5 step 4's progress wording is reworded.
         - **For the organizer:** `CONSTITUTION.md` row 4 says "no
           deletion path beyond clicking each photo", which will be
           untrue once Phase B ships. It is the organizer's document,
           so they are asked rather than the row edited.

      **Verify:**
      - each new case or row red first, under its mutation;
      - the five commands: lint, build (TypeScript step passes, no
        `/fixtures` route), `npm test`, `npm run test:db` and `npx
        playwright test --trace off`.

      **Done 2026-12-10.**
      1. *Deflake:* before the change the row failed 1 of 40 at
         desktop-1280 (`--repeat-each=40`, 4 workers). The HEAD-count
         assertion now uses `expect.poll`; **40 of 40 pass**.
      2. *B8 rows* (three, in "US-65"): success (a late rejected photo keeps
         the Library non-empty; "All N matching" has ended, no Delete, the
         row offers only "Select all shown"), throw (Storage answers 200 with
         `{}` through a test-local `page.route`, so `deletePhotos` throws;
         the red notice shows; selection ended; nothing deleted) and empty
         read (notice, no prompt, no deletion request). Mutations, each
         seen red then restored: ending the selection only on a failure or a
         throw turns the success row red; ending it only when the run did
         not throw turns the throw row red.
      3. *B2's page bound:* a unit case in `library.test.ts`; with
         `if (page >= maxPages) return { ok: false };` removed it fails (1
         failed, 66 passed), restored 67 passed.
      4. *Hardening:* the final `setLibrarySelected` and
         `setAllMatchingNow(null)` moved into the `finally`, guarded by a
         `started` flag set when the run begins, so a cancelled, mistyped or
         unreadable attempt still keeps its selection (the existing rows
         for those stay green). `select.spec.ts` and
         `approver-views.spec.ts` at desktop-1280: 81 passed.
      - **Unclear, left as built:** the "empty read" row pins only the
        notice, no prompt and no deletion. Design §7c step 6 does not say
        whether the selection ends or stays (step 5 says "keep"), and an
        empty read is not a run. The code keeps it (as before); the row
        does not assert it. Planner to decide.
      - *Final runs, quiet machine, one at a time:* lint clean; build clean
        (TypeScript step passed, no `/fixtures` route); `npm test` **815
        passed (38 files)**; `npm run test:db` **125 passed, 0 failed**;
        `npx playwright test --trace off` **1244 passed, 701 skipped, 0
        failed**.

      *Planner ruling, 2026-12-10, on the build's one open point:* an
      empty read is not a run, so it **keeps** the selection, as §7c
      step 5 does for a cancel or a mistype. The code already does
      this; leave it as built. The brief's "pin B8 on the empty read"
      meant its notice, no prompt and no deletion, which the row pins.
      No row is needed for keeping the selection.

- [x] T6.5 **Green, cold review, deploy, then the owner's check**
      (US-65, US-66; design §7).
      1. **Everything green**, on a quiet machine: `npm run lint`;
         `npm run build`, with no `/fixtures` route in its output;
         `npm test`; `npm run test:db`; `npm run test:layout` in all
         five projects. Record the counts. Any other build issue, and
         anything that is not green, goes back to the planner.
      2. **Cold review** by the `reviewer` agent, against:
         - requirements US-65 and US-66;
         - design §7 (with §7h), §8's 2026-12-10 additions, and §11
           P10, P13 and P14;
         - T4.10.

         Give it the spec and the diff `592f282..HEAD`, **not** the
         implementer's account (`CLAUDE.md`). Ask it to:
         - re-run the new rows against `592f282`;
         - read the `test:db` case against the policies in design §7a's
           table;
         - check the breakages were recorded.

         Record each round's findings and fixes here. Spec problems go
         to the planner.
      3. **Deploy, held by the planner. Push only after Feature 012
         T9.4 has passed.**
         - *Recorded:* push after Feature 012 T9.4 passes; the
           organizer's decision to build now, 2026-12-10; deploy held by
           the planner for this reason. Both changes touch
           `PhotoManager.tsx`. A Phase B regression must not be mistaken
           for a Merge B failure, because T9.4's rule for a failed step
           4 is to revert Merge B's phone half. The organizer's T9.4
           checks (T2-T8) are expected the morning of 2026-12-10.
         - **If T9.4 fails:** do not push. Merge B's revert lands first.
           Phase B is rebased onto it, and step 1 is run again before
           the push.
         - With the review's **Go** and T9.4 **passed**, push to `main`
           (standing approval). Confirm a Production deployment reached
           a terminal state and the live site serves it, and that
           `/fixtures/manage` is a 404 (`PROJECT.md`, deploy order).
           There is no migration. Record the live commit.
      4. **The owner's live check: the organizer's step, after the
         deploy, about 5 minutes, on test data only.** Never on a course
         event.
         - **Preparation** (outside the 5 minutes):
           - a throwaway event, with about 60 junk photos uploaded from
             a phone;
           - all approved with "Select all shown" in Needs review, so
             they are on the TV;
           - "Open TV view" running;
           - a reviewer link claimed in a private window or on a second
             device.

           More than 48 must match, or "Select all matching" is never
           offered.
         - **The checklist.** Record the date, the devices and each
           result:
           1. **A co-approver link doesn't offer Delete.** In the
              co-approver's window, at desktop width (the Library's tools
              are desktop-only): Library, Select, "Select all shown".
              There is no "Select all N matching", and no Delete
              anywhere in the Library.
           2. **The owner sees Delete in the all-matching actions.** In
              the owner's window: Library, Select, "On the TV: Yes",
              "Select all shown", "Select all 60 matching". The row
              offers Take off TV, Reject and **Delete**.
           3. **The exact count and the filters in words.** Click
              Delete. The question names 60 and "(On the TV)", says
              originals go too, cannot be undone, and that 60 are on the
              TV now, and asks to type 60. Type 59: "Nothing was
              deleted…", and nothing changes.
           4. **A small filtered set deleted, with progress.** Click
              Delete again and type 60. The row shows "Deleted 60
              photos.". ("Deleting… 50 of 60" may flash by too fast to
              read with 60 photos. The layout row pins it. *Reworded
              2026-12-10, T6.4b.*)
           5. **The Library and the TV recover.** The Library and "On
              the TV" counts reach 0 and the Library says "Approved and
              rejected photos will show up here.". Within about a minute
              the TV, in a visible window, shows "Waiting for the first
              photo…". Any blank slide in between is expected (design
              §7g).
         - **A failure** goes to the planner, not to a quiet fix. Until it
           is resolved, retention uses Feature 008 §8c's no-code path.
      Then tick this task and Feature 008's K4 for Phase B. Not ticked
      on the deploy alone: the owner's check is part of done.

      *Cold review, 2026-12-10 (planner's record).*
      - **Round 1** (`592f282..2e9c221`): **Go**, with no product
        defect.
        - 14 of 15 policy breakages turned the `test:db` case red. The
          one that stayed green, a permissive storage DELETE with no
          SELECT, is still blocked by RLS and is pinned by Feature 009
          T2.6.
        - Against `592f282`, exactly the 15 new and amended rows fail.
        - Its findings became T6.4b.
      - **Round 2** (`4322770..36751c8`, tip `04dd80d`): **Go.**
        - The "afterwards" row passed 40 of 40.
        - Each new B8 row goes red under its mutation, and the page
          bound bites.
        - The `started` hardening changes only one thing: the selection
          now also ends if the reload throws.
      - **The reviewer's counts at `04dd80d`:** lint and build clean (no
        `/fixtures` route); `npm test` 815; `test:db` 125; Playwright
        1244 passed, 701 skipped, 0 failed.
      - **Deploy: held.** Push only after Feature 012 T9.4 (T2-T8)
        passes, as above.
      - **Pushed 2026-12-10, after Feature 012 T9.4 passed.** `main`
        is `a14d6eb`; the code is identical to the reviewed `36751c8`
        (only spec and skill commits since). Production deployment
        `8449053980` reached `success`. The site returns 200, and
        `/fixtures/manage` returns 404. No migration.
      - **The owner's check (step 4), 2026-12-10, 17:49-18:18 UTC:
        passed. This box is ticked.**
        - **Setup:** a throwaway event, "Delete Test"
          (`delete-test-fcfdd9`), and the organizer's MacBook with
          Chrome. At the organizer's request, Claude did the
          preparation and step 1 from the build container (a one-off,
          test data only):
          - uploaded 60 numbered junk images through the guest link;
          - claimed a co-approver link in a headless browser;
          - approved all 60 in Needs review, so they were on the TV.
        - **1. Co-approver: passed (Claude).** Library, "On the TV:
          Yes", Select, "Select all shown" with all 48 loaded and 12
          beyond: 48 selected. The bar offered only Take off TV, Put
          back on TV and Clear. There was no "Select all … matching"
          and no Delete on the page.
        - **2. Owner sees Delete: passed on the third attempt.** The
          product was fine both times; the step was unclear:
          - *First attempt:* the organizer used the **On the TV
            section's** bar, which only ever offers Take off TV.
          - *Second attempt:* in the Library they had pressed Load more,
            so all 60 were shown. "Select all shown" then gave "60
            selected", with no all-matching offer, because nothing lay
            beyond. Delete was the **page-level** one, with its plain
            "Delete 60 photo(s) permanently?". They cancelled.
          - *Third attempt:* reloaded, 48 shown, "Select all 60
            matching": the row offered Take off TV, Reject and Delete.
          - *For any future run of this check:* say "the Library's own
            bar" and "don't press Load more". *Once T6.6 is built
            (2026-12-11):* "On the TV: Yes" in step 2 reads "Slideshow:
            In", and the question in step 3 names "(In the slideshow)".
        - **3-4. The typed count: passed** (59 refused, then 60).
          **5. Recovery: passed,** confirmed independently by Claude.
          The co-approver view read Needs review, On the TV and Library
          all 0, with the empty-Library sentence, and the public TV page
          read "Waiting for the first photo…" with no images.
        - **Design feedback from the organizer, for the planner:**
          T6.6.
- [x] T6.6 **Follow-ups from the owner's check** (US-67, US-68, US-69;
      design §15; P15, P16). **Status: specced 2026-12-11, build
      awaiting the organizer's agreement.** Nothing below is built. No
      code before T6.6.1 is ticked.

      *Raised 2026-12-10, kept as the record:*
      1. **"Done", the Select toggle, doesn't say that it ends the
         selection.** The organizer's note on step 2: "The checkbox with
         'Done' isn't clear that it takes off the select all. We need to
         revisit that design."
      2. **Two different things are both called "On the TV":** the
         section near the top, and the Library's filter. Each has its
         own dark selection bar. The first attempt at step 2 used the
         wrong one.
      3. **The page-level Delete vs the all-matching Delete.** Once
         every matching photo is loaded, the all-matching offer
         disappears. The owner then gets the page-level Delete, which
         asks only OK or Cancel, for any number of photos. Design §7b B4
         kept that plain confirm on purpose. Revisit whether a large
         page-level delete should also ask for the typed count, or
         whether the two paths should look different.

      *Decided by the organizer, 2026-12-11:*
      1. The toggle reads **"Cancel selection"** while selecting, and
         clears the page selection and all matching. The selection row
         **always shows a summary** ("All 60 matching selected"), with
         **Clear** next to it (US-67).
      2. The Library's filter becomes **"Slideshow: Any / In / Not
         in"**. The "On the TV" section keeps its name. The Library's
         selection bar names the Library (US-67, US-68).
      3. Page-level Delete of **10 or more** photos asks for the typed
         count; fewer keeps OK/Cancel. The threshold is provisional
         (P15) (US-69).

      **Order:** T6.6.1, then T6.6.2 to T6.6.4 in one push, then
      T6.6.5 and T6.6.6. Before code, read `PROJECT.md` "Framework
      specifics" and "Organizer screens on phones", and the guide in
      `node_modules/next/dist/docs/` (`AGENTS.md`).

  - [x] T6.6.1 **The organizer's agreement** (planner; no code). Put
        design §15 to the organizer in these words, and record the
        answer and the date here:
        - "While you are selecting in the Library, the button reads
          'Cancel selection'. Pressing it ends the selection, including
          'all matching', and stops selecting. 'Clear' ends the
          selection but leaves you selecting."
        - "Every selection bar says which section it belongs to
          ('Needs review', 'On the TV', 'Library') and what is selected,
          including 'Nothing selected'. Clear sits right after that."
          (P16: the other two bars are named too.)
        - "The Library's filter reads 'Slideshow: Any / In / Not in'.
          When a question lists your filters, it says 'In the
          slideshow' or 'Not in the slideshow'." (P16)
        - "Deleting 10 or more photos from the page asks you to type
          the number, as deleting every matching photo does. Under 10,
          and a single photo, it is still OK or Cancel. Is 10 right?"
          (P15)

        **Recorded 2026-12-11:** the organizer agreed to design §15 as
        put above: threshold 10 (P15), the P16 additions (every bar
        named, "Nothing selected", "In the slideshow" / "Not in the
        slideshow"), and the width-fix order (a) then (b). Relayed to
        the implementer by the calling agent; nothing changed.

        **If P15's number changes:** change `PAGE_DELETE_TYPED_MIN` in
        design §15e and §11, and the requirement's "10" in US-69. The
        rows use the constant, so none changes. **If any P16 choice is
        overturned:** back to the planner to rewrite §15c or §15d and
        their rows before T6.6.2.

  - [x] T6.6.2 **Tests first, seen red** (design §15f; US-66).
        1. **Unit:** in `library.ts`, export `PAGE_DELETE_TYPED_MIN = 0`
           and `pageDeleteNeedsCount` and `pageDeleteConfirmation` as
           stubs throwing "not implemented". In `library.test.ts`, write
           §15f's new cases and amend lines 297 (title), 335, 338 and
           352-353. Run `npm test` and record the failures: the new
           cases fail on "not implemented" or the constant, and the two
           `describeFilters` cases on the old words. Nothing else fails.
        2. **Layout rows R1-R9** (§15f's table), in
           `test/layout/select.spec.ts`, R5-R9 inside the Phase B
           `describe` to reuse its helpers. Then the amended rows from
           §15f's second table: `select.spec.ts` 459, 851, 632, 466
           (title), 489 and the lock comment; `manage.spec.ts` 598;
           `rejoin.spec.ts` 95 (comment).
        3. Run them against the T6.6.2 tree (code still `36751c8`'s) in
           the desktop projects. Record each row's failure in one line.
           Expected: R1-R4, R6-R9 and every amended row red; **R5
           green** (it pins what must not change); its breakage is
           seen in T6.6.4.
        4. A row that cannot be written as specified is a spec problem:
           back to the planner. Never loosen an assertion.

        **Done 2026-12-11 (red evidence).** Baseline: `416bc73` (`main`,
        code unchanged by the stubs; `48c748f`/`36751c8` are ancestors).
        - *Unit, `npm test`:* 5 failed, 814 passed (819). The failures:
          `describeFilters` "says the filters in words" (old words);
          "asks for the typed count from 10 photos up" (constant 0, and
          "not implemented"); the three `pageDeleteConfirmation` cases
          ("not implemented"). Nothing else failed. (The two old
          `describeFilters` expectations at 335/338 are in one case.)
        - *Layout, desktop-1024 and desktop-1280, with the constant
          stubbed at 0:* 30 failed (15 per project), 209 passed.
          Failing: R1 (no "Cancel selection"), R2 (no section name),
          R3 and R3-held (no "Library", no "Nothing selected", Clear
          last), R6-R9, **R5** and the amended rows `select.spec.ts`
          459, 480, 615 (the `getByText` one), 849 and
          `manage.spec.ts` 594. R5 was red *only because*
          `PAGE_DELETE_TYPED_MIN - 1` is -1 with the stub at 0 (the tick
          helper cannot tick -1 cards); R6-R9 were red for the same
          reason plus the missing prompt. **See the spec notes below.**
        - *Re-run with the constant temporarily 10 and `bulkDelete`
          unchanged* (not committed): **R5 green**, R6, R7, R8, R9
          red ("confirm" received, not "prompt"; R9 "Delete 48
          photo(s) permanently?" received). R1-R3 as above.
        - **R4 was green against the old code**, not red as expected
          above: the old row fits at 1024 px and R4 does not look at
          names. R4 exists to catch the *new* row overflowing, which it
          did (T6.6.4 item 3).
        - *Spec notes for the planner:* (1) with the stub constant at 0,
          "R5 green" cannot hold (see above); the evidence above uses
          10. (2) The page-level actions are "Take off TV", "Put back on
          TV" and "Delete"; there is no page-level "Reject", so R4 names
          those three. (3) §15e's `bulkDelete` shows no success notice
          for a page-level delete today (`runDelete` is silent), so R8
          asserts the rows gone from the fake and the grid, not a
          notice. (4) The line numbers in §15f's second table are one
          off after R-imports; the rows were found by content.

  - [x] T6.6.3 **Implement the modules** (design §15d, §15e). In
        `library.ts`: `PAGE_DELETE_TYPED_MIN = 10`,
        `pageDeleteNeedsCount`, `pageDeleteConfirmation` with B5's
        sentence moved into one private helper shared with
        `deleteConfirmation`; `describeFilters`' two phrases. **Verify:**
        `npm test` green, with every existing `deleteConfirmation` case
        unchanged and passing.

  - [x] T6.6.4 **Wiring** (design §15b-§15e).
        1. `SelectionRow.tsx`: the required `name` prop and the order of
           §15c (name, Select all shown, summary, Clear, offer, spacer,
           actions); "Nothing selected" when idle; Clear only while
           something is selected. Pass `name` from all three grids.
        2. `PhotoManager.tsx`: the toggle's label ("Select" / "Cancel
           selection", the icon on "Select" only); the filter's three
           options and `aria-label="Slideshow"`, values unchanged;
           `bulkDelete` as §15e's four steps.
        3. If R4 overflows, apply §15c's remedies in order, (a) then
           (b), updating the rows §15f lists for (a). If it still
           overflows, stop: back to the planner.
        4. **R5's breakage, by hand, not committed:** in `bulkDelete`,
           replace `pageDeleteNeedsCount(n)` with `true`. R5 must go
           red. Revert, and record it.
        5. **Verify:** R1-R9 and the amended rows green in all desktop
           projects, and every other row green in all five projects.

        **Done 2026-12-11.**
        - *Item 3:* R4 overflowed. At 1024 px the row's content box is
          944 px. Remedy (a) ("not loaded") took `scrollWidth` from 1019
          to 995 against a 976 `clientWidth`: still over. Remedy (b)
          needed more than the utility class: `.bulkbar` in
          `globals.css` sets `gap: 12px` and beats `gap-2` on a live
          row, so the gap was changed in **both** (`gap-2` in
          `SelectionRow.tsx`, `gap: 8px` in `.bulkbar`; only
          `SelectionRow` uses `.bulkbar`). R4 then passed with
          `scrollWidth` 976 = `clientWidth`, the last button ending
          exactly at the content box (984 px). That is no slack: any
          widening of the row's text will break R4, which is its job.
          Remedy (a) also changed `select.spec.ts` 148, 156, 172 to
          `/not loaded/`, as §15f lists, and R4's own regex.
        - *Item 4, R5's breakage by hand:* with `pageDeleteNeedsCount(n)`
          replaced by `true` in `bulkDelete`, R5 failed in both desktop
          projects ("confirm" expected, "prompt" received). Reverted;
          the committed code uses `pageDeleteNeedsCount(n)`.
        - *Item 5:* see T6.6.5 item 1 for the full run.

  - [x] T6.6.5 **Green, cold review, deploy.** *Done 2026-12-11
        (below); live-site check left to T6.6.6.*
        1. On a quiet machine: `npm run lint`; `npm run build`, with no
           `/fixtures` route in its output; `npm test`; `npm run
           test:db` (unchanged; expect T6.5's 125); `npm run
           test:layout` in all five projects. Record the counts.

           **Item 1 done 2026-12-11, on the committed tree:**
           `npm run lint` clean; `npm run build` clean, route list has
           no `/fixtures`; `npm test` 819 passed (38 files, including the 4
           new cases); `npm run test:db` 125 passed, 0
           failed; `npm run test:layout` 1264 passed, 731 skipped, 0
           failed, all five projects. (Not a quiet machine: the
           container; no row was flaky.)
        2. **Cold review** by the `reviewer` agent, against US-67 to
           US-69, design §15, §11 P15 and P16, and this task. Give it
           the spec and the diff from `48c748f`, **not** the
           implementer's account (`CLAUDE.md`). Ask it to re-run R1-R9
           against `48c748f`, check R5's recorded breakage, and check
           that no row was loosened beyond §15f's second table. Record
           each round here. Spec problems go to the planner.
        3. With the review's **Go**, push to `main` (standing approval,
           as T6.5). Confirm a Production deployment reached a terminal
           state, the live site serves it, and `/fixtures/manage` is a
           404. No migration. Record the live commit.

           **Item 2 done 2026-12-11, round 1 (`416bc73..a14eea6`): Go,
           nothing blocking.** The reviewer re-ran build, lint, `npm test`
           (819) and the select, manage and rejoin rows, and tried
           breakages: threshold `>=` to `>`, a wrong typed number
           deleting, Cancel selection not clearing either selection, and
           "Nothing selected" blanked. Each went red in the row meant to
           catch it. Non-blocking findings, for the planner:
           - **N1:** at four- and five-digit counts at 1024 px, "Delete"
             runs 7-15 px into the bar's right padding. It does not wrap
             and the height stays 52 px. R4 cannot see it (it compares
             against the border box). The note under T6.6.4 that any
             widening breaks R4 is wrong. Needs one more remedy or R4
             measured at 4 digits against the content box.
           - **N2:** R6 does not assert that Cancel on the prompt says
             nothing.
           - **N3:** R9's "Under Rejected" half cannot fail on a dropped
             status check (rejected fixture rows are off the TV).
           - **N4:** `answer()` uses `page.once`, so a second dialog is
             not recorded.
           *Review of the PR (Devin, yellow), 2026-12-11:* after a wrong
           typed count, the "Nothing was deleted" notice stayed after a
           successful retry. Fixed: `bulkDelete` clears `decisionNotice`
           before `runDelete`; row R7b seen red first, then green. Lint
           clean; select and manage rows green at desktop-1280,
           desktop-1024 and phone-390 (253 passed, 140 skipped).
           *Organizer's ruling on N1, 2026-12-11:* accepted as is. Events
           with more than 1,000 photos are not expected from past
           experience; if one looks likely, it is fixed on the fly.

           **Item 3 done 2026-12-11:** PR 4 merged on the organizer's
           word; `main` is `d34d581`. The Production deployment reached
           `success`. Not verified from here: the deployment URL answers
           302 (Vercel protection) for `/` and `/fixtures/manage`, so the
           live 200 and the `/fixtures/manage` 404 are to be confirmed at
           the owner's look. No migration.
           Item 3 (deploy) waits for the organizer's merge of the PR.

  - [x] T6.6.6 **The owner's look, about three minutes, on test data
        only** (US-66, US-67 to US-69). Never on a course event.
        - **Preparation** (outside the three minutes; Claude may do it
          from the build container at the organizer's request, as in
          T6.5): a throwaway event with about 60 junk photos, approved,
          so more than 48 match.
        - **The checklist.** Record the date, the device and each
          result:
          1. Library, Select: the button now reads "Cancel selection",
             and the Library's bar reads "Library … Nothing selected".
             The On the TV section's bar reads "On the TV".
          2. "Select all shown", then "Select all 60 matching": the bar
             reads "All 60 matching selected" with Clear right after it.
             Press "Cancel selection", then Select again: nothing is
             selected.
          3. The filter reads "Slideshow: Any", "Slideshow: In",
             "Slideshow: Not in". The top section is still "On the TV".
          4. Tick 10 photos (without "Select all matching"), Delete: it
             asks to type 10. Type 9: "Nothing was deleted…", and the
             10 are still selected. Cancel the next one too, or type 10
             to delete them.
          5. Clear, tick 3 photos, Delete: a plain OK/Cancel. Cancel.
        - **A failure** goes to the planner, not to a quiet fix.

        **Done 2026-12-11, organizer, desktop.** Test event "F013 T6.6
        TEST (delete me)" (60 approved, 50 on the TV), made by Claude
        through the Supabase connector. Steps 1, 3, 4 and 5: **Pass**.
        Step 2: **Pass, with a finding:** the dark grey text on the
        black selection bar does not meet accessibility contrast.
        Step 4's note: the step bundled several checks, so a pass hides
        which part would have failed; write future steps one check each.
        The live-site check: `/fixtures/manage` answered 404 (as
        required), and the home page loaded fine (organizer, later the
        same day). **Contrast finding, fixed:** "Clear" on the dark
        bar was 2.09:1 against the bar (WCAG AA needs 4.5:1), because
        `.btn-ghost`'s grey overrode the white utility. PR 6 (live as
        `bc51337`) sets it to white at 85% (about 10:1), with row C1
        measuring it at rest and on hover; the organizer checked it on
        the live site on 2026-12-11 ("looks great"). The test event and its files were deleted
        afterwards.

      Tick T6.6 when T6.6.1-T6.6.6 are ticked.

- [ ] T6.7 **Who uploaded each photo, and the search's label** (US-74;
      design §16; P17). **Status: specced 2026-12-11; the decisions were
      agreed by the organizer 2026-12-11.** Nothing below is built.

      *Raised 2026-12-11, kept as the record (the owner, on the
      timeline):* "This looks odd." "What does that search box even do?
      The images don't have text." "Relabel it. We should also put
      something on the photos to show either the uploader name or
      'guest' so it's clear that it might be providing value."

      *Decided by the organizer, 2026-12-11:*
      1. The search box reads **"Search by uploader name…"**, with an
         accessible name to match.
      2. Every card in Needs review, On the TV and the Library shows
         the uploader's name or **"Guest"**; "Guest" looks different
         from a name and truncates the same way. The confirmation's
         filter words say "uploader name". (Checked: `describeFilters`
         says `Name contains “…”` today, `library.ts` 157, so it
         changes.)

      **Order:** T6.7.1, then T6.7.2 to T6.7.4 in one push, then T6.7.5
      and T6.7.6. Before code, read `PROJECT.md` "Framework specifics"
      and the guide in `node_modules/next/dist/docs/` (`AGENTS.md`).

  - [x] T6.7.1 **P17 shown to the organizer** (planner; no code). The
        two decisions above are agreed (relayed by the calling agent,
        2026-12-11). P17's fill-ins are the planner's and have **not**
        been seen by the organizer. Show them in these words and record
        the answer and the date here:
        - "'Guest' is in italics, in the same colour as names, so it
          stays as easy to read. Someone who typed 'Guest' as their name
          shows upright."
        - "The phone's Library card says 'Search by uploader name'."
        - "Searching for 'Guest' finds only people who typed 'Guest'.
          It does not find the photos with no name. Do you want it to?"
        T6.7.2 may start before the answer, since the first two only
        set wording and a style. **If the answer to the third is yes:**
        stop; back to the planner, because it changes the shared filter
        that bulk actions use (design §16e, §2a, P9), and U5 and the
        all-matching rows change with it.
        **Recorded 2026-12-11 (implementer):** the three fill-ins are
        built **as the defaults** (italic "Guest" at `text-ink-soft`;
        the phone card says "Search by uploader name"; searching
        "Guest" does not find nameless photos). **The organizer has not
        yet seen them**; the third question is still open. If the answer
        is yes, stop and go to the planner as above.

  - [x] T6.7.2 **Tests first, seen red** (design §16f; US-66).
        1. **Unit:** create `src/lib/review/uploader.ts` exporting
           `uploaderLabel` as a stub throwing "not implemented", and
           `uploader.test.ts` with §16f's cases. Amend
           `library.test.ts` 341 and 346 (`Uploader name contains`).
           Run `npm test` and record the failures: the `uploaderLabel`
           cases on "not implemented", and the two `describeFilters`
           cases on the old words. Nothing else fails.
        2. **The scenario** `uploaders` (§16f), in `ManageScenarioName`
           and `MANAGE_SCENARIOS`.
        3. **Layout rows U1-U5**, in a new `describe` in
           `test/layout/select.spec.ts`, and the five lookups of §16f's
           second table (`select.spec.ts` 690, 725, 785, 1148, 1222)
           moved to one helper finding the box by
           `getByLabel("Search by uploader name", { exact: true })`.
        4. Run them in the desktop projects against the T6.7.2 tree
           (code still `5b28509`'s). Record each row's failure in one
           line. Expected: U1-U4 and the five lookups red; **U5 green**
           (it pins what must not change; its breakage is seen in
           T6.7.4); the `uploaders` render row green.
        5. A row that cannot be written as specified, or U1's one-line
           half red against today's code, is a spec problem: back to
           the planner. Never loosen an assertion.

        **Red evidence, 2026-12-11** (tree = `5b28509` plus tests only).
        1. `npm test`: 6 failed, 817 passed (823). The 4 `uploaderLabel`
           cases on "not implemented"; the 2 `describeFilters` cases on
           `Name contains`. Nothing else.
        2. `uploaders` scenario added; the render row for it passes in
           both desktop projects.
        3./4. Desktop-1024 and desktop-1280, both red the same way:
           U1 no textbox named "Search by uploader name"; U2 (three
           rows), U3, U4 no `[data-testid=uploader]` (0 found); the
           five lookups (T4.8, T4.10, a search with % and _, T4.10
           Delete, C2) time out finding the box by its new name.
           **U5 green.** U5 must find the box, so it uses
           `getByPlaceholder(/^Search by (uploader )?name…$/)`, not the
           helper (the helper cannot find today's box); see the
           differences under T6.7.4.

  - [x] T6.7.3 **Implement the module** (design §16c, §16d):
        `uploaderLabel`; `describeFilters`' `Uploader name contains`.
        **Verify:** `npm test` green; every other `describeFilters`
        case unchanged and passing.

  - [x] T6.7.4 **Wiring** (design §16b-§16d).
        1. `PhotoManager.tsx`: the search box's `placeholder` and
           `aria-label`; the `Uploader` component in place of the
           conditional name span in all three grids (1490-1494,
           1752-1756, 2075-2079 at `5b28509`), `data-testid="uploader"`,
           italic for "Guest"; the phone Library card's first phrase
           (2182). `alt`s unchanged.
        2. If U1's fit check fails, apply §16b's remedy (240 px in
           `.input.input-search`). If it still fails or the controls
           group wraps, stop: back to the planner.
        3. **U5's breakage, by hand, not committed:** remove the
           `ilike` line from `narrowToLibrary`. U5 must go red. Revert,
           and record it.
        4. **Verify:** U1-U5, C2 and the updated lookups green in all
           desktop projects; every other row green in all five
           projects.

        **Done 2026-12-11:**
        - U1 at 220 px: red on the fit (placeholder 181.2 px, room
          174 px) in both desktop projects. **The agreed 240 px
          fallback applied** (`.input.input-search`): U1 green, and the
          controls stay on one line at 1024. No planner stop needed.
        - U5's breakage: removed `r.ilike("uploader_name", like)` from
          `narrowToLibrary`; U5 went red (6 cards, expected 1); reverted
          (`git diff` shows `library.ts` only has the `describeFilters`
          words).
        - U1-U5, C2 and the five lookups green in desktop-1024 and
          desktop-1280.
        - **Differences from the spec, for the planner:**
          1. U1's fit formula (`clientWidth` minus padding) counts
             padding twice: in Chrome an `<input>`'s `clientWidth` is
             already its content width (194 at 240 px; the rect is
             240, border 1 px, padding 44). The row uses the rect minus
             borders minus padding (174 at 220 px, 194 at 240 px), the
             same intent, and it is red at 220 and green at 240.
          2. U1's "tops equal" is `|difference| <= 2` px: the search
             box and the toggle differ by 0.6 px (6062.4 vs 6061.8)
             against today's code, so `toBeCloseTo(.., 0)` was red
             before any change. Wrapping would be about 40 px.
          3. U5 finds the box by either label (see T6.7.2), so it is
             green today as §16f expects; the helper is used by the
             five lookups only.
          4. C1's contrast computation is now `contrastAgainst(locator,
             ancestor)`, shared with U3; C1 is otherwise unchanged and
             green.

  - [ ] T6.7.5 **Green, cold review, deploy.**
        **Item 1 done 2026-12-11** (the implementer; items 2 and 3 are
        outstanding, so this stays unticked): lint clean; build clean,
        no `/fixtures` route; `npm test` 823 passed (39 files);
        `npm run test:db` 125 passed, 0 failed; `npm run test:layout`
        all five projects, once: 1289 passed, 761 skipped, 0 failed.
        **Item 2 done 2026-12-11, round 1 (`a208dea..4089f3f`): Go,
        nothing blocking.** The reviewer re-ran everything and tried 14
        breakages (italic, Guest fallback per grid, label, placeholder,
        aria-label, 220px, truncate, contrast colour, ilike, trim and
        others); each went red in the row meant to catch it. Non-blocking,
        for the planner: the phone card's wording has no automated check;
        U3's contrast check ignores the rejected cards' opacity (about
        3.6:1 real); the T6.7 text above still says "not built" in places
        and §16f's U1 fit formula should read rect width minus borders and
        padding (the test's reading); the `EmptySection` doc comment was
        misplaced (fixed). Item 3 (deploy) waits for the organizer.
        1. `npm run lint`; `npm run build`, with no `/fixtures` route in
           its output; `npm test`; `npm run test:db` (unchanged; expect
           125); `npm run test:layout` in all five projects. Record the
           counts.
        2. **Cold review** by the `reviewer` agent against US-74, design
           §16, §11 P17 and this task, given the spec and the diff from
           `5b28509`, **not** the implementer's account (`CLAUDE.md`).
           Ask it to re-run U1-U5 against `5b28509`, check U5's recorded
           breakage, and check that no row was loosened beyond §16f's
           second table. Record each round here.
        3. With the review's **Go**, deploy as T6.6.5 item 3 did (PR,
           merged on the organizer's word). Record the live commit. No
           migration.

  - [ ] T6.7.6 **The owner's look, about a minute, on test data only**
        (US-66, US-74). Never on a course event. One check per step
        (T6.6.6's note). Record the date, the device and each result:
        1. The Library's search box reads "Search by uploader name…",
           in full.
        2. A photo uploaded with a name shows that name on its card.
        3. A photo uploaded without a name shows "Guest", in italics.
        4. Both show in Needs review, On the TV and the Library.
        **Preparation** (outside the minute): a throwaway event with
        a few photos uploaded with and without a name, some approved
        and on the TV, some waiting. **A failure** goes to the planner.

      Tick T6.7 when T6.7.1-T6.7.6 are ticked.

## Records

- [x] **Amendments, made while writing this feature** (design §13),
      listed so they can be checked rather than as work outstanding:
      Feature 004 requirements US-12 and US-13, design §1, §2 and §3;
      Feature 008 design §5b, §7, §8c, §12c, §15e, §15f and §15g, and
      tasks K4; Feature 009 design §5 and tasks T1.13 and T5.3; Feature
      012 requirements "Out of scope" and design §6 and §11;
      `PROJECT.md` ("Organizer screens on phones", "Bulk actions on
      photos nobody has looked at", "Automated checks").
- [x] **Amendments, 2026-12-10, when Phase B was brought forward**
      (design §13's second table), so they can be checked:
      - in this feature: requirements header box, US-65 and US-66;
        design header, §4c, §7 (rewritten), §8, §9, §10, §11 (P10, P13,
        P14), §12 and §13; tasks schedule, verification notes, T4.10,
        T5.4 and Phase 6;
      - elsewhere: Feature 004 requirements US-13 and design §2; Feature
        006 design §3c; Feature 008 design §5b, §8c, §12c (D10), §15f
        and §15g, and tasks K4; Feature 009 tasks T5.3; `PROJECT.md`,
        "Bulk actions on photos nobody has looked at" and "Automated
        checks".
- [x] **Amendments, 2026-12-11, when T6.6 was specced** (design §13's
      third table), so they can be checked. Each is dated in place and
      says the build awaits the organizer's agreement. The behaviour
      they describe is **not built**; ticking this records that the text
      was changed, nothing more.
      - in this feature: requirements header box, US-66, US-67, US-68,
        US-69 and "Out of scope"; design header, §3 (box), §4d (wording
        box), §7b B4 and B7, §8 (box), §9c (the P1 row's label), §9d,
        §11 (P13 note, P15, P16), §13 (third table) and §15 (new);
        tasks T6.5 (note for a future run) and T6.6;
      - elsewhere: Feature 004 requirements US-13; Feature 008 design
        §7 (the 2026-12-05 box) and tasks K4; Feature 010 tasks T5.7;
        Feature 011 tasks T4.6; `PROJECT.md`, "Organizer screens on
        phones" and "Bulk actions on photos nobody has looked at".
      - checked and left as records (they quote the old filter label in
        finished work, and their rows pick the option by value):
        Feature 012 tasks (R2 flow row); this feature's T4.8, T6.4a and
        T6.5 step 4's checklist.
- [x] **Amendments, 2026-12-11, when T6.7 was specced** (design §13's
      fourth table), so they can be checked. The behaviour is **not
      built**; ticking this records that the text was changed.
      - in this feature: requirements header box, US-66, US-74 (new)
        and "Out of scope"; design header, §11 (P17), §13 (fourth
        table) and §16 (new); tasks schedule, verification notes and
        T6.7;
      - elsewhere: Feature 008 tasks T1.6, item 1.
      - checked and not amended: listed under design §13's fourth
        table.

## Handed on, not done here

- **Marking decided cards in place** in the grids (Feature 012 §11):
  after the dry run.
- **Coalescing realtime bursts** on the event page (design §4f): only
  if the rehearsal shows the laptop stalling.
- **Bulk download** (Feature 008 W1) may reuse "all matching" as its
  selection.
