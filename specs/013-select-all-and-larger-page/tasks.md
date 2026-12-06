# Tasks: Select All, and a Larger Review Page

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`. A task
that is built but unverified says so in its own text instead.

**Schedule (design §12; Feature 008 §15f, K4).** Specced 2026-12-05.
The organizer's answers to P1 and P2 (T0.1) by **Fri 2026-12-11**, and
before T4.6. **Phase A live by Fri 2027-01-15**, before the 01-20
cutoff. It depends on nothing in flight and can start whenever a lane
frees. **Phase B** (Phase 6 below) is built in the gap, **live by Fri
2027-02-26**, and is not needed for S1.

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
- **No SQL changes**, so no `npm run test:db` cases.
- **No live check by the organizer**, apart from the three-minute
  rehearsal inside the dry run's D7 (P12).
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
- [ ] T4.10 **Residual from round 3** (low; carry it in Phase B's push).
      **The cancel guard misses the name search.** A keystroke ends
      "all matching" at once, but `filters` changes only at the 350 ms
      commit. If the count read lands inside that window, the dialog
      still asks about the old set. Its words are accurate, but the row
      on screen has already cleared. Also stop when "all matching" has
      ended since the click, e.g. compare the `allMatching` object
      through a ref. Row: hold the count, click Reject, type in the
      search, release within 100 ms. No dialog.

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

- [ ] T5.4 **Hand to the dry run** (P12; Feature 008 §12c, D7). Message
      the coordinator: if Phase A is live, the owner rehearses day-3
      curation on the dry-run event during D7 (design §9d), and notes
      any stall on the laptop while the TV cuts through. A message, not
      code. Then tick Feature 008's K4 for Phase A.

## Phase 6 — Phase B: delete all matching (US-65; design §7; P10)

In the gap: start after the S1 review (02-12) unless the organizer
drops P10 there; **live by Fri 2027-02-26**.

- [ ] T6.1 **Tests first:** `fetchMatchingRows` against the model
      capped at 1,000 rows and at 300 (it gets every row either way; a
      missing count is a failure); `deletePhotos`' progress calls
      against `fakeSupabase`; the confirmation sentence.
      **Verify:** they fail on "not implemented".
- [ ] T6.2 **Implement** `fetchMatchingRows` (500 a page, per-page
      count, stop when a page holds all its count) and `deletePhotos`'
      optional `onProgress`. Nothing else in `deletePhotos` changes.
      **Verify:** T6.1's cases and every existing `deletePhotos` case
      pass.
- [ ] T6.3 **The fake's deletion routes and the rows, written red**
      (design §9b, §9c Phase B row).
- [ ] T6.4 **Wiring:** Delete in the all-matching actions for the owner
      only (Feature 009 T5.3's `role`, or unconditionally while the
      page is owner-only); read the rows, confirm their exact count,
      delete with progress, the leave-page prompt while running, every
      Library control disabled, then reload and report.
      **Verify:** the Phase B row passes, including "a photo that came
      to match after the count is not deleted".
- [ ] T6.5 **Green, cold review, deploy**, as T5.1-T5.3, against US-65
      and design §7. Record the live commit. Then tick Feature 008's K4
      for Phase B.

## Records

- [x] **Amendments, made while writing this feature** (design §13),
      listed so they can be checked rather than as work outstanding:
      Feature 004 requirements US-12 and US-13, design §1, §2 and §3;
      Feature 008 design §5b, §7, §8c, §12c, §15e, §15f and §15g, and
      tasks K4; Feature 009 design §5 and tasks T1.13 and T5.3; Feature
      012 requirements "Out of scope" and design §6 and §11;
      `PROJECT.md` ("Organizer screens on phones", "Bulk actions on
      photos nobody has looked at", "Automated checks").

## Handed on, not done here

- **Marking decided cards in place** in the grids (Feature 012 §11):
  after the dry run.
- **Coalescing realtime bursts** on the event page (design §4f): only
  if the rehearsal shows the laptop stalling.
- **Bulk download** (Feature 008 W1) may reuse "all matching" as its
  selection.
