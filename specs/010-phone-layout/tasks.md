# Tasks: Phone Layout for Review and the Event Page

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`; a task
that is built but unverified says so in its own text instead.

**Schedule (design §12; Feature 008 §15f, C24).** Specced 2026-11-30
(due 12-18). Fixes live by **Fri 2027-01-15**, and in any case **before
the staff weekend**, whatever Q8 decides. Most likely built 01-04 to
01-15, before C25. If the staff weekend falls before 01-15, this moves
ahead of Feature 009 Phases 3-5 (Feature 008 §15e).
*History, noted 2026-12-10:* it was built in December instead. Live
2026-12-02 as `2ed82a6`, with the owner's phone check passed the same
day (T5.3), before C25 and before Feature 009 Phases 3-5. Its later
batches (T5.6, T5.7) are live too.

**How verification works here.** Phase 1 builds the automated layout
check (design §7) first and runs it against today's screens, where most
of it fails. Every later task is verified by named rows of that check
turning green, plus unit tests for the pure logic. The only manual step
is the owner's five-minute phone check after deploy (T5.3, P15).

**Provisional defaults.** Tasks that implement one name it (P1-P15,
design §8). If T0.1 overturns one, change the spec before the code.

## Phase 0 — Before code

- [x] T0.1 **Put design §8's "Confirm" rows to the organizer** (P1-P6,
      P8-P13, P15) and record each answer, with the date, in §8's
      Status column. Each requirements.md criterion that names a default
      in brackets, e.g. *(P4)*, is then left as decided or rewritten.
      **If P9 is overturned**, switch design §4b to its alternative,
      rewrite US-45's sixth criterion, correct the Feature 004 US-16
      amendment, and update §9 item 1 before T3.2. Not code.
      **Done 2026-12-01:** every "Confirm" row was confirmed as
      recommended. P4, P5, P9 and P10 were asked individually; the other
      nine were accepted together ("yes to all"). P9 stands, so design
      §4b is unchanged.

## Phase 1 — The layout check (US-49; design §7)

- [x] T1.1 **Fixture build mode and the runner.** In `next.config.ts`,
      only when `SCOUTEVENT_FIXTURES=1`: add `fixture.tsx` to
      `pageExtensions` (keeping the defaults) and set `distDir` to
      `.next-fixtures`. Add `@playwright/test` as a dev dependency,
      **without downloading browsers**; `playwright.config.ts` uses the
      container's Chrome (`/opt/pw-browsers/chromium`, as built; overridable by an
      environment variable) and defines design §7c's five projects. Its
      web server builds and starts the app with
      `SCOUTEVENT_FIXTURES=1`,
      `NEXT_PUBLIC_SUPABASE_URL=http://supabase.fixture.invalid` and a
      dummy anon key set in the process environment. Add
      `npm run test:layout`. Add `.next-fixtures/`, `test-results/` and
      `playwright-report/` to `.gitignore`. One smoke fixture page
      (`src/app/fixtures/smoke/page.fixture.tsx`) that renders a line of
      text and calls `notFound()` unless the flag is set at runtime.
      Design §7a, §7b locks 1 and 2.
      **Verify:** `npm run test:layout` passes the smoke test; a normal
      `npm run build` (no flag) lists no `/fixtures` route and writes
      nothing under `.next/server/app/fixtures`; `npm run lint` passes.
      Record all three results here.
- [x] T1.2 **Network fake and request guard** on the Playwright side
      (design §7a, §7b lock 3): `/rest/v1/photos` GET, HEAD and PATCH
      evaluated against a scenario's rows (`eq`, `neq`, the keyset
      `or` filters via `src/test/modelSupabase.ts`'s parser, `order`,
      `limit`, `offset`, `Prefer: count=exact` → `Content-Range`;
      PATCH honours the expected-status precondition); `/rest/v1/events`
      GET for `UploadStatusControl`'s poll; synthetic SVG
      images at the three sizes in §7a, **nothing resembling a person**;
      the realtime websocket accepted and kept silent; **501 and a test
      failure for any request the fake does not recognise; abort and a
      test failure for any host other than the fixture server and
      `supabase.fixture.invalid`**.
      **Verify:** a spec that, from a fixture page, issues one keyset
      page query, one count query and one guarded PATCH, and gets the
      expected rows, count and refusal; and a spec showing that a
      request to any other host fails the test.
- [x] T1.3 **Review fixture page and scenarios.**
      `src/app/fixtures/review/page.fixture.tsx` renders `ReviewQueue`
      from `src/test/layoutFixtures.ts`, scenario chosen by `?s=`,
      covering design §7c's review list (three image shapes, a
      60-character uploader name, "1100" still waiting, notice, held
      image, failed image, an image that loads before hydration (the
      test delays the page's script bundles), end of batch with arrivals,
      skipped remain, nothing to review, could not load). Design §7c.
      **Verify:** every scenario renders at desktop-1280 and its
      screenshot is saved under `test-results/layout/`.
