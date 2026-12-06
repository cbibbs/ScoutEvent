# Design: Select All, and a Larger Review Page

Satisfies `requirements.md` US-60 to US-66. Every section names the
requirements it serves. Choices are **provisional defaults**, labelled
**Pn** where they are made and collected in §11 with the main
alternative. Other specs cite them as "Feature 013 Pn".

Plan item **F008 K4**. Amends Features 004, 008, 009 and 012, and
`PROJECT.md`; §13 lists every amendment, and each is also recorded in
place, dated 2026-12-05, in the spec it changes.

**Against the constitution.**

- **Principle 1 (moderation carries the safety burden).** This is the
  design's centre. A bulk action over photos nobody has looked at may
  only **take photos off the screen**; putting a photo on the screen
  always needs a person to have seen it (§4a, P1). Needs review never
  gets "all matching" (requirements, out of scope). "Select all shown"
  picks only photos whose image has loaded (§3, P4). And the settle
  interval (§5) closes an existing path to an approval nobody aimed at.
- **Principle 2 (reach).** Nothing here widens who can reach a
  photograph, how long it persists or how easily it can be enumerated.
  Every read and write goes through the existing `photos` policies and
  column grants (`PROJECT.md`, Access control rule 2). The new write
  changes the same two columns every decision already changes. Phase B
  deletes through the existing owner-only path, which shortens
  persistence.
- **Principle 3 (the live path).** An action on all matching photos
  changes what the TV shows. It reaches every screen exactly as single
  removals do (Feature 011 §4a already designs a run of removals). It
  is confirmed first, names its count, and is the owner's alone (P2),
  because one slip can empty the TV and putting photos back is a page
  at a time (P1).
- **Principles 4 and 5.** Nothing recurring, nothing to operate.
- **Deploy order** (`PROJECT.md`). **No migration.** Nothing changes
  in the database, so there is no ordering to get wrong.

## 1. What the code does today (read 2026-12-05, `src/` at `5a7ab39`)

### 1a. Selection and the bulk bar (`src/components/manage/PhotoManager.tsx`)

- Each grid has a raw selection set (106-115), intersected with the
  held cards at render (183-194). One click on a card's box toggles one
  id. There is no "select all" anywhere.
- The bulk bar renders **only when something is selected**, above the
  grid, with `mb-4` (Needs review 807-838, slideshow 1075-1097,
  Library 1266-1306). So the first tick inserts a bar and moves every
  card down by its height.
- Bulk actions go through `bulkPlan` (`src/lib/review/actions.ts`) and
  `decidePhotos` (`src/lib/review/decidePhoto.ts`): an `.in("id", …)`
  update over the selected, loaded ids, carrying the expected status.

### 1b. Pages and loaders

- `NEEDS_REVIEW_PAGE_SIZE = 8`, `SLIDESHOW_PAGE_SIZE = 16`,
  `LIBRARY_PAGE_SIZE = 24` (`constants.ts`).
- Needs review pages by keyset (`loadMorePending`, Feature 009 §7a) and
  tops up when empty (Feature 012 §2).
- **The slideshow section and the Library page by offset**:
  `.range(items.length, items.length + PAGE - 1)` (`loadMoreSlideshow`
  507-526, `loadMoreLibrary` 528-551). The server's first pages
  (`src/app/(site)/dashboard/[slug]/page.tsx`) order by `created_at`
  only, with no `id` tie-breaker. Feature 012 §1e item 1 records when
  this skips a photo.

### 1c. The Library's filters

- Status, slideshow membership, a name search and a sort
  (`sections.ts`, `LibraryFilters`). **Nothing selects by date.**
- The same filter is written out **three times** in `PhotoManager.tsx`
  (`refreshCounts` 199-225, the filter effect 351-377,
  `loadMoreLibrary` 528-551) and a fourth time in the server page. A
  "select all matching" that used a fifth copy could act on a set
  different from the one counted.
- The search is `ilike("uploader_name", "%term%")` with the term
  unescaped, so `%`, `_` and PostgREST's `*` in it act as wildcards.
  Harmless for browsing; not for a bulk action keyed on a name.

### 1d. Two hazards a larger grid makes worse (read from the code, not observed)

1. **The bar pushes the grid** (1a).
2. **Cards close up under the pointer.** `reconcileSection`
   (`sections.ts`) drops a held card that no longer matches, and the
   CSS grid reflows the rest into the gap. This happens on another
   reviewer's decision arriving over realtime (Feature 012 §11 noted
   that case), and **also on the person's own**: a card's Approve
   (876-884) disables itself while its write is in flight, then
   `reconcileAfterPatch` removes the card, and the next card's Approve
   sits where the pointer is. A double click whose second click lands
   after the response approves that next photo. The 400 ms guard
   (`cardReady`, 501-505) covers only cards that a top-up has just
   put in an empty grid.

At 8 cards both are occasional. At 48, with phones deciding the same
oldest-first photos the laptop's grid starts with, the grid shifts
every few seconds.

### 1e. What this contradicts in earlier specs

1. **Feature 008 §5b proposes "select all matching the current filter"
   for grid approval**, and two paragraphs later argues the grid is
   safe because "a person looked at every photograph". Selecting all
   matching pending photos and approving them is exactly the case where
   nobody did. Needs review therefore gets "Select all shown" only.
2. **Feature 008 §7 assumes select-all makes day-3 curation
   practical.** With the Library's filters (1c) it does not: nothing
   can select "day 1's photos". This feature adds the day filter (§2b).
