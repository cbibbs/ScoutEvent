# Design: A Bounded Slideshow Refresh

Satisfies `requirements.md` US-67 to US-70. Every section names the
requirements it serves. Choices are **provisional defaults**, labelled
**Pn** where they are made and collected in §9. All are the planner's
calls; none goes to the organizer. Other specs cite them as "Feature
014 Pn".

Plan item **F008 K5**. **Built after Feature 011**, whose rotation it
extends with one action (§2d). Amends Features 001, 008, 011 and 012,
and `PROJECT.md`; §12 lists every amendment, each also recorded in
place, dated 2026-12-05.

**Against the constitution.**

- **Principle 1.** The one thing the refresh must keep doing is tell a
  signed-out screen that a photo has left the slideshow (Feature 011
  §5c). Every choice below keeps that, and three of them strengthen it:
  no photo is lost past 1,000 (§2b), a refresh that never answers no
  longer stops the ones after it (§5), and a screen catches up the
  moment it comes back into view (§4).
- **Principle 2.** Nothing widens. A screen reads the ids of photos
  any visitor may already read in full, through the same policy, and
  fewer columns than today.
- **Principle 3.** The TV is on the live path. Its rotation's rules are
  Feature 011's and do not change; the new action is that rotation's
  existing refresh applied to a snapshot built inside it (§2d), and the
  property test is extended to it (§10a).
- **Principles 4 and 5.** Nothing recurring, nothing to operate.
- **Deploy order.** **No migration** (§2f records why not).

## 1. What the code does, and will do after Feature 011

### 1a. Today (read 2026-12-05, `src/` at `5a7ab39`)

- `src/components/Slideshow.tsx:195-236`: every 30 s
  (`POLL_FALLBACK_MS`), three requests together: every photo of the
  event that is approved and in the slideshow, `select("*")`, ordered
  by `created_at` with no tie-breaker and no limit; the event row; and
  `rpc("event_photo_count")`. The photos answer replaces the list.
- `src/app/e/[slug]/slideshow/page.tsx:23-33`: the same photos query
  on every page load.

### 1b. The service returns at most 1,000 rows to a request

The installed client documents it: *"By default, Supabase projects
return a maximum of 1,000 rows. This setting can be changed in your
project's API settings."* (`@supabase/postgrest-js` 2.116.0,
`src/PostgrestQueryBuilder.ts:124`, the `select()` docstring.) **The
live project's value is unverified**; it is under Settings → API, "Max
rows" (T0.1 reads it). No spec recorded this. Feature 008 §2b-i calls
the query unbounded; it is bounded, silently.

What it does to the slideshow once more than 1,000 photos are in it:

- **Opening a screen** gets the first 1,000 in upload order. The
  newest are missing.
- **Today's refresh** replaces the list with the same 1,000, so a
  newer photo that joined live is dropped again within 30 s.
- **After Feature 011**, the refresh is the authority on membership
  (Feature 011 §5b). A photo past the 1,000th is treated as having
  left: on the signed-in TV it appears when approved and is cut away
  at the next refresh; on a signed-out screen it never appears. Which
  photos fall either side of the boundary inside a burst of uploads is
  arbitrary, because the server's order has no tie-breaker.

The course plans for up to ~1,100 photos an event (Feature 008 §15i
Q5). With 20% rejected (Feature 008 *A5*) that is ~880 in the
slideshow, and day-3 curation (Feature 013) makes it fewer, so S1 is
unlikely to cross 1,000 under those assumptions. Few rejections and no
curation would cross it. The layout harness answers every list in
full, so no row could have seen this (§10b).

### 1c. After Feature 011 (its design §8)

The list and the counter become one reducer. The refresh is guarded by
a ref: the interval returns at once while one is in flight; otherwise
it sets the ref, dispatches `refreshStarted`, reads, dispatches
`refreshed(rows)` if the photos read returned data, and clears the ref
in a `finally`. The event and count halves are unchanged. Live changes
since `refreshStarted` win over the refresh's answer for their ids
(Feature 011 §4c).

### 1d. What a refresh carries

A photo's full row is ~290 bytes of JSON (Feature 008 §2b-i); its id
alone is ~45 (`{"id":"…36 characters…"},`). Before any compression
(whether responses are compressed is unmeasured, Feature 008 §2b-i):

