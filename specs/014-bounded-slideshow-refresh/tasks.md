# Tasks: A Bounded Slideshow Refresh

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`. A task
that is built but unverified says so in its own text instead.

**Schedule (design §11; Feature 008 §15f, K5).** Specced 2026-12-05.
**Live by Fri 2027-01-15**, before the 01-20 cutoff. **Built after
Feature 011** (C26): Phases 1 and 2 can be done before it merges;
Phase 3 starts after Feature 011's T2.2 is merged. Most likely
01-11 to 01-15. If Feature 011 is not merged by **Mon 2027-01-11**,
this cannot land by 01-15: say so at the checkpoint.

**At the Fri 2027-01-08 capacity checkpoint** K5 is second in the cut
order (K6, then K5, then K4) put to the organizer (Feature 008 §15g).
If it is cut, design §11's no-code mitigation applies: raise "Max
rows" above the event's photo limit before S1. If time is short but it
is not cut, its smallest form is §2b's paging alone (~1.5 lane-days).
Record the organizer's decision here.
*History, noted 2026-12-10:* none of this applies now. This feature went
live on 2026-12-05 as `a9869f0` (T5.3), and its live observation is
recorded (T5.4). The 01-08 cut order was withdrawn on 2026-12-07,
because K4's Phase A, K5 and K6 were all live by 12-06, leaving nothing
to cut (Feature 008 design §15e, the 01-08 row).

**How verification works here** (design §10):

- **Test-first.** The rotation's new action and `membership.ts` get
  Vitest unit tests (`npm test`), seen failing on "not implemented".
- **The screen** gets rows in the Playwright fixture harness
  (`npm run test:layout`), seen failing against Feature 011's merged
  code with the fake's 1,000-row cap in place.
- **No SQL**, so no `npm run test:db` cases.
- **Live:** no sitting of its own (P6, T5.4).
- **A row or case that cannot pass is a spec problem.** Stop and come
  back to the planner.

**Before writing code**, read the relevant guide in
`node_modules/next/dist/docs/` (`AGENTS.md`), and `PROJECT.md`:
"Framework specifics" (React Compiler rules) and "Realtime".

**Files shared with other work.** `Slideshow.tsx` and the slideshow
`page.tsx` are Feature 011's until its T2.2, and Feature 012 Merge B
also changes both (the reporter, the owner check). `test/layout/net.ts`
is also changed by Features 013 and 015; the 1,000-row cap is shared
with Feature 013 T2.3, added once by whichever lands first. Whichever
change lands second rebases. Keep every existing row green.

**Provisional defaults.** All are the planner's calls (P1-P6, design
§9). Nothing waits on the organizer.

## Phase 0 — Before code

- [x] T0.1 **Optional read, about a minute:** ask the organizer, in
      Feature 012 T0.3's read-only session, for the project's "Max
      rows" (Settings → API). Record it here. Nothing in this design
      depends on it; if it is above the event's photo limit, today's
      slideshow is not exposed to design §1b before this ships. Not
      code.

      **Closed 2026-12-06 without the read (planner role).** The setting
      moved under Integrations → Data API, and the organizer couldn't find
      it under Settings. The read is not needed: the walk pages by count,
      so any cap (even 100) gives a complete list, as the 300-cap rows
      show.
## Phase 1 — `membership.ts`, test-first (US-67, US-68; design §2b, §2c, §3, §7, §10a)

Can be done before Feature 011 merges.

- [x] T1.1 **The model.** `src/test/modelSupabase.ts` gains `gt`, an
      optional row cap that truncates a read's rows but not its count,
      and `abortSignal` as a no-op (shared with Feature 013 T1.2: add
      each once). Its own tests.
      **Verify:** `npm test`; existing cases unchanged.
      **Done 2026-12-05.** `src/test/modelSupabase.test.ts` (4 cases) written first: 3 failed (`gt` and
      `abortSignal` not functions, no `rowCap`), the no-cap baseline passed. The cap is the
      option `rowCap` and applies after `limit`, so a `limit` cannot lift it. Existing cases unchanged.
- [x] T1.2 **Skeleton and the whole test file.**
      `src/lib/slideshow/membership.ts` with design §7's exports, every
      body throwing "not implemented", and `membership.test.ts` with
      every `membership.test.ts` case of design §10a.
      **Verify:** the new cases fail on "not implemented"; record the
      counts.
      **Done 2026-12-05.** 21 cases in `membership.test.ts`; 21 of 21 failed on "not implemented".
- [x] T1.3 **Implement** `fetchMembershipIds`, `fetchSlideshowRows`,
      `fetchSlideshowAll` and `missingIds` (§2b's stop rule: a page
      holds all its count, or is empty; a missing count fails the read;
      50 ids a request; the three filters on every read; the signal on
      every request).
      **Verify:** the cases pass, including 1,050 members under caps of
      1,000 and 300.
      **Done** with T1.2, in `8eeac6f`. The tests and code share that
      commit. The cold review re-ran the page-length mutation, and 4
      cases fail.

## Phase 2 — The rotation's `membership` action, test-first (US-67, US-70; design §2d, §10a)

Can be written once Feature 011's `rotation.ts` exists on the branch,
merged or not.

- [x] T2.1 **Cases first.** Add design §10a's `rotation.test.ts` cases
      and extend the seeded property run with `membership` actions. Add
      the action to the type with a body that throws.
      **Verify:** the new cases fail on the throw; every Feature 011
      case still passes. Record the seed, the number of actions and
      the counts.
      **Done 2026-12-05.** 21 new cases in `rotation.test.ts`: 12 on `membership` itself,
      9 on "equals `refreshed` of its snapshot" (each also with a refresh pending), plus two new
      seeded runs with answers by id at share 0.5 (seed 20261206, 2,500 actions, pool 30; seed
      20261207, 6,000 actions, pool 5, 2 initial, empty answer 0.15). All 23 failed on
      "not implemented"; the 68 existing cases passed. The two Feature 011 runs keep share 0, so
      their random streams are unchanged. The property gained: a held photo a `membership`
      lists stays held with the screen's own row; nothing appears that was neither listed nor
      held; and (Feature 011 T4.2b item 2) ids upserted since `refreshStarted` survive its answer.
- [x] T2.2 **Implement** `membership`: build the snapshot (own row, else
      a listed fetched row that is approved and in the slideshow, else
      nothing), then apply `refreshed` to it.
      **Verify:** every case passes, the extended property included;
      `npm run lint` clean.
      **Done 2026-12-05.** `refresh()` is the old `refreshed` body, shared; `membership` builds the
      snapshot inside the reducer and calls it. `rotation.test.ts` 91 of 91 (112 with
      `membership.test.ts`). Mutations seen red: the own row not winning (`fetched ?? own`) fails
      5 (3 cases, both new runs); and the one named in Feature 011 T4.2b item 2 (a first photo by
      `upsert` on an empty screen not recorded in `added`) fails 3: the new case, the new small
      run and Feature 011's own small run (68 passed under it before the model check was added).
- [x] T2.3 **The fake's cap** (if Feature 013 T2.3 has not added it):
      every `photos` GET returns at most 1,000 rows, count unaffected.
      And the visibility helper (design §10b).
      **Verify:** every existing row stays green. A row that fails
      under the cap relied on more than the provider returns: stop and
      report it.
      **Done 2026-12-05.** `Net.maxRows` (default `MAX_ROWS = 1000`) truncates every `photos` GET's
      rows, not its count or `content-range` total. The fake also learned `gt` and returns only
      the columns a plain `select=a,b` names (so `select=id` really is ids), and
      `setVisibility(page, state)` is in `test/layout/helpers.ts`. No existing row relied on more
      than the cap returns: `npm run test:layout` 825 passed, 280 skipped, 0 failed.

## Phase 3 — Wiring (design §2a, §3, §4, §5)

After Feature 011's T2.2 is merged.

- [x] T3.1 **Rows, written red** (design §10c), in
      `test/layout/slideshow-refresh.spec.ts`, on the slideshow fixture
      (Feature 011 T5.1 or Feature 012 T8.1; create it as Feature 011
      T5.1 describes if neither has). Run them against Feature 011's
      merged code with the cap, and record which fail.
      **Done 2026-12-05.** 10 rows, on desktop-1280 and phone-390 (the other three projects
      skip), in `test/layout/slideshow-refresh.spec.ts`. Scenarios "empty" and "capped" (1,050
      photos; the six that play first sort last by id; a 100 s display time so the first photo is
      still up when the refresh lands) were added to `slideshowScenario`, and the fake gained
      `failRowsByIdReads()`. Against Feature 011's `Slideshow.tsx` (the fake's cap in place) all
      10 failed on both projects, each on its own first assertion: nothing changed, no `select=id`
      read (0 of 1); a photo added, the same; the photo on screen taken out, a `select=*` read was
      made (1 of 0); 1,050 photos, one photos read instead of two; rows read failing, no by-id
      read (0 of 1); 120 added, no by-id reads (0 of 3); hidden 90 s, three photos reads while
      hidden (3 of 0); removed while hidden, no refresh on return (the count never read); abandon,
      the read was `select=*` not `select=id`; opened empty, the full read had no `limit=1000`.
      (The 1,050 row's first run failed on my own scenario, a display time that moved the screen
      off the six; fixed in the fixture and re-seen red as above.)
- [x] T3.2 **The refresh** (§2a, §5). One stable callback for the
      interval: skip if in flight or hidden; `refreshStarted`; an
      `AbortController` aborted by a 25 s `setTimeout`, its signal on
      every request; full rows if the screen holds nothing, else ids,
      then rows for the missing ones; `membership` or `refreshed`; the
      event and count reads as today; `finally` clears the timer and
      the mark. A ref mirrors the rotation's ids, written in an effect.
      Absorbs Feature 011 T4.2b item 1: the guard, controller and timer are `refreshRunner.ts`.
      **Verify:** the US-67 and P4 rows pass. In the diff: no dispatch
      in render or an effect body; refs written only in callbacks or
      effects; the advance interval's effect unchanged. Record each.
      **Done 2026-12-05.** `src/lib/slideshow/refreshRunner.ts` (`createRefreshRunner`: the guard,
      a controller per refresh, the abandon `setTimeout`, `dispose`), unit-tested first:
      `refreshRunner.test.ts` 13 of 13 failed on "not implemented", then passed. Mutations seen
      red: the guard removed (`inFlight` not checked) fails 3 (a tick in flight, at 24.9 s, a late
      settle releasing the next refresh's guard); `dispose` not clearing the timer fails 1.
      The US-67 and P4 rows pass on both projects, and Feature 011's seven slideshow rows are
      unchanged and green. In the diff: every dispatch and setState is inside `run`, a callback
      the runner calls, never in render or an effect body; `heldIdsRef` is written only in its
      own effect; the advance interval's effect is untouched; the effect's deps stay
      `[eventId, supabase]`, and its cleanup clears the interval, removes the listener and calls
      `dispose()`. Two behaviours differ slightly from design §2a/§5's wording, both stricter:
      the guard is released when the abandon timer fires, not only when the run settles (a run
      stuck somewhere the signal does not reach cannot hold it), and a refresh whose signal has
      aborted by the time its reads settle dispatches nothing, even a photos answer that did
      arrive (US-69: "change nothing because of it").
- [x] T3.3 **Visibility** (§4). A `visibilitychange` listener calls the
      same refresh when the page becomes visible.
      **Verify:** the US-69 rows pass.
      **Done 2026-12-05.** `visibilitychange` calls the same runner's `tick()` when
      `document.visibilityState` is `"visible"`; the runner's `skip` is the hidden check. The two
      hidden/visible rows pass on desktop-1280 and phone-390 (they used the helper that
      overrides `visibilityState`; no real tab was hidden).
- [x] T3.4 **The page load** (§3): `page.tsx` reads with
      `fetchSlideshowAll`; on failure the screen opens empty, as today.
      **Verify:** lint and build; the P5 row passes.
      **Done 2026-12-05.** `page.tsx` reads with `fetchSlideshowAll` (paged, with a count per
      page); a failed read opens the screen empty. Lint and build clean; the P5 row passes. The
      server page itself has no layout row (it is not a fixture page): the paged read is covered
      by `membership.test.ts`, and the page's wiring only by the build and a read of the diff.

## Phase 4 — Records

- [x] **Amendments, made while writing this feature** (design §12),
      listed so they can be checked: Feature 001 design §6; Feature 008
      design §2b-i, §15e, §15f and §15g, and tasks K5; Feature 011
      requirements "Out of scope", design §1a, §5c and §8a, and tasks
      "Handed on"; Feature 012 tasks T5.4 item 2; `PROJECT.md`
      (Free-tier limits, Realtime, Automated checks).

## Phase 5 — Verify and ship

- [x] T5.1 **Everything green:** `npm run lint`, `npm run build`,
      `npm test`, `npm run test:layout`. Record the counts.
      **Done 2026-12-05.** `npm run lint` clean. `npm run build` passes; its route list has no
      `/fixtures` route. `npm test` 490 passed in 28 files. `npm run test:db` 115 passed, 0
      failed. `npm run test:layout`, all five projects: 845 passed, 310 skipped, 0 failed (the 10
      ✘ lines are `guard.spec.ts`'s expected-failure rows). Seen in a browser only through the
      layout harness (headless Chrome against the fake); nothing was run against the live project.
- [x] T5.2 **Cold review** by the `reviewer` agent of the diff against
      US-67 to US-70 and design §2-§8, briefed with the spec and the
      diff, **not** the implementer's account (`CLAUDE.md`). Ask it to
      re-run the red rows against Feature 011's merged code. Record
      each round here.
      **Round 1, 2026-12-05 (`7b72122..2ae2318`): Go.**
      - No way found to show a removed photo beyond the spec's bound,
        lose photos past 1,000, stop refreshing, double-dispatch, or
        stick, blank or loop.
      - Nine mutations were re-run and caught, and T3.1's rows fail 20
        of 20 against Feature 011's code.
      - Counts match T5.1: `npm test` 490; `test:db` 115;
        `test:layout` 845 passed, 310 skipped.
      - Findings 1-5 are fixed before merging, as T5.2a.
      - Finding 6's records: T1.3 gained its Done line. `PROJECT.md`'s
        "specced, not built" notes are corrected at T5.3. Feature 011
        §8b gains a superseded note.
- [x] T5.2a **Fixes from the cold review, before merging** (planner
      role; design §2c's and §4's new boxes, at the ends of those sections). Test-first, each seen red
      against the current code.
      1. **A row that sees an abandoned refresh dispatch nothing.**
         Deleting `if (signal.aborted) return;` currently leaves all 27
         slideshow rows green. Suggested row: the photos read answers
         with a removal while the events or count read is held past
         25 s. The removed photo is still showing at 56-59 s, and gone
         after the 60 s refresh. It must go red with that line deleted.
      2. **At most 2 by-id chunks (100 ids) per refresh, in parallel.**
         - Unit: `missingIds` / `fetchSlideshowRows` read at most 2
           chunks; 300 missing gives 2 requests, not 6.
         - Row: 300 approved while hidden, return. The first refresh
           makes the ids read plus 2 by-id reads. Removals apply at
           once. The rest join over the next refreshes.
      3. **Going out of view abandons the refresh in flight** (§4's box).
         Row: hide mid-refresh, with the read held. Return, and a fresh
         refresh starts at once and applies a removal made while hidden.
      4. **§2b's stop rule to the letter** (§2c's box): a non-finite
         count, an empty page short of the count, and a non-advancing
         last id each fail the read; the walk has a bounded page count.
         Unit cases, one per rule.
      5. **The `membership` ≡ `refreshed`-of-snapshot equivalence on
         every `refreshed` case** (§10a). Make it table-driven over the
         existing `refreshed` cases, including the 300-photo bulk case,
         remove-then-put-back during a refresh, and two
         `refreshStarted`s before one answer. Test-only.
      Then re-run T5.1 in full and update its counts.
      **Done 2026-12-05.** Each seen red against the code before the fix.
      1. Row "an abandoned refresh applies nothing" (events read held, photos
         answer a removal of photo 30): green as written, and red with
         `if (signal.aborted) return;` deleted (photo 30 gone at 56, expected
         up), on both projects. Needed `Net.holdEventReads()`.
      2. Units: 300 missing ids made 6 requests (2 expected), and the 120-id case
         read 50, 50, 20. Rows: the 300-while-hidden row got 6 by-id reads in the
         first refresh (2 expected), and the 120 row 3. Both rows were seen red by
         running them with the old `membership.ts`.
      3. `runner.abandon()` units (3) failed on "not a function"; the row (hang the
         refresh at 30 s, hide, remove, show) saw 1 photos read, not 2, on both
         projects, then passes.
      4. Units, one per rule: non-finite count (NaN, Infinity, a string), an empty
         page short of the count, a repeated page, and the page bound (a stub that
         never stops: 3 pages for count 5 at 2 a page). All failed before.
      5. Table-driven, 20 start/pre/answer entries, each also under a pending
         request: the 300-photo bulk, remove-then-put-back, two `refreshStarted`s
         and the §4c cases. All passed at once (test-only, as specified).
      **Two things the spec left, decided here:** (a) the page bound uses the size the
      first page actually came back at, because with a service cap of 300 the nominal
      page of 1,000 would bound 1,050 members to 3 pages, and design §10a requires
      four; (b) my T3.1 row and `fetchSlideshowRows` case "120 added: 50, 50, 20 in one
      refresh" contradict item 2 and design §6/§10c's table (not yet amended). I
      changed both to 50 and 50 in the first refresh and the 20 at the next: no
      assertion loosened, but the spec's tables should say so.
      **Counts:** lint clean; build with no `/fixtures` route; `npm test` 510 passed
      in 28 files; `test:db` 115; `test:layout` all five projects 851 passed, 319
      skipped, 0 failed (one run showed `approver-panel` desktop-1024 "says what a
      link does" failed once under load; it passed 3 of 3 alone and in the re-run).
      **Round 2, 2026-12-05 (`2ae2318..a9869f0`): Go.**
      - Every round-1 fix is caught when undone:
        - the abort-guard row goes red on both projects;
        - lifting the chunk cap turns the 300 and 120 rows red;
        - removing the abandon on hidden gives 1 read instead of 2.
      - A scratch stress test of 108 healthy walks (caps 1-5,000, sizes
        0-3,000, joins and leaves mid-walk) all completed.
      - The page-bound and "120: 100 then 20" decisions are forced by the
        spec, not loosenings.
      - Counts: lint clean; build with no `/fixtures` route; `npm test`
        510; `test:layout` 851 passed, 319 skipped, 0 failed.
      - The requirements now state the 100-per-refresh bound (US-68's
        amendment). Nits are in T5.5.
- [x] T5.3 **Deploy.** Push to `main`; confirm a Production deployment
      reached a terminal state and the live site serves it (`PROJECT.md`,
      deploy order). No migration. Record the live commit. Target:
      **2027-01-15**.
      *At deploy (added 2026-12-05):* correct `PROJECT.md`'s notes calling
      this feature "specced, not built": the Realtime/poll paragraph, the
      egress row, and the rows-per-response row.
      **Live 2026-12-05 as `a9869f0`, about six weeks ahead of target.**
      - `main` was fast-forwarded from `46766cb`, and the Production
        deployment reached `success`.
      - The site answers 200, and `/fixtures/slideshow` is a 404 in
        production.
      - `PROJECT.md`'s three notes are corrected. Its fake note (shared
        with Features 013 and 015) now says the row cap is built.
- [x] T5.4 **The live observation** (P6; design §10d). If this is live
      before Feature 011 T4.3's sitting, note in that sitting's record
      that step 2's signed-out removal went through this refresh, and
      the seconds it took. Otherwise ask the coordinator to have D6
      note it at the dry run. Then tick Feature 008's K5.

      **Observed 2026-12-06 (Feature 011 T4.3, steps A2 and A6).**
      - **Signed-out screen** (a private window, live
        `realtime.subscription` role `anon`): a photo taken off the TV
        left at its next refresh, "the full 30 seconds" at most. That is
        this feature's ids-only refresh delivering the removal within one
        interval, as US-67 requires.
      - **The signed-in TV** removed it at once, over realtime.
      - Feature 008 K5 is ticked by this record.
- [x] T5.5 **Nits from round 2** (none blocks; carry them in the next
      push that touches these files).
      1. **The NaN-count unit case doesn't isolate its rule.** Deleting
         `|| !Number.isFinite(count)` leaves every case green, because the
         empty-page rule fails NaN one page later. Without the check, a
         NaN count disables the page bound (51 requests against a stub
         that never empties). Assert the request count in that case.
      2. **A stale comment.** `membership.ts`'s doc comment still says an
         empty page ends the walk.

      **Done 2026-12-06.** Item 1: the bad-count case now asserts one
      request per read, and a new case runs a stub that never empties with
      a NaN count and asserts one request. Seen red with
      `|| !Number.isFinite(count)` deleted (2 requests; 61 against the
      stub, where the stub's own cut-off ends it), green restored. Item 2:
      the comment now says an empty page ends the walk only when the count
      is 0, and fails it otherwise.

## Handed on, not done here

- **A checksum for a nearly free quiet refresh**, if S1's meter
  readings (Feature 008 T7.4) show the refresh matters (design §2e).
- **Timeouts on the event page's reads** (design §5).
- **Re-minting signed image addresses from the rotation's own rows**,
  for the private-bucket change (Feature 008 W6; design §8).
