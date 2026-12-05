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

- [ ] T0.1 **Optional read, about a minute:** ask the organizer, in
      Feature 012 T0.3's read-only session, for the project's "Max
      rows" (Settings → API). Record it here. Nothing in this design
      depends on it; if it is above the event's photo limit, today's
      slideshow is not exposed to design §1b before this ships. Not
      code.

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

- [ ] T3.1 **Rows, written red** (design §10c), in
      `test/layout/slideshow-refresh.spec.ts`, on the slideshow fixture
      (Feature 011 T5.1 or Feature 012 T8.1; create it as Feature 011
      T5.1 describes if neither has). Run them against Feature 011's
      merged code with the cap, and record which fail.
- [ ] T3.2 **The refresh** (§2a, §5). One stable callback for the
      interval: skip if in flight or hidden; `refreshStarted`; an
      `AbortController` aborted by a 25 s `setTimeout`, its signal on
      every request; full rows if the screen holds nothing, else ids,
      then rows for the missing ones; `membership` or `refreshed`; the
      event and count reads as today; `finally` clears the timer and
      the mark. A ref mirrors the rotation's ids, written in an effect.
      **Verify:** the US-67 and P4 rows pass. In the diff: no dispatch
      in render or an effect body; refs written only in callbacks or
      effects; the advance interval's effect unchanged. Record each.
- [ ] T3.3 **Visibility** (§4). A `visibilitychange` listener calls the
      same refresh when the page becomes visible.
      **Verify:** the US-69 rows pass.
- [ ] T3.4 **The page load** (§3): `page.tsx` reads with
      `fetchSlideshowAll`; on failure the screen opens empty, as today.
      **Verify:** lint and build; the P5 row passes.

## Phase 4 — Records

- [x] **Amendments, made while writing this feature** (design §12),
      listed so they can be checked: Feature 001 design §6; Feature 008
      design §2b-i, §15e, §15f and §15g, and tasks K5; Feature 011
      requirements "Out of scope", design §1a, §5c and §8a, and tasks
      "Handed on"; Feature 012 tasks T5.4 item 2; `PROJECT.md`
      (Free-tier limits, Realtime, Automated checks).

## Phase 5 — Verify and ship

- [ ] T5.1 **Everything green:** `npm run lint`, `npm run build`,
      `npm test`, `npm run test:layout`. Record the counts.
- [ ] T5.2 **Cold review** by the `reviewer` agent of the diff against
      US-67 to US-70 and design §2-§8, briefed with the spec and the
      diff, **not** the implementer's account (`CLAUDE.md`). Ask it to
      re-run the red rows against Feature 011's merged code. Record
      each round here.
- [ ] T5.3 **Deploy.** Push to `main`; confirm a Production deployment
      reached a terminal state and the live site serves it (`PROJECT.md`,
      deploy order). No migration. Record the live commit. Target:
      **2027-01-15**.
- [ ] T5.4 **The live observation** (P6; design §10d). If this is live
      before Feature 011 T4.3's sitting, note in that sitting's record
      that step 2's signed-out removal went through this refresh, and
      the seconds it took. Otherwise ask the coordinator to have D6
      note it at the dry run. Then tick Feature 008's K5.

## Handed on, not done here

- **A checksum for a nearly free quiet refresh**, if S1's meter
  readings (Feature 008 T7.4) show the refresh matters (design §2e).
- **Timeouts on the event page's reads** (design §5).
- **Re-minting signed image addresses from the rotation's own rows**,
  for the private-bucket change (Feature 008 W6; design §8).