| Photos in the slideshow | Today, per refresh | Ids only | Per open screen-hour, today → ids |
|---|---|---|---|
| 750 | ~218 KB | ~34 KB | ~26 MB → ~4 MB |
| 1,100 | ~320 KB | ~50 KB | ~38 MB → ~6 MB |

For scale: a phone watching its first pass loads a display copy every
5 s, ~80 KB/s, so today's refresh is about a tenth of its traffic.
*(Amended 2026-12-05, Feature 008 T2.1: ~80 KB/s is at Feature 008's
old 0.4 MB placeholder, and still holds at the 0.42 MB it now plans
on. At the measured mean, 0.19 MB, it is ~40 KB/s, and today's refresh
is about a fifth of a watching phone's traffic; ids only, about 3%.)* The
TV's images become zero-byte revalidations after its first pass
(Feature 008 §2a), so for the TV the refresh is most of what it
transfers for the rest of the day. On Pro none of this is billed
(Feature 008 §15j). It is venue wifi, shared with uploads. **The bytes
are the smaller gain here; §1b and §5 are about correctness.**

## 2. Membership by id, details only for what is new (US-67, US-68) — P1, P2, P5

### 2a. The refresh, step by step

1. Return at once if a refresh is in flight (Feature 011 §4c) or the
   screen is not in view (§4).
2. Mark it in flight, dispatch `refreshStarted`, start the abandon
   timer (§5).
3. **If the screen holds no photos** (P5): read every member's full
   row, paged as in §2b, and dispatch Feature 011's `refreshed` with
   them. This is the case after a page load that failed, or in an
   empty slideshow; one paged read beats one ids read followed by a
   chunked read of every id.
4. **Otherwise** read the membership's ids, paged (§2b). If that fails,
   dispatch nothing.
5. Work out which listed ids the screen does not hold, from a ref that
   mirrors the rotation's ids as of the last commit.
6. If any: read their rows, 50 ids a request (§2c). If that fails,
   carry on with none.
7. Dispatch `membership({ ids, rows })` (§2d).
8. The event row and the photo count are read alongside, as today.
9. Finally: clear the timer and the in-flight mark.

The ref in step 5 can be a commit behind. That costs at most a read of
a row the screen already has, or a join one refresh late. It can never
remove a photo wrongly, because which photos are members is decided
inside the reducer, from the ids, at dispatch.

### 2b. Paging with a count on every page — P2

```ts
supabase.from("photos")
  .select("id", { count: "exact" })      // "*" for the full read
  .eq("event_id", eventId)
  .eq("status", "approved")
  .eq("in_slideshow", true)
  [.gt("id", lastIdOfPreviousPage)]
  .order("id")
  .limit(MEMBERSHIP_PAGE)                // 1,000
```

**Stop when a page holds at least as many rows as its own count says
match** (the count includes the `id >` condition, so it counts what is
left), or when a page is empty. A page whose count is missing fails
the whole refresh (US-68).

- **Correct under any row cap.** A cap below 1,000 means more pages,
  never a missed photo; the stop rule never trusts a page's length.
- **Ordered by id, not by position.** A photo that stays a member is
  inside exactly one page's id range, whatever else joins or leaves
  between pages. Offsets would shift when photos leave and could skip
  a member, which here would read as a removal and cut the screen away
  from a photo that never left.
- **One request in the normal case** (up to 1,000). The count is a
  `COUNT(*)` over one event's few hundred rows.

### 2c. Details for new ids, 50 at a time

`select("*")`, the same three filters, and `.in("id", chunk)`, 50 ids
a request: the size of the `in` lists that photo deletion and the
originals page already send in production (`deletePhotos.ts`
`CHUNK_SIZE`, the originals page's `PHOTO_ID_CHUNK`). A URL of 1,000
ids would be ~37 KB, and the gateway's limit is not documented
anywhere we found. The status filters matter: an id that left between
the two reads is not returned, so it is not added. A refresh normally
finds none to five new photos.

> **Amended 2026-12-05, from the cold review (planner role; T5.2a).**
> - **At most 100 new ids' details per refresh: 2 chunks of 50, read
>   in parallel.**
>   - Reading every missing chunk one after another could exceed 25 s.
>     Take a phone hidden while 300 photos are approved, coming back on
>     congested wifi at about 4 s a request: 1 + 6 sequential reads,
>     about 28 s. Under §5's strict runner, every refresh would then be
>     abandoned, including the removals its ids read had found, and that
>     phone would never learn of them.
>   - Now a refresh costs the ids read plus one parallel round. Ids
>     beyond the first 100 missing join at later refreshes, which US-67
>     already allows ("may join at a later refresh").
>   - Removals always apply in full.
> - **§2b's stop rule, to the letter:**
>   - a count that is not a finite number fails the read (`NaN` from
>     `Content-Range: …/*`);
>   - an empty page while fewer ids than the count have been read
>     fails the read;
>   - a page whose last id does not advance past the previous page's
>     fails the read;
>   - the walk, the page load's included, never runs more than
>     `ceil(count / pageSize) + 1` pages, where `pageSize` is **the
>     length the first page actually came back at**, not the requested
>     1,000. *(Settled at the build.)* With a service cap of 300, the
>     nominal size would allow 3 pages for 1,050 members, where §10a
>     needs 4.

### 2d. A `membership` action in the rotation (amends Feature 011 §8a)

```ts
| { type: "membership"; ids: string[]; rows: Photo[] }
// A refresh's answer: exactly these ids were members as of the request;
// `rows` holds full rows for some of them.
```

- **It builds a snapshot and applies `refreshed` to it.** For each
  distinct id in `ids`: the screen's own row if it holds one; else the
  row in `rows` with that id, if it is approved and in the slideshow;
  else nothing, because that member cannot be shown until its details
  arrive. Rows whose id is not in `ids` are ignored.
- **Then exactly `refreshed(snapshot)`**: Feature 011 §4c's pending
  sets, the cut, `fresh` and every invariant follow unchanged.
- **The screen's own row wins** over a fetched one. Only `status` and
  `in_slideshow` can change after upload (Feature 009 §4's column
  grants), and both are implied by membership, so the two rows agree.
- **Why inside the reducer.** The snapshot needs the rotation as it is
  at dispatch. Built outside, from a ref, it would be as of the last
  commit, and a live change in between could be undone.

`refreshed` stays, for the page-load-shaped read of step 3 and for
Feature 011's own tests. Feature 011's code is otherwise unchanged.

### 2e. Rejected

| Alternative | Why not |
|---|---|
| **A checksum first**: a database function returning a hash of the membership, then ids only when it changes. Near zero bytes for a quiet refresh | A migration, a function to test and keep, and a refresh that must work with and without it (`PROJECT.md`, deploy order), for ~4-6 MB an hour per screen on Pro. Revisit if S1's meter readings (Feature 008 T7.4) show the refresh matters |
| **Only rows changed since the last refresh** | Cannot report that a photo left to a screen that can no longer read it (Feature 011 §5c) |
| **Raise the project's row limit instead of paging** | A setting no code checks; the next event above it repeats the loss. It is the no-code fallback if this feature is cut (§11) |
| **Fetch a photo's details only when the rotation nears it** | Bounds the page load too, but turns the rotation's state from rows into ids; not before the course |
| **Keep `select("*")` and only page it** | Fixes §1b and nothing else. It is this feature's smallest form (§11) |

## 3. Opening a screen (US-68) — P2

`page.tsx`'s read becomes `fetchSlideshowAll`: §2b's paged read with
`select("*")`. Up to 1,000 photos it is still one request. If it
fails, the screen opens empty as today, and its first refresh reads
everything (§2a step 3).

## 4. A screen out of view (US-69) — P3

- **While `document.visibilityState` is `"hidden"`, the refresh
  returns at once** (§2a step 1). The Page Visibility API is the HTML
  Standard's ("Page visibility"); hidden means another tab is showing,
  the window is minimized, or the device is locked.
- **On `visibilitychange` to visible, refresh at once**, unless one is
  in flight. A photo that left meanwhile leaves the screen within that
  one request, and the join QR's state is brought up to date in the
  same refresh.
- **What it saves:** every refresh of every phone left open in a
  pocket. **What it improves:** today a phone brought back can show a
  removed photo until its next tick, up to 30 s, and longer wherever
  the browser throttled the hidden tab's timers (how much varies by
  browser, and nothing here relies on it).
- **What it does not touch:** the advance interval (Feature 005 §2),
  the live subscriptions, the event row's live updates.
- **The TV** is full screen in the room and in view. A TV whose tab is
  hidden is not being watched, so skipping its refreshes changes
  nothing anyone sees.

> **Amended 2026-12-05, from the cold review (T5.2a): going out of view
> abandons the refresh in flight.** A phone locked mid-refresh would
> otherwise have its return's refresh swallowed by the guard. The refresh
> in flight would then land with membership from before the lock, or be
> abandoned, so a photo removed while the phone was locked could stay up
> to 30 s after unlock. On `hidden`, abort the refresh in flight, through
> the runner, so the guard is released. The refresh on return then reads
> current membership. The runner is not disposed.

## 5. Abandoning a refresh that never answers (US-69) — P4

Today nothing bounds a request: postgrest-js sets no timeout by
default, and Feature 011's guard lets one refresh run at a time. A
request that hangs (a connection dropped silently on venue wifi) would
stop every later refresh, and with them every removal on a signed-out
screen, until a reload. Feature 012 T5.4 item 2 raised the missing
timeout and left the decision to the planner; this decides it for the
slideshow's refresh.

- **Each refresh gets an `AbortController`**, aborted by a `setTimeout`
  of **25 s** (`REFRESH_ABANDON_MS`), and passes its signal to every
  request it makes, with `.abortSignal()`, which the installed client
  documents for both cancelling and timing out a request
  (`PostgrestTransformBuilder.ts:575-644`).
- **An abandoned refresh is a failed one:** nothing is dispatched for
  it, the `finally` clears the in-flight mark, and the next tick
  starts a fresh refresh. `refreshStarted` replaces the pending sets it
  left (Feature 011 §8a).
- **Why 25 s:** under the 30 s interval, so a hung refresh never
  delays the next one; and above the client's own retries of a failed
  read on a normal network (up to three, after 1, 2 and 4 s:
  `fetchWithRetry.ts`, `types/common/common.ts`).
- **A `setTimeout`, not `AbortSignal.timeout()`**, because the layout
  harness's clock drives `setTimeout`; whether it drives the other is
  not verified.
- **The removal bound** is unchanged while requests are answered. With
  a request that hangs it becomes one extra interval, instead of
  never.

> **Settled 2026-12-05 at the build (planner role).** The refresh runner
> (`src/lib/slideshow/refreshRunner.ts`, which absorbed Feature 011
> T4.2b item 1) is stricter than the bullets above, and that is
> accepted:
> - **The abandon timer releases the in-flight guard itself,** not only
>   the `finally`. A run stuck where the signal cannot reach (e.g.
>   supabase-js's `getAccessToken()` before the fetch) can therefore
>   never hold the guard past 25 s.
> - **A refresh whose signal has aborted dispatches nothing,** even a
>   part of its answer that did arrive. This is US-69's "change nothing
>   because of it". It removes Feature 011 T4.2b item 4's "photos answer
>   dispatched up to 25 s late" case.
> - A stuck run's requests may overlap the next refresh's on the
>   network, but only the current run can dispatch.
> - `REFRESH_ABANDON_MS` stays in `src/components/manage/constants.ts`,
>   Feature 011's, rather than moving to `membership.ts` (§7).

> **Brought forward 2026-12-05 into Feature 011 (its T4.2a, design §4b's
> box)**, after Feature 011's cold review found that its one-at-a-time
> guard made a hung request stop every later refresh. Feature 011 builds
> `REFRESH_ABANDON_MS` and the abort for today's three requests. This
> feature passes the same signal to its new ones (`fetchMembershipIds`,
> `fetchSlideshowRows`, `fetchSlideshowAll`), and its §10c abandon row
> may reuse Feature 011's.

The event page's reads are not on this path and are left as they are.

## 6. Edge cases

| Situation | What the screen does |
|---|---|
| Nothing changed | One ids read (~34 KB at 750 photos), no rows read |
| A photo joined while live updates are down | Ids read; one rows read naming it; it joins at its place (Feature 011 §3a) |
| The photo on screen left, on a signed-out screen | The ids lack it; the rotation cuts to the photo that would have followed (Feature 011 §4a) |
| 1,050 photos, cap 1,000 | Two ids reads, the second `id > ` the 1,000th; nothing lost |
| The cap lowered to 500 | Three reads; nothing lost |
| A page's count missing | The refresh fails; nothing changes |
| The rows read fails | Removals apply; the new photos join at a later refresh |
| 120 new photos at once | Rows read 50 and 50 ids, in parallel, at the first refresh; the other 20 at the next (§2d's box, T5.2a) |
| The screen holds nothing | Every member's full row, paged; `refreshed` (P5) |
| Hidden | No requests; on return, a refresh at once |
| A refresh unanswered for 25 s | Abandoned; the next one starts on time |
| Coming into view while a refresh is in flight | The new one returns at once; the one in flight lands |
| A removal arrives live during a refresh | It wins for that id (Feature 011 §4c) |
| A photo's row arrives through both reads | De-duplicated by id; the screen's own row wins |

## 7. Interfaces

**`src/lib/slideshow/membership.ts`** (new):

```ts
export const MEMBERSHIP_PAGE = 1000;
export const ROWS_BY_ID_CHUNK = 50;
export const REFRESH_ABANDON_MS = 25_000;

/** Every id approved and in the slideshow, paged by id with a count per page (§2b). */
export function fetchMembershipIds(supabase: Db, eventId: string, signal?: AbortSignal):
  Promise<{ ok: true; ids: string[] } | { ok: false }>;
/** Full rows for these ids that are still approved and in the slideshow, 50 a request (§2c). */
export function fetchSlideshowRows(supabase: Db, eventId: string, ids: string[], signal?: AbortSignal):
  Promise<{ ok: true; rows: Photo[] } | { ok: false }>;
/** Every member's full row, paged as §2b (§2a step 3, §3). */
export function fetchSlideshowAll(supabase: Db, eventId: string, signal?: AbortSignal):
  Promise<{ ok: true; rows: Photo[] } | { ok: false }>;
/** Listed ids the screen does not hold, in the order listed. */
export function missingIds(held: ReadonlySet<string>, ids: readonly string[]): string[];
```

**`src/lib/slideshow/rotation.ts`:** the `membership` action (§2d).

**`src/components/Slideshow.tsx`:** one stable refresh callback used by
the interval and the visibility listener; a ref mirroring the
rotation's ids, written in an effect; the abort controller and its
timer. Every dispatch stays in a callback, never in render or an
effect body (`PROJECT.md`, React Compiler rules).

**`src/app/e/[slug]/slideshow/page.tsx`:** `fetchSlideshowAll` for the
first load.

## 8. What else this touches

- **Feature 011** is a hard dependency: the reducer, `refreshStarted`
  and the in-flight guard. Phases 1-2 of the tasks can be written
  before it merges; the wiring cannot.
- **Feature 012 Merge B** also changes `Slideshow.tsx` (the reporter,
  in effects of its own) and `page.tsx` (the owner check). Whichever
  lands second rebases. The reporter reads only the id on screen.
- **The slideshow fixture page and the fake's `rpc/event_photo_count`
  route** come from Feature 011 T5.1 or Feature 012 T8.1, whichever
  lands first. If neither has, this feature creates them as Feature
  011 T5.1 describes.
- **Private display copies (Feature 008 W6), after the course.**
  Feature 001 §6's note names the refresh as the natural place to
  re-mint signed image addresses. After this feature the refresh no
  longer carries every photo's path. The screen still holds every
  member's row, so re-minting must sign from the rotation's own rows,
  not from the refresh's answer.

## 9. Provisional defaults

All are the planner's calls; none changes what the room sees beyond
screens catching up sooner.

| # | Default | Main alternative | Why | Status |
|---|---|---|---|---|
| P1 | Each refresh reads the membership's ids; details only for ids the screen lacks | A checksum function first (a migration) | Feature 011 §5c's own suggestion; ~6× less a refresh; no migration | Planner's call |
| P2 | Every read that must be complete is paged by id, up to 1,000 a page, each page with its own count | Raise the project's row limit | Correct whatever the setting; nothing to remember in a dashboard | Planner's call |
| P3 | No refresh while the screen is hidden; one at once on return | Keep refreshing | A hidden screen shows nobody anything; a returning one catches up faster than today | Planner's call |
| P4 | A refresh unanswered in 25 s is abandoned | No timeout, as today | A hung request would stop every later refresh, and every removal on a signed-out screen | Planner's call |
| P5 | A screen holding no photos refreshes with full rows, paged | Ids, then every id in chunks | One paged read instead of ~22 chunked ones after a failed page load | Planner's call |
| P6 | Observed live inside Feature 011 T4.3's sitting if this is live by then, otherwise at the dry run (D6) | A sitting of its own | No new sitting | Planner's call |

**Put to the organizer:** nothing to decide. One optional read, about
a minute, in Feature 012 T0.3's read-only session: Settings → API,
"Max rows". The design does not depend on it, but it says whether
today's slideshow is exposed (§1b) until this ships.

## 10. Verification (US-70)

### 10a. Unit tests (`npm test`), written first

- **`rotation.test.ts`** gains:
  - `membership` equals `refreshed` of its snapshot, on every
    `refreshed` case already there;
  - the screen's own row wins; a listed id with no row is not added; a
    row not listed is ignored;
  - ids-only removal of the photo on screen cuts to its successor;
  - with a refresh pending, a live `remove(x)` then a `membership`
    listing x keeps x out; a live `upsert(x)` then a `membership`
    without x keeps x;
  - **the property run** gains `membership` actions (a random subset
    of ids, with rows for a random subset of the missing ones) and
    keeps every check of Feature 011 §9a, plus: a held photo listed in
    a `membership` stays held.
- **`membership.test.ts`**, against `src/test/modelSupabase.ts` with a
  row cap: 1,050 members under a cap of 1,000 come back complete in two
  reads, and under a cap of 300 in four; a page whose count is missing
  fails the read; only this event's rows; only approved and in the
  slideshow; rows read in chunks of 50, none when nothing is missing;
  `fetchSlideshowAll` paged the same way; `missingIds`.

The model gains `gt`, a row cap that truncates rows but not the count,
and `abortSignal` as a no-op (shared with Feature 013 T1.2: add each
once).

### 10b. The fake (`test/layout/net.ts`)

- **The 1,000-row cap** on every `photos` GET, count unaffected
  (shared with Feature 013 T2.3).
- **A visibility helper.** Playwright cannot hide a tab, so the helper
  overrides `document.visibilityState` and dispatches
  `visibilitychange` in the page.
- Holding a read past 25 s uses the existing `holdPhotoReads` with
  `page.clock`.

### 10c. Layout rows (`npm run test:layout`), written red

On the slideshow fixture, desktop-1280 and phone-390, time driven by
`page.clock`, realtime silent unless stated.

| Row | Requirement |
|---|---|
| A refresh with nothing changed makes one photos read, `select=id`, and none with `select=*` | US-67 (P1) |
| A photo added to the fake's rows: the next refresh reads ids, then one rows read naming it; the photo comes up at its place | US-67 |
| The photo on screen taken out of the fake's rows: the next refresh cuts to its successor | US-67 |
| **1,050 photos, the one on screen sorting after the 1,000th by id:** after a refresh it is still on screen; two ids reads, the second with `id=gt.` | US-68 (P2) |
| The rows read failing: a removal in the same refresh still cuts; the new photo comes up after the next | US-67 |
| 120 photos added at once: rows read 50 and 50 at the first refresh, 20 at the next (amended 2026-12-05, T5.2a) | US-67 |
| Hidden for 90 s: no photos, events or count request; visible: a refresh at once | US-69 (P3) |
| A photo removed while hidden and on screen at return: cut within that refresh | US-69 |
| A refresh held for 26 s is abandoned, and the one at 30 s is sent and applied | US-69 (P4) |
| A screen opened empty: its refresh reads full rows | US-67 (P5) |
| Feature 011 T5.1's rows and Feature 012's TV rows stay green | — |

**Red first:** run against Feature 011's merged code with the cap in
the fake, and record which fail. Expected: all but the baselines. The
1,050-photo row is the one that shows §1b.

### 10d. Once on the live project — P6

If this is deployed before Feature 011 T4.3's sitting (shared with
Feature 012 T9.4), that sitting's step 2, a photo taken off the TV
leaving a signed-out phone within about 30 s, exercises this refresh:
record that it did. Otherwise the dry run's D6 observes the same thing.
Either way, no new sitting.

## 11. Plan placement, cost, and what is lost if it is cut

**K5 in Feature 008 §15f's Comfortable tier: live by Fri 2027-01-15.**
Feature 011 starts Mon 01-04 and targets 01-15 (its tasks). Phases 1-2
below can be done before it merges; Phase 3 follows its T2.2. So this
most likely lands **01-11 to 01-15**, and slips with Feature 011. If
Feature 011 is not merged by Mon 01-11, this cannot land by 01-15 and
goes to the checkpoint's decision as "S2".

**Cost**, in lane-days under Feature 008 *assumption A2*:

| Part | Lane-days |
|---|---|
| The `membership` action, its cases and the property's extension | 0.75 |
| `membership.ts`, the model's additions, their tests | 0.75 |
| Wiring: the refresh, the abandon timer, visibility, the ref mirror, the page load | 0.5 |
| Fake additions and rows, written red | 0.75 |
| Cold review and rework | 0.75 |
| **Total** | **3.5 (0.7 lane-weeks)** |
| P6 | none beyond an existing sitting |

**Smallest form, about 1.5 lane-days:** §2b's paging alone, applied to
today's full-row refresh and to the page load, with its rows. It fixes
the loss past 1,000 and nothing else.

**If K5 is cut:**

- Every open screen, hidden phones included, keeps re-reading every
  photo's details every 30 s: ~26 MB an hour a screen at 750 photos,
  ~38 MB at 1,100, before any compression. On Pro that is not billed;
  on venue wifi it is about a tenth of a watching phone's traffic (a
  fifth at Feature 008's measured mean display copy, §1d) and
  most of the TV's after its first pass.
- **The loss past 1,000 photos stays** (§1b). **Do the no-code
  mitigation instead:** raise "Max rows" (Settings → API) above the
  event's photo limit, for example to 2,000, before S1. With Feature
  011 live this matters more, because the TV then shows a new photo
  and cuts it away. Raising it lets one request return more rows of
  what visitors may already read; it changes no access.
- A hung refresh can still stop a signed-out screen learning of
  removals until it is reloaded.
- A phone brought back can show a removed photo for up to 30 s, as
  today.
- **Not a safety loss for the TV in the room**, which learns of a pull
  live (Feature 011 P2), apart from the case above 1,000.

**Capacity:** with Features 013 (Phase A, 1.1) and 015 (0.45), K4-K6
come to 2.25 lane-weeks in January against the 2 Feature 008 §15g
assumed (Feature 013 §12).

## 12. Amendments this feature makes

Each is made in place, dated 2026-12-05.

| Spec | What changes |
|---|---|
| `specs/001` design §6 | Step 4: the refresh reads membership by id, pages past 1,000, pauses while hidden, is abandoned after 25 s |
| `specs/008` design §2b-i, §15e, §15f, §15g; tasks K5 | The query is capped, not unbounded; the constraint is met and how; K5's row; capacity |
| `specs/011` requirements "Out of scope"; design §1a, §5c, §8a; tasks "Handed on" | The 1,000-row cap; the constraint met; the `membership` action, added after this feature merges; K5 specced |
| `specs/012` tasks T5.4 item 2 | Decided for the slideshow's refresh (§5) |
| `specs/PROJECT.md` | Free-tier limits: the 1,000-row cap, and the egress row's note on the poll; Realtime: the refresh's new shape; Automated checks: the fake's cap |

Deliberately **not** amended: **Feature 005 §2** (the single interval
is untouched); **`CONSTITUTION.md`** (no reach or cost change).

## 13. Deliberately not designed here

- **A checksum to make a quiet refresh nearly free** (§2e).
- **Fetching a photo's details only when the rotation nears it**
  (§2e).
- **Faster removal on signed-out screens** (Feature 011 §13).
- **Timeouts on the event page's reads** (§5).
- **Re-minting signed addresses** (§8; Feature 008 W6).
