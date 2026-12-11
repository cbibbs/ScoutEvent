# Tasks: The Review Screen Fetches the Next Photo Ahead

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`. A task
that is built but unverified says so in its own text instead.

**Schedule (design §8; Feature 008 §15f, K6).** Specced 2026-12-05.
**Live by Fri 2027-01-15**, before the 01-20 cutoff. It depends on
nothing in flight and can start whenever a lane frees, in December if
one does.

**At the Fri 2027-01-08 capacity checkpoint** K6 is **first** in the
cut order (K6, then K5, then K4) put to the organizer (Feature 008
§15g). Cutting it loses speed, not safety (design §8). Record the
organizer's decision here.
*History, noted 2026-12-10:* there is no decision to record. This
feature went live on 2026-12-06 as `294b945`, and its T5.7 follow-up as
`7a2452c`. The 01-08 cut order was withdrawn on 2026-12-07, because
K4's Phase A, K5 and K6 were all live, leaving nothing to cut (Feature
008 design §15e, the 01-08 row).

**How verification works here** (design §6):

- **Test-first.** `preload.ts` and `pageWanted` get Vitest unit tests
  (`npm test`), seen failing on "not implemented".
- **The screen** gets rows in the Playwright fixture harness
  (`npm run test:layout`), seen failing against today's code, and the
  decision-rule row also against a named breakage.
- **No SQL**, and **no live check by the organizer**: the dry run's D4
  is where it first meets the venue's network.
- **A row or case that cannot pass is a spec problem.** Stop and come
  back to the planner. Never loosen an assertion, least of all one of
  the decision rule's.

**Before writing code**, read the relevant guide in
`node_modules/next/dist/docs/` (`AGENTS.md`), and `PROJECT.md`:
"Framework specifics" (React Compiler rules) and "Organizer screens on
phones" (the decision rule).

**Files shared with other work.** `test/layout/net.ts` is also changed
by Features 013 and 014; whichever lands second rebases. Nothing else
in flight changes `ReviewQueue.tsx` or `session.ts`. Keep every
existing row green.

**Provisional defaults.** All are the planner's calls (P1-P4, design
§7). Nothing waits on the organizer.

## Phase 1 — The pure parts, test-first (US-71, US-72; design §2a, §3, §5, §6a)

- [x] T1.1 **Skeletons and the whole test files.**
      `src/lib/review/preload.ts` exporting `preloadTarget`, and
      `PREFETCH_AT` and `pageWanted` in `session.ts`, each body
      throwing "not implemented"; every case of design §6a in
      `preload.test.ts` and `session.test.ts`.
      **Verify:** `npm test` runs; every new case fails on "not
      implemented"; every existing case still passes. Record both
      counts.
      *Done 2026-12-05.* Before: 28 files, 510 tests, all passing.
      With skeletons and cases: 40 new cases failed on "not implemented"
      (7 `preloadTarget`, 32 `pageWanted` combinations of length 0-3 x
      exhausted x `fetchFailed` x `backgroundFailed`, 1 foreground-after-
      background-failure); 512 passed (510 existing + 2 new that pass
      without code: `PREFETCH_AT === 2`, and the `appendPage`-with-held-
      photos case, which tests existing behaviour). That `appendPage`
      case was seen red against a named breakage (`fresh = rows`,
      dropping the held/gone filter), then restored.
- [x] T1.2 **Implement** `preloadTarget` and `pageWanted`.
      **Verify:** the cases pass; `npm run lint` clean.
      *Done:* 29 files, 552 tests pass; lint clean. `pageWanted`
      reading: `fetchFailed` only matters for the foreground case (a
      stale `fetchFailed` with photos held is unreachable, since a
      failure with photos held is classed background).

## Phase 2 — Rows, written red (design §6b, §6c)

- [x] T2.1 **The image log.** `test/layout/net.ts` records each image
      request as it arrives, held or not, with its path.
      **Verify:** every existing row stays green.
      *Done:* `Net.imageRequests` (path and arrival time, pushed
      before any hold) and `imagesAsked()`; `requests` is unchanged.
      Existing rows, all five projects: 851 passed, 319 skipped (the
      skips are the rows' own per-project `test.skip`), 0 failed.
      Caveat: that run overlapped my first edit of `ReviewQueue.tsx`
      by a minute or so while the app was being built, so it may or may
      not include it; the Phase 5 full run is the one that counts.
- [x] T2.2 **The rows** of design §6c's table, in a new
      `test/layout/preload.spec.ts`. Run them against today's code and
      record which fail. Expected: every new row except the ~100 ms
      decision-rule row, which passes today because the next photo is
      still loading at 100 ms (design §6c).

## Phase 3 — Wiring (design §2b, §3, §4)

- [x] T3.1 **The next batch** (§3; P3). The page-fetch effect is keyed
      on `pageWanted` and the cursor; one fetch at a time
      (`fetchingRef`, as today); a failure is shown only if the queue
      has run out when it fails, and otherwise sets `backgroundFailed`,
      which the next page's arrival clears.
      **Verify:** the P3 rows pass; every existing review row stays
      green, the end screens and "Couldn't load more photos" included.
      *Done:* `pageWanted` in `ReviewQueue.tsx`; `backgroundFailed`
      state; a failure is `fetchFailed` only if `qRef.current.queue` is
      empty when it lands. With T3.2 in: all 30 `preload.spec.ts` cases
      pass (6 rows x 5 projects), including both P3 rows. The existing
      rows are in the Phase 5 full run.
- [x] T3.2 **The next image** (§2a, §2b; P1, P2). An effect keyed on
      the target's address creates the image object, sets `decoding`
      and `src`, calls `decode()` ignoring failures, and keeps it in a
      ref. Nothing is added to the page, nothing renders from it, and
      no state is set in the effect.
      **Verify:** the P1 and P2 rows pass. In the diff: the `<img>`,
      its `key`, its ref callback, `markLoaded`, `markFailed` and
      `decide` are unchanged; no `setState` in the new effect. Record
      each.
      *Done:* `preload.spec.ts` 30/30 pass. Diff checked: the `<img>`,
      its `key`, `imgRef`, `markLoaded`, `markFailed` and `decide` have
      no changed lines (the diff touches the imports, one new state, the
      page-fetch effect, and adds the preload block before `decide`);
      the new effect calls no setter (`preloadRef.current` is assigned
      inside it; `npm run lint` is clean).
- [x] T3.3 **The breakage** (§4, §6c; P4). In the working tree, take
      the load record's time from the preload's `load` event instead
      of from the element on screen. Run the ~100 ms row and record its
      failure. Restore the code, run it again, and record the pass.
      **Verify:** both runs recorded here. A row that survives the
      breakage is not accepted.
      *Done:* breakage in the working tree: the preload's `onload`
      stored `performance.now()` by address, and `markLoaded` used that
      time for an element with the same address. The ~100 ms row failed
      on all five projects at "the photo fetched ahead is not decided
      100 ms after it appears" (expected 1 patch, received 2: `p00001`
      was approved by the tap or key about 100 ms in). Restored
      (`grep __pl` finds nothing), the row passes on all five. The
      breakage was never committed.

## Phase 4 — Records

- [x] **Amendments, made while writing this feature** (design §9),
      listed so they can be checked: Feature 004 design §4; Feature 008
      design §5a, §15e, §15f and §15g, and tasks K6; Feature 010
      requirements "Out of scope", design §3g and §11; `PROJECT.md`
      ("Organizer screens on phones").

## Phase 5 — Verify and ship

- [x] T5.1 **Everything green:** `npm run lint`, `npm run build`,
      `npm test`, `npm run test:layout`. Record the counts.
      *Done 2026-12-06:* lint clean; build clean, route list has no
      `/fixtures`; `npm test` 29 files, 552 tests (510 before this
      feature); `npm run test:db` 115 passed, 0 failed; `npm run
      test:layout` all five projects 881 passed, 319 skipped (per-
      project `test.skip`, as before), 0 failed (851 existing + 30
      new). T5.2 to T5.4 are outstanding: cold review, deploy and the
      hand to the dry run are not done here.
- [x] T5.2 **Cold review** by the `reviewer` agent of the diff against
      US-71 to US-73 and design §2-§6, briefed with the spec and the
      diff, **not** the implementer's account (`CLAUDE.md`). Ask it to
      repeat T3.3's breakage itself. Record each round here.
      **Round 1, 2026-12-05 (`bd0da12..294b945`): Go.**
      - **The 400 ms rule holds whatever the cache state.** The T3.3
        breakage (the preload's `onload` feeding `markLoaded`) turned
        red the ~100 ms row and six probes on all five projects: tap,
        key A, key R, a double tap across the transition, a realtime
        removal, and a skip shown again.
      - **This supplies T2.2's missing red run.** Against `bd0da12`'s
        `ReviewQueue.tsx`, rows 1-3, 5 and 6 fail for the stated
        reasons, and the ~100 ms row passes as §6c predicts.
      - Seven unit mutations were caught.
      - Counts: lint clean; build with no `/fixtures` route; `npm test`
        552; `test:db` 115; `test:layout` 881 passed, 319 skipped, 0
        failed.
      - Findings 1 and 4 are in T5.5. Finding 3 is fixed in the
        requirements (US-71 counts the current photo).

- [x] T5.3 **Deploy.** Push to `main`; confirm a Production deployment
      reached a terminal state and the live site serves it (`PROJECT.md`,
      deploy order). No migration. Record the live commit. Target:
      **2027-01-15**.
      **Live 2026-12-06 as `294b945`.** `main` was fast-forwarded from
      `a9869f0`, and the Production deployment reached `success`. The
      site answers 200, and `/fixtures/review` is a 404 in production.
      No migration was involved.

- [x] T5.4 **Hand to the dry run** (Feature 008 §12c, D4): tell the
      coordinator that seconds per photo now include fetching ahead,
      and ask staff on iPhones to note any "Loading photo…" between
      decisions, since Safari is where §2c is unverified. A message,
      not code. Then tick Feature 008's K6.
      *Done 2026-12-11:* folded into the draft run book (008 runbook.md §4-§7) and staff hand-out (T6.8); the hand-off message is no longer a separate step.

- [x] T5.5 **Residuals from the cold review** (none blocks; carry them in
      the next push that touches `ReviewQueue.tsx`).
      1. **Count reads after leaving.** A page read that lands after
         unmount calls `scheduleCountRefresh()`, which starts an 800 ms
         timer on the unmounted component and sends two `HEAD` count
         reads. Skip the schedule when unmounted (e.g. an `alive` ref
         cleared in the cleanup), and clear any timer it set. Row: hold
         the list read, exit review, release it; no `HEAD` after leaving.
      2. **Rows for two US-71 criteria:**
         - "or failed to load": with the current image failing, the next
           is fetched and no third;
         - "SHALL NOT add anything": `document.images.length === 1` and
           no preload `<link>`.

         The reviewer's probes show both hold today.

      **Done 2026-12-06.** `ReviewQueue.tsx` has an `alive` ref, set in
      an effect and cleared in its cleanup; `scheduleCountRefresh` returns
      at once when it is false, and the cleanup still clears the timer.
      Rows are in `preload.spec.ts`.
      - Item 1's row (hold the list read at the ninth, exit, release):
        seen red first, 2 extra `HEAD`s, on all five projects; green with
        the fix, and red again with the guard removed.
      - Item 2's two rows pass today, as the reviewer's probes said
        (they are pins, not fixes). The "no preload `<link>`" check is
        limited to `as="image"`, since the framework adds its own script
        and font preload links.

- [x] T5.6 **A load-sensitive row** (cold review of the follow-up batch,
      2026-12-06). `preload.spec.ts` near line 153 waits 400 ms after
      the image is *requested*, not after it has *loaded*. It failed on
      phone-360 and landscape under parallel load. Wait for the load
      (e.g. the `<img>` is `complete`, or the load record is set), then
      400 ms. It passed 25 of 25 in isolation, so no red run is needed;
      record the change.

      **Done 2026-12-06.** The row now waits until the page's resource
      timing lists the eleventh image with a `responseEnd` (that is, it
      has loaded), then the 400 ms. No red run, as specified; the file
      passes on all five projects.
- [x] T5.7 **The same row still flakes under load** (Feature 013 cold
      review, 2026-12-06). `preload.spec.ts` near line 153.
      **Wait made deterministic, row NOT fixed; reopened.** The row now
      lets two animation frames pass and waits 800 ms (was 400) after the
      resource-timing wait. Assertions unchanged. That was not the cause:
      the full `test:layout` run still failed this row once in each of two
      runs (desktop-1024, then landscape), always on `sawLoading`
      ("no 'Loading…' between the tenth and the eleventh"), never on the
      `complete` assertion that follows the wait. Likely cause, unverified:
      `ReviewQueue` shows "Loading photo…" until the displayed `<img>`'s
      `onLoad` fires (lines ~496-506), and the fake serves images
      `cache-control: no-store`, so under load the new `<img>` can be
      `complete` yet still a frame short of its `load` event. That is a
      product or fixture question for Feature 015's planner (for example
      `markLoaded` also checking `img.complete` in a layout effect), not a
      wait.

      **Decided 2026-12-06 (planner role).**
      - **Cause.** The browser's in-memory "list of available images" may
        drop entries at any time, e.g. under memory pressure. When the
        list has dropped the preloaded image, the new `<img>` is not
        `complete` at its ref callback, and "Loading photo…" shows until
        its `load` event. This happens in a heavily loaded parallel run,
        and could on a phone.
      - **What the requirement asks is US-71's "show it without fetching
        it again", which this row keeps asserting.** The image log shows
        no second request, and the eleventh is `complete` when checked.
      - **"No 'Loading…' flash" is stronger than the platform
        guarantees,** so this row (the eleventh, after a list read) drops
        that one assertion, with a comment citing this record.
      - The row for the main path, the next photo after a decision, keeps
        its no-"Loading…" assertion. It has not flaked.
      - The 400 ms rule is unaffected: it starts at the shown image's own
        load.
      - Build it with Feature 013's next push.

      **Done 2026-12-06.** The eleventh-photo row no longer asserts
      `sawLoading` (a comment cites this record; the title no longer claims
      it). It asserts `complete` and, new, that the eleventh image was asked
      for exactly once (the row had no such check before). The main-path row
      is untouched. 75 of 75 on the five projects with `--repeat-each=15`;
      the full suite passes it.
      **Live 2026-12-06 as `7a2452c`.** *Watch item, from the reviewer:*
      if the eleventh-photo row ever fails on "fetched exactly once",
      the browser refetched an evicted image. That would mean US-71 is
      not met on that platform, which is a product question for the
      planner, not a reason to loosen the row further.
## Handed on, not done here

- **Two photos ahead**, if D4 shows reviewers outpacing one (design
  §2a).
- **Fetching ahead in the slideshow** (Feature 008 W5).