3. **"Remove from slideshow" means two things in the data.** Curation
   (day 1 off the TV) and the organizer's one-tap pull of a mistaken
   approval (Feature 010 US-46, Feature 012 US-56) both leave a photo
   approved and out of the slideshow. Nothing records which. Any bulk
   "put back" over a filter therefore also puts back photos pulled for
   cause (§4a).

## 2. One definition of "matching" (US-62, US-63, US-64)

### 2a. The shared filter — P9

A new module, `src/lib/review/library.ts` (§8), holds the **only**
definition of the Library's set. `narrowToLibrary(query, eventId,
filters)` applies, in order: `event_id = eventId`, `status <> pending`,
the status filter, the slideshow filter, the search (§2c) and the day
(§2b), to **any** photos query: the first page, "Load more", the count,
the days list and the all-matching write all call it. Its client-side
mirror, `matchesLibrary`, moves here from `sections.ts`, gains the day,
and is tested to agree with it row by row on the same fixtures (§9a).

The event filter comes first and is not optional. The owner holds two
events at once for this course (Feature 008 §15b), and RLS would let an
unfiltered write reach both.

### 2b. The day filter — P5

- **"Uploaded: Any day"**, or one day. Days are the device's local
  calendar days. The laptop is at the venue; a co-approver using the
  Library is too. Stated in the control's help text, not hidden.
- **Which days are offered:** every local day from the earliest
  Library photo of this event to the latest, in order, at most 31 (the
  latest 31 if the span is longer: a course event spans four). Two
  one-row reads give the earliest and latest `created_at`, through
  `narrowToLibrary` with the default filters. They run when the
  Library mounts and again when the day control receives focus, so a
  new day appears the next time the list is opened (US-62).
- **The filter** is `created_at >= from and created_at < to`, where
  `[from, to)` is local midnight to the next local midnight, computed
  with local `Date` arithmetic so a daylight-saving change gives a
  23- or 25-hour day. (The course is before both the US and UK
  changes; the arithmetic is right either way.)
- **The client mirror** reads a photo's `created_at` with Feature 011
  §2's normalising parser (a space becomes `T`, `±HH` becomes
  `±HH:00`, the fraction is cut to three digits), because realtime and
  REST may format the instant differently. If Feature 011 keeps that
  parser private, move it to `src/lib/instant.ts` and import it from
  both.
- **Labels** come from `toLocaleDateString` with weekday, day and
  month, on the client only. The options are fetched after mount, so
  nothing differs between the server's render and the client's.

*Rejected:* a "before this photo" cut in the slideshow section
(needs paging to the boundary first, and is not how §7 describes the
task); a date-and-time picker (more to get wrong at 8 a.m. on day 3
for no case the course has).

### 2c. Literal search — P11

`likeTerm(search)`: trimmed; `\`, `%` and `_` escaped with a
backslash, the default escape of Postgres's `LIKE`/`ILIKE` (Postgres
documentation, "Pattern Matching"); `*` removed, because PostgREST
reads it as `%` in a `like` filter. Empty means no search. The client
mirror already compares literally (`includes`). *Unverified:* that
PostgREST passes the backslash through unchanged. If it does not, the
only effect is that a name containing `%`, `_` or `\` is not found by
search; nothing extra is ever matched.

## 3. Select all shown (US-60) — P4, P6

- **Every grid** (Needs review, the slideshow section, the Library in
  Select mode) gets **"Select all shown"**. It selects every held card
  whose `<img>` is complete with a non-zero natural width, read from
  the elements in the click handler (a map of id to element, kept by
  each card's ref callback). A card whose image is still loading,
  failed, or has not been fetched yet by lazy loading is not selected,
  and the row says so: "46 selected · 2 haven't loaded".
- **Why loaded and not merely held (P4).** In a 48-card grid on venue
  wifi, cards further down are blank until fetched. "Select all" then
  "Approve" would put photos nobody saw on the TV, which is Feature 010
  US-43's reason applied to a page. Remove and Reject do not need the
  rule, but one rule for every grid is simpler to learn and to test.
- **The selection row (P6).** Above each grid, one row of fixed height
  (the bulk bar's), present whenever the grid has cards. With nothing
  selected it holds "Select all shown"; with a selection it holds the
  count, the section's bulk actions, and "Clear". The bar no longer
  appears and disappears, so the grid never moves when a selection
  starts or ends (1d, hazard 1). In the Library it appears in Select
  mode, as the checkboxes do today.
- A card's own box still toggles one photo, as today, ungated by load
  state.

## 4. All matching (US-63) — P1, P2, P7, P9

### 4a. Only off the screen — P1

**Rule: an action over photos nobody has looked at may only take
photos off the screen.** So "all matching" offers Remove from
slideshow and Reject (and Delete, the owner's, in Phase B), never
Approve, Restore or Add to slideshow. The row says: "To put photos on
the TV, select them on the page."

- **Approve** is not reachable anyway: the Library excludes pending
  photos, and Needs review has no "all matching".
- **Add to slideshow** is the case that matters. After a day-3
  curation, "put all of Friday back" would also put back every Friday
  photo someone pulled from the TV because it should not be there
  (1e item 3). Adding stays a page at a time: filter, "Select all
  shown" (48 a page, P3), untick anything that should stay off, "Add
  to slideshow". A slipped curation of 200 photos is undone in five
  pages.
- **Restore** does not put a photo on the TV (its patch leaves
  `in_slideshow` false), but in bulk it would reverse people's
  rejections unseen. No use case needs it.

Which actions apply also depends on the filters (`allMatchingActions`,
§8): Remove needs a status filter other than "rejected" and a slideshow
filter other than "no"; Reject needs a status filter other than
"rejected".

### 4b. Rejected alternatives

| Alternative | Why not |
|---|---|
| "Add all matching", trusting the person to have excluded pulled photos by filter | No filter can: the data does not record why a photo left the TV (1e item 3) |
| Record why a photo left the TV (a column) so curation can be undone in bulk | A migration and a change to every removal path, three weeks before the course, for a rare undo |
| An "Undo" right after an all-matching removal | A new concept in an app whose stance is no undo (Feature 010, decision 4); a photo pulled moments earlier by someone else could come back |

### 4c. The owner's alone — P2

"Select all matching" is offered to the **event's owner** only.
Co-approvers keep "Select all shown" and every bulk action on a page.

- One slip with the wrong filter, say "Any day" instead of Friday,
  takes every photo off the TV in front of the room, and P1 makes
  putting them back a page at a time.
- The owner is on site throughout both sessions (Feature 008 §15i Q4),
  and day-3 curation is one action a day.
- **What this is not:** a security boundary. RLS lets a co-approver
  write the same filtered update by hand, as it already lets them
  update photos by id. A forwarded link is `CONSTITUTION.md` row 8's
  risk, unchanged here. P2 guards honest slips.
- Until Feature 009 Phase 5 adds the page's `role` (its T5.3), only the
  owner can open the event page, so the control simply renders. T5.3
  gains this omission (§13).

Feature 008 §7's "the owner or a reviewer removes day 1's photographs"
becomes the owner, or the owner's own devices under the fallback (Q3).

### 4d. The write: one filtered update — P9

For Remove and Reject over all matching photos, **one request**:

```ts
narrowToLibrary(
  supabase.from("photos").update(patch, { count: "exact" }),
  eventId,
  filters,
)
  .eq("status", "approved")          // the expected status: both actions
  .eq("in_slideshow", true)          // Remove only
