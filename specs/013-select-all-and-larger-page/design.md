# Design: Select All, and a Larger Review Page

Satisfies `requirements.md` US-60 to US-66, and US-67 to US-69 (§15,
added 2026-12-11; specced, build awaiting the organizer's agreement),
and US-74 (§16, added 2026-12-11; agreed by the organizer 2026-12-11,
not built).
Every section names the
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
  in the database, so there is no ordering to get wrong. *Re-checked
  2026-12-10 for Phase B:* it needs none either. Every deletion path is
  already the owner's alone in the database (§7f), and a deletion has
  to go through the Storage API, which a database function cannot call
  (§7a).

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

> **Amended 2026-12-11 (T6.6; specced, build awaiting the organizer's
> agreement).** The row gains the section's name, a summary in every
> state ("Nothing selected" when idle), and "Clear" moves to sit right
> after the summary. The Library's "Done" becomes "Cancel selection".
> See §15b-§15c. Until built, the text above is what is live.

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
- ~~Until Feature 009 Phase 5 adds the page's `role` (its T5.3), only the
  owner can open the event page, so the control simply renders. T5.3
  gains this omission (§13).~~ *Corrected 2026-12-10:* Feature 009
  Phases 3-5 are live, so co-approvers open this page. The server page
  decides the role with `roleForEvent()`: the owner is
  `events.organizer_id = auth.uid()`, and anyone else is an approver
  only if they hold a place. `ManageEventView` passes `owner` and
  `canDelete` to `PhotoManager`, both `role === "owner"`. Phase A
  gates on `owner`, and a layout row checks a co-approver gets no
  offer.
- **Delete is the exception to "not a security boundary".** Deleting is
  refused to everyone but the owner by the database itself (§7f).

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
>
> **Wording, 2026-12-11 (T6.6, US-68; specced, build awaiting the
> organizer's agreement):** the Library's **filter** leaves the TV
> words. Its options become **Slideshow: Any / In / Not in**, and its
> words in a question become **In the slideshow / Not in the
> slideshow**. The "On the TV" section and the Take off TV / Put back
> on TV actions keep their names (§15d).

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

## 7. Delete all matching: Phase B (US-65) — P10, P13, P14

> **Rewritten 2026-12-10 (planner role), against `main` at `592f282`.**
> **The organizer decided on 2026-12-10:**
> - build Phase B now, not after the S1 review;
> - P10 stays owner-only;
> - T4.10 ships in the same push;
> - deploy if the cold review passes.
>
> The planner holds the deploy until Feature 012 T9.4 has passed
> (tasks T6.5). The 2026-12-05 text was right about the order of
> deletion and the owner-only rule. It changes here in seven places:
> - it read by `(created_at, id)`; it now reads by `id`, with Feature
>   014's walk (B2);
> - it deleted "exactly what was read"; it now leaves alone what
>   stopped matching (B3);
> - one OK confirmed it; the count is now typed back (B4, P13);
> - it did not mention the TV; the question now names it (B5);
> - it did not say pending photos are outside it (B6);
> - it did not say how the server refuses a co-approver (B1, §7f);
> - it left reporting and recovery loose (B7-B9).
>
> Feature 008 §8c's no-code path stays the fallback for the retention
> date.

**When:** built 2026-12-10, deployed after Feature 012 T9.4 passes. It
is used at the retention date (~2027-03-21), and whenever the owner
wants to clear a filtered set, such as every rejected photo. It is not
needed for S1. If it is not live, or fails, the retention deletion uses
Feature 008 §8c's no-code path.

### 7a. What the code does today (read 2026-12-10, `main` at `592f282`)

- **Who is the owner.** The server page decides it with
  `roleForEvent()` (`src/lib/approver/access.ts`):
  - the owner is `events.organizer_id === user.id`;
  - an approver is anyone else holding a place in `event_approvers`;
  - anyone else gets `notFound()`.

  `ManageEventView` passes `canDelete` and `owner` to `PhotoManager`,
  both `role === "owner"`. Every Delete control is in the Library and
  sits behind `canDelete`. "Select all matching" is behind `owner`
  (`offerAllMatching`, `allMatchingActions(f, owner)`, which returns
  `[]` for anyone else).
- **What the database refuses.** These are the policies Phase B relies
  on. It adds none.

  | Request a deletion makes | Policy | Who may |
  |---|---|---|
  | `photos` DELETE | "organizers delete photos on their events" (`20260913000000`) | owner, by identity, `to authenticated` |
  | `storage.objects` DELETE, bucket `photos` | `20260921000000` | owner, by identity |
  | `storage.objects` SELECT, bucket `photos` (`remove()` needs it) | `20261005000000` | owner, by identity |
  | `storage.objects` DELETE and SELECT, bucket `originals` | `20261201000000` | owner, by identity |
  | `photo_originals` SELECT | `20261201000000` | owner, by identity; nothing for `anon` |
  | `owner_objects_present()`, `orphan_originals()` | `20261202000000` | execute for `authenticated` only; raise 42501 unless the caller owns the event |

  None of them uses `can_moderate_event()`. An anonymous co-approver
  session carries the `authenticated` role but never the organizer's
  uid, so it matches none (`PROJECT.md`, Access control rule 2).
  `test/db/cases.sql` already proves most of this for a co-approver.
  §7h adds a case for the requests Phase B makes, for every kind of
  caller.
- **How deletion removes files: `deletePhotos`**
  (`src/components/manage/deletePhotos.ts`, Feature 006 T3.6). Chunks
  of 50. For each chunk, in order:
  1. read the reservations (`photo_originals`);
  2. remove the originals, confirming any `remove()` did not report
     with `objectsPresent()`;
  3. remove the display copies, probing any `remove()` did not report
     at the public endpoint;
  4. delete the rows, only for photos whose files are confirmed gone.

  Then, once, however the run ended, the orphan sweep for each event.

  It stops early when:
  - the reservation read fails;
  - Storage returns an error;
  - an original or a display copy is refused;
  - five probes in a row are inconclusive.

  Every photo ends up in `deletedIds` or in `failures` with a reason.
  A database function cannot do this instead: deleting a
  `storage.objects` row does not delete the stored bytes, so files must
  go through the Storage API, from the owner's session.
- **How the Library reloads: `reloadFirstPages()`.** It reads the
  Library's first page (through `narrowToLibrary`, under
  `filtersRef.current`) and the slideshow section's first page, in
  parallel. It replaces both sections' items and counts, resets
  `libraryExhaustedGen`, and bumps both epochs, so the reloaded cards
  ignore clicks for 400 ms (P7). The top-up (Feature 011 T4.6, Feature
  012) refills an emptied section by itself, and `mergeLoaded` keeps
  that harmless next to a reload.
- **`reconcileAfterDelete(ids)`** drops the ids from all three
  sections and every selection, from the phone's "On the TV" tiles
  (`reconcileDeleted`) and the now row (`goneNow`), and schedules a
  count refresh. The page's realtime subscription is filtered, so it
  probably receives no deletions (`PROJECT.md`, Realtime). The page
  learns of its own deletions from `deletedIds`, not from an echo.
- **How the screens learn of a deletion.** A slideshow's refresh
  (Feature 014) reads its member ids every 30 s while visible, gives up
  on a refresh after 25 s, and applies a removed id through Feature
  011's rotation. A photo deleted while on the TV leaves at that
  refresh. Until then, a screen that reaches it shows a blank slide:
  `Slideshow.tsx` has no image-error handling. This is true of a single
  deletion today, and Phase B does not change it. Members' phones drop
  a deleted tile at their next refresh or when tapped
  (`decidePhoto` reads back "gone").
- **All matching today.** `allMatching` state, `allMatchingActive`
  (derived from the filters), `matchingBusy`, `bulkAllMatching()`
  (count with `countMatching`; stop if `filtersRef.current !== f`;
  `confirm`; `decideMatching`; notice; clear; reload). `SelectionRow`
  draws the row, at a fixed 52 px. The T4.10 residual is still open:
  `filtersRef` changes only at the search's 350 ms commit.

### 7b. Decisions (planner, 2026-12-10)

Each takes the safer option for an irreversible action. None needs the
organizer, because none takes anything away from what they asked for.

- **B1. Owner-only is enforced by the database, and the page only
  hides.** The page offers Delete in the all-matching row only when
  `owner && canDelete` (both `role === "owner"`). The server already
  refuses everyone else at every step (§7a). There is no new policy,
  and no migration. §7h proves the refusals, request by request, for
  a co-approver, a session holding no place, another account and a
  guest, with the owner as the contrast. The live check of the same
  thing as a real co-approver stays Feature 009 T5.4 and T6.1,
  unchanged.
- **B2. Read the rows by `id`, with Feature 014's walk.**
  `fetchMatchingRows` pages through `narrowToLibrary` (event first)
  with `.select("*", { count: "exact" })`, `.order("id")`,
  `.limit(500)` and `.gt("id", last)` after the first page. Its rules
  are `pagedMembers`' (`src/lib/slideshow/membership.ts`), copied, not
  shared, so Feature 014's live module is not edited in this push:
  - a page holding at least its own count ends the walk (the count
    includes `id >`, so it counts what is left);
  - an empty page ends it only when its count is 0, and fails it
    otherwise;
  - a missing or non-finite count fails it;
  - an id that does not advance fails it;
  - more than `ceil(count / first page's length) + 1` pages fails it.

  *Why `id` and not `(created_at, id)`:* it is a single unique key, it
  needs no `or()` cursor, and its stop rule is already proven live. The
  order of deletion does not matter.
- **B3. Each group is re-checked just before it is deleted.**
  `deletePhotos` gains an optional `stillMatching(ids)` hook, called
  with each chunk's ids before that chunk's first step. The caller
  answers with `matchingIds()`: the same filters, event first,
  `.in("id", ids)`.
  - Ids it leaves out are not touched, and are reported as left alone.
  - A failed check keeps that chunk and the rest, and ends the run, as
    a failed reservation read does.

  *Why:* the person confirmed, say, "every rejected photo". If a
  co-approver restores one during a two-minute run, deleting it would
  destroy a photo someone has just decided to keep.

  *The window that remains:* the second or so between the check and
  that chunk's files going. A precondition on the row step would not
  close it, because the files are already gone by then, and it would
  leave a broken image. Accepted.

  *Cost:* one small read per 50 photos.
- **B4. The count is typed back (P13).** The question is a
  `window.prompt`: §4e's sentence, then "Type 812 to delete them." The
  answer counts only if it is that number. Spaces and commas are
  ignored, so "1,800" counts for 1800.
  - Cancel changes nothing and says nothing.
  - Anything else changes nothing and says "Nothing was deleted: the
    number typed didn't match."
  - Both keep the all-matching selection.

  *Why:* one slip of the filters ("Any day" for Friday) and one OK
  would destroy a whole event, originals included, beyond recovery.
  Typing the number forces it to be read. Page-level Delete (at most
  48 photos) keeps its plain `confirm`.
  *Amended 2026-12-11 (T6.6, US-69; specced, build awaiting the
  organizer's agreement):* page-level Delete of **10 or more** photos
  also asks for the typed count. Fewer than 10, and a card's own
  Delete, keep the plain `confirm` (§15e, P15). The owner's check
  showed why: once every matching photo is on the page, the
  all-matching offer goes, and the same deletion was one OK away.
- **B5. The question names the TV.** When some of the rows are approved
  and on the TV, it adds: "12 of them are on the TV now. Take them off
  the TV first if the room is watching." This is because of §7a's blank
  slide. At the retention date no TV is running and the sentence does
  not appear.
- **B6. Photos waiting for review are not included.** The Library
  excludes pending photos, and "all matching" is the Library's set.
  Widening it would bring "all matching", with a destructive action,
  into Needs review, which this feature keeps free of it. So "every
  photo of an event" means every photo in the Library.
  - At the retention date, Needs review should already be empty
    (Feature 008 T6b.2 empties event 1's queue by 02-12).
  - If it is not, the owner decides what is left, 48 at a time with
    "Select all shown", or uses the no-code path, which deletes
    everything.
- **B7. What is locked while it runs.** Every control in the Library is
  disabled:
  - the search box and the four selects;
  - Select / Done (to be labelled "Cancel selection" while selecting,
    §15b);
  - the selection row's buttons;
  - "N new · Show" and Load more;
  - every card button and selection box.

  Every Delete control on the page is in the Library, so this also
  stops a second deletion. Needs review and the slideshow section stay
  live: a decision on a photo the run has just deleted reads back
  "gone", as today.

  A `beforeunload` handler is added for the run only, and calls
  `preventDefault()`. *Accepted:* an in-app link (Review one at a time,
  the header) does not raise it. The run carries on in the tab and
  finishes, and its report is lost. That is safe, because no row goes
  before its files. A second run started after coming back is safe
  too: an already-gone file probes "absent", and an already-gone row
  counts as deleted.
- **B8. Afterwards, the selection always ends.** This holds whether the
  run succeeded, partly failed, or threw. A destructive selection does
  not stay armed. Failed photos still match, so a retry is "Select all
  shown", then "Select all N matching", then Delete, once the cause is
  fixed. The notice says so.
- **B9. Progress.** `deletePhotos` gains an optional
  `onProgress(done, total)`. `done` is the photos handled so far,
  deleted, failed or left alone, so it equals the chunk's end. It is
  called once for each chunk that reaches the end of its row step,
  including a chunk the re-check emptied. It is not called for a chunk
  that ended the run before its row step (a failed re-check or
  reservation read, or a Storage error). The row shows "Deleting… 0 of
  812" from the start, then each call's figures.
- **B10. Rows are deleted by id, with no event filter.** `deletePhotos`
  deletes `.in("id", ids)`, as it always has. The ids were read under
  `event_id = eventId`, and are uuids. `PROJECT.md`'s "name the event
  first" governs a **filtered** write, and this is not one. The read
  and the re-check both name the event first.
- **B11. The T4.10 guard covers both all-matching actions.** One
  function, `setAllMatchingNow(v)`, is the only way all matching starts
  or ends. It writes a ref and the state in the same handler.
  `bulkAllMatching` and the new `deleteAllMatching` capture the ref at
  the click. After their first await, the count or the read, they stop
  quietly, with no dialog and no write, if either of these has changed:
  - `allMatchingRef.current`, which closes the search's 350 ms gap;
  - `filtersRef.current`, T4.9's check, which stays.

### 7c. The flow (`deleteAllMatching` in `PhotoManager.tsx`)

1. Return at once unless all matching is active, nothing else is running
   (`matchingBusy`, the run state) and `owner && canDelete`.
2. Capture `f = filters` and `sel = allMatchingRef.current`. Clear both
   notices. Set `matchingBusy`.
3. `read = await fetchMatchingRows(supabase, eventId, f)`.
4. If `filtersRef.current !== f` or `allMatchingRef.current !== sel`,
   stop: no prompt, nothing deleted (B11).
5. `!read.ok`: decision notice "Couldn't read those photos. Check your
   connection and try again. Nothing was deleted." Keep the selection.
6. No rows: "None of the matching photos is left to delete."
7. `typed = prompt(deleteConfirmation(n, describeFilters(f, dayLabel),
   onTv))`, where `n = rows.length` and `onTv` counts rows that are
   approved and `in_slideshow`. If `typed === null`, stop. If
   `!typedCount(typed, n)`, stop with the B4 notice.
8. Run state `{ done: 0, total: n }`, which locks the Library (B7),
   arms the leave-page prompt, and shows the progress in the row.
9. `deletePhotos(supabase, rows, { onProgress, stillMatching: (ids) =>
   matchingIds(supabase, eventId, f, ids) })`, inside a `try`. A throw
   gives the delete notice "Delete stopped unexpectedly. Refresh the
   page to see what was removed.", with its message, as `runDelete`
   does.
10. `await reloadFirstPages()`, then
    `reconcileAfterDelete(result.deletedIds)` for the tiles, the now
    row and selections. Reload first, so the grid does not flash
    empty. Then `void refreshCounts()`.
11. Report (§7e). End all matching and clear the page selection through
    `setAllMatchingNow(null)` (B8). Clear the run state and
    `matchingBusy`, in a `finally`.

### 7d. `deletePhotos`' options

```ts
export type DeleteOptions = {
  /** After each chunk that reached its row step: photos handled so far, and the total (§7b B9). */
  onProgress?: (done: number, total: number) => void;
  /**
   * Before each chunk's first step: which of these ids may still be deleted, or null
   * when that could not be checked (§7b B3). Ids left out are not touched and are
   * returned in `skippedIds`. null keeps this chunk and the rest, with
   * REASON_MATCH_NOT_CHECKED, and ends the run; the sweep still runs. An empty set
   * makes no request for that chunk.
   */
  stillMatching?: (ids: string[]) => Promise<Set<string> | null>;
};
export async function deletePhotos(supabase, photos, opts?: DeleteOptions): Promise<DeleteResult>;
// DeleteResult gains `skippedIds?: Set<string>`, present only when `stillMatching` was given.
export const REASON_MATCH_NOT_CHECKED =
  "Could not check that this photo still matches your filters, so it was kept. " +
  "Nothing was lost or changed. Try again.";
```

Nothing else changes: the four steps, the breaker, the stop rules, the
sweep, every reason's wording, and the result for a call with no
options. Every photo ends up in exactly one of `deletedIds`, `failures`
and `skippedIds`.

### 7e. What the owner is told

- **Nothing failed:** the decision notice says
  `describeDeleteMatching(...)`:
  - "Deleted 812 photos."
  - "Deleted 811 photos. 1 had changed or gone since you confirmed, and
    was left alone." (and "were" for more than one)
- **Anything failed:** the delete notice (red, persistent, in the
  Library), and no decision notice:
  - summary: "Deleted 790 of 812 photos. 22 could not be deleted; the
    reasons are below. Once the cause is fixed, select them again and
    delete.", followed by the left-alone sentence if any were;
  - reasons: `summarizeFailures`, grouped, most common first, as
    today.

### 7f. Security: who can delete, in the page and on the server

- **The page.** Delete appears in the all-matching row only for the
  owner (`allMatchingActions(f, true)` ends with `"delete"`, and the
  page also requires `canDelete`). A co-approver never sees "Select all
  matching" (P2), so never reaches it. Every per-card and page-level
  Delete is already omitted for them (Feature 009 T5.3). A guest cannot
  open the page at all.
- **The server.** Suppose a co-approver crafts each request from the
  console:
  - the read succeeds, because they may already read every photo of
    their event (Feature 009);
  - the reservations read returns nothing, so no original is touched;
  - `remove()` on either bucket deletes nothing;
  - the probe then finds the file present and keeps the row;
  - a direct `DELETE` on `photos`, by ids or by event, matches nothing;
  - the two functions raise 42501.

  A guest (`anon`) gets nothing from any `to authenticated` policy, has
  no privilege on `photo_originals`, and cannot execute either function.
  A session holding no place, or another account, is in the
  co-approver's position without even the read.
- **What proves it:** §7h's `test:db` case, written first and seen
  passing on the current policies. Then a temporary permissive DELETE
  policy is seen to break it, and is removed (US-66: "a check of
  behaviour that already exists SHALL be seen failing against a
  deliberate breakage").

### 7g. Recovery: the Library, the slideshow section and the TV

- **The owner's page:** step 10 reloads both sections and refreshes
  counts. The reloaded cards ignore clicks for 400 ms. An emptied
  Library says "Approved and rejected photos will show up here."
- **The TV and other screens:** at their next refresh, which runs every
  30 s while the screen is visible, so within about a minute even if
  one refresh hangs and is abandoned at 25 s (§7a). A blank slide for a
  deleted photo is possible until then. B5 warns about it.
- **Members' phones:** at their own refresh, as for any deletion.
- **Storage:** freed as each chunk's files go. The orphan sweep runs
  once at the end, per event. At the retention date the upload windows
  are long closed, so no original can land after the sweep: a direct
  upload is re-checked when it completes (`PROJECT.md`, "An object can
  land after its check").

### 7h. Verification (supersedes §9's Phase B lines)

**Unit tests (`npm test`), written first and seen failing** (tasks T6.1
says how each fails):

- `library.test.ts`:
  - **`allMatchingActions`:** the owner gets `"delete"`, last, under
    every filter combination, and a co-approver never does. This
    replaces the case "does not offer Delete before Phase B".
  - **`fetchMatchingRows`, against `modelSupabase`** with two events,
    pending rows, and 1,200 Library rows for this event:
    - every row comes back, each once, under a row cap of 1,000 and of
      300;
    - none is pending, and none is from the other event;
    - with "Rejected" and a day set, exactly the rows `matchesLibrary`
      accepts;
    - zero matching gives `{ ok: true, rows: [] }`.
  - **`fetchMatchingRows`, against `fakeSupabase`:**
    - call shape: `eq("event_id")` first, `select("*", { count:
      "exact" })`, `order("id")`, `limit(500)`, and `gt("id", last)`
      from page 2;
    - a page with a null count, a read error, an empty page whose count
      is above 0, and an id that does not advance each give `{ ok:
      false }`.
  - **`matchingIds`:** the subset that still matches, with the event
    first. A read error gives null.
  - **`deleteConfirmation`:** the exact text:
    - with `onTv` 0, 1 and 12;
    - with "is"/"are" and "it"/"them";
    - ending in "Type N to delete them.".
  - **`typedCount`:** these count for 60: "60", " 60 ". "1,800" counts
    for 1800. These do not: "59", "6O", "", null, "60 photos".
  - **`describeDeleteMatching`:** all deleted; 1 and 2 left alone;
    some failed; failed and left alone; 1 photo.
- `deletePhotos.test.ts`, against `fakeSupabase`:
  - **`onProgress`, 120 photos:** called with (50, 120), (100, 120),
    (120, 120), in order. Each call comes after that chunk's row
    delete in the call log.
  - **`onProgress`, early stops:** a Storage error in chunk 1 gives no
    call. A refusal in chunk 1 gives exactly one call, (50, 120).
  - **`stillMatching`, the order:** called with each chunk's ids, before
    that chunk's reservation read.
  - **`stillMatching`, ids left out:** they appear in no Storage call,
    in no row delete, and not in `failures`; they are in `skippedIds`.
  - **`stillMatching`, an empty set:** no request for that chunk, and
    the next chunk still runs.
  - **`stillMatching`, null:** the chunk and the rest fail with
    `REASON_MATCH_NOT_CHECKED`, with no Storage or row call for them,
    and the sweep still runs.
  - **Accounting:** every photo is in exactly one of `deletedIds`,
    `failures` and `skippedIds`.
  - **No options:** the result has no `skippedIds` key, and **every
    existing case passes unchanged.**

**`test:db` (`test/db/cases.sql`; a new case, no migration):**

- One case, "Feature 013 T6.1: every request deleting all matching
  makes is refused to all but the owner".
- Fixtures as they are: `E1` owned by `O`, `t.seed_members()` giving
  `A` a place, `X` an anonymous session with none, `N` an account with
  none, `t.visitor()`. One reserved original is seeded in `E1`'s
  folder: `t.seed_object('originals', t.reserve('p_rejected'), 10)`.
- For each of `A`, `X`, `N` and the visitor:
  - `delete from public.photos where id in (p_shown, p_hidden,
    p_rejected) returning 1` deletes 0 rows;
  - `delete from public.photos where event_id = E1 returning 1` deletes
    0 rows;
  - `delete from storage.objects where bucket_id = 'photos' and name =
    E1/p1.jpg returning 1` deletes 0 rows;
  - `delete from storage.objects where bucket_id = 'originals'
    returning 1` (the seeded original): 0 rows;
  - `select count(*) from public.photo_originals` is 0 for `A`, `X` and
    `N`, and `permission denied` for the visitor;
  - `select public.orphan_originals(E1)` and
    `public.owner_objects_present('photos', array[E1/p1.jpg])` raise
    (42501 for `A`, `X`, `N`; `permission denied` for the visitor).
- After `t.reset()`, every row, object and reservation is still there.
- Then, as `O`, in the order `deletePhotos` uses:
  - `photo_originals` reads 1 row;
  - the original deletes 1 row;
  - `E1/p1.jpg` deletes 1 row;
  - the three photos rows by id delete 3 rows;
  - `orphan_originals(E1)` answers without raising.

  So the case cannot pass on fixtures that hold nothing.
- If a refusal in this harness is `permission denied` rather than 0
  rows, that is also a refusal. Record which, and assert that.
- **Breakage, by hand, not committed:** add `create policy t_break on
  public.photos for delete to authenticated using (true)` at the top of
  the case. The `A` row assertion must fail. Then the same `to anon`:
  the visitor's must fail. Remove both. Record both failures.

**The fake (`test/layout/net.ts`):**

- `GET /rest/v1/photo_originals` answers from an optional
  `scenario.originals` (default `[]`).
- `DELETE /storage/v1/object/{photos|originals}`, body `{ prefixes }`:
  - answers `[{ name }]` for each name still present, and marks it
    removed;
  - a photos object is present until removed, and an original while it
    is in `scenario.originals` and not removed;
  - recorded in `net.requests`, with the body;
  - `net.failStorageRemove(on)` answers 500.
- `DELETE /rest/v1/photos?id=in.(...)`, with `select=id` and
  `return=representation`:
  - removes those rows from `scenario.db`, and answers their ids;
  - **with no `id` filter it is a 400**, the event lock's delete half;
  - `net.holdPhotoDeletes()` holds the **next** such request only,
    until released, and can be armed again.
- `POST /rest/v1/rpc/orphan_originals` answers `[]`.
- **A guard row in `guard.spec.ts`** for each route, seen red first:
  the lock's 400, the remove answer, and the one-shot hold.
- No public-endpoint probe is needed, because `remove()` reports every
  present name. A row that triggers a probe is a finding, not a route
  to add.

**Layout rows (`test/layout/select.spec.ts`, desktop, `curation`;
"Rejected" gives 60 rows, 48 shown), written red:**

| Row | Requirement |
|---|---|
| **Amended row** "…offers Remove and Reject only, with the note (P1)": the owner's buttons are now exactly `["Select all shown", "Take off TV", "Reject", "Delete", "Clear"]`; Approve, Put back on TV and Restore still absent | US-63, US-65 |
| Under "Rejected", all matching offers Delete only (with Select all shown and Clear) | US-65 |
| A co-approver (`role=approver`): no offer after Select all shown, and no button named Delete anywhere in the Library section (extends the existing co-approver row) | US-65, B1 |
| The prompt names 60, "(Rejected)", "Their original files are deleted too", "This cannot be undone" and "Type 60 to delete them."; dismissing it sends no reservations read, no Storage call, no photos DELETE; the selection stays | US-65 (P13) |
| Typing "59": nothing deleted, "Nothing was deleted: the number typed didn't match.", the selection stays | US-65 (P13) |
| Under the default filters (280 matching, 147 on the TV): the prompt contains "147 of them are on the TV now."; under "Rejected" it has no such sentence | US-65 (B5) |
| Accepting with "60": the matching read starts with `event_id=eq.`; two chunks; with the second chunk's DELETE held, the row shows "Deleting… 50 of 60", the search, the four selects, Select/Done and every card button in the Library are disabled, and a cancelable `beforeunload` dispatched on `window` is `defaultPrevented`; released, the result is "Deleted 60 photos.", the 60 rows are gone from the fake, the 30 pending and every other row are not, and `beforeunload` is no longer prevented | US-65 (B7, B9) |
| A rejected row added to the fake after the read (with the first DELETE held) is in no Storage body, no DELETE and no re-check answer, and is still in the fake afterwards | US-65 |
| One of the second chunk's rows set to approved while the first DELETE is held: its path is in no Storage body, its id in no DELETE; the result is "Deleted 59 photos. 1 had changed or gone since you confirmed, and was left alone." | US-65 (B3) |
| One photo with a reservation: its `originals` remove comes before the `photos` remove of its chunk, and both before the photos DELETE | US-65 |
| `failStorageRemove()`: no photos DELETE; the red notice says "Deleted 0 of 60 photos.…" with one grouped reason naming the Storage error, and the not-attempted reason for the rest | US-65 (B8) |
| The matching read answered 500 (`failListReads`): "Couldn't read those photos.…", no prompt, nothing deleted, the selection stays | US-65 |
| Afterwards: one first-page read each for the Library and the slideshow section, counts refreshed, the all-matching selection ended, and a click on a reloaded card at ~100 ms ignored | US-65, P7 |
| A filter changed while the matching read is held (`holdListReads(/limit=500/)`): no prompt, no deletion request | US-65 (B11) |
| **T4.10, Delete:** hold the matching read, click Delete, type one letter in the search, release within 100 ms: no prompt, no deletion request | US-65 (B11) |

The phone rows stay as they are: nothing is added below `lg`.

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
/** Phase B: every matching row, paged by id with a per-page count (§7b B2). */
export function fetchMatchingRows(supabase: Db, eventId: string, f: LibraryFilters): Promise<{ ok: true; rows: Photo[] } | { ok: false }>;
```

> **Added 2026-12-10 (Phase B, §7):** in `library.ts`:
> ```ts
> export const MATCHING_PAGE = 500;
> /** Which of these ids still match, event first; null when the read fails (§7b B3). */
> export function matchingIds(supabase: Db, eventId: string, f: LibraryFilters, ids: string[]): Promise<Set<string> | null>;
> /**
>  * The prompt (B4, B5): confirmMatching("delete", count, filters); then, when onTv > 0,
>  * a space and "N of them are on the TV now. Take them off the TV first if the room is
>  * watching." ("1 of them is …", "Take it off …" for one); then "\n\nType N to delete them."
>  */
> export function deleteConfirmation(count: number, filters: string, onTv: number): string;
> /** Whether the typed answer is the count; spaces and commas ignored (B4). */
> export function typedCount(typed: string | null, count: number): boolean;
> /** The result sentence (§7e). */
> export function describeDeleteMatching(a: { confirmed: number; deleted: number; skipped: number; failed: number }): string;
> ```
> `allMatchingActions(f, owner)` ends with `"delete"` for the owner under
> every filter. `describeMatching` keeps its `"delete"` branch unused;
> deletion reports through `describeDeleteMatching`.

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
`deletePhotos(supabase, photos, opts?: DeleteOptions)`, with
`onProgress` and `stillMatching`; see §7d (amended 2026-12-10, which
added `stillMatching`, `skippedIds` and `REASON_MATCH_NOT_CHECKED`).

**`SelectionRow.tsx`** (Phase B): a `"danger"` tone for an all-matching
action button, and a way to show "Deleting… N of M" in place of the
count, with every button disabled, at the same 52 px.

**`PhotoManager.tsx`** (Phase B, T4.10): `allMatchingRef` and
`setAllMatchingNow`, the only writer of all matching (§7b B11);
`deleteAllMatching` (§7c); the run state, which locks the Library and
arms `beforeunload` (B7).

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

> **Added 2026-12-11 (T6.6, §15; specced, build awaiting the
> organizer's agreement):**
> - `library.ts`: `PAGE_DELETE_TYPED_MIN`, `pageDeleteNeedsCount` and
>   `pageDeleteConfirmation` (§15e); `describeFilters` says "In the
>   slideshow" / "Not in the slideshow" (§15d).
> - `SelectionRow.tsx`: a required `name` prop, the summary in every
>   state, "Clear" after the summary (§15c).
> - `PhotoManager.tsx`: the toggle's label, the filter's options and
>   `aria-label`, `bulkDelete`'s typed count (§15b, §15d, §15e).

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
- Phase B: *superseded 2026-12-10 by §7h*, which keeps these cases and
  adds the re-check, the typed count, the sentences and a `test:db`
  case. ~~`fetchMatchingRows` with the model capped at 1,000 rows and
  at 300 (it gets every row either way; a missing count is a failure);
  `deletePhotos`' progress calls, against `fakeSupabase`.~~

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
- Phase B: *superseded 2026-12-10 by §7h* (the same routes, plus a
  delete lock, a one-shot hold and a Storage failure switch).
  ~~`GET /rest/v1/photo_originals` (empty), the Storage
  `remove` call, `DELETE /rest/v1/photos` by ids, and
  `rpc/orphan_originals` (empty), enough for one small end-to-end
  deletion.~~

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
| With all matching selected: Remove and Reject only, with the note; "Rejected" status hides both; "In slideshow: No" (to be "Slideshow: Not in", §15d) hides Remove | US-63 (P1) |
| Cancel on the confirmation sends nothing | US-63 (P7) |
| Accepting sends exactly one PATCH: `event_id=eq.` first, the filters, `status=eq.approved`, `in_slideshow=eq.true` for Remove, `Prefer: count=exact`, no `id=in.`, and the patch body | US-63 (P9) |
| The result sentence for equal, fewer and more (the fake's count), and the error case keeping the selection | US-63 |
| After it: one first-page read each for the Library and the slideshow section, the counts refreshed, and a click on a reloaded card at ~100 ms ignored | US-63, US-61 (P7) |
| A filter change, and unticking one card, end the all-matching selection | US-63 |
| A search containing `%` and `_` sends them escaped | US-63 (P11) |
| Slideshow section and Library (both sorts): cards removed in the database without realtime, then "Load more" shows every remaining card, none skipped | US-64 (P8) |
| Phones: no "Select all", no day control, no selection row; Feature 010's rows unchanged | US-60 |
| **Phase B:** *superseded 2026-12-10 by §7h's table.* ~~Delete offered for all matching to the owner only; the confirmation names the exact count and "cannot be undone"; cancel sends nothing; accepting deletes the 60 counted rows in two chunks with "Deleting… 50 of 60" shown, and a row that came to match after the count is not deleted~~ | US-65 |

**Red first:** each row is run against today's code and its failure
recorded before the code is written. The two hazard rows (P6) fail
today. A row that cannot pass is a spec problem: stop and come back
to the planner.

### 9d. Rehearsed once, at the dry run — P12

If Phase A is live by the staff weekend, the owner rehearses day-3
curation on the dry-run event during D7 (the owner's controls), about
three minutes: filter to one day and "In slideshow: Yes" (live as "On
the TV: Yes" since 2026-12-06; "Slideshow: In" once §15d is built),
"Select all
matching", take them off, watch the TV cut through, then put one page
back with "Select all shown" and "Add to slideshow". Note any stall on
the laptop (§4f). This is S1's day-3 procedure, run once before S1
relies on it; nothing is asked of the organizer outside the dry run.

*Added 2026-12-10 (P14).* Phase B is now expected to be live by the
staff weekend, so **D10 uses it first**. On the dry-run event, after
anything wanted has been retrieved:
1. reject whatever is still waiting, with "Select all shown" in Needs
   review, so that every photo is in the Library (B6);
2. in the Library, on "Any day": "Select all shown", then "Select all N
   matching", then Delete, then type the count;
3. in the dashboard, check that event's folder is empty in both buckets;
4. the no-code path clears anything left, then deletes the event.

Anything left after step 2 is a finding for the planner. This adds to
the owner check in T6.5, which is a small set on test data: D10 is the
first use at the volume of a real weekend.

### 9e. What is not checked before S1

The real day-3 volume on the live project, and a co-approver's view
of the controls until Feature 009 T5.3 adds its scenario.

## 10. Phones and co-approvers

- **Phones:** nothing changes below `lg`. Every new control is inside
  a plain wrapper hidden there; phones have no grids (Feature 010 P9)
  and a read-only Library (Feature 004 US-16).
- **Co-approvers** (after Feature 009 T5.3): "Select all shown" and
  every page-level bulk action, as today; no "Select all matching"
  (P2); no Delete of any kind (Feature 009 §0a). *Phase B, 2026-12-10:*
  the database refuses them each deletion request whatever the page
  shows (§7f).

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
| P10 | Delete all matching, owner only, ~~built in the gap by 02-26~~ built now | Not built; the no-code path (Feature 008 §8c) | Retention deletion is one person's job; the no-code path stays the fallback | **Decided 2026-12-10 by the organizer:** build now, owner-only, T4.10 in the same push, deploy if the cold review passes (held until Feature 012 T9.4 passes, T6.5) |
| P11 | The name search matches literally | Wildcards as today | A bulk action keyed on a name must not catch other names | Planner's call |
| P12 | Day-3 curation rehearsed once on the dry-run event, inside D7 | No rehearsal: first used on S1's day 3 | Three minutes inside a sitting that already exists | Planner's call |
| P13 | *Added 2026-12-10.* Delete all matching asks the owner to **type the count** back (`window.prompt`), and names the photos on the TV (§7b B4, B5) | One OK, as page-level Delete | A slipped filter and one OK would destroy a whole event, originals included, beyond recovery; typing forces the number to be read. Page-level Delete (≤48) keeps `confirm` (*amended 2026-12-11: below P15's threshold only*) | Planner's call |
| P14 | *Added 2026-12-10.* With Phase B live before the staff weekend, **D10 uses it first** on the dry-run event, then the owner checks both buckets' folders for that event are empty in the dashboard, then the no-code path clears anything left and deletes the event (Feature 008 §12c, amended) | D10 as written: no-code path only, so the first use at volume is the retention date | The dry-run event is disposable, holds a real weekend's photos and originals, and is being deleted anyway; minutes of the owner's time inside D10 | Planner's call |
| P15 | *Added 2026-12-11 (T6.6, US-69).* Page-level Delete asks for the **typed count from 10 photos up** (`PAGE_DELETE_TYPED_MIN = 10`); fewer than 10, and a card's own Delete, keep the plain `confirm` (§15e) | Always type the count (from 2 photos); or a higher threshold such as 25; or never, as before | The typed count is the organizer's decision (2026-12-11). The threshold is the planner's: under ten is a handful picked by hand, where typing is friction on routine clean-up, and a page is 48. It is one constant | **Confirm.** Provisional default; the organizer may change the number (T6.6.1) |
| P16 | *Added 2026-12-11 (T6.6, US-67, US-68).* How the organizer's decisions are filled in: **every** selection row names its section ("Needs review", "On the TV", "Library"), not only the Library's; the idle summary reads **"Nothing selected"**; "Clear" sits right after the summary and is shown only while something is selected; the filter's words in a question are **"In the slideshow" / "Not in the slideshow"** (§15c, §15d) | Name only the Library's row; no idle summary; keep "On the TV" / "Off the TV" in questions | The first wrong attempt in the owner's check used the On the TV section's bar, so a name on that row helps as much as on the Library's; "always shows a summary" includes the idle state; a question should use the filter's own words | Planner's call, shown to the organizer with T6.6.1 |
| P17 | *Added 2026-12-11 (T6.7, US-74).* How the organizer's two decisions are filled in: "Guest" is **italic in the name's own colour** (`text-ink-soft`, about 7.6:1 on the card), not a fainter grey; the phone's Library card says "Search by uploader name"; the search **does not** find "Guest" photos, so searching "Guest" finds only uploaders who typed it (§16c, §16e) | "Guest" in `text-ink-faint`; leave the phone card's words; make "Guest" searchable (an `or` with `uploader_name is null` in the shared filter) | `ink-faint` is about 3.6:1 on white, under the 4.5:1 the organizer's contrast finding (T6.6.6) held "Clear" to; the phone card names the same search; making "Guest" searchable changes the one definition of "matching" (§2a, P9) that bulk actions write through, which is more than a relabel | Planner's call; the searchable-"Guest" alternative is an open question for the organizer (T6.7.1) |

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
| Phase B: rows read, confirmation, progress, leave-page prompt, `deletePhotos`' callback, tests, fake routes, one end-to-end row, review | 2.25 (0.45 lane-weeks), **in the gap, not before the cutoff**. *Re-estimated 2026-12-10, built now:* **~2.75**, for the re-check (B3), the typed count (P13), the `test:db` case and T4.10 |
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

**Amendments made 2026-12-10, when Phase B was brought forward** (§7),
each dated in place:

| Spec | What changes |
|---|---|
| `specs/004` requirements US-13; design §2's Feature 013 box | Phase B built now; deletes only rows confirmed and still matching; the count typed back |
| `specs/006` design §3c, "Deleting (T3.6)" | `deletePhotos` gains two optional hooks (§7d); with neither, nothing changes |
| `specs/008` design §5b box, §8c box, §12c (D10), §15f (K4 row), §15g (the 12-05 table); tasks K4 | Phase B brought forward; D10 uses it first (P14); the no-code path stays the fallback |
| `specs/009` tasks T5.3 | Its "Delete all matching" approver row is written by this feature (T6.3) |
| `specs/PROJECT.md` "Bulk actions on photos nobody has looked at"; "Automated checks" | A bulk delete acts on rows read, counted, typed back and re-checked, never on a filter; the fake's delete lock |

Not amended: `CONSTITUTION.md`. Phase B shortens persistence and
widens no reach. Its row 4 (retention) is not decided by a tool that
makes deleting easier.

**Amendments made 2026-12-11, when T6.6 was specced** (§15), each
dated in place and marked "build awaiting the organizer's agreement":

| Spec | What changes |
|---|---|
| `specs/004` requirements US-13 | Page-level Delete of 10 or more photos asks for the typed count (P15) |
| `specs/008` design §7 (the 2026-12-05 box) | The day-3 procedure's filter and action words: "Slideshow: In", "Take off TV" |
| `specs/008` tasks K4 | T6.6 specced; build awaits agreement |
| `specs/010` tasks T5.7 | Its rename of the Library filter to "On the TV" is superseded for the filter only |
| `specs/011` tasks T4.6, item 2 | Its "On the TV" / "Off the TV" in `library.ts`'s filter words is superseded |
| `specs/PROJECT.md` "Organizer screens on phones" (the desktop grids' bullet); "Bulk actions on photos nobody has looked at" | The selection row names its section and always says what is selected; deleting 10 or more photos in one action asks for the typed count, by either path |

Checked and **not** amended, because they are records of finished work
whose rows find the filter by its option value, not its label: Feature
012 tasks (the R2 flow row, "set 'On the TV' to No"); this feature's
tasks T4.8 and T6.4a, which quote "In slideshow"; T6.5's owner
checklist, which gets a dated note for any future run. Not amended:
`CONSTITUTION.md` row 4, which already describes deletion "as a page
selection" without naming its confirmation.

**Amendments made 2026-12-11, when T6.7 was specced** (§16), each dated
in place:

| Spec | What changes |
|---|---|
| `specs/008` tasks T1.6, item 1 | The live check quotes "Search by name…"; once T6.7 is live the box reads "Search by uploader name…", and a photo with no name shows "Guest" and is not found by the search |

Checked and **not** amended: Feature 001 requirements (the optional
display name, a criterion of US-3, says nothing about how a missing one is
shown); Feature 004 requirements US-13, which already says "search by
uploader name"; Feature 004 tasks T5.2, which points to Feature 008
T1.6; Feature 005 and the TV caption, unchanged (§16e); Feature 010
design §4c (the phone tiles' accessible name "plus the uploader's name
when there is one"), unchanged; Feature 011 tasks T4.6 item 2, a record
quoting the phone card's filter words, not its search words;
`PROJECT.md`, which holds no rule about names on cards;
`CONSTITUTION.md`, no reach or cost change.

## 14. Deliberately not designed here

- **Thumbnails** (Feature 004 §5; Feature 008 W4).
- **Marking decided cards in place** (Feature 012 §11; §5 above).
- **Recording why a photo left the TV** (§4b).
- **Coalescing realtime bursts** on the event page (§4f). Revisit if
  the rehearsal shows the laptop stalling.
- **Bulk download** (Feature 008 W1), which can reuse "all matching"
  as its selection when it is specced.
- **A day filter in Needs review or the slideshow section.**

## 15. Follow-ups from the owner's check (T6.6) — US-67, US-68, US-69; P15, P16

> **Specced 2026-12-11 (planner role)** from the organizer's decisions
> of 2026-12-11 on tasks T6.6's three items. **The build awaits the
> organizer's agreement to this section** (tasks T6.6.1). Until it is
> built, §3, §7b B4 and B7, and §11 P13 describe the live code; their
> dated notes point here.
>
> The decisions, as given:
> 1. The Library's Select/Done toggle reads **"Cancel selection"**
>    while selecting, and pressing it clears the page selection and all
>    matching. The selection row **always shows a summary** of what is
>    selected, with an explicit **Clear** next to it.
> 2. The Library's "On the TV: Any/Yes/No" filter is renamed in
>    slideshow words (**"Slideshow: Any / In / Not in"**). The top "On
>    the TV" section keeps its name. The Library's selection bar names
>    the Library.
> 3. Page-level Delete of **10 or more** photos asks for the typed
>    count, like all-matching Delete (§7b B4, P13). Fewer than 10 keeps
>    OK/Cancel. The threshold is a provisional default (P15) the
>    organizer may change.

**Against the constitution.** Nothing here widens reach, adds cost or
touches the live path's fallbacks. Decision 3 makes the one
irreversible action harder to do by a slip (principle 2's spirit:
nothing is lost that was meant to be kept). No migration and no
`test:db` case: no request the page makes changes.

### 15a. What the code does today (read 2026-12-11, `src/` at `36751c8`, unchanged at `48c748f`)

- **The toggle** (`PhotoManager.tsx` 1848-1860): one `select-chip`
  button, "Select" or "Done". Pressing it flips `librarySelectMode`,
  empties `librarySelected` and calls `setAllMatchingNow(null)`. It is
  disabled while a deletion runs (B7).
- **The row** (`SelectionRow.tsx`), left to right: "Select all shown";
  the summary (progress, or "All N matching selected", or "N selected"
  shown only when something is selected or some cards had not loaded,
  then "· K haven't loaded"); the offer "Select all N matching"; a
  spacer; the note and all-matching actions, or the page actions;
  **"Clear" last, at the far right**, shown only while something is
  selected. The toolbar's `aria-label` names the section ("Library
  selection"), but **nothing visible does**. With nothing selected
  there is no summary at all.
- **The filter** (`PhotoManager.tsx` 1825-1836): options "On the TV:
  Any/Yes/No" with values `any`/`yes`/`no`, and no `aria-label`.
  `describeFilters` (`library.ts` 153-154) says "On the TV" / "Off the
  TV".
- **Page-level Delete** (`bulkDelete`, 1151-1160), owner only
  (`canDelete`): `confirm(`Delete ${ids.size} photo(s) permanently?`)`,
  then `runDelete(photos, …)`, where `photos` is the held items whose
  id is selected. A card's own Delete (`deleteOne`) asks `confirm("Delete
  this photo permanently?")`.

### 15b. The toggle (US-67)

- **Label:** "Select" when not selecting; **"Cancel selection"** while
  selecting. Same button, same place, same handler as today: stop
  selecting, empty the page selection, `setAllMatchingNow(null)`. Its
  accessible name is its text. The checkbox icon stays on "Select" and
  is dropped from "Cancel selection".
- Still disabled while a deletion runs (B7). That list now reads
  "Select / Cancel selection".
- **Clear stays as well.** Clear ends the selection and keeps the
  person selecting, to pick a different set. Cancel selection ends it
  and stops selecting. Both end all matching.

### 15c. The selection row (US-67, US-68) — P16

In all three grids, left to right:

1. **The section's name**, a plain text element (not a heading, not a
   button): "Needs review", "On the TV", "Library". New required prop
   `name` on `SelectionRow`. The `aria-label` stays as it is.
2. **"Select all shown"**, unchanged.
3. **The summary**, exactly one of:
   - "Deleting… N of M" while a deletion runs;
   - "All N matching selected";
   - "N selected", when N > 0, or when N = 0 and some cards had not
     loaded (as today), followed by "· K haven't loaded" when K > 0;
   - **"Nothing selected"** otherwise.
4. **"Clear"**, immediately after the summary, while anything is
   selected (a page selection or all matching), as today's `live`.
   Same handler. Disabled while busy.
5. The offer "Select all N matching", unchanged.
6. The spacer, then the note and all-matching actions, or the page
   actions, unchanged.

The name and summary take the row's tone: white on the dark live bar,
ink on the idle row. `.bulkbar` still marks a live row only.

**One line, 52 px, every state, every desktop width.** At a 1024 px
viewport the section's box is 976 px wide (`max-w-6xl`, `sm:px-6`),
and the row's content box is 944 px after its `px-4`. The widest state
is the owner's Library with a page selection of 46 of 48 shown, "· 2
haven't loaded", the offer, and the three page actions. A rough
estimate puts it near the limit, so a layout row measures it (§15f).
**Pre-agreed remedies if it overflows, in this order:**
(a) the not-loaded note reads "· 2 not loaded";
(b) the row's gap goes from 12 px to 8 px.
If it still overflows, stop and come back to the planner. Never let the
row wrap or grow: that is P6.

*Why every row is named (P16):* the first wrong attempt in the owner's
check used the On the TV section's bar. A name on that row tells the
person where they are as much as one on the Library's. *Why "Nothing
selected" (P16):* "always shows a summary" includes the idle state, so
the row never leaves the selection's state to be inferred.

### 15d. The filter's words (US-68) — P16

- **Options:** "Slideshow: Any" (`any`), "Slideshow: In" (`yes`),
  "Slideshow: Not in" (`no`). **The values do not change**, so
  `LibraryFilters`, every query, and every row that picks an option by
  value are unaffected. The `<select>` gains `aria-label="Slideshow"`,
  as the day control has "Uploaded".
- **In a question or result:** `describeFilters` says "In the
  slideshow" / "Not in the slideshow". This reverses Feature 011 T4.6
  item 2 for these two phrases only; that task gets a dated note.
- **Unchanged:** the section heading "On the TV · N" and its phone
  title; the phone's "On the TV" list and its "Off the TV" tiles; the
  "On the TV now" row; the actions "Take off TV" and "Put back on TV";
  the all-matching note "To put photos on the TV, select them on the
  page."; B5's "N of them are on the TV now."; the result "Took N
  photos off the TV."

### 15e. A large page-level Delete asks for the count (US-69) — P15

In `library.ts`, next to `deleteConfirmation`:

```ts
/** Page-level Delete asks for the typed count from this many photos up (P15). */
export const PAGE_DELETE_TYPED_MIN = 10;
export function pageDeleteNeedsCount(n: number): boolean; // n >= PAGE_DELETE_TYPED_MIN
/**
 * "Permanently delete N photos? Their original files are deleted too. This cannot be
 * undone." then, when onTv > 0, B5's sentence exactly as deleteConfirmation gives it,
 * then "\n\nType N to delete them."
 */
export function pageDeleteConfirmation(count: number, onTv: number): string;
```

B5's sentence moves into one private helper used by both
`deleteConfirmation` and `pageDeleteConfirmation`.
`deleteConfirmation`'s output stays byte for byte the same; its unit
cases pass unchanged.

`bulkDelete(ids, items)` becomes:

1. `photos` = the held items whose id is selected; `n = photos.length`.
   Return if 0. (Today's `confirm` names `ids.size`. The two are equal
   in practice, because the selection is intersected with the held
   cards at render (§1a), but `n` is the number that is deleted, so
   both branches name `n`.)
2. **`n < PAGE_DELETE_TYPED_MIN`:** `confirm(`Delete ${n} photo(s)
   permanently?`)`, as today.
3. **Otherwise:** `typed = window.prompt(pageDeleteConfirmation(n,
   onTv))`, where `onTv` counts `photos` that are approved and
   `in_slideshow`.
   - `null` (Cancel): return. Nothing is said, and the selection stays.
   - `!typedCount(typed, n)`: decision notice "Nothing was deleted: the
     number typed didn't match.", B4's wording. The selection stays.
4. Then `runDelete(photos, …)` exactly as today: the same busy state,
   the same failure notice, the same reconcile.

**Not added to page-level Delete**, and why:

- the re-check before each group (B3): the photos are ones the owner
  selected by hand on the page, not a filter's set;
- progress in the row, the Library lock and the leave-page prompt (B7,
  B9): at most 48 photos is one `deletePhotos` chunk of 50, and the
  cards already show "Deleting…".

A card's own Delete keeps its `confirm`. Co-approvers still have no
Delete of any kind (Feature 009 §0a). The database's refusal (§7f) is
unchanged.

*Why 10 (P15, provisional):* the typed count was the organizer's
decision. The threshold is the planner's. Under ten is a handful
picked by hand, often routine clean-up, where typing is friction. A
page is 48. The organizer may move it, and it is one constant.

### 15f. Verification

**Unit (`npm test`, `library.test.ts`), written first, seen red:**

- `describeFilters` with `slideshow: "yes"` and `"no"`: "In the
  slideshow" and "Not in the slideshow". These are the existing cases'
  expectations (lines 335 and 338 at `48c748f`), amended. They are red
  against today's code.
- `PAGE_DELETE_TYPED_MIN` is 10. `pageDeleteNeedsCount`: 1 and 9 false;
  10 and 48 true.
- `pageDeleteConfirmation`, exact text:
  - (10, 0): "Permanently delete 10 photos? Their original files are
    deleted too. This cannot be undone.\n\nType 10 to delete them."
  - (12, 1): "…cannot be undone. 1 of them is on the TV now. Take it
    off the TV first if the room is watching.\n\nType 12 to delete
    them."
  - (48, 12): "…cannot be undone. 12 of them are on the TV now. Take
    them off the TV first if the room is watching.\n\nType 48 to delete
    them."
- Every existing `deleteConfirmation` case passes unchanged.

Red is seen by exporting the two functions as stubs that throw "not
implemented", and the constant as 0, as T1.1 did.

**Layout rows (`npm run test:layout`), desktop, written red.** New rows
in `test/layout/select.spec.ts` unless named otherwise. Rows about the
threshold use `PAGE_DELETE_TYPED_MIN` and `PAGE_DELETE_TYPED_MIN - 1`,
never a literal, so changing P15 changes no row.

| Row | Requirement |
|---|---|
| **R1** While selecting, the Library's toggle is named "Cancel selection", and no button in the Library is named "Done". With all matching selected, pressing it leaves no "Select photo" box and no toolbar in the Library, and the toggle reads "Select". Selecting again shows "Nothing selected", no "All N matching selected", and no card selected (`.pick.on` count 0) | US-67 |
| **R2** Each grid's toolbar holds its section's name as exact text: "Needs review", "On the TV", "Library" | US-67 (P16) |
| **R3** The Library's toolbar, as the texts of its child elements in order, empty ones (the spacer) left out: idle `["Library", "Select all shown", "Nothing selected"]` and no Clear; one card ticked `["Library", "Select all shown", "1 selected", "Clear", …]`; all matching `["Library", "Select all shown", "All 280 matching selected", "Clear", …]`; during a held deletion the summary is "Deleting… 0 of 60" and Clear is disabled. Needs review idle reads "Nothing selected" | US-67 (P16) |
| **R4** At a 1024 × 768 viewport, owner, `curation`, Library in Select mode, two cards' images held (as the "45 selected, 3 haven't loaded" row does), "Select all shown": the summary shows the not-loaded note, the offer and all three page actions are visible, the toolbar is 52 px tall, its `scrollWidth` is at most its `clientWidth`, and every button's box lies inside the toolbar's. The same in the all-matching state | US-67, US-60 (P6) |
| **R5** Owner, default filters, `PAGE_DELETE_TYPED_MIN - 1` cards ticked, page Delete: one dialog of type `confirm` reading "Delete N photo(s) permanently?"; dismissed, no reservations read, no Storage call and no photos DELETE | US-69 (P15) |
| **R6** `PAGE_DELETE_TYPED_MIN` cards ticked, page Delete: one dialog of type `prompt` containing "Permanently delete N photos?", "Their original files are deleted too", "This cannot be undone" and "Type N to delete them."; dismissed, nothing deletion-related is sent and "N selected" stays | US-69 (P15) |
| **R7** The same, answered `N - 1`: nothing deletion-related is sent, the alert says "Nothing was deleted: the number typed didn't match.", and "N selected" stays | US-69 (P15) |
| **R8** The same, answered `N` (the dialog's type is `prompt`): one photos DELETE whose `id=in.` holds exactly the N ticked ids, those rows gone from the fake and from the grid, every other row still there | US-69 |
| **R9** Default filters, "Select all shown" on the first page: the prompt contains "K of them are on the TV now.", where K is the number of those cards that are approved and in the slideshow in the fixture (computed from `net.scenario.db` in the row). Under "Rejected", no such sentence | US-69 (P15, B5) |

Existing rows to update, text only, signed off here as label renames,
not loosenings (line numbers at `48c748f`):

| Where | Change |
|---|---|
| `test/layout/select.spec.ts:459` | Button order becomes `["Select all shown", "Clear", "Take off TV", "Reject", "Delete"]` |
| `test/layout/select.spec.ts:851` | Becomes `["Select all shown", "Clear", "Delete"]` |
| `test/layout/select.spec.ts:632` | `getByText(/selected/)` would now match "Nothing selected". It becomes `getByText(/\d+ selected\|matching selected/)` with count 0, **and** "Nothing selected" visible, which is stronger |
| `test/layout/select.spec.ts:466` (title) | "'On the TV: No' hides Remove" becomes "'Slideshow: Not in' hides Remove" |
| `test/layout/select.spec.ts:489` | The prompt begins "Take 147 photos off the TV? (In the slideshow.) " |
| `test/layout/select.spec.ts`, comment above the lock assertions (~911) | "Select / Done" becomes "Select / Cancel selection" |
| `test/layout/manage.spec.ts:598` ("the Library's TV filter…", Feature 010 T5.7) | Options read `["Slideshow: Any", "Slideshow: In", "Slideshow: Not in"]`; the select is found by `getByLabel("Slideshow", { exact: true })`; the section heading still reads "On the TV · N". Retitle "the Library's slideshow filter…" |
| `test/layout/rejoin.spec.ts:95` (comment) | "(the filter "On the TV: No")" becomes "(the filter "Slideshow: Not in")". The row titles "the Off the TV view" may stay |
| `src/lib/review/library.test.ts:297` (title) | "'In slideshow: No'" becomes "'Slideshow: Not in'" |
| `src/lib/review/library.test.ts:335, 338` | "On the TV" / "Off the TV" become "In the slideshow" / "Not in the slideshow" (the red cases above) |
| `src/lib/review/library.test.ts:352-353` | The literal filter words passed in become "Uploaded Fri 5 Feb · In the slideshow", so the example matches the product |
| Only if remedy (a) of §15c is used: `select.spec.ts:147, 155, 171` | `/haven.t loaded/` becomes `/not loaded/` |

Every row picks the slideshow filter by its option value (`yes`/`no`),
so no other row changes. No row clicks a button named "Done". No row
exercised page-level Delete before R5-R9.

**Red first:** R1-R9 and the amended rows are run against `48c748f`
and their failures recorded. R5 is expected to **pass** against today's
code: it pins what must not change. Record it as passing. Once wired,
break it by hand (make `bulkDelete` ask for the count whatever `n`) and
see it fail. R8 asserts the
dialog's type, so it is red today. The new rows sit in the Phase B
`describe` of `select.spec.ts`, so they reuse `answer`,
`nothingDeleteRelated`, `photosDeletes` and `deleteButton`'s pattern
(the page-level Delete is the toolbar's "Delete" outside all
matching).

**Owner's look (T6.6.6), about three minutes, on test data:** the
toggle, the row's name, summary and Clear, the filter's words, and the
typed count at 10 against the plain OK below it.

## 16. Who uploaded each photo, and the search's label (T6.7) — US-74; P17

> **Specced 2026-12-11 (planner role); the decisions were agreed by the
> organizer 2026-12-11.** Not built. Until it is built, §1c and §2c
> describe the search as it is, and the cards show a name only when
> there is one.
>
> The decisions, as given (the owner, on the timeline: "What does that
> search box even do? The images don't have text." Then: "Relabel it.
> We should also put something on the photos to show either the
> uploader name or 'guest' so it's clear that it might be providing
> value."):
> 1. The Library's search box reads **"Search by uploader name…"**,
>    with an accessible name to match.
> 2. **Every photo card** in Needs review, On the TV and the Library
>    shows who uploaded it: the uploader's name, or **"Guest"** when
>    there is none. "Guest" looks different from a real name and
>    truncates the same way. A sentence that names the search filter
>    says "uploader name", not "name".

**Against the constitution.** Principle 2: nothing widens. The cards
are on the organizer's screens only, and they already show a name
whenever one was given; "Guest" says only that none was. No new read,
column or request: `uploader_name` is already in every row these grids
hold. Principles 1, 3, 4, 5: untouched. No migration, no `test:db`
case.

### 16a. What the code does today (read 2026-12-11, branch `claude/f013-search-layout` at `5b28509`)

- **The search box** (`PhotoManager.tsx` 1802-1814): an `<input
  className="input input-search">` with `placeholder="Search by
  name…"` and **no `aria-label`**, so its accessible name is the
  placeholder. `.input-search` (`globals.css` 233-237, added at
  `5b28509`) sets `width: 220px`, padding `6px 12px 6px 32px` and
  13.5 px text, leaving a 176 px content box. Row **C2**
  (`select.spec.ts` 1220-1231, same commit) checks the left padding
  clears the icon and the box matches the "Uploaded" pill's height.
  **C2 is in no spec**; it is adopted here (§16f).
- **What it matches** (`library.ts`): `likeTerm` (80-) feeds
  `r.ilike("uploader_name", like)` (105) in `narrowToLibrary`;
  `matchesLibrary` compares `uploader_name` (119). `uploader_name` is
  the optional "Your name" of the guest upload form
  (`UploadForm.tsx` 258), trimmed and turned to `null` when empty by
  `submit_photo` (`nullif(trim(p_uploader_name), '')`, every migration
  that defines it). So a stored name is `null` or non-empty.
- **The cards' name**, the same block in each grid: `{photo.uploader_name
  && (<span className="truncate text-xs text-ink-soft">…</span>)}` in
  Needs review (1490-1494), On the TV, desktop grid (1752-1756), and the
  Library (2075-2079, under the status badge). With no name, nothing is
  rendered. *(The caller's brief called 1752 the "phone list"; it is the
  desktop On the TV grid. The phone's On the TV tiles, 1649-1673, show
  no name, only "Take off TV".)*
- **`alt`** on each card's image is `uploader_name ?? "Uploaded photo"`
  (1466, 1728, 2042). Dozens of layout rows find cards by it.
- **`describeFilters`** (`library.ts` 147-159) words the search as
  `Name contains “…”` (157).
- **The phone's Library card** (2182): "Search by name, filter by status
  or what's on the TV, sort, and bulk actions."
- **Fixtures:** every `fixturePhoto` is named `Guest ${n}`
  (`layoutFixtures.ts` 43), and no manage scenario has a photo without
  a name. So no existing row ever renders the fallback.

### 16b. The search box (US-74)

- `placeholder="Search by uploader name…"` and
  `aria-label="Search by uploader name"`. Same element, class, handler.
- **It must fit.** At 13.5 px the label is near the 176 px content box,
  and an estimate cannot settle it, so row U1 measures it. **Pre-agreed
  remedy if it is cut off:** `.input.input-search` goes to `width:
  240px` (content 196 px). Then the Library's controls group (search,
  four selects, the Select toggle) must still sit on one line at a
  1024 px viewport, as U1 also checks, with the toggle reading "Select"
  and "Cancel selection" (the group's last child, the local-time note,
  is full width by design and always takes its own line). If 240 px
  does not fit the label, or the group wraps, stop and come back to the
  planner. If the one-line half of U1 is already red against today's
  code (before any change), that too is the planner's: record it and
  stop. Do not shrink
  the text, and do not shorten the decided label.

### 16c. The uploader label (US-74) — P17

A new pure module, `src/lib/review/uploader.ts`:

```ts
/** Who uploaded a photo, as a card shows it (Feature 013 §16c). */
export type UploaderLabel = { text: string; guest: boolean };
/** The trimmed name, or { text: "Guest", guest: true } when it is null, empty or blank. */
export function uploaderLabel(name: string | null): UploaderLabel;
```

The server already stores blank names as `null` (§16a); treating blank
as "Guest" on the client too costs nothing.

In `PhotoManager.tsx`, one local component used by all three grids in
place of today's conditional span, in the same place in each card:

```tsx
function Uploader({ name }: { name: string | null }) {
  const { text, guest } = uploaderLabel(name);
  return (
    <span data-testid="uploader" className={`truncate text-xs text-ink-soft${guest ? " italic" : ""}`}>
      {text}
    </span>
  );
}
```

- **Always rendered**, so every card gains one line when it had no
  name. Cards in a grid row therefore line up whatever their names. No
  rule depends on card height (the settle interval, §5, is time-based).
- **"Guest" is italic, same colour (P17).** `text-ink-soft` (#5b5347)
  is about 7.6:1 on the card's white; `text-ink-faint` (#8a8171) would
  be about 3.6:1, under WCAG AA's 4.5:1 for 12 px text, which is the bar
  the organizer's contrast finding set (T6.6.6). Italic tells it apart
  without colour. An uploader who typed "Guest" is shown upright.
- **Same truncation**: the same `truncate` class (one line, ellipsis).
- **Accessible:** plain text, read as it is shown. `alt` is **not**
  changed (§16a): the label is next to the image, and changing `alt`
  would rewrite every row that finds a card by it.
- **Not used** on the phone's On the TV tiles, the phone's Library
  preview, the phone's one-at-a-time review (`ReviewQueue.tsx`), the
  "On the TV now" row, or the TV (requirements, out of scope).

### 16d. The words for the search (US-74)

- `describeFilters`: `Uploader name contains “${words}”`, replacing
  `Name contains`. Everything else in it is unchanged.
- The phone's Library card (P17): "Search by uploader name, filter by
  status or what's on the TV, sort, and bulk actions." Only the first
  phrase changes; its filter words are Feature 011 T4.6's, left alone.

### 16e. Unchanged, on purpose

- **What the search matches.** Still `uploader_name` only, through
  `likeTerm` and `narrowToLibrary` (§2a, §2c), so a search for "Guest"
  finds uploaders who typed it and **not** the photos labelled "Guest"
  (P17). Making it find them would put an `or(... is.null)` into the one
  definition of "matching" that the all-matching write and Delete use
  (P9, §7). That is a filter change, not a label, and goes to the
  organizer as a question (T6.7.1).
- The image `alt`s; the TV's caption (Feature 005); `ReviewQueue`'s
  name line; the phone tiles' accessible name (Feature 010 §4c); the
  fixtures' `Guest ${n}` names.

### 16f. Verification

**Unit (`npm test`), written first, seen red.** Red is seen by
exporting `uploaderLabel` as a stub that throws "not implemented", as
T1.1 did.

- New `src/lib/review/uploader.test.ts`: `"Ann"` → `{ text: "Ann",
  guest: false }`; `"  Ann  "` → `{ text: "Ann", guest: false }`;
  `null`, `""` and `"   "` → `{ text: "Guest", guest: true }`;
  `"Guest"` → `{ text: "Guest", guest: false }`.
- `src/lib/review/library.test.ts` 341 and 346: `Name contains` becomes
  `Uploader name contains` in both expectations (red against today's
  code).

**A new manage scenario, `uploaders`**, in `layoutFixtures.ts`, added
to `ManageScenarioName` and `MANAGE_SCENARIOS` (so the "every owner
scenario renders" row runs it in all five projects). Built with
`fixturePhoto`, overriding `uploader_name`:

- Needs review: four pending photos named `"Ann"`, `null`, `LONG_NAME`,
  `"Guest"` (typed).
- On the TV: four approved, in the slideshow, named the same way.
- The Library: those four, plus one approved not in the slideshow and
  one rejected, both `null`.

**Layout rows (`npm run test:layout`), desktop, written red**, in a new
`describe` "US-74 (T6.7): who uploaded each photo" in
`test/layout/select.spec.ts`:

| Row | Requirement |
|---|---|
| **U1** `curation`, 1024 × 768: the Library has a textbox whose accessible name is exactly "Search by uploader name" and whose placeholder is exactly "Search by uploader name…"; nothing has the placeholder "Search by name…". The placeholder's width, measured in the page with a canvas `measureText` in the input's computed font, is at most the input's `clientWidth` minus its left and right padding. The search box's top equals the Select toggle's top (one line), both with the toggle reading "Select" and, after pressing it, "Cancel selection" | US-74 |
| **U2** `uploaders`: in each of Needs review, On the TV and the Library (desktop grids), the `[data-testid=uploader]` count equals the card count, and their texts in grid order equal the scenario's names in that order with `null` as "Guest" | US-74 |
| **U3** `uploaders`: each label whose photo has a `null` name has computed `font-style: italic`; every other label, including the typed "Guest", has `normal`. Every label's text colour is at least 4.5:1 against its `.card`'s background (C1's contrast computation, moved into a shared helper in the spec file) | US-74 (P17) |
| **U4** `uploaders`, 1024 × 768: every label has computed `white-space: nowrap`, `overflow: hidden` and `text-overflow: ellipsis`; the `LONG_NAME` label's `scrollWidth` exceeds its `clientWidth` and its height equals a "Guest" label's; every label's box lies inside its card's | US-74 |
| **U5** `uploaders`: type "Guest" in the search; after the commit the Library holds exactly one card, the typed "Guest" (upright), and the last Library list request carries `uploader_name=ilike.%Guest%` | US-74 (P17) |

**Existing rows and cases to update**, signed off here as label
renames, not loosenings (line numbers at `5b28509`). Each finds the box
by its new accessible name, `lib(page).getByLabel("Search by uploader
name", { exact: true })`, best through one helper:

| Where | Change |
|---|---|
| `test/layout/select.spec.ts:690` | `getByPlaceholder("Search by name…")` becomes the helper |
| `test/layout/select.spec.ts:725` | The same |
| `test/layout/select.spec.ts:785` | The same; the request assertion (787-790) is unchanged |
| `test/layout/select.spec.ts:1148` | The same |
| `test/layout/select.spec.ts:1222` (row C2) | The same; C2's assertions are unchanged. C2 is adopted into this spec as it stands (§16a) |
| `src/lib/review/library.test.ts:341, 346` | `Name contains` becomes `Uploader name contains` (the red cases above) |

Checked and **not** changed: every row that finds a card by `alt`
(`Guest ${n}`), since `alt` is unchanged; `approver-views.spec.ts`
60/109/117 (`getByText("Guest upload")`, the share link's label, which
"Guest" alone does not match); `guard.spec.ts` 159-165 and
`select.spec.ts` 787-790, which test the `ilike` filter, not the label.
No existing scenario has a nameless photo, so no other row sees the
fallback.

**Red first:** U1-U4 and the five updated lookups are run against
`5b28509` and their failures recorded (U1 on the placeholder; U2-U4 on
no `[data-testid=uploader]`; the lookups on no element labelled
"Search by uploader name"). **U5 is expected to pass** against today's
code: it pins what must not change. Record it as passing; once wired,
break it by hand (drop the `ilike` line from `narrowToLibrary`) and see
it fail. The render row for `uploaders` passes as soon as the scenario
exists.

**Owner's look (T6.7.6), about a minute, on test data:** the box's
label, a named card and a "Guest" card in each grid.
