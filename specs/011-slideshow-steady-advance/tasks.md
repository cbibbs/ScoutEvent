# Tasks: Slideshow Steady Advance

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`; a task
that is built but unverified says so in its own text instead.

**Schedule (design §11; Feature 008 §15f, C26).** Specced 2026-12-01.
P1-P3 answered by Fri 12-04. Live by **Fri 2027-01-15** (target),
cutoff Wed 01-20, and in any case **before the staff weekend**, whatever
Q8 decides. Most likely built 01-04 to 01-15; start by Fri 01-08. It
can start earlier if a lane frees: nothing else in flight touches
`Slideshow.tsx`. **K5 (bounded refresh) must come after this**, not
before (design §5c).
*Amended 2026-12-03 (Feature 012 §4i):* **start on Mon 01-04 rather
than by 01-08.** Feature 012's TV reporter (C25's Merge B) follows T2.2
and changes the same file. If this is not merged by **Mon 01-11**,
Feature 012 builds the reporter on today's `Slideshow.tsx`, and this
change rebases onto it.
*History, noted 2026-12-10:* the January dates above did not happen.
This feature went live on 2026-12-05 (`3b7c43c`), passed the owner's
check on 2026-12-06 (T4.3), and its follow-ups went live as `e499c73`
the same day. The 01-11 fallback became moot on 12-07 (Feature 008
design §15e).

**How verification works here.** Phase 1 is test-first: the reducer's
tests are written before its behaviour and seen failing, as Feature 009
Phase 1 did for `src/lib/review/`. They run under `npm test`, need no
sign-in and never touch the network. Phase 2's wiring is checked by
lint, build and a cold review, then once on the live project (T4.3,
P3). The browser check (T5.1) follows when Feature 010's harness
exists.

**Before writing code**, read the relevant guide in
`node_modules/next/dist/docs/` (`AGENTS.md`) and `PROJECT.md`'s
framework specifics (React Compiler rules).

**Provisional defaults.** Tasks that implement one name it (P1-P3,
design §10). Only **P1** blocks code: if T0.1 overturns it, the spec
changes before T1.1.

## Phase 0 — Before code

- [x] T0.1 **Put design §10's three questions to the organizer** (P1-P3)
      and record each answer, with the date, in §10's Status column.
      **Done 2026-12-01:** P1 and P2 were confirmed as recommended. P3 was
      adopted to match Feature 010's confirmed P15. Neither "if
      overturned" branch below applies.
      Then each requirements.md criterion naming a default in brackets
      is left as decided or rewritten.
      **If P1 is overturned:** make design §3c the rule in §3a, specify
      its state in §8a and its cases in §9a, rewrite US-52, make the
      extra amendments design §12 lists for that case, all before T1.1.
      T6.1 below then runs straight after T1.6, before Phase 2.
      **If P2 is declined**, change US-51's P2 criterion, design §4b and
      the T6.4 line in Feature 008's tasks to say the TV may take up to
      30 s. **If P3 is
      declined**, T4.3 shrinks to deploying, and design §1c stays
      inferred until the dry run (Feature 008 §12c, D6).
      Not code.

## Phase 1 — The rotation, test-first (US-50 to US-53; design §2-§8a, §9a)

- [x] T1.1 **Skeleton and the whole test file.** Create
      `src/lib/slideshow/rotation.ts` exporting design §8a's types and
      functions, every body throwing "not implemented", and
      `src/lib/slideshow/rotation.test.ts` with **every case in design
      §9a**, the seeded property test included. Fixture rows are
      made-up ids and timestamps; no photographs.
      **Verify:** `npm test` runs; every new case fails, and fails on
      "not implemented", not on a type or import error; every existing
      test still passes. Record both counts here.
      **Done 2026-12-05.** `rotation.ts` (types, every body throwing "not implemented") and `rotation.test.ts` with all of §9a: 67 new cases, one `describe` per bullet of §9a, the seeded property test included. Seen failing: `npm test` was 67 failed | 308 passed (375); all 67 failed with "not implemented" (63 detail blocks plus 4 `it.each` rows folded into them by the reporter; zero type, import or assertion errors); `tsc --noEmit` and lint clean; the 308 existing tests passed.
- [x] T1.2 **`comparePlayingOrder` and `actionFromChange`** (design §2,
      §8a). Normalise before parsing (space to `T`, `±HH` to `±HH:00`,
      fraction cut to three digits); an unparseable value sorts last;
      ties by id.
      **Verify:** the playing-order and `actionFromChange` cases in
      `npm test` pass.
      **Done 2026-12-05.** Implemented `comparePlayingOrder` and `actionFromChange` alone first: the run went from 67 to 51 failed (16 of the 17 order and `actionFromChange` cases passed; the 17th needs `initRotation`).
- [x] T1.3 **`initRotation`, `advance`, `currentPhoto`** (design §2, §6,
      §8a). `advance` returns **the same state object** when there is
      nothing to change (empty; one photo), so React does not re-render.
      **Verify:** the advance cases pass, including the identity checks
      (`toBe`, not `toEqual`).
      **Done 2026-12-05.** `initRotation`, `advance`, `currentPhoto`, with the rest of the reducer (T1.4, T1.5 were written in the same sitting, so the cases for the three were seen going green together, not one task at a time). Identity cases use `toBe`.
- [x] T1.4 **`upsert` and `remove`** (design §3a, §4a, §5a, §6, §8a):
      insertion at the photo's place; the cut to the next photo after
      the departed one's place; `fresh` set by a cut and by a first
      photo into an empty screen, and by nothing else.
      **Verify:** the join, another-leaves, current-leaves and bulk
      cases pass for the live-update path.
      **Done 2026-12-05.** `upsert`, `remove` (join, another-leaves, current-leaves, bulk cases green).
- [x] T1.5 **`refreshStarted` and `refreshed`** (design §4c, §5b, §8a),
      with live changes since the request winning for their ids, and
      the bulk-removal equivalence with T1.4's path.
      **Verify:** the refresh, update, bulk and no-resurrection cases
      pass.
      **Done 2026-12-05.** `refreshStarted`, `refreshed` (refresh, update, bulk, no-resurrection cases green). Mutation check, then restored: dropping the `removed` filter in `refreshed` fails 5 cases including the property test ("#77 refreshed resurrected p00020"); dropping the `fresh` absorb in `advance` fails 4.
- [x] T1.6 **The property holds** (US-53, second criterion; design
      §9a): the seeded run of at least 2,000 actions passes.
      **Verify:** `npm test` all green and `npm run lint` clean. Record
      the seed, the number of actions and the total test count.
      **Done 2026-12-05.** Seed **20261201**, **2,500** actions over a pool of 30 ids (each of the five action types exercised more than 50 times, asserted). `npm test`: 375 passed (375); `npm run lint` clean.

## Phase 2 — Wiring (design §8b)

- [x] T2.1 **`Slideshow.tsx` uses the reducer.** Replace `photos` and
      `tick` with `useReducer(rotationReducer, initialPhotos,
      initRotation)`; render `currentPhoto(rotation)` with
      `<img key={current.id}>` kept; the auto-advance interval
      dispatches `advance` in place of `setTick` and keeps its
      upload-window re-check unchanged (Feature 005 §2); the photos
      channel dispatches `actionFromChange(payload, eventId)` when not
      null. Rewrite the comments that describe `tick` and appending.
      **Verify:** `npm run lint` (React Compiler rules) and
      `npm run build` pass, and `npm test` stays green. In the diff:
      no `tick`, no `% photos.length`, no `setPhotos`; the interval
      effect's dependencies are `intervalSeconds` (and at most the
      stable `dispatch`); the event-row channel and the QR are
      untouched. Record each.
      **Done 2026-12-05.** `npm run lint` clean (React Compiler rules), `npm run build` passes, `npm test` 375 green. In the diff: no `tick`/`setTick`, no `% photos.length`, no `setPhotos` (the word "tick" remains only in comments about the interval); the advance effect's dependencies are `[intervalSeconds]` alone; the photos channel's are unchanged `[eventId, supabase]`; the event-row channel and the QR are untouched; `<img key={current.id}>` kept; the interval's upload-window re-check is unchanged. Not seen in a browser by this task (T5.1 does).
- [x] T2.2 **The refresh goes through the reducer** (design §4c, §8b).
      A ref marks a refresh in flight; the interval callback returns at
      once while it is set; otherwise it sets it, dispatches
      `refreshStarted`, and clears it in a `finally`. A photos answer
      with data dispatches `refreshed`. The event and count halves are
      unchanged.
      **Verify:** lint and build pass; in the diff, the ref is written
      only inside callbacks, and a failed photos query dispatches
      nothing. Record each.

      **Done 2026-12-05.** Lint and build pass. In the diff: `refreshInFlightRef` is written only inside the interval callback (set before `refreshStarted`, cleared in a `finally`); the callback returns at once while it is set; `refreshed` is dispatched only inside `if (freshPhotos)`, so a failed photos query dispatches nothing; the event and count halves are unchanged. Exercised in a browser by T5.1.
## Phase 3 — Records

- [x] **Amendments, made while writing this feature** (design §12),
      listed so they can be checked rather than as work outstanding:
      Feature 001 requirements US-5 and design §6; Feature 002
      requirements US-9; Feature 008 requirements US-28, design §2b-i,
      §7, §12c, §15e, §15f and §15g, and tasks T6.4 and the build-items
      list; Feature 010 design §6; `PROJECT.md`, Realtime.
- [x] T3.1 **Settle design §1c from T4.3's observation.** If the
      signed-in TV dropped a pulled photo at once and the signed-out
      phone within ~30 s, replace "inferred" with "observed" and the
      date in design §1c and in `PROJECT.md`'s Realtime bullet. If not,
      correct §1c's table, the `PROJECT.md` bullet, the Feature 010 §6
      amendment and the Feature 002 US-9 note to what was seen, and
      re-check P2. Not code.
      **Done 2026-12-10 (planner role).** The first branch's condition
      held: A6's second run had the signed-in TV drop the photo within a
      second or two, and the signed-out screen dropped it at its next
      refresh (T4.3; Feature 014 T5.4). Recorded as "observed
      2026-12-06" in design §1c (a box under the table) and §4b,
      requirements US-51, and `PROJECT.md`'s Realtime bullet. The same
      note went into Feature 002 US-9, Feature 010 design §6 and Feature
      001 design §6, which also said "not yet observed". **Not
      observed:** the Deleted column. A5's deletion passed within ~30 s,
      but which path delivered it was not recorded, so that column stays
      inferred. P2 needs no change.

## Phase 4 — Verify and ship

- [x] T4.1 **Everything green:** `npm run lint`, `npm run build`,
      `npm test`. Record the counts. A case that cannot pass is a spec
      problem: stop and fix the spec, do not loosen the assertion.
      **Done 2026-12-05**, after T5.1's rows were added (counts are the final ones). `npm run lint` clean. `npm run build` passes; its route list has no `/fixtures` route. `npm test` 376 passed in 21 files (308 before this feature, +68). `npm run test:db` 115 passed, 0 failed. `npm run test:layout`, all five projects: **579 passed, 261 skipped, 0 failed** (re-run after T4.2a, which added row 7; the 578/257 above were before it) (before T5.1's rows: 572 passed, 233 skipped; the six new rows run on desktop-1280 only and skip on the other four projects). The 10 ✘ lines in the list reporter are `guard.spec.ts`'s two expected-failure rows per project, which count as passed.
- [x] T4.2 **Cold review**, by the `reviewer` agent, of the diff against
      this spec, briefed with the spec and the diff and **not** the
      implementer's account (`CLAUDE.md`). Record each round's findings
      and fixes here.
      *Ticked 2026-12-10 (spec housekeeping). Its condition was met on
      2026-12-05: two rounds recorded below, both Go, round 1's findings
      fixed in T4.2a, and round 2's residuals carried in T4.2b (done).
      The box had been left open by oversight.*
      **Round 1, 2026-12-05 (`a920500..17c0b0c`): Go.**
      - No defect in the reducer or the wiring. Every mutation tried was
        caught. Rows 1-5 fail against the old `Slideshow.tsx` exactly as
        recorded, and row 6 fails under its named breakage.
      - Counts: lint clean; build with no `/fixtures` route; `npm test`
        375; `test:db` 115; `test:layout` 578 passed, 257 skipped, 0
        failed.
      - Findings 1-3 are fixed before merging, as T4.2a.
      - Finding 4 is a record gap: the "last photo wraps" reading of §8a
        was pinned by a unit case in `d0c7ecf` before the spec said so.
        It was raised in the implementer's report and clarified in §8a
        (`17c0b0c`). It is consistent with US-50 and US-51, so nothing
        on screen changes.
- [x] T4.2a **Fixes from T4.2 round 1, before merging** (planner role,
      2026-12-05).
      1. **The rows' timing assumption is checked, not assumed.**
         `slideshow.spec.ts` pauses the clock after hydration, so rows
         1, 3 and 4 assume less than 1 s passed between mount and the
         pause.
         - The review forced a gap of about 1.4 s. Row 4 then passed
           against the old component, and row 3 passed with the
           resurrection bug (the `removed` filter dropped from
           `refreshed`).
         - After each row's opening `runFor`, assert the phase the row
           depends on, e.g. that no photo read has happened yet. A slow
           start then fails loudly instead of passing.
         - Also make `pauseAt(now + 50)` unable to throw "Cannot
           fast-forward to the past", e.g. with a wider margin, or a
           time read in the same `evaluate`.
         - Re-run the review's forced-gap experiment: rows 3 and 4 must
           now fail, not pass, under it.
      2. **A refresh unanswered for 25 s is abandoned** (design §4b's
         box).
         - Add `REFRESH_ABANDON_MS = 25_000` and an `AbortController`
           per refresh, aborted by a `setTimeout`, with `.abortSignal()`
           on all three of the refresh's requests (the photos read, the
           event read and the count).
         - An abort dispatches nothing, and the `finally` clears the
           in-flight mark and the timer.
         - Row, written red against the current code: a signed-out
           screen, its photos read held and never answered. After 25 s,
           the next tick starts a second refresh, which delivers a
           removal, and the removed photo leaves.
         - The current code makes only one read, and the photo stays.
      3. **The property test reaches an empty screen.** Add a seeded
         variant with a small pool (e.g. 5 ids, 2 initial) that passes
         through the empty state at least 10 times per run, asserted.
         - It must cover a first photo arriving on an empty screen by
           `upsert` and by `refreshed`, a refresh emptying the screen,
           and the last photo leaving.
         - Correct the comment claiming "Occasionally the whole answer is
           empty".
      Then re-run T4.1 in full and update its counts.
      **Done 2026-12-05.**
      1. `slideshow.spec.ts`: rows 1, 3 and 4 now call `noRefreshYet` after their opening `runFor` (waits 300 ms, asserts no photos read has happened, with a message naming the cause), and the pause is `pauseAt(now + 250)`, read in the same step as the time. **Forced-gap experiment** (a `waitForTimeout(1400)` before the pause, scratch edit, restored): against the new component rows 1, 3 and 4 now **fail** (as does row 2, on timing); against the pre-C26 component rows 1-5 fail. Before, with the same gap, row 4 passed on the old component and row 3 passed with the resurrection bug, per the review.
      2. `REFRESH_ABANDON_MS = 25_000` in `src/components/manage/constants.ts`; in `Slideshow.tsx` an `AbortController` per refresh, aborted by a `setTimeout`, `.abortSignal()` on the photos read, the event read and the count, `clearTimeout` and the in-flight clear in the `finally`; an abort dispatches nothing (the client returns a null answer). New row 7 (signed-out, the first photos read never answered, via a new additive `net.hangNextPhotoReads()`): **seen red first** against the code without the abort (`Expected: >= 2, Received: 1` reads; the removal never arrives). Green now. **Row 5 changed, not loosened by choice:** its old claim, "no second refresh is started while the first waits, still at 61 s", is the exact behaviour the box replaces, and with a 25 s abandon under a 30 s tick no second refresh can be seen starting while the first waits. It became "a slow answer inside 25 s (released at 50 s) is still applied, and the tick at 60 starts a fresh refresh". The one-at-a-time guard itself is now unobservable at this cadence; it stays as a guard against timer drift.
      3. `rotation.test.ts`: the property run is now a function; a small-pool variant (seed 20261205, 5 ids, 2 initial, 15% empty answers). It was **seen failing first** on coverage, not on an invariant: at 2,500 actions only 2 first photos arrived by a refresh (asserted at least 3), so it runs **6,000** actions. Result: the screen emptied 101 times (51 by the last photo leaving by `remove`, 50 by a refresh) and refilled 101 times (88 by `upsert`, 13 by `refreshed`); asserted at least 10 empties and 10 fills and at least 3 of each route. The wrong comment is replaced: with a pool of 30 an empty answer by chance is vanishingly unlikely, so the big run sets the empty-answer chance to 0 and says so.
      **Round 2, 2026-12-05 (`17c0b0c..3b7c43c`): Go.**
      - The forced-gap experiment now fails rows 1, 3 and 4 loudly at
        `noRefreshYet`, against the new code, the old code and the
        resurrection bug.
      - A late answer after an abort is not dispatched. Row 7 goes red
        without the abort.
      - Rows 5 and 7 together pin the abandon between 20 and 30 s.
      - Row 5's change is forced by §4b's box, not a loosening.
      - Counts: lint clean; build with no `/fixtures` route; `npm test`
        376; `test:layout` 579 passed, 261 skipped, 0 failed.
      - **Record corrections:**
        - The time is read and the pause made in two calls, not one.
          If more than 250 ms pass between them, the row fails loudly.
        - Under the forced gap, the new row 5 passes against the old
          component, as it does at normal timing.
        - Row 7 also fails on timing under the gap.
      - Residuals are in T4.2b.
- [x] T4.2b **Residuals from T4.2 round 2** (none blocks; planner role,
      2026-12-05). Carry them in the next push that touches these files:
      the follow-up batch, or Feature 014's build, which reworks the
      refresh.
      1. **The one-at-a-time guard is untested.** Deleting
         `if (refreshInFlightRef.current) return;` leaves every row
         green, because with a 25 s abandon under a 30 s tick nothing
         reaches it.
         - Move the refresh runner (guard, controller, timer, `finally`)
           into a small module, e.g. `src/lib/slideshow/refreshRunner.ts`.
         - Unit-test it with Vitest fake timers and a run function that
           ignores the signal. A tick while one is in flight must start
           nothing.
         - Seen red with the guard removed. Feature 014 T3.2 may absorb
           this.
      2. **The property models live removals but not §4c race 2.** If a
         first photo arriving by `upsert` while a refresh is pending
         were not recorded in `added`, all 68 tests would still pass.
         Add to the property's model: ids upserted since the last
         `refreshStarted` survive its `refreshed`. Seen red under that
         mutation.
      3. **The abandon timer survives unmount.** Clear it, and abort, in
         the effect's cleanup. It is harmless today, because it fires
         once within 25 s.
      **Done 2026-12-05, in Feature 014's build** (branch `claude/event-photo-collection-u4rnhy`).
      - Item 1: `src/lib/slideshow/refreshRunner.ts` and `refreshRunner.test.ts` (13 cases,
        Vitest fake timers, runs that ignore the signal). Seen red with the guard removed: 3
        cases fail (a tick while in flight, a tick at 24.9 s, a late settle releasing the next
        refresh's guard).
      - Item 2: the property models §4c race 2 (ids upserted since `refreshStarted` survive its
        answer), in every run. Seen red under the named mutation (a first photo by `upsert` on
        an empty screen not recorded in `added`): Feature 011's own small-pool run fails, where
        all 68 passed before. Feature 014's new `membership` case and run fail under it too.
      - Item 3: `Slideshow.tsx`'s effect cleanup calls `runner.dispose()`, which aborts the
        refresh in flight and clears the abandon timer. Unit-tested (a case fails if the timer is
        not cleared); not exercised in a browser, as no row unmounts the slideshow.
      - **Item 4's second bullet is changed by the runner:** the abort also releases the guard,
        and a refresh whose signal has aborted dispatches nothing, so a photos answer is no
        longer dispatched up to 25 s late; §4b's "nothing is dispatched" now holds for an
        abandoned refresh whichever read hung.
      4. **Recorded, no change:**
         - The signal covers each fetch, not supabase-js's
           `getAccessToken()` before it. A signed-in TV whose token
           refresh hangs still holds the guard past 25 s; signed-out
           screens have no session.
         - If only the event or count read hangs, the photos answer is
           dispatched when the abort settles the others, up to 25 s
           late. The pending sets cover that interval, so it is safe.
           §4b's "nothing is dispatched" holds only for a hung photos
           read.
- [x] T4.3 **Deploy, then the owner's five-minute check** (P3; design
      §9c). Push to `main`; confirm a Production deployment reached a
      terminal state and the live site serves it (`PROJECT.md`, deploy
      order).
      *Amended 2026-12-03 (design §9c):* "the same sitting as Feature
      010's T5.3" below is stale, because that check ran on 12-02. This
      shares a sitting with **Feature 012's T9.4** instead, which needs
      at least 25 photos in the slideshow, so use an event that meets
      both.
      Then, in the same sitting as Feature 010's T5.3, on an
      event with moderation on and at least six photos in the
      slideshow, interval 5 s:
      - **TV:** the laptop, owner signed in, the TV view opened with
        "Open TV view" from that browser (P2).
      - **Signed-out screen:** a private window on a phone, on the
        event's slideshow URL.
      1. Upload a photo and approve it while watching both screens.
         Neither changes photo at the moment of approval. Note when the
         new photo first appears on the TV.
      2. When a known photo is on both screens, take it off the TV.
         Record the seconds until it left the TV, and until it left the
         phone (expected: at once; within ~30 s). On each, the next
         photo is the one after it in the event page's desktop
         Slideshow order.
      3. The same with Reject on a photo that is on screen.
      4. One minute with no changes: every photo keeps its time, and
         nothing jumps when the refresh lands.
      5. *Optional:* delete a junk photo while it is on the TV.
         Expected: it leaves within ~30 s on both screens (design §1c).
      Record the devices and browsers, each step's result, and which
      path delivered each removal on each screen; then do T3.1. A jump,
      or a pulled photo lingering on the signed-in TV, goes back to the
      spec, not to a quiet fix.
      Target: live by **2027-01-15**, before the staff weekend.
      **Deployed 2026-12-05 as `3b7c43c`.** `main` was fast-forwarded from
      `5a7ab39`. The Production deployment reached `success`, the site
      answers 200, and `/fixtures/slideshow` is a 404 in production. No
      migration was involved. **The owner's check is still to do.**
      Steps 1-5 above can run whenever the organizer has five minutes;
      Feature 012's T9.4 does not need to be in the same sitting now that
      this is live first. The box stays open until then.
      **Owner's check, 2026-12-06** (the organizer, MacBook + Chrome: the
      signed-in TV view and a private window; checklist artifact https://claude.ai/artifact/Se9iun9kxQJ5ApLpRnzPbC,
      steps A1-A5). **All five pass.**
      - Notes: on A2 (take off the TV), "It appeared to leave in the
        normal amount of time. Nothing was expedited". A3 behaved the
        same.
      - At 5 s a photo, "at once" can't be told from "at the end of its
        turn", so **added step A6**: at 30 s a photo, pull one about 3 s
        in. It must leave within a second or two.
      - **This box stays open until A6 passes.** If A6 shows it waiting
        for its turn, or for the refresh, that is a spec matter (realtime
        not reaching the signed-in TV), not a quiet fix.
      **A6, 2026-12-06: FAIL.** At 30 s a photo, a photo taken off the TV
      "stayed up for the full 30 seconds". So the signed-in TV is not
      acting on the realtime removal: it waits for its turn, or for the
      30 s refresh. **This goes back to the spec, per the rule above.**
      Investigation so far (planner role):
      - Since 2026-09, both `photos` and `events` are in
        `supabase_realtime` (`20260913000000_init.sql`,
        `20260921000000_upload_abuse_protection.sql`).
      - `Slideshow.tsx` uses the cookie-backed browser client, so the
        "Open TV view" tab is signed in.
      - The removal's new row is visible to the owner only through
        `can_moderate_event`. That function is fully qualified, and
        granted to `authenticated` and `anon`.
      - A late sign-in would self-heal: the Realtime server re-subscribes
        postgres changes with the new claims on `access_token`
        (`realtime_channel.ex`, read 2026-12-06).
      - **Next: a read-only live check** of `realtime.subscription` while
        the TV tab is open. Does the TV's subscription exist, under which
        role, and does it carry the owner's `sub`? Then decide.
      **A6, second run 2026-12-06 16:21: PASS.** On the signed-in TV
      (opened with "Open TV view"), a photo taken off the TV left within a
      second or two.
      - `realtime.subscription`, read live at 15:28, showed the TV's
        photos and events subscriptions as `authenticated` with the
        owner's `sub`.
      - The first run's 30 s was a **signed-out** slideshow (an `anon`
        pair started at 15:16:35). Such a screen learns of removals only
        at its refresh, by design (§1c).
      - **The owner's check is complete.** Every step, A1-A6, passed.
      - Its two other notes go to T4.5.
- [x] T4.4 **Hand to the dry run** (Feature 008 §12c, D6): ask the
      coordinator to have the TV opened from the owner's signed-in
      browser (P2), and to note any jump when photos are approved and
      how quickly a pulled photo leaves the TV. A message, not code.
      *Done 2026-12-11:* folded into the draft run book (008 runbook.md §4-§7) and staff hand-out (T6.8); the hand-off message is no longer a separate step.

## Phase 5 — Follow-on, not on C26's critical path

- [x] T5.1 **Browser check of the wiring** (design §9b), once Feature
      010 T1.1-T1.2 (the layout harness and its network fake) exist. If
      they exist before T2.1, do this inside this change. A fixture page
      `src/app/fixtures/slideshow/page.fixture.tsx` renders `Slideshow`
      from synthetic rows and images; the fake gains
      `rpc/event_photo_count` and rows the test can change between
      refreshes; time is driven with `page.clock`. Steps: a photo joins,
      another leaves, the same rows return reordered, the current photo
      leaves. Interval and list sizes are chosen so that the pre-C26
      `Slideshow.tsx` (as at `74f011a`) shows a different photo after
      the first refresh.
      **Verify:** the scenario fails against the pre-C26 component and
      passes against the new one under `npm run test:layout`. Record
      both.
      *Amended 2026-12-03 (Feature 012 §4i, its T8.1):* the fixture page
      and the fake's `rpc/event_photo_count` route are shared with
      Feature 012. Whichever change lands first creates them, and the
      other uses them. Feature 012 adds a `?report=1` switch. Its
      realtime fake (Feature 012 T1.1) can also push live changes, so
      the signed-in path that "cannot be seen" in design §9b can be
      driven here if wanted.

      **Done 2026-12-05**, inside this change (the harness and Feature 012's realtime fake already existed). Files: `src/app/fixtures/slideshow/page.fixture.tsx` (the real `Slideshow` on the scenario "steady": six photos, 4 s display time, so ticks fall at 4, 8, ... 28, 32 s either side of the 30 s refresh); `slideshowScenario`/`tvPhoto` in `src/test/layoutFixtures.ts`; an `rpc/event_photo_count` route in `test/layout/net.ts` (the `events` PATCH 400 rule and the silent-by-default realtime fake are untouched); `test/layout/slideshow.spec.ts`. The page does not have Feature 012's `?report=1` switch; that is 012's to add. The clock is paused once the page is hydrated (and, for live rows, both channels joined), then moved only by `page.clock.runFor`. Six rows, desktop-1280 only: (1) a photo joins and another leaves at the refresh: same photo, same element (marked in the DOM), then the new photo comes up last in its pass; (2) live arrivals (an INSERT in the middle, an UPDATE taking a photo off) then a re-sorting refresh: nothing moves; (3) the photo on screen rejected live is cut at once, and a refresh already in flight (held read, answer still containing it) cannot bring it back across a whole pass; (4) signed-out: the removal arrives only by the refresh, cut to the next photo, which gets a full display time; (5) no second refresh starts while one waits; (6) a burst of live arrivals every second does not stall the advance.
      **Seen failing against the pre-C26 component** (`src/components/Slideshow.tsx` from `74f011a`, identical to `a920500`, swapped in and then restored): rows 1-5 fail (row 1: expected Guest 20, received Guest 30; row 2: expected Guest 25, received Guest 30; rows 3 and 4: expected Guest 30, received Guest 40; row 5: a second `photos` read, 2 not 1); row 6 passes there, as it should: it guards a wiring fault the old component did not have. **Row 6 seen failing** by deliberate breakage, then restored: adding `rotation` to the advance effect's dependencies restarts the interval on every live arrival and the screen stays on Guest 10 (expected Guest 40). **Passing against the new component:** all six, and the full `npm run test:layout` is green (T4.1).
      **Two things found while writing it, neither a spec problem:** (a) the realtime fake delivers a DELETE only when its `old_record` carries `event_id`, because the filter is applied to it; a DELETE with just an id, which is all the default replica identity gives, is not delivered, which is design §1c's reading made visible. So row 2 takes a photo off with an UPDATE (what a signed-in screen is told) rather than a DELETE. (b) The `hydrated` helper in `helpers.ts` waits on a button or link, and the slideshow has neither, so the row waits on the `<img>`'s React props instead.
## Conditional — only if T0.1 overturns P1

- [ ] T6.1 **Moot, not to be done** *(marked 2026-12-10)*: this branch
      runs only if T0.1 overturned P1, and P1 was confirmed on
      2026-12-01 (T0.1; design §10). The box stays open because nothing
      was built.
      **Hold, then show ahead of the rotation** (design §3c, as
      amended at T0.1), test-first, after T1.6: a photo that joins is
      not shown before its hold ends; is shown at the first advance
      after; comes up again at its place; a held photo that leaves is
      never shown; a cut from an out-of-order photo continues the walk;
      the property test is extended to the new state.
      **Verify:** `npm test` green, the new cases seen failing first.
      Adds about a day (design §11).

- [x] T4.5 **Two gaps from the organizer's A6 note (2026-12-06; planner
      role).** Decided; build with the A6 fix.
      1. **The interval is live.** "When I changed the time to 30 seconds,
         I had to reload the TV display." The second run confirmed it on
         the signed-in TV too. `intervalSeconds` is a prop read
         once. Hold it in state, and set it from the `events` realtime
         UPDATE and from each refresh's event read. The advance effect
         already depends on it. Row: change the event's interval in the
         fake, push the update, and the next advance uses it.
      2. **The owner's own restore appears on the manage page.** "I added
         a previously rejected photo to the slide show and it didn't show
         on the admin screen until I reloaded."
         - `reconcileSection` never inserts (Feature 004 §3), because an
           insertion can misrepresent a page's bounds. But a photo whose
           sort key lies **within** the held range doesn't misrepresent
           them.
         - Amend Feature 004 §3: a photo that joins a section, live or
           by the person's own action, is inserted when it sorts within
           the held cards. Otherwise only the count changes, and Load more
           reaches it.
         - **Worse than first reported (A6 note, 16:21):** "when I remove
           from the slide show and then add back, on the laptop it
           doesn't show the image back in the slideshow. Even clicking
           the load more doesn't restore it." Keyset Load more reads
           after the last held card. A re-added photo that sorts before
           it is never fetched, so it is lost from the section until a
           reload. The in-range insert fixes exactly this.
         - Rows, red first:
           - remove a held slideshow photo, then add it back. It
             reappears in place, without a reload;
           - the same with the add-back arriving over realtime, i.e. from
             another device;
           - a restore that sorts beyond the held range changes only the
             count, and **Load more then reaches it**;
           - the Library's "Off the TV" view behaves the same in reverse. Nothing
           already shown moves under a finger: insert with the 400 ms
           landing rule for that card.

      **Done 2026-12-06** (not yet reviewed; seen in Playwright's
      Chromium on the layout fixtures only, never on the live TV).
      - **Item 1.** `Slideshow.tsx` holds the interval in state, set from
        the `events` UPDATE and from each refresh's event read (which now
        also selects `slideshow_interval_seconds`); an equal value leaves
        the timer alone. The realtime fake's `pushChange` gains a `table`
        argument (default `"photos"`, so no existing row changes).
        Rows in `slideshow.spec.ts`: "a new display time pushed over the
        events row is used from the next advance" and "... read by the
        refresh ...". **Seen red** on the unchanged component: the
        pushed-update row showed Guest 40 and the refresh row Guest 50,
        where Guest 20 was expected (the old 4 s timer kept ticking).
        Green after. *(Corrected in T4.7: the record first said Guest 50
        for both.)*
      - **Item 2.** `reconcileSection` takes the section's `order` and
        inserts a joining row whose key lies between the first and last
        held card (keys by `comparePlayingOrder`: instants, then id),
        adding 1 to the count; beyond the range, or into an empty
        section, it still changes nothing and the count refresh does the
        rest. The Library passes its sort. `useLeftAt` also records a
        shift when a card joins among the held ones (an append is not
        one), so the inserted card, and every card in that grid, ignore
        clicks for 400 ms; cards before the insertion do not move.
        Feature 004 design §3 carries the amendment.
        Units: `sections.test.ts`, 14 cases; **8 red** on the old
        function (in place ascending and descending, id tie-break,
        instants not text, twice = once, several rows, edges,
        remove-then-add-back), 6 already green (beyond range, empty
        section, replace, remove, non-matching), which guard what must
        not change.
        Layout rows, `rejoin.spec.ts`, desktop only: own remove then
        add back; the add-back over realtime; the inserted card's
        settle gate and no card before it moves; a restore beyond the
        range changes only the count and Load more reaches it; the
        Off-the-TV view in range, and beyond it with Load more. **Seen
        red** with the old `sections.ts`: four failed, own remove then
        add back, the add-back over realtime, the settle row and the
        Off-the-TV in-range row, each with the photo missing from the
        section (the expected list one longer). With the new
        `sections.ts` but the old `PhotoManager.tsx`, two still failed:
        the settle row (a third PATCH: the click went through) and the
        Library row (it reconciled a newest-first list as ascending, so
        the photo read as beyond the range and was not placed). The beyond-range rows pass on the old code, as they
        should: they guard the part that does not change.
      - **Left alone, noted.** A section emptied by taking off every
        card holds no range, so a photo put back then only changes the
        count, and the empty section shows no Load more (it renders only
        with cards). The same applies to Needs review's empty grid by
        its own top-up. Not in the spec's rule; for the planner.
        Keys compare to the millisecond, then by id: two photos within
        the same millisecond but different microseconds could be placed
        by id where the server orders by the microsecond.

- [x] T4.6 **Settled after T4.5's build (planner role, 2026-12-06).**
      Build before the cold review, so that one review covers T4.5,
      Feature 010 T5.7 and this.
      1. **An emptied section loads its first page by itself.** Taking
         every photo off the TV and putting one back leaves the Slideshow
         section with no held range, so nothing is inserted, and an empty
         section renders no Load more. The photo is invisible until a
         reload: the same class of fault as T4.5 item 2.
         - **Rule:** Feature 012 §2's top-up (decision 1, P1), extended to
           the Slideshow and Library sections. While a section holds no
           cards and its count is above 0, load its first page.
         - Use the same in-flight guard, and record failed and empty
           outcomes by count generation. Apply the 400 ms landing rule.
         - Nothing can move under a finger in an empty section.
         - Rows, red first: take every photo off the TV, then put one back
           (own action, and over realtime). The Slideshow section shows
           it without a reload. The same for the Library emptied by its
           filters, then a photo joining.
      2. **The TV wording, everywhere.**
         - "In the slideshow"/"Not in the slideshow" in the
           confirmation's filter words (`library.ts`) become "On the
           TV"/"Off the TV".
           *Reversed 2026-12-11 (Feature 013 §15d, US-68; build
           awaiting the organizer's agreement):* back to "In the
           slideshow"/"Not in the slideshow", to match the renamed
           filter. The heading and counts below are unchanged.
         - The section heading "In the slideshow ·" becomes "On the TV ·".
         - "N in slideshow" and "Showing 1–N of M in slideshow" become
           "N on the TV" and "Showing 1–N of M on the TV".
         - The assertions that quote these strings change with them.
           These are text renames signed off here, as in Feature 010
           T5.7; nothing else in those assertions changes.
      3. **Accepted:**
         - The page-level "Add to slideshow" is renamed "Put back on TV".
         - Keys compare to the millisecond, then by id. Two photos in the
           same millisecond may be placed by id where the server orders
           by microsecond. That is harmless, and the next load corrects
           it.

      **Done 2026-12-06** (Playwright's Chromium on the layout fixtures
      only; not reviewed, not seen on the live site).
      - **Item 1.** `PhotoManager.tsx`: a top-up effect for each of the
        two sections, using `shouldTopUp` (desktop, no cards, count above
        0, no load in flight, no failed or empty outcome at this count
        generation), its own in-flight ref released in an effect keyed on
        an epoch, and a first-page read by `slideshowPage` or
        `libraryPage`. A Library read whose filters changed meanwhile is
        dropped. `useLeftAt` takes a grid going from none to some as a
        shift, so landed cards ignore clicks for 400 ms.
      - **Item 2.** `library.ts` now says "On the TV" / "Off the TV";
        the heading, the title's count and the section's "Showing 1-N of
        M on the TV" likewise. Assertions changed in text only
        (`library.test.ts`, `select.spec.ts`, `rejoin.spec.ts`,
        `manage.spec.ts`). Some of those rows also gained
        `.filter({ visible: true })`: the desktop heading now reads the
        same as the phone's, so the text matches two elements (one
        hidden) and the strict locator failed; the asserted text and
        visibility are unchanged.
      - **Rows**, `topup-sections.spec.ts`, desktop: own take-everything-off
        then put one back; the same over realtime; landed cards ignore
        clicks at once and take them after 500 ms; a failed top-up is not
        repeated within a count generation; the Library emptied by its
        filter, then a photo joining. **Seen red** on the unchanged
        sections (after the wording was done, so they failed on behaviour):
        the section stayed empty (expected [1002] or [1003], received []),
        the landing row found no card, the failure row saw no list read,
        the Library row stayed empty. Green after. The landing row's click
        comes from a mutation observer, because a poll can notice the card
        hundreds of milliseconds late; with the none-to-some shift
        disabled it fails (the click went through).
      - The wording rows were red before the code, green after.

- [x] T4.7 **Cold review of T4.5, T4.6 and Feature 010 T5.7 (2026-12-06):
      No-go, the spec's error.** Decided (planner role); fix before
      merging.
      1. **Blocking: a photo that sorts before the first held card was
         lost.** T4.5 said "beyond the held range, Load more reaches it".
         That is true only past the **last** card: held cards are always
         the start of the set. The organizer's top-left Guest, taken off
         and put back, stayed missing, with Load more doing nothing (A6
         note).
         - **Rule** (`PROJECT.md` Realtime, amended): insert a joining row
           that sorts **at or before the last held card**, including
           before the first.
         - **Exception:** in a **newest-first** view (the Library sorted
           newest first), a row sorting before the first held card is a
           fresh arrival at the top. It is not inserted, because
           co-approvers' decisions would shift the grid constantly.
           Instead, a **fixed-height "N new · Show" line** above the grid
           (space reserved, so it never pushes the grid) counts it. A
           click reloads the first page, with the 400 ms landing rule.
         - Rows after the last held card change only the count, and Load
           more reaches them.
         - Rows, red first:
           - the top-left photo taken off and put back reappears top-left,
             by the person's own action and over realtime;
           - an older photo put back while every held card is newer
             appears first;
           - in the Library newest-first, a newer arrival shows "1 new ·
             Show" with the grid unmoved, and Show brings it in.
         - Update `sections.test.ts`'s two "before the first is beyond"
           assertions to the new rule. That is signed off here, because
           the old rule was the spec's error.
      2. **The event fields keep their order.** A refresh that read the
         event before a realtime `events` UPDATE, and lands after it, put
         the old interval back. Stamp each realtime event update with a
         counter. A refresh records the counter when it starts, and
         applies its event fields only if the counter is unchanged when
         it lands. This covers every event field, not only the interval.
         Row: hold the refresh, push an UPDATE to 10 s, release; 10 s
         stays.
      3. **A card that leaves a section leaves the selection.** Feature
         012 §2d's P2 ("nothing from before can come back selected")
         extends to every grid. Row: tick a card, another device takes it
         off and puts it back, and it returns unticked with no bulk bar.
      4. **Accepted, recorded:** the none-to-some shift now gates Needs
         review's selection boxes for 400 ms too. Feature 013's settle
         rule (every card control) supersedes Feature 012 §2d's "selection
         boxes are not gated" for that case. Add a note to Feature 012
         §2d.
      5. **An empty section says what it's doing.** While its top-up
         loads, show "Loading the photos…". After a failure, "Couldn't
         load these photos. Check your connection." with **Try again**,
         as Needs review does (Feature 012 §2c). The heading's count
         stays. Rows: loading text with the read held; failure with Try
         again, which reloads.
      6. **Close the test gaps:**
         - a row where a failed section top-up **retries at the next
           count generation**: it must fail with outcomes that never
           expire;
         - a row where a Library read whose **filters changed mid-read
           is dropped**: it must fail with the guard deleted;
         - a row for the **"empty" outcome**.
      7. **Drift:**
         - the stale code comments ("never silently insert…",
           `PhotoManager.tsx` ~477; "Add to slideshow" ~248);
         - the phone Library card's "filter by status or slideshow"
           becomes "filter by status or what's on the TV";
         - correct T4.5's record (the pushed-update row showed Guest 40).
         - The spec drift in `PROJECT.md` and Feature 013 is fixed in
           this commit.

      **Done 2026-12-06** (Playwright's Chromium on the layout fixtures
      only; not reviewed again, not seen on the live site).
      1. `reconcileSection` inserts a joining row at or before the last
         held card, including before the first; a newest-first section
         instead lists a row before its first card in `fresh` (no count
         change), shown by a reserved-height "N new · Show" line above
         the Library grid whose click reloads the first page (epoch, so
         the 400 ms rule applies). `removeIdsFromSection` drops deleted
         ids from `fresh`. `sections.test.ts`: the two "before the first
         is beyond" assertions replaced as signed off, five cases added;
         3 seen red, 15 green. Rows in `rejoin.spec.ts`: the top-left
         photo put back by own action and over realtime, an older photo
         put back while every held card is newer, the Library's
         "1 new · Show" with the first card's box unchanged and the
         landing gate after Show. **Seen red**: the Library row failed
         (no line); the other three passed on the new `sections.ts` and
         were seen failing with the old behaviour restored (the section
         stayed short of the put-back photo).
      2. `Slideshow.tsx` stamps realtime `events` updates (a ref
         counter); a refresh applies its event fields only if the stamp
         is as it was when it started. Row in `slideshow.spec.ts` (held
         event read, update to 10 s, release): **red** with Guest 40
         where Guest 20 was expected, green after.
      3. `reconcileAfterPatch` and `reconcileAfterDelete` drop a leaving
         card from each grid's raw selection (the set is replaced only
         when something leaves). Row in `rejoin.spec.ts`: **red**, the
         card came back ticked with its bulk bar.
      4. Accepted; Feature 012 §2d's note was already added.
      5. `EmptySection`: "Loading the photos…" while a section's top-up
         runs (count above 0, desktop), "Couldn't load these photos.
         Check your connection." with Try again after a failure (Try
         again clears the outcome, so the effect loads), else the old
         "Nothing is live yet." / Library text. Rows: loading with the
         read held, failure then Try again; both **red** (text not
         found).
      6. Gaps, in `topup-sections.spec.ts` (the fake's `holdListReads`
         gained an optional query pattern, so one read can be held
         while others pass): next count generation, **seen red** with
         `shouldTopUp` changed to never expire an outcome; filters
         changed mid-read, **seen red** with the guard deleted; the
         "empty" outcome, with the count read held so the section is
         seen at the generation the answer belongs to, **seen red** with
         the outcome recorded as `failed`. The first two rows were red
         at first on the missing failure text, and were then checked by
         those mutations, each restored.
      7. Comments, the phone card's wording, and this record corrected.
      **Outstanding, needs a decision (not ticked):** two existing rows
      now fail, on desktop-1024 and desktop-1280 for the first and on
      desktop-1280 for the second: `concurrency.spec.ts:37` ("one of
      three already decided elsewhere ...") and `realtime.spec.ts:15`
      ("a pushed UPDATE turning a held Needs review card approved ...").
      Each approves Guest 0, the oldest photo, and asserts
      `getByAltText("Guest 0")` has count 0 across the whole page. Under
      this task's rule an approved photo sorting before the slideshow's
      first card is inserted at its top, so Guest 0 is rightly on the
      page in the Slideshow section. The fix is to scope those locators
      to the Needs review section (the claim being tested: the card left
      Needs review). That edit to an existing assertion is not among
      the signed-off ones, so it was not made. (Made after the organizer's approval below.)

      **Approved by the organizer 2026-12-06: two existing rows are
      narrowed.** `test/layout/concurrency.spec.ts:37` and
      `test/layout/realtime.spec.ts:15` approve Guest 0 and assert
      `getByAltText("Guest 0")` has count 0 across the whole page. Under
      item 1's rule the approved photo is now rightly inserted at the top
      of the Slideshow section. Each row's claim is that the card **left
      Needs review**, so its locator is scoped to the Needs review
      section, and nothing else in either row changes. (The implementer's
      first attempt at this edit was refused by the permission system; the
      organizer approved it in conversation.)

      **Closed 2026-12-06.** The two locators are scoped to the Needs
      review section, nothing else in either row changed. Full run on a
      quiet machine: lint and build clean (no `/fixtures` route);
      `npm test` 663; `test:db` 116; `test:layout` all five projects
      1088 passed, 552 skipped, 0 failed.
      **Cold review round 2 (`80b18da..e499c73`): Go.** R1/R2 (put back
      top-left, or older over realtime) are fixed. S1 (the interval race)
      passes. R4/R5 come back unticked. Mutations G, F, J and K go red.
      The two narrowed rows still prove the card left Needs review.
      Counts: `npm test` 663; `test:db` 116; `test:layout` 1088 passed,
      552 skipped, 0 failed. **Live 2026-12-06 as `e499c73`**, with T4.5,
      T4.6 and Feature 010 T5.7. `main` was fast-forwarded from
      `7a2452c`, and the deployment reached `success`. No migration.
- [x] T4.8 **Residuals from round 2** (none blocks; carry them in the next
      push that touches these files).
      *Ticked 2026-12-07: Feature 012 T5R.1 shipped in `d28a6a3` (its
      T5R.4 has the review and deploy record).*
      *Carried 2026-12-07 into Feature 012's Phase 5R (its T5R.1),* the
      first part of Merge B, which ships on its own. Each item there has
      a named breakage. Item 5's spec drift is fixed in Feature 012
      design §2a and §2g. Tick this box when T5R.1 is.
      1. **The Show row's 400 ms check can't fail**
         (`rejoin.spec.ts` ~193-196). It reads `net.patches()` in the same
         tick as the click. Wait about 300 ms first, as the older rows
         do. It must go red with the Library gate removed (mutation H).
      2. **A fresh arrival offers a Load more that can't reach it.** In
         a newest-first Library holding every older photo, "Showing 1–6
         of 7" with **Load 48 more** fetches nothing; only Show reaches
         the photo. While `fresh` is non-empty, count fresh rows out of
         the bar's "of N", and hide Load more when nothing lies past the
         last card. Row.
      3. **A deleted fresh arrival may leave a stale "N new" line in
         production**, since filtered subscriptions probably receive no
         deletions (`PROJECT.md` Realtime). Show clears it. Accepted;
         recorded.
      4. **Show keeps hidden ticks** of cards pushed off the first page.
         Clear the raw selection of cards that Show's reload no longer
         holds, as T4.7 item 3 does for leaving cards.
      5. Doc drift: Feature 004 §3 now has a corrected box. The note on
         selection boxes is in Feature 012 §2d, just before §2e.

      6. **A row for the organizer's exact R2 flow** (re-check of
         2026-12-07; see below). The event has 16 or fewer photos on the
         TV, so the section holds them all.
         - Take off TV on the top-left card, then in the Library set On
           the TV to No and tap Put back on TV.
         - The card is back top-left.
         - **No Load more button is rendered at any point.**
         - The heading's count is unchanged at the end.
      **Re-checks, 2026-12-07 00:03-00:06** (checklist R1-R4):
      - **R1, the live interval: PASS.**
      - **R3, the emptied section refills: PASS.**
      - **R4, wording:** the laptop looked right; skipped for want of a
        phone.
      - **R2, put back in place: FAIL**: "I had to click 'Load 16 more'
        to get it back". With 16 or fewer on the TV (the organizer's
        answer), the new code renders no Load more at all, so the Manage
        tab most likely still ran the pre-`e499c73` bundle. It was
        possibly open since before the deploy; the organizer wasn't sure.
      - R2 is re-added as a fresh entry with "reload every tab first", and
        the live-test-checklist skill now says the same for every
        post-deploy check.
      - If R2 fails again after a reload, it is a real fault: back to the
        spec.
      - **R2 again, after reloading the Manage tab (2026-12-07 01:15):
        PASS.** The put-back photo reappears in place. The earlier fail was
        the stale tab. Every check on the organizer's list now passes, with
        R4 left only for a phone.
## Handed on, not done here

- **Feature 008 K5** (bounded refresh) inherits design §5c: a
  signed-out screen must still learn of removals. Recorded in Feature
  008 §2b-i.
  *Specced 2026-12-05 as Feature 014.* It adds a `membership` action to
  `rotation.ts` after this feature merges (design §8a, amended). Nothing
  here changes for it. If this feature lands on a branch before
  Feature 014, Feature 014's Phase 2 builds on it.
- **Feature 008 W3** (where a screen starts) may choose the starting
  photo by the clock, but must advance by identity. Recorded in Feature
  008 §7.
- **Faster removal on signed-out screens**, **preloading the next
  photo**, and **a deleted photo shown before the screen learns of it**
  (design §13).