```

- `patch` is `planAction`'s (`actions.ts`): Remove sets `in_slideshow:
  false`; Reject sets `status: "rejected", in_slideshow: false`.
- **The precondition is part of the filter** (Feature 009 §6). A photo
  someone else has already rejected or taken off is simply not matched,
  so it is not changed again and not counted.
- **No `.select()`.** The count comes from `count: "exact"`, which
  postgrest-js documents as the "count algorithm to use to count
  updated rows" (installed 2.116.0,
  `PostgrestQueryBuilder.ts:1433`). Not relying on returned rows also
  avoids the Data API's row cap on a response (Feature 014 §1b; 1,000
  by default).
- **It lives in `decidePhoto.ts`** as `decideMatching`, because every
  status write goes through that module (Feature 004 design §2).
- **"All matching" means at the moment of writing.** A photo that came
  to match between the count and the confirmation is changed too. That
  is the safe direction for both actions, so it is accepted and
  reported (§4e), not prevented.

*Rejected:* fetching every matching id, then writing by id in chunks.
More requests, the 1,000-row cap to page around, and URLs of ids, to
act on a set that is less current. Phase B does fetch rows, because
deletion needs each photo's files and must act on exactly what was
confirmed (§7).

> **Wording, 2026-12-06 (Feature 010 T5.7, Feature 011 T4.6):** "Remove
> from slideshow" is now **Take off TV**, "Add back to slideshow" is
> **Put back on TV**, and the filter words "In the slideshow" are **On the
> TV**. The quotations below keep the old words where they record what
> was decided.

### 4e. Confirmation, result, reload — P7

- **Confirm** with the browser's dialog, as deletion already does,
  naming the count (the server's count as the page holds it), the
  filters in words, and the consequence:
  - Remove: "Take 212 photos off the TV? (Uploaded Fri 5 Feb · In the
    slideshow.) They stay approved and in the Library. Putting them
    back is done a page at a time."
  - Reject: "Reject 212 photos? (…) They leave the TV. Restoring them
    is done a page at a time."

  Cancel sends nothing.
- **Result**, in the existing fixed-position notice: "Took 212 photos
  off the TV." If the server's count is lower than confirmed: "…; 7
  had already changed." If higher: "…; 3 more had matched by then." If
  the count is missing: "Done. The counts below are up to date." On an
  error: "Couldn't save those changes…", as today, and the selection
  is kept.
- **Then** the selection clears, every count refreshes, and the
  Library and slideshow sections **reload their first page**,
  replacing what they held. Their sets have changed wholesale, and a
  reload is cheaper and more honest than reconciling hundreds of
  realtime echoes. The realtime echoes still arrive and are idempotent
  (`PROJECT.md`, Realtime). Reloaded cards ignore clicks for 400 ms,
  as topped-up cards do (Feature 012 P3), because the person's pointer
  is over the grid when it is replaced.
- **Any filter change clears an all-matching selection.** So does
  unticking one card: the selection becomes "every shown card except
  that one", because a filtered write cannot express an exception.

> **Amended 2026-12-06, at the Phase A build (planner role; T4.7).**
> - **The count is the action's, not the filter's.** The confirmation
>   and the result name the rows **the action applies to**: the filters
>   plus the write's own expected-status precondition. For example, for
>   Reject, matching rows not already rejected; for Remove, matching
>   rows in the slideshow.
>   - Under the Library's default filters, a filter-only count included
>     rows the write would skip. The result then reported them as "had
>     already changed" when nothing had changed.
>   - Take the count with one `HEAD` read using the same filters as the
>     write, when the person picks the action. If some matching rows
>     are already in the target state, the dialog may add "(14 of the
>     226 matching already are.)".
>   - "7 had already changed" then means exactly what it says.
>   - *Accepted at the build:* if that count read fails, "Couldn't count
>     those photos…" and nothing is written. If it is 0, "None of the
>     matching photos is in a state this applies to." and nothing is
>     written.

### 4f. How it reaches the screens

Each changed row is one realtime update and one change on the next
refresh, exactly as for single removals. A signed-in TV cuts through
them to the first survivor; a signed-out screen cuts there at its next
refresh (Feature 011 §4a). A burst of ~200 updates also reaches every
signed-in event page, which reconciles each. That is ~200 renders on
the laptop, which may share a renderer with the TV's tab; seconds at
most, and the rehearsal (P12) watches for it. Coalescing realtime
bursts is not designed (§14).

## 5. Larger pages, and the settle interval (US-61) — P3, P6

- **Page sizes (P3):** Needs review **8 → 48**, Library **24 → 48**,
  the slideshow section **16, unchanged**. 48 is Feature 008 §5b's
  "grid of 48". The top-up loads 48. Lazy loading stays, so a page
  fetches only the images scrolled near; a full page is ~19 MB of
  display copies at Feature 008's 0.4 MB, fetched as the person
  scrolls. *(Amended 2026-12-05, Feature 008 T2.1: ~9 MB at the
  measured mean, ~20 MB at the p90, at most ~30 MB.)* The slideshow section is not where curation is done (§2b).
- **The settle interval (P6).** In each desktop grid, the time a card
  last **left** the grid is recorded, and every card's Approve, Reject,
  Remove, Add, Restore, Delete and selection box ignores a click until
  `DECISION_DWELL_MS` (400 ms) after it. "Left" covers every cause: a
  realtime decision, the person's own, a bulk action, a deletion, a
  refused write's read-back. It does not include "Load more", which
  only appends.
  - **Recorded in a layout effect**, comparing the grid's ids with the
    previous commit's, so the time is taken in the commit that shows
    the shift, before the browser paints it. A passive effect could run
    after a click that already saw the new layout; Feature 012 T5.4
    item 1 met exactly that gap.
  - **Combined with** the existing landing rule (Feature 012 P3) in one
    check, `cardReady`, used by every card control in all three grids.
  - **Cost:** during a burst of decisions elsewhere, some clicks do
    nothing and must be repeated. That is the trade every other
    "nothing moves under a finger" rule in this project makes.

*Rejected for now:* marking decided cards in place instead of closing
the gap (Feature 012 §11). It removes the shift itself, but it changes
what "empty" means for Feature 012's top-up and every row that pins
it, the week that feature's Merge B is built. Revisit after the dry
run.

## 6. Keyset paging for the slideshow section and the Library (US-64) — P8

Feature 009 T1.13, deferred here by Feature 012 §6 ("K4's spec must
either move these sections to keyset paging or record why not"). This
feature rewrites both loaders anyway, so it moves them.

- **Slideshow section:** order `(created_at, id)` ascending; "Load
  more" fetches rows strictly after the last held, with
  `afterCursorFilter` (`src/lib/review/keyset.ts`).
- **Library:** order `(created_at, id)` descending for "Newest first",
  ascending for "Oldest first"; strictly after the last held in that
  order. Descending needs a new `beforeCursorFilter`, the strict
  counterpart of `atOrBeforeCursorFilter`.
- **The server's first pages** gain the `id` tie-breaker, so a page
  boundary inside a burst of uploads loses nothing, as Needs review's
  already does.
- `.limit(PAGE)`, not `.range()`. The first page keeps `count:
  "exact"`; later pages need none, because counts come from
  `refreshCounts`.
- The append keeps `mergeLoaded`'s rule: only rows not already held.

## 7. Delete all matching: Phase B (US-65) — P10

**When:** built in the gap between the sessions, **by Fri
2027-02-26**, with the bulk download (Feature 008 W1), and used at the
retention date (~2027-03-21). **Not** in January, and not needed for
S1. Until it is live, and if it never is, the retention deletion uses
Feature 008 §8c's no-code path, which D10 rehearses.

- **Owner only**, omitted for co-approvers (Feature 009 §0a).
- **It acts on exactly what was confirmed.** Deletion is irreversible,
  and `deletePhotos` needs each photo's paths. So it first reads every
  matching row: `fetchMatchingRows` pages through the Library's set by
  `(created_at, id)`, 500 rows a page, each page with its own count,
  until a page holds all its count (the same stop rule as Feature 014
  §2b, robust to any row cap). Then it confirms **that** number:
  "Permanently delete 812 photos (Status: Rejected)? Their original
  files are deleted too. This cannot be undone." Then it calls
  `deletePhotos` on those rows. A photo that came to match after the
  read is not deleted.
- **`deletePhotos` gains an optional progress callback**, called after
  each chunk of 50 with (done, total). Nothing else in it changes: its
  order (original, display copy, row, each confirmed gone), its
  breaker and its sweep stay exactly as Feature 006 T3.6 left them.
- **While it runs:** the selection row shows "Deleting… 150 of 812",
  every Library control is disabled, and leaving the page raises the
  browser's own leave-page prompt (a `beforeunload` handler, only
  while running). An interrupted run is safe by construction: no row
  goes before its files.
- **After:** failures are reported through the existing delete notice,
  grouped by reason; the sections reload and counts refresh (§4e).

**P10 is a planner's call, and the organizer can drop it at the S1
review (02-12)**, when W1 is specced. Dropping it changes nothing for
S1.

## 8. Interfaces

**`src/lib/review/library.ts`** (new; pure except the two reads):

```ts
export type LibraryFilters = {
  status: "all" | "approved" | "rejected";
  slideshow: "any" | "yes" | "no";
  search: string;
  sort: "newest" | "oldest";
  /** A local calendar day, "YYYY-MM-DD", or null for any day (P5). */
  day: string | null;
};
export const defaultLibraryFilters: LibraryFilters;