- [x] T1.4 **Review-screen assertions, written red.** Every review row
      of design §7c's table, as specs, run against today's
      `ReviewQueue`. The first spec asserts that touch emulation makes
      `(pointer: coarse)` match. **Record which rows fail today**
      (expected: sideways scroll, target sizes, in-viewport, vertical
      scroll, hints, Skip's position, the decision rule). The header
      row cannot fail on the fixture, which has no site layout; T2.1
      verifies the real route. US-41-US-44.
      Tick when the specs exist and the red run is recorded.
- [x] T1.5 **Extract `ManageEventView`** (design §4a step 1): the
      server page keeps its guard and queries and renders
      `src/components/manage/ManageEventView.tsx` with today's markup,
      moved without change. Resolve `origin` on the server with
      `resolveOrigin()` and pass it to `ShareLinks` as a prop, removing
      its `window.location` initializer (design §1c; Feature 005
      design §1). A refactor; nothing visible changes.
      **Verify:** `npm run build` and `npm run lint` pass; on the manage
      fixture page (T1.6) the browser console shows **no hydration
      error** (it did before, from `ShareLinks`); the cold reviewer
      confirms the markup moved unchanged.
- [x] T1.6 **Event-page fixture page, scenarios and assertions.**
      `src/app/fixtures/manage/page.fixture.tsx` renders
      `ManageEventView` for the owner scenarios in design §7c (busy,
      empty, drained). Write every event-page row of §7c's table and run
      against the current layout. **Record which fail** (expected:
      phone order, Review button in the drained scenario, TV newest
      first, tile marking, collapsed panels, Stop's size). The
      desktop-order row must already pass: it is the non-regression
      baseline for Phase 3. US-45, US-46, US-49.

## Phase 2 — The review screen (US-41 to US-44; design §3)

- [x] T2.1 **Own route group, filling the screen.** Move the page to
      `src/app/(focus)/dashboard/[slug]/review/page.tsx` (same URL, same
      guard, no group layout). `ReviewQueue`'s root becomes a `<main>`
      exactly `100dvh` tall (falling back to `100vh`) with three rows:
      top bar, photo area (`flex-1 min-h-0`), action bar. Notices render
      inside the photo area. One tartan rule. Design §3a, P2.
      **Verify:** `next build`'s route list shows
      `/dashboard/[slug]/review` once; moving from the event page to
      review and back is a client-side navigation (no full reload) in
      `next dev`; check rows "no vertical scroll while deciding" and
      "no Sign out or Dashboard on the review screen" pass. The latter
      on the real route is confirmed in T5.3.
- [x] T2.2 **Top bar.** "Exit review" top-left as an outline button
      with a back chevron, 44px minimum (P1). Below `lg`: "N left in
      this batch" and "You: N decided" on two right-aligned lines, and a
      full-width progress line under the bar tracking the first (P3,
      Feature 009 §7c). At `lg` and up: today's bar with the new label,
      the progress bar allowed to shrink to ~96px. "Back to grid"
      becomes "Back to event" on the end and empty screens. Design §3b,
      §3c. US-41, US-44.
      **Verify:** check rows: no sideways scroll in every review
      scenario on every project, including desktop-1024; Exit review at
      least 44 × 44 and fully in the viewport on phone and landscape.
- [x] T2.3 **Action bar.** Reject, Skip, Approve, in that order **at
      every width**; pinned as the bottom row; buttons at least 48px
      tall below `lg`, gaps of at least 8px, centred and capped at
      ~36rem; "Skip" below `lg`, "Skip for now" at `lg`;
      `touch-action: manipulation`. Design §3d, P4. US-42.
      **Verify:** check rows: targets, fully in viewport, Skip between
      Reject and Approve, the bar's position unchanged across a
      decision and across a notice appearing and being dismissed.
- [x] T2.4 **Photo sizing.** Whole image, `object-contain`, filling the
      photo area; uploader name on one truncated line; `max-h-[65vh]`
      removed. Design §3e. US-42.
      **Verify:** check row "the image's box ends above the action bar"
      for portrait, landscape and wide images on phone-360, phone-390
      and landscape.
- [x] T2.5 **Keyboard hints** only at `lg` with a fine pointer
      (`lg:pointer-fine:`); the key handlers unchanged. Design §3f, §2.
      **Verify:** check rows: hidden on phone and landscape, shown on
      desktop-1280.
- [x] T2.6 **The decision rule.** A pure function in `src/lib/review/`
      (e.g. `decisionReady`) with `DECISION_DWELL_MS = 400`; component
      state `{ photoId, load, loadedAt }` compared against the current
      photo, with `loadedAt` taken in the `load` handler; `<img>` keyed
      by photo id; "Loading photo…" and "This photo didn't load…"
      states; Approve and Reject gated, by button and by key; Skip never
      gated. **Handle an image already `complete` when it mounts** (the
      pre-hydration `load` trap). Design §3g, P5. US-43.
      **Verify:** unit tests for loading, failed, loaded at 399ms and at
      400ms; check rows for the held image, the failed image and the
      one loaded before hydration; and a spec that presses A twice in
      quick succession after a decidable photo and confirms **exactly
      one** PATCH was sent.
- [x] T2.7 **End states.** End of batch, skipped remain, nothing to
      review and could not load fit at 360px, with every button at
      least 44px. When `newSinceHorizon > 0`, "Review the N new photos";
      on the empty screen, "Check again". Both call `router.refresh()`;
      the review page passes `ReviewQueue` a `key` derived from the
      horizon so a new horizon mounts a fresh queue. Design §3i, P13.
      US-42.
      **Verify:** check rows (sideways scroll and targets) for the four
      end scenarios. The fresh-session behaviour cannot be shown on a
      fixture, whose props do not change on refresh: it is checked by
      the cold reviewer and by T5.3's optional step.

## Phase 3 — The event page (US-45 to US-47; design §4)

> **Status, 2026-12-01: Phases 1 and 2 implemented (commits `7f197f9`
> to `f7056a2`), not yet reviewed or merged.**
> - **Results:** `npm test` passes 98 of 98, `npm run test:db` 115 of
>   115, and lint and build are clean.
> - **`npm run test:layout`:**
>   - the review screen passes 209 checks;
>   - the request guard passes 35, including a deliberately failing
>     request that proves the locks;
>   - the smoke test passes 10;
>   - the **45 event-page rows fail, as T1.6 wrote them**, until Phase 3.
>   - The suite as a whole is therefore red until Phase 3 lands. Merge
>     only after Phase 3 and T5.2's cold review.
> - **T1.1's three lock results** (recorded here, as T1.1 asks):
>   - the fixture routes exist only under the build flag;
>   - the fixture build points Supabase at a `.invalid` host;
>   - the browser fails every other host, proven with a deliberate
>     request.
>
> **Notes from the implementer, for the planner (none blocks Phase 3):**
> - **Design §7c's "`scrollWidth ≤ innerWidth`" can never fail** in
>   mobile emulation, because Chrome widens `innerWidth` to fit overflow.
>   The check compares against the project's viewport width instead.
>   Amend §7c to say so.
> - **The sideways overflow does not reproduce at 1024px**, where the
>   bar shrinks. Only phones overflow, so §1a's measurement overstated
>   it.
> - **The Chrome path:** the config uses `/opt/pw-browsers/chromium`
>   (override with `SCOUTEVENT_CHROME`), not T1.1's
>   `/usr/bin/google-chrome`. `@playwright/test` is pinned to 1.63.0, to
>   match the installed Playwright.
> - **Stale end-screen sentence.** `arrivalsText` (Feature 009,
>   `src/lib/review/session.ts`) still says "Exit and reopen review to
>   start a new session" directly above P13's new "Review the N new
>   photos" button. **Decided 2026-12-01 (planner role):** drop that
>   sentence wherever the button is shown. The Feature 009 tests for
>   `arrivalsText` change accordingly; that change is signed off here.
>   This is T3.9 below.
> - **The bar-position row uses the Approve button as a proxy**,
>   because there is no action-bar element to locate.
> - **The notice's dismiss control was widened to 44×44**, per
>   PROJECT.md's rule that every control meets the touch-target size.
> - **Stale `.next` types** after a route move broke the fixture build's
>   type-check, and `rm -rf .next` fixed it. Expect it again whenever a
>   route moves.


- [x] T3.1 **The phone order.** `src/components/manage/phoneOrder.ts`
      with the six literal order classes; `ManageEventView`'s container
      `max-lg:flex max-lg:flex-col max-lg:gap-8`; `PhotoManager`'s root
      `max-lg:contents`; the existing bottom margins only at `lg`; page
      padding per design §4i. Design §4a, §4i. US-45.
      **Verify:** check rows: phone section order (Share and Settings
      still expanded until T3.6), desktop order unchanged, no sideways
      scroll.
- [x] T3.2 **Needs review on phones** (P9; if T0.1 overturned it, build
      §4b's alternative instead). Below `lg`: the live count and one
      full-width "Review N waiting" button, rendered whenever
      `needsReview.count > 0` and **outside** the loaded-cards branch;
      "Nothing waiting on you." when the count is 0; no phone cards.
      Desktop unchanged. Design §4b. US-45.
      **Verify:** check rows: the button is present in the drained
      scenario and at least 44 × 44; desktop rows still green.
- [x] T3.3 **Newest-first data.** `fetchSlideshowRecent(supabase,
      eventId, limit)` (`approved`, `in_slideshow`, `created_at desc,
      id desc`, `limit`), `SLIDESHOW_RECENT_COUNT = 18` in
      `constants.ts`, fetched by the server page in the same
      `Promise.all` as its five queries and passed through
      `ManageEventView` to `PhotoManager` as `tvRecent`. Design §4c,
      "Data". US-46.
      **Verify:** unit tests against `src/test/modelSupabase.ts`: newest
      first, ties broken by id descending, only approved photos in the
      slideshow, at most `limit`. `npm run build` passes.
- [x] T3.4 **TV list state.** `src/components/manage/tvList.ts`, pure:
      initialise, mark busy, settle (`off` or back to `live`), reconcile
      from realtime or a write (a photo that stops matching the
      slideshow turns `off` **in place**; nothing is ever inserted),
      reconcile a deletion, replace on refresh, and "may this tile act
      now". Design §4c. US-46.
      **Verify:** unit tests, including applying the same row twice
      (the realtime echo of the organizer's own write), a removal by
      someone else, and a refresh while a tile is busy.
- [x] T3.5 **On the TV, phone UI.** Heading "On the TV · N", caption,
      Refresh button, three-column tiles (accessible name beginning
      "Take off the TV"; "Take off TV" strip), states from T3.4, refresh
      on `visibilitychange` to visible with a stable callback, every
      tile inert during a refresh, a refresh waits for a busy tile,
      "Couldn't refresh" on failure, the footer, and "Open TV view"
      hidden below `lg`. Wired to the existing guarded
      `removeFromSlideshow` and to the realtime handler. Design §4c,
      P10. US-46.
      **Verify:** check rows: the first tile is the newest fixture
      photo; tapping a tile marks it off and no other tile's box moves;
      tiles do not respond while a refresh is held; tiles and Refresh at
      least 44 × 44.
- [x] T3.6 **Collapsed panels.** `PhoneDisclosure` around "Share with
      guests" and "Settings", with room for Feature 009's reviewer-link
      panel between them: below `lg` a 48px header button with
      `aria-expanded`, closed on every load, body hidden but mounted; at
      `lg` and up today's card and heading. Design §4f. US-45.
      **Verify:** check rows: collapsed by default on phones, Settings'
      fields shown after tapping its header, desktop unchanged; and a
      spec that types into the event-name field, collapses, re-expands,
      and finds the text still there.
- [x] T3.7 **Upload row, title, banner.** Stop/Resume at least 44px
      below `lg` (design §4d); title shows name and date only below
      `lg` (§4g, P14); delete the phone-only top banner and its
      `localStorage` write (§4e, P11). US-45.
      **Verify:** check rows: Stop/Resume size, the full phone order
      (all six positions), no banner text on phones, title counts hidden
      on phones and shown at desktop-1280.
- [x] T3.8 **Header and Sign out.** Below `lg`, "Dashboard" and "Sign
      out" get 44px targets. Sign out asks *"Sign out? Getting back in
      needs a new sign-in email."* and signs out only on confirmation,
      at every width. Design §4h, P12. US-48.
      **Verify:** not reachable by the fixture check, because the header
      reads a real session on the server. Checked by the cold reviewer
      and in T5.3 (Sign out, then Cancel, and still signed in).

- [x] T3.9 **Drop the stale end-screen sentence** (Phase 1-2 notes).
      `arrivalsText` stops saying "Exit and reopen review to start a new
      session" wherever P13's "Review the N new photos" button is shown.
      Update Feature 009's `arrivalsText` tests to match; that is signed
      off above. Verify with `npm test` and the end-screen layout rows.

> **Phase 3 built, 2026-12-01** (commits `4a4eff3`-`191d23b`). Not yet
> reviewed or merged.
> - **Checks:** `npm test` passes 246 and `npm run test:db` 115. Lint
>   and build are clean, and the build lists no `/fixtures` route.
> - **`test:layout`:** 324 pass and **1 fails**: the `[landscape]`
>   row "tapping a tile marks it off and no other tile moves".
> - **T3.8** (Sign out confirm, 44px header targets) is not exercised by
>   the fixture check. That's for T5.2 and T5.3.
>
> **Decisions, planner role, 2026-12-01.** These are made before T5.2,
> as T3.10 below.
> 1. **The landscape tile row measures in the wrong frame.** At 844×390
>    the first tile starts below the fold, so Playwright scrolls to click
>    it and every viewport-relative box moves. **Measure page-relative
>    positions** (box `y` plus `window.scrollY`) before and after the
>    click. That keeps the row's intent, that no other tile moves in the
>    layout. The change is signed off.
> 2. **Duplicate headings.** The order rows use `getByText(...).first()`,
>    which ignores visibility. So the implementer kept the inactive
>    width's heading in the DOM as `sr-only`, and a phone screen reader
>    hears both "In the slideshow · N" and "On the TV · N", and the
>    Share and Settings headings twice too. **Instead:** the order rows
>    locate the *visible* heading (`.filter({ visible: true })`), and the
>    inactive heading is hidden with `display: none` (`hidden` /
>    `lg:block` on a plain wrapper). Then only one heading per section
>    is in the accessibility tree at any width. The change to the order
>    rows is signed off: their intent was the order of what is seen.
> 3. **Component classes beat Tailwind's `hidden`.** `.chip`,
>    `.select-chip`, `.btn` and `.section-label` are unlayered CSS that
>    sets `display`, so `hidden` and `lg:hidden` on them do nothing. The
>    implementer put the hiding on plain wrapper divs; keep that. Record
>    the trap in `PROJECT.md` (T3.10).
> 4. **Judgement calls, accepted:**
>    - an "Off the TV" tile stays off until a refresh, even if the photo
>      is put back;
>    - the tile stays one disabled `<button>` labelled "Off the TV";
>    - a failed TV fetch shows "Couldn't load the list. Tap Refresh.";
>    - the footer reads "Showing the newest {live} of {count}";
>    - the notice's dismiss button is 44px below `lg`.
>
>    The desktop drained-grid quirk is left for C25.

- [x] T3.10 **Apply the decisions above** before the cold review.
      - Decision 1: the landscape tile row measures page-relative.
      - Decision 2: the order rows locate visible headings, and inactive
        headings are hidden with `display: none` rather than `sr-only`.
      - Decision 3: add a `PROJECT.md` note on unlayered component
        classes defeating `hidden`.
      - Then T4.1's README.
      - Verify: `npm run test:layout` **fully green**, plus `npm test`,
        `npm run lint` and `npm run build`.
      **Done 2026-12-01 (`eab2992`):** `test:layout` passes 325 with 0
      failing (95 skipped by design). `npm test` passes 246 and
      `test:db` 115; lint and build are clean.

## Phase 4 — Records

- [x] **Amendments, made while writing this feature** (design §10),
      listed so they can be checked rather than as work outstanding:
      Feature 004 requirements US-15 and US-16, design §4 and §6, tasks
      T5b.1; Feature 009 design §5, §7c and §9, tasks Phase 1 notes,
      T3.1, T4.1, T5.1a and T5.3; `specs/PROJECT.md`, two new sections.
- [x] T4.1 `README.md`: how to run `npm run test:layout`, that it
      needs the container's Chrome, and that it never contacts the live
      project (design §7b).

## Phase 5 — Verify and ship

- [x] T5.1 **Everything green:** `npm run lint`, `npm run build`,
      `npm test`, and `npm run test:layout` on all five projects.
      Record the counts and where the screenshots are. A row that cannot
      pass is a spec problem: stop and fix the spec (design §3-§4), do
      not loosen the assertion.
      *Ticked 2026-12-10 (spec housekeeping): its condition has been met
      since 2026-12-02, and the counts were recorded, but not under this
      box.*
      - **Before the review:** at `eab2992` (T3.10), `test:layout` had
        325 passed and 0 failed, `npm test` 246, `test:db` 115, and lint
        and build were clean.
      - **On the merged tree:** at `2ed82a6` (T5.2 round 2), 386 layout
        rows on all five projects, 0 failing; 250 unit tests, 115 db
        tests; lint and build clean.
      - **Screenshots:** one per scenario per project, saved to
        `test-results/layout/` (design §7c; T1.3). They are run
        artifacts and not committed.
> **T5.2 round 1, 2026-12-01: No-go.** One blocking defect and one to fix
> with it. Neither is a regression against production, which has no
> decision rule at all.
> - **Ran clean:** `npm test` 246, `test:db` 115, lint, build, and
>   `test:layout` 325 passing with 0 failing.
> - **Confirmed by the review:** the three locks, P4, P1-P3, P9, the P10
>   wiring, desktop unchanged, one heading per section, and test
>   integrity (9 of 9 mutations caught).
>
> The fixes are T5.2a below, decided by the planner role on 2026-12-01.

- [x] T5.2a **Fix round after T5.2's first review.** Write each fix's new
      layout row or unit test **first**, and see it fail.
      1. **Blocking: the 400 ms rule must restart on every showing.**
         - **The bug:** the load record is keyed by photo id alone
           (`ReviewQueue.tsx` `markLoaded`, the `decide` check). So a
           skipped photo shown again through "Go through the N you
           skipped" can be decided at once, and so can a photo that was
           skipped within milliseconds of loading.
         - **The fix:** key the record by *this showing*, e.g. a showing
           counter or the `<img>` element instance. Each time a photo
           becomes the current photo, Approve and Reject are inert until
           that `<img>` has loaded **and** 400 ms have passed. The rule
           itself in `decisionRule.ts` stays unchanged.
         - **New layout row:** skip the last photo, take "Go through the
           1 you skipped", then try Approve by tap and by key at about
           60 ms. Expect no PATCH. A second row should check the delay at
           a second threshold, so the 400 ms isn't guarded by one row only.
      2. **TV tiles must not move across a refresh, including a failed
         one** (US-46).
         - **The fix:** the "Refreshing…" and "Couldn't refresh…"
           messages go in a status slot that is **always present and of
           fixed height**: one line, truncated, with the full text
           available to screen readers, e.g. `aria-live` on the slot.
           Changing its text must never change its height. Alternatively
           place it below the grid. Both are acceptable; prefer the fixed
           slot above.
         - **New layout row:** tile boxes are identical, page-relative,
           before, during and after a refresh that fails, at every phone
           project.
      3. **Every control on the phone event page and header is at least
         44 px** (US-45, US-48). Below `lg`, give at least a 44 px target
         to:
         - the two "Copy link" buttons;
         - "Save settings";
         - the moderation checkbox's label row, as the tap target;
         - the header's home link.

         `EventSettingsForm.tsx` and `ShareLinks.tsx` may be edited for
         this. Feature 006 is merged, and its quality control must be
         left exactly as it is. **New layout rows** cover these controls.
      4. **The Review button never hides when the count is unknown**
         (US-45). If the server's pending count failed (null), the phone
         shows "Review waiting photos" with no number, never "Nothing
         waiting on you", until the poll supplies a number. Add a fixture
         scenario and a row.
      5. **A refused-decision notice shows in every state**, including
         "Loading…" and "Couldn't load more photos", as it did before
         this feature.
      6. **Keyboard shortcuts ignore key repeat and modifier keys.** No
         action when `e.repeat`, `metaKey`, `ctrlKey` or `altKey` is
         set. Add a unit test or row.
      7. **Show the right empty message.** "Couldn't load the list. Tap
         Refresh." only when the fetch failed. A list that loaded empty
         says "Nothing is on the TV yet."
      8. **Use the tested helpers.** `canAct` and `canRefresh` in
         `tvList.ts` should be what the component calls, so the tested
         logic is the shipped logic. If wiring them in is not a small
         change, report it; don't refactor broadly.
      9. **README:** the Chrome path is `/opt/pw-browsers/chromium`, with
         `SCOUTEVENT_CHROME` as the override.

      Verify:
      - `npm test`, `test:db`, lint and build all pass;
      - `test:layout` is fully green, with the new rows included;
      - then a fresh cold review (T5.2 round 2).
- [x] T5.2 **Cold review**, by the `reviewer` agent, of the diff against
      this spec, started without the implementer's account
      (`CLAUDE.md`). Record each round's findings and fixes here.
> **T5.2 round 2, 2026-12-02: Go.** Merged to `main` as `2ed82a6`, whose
> tree is identical to the reviewed `4229d9f`. A conflict in
> `EventSettingsForm.tsx`, between Feature 006's cherry-pick and Feature
> 010's two class additions, was resolved to the branch version.
> - **Checks:** 250 unit tests, 115 db tests, and 386 layout rows with 0
>   failing. Lint and build are clean.
> - **Mutations:** three targeted mutations were each caught.
> - **Timing:** the 250 ms tap lands at 264-300 ms, and 60 runs passed
>   with no flake.
>
> **Process note (finding 5).** Commit `94e0332` edited the `noticeload`
> fixture and its rows after the red phase. Its first page held one
> photo, so "Loading…" could never appear. The edit fixed the setup and
> kept the assertions, so it was not a weakening, but it should have
> been reported. Recorded here.

- [x] T5.5 **Follow-ups from T5.2 round 2.** None blocks; item 1 is cheap
      and worth doing first.
      1. ✅ **Done 2026-12-02 (`414f8d8`; cold review Go).** **The TV tiles move 32 px when the pending count crosses zero.**
         - **The problem:** "Review N waiting", a 52 px button, and
           "Nothing waiting on you.", one line, sit directly above the
           tiles. A realtime count change can move every tile under a
           finger, and one tap with no confirmation can then take off
           the wrong photo.
         - **The fix:** reserve the block's height on phones, e.g.
           `min-h-[52px]`, covering both states and the unknown-count
           state. Add a layout row (tiles don't move when the count
           changes), written red first.
         **Evidence:** 6 new phone rows, red against the pre-fix code (a
         32 px move), green after. The reviewer's mutations B and C show
         that each row covers a different render path, and 60 repeat
         runs had no flakes. Desktop measured identical before and after.
         Nit, left as is: the wrapper's own `min-h` is redundant. Merged after
         the organizer's live check. Its first Production build failed
         on Google Fonts (`PROJECT.md`, "Builds must not depend on the
         network"). **Live 2026-12-02 with DEPLOY-1 as `e8bfdfc`.**
      2. **Tiles go live the instant a refresh replaces the list**, which
         can shift them under a retap. Decide whether to keep tiles inert
         for 400 ms after a replace, reusing the decision rule's dwell.
         *Planner's call; recommended yes.*
      3. **The signed-out header's "Organizer sign in" link is about
         20 px tall.** Give it 44 px below `lg` (US-48), with a row.
      4. **"Nothing is on the TV yet." can show with "On the TV · 3".**
         Tie the sentence to the count (§4c): if the count is above 0
         and the list is empty, say "Tap Refresh to see them."
      5. **Spec text to bring up to date:**
         - design §4b: the unknown-count "Review waiting photos" state;
         - design §4c: the fixed status line;
         - Feature 004 §6's amendment: P9 and P11 are confirmed, no
           longer provisional.

      > **Moved to Feature 012 (C25), 2026-12-03.**
      > - **Items 2, 3 and 4** are Feature 012 US-58, built test-first
      >   as its T4.1, T4.3 and T4.2, in its Merge A. Item 2 is
      >   Feature 012's P11 (planner's call: yes, 400 ms). Item 4
      >   changes one existing row's assertion, signed off in Feature
      >   012 design §5.
      > - **Item 5 is done**, in the same spec pass: design §4b and §4c
      >   here, and Feature 004 requirements US-16 and design §6.
      >
      > This box stays open until Feature 012 T4.1-T4.3 are ticked.
      >
      > **Ticked 2026-12-03:** Feature 012 T4.1-T4.3 are built and their
      > rows pass (on the branch; live only when Feature 012's Merge A is
      > deployed, its T5.3).
      > Nothing else here is Feature 010's to do.
- [x] T5.3 **Deploy, then the owner's five-minute phone check** (P15,
      design §7d). Push to `main`, confirm a Production deployment
      reached a terminal state (`PROJECT.md`, deploy order), then the
      owner, on their own phone, signed in, on an event with a few
      pending photos and a few on the TV:
      1. The event page opens with Needs review and its button at the
         top, then On the TV, newest first.
      2. Tap Review. Nothing scrolls sideways; the three buttons are at
         the bottom. Decide two photos. Tap Exit review (top-left).
      3. On the TV: tap one photo. It is marked "Off the TV" and leaves
         the TV.
      4. Open Settings and close it again.
      5. Tap Sign out, then Cancel. Still signed in.
      6. *Optional:* finish a batch while someone uploads from another
         phone, and use "Review the N new photos".
      Record the phone model and browser, and each step's result. Any
      failure goes back to the spec, not to a quiet fix.
      **Done 2026-12-02 by the organizer, on a Pixel 10 in Chrome,** as
      part of a combined live check recorded in a shared checklist
      artifact. Every step passed, with no notes:
      - review-first order, with On the TV newest first;
      - the review bar at the bottom, with no sideways scroll, decisions
        made and Exit review;
      - one tap marked a tile "Off the TV";
      - Settings opened, saved and closed;
      - Sign out asked first, and Cancel kept the session.

      Live commit: `2ed82a6`. The T5.5 item 1 tile-shift fix (`414f8d8`)
      was merged straight after the check, as `e5af508`.
      Target: live by **2027-01-15**, before the staff weekend.
- [x] T5.4 **Hand to the dry run** (Feature 008 §12c, D4; T6.8): ask
      the coordinator to have approvers use Exit review and take one
      photo off the TV from their own phones, and to report anything
      that scrolled sideways, hid a button or was hard to tap, with the
      phone model. A message, not code.
      *Done 2026-12-11:* folded into the draft run book (008 runbook.md §4-§7) and staff hand-out (T6.8); the hand-off message is no longer a separate step.

- [x] T5.6 **Settings' Save shows whether there is anything to save**
      (organizer feedback, 2026-12-03, from the live check on a phone).
      **The problem:** "Save settings" is a plain outline button, enabled
      at all times, so nothing says whether changes are waiting.
      **Decided (planner role, from the organizer's request):**
      - **No changes:** the button is **disabled**, with a quiet "No
        changes" note beside it.
      - **Unsaved changes:** the button becomes the **primary
        (filled) style**, labelled "Save changes", with "Unsaved
        changes" beside it (`role="status"`). Reverting every edit
        returns it to the no-changes state.
      - **Saving:** disabled, labelled "Saving…".
      - **Saved:** the baseline becomes the saved values, the button
        returns to disabled, and "Saved" shows until the next edit.
      - **Failed:** the edits stay, the button stays enabled, and the
        error shows.
      - **On a phone,** collapsing the Settings disclosure with unsaved
        changes shows "Unsaved" in its header, so the edits are never
        hidden.
      - Every width; desktop gets the same states.

      **Rules for the build:**
      - "Changed" compares each field **as it would be saved** against
        the last-saved values, so a field edited and then put back is
        not a change. Put that comparison in a pure helper (e.g.
        `settingsDirty(baseline, current)`), computed in render from
        state, with no effect and no ref.
      - **Feature 006's quality control** (radio rows,
        `prefetch={false}` link, `min-h-11`) and the 44 px targets stay
        exactly as they are.

      *Rejected:*
      - **A leave-page warning (`beforeunload`).** Client navigation
        doesn't trigger it, and the header marker covers the collapse
        case.
      - **Auto-save,** because a half-typed upload window or photo limit
        would be saved mid-edit.

      **Tests first:**
      - Unit tests for the helper, covering every field, put-back edits,
        and the unknown `photo_quality` / `photo_limit` cases.
      - Layout rows on the manage fixture at phone and desktop widths:
        - disabled when pristine;
        - enabled, primary and "Unsaved changes" after an edit;
        - disabled again after the edit is reverted;
        - "Saved" and disabled after a save;
        - "Unsaved" in the collapsed header on phones.

- [x] T5.6a **Follow-ups from T5.6's cold review** (Go, 2026-12-03).
      Decided by the planner role, and fixed before merging because they
      touch exactly what the organizer asked to be clear.
      **Recorded:** T5.6's build moved `PhoneDisclosure` into
      `EventSettingsForm` itself, which `ManageEventView` now renders
      bare. That is the same arrangement, now literal. Feature 006 T1.3's
      save logic is now `settingsPatch` (`src/lib/settingsDirty.ts`).
      1. **Desktop must not move on the first edit.** `.btn-primary` has
         no border and `.btn-outline` a 1.5 px one, so the button
         shrinks 2 px and everything below moves up. Give the filled
         state the same box, e.g. a transparent 1.5 px border. Add a row
         at desktop widths: the Needs review section's y is unchanged
         after an edit.
      2. **The note follows the current state.** A revert after a save
         returns to "No changes", not "Saved". Any edit clears an old
         error or validation message.
         - "Saved" shows only while the form is pristine immediately
           after a successful save.
         - Add rows for save → edit → revert ("No changes"), and for a
           failed validation → edit (the error is cleared).
      3. **The disabled button explains itself.** Add `aria-describedby`
         from Save to the status text.
      4. **One source for the quality part of the save.**
         `settingsPatch` uses `qualityPatch`, from
         `src/lib/originals/quality.ts`, rather than repeating it. Both
         keep their tests.
      5. **The fake `PATCH /rest/v1/events` handler checks the `id`
         filter**, as the `photos` handler does: no filter means a 400,
         and the wrong id means nothing is updated. Also pin the whole
         `settingsPatch` output with `toEqual` in a unit test.
      6. **Nits:** in `manage.spec.ts`, drop the unused `s.status`, and
         take the event name from the fixture rather than hard-coding
         it.

      **Live 2026-12-03 (T5.6 and T5.6a together).** T5.6a's cold review
      returned **Go**, and `main` was fast-forwarded to exactly the
      reviewed commit, `377859f`, which keeps Feature 012's spec drafts
      off `main`. The Production deployment reached `success`, and the
      live site loads. `npm test`, `npm run test:layout`, lint and build
      all passed before the push.

- [x] T5.6b **Non-blocking findings from T5.6a's cold review** (Go,
      2026-12-03). None changes what the organizer sees; carry them in
      the next push that already touches these files (Feature 012's
      Merge A touches `test/layout/net.ts` and the manage fixture).
      1. **`edited()` clears the error only when no save is in flight.**
         Only its `setStatus` call is guarded. If a save fails and a
         keystroke is handled before React re-renders, that keystroke
         still sees "saving" and wipes the new error: the organizer sees
         "Unsaved changes" and an enabled button but no error text. Rare
         and mild; move `setError(null)` inside the same guard.
      2. **A row proving Save targets this event.** The fake now
         requires the `id` filter; add a row where the fixture holds two
         events and only the edited one changes.
      3. **A stale comment** (it predates T5.6). The comment in
         `handleSubmit` says `min={1}` alone does not stop an emptied
         limit field from submitting. In practice React writes "0" back
         and the browser's `min={1}` check stops the submit with its own
         bubble. Keep the client check as a backstop and its validation
         row (the only test reaching it), and correct the comment.
      4. **An assertion that checks nothing** in
         `test/layout/manage.spec.ts`'s desktop-shift row: the Save
         width is only required to be greater than 0. The width may
         change with the label, so drop it; the height and the Needs
         review y carry the row.

      **Done 2026-12-03, in Feature 012's Merge A, as its own commit.**
      1. `EventSettingsForm.tsx`'s `edited()` now returns at once while a
         save is in flight, so it clears neither the status nor the error
         then. **No row:** the race (a keystroke handled before React has
         re-rendered a failed save) cannot be produced in the harness. The
         existing "a failed save's error is cleared by the next edit" and
         "save, edit, revert" rows still pass.
      2. A row "Save updates the event it belongs to and no other"
         (`manage.spec.ts`, every project). The fake's `events` update now
         evaluates over `scenario.otherEvents` as well as the event, so the
         row holds a second event. It passed at once, so it was seen
         failing against a breakage: the form's `.eq("id", event.id)`
         changed to the other event's id failed it on desktop-1280 (the
         PATCH carried `id=eq.…e2`, expected `…e1`). Restored.
      3. The `handleSubmit` comment now says React writes "0" back, the
         browser's `min={1}` check stops the submit with its own bubble,
         and the client check is a backstop; the validation row (which
         switches the browser's check off to reach it) stays.
      4. The Save-width assertion is dropped from the desktop-shift row;
         the height and the Needs review y remain.

- [x] T5.7 **One label for taking a photo off the TV** (organizer
      decision 2026-12-06, from the live check, step A5).
      - The laptop says "Remove from slideshow" and the phone "Take off
        TV". Use **"Take off TV"** everywhere, and **"Put back on TV"**
        for "Add back to slideshow".
      - That covers the desktop Slideshow and Library cards, page and
        all-matching bulk actions, and their result notices. The
        Library's "In slideshow" filter becomes **"On the TV"**.
        *Superseded for the filter only, 2026-12-11 (Feature 013 T6.6,
        US-68; build awaiting the organizer's agreement):* it becomes
        "Slideshow: Any / In / Not in", because the "On the TV" section
        and the filter shared a name. The actions keep "Take off TV"
        and "Put back on TV".
      - Reject is a different action and keeps its name.
      - Rows that find these buttons by name change with them: a label
        rename, signed off here, not a loosening.
      - **Build after the organizer finishes checklist section C,** whose
        steps still use the old labels. Then update the checklist's
        wording.

      **Done 2026-12-06** (seen in Playwright's Chromium on the layout
      fixtures; not on the live site). Renamed, in `PhotoManager.tsx`:
      the Slideshow card's and the Library card's button, the Library's
      page bulk action and its all-matching action ("Take off TV"); the
      Library card's "Add back to slideshow" and the page bulk "Add to
      slideshow" ("Put back on TV"); the filter's three options ("On the
      TV: Any / Yes / No"); and the two sentences in `deletePhotos.ts`
      that name the button. The result notices already read "Took N
      photos off the TV", so they did not change. Reject is untouched.
      Rows: names only, in `select.spec.ts`, `approver-views.spec.ts`
      and (added the same day) `rejoin.spec.ts`; no assertion changed.
      **Seen red** with the names changed and the code not: 17 failed
      on desktop-1280 (the all-matching and settle rows, the toolbar's
      text row, the co-approver's Library row, and the four `rejoin`
      rows). Green after: those files and `manage.spec.ts`, 92 passed. A
      new row in `manage.spec.ts` ("'Take off TV' everywhere") reads the
      filter's options and finds no old name on the page; it failed on
      the old `PhotoManager.tsx` (the options) and passes now.
      **Not done here, for the planner or coordinator:** (1) the
      checklist's own wording (it is not in the repository); (2) the
      confirmation's filter description in `library.ts` still says "In
      the slideshow" / "Not in the slideshow", and the desktop section
      heading and its "in slideshow" count line are unchanged: the task
      names neither; (3) "Add to slideshow", the page bulk action, was
      renamed to "Put back on TV" as the counterpart of the listed
      "Add back"; the task does not name it.

      **Live 2026-12-06 as `e499c73`** (with Feature 011 T4.5-T4.7). The
      remaining strings, the heading, counts and confirmation words, were
      changed under Feature 011 T4.6. The checklist's wording is updated
      in its Re-checks section.
## Handed on, not done here

- **C25** (design §9): phone paging of Needs review if P9 is overturned;
  "Show more" for On the TV beyond 18; the drained grid; component tests
  closing Feature 009 T1.3, T1.6, T1.7 and T1.9 (including P13's
  controls); its own scenarios in the layout check.
  **Specced 2026-12-03 as `specs/012-load-more-and-tv-now/`.** No phone
  paging, because P9 stood. No "Show more": the organizer chose "show
  what's on the TV now" instead. The drained grid tops up. The four
  Feature 009 tasks close through this feature's harness, not jsdom.
  Design §9's box records each item.
- **Feature 009 Phases 3-5** (design §5): the approver and claim-page
  scenarios, the reviewer-link panel's place, role-aware omissions, and
  the approver's sign-out text, all recorded in Feature 009's tasks.
- **Capacity**: Feature 008 §15g does not count C24 or C25 (design
  §12). For the coordinator. *Counted since: §15g was amended on
  2026-12-01 (Feature 011) and 2026-12-03 (Feature 012).*