/** [from, to): local midnight to the next local midnight, as ISO instants. */
export function localDayRange(day: string): { from: string; to: string };
/** The local calendar day of an instant, parsed as Feature 011 §2 does. */
export function localDayOf(instant: string): string;
/** Each local day from first to last, in order, at most `max` (the latest ones). */
export function daysBetween(first: string, last: string, max?: number): string[];
/** A literal ILIKE pattern for the search, or null for none (§2c). */
export function likeTerm(search: string): string | null;

/** The only definition of the Library's set for one event (§2a). Event first. */
export function narrowToLibrary<Q>(q: Q, eventId: string, f: LibraryFilters): Q;
/** Its client-side mirror, for live updates. */
export function matchesLibrary(p: Photo, f: LibraryFilters): boolean;
/** Keyset condition for "Load more" in the Library's sort (§6). */
export function libraryAfter(last: Cursor, sort: LibraryFilters["sort"]): string;

export type MatchingAction = "removeFromSlideshow" | "reject" | "delete";
/** What "all matching" may offer under these filters (P1, P2). */
export function allMatchingActions(f: LibraryFilters, owner: boolean): MatchingAction[];
/** The filters in words, for the confirmation (§4e). */
export function describeFilters(f: LibraryFilters, dayLabel: (day: string) => string): string;
/** The confirmation and the result sentences (§4e). */
export function confirmMatching(a: MatchingAction, count: number, filters: string): string;
export function describeMatching(a: MatchingAction, confirmed: number, changed: number | null): string;

/** The earliest and latest Library photo, as local days (§2b). */
export function fetchLibraryDays(supabase: Db, eventId: string): Promise<{ ok: true; days: string[] } | { ok: false }>;
/** Phase B: every matching row, paged with a per-page count (§7). */
export function fetchMatchingRows(supabase: Db, eventId: string, f: LibraryFilters): Promise<{ ok: true; rows: Photo[] } | { ok: false }>;
```

`narrowToLibrary`'s type parameter stands for supabase-js's filter
builder; the implementer types it from the installed library.
`sections.ts` re-exports `LibraryFilters`, `defaultLibraryFilters` and
`matchesLibrary` from here, so existing imports keep working.

**`src/lib/review/keyset.ts`:** `beforeCursorFilter(c)` (strictly
before in `(created_at, id)`).

**`src/lib/review/decidePhoto.ts`:**

```ts
export async function decideMatching(
  supabase: Db,
  args: { eventId: string; filters: LibraryFilters; action: "removeFromSlideshow" | "reject" },
): Promise<{ outcome: "ok"; changed: number | null } | { outcome: "error"; message: string }>;
```

**`src/lib/review/decisionRule.ts`:** `settled(changedAt: number |
null, now: number, dwellMs?)`, true when nothing changed or at least
`dwellMs` has passed. `cardReady` in `PhotoManager` combines it with
the landing rule.

**`src/lib/review/selection.ts`** (new, pure):

```ts
/** "Select all shown": the held ids whose image is shown, and how many were left out (§3). */
export function selectShown(held: string[], isShown: (id: string) => boolean): { ids: Set<string>; notShown: number };
/** Whether to offer "Select all N matching" (US-63, P2). */
export function offerAllMatching(a: { owner: boolean; selected: number; shown: number; count: number }): boolean;
```

**`src/components/manage/deletePhotos.ts`** (Phase B):
`deletePhotos(supabase, photos, opts?: { onProgress?: (done: number,
total: number) => void })`.

**`src/components/manage/constants.ts`:** `NEEDS_REVIEW_PAGE_SIZE =
48`, `LIBRARY_PAGE_SIZE = 48`.

**`PhotoManager.tsx`:** the day control in the Library toolbar; the
three selection rows; the all-matching selection state (`{ kind:
"ids" } | { kind: "allMatching" }`); the loaders through
`narrowToLibrary` and keyset; the layout effect and `cardReady`. Every
new control sits in a plain wrapper hidden below `lg` (`PROJECT.md`,
"Hide on a plain wrapper").

> **Added 2026-12-06 (built in T4.7):**
> - `countMatching(supabase, eventId, filters, action)`, in
>   `decidePhoto.ts`: one `HEAD` count with the write's own filters and
>   its expected-status precondition (§4e's box).
> - `confirmMatching`'s optional fourth argument, the total matching,
>   used for "(N of the M matching already are.)".

## 9. Verification (US-66)

### 9a. Unit tests (`npm test`), written first

- `library.test.ts`, run under a fixed non-UTC zone with a
  daylight-saving change (set `process.env.TZ`, e.g.
  `America/Chicago`, at the top of the file; if Node does not apply a
  run-time change, set it for the run in the test script):
  - `localDayRange` on an ordinary day and across the 2027-03-14
    change (23 hours); `localDayOf` on REST and realtime formats of
    the same instant, either side of local midnight;
  - `daysBetween`: one day, four days, a span over 31;
  - `likeTerm`: plain; `%`, `_`, `\` escaped; `*` removed; blank;
  - **agreement:** for every combination of filters over a fixed set
    of ~40 rows (statuses, slideshow flags, names with `%` and `_`,
    times either side of local midnights), the rows `narrowToLibrary`
    returns from `src/test/modelSupabase.ts` are exactly those
    `matchesLibrary` accepts; every query begins with the event;
  - `libraryAfter` in both sorts, with ties on `created_at`;
  - `allMatchingActions` for each filter combination, owner and not;
    never Approve, Restore or Add;
  - `describeFilters`, `confirmMatching`, `describeMatching` (equal,
    fewer, more, unknown).
- `decidePhoto.test.ts`: `decideMatching` against the model with two
  events: only this event's rows change; only those in the expected
  state; the count is what changed; an error is reported.
- `keyset.test.ts`: `beforeCursorFilter`.
- `decisionRule.test.ts`: `settled` at 399 and 400 ms; null.
- `selection.test.ts`: `selectShown`; `offerAllMatching`.
- Phase B: `fetchMatchingRows` with the model capped at 1,000 rows and
  at 300 (it gets every row either way; a missing count is a failure);
  `deletePhotos`' progress calls, against `fakeSupabase`.

`src/test/modelSupabase.ts` gains top-level `gte`, `lt` and `gt`,
`ilike` with Postgres's escapes, `update(…, { count })`, and an
optional row cap that truncates a read's rows but not its count, as
PostgREST does.

### 9b. The fake (`test/layout/net.ts`)

- Top-level `gte`, `lt`, `gt` and `ilike` filters.
- A `photos` PATCH answers `Prefer: count=exact` with a
  `Content-Range` of the changed rows.
- **The event lock:** a `photos` PATCH with neither an `id` filter nor
  an `event_id=eq.` filter is answered 400, like an `events` PATCH
  without an `id` (Feature 010 T5.6a). A guard row proves it.
- **The row cap:** every `photos` GET returns at most 1,000 rows (the
  provider's default, Feature 014 §1b), with the count unaffected.
  Every existing row must stay green; if one does not, it was relying
  on more than the provider would return, and that is a finding.
- `holdImages` and `failImages` take an optional path pattern, so a
  row can hold or fail some cards' images.
- Phase B: `GET /rest/v1/photo_originals` (empty), the Storage
  `remove` call, `DELETE /rest/v1/photos` by ids, and
  `rpc/orphan_originals` (empty), enough for one small end-to-end
  deletion.

### 9c. Layout rows (`npm run test:layout`), written red

New fixture scenarios: **`curation`** (about 220 approved photos over
three local days in the fixture's zone, ~150 in the slideshow, a
few rejected, plus pending ones; the browser's `timezoneId` set to
the same zone) and **`bigqueue`** (about 120 waiting). Desktop
projects unless stated.

| Row | Requirement |
|---|---|
| Needs review shows 48 cards and "Load 48 more"; the top-up loads 48 | US-61 (P3) |
| "Select all shown" with two cards' images held and one failed: 45 selected, the row says 3 haven't loaded; the held ones load; "Select all shown" now selects them | US-60 (P4) |
| The first card's box is identical before a tick, after it, after "Select all shown" and after "Clear", in all three grids | US-60 (P6) |
| A card decided elsewhere over realtime: a click on the card that slid into its place at ~100 ms does nothing; at ~500 ms it acts | US-61 (P6) |
| Approve on a card, then a second click where it was ~100 ms after the response: one write | US-61 (P6) |
| The day control lists the three fixture days in order and "Any day"; choosing one sends `created_at=gte.` and `lt.` at that day's local midnights; the count and cards follow | US-62 (P5) |
| A day whose first photo arrives after the page opened is offered when the control is next focused | US-62 |
| "Select all 212 matching" appears only once every shown card is selected and more match; never in Needs review; not for a co-approver (once Feature 009 T5.3's scenario exists) | US-63 (P2) |
| With all matching selected: Remove and Reject only, with the note; "Rejected" status hides both; "In slideshow: No" hides Remove | US-63 (P1) |
| Cancel on the confirmation sends nothing | US-63 (P7) |
| Accepting sends exactly one PATCH: `event_id=eq.` first, the filters, `status=eq.approved`, `in_slideshow=eq.true` for Remove, `Prefer: count=exact`, no `id=in.`, and the patch body | US-63 (P9) |
| The result sentence for equal, fewer and more (the fake's count), and the error case keeping the selection | US-63 |
| After it: one first-page read each for the Library and the slideshow section, the counts refreshed, and a click on a reloaded card at ~100 ms ignored | US-63, US-61 (P7) |
| A filter change, and unticking one card, end the all-matching selection | US-63 |
| A search containing `%` and `_` sends them escaped | US-63 (P11) |
| Slideshow section and Library (both sorts): cards removed in the database without realtime, then "Load more" shows every remaining card, none skipped | US-64 (P8) |
| Phones: no "Select all", no day control, no selection row; Feature 010's rows unchanged | US-60 |
| **Phase B:** Delete offered for all matching to the owner only; the confirmation names the exact count and "cannot be undone"; cancel sends nothing; accepting deletes the 60 counted rows in two chunks with "Deleting… 50 of 60" shown, and a row that came to match after the count is not deleted | US-65 |

**Red first:** each row is run against today's code and its failure
recorded before the code is written. The two hazard rows (P6) fail
today. A row that cannot pass is a spec problem: stop and come back
to the planner.

### 9d. Rehearsed once, at the dry run — P12

If Phase A is live by the staff weekend, the owner rehearses day-3
curation on the dry-run event during D7 (the owner's controls), about
three minutes: filter to one day and "In slideshow: Yes", "Select all
matching", take them off, watch the TV cut through, then put one page
back with "Select all shown" and "Add to slideshow". Note any stall on
the laptop (§4f). This is S1's day-3 procedure, run once before S1
relies on it; nothing is asked of the organizer outside the dry run.

### 9e. What is not checked before S1

The real day-3 volume on the live project, and a co-approver's view
of the controls until Feature 009 T5.3 adds its scenario.

## 10. Phones and co-approvers

- **Phones:** nothing changes below `lg`. Every new control is inside
  a plain wrapper hidden there; phones have no grids (Feature 010 P9)
  and a read-only Library (Feature 004 US-16).
- **Co-approvers** (after Feature 009 T5.3): "Select all shown" and
  every page-level bulk action, as today; no "Select all matching"
  (P2); no Delete of any kind (Feature 009 §0a).

## 11. Provisional defaults

"Confirm" rows change what the organizer can do and go to them (T0.1).
"Planner's call" rows are recorded and need no answer.

| # | Default (recommended) | Main alternative | Why the default | Status |
|---|---|---|---|---|
| P1 | **"All matching" only takes photos off the screen**: Remove from slideshow and Reject (and the owner's Delete, Phase B). Never Approve, Restore or Add | Also "Add to slideshow" for all matching, a quick undo of a curation slip | Photos pulled from the TV for cause look exactly like curated ones (§1e); adding all matching would put them back unseen | **Confirmed 2026-12-06** by the organizer |
| P2 | **"Select all matching" is the owner's alone**; co-approvers keep "Select all shown" | Co-approvers too, so any reviewer can do the day-3 clear-out | One slip empties the TV in front of the room, and P1 makes putting back a page at a time; the owner is on site throughout (Q4) | **Confirmed 2026-12-06** by the organizer |
| P3 | Needs review and Library pages of 48; the slideshow section stays 16 | 24 | Feature 008 §5b's grid of 48; lazy loading bounds the bytes | Planner's call |
| P4 | "Select all shown" picks only photos whose image has loaded | Every card held | Approving a blank card is an unseen approval (Feature 010 US-43) | Planner's call |
| P5 | The Library's "Uploaded" filter by the device's local day, offering each day from the first upload to the latest | A "before this photo" cut; a date-time picker | §7's task is "day 1's photographs"; the laptop is at the venue | Planner's call |
| P6 | A fixed selection row; after a card leaves a grid, its cards ignore clicks for 400 ms | Mark decided cards in place (Feature 012 §11) | Covers the shifts a 48-card page makes common, the person's own double click included, without changing the top-up | Planner's call |
| P7 | All-matching actions are confirmed with the count and filters; results counted by the server; both sections reload; reloaded cards ignore clicks for 400 ms | No confirmation, as today's page-level bulk actions | Hundreds of photos and the TV at once | Planner's call |
| P8 | Slideshow and Library "Load more" by keyset (Feature 009 T1.13) | Keep offsets until after the course | These loaders are rewritten here anyway; the shared filter makes it about half a day | Planner's call |
| P9 | One filtered write for Remove and Reject, its expected status in its filter, the event first | Fetch every id and write by id | One request, no row cap, acts on what matches now, which is the safe direction | Planner's call |
| P10 | Delete all matching, owner only, built in the gap by 02-26 | Not built; the no-code path (Feature 008 §8c) | Retention deletion is one person's job; the no-code path stays the fallback | Planner's call; the organizer may drop it at the S1 review (02-12) |
| P11 | The name search matches literally | Wildcards as today | A bulk action keyed on a name must not catch other names | Planner's call |
| P12 | Day-3 curation rehearsed once on the dry-run event, inside D7 | No rehearsal: first used on S1's day 3 | Three minutes inside a sitting that already exists | Planner's call |

**Put to the organizer in plain words:**

1. When you pick "all matching" in the Library, for example all of
   Friday's photos that are on the TV, you will be able to take them
   all off the TV, or reject them all, in one go, but **not** put them
   all back on in one go. Putting photos on the TV stays something you
   do a page at a time (48 to a page), looking at them, because a photo
   someone pulled off the TV for a reason looks exactly like one you
   took off to make room. Is that right for you? (P1)
2. Should "all matching" be yours alone, or should your co-approvers
   have it too? Yours alone means one person can empty the TV by a
   slip, not five; theirs too means anyone can do the day-3 clear-out.
   (P2)

## 12. Plan placement, cost and capacity

**K4 in Feature 008 §15f's Comfortable tier.** Phase A live by **Fri
2027-01-15**, before the 01-20 cutoff. It depends on nothing in
flight. It changes `PhotoManager.tsx`, which Feature 012 Merge B
(`NowOnTv` props, its T5.4 residuals) and Feature 009 T5.3 (the `role`
prop) also change: whichever lands second rebases. If a lane frees in
December, it can start then. Phase B in the gap, by 02-26.

**Cost**, in lane-days under Feature 008 *assumption A2*:

| Part | Lane-days |
|---|---|
| The shared filter, day ranges, literal search, keyset helpers, `decideMatching`, `settled`, `selection.ts`, with their unit tests | 1.25 |
| Model and fake: filters, the filtered PATCH and its count, the event lock, image holds by path, the row cap | 0.5 |
| Layout rows, written red | 1.0 |
| Wiring: page sizes, day control and list, selection rows, Select all shown, all matching end to end, the settle interval, keyset loaders, the server's first pages | 1.75 |
| Cold review and rework | 1.0 |
| **Phase A** | **5.5 (1.1 lane-weeks)** |
| P12's rehearsal | minutes of the owner's time, inside D7 |
| Phase B: rows read, confirmation, progress, leave-page prompt, `deletePhotos`' callback, tests, fake routes, one end-to-end row, review | 2.25 (0.45 lane-weeks), **in the gap, not before the cutoff** |
| Organizer input (P1, P2) | ~5 minutes |

**Smallest form of Phase A, for the checkpoint: about 3.5 lane-days.**
The day filter, "Select all matching" with Remove and Reject (owner
only), its confirmation, write, result and reload, and their rows.
That is what day-3 curation needs. Cut, in this order:

1. Keyset for the slideshow section and the Library (~0.5 day):
   Feature 009 T1.13 goes back to "after the course".
2. "Select all shown" and the fixed selection rows (~0.75 day).
3. The larger pages (~0.25 day of the wiring). The settle interval
   goes **with** them: a 48-card Needs review never ships without it.

**Never cut:** P1's rule, the event lock and its guard row, the
confirmation, and the single definition of "matching".

**If K4 is cut entirely** (Feature 008 §15g, item 2, made concrete):

- **Day-3 curation is impractical.** About 200 photos off the TV is
  about 200 clicks in the Library's Select mode plus eight "Load more",
  or the slideshow section 16 at a time. S1's loop then grows towards
  an hour by day 3 (~62 minutes at 750 photos), and with it the time a
  newly approved photo takes to come up (Feature 011 US-52).
- **Grid approval stays 8 a page**, one click per photo.
- Retention deletion is unaffected: it has the no-code path.
- Feature 009 T1.13 stays deferred to after the course.
- The two existing grid hazards (§1d) stay. They are not new risk, but
  they are a path to an approval nobody aimed at.
- **Not a safety loss for S1** beyond that last point: pulling a photo
  works either way.

**Capacity.** Feature 008 §15g assumed K4-K6 at 2 lane-weeks, with no
split recorded. This feature's Phase A is 1.1; Features 014 (K5, 0.7)
and 015 (K6, 0.45) bring the January total to **2.25**, 0.25 over the
assumption. Feature 008 §15g is amended with the arithmetic (§13).
**Observation for the checkpoint, not a change to A2:** Feature 012's
Merge A, estimated at 4.0 lane-days, was specced and live on the same
day (2026-12-03), and C24 (1.3 lane-weeks) took three days.

## 13. Amendments this feature makes

Each is made in place, dated 2026-12-05, as part of writing this
feature (`CONSTITUTION.md`).

| Spec | What changes |
|---|---|
| `specs/004` requirements US-12, US-13 | "Load more" omits nothing in the slideshow section and the Library too; Select all shown, all matching and its rule, the day filter |
| `specs/004` design §1, §2, §3 | Page sizes; the shared filter and the day; keyset for both sections; the selection row; all matching and its write; the reload after it |
| `specs/008` design §5b, §7, §8c, §12c (D7), §15e, §15f, §15g | Specced as Feature 013; how day-3 curation is done and by whom; Phase B; the rehearsal; K4's row; the capacity arithmetic for K4-K6 |
| `specs/008` tasks, K4 | Specced; Phase A 01-15, Phase B 02-26 |
| `specs/009` design §5 table; tasks T1.13, T5.3 | All matching is the owner's; T1.13 done by this feature; T5.3 omits the all-matching controls for co-approvers |
| `specs/012` design §6, §11; requirements, "Out of scope" | T1.13 taken; the settle interval covers the click, not the move; K4 specced |
| `specs/PROJECT.md` | "Organizer screens on phones": the desktop grids' rules (selection row, settle interval); a new short section, "Bulk actions on photos nobody has looked at" (P1's rule); "Automated checks": the fake's event lock and row cap |

Deliberately **not** amended: **`CONSTITUTION.md`** (no reach or cost
change); **Feature 010**, whose phone layout is untouched; **Feature
011**, which already handles a run of removals.

## 14. Deliberately not designed here

- **Thumbnails** (Feature 004 §5; Feature 008 W4).
- **Marking decided cards in place** (Feature 012 §11; §5 above).
- **Recording why a photo left the TV** (§4b).
- **Coalescing realtime bursts** on the event page (§4f). Revisit if
  the rehearsal shows the laptop stalling.
- **Bulk download** (Feature 008 W1), which can reuse "all matching"
  as its selection when it is specced.
- **A day filter in Needs review or the slideshow section.**
