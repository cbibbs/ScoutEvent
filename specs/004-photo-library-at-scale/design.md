# Design: Photo Library At Scale

Traces to `requirements.md` in this directory. No new tables; adds
pagination, filtering, and bulk actions on top of Feature 002's
`status`/`in_slideshow` columns. Reflects the "Manage event" artboard in
the Claude Design canvas (see conversation) — this doc is the
implementation plan for what that screen now shows.

## 1. Paginated queries

Replace `PhotoManagementGrid`'s single unbounded
`select("*").eq("event_id", eventId)` with three independently-paginated
queries, one per section: **Needs Review**, **Slideshow**, **Library**.

**Needs Review** (oldest first — it's a queue; a newly-arrived photo
lands at the end, not on the page the organizer is currently looking
at):

```js
supabase
  .from("photos")
  .select("*", { count: "exact" })
  .eq("event_id", eventId)
  .eq("status", "pending")
  .order("created_at", { ascending: true })
  .range(offset, offset + NEEDS_REVIEW_PAGE_SIZE - 1);
```

**Slideshow** — approved photos currently live on the venue screen. Same
oldest-first order as the slideshow itself plays them (`Slideshow.tsx`'s
`order("created_at", { ascending: true })`), so the panel matches what's
coming up next on the TV:

```js
supabase
  .from("photos")
  .select("*", { count: "exact" })
  .eq("event_id", eventId)
  .eq("status", "approved")
  .eq("in_slideshow", true)
  .order("created_at", { ascending: true })
  .range(offset, offset + SLIDESHOW_PAGE_SIZE - 1);
```

This is the fast path for "look at what's live, pull stuff" (surfaced as
a gap: burying this behind Library's "in slideshow" filter wasn't enough
for that specific, common task). Library's existing filter stays for
full-archive search — the two views can show overlapping photos, same as
an inbox and a "starred" view over the same underlying mail.

**Library** (full archive — approved and rejected, in or out of the
slideshow; filterable/sortable, default newest first):

```js
let q = supabase
  .from("photos")
  .select("*", { count: "exact" })
  .eq("event_id", eventId)
  .neq("status", "pending")
  .order("created_at", { ascending: sort === "oldest" })
  .range(offset, offset + LIBRARY_PAGE_SIZE - 1);

if (statusFilter !== "all") q = q.eq("status", statusFilter);
if (slideshowFilter !== "any") q = q.eq("in_slideshow", slideshowFilter === "yes");
if (search.trim()) q = q.ilike("uploader_name", `%${search.trim()}%`);
```

> **Amended by Feature 009 design §7a.** The Needs Review query above
> pages with `.range(offset, …)` over `status = 'pending'`, which is a
> *shrinking* set once more than one person is deciding: after ten rows
> leave the filter, `range(10, 19)` returns what were rows 20-29 and
> rows 10-19 — still pending, still nobody's work — are never shown to
> anyone. Needs Review (here and in `ReviewQueue`) therefore pages by
> **keyset**: order by `(created_at, id)` and fetch rows strictly after
> the last one held. Slideshow and Library keep `.range()`; their sets
> grow rather than shrink under concurrent decisions, so the failure
> mode there is an occasional repeat rather than an omission, which is
> the right way round.

> **Corrected by Feature 012 (design §1e item 1, §6), 2026-12-03.** The
> last sentence above is wrong. Those sets do shrink:
> - **Slideshow** shrinks whenever a photo is taken off the TV, and
>   day-3 curation does that in bulk.
> - **Library** shrinks under a status or slideshow filter whenever a
>   photo changes state.
>
> So offset paging there can **omit** a photo, not only repeat one. It
> needs a removal this page's realtime missed. Removals the page does
> see are reconciled locally, which keeps the offsets aligned. The
> result is one photo missing from a list someone is browsing, not a
> photo nobody reviews: Needs Review, where it would be that, is
> already keyset.
>
> Moving both sections to keyset paging (Feature 009 T1.13) is
> **deferred** to Feature 008 K4, which changes these queries anyway, or
> to after the course (Feature 012 P12). K4's spec must either do it or
> record why not.

> **Amended by Feature 013 (K4; design §2, §5, §6), 2026-12-05.**
> - **Keyset for both sections** *(Feature 013 P8)*: the Slideshow
>   section orders by `(created_at, id)` ascending and the Library by
>   `(created_at, id)` in its sort, and "Load more" fetches rows
>   strictly after the last held. The server's first pages gain the
>   `id` tie-breaker. That closes the omission described above.
> - **One definition of the Library's set**, `narrowToLibrary` in
>   `src/lib/review/library.ts`, used by the list, "Load more", the
>   count, the days list and "all matching". The three copies of the
>   filter below and the server page's are replaced by it.
> - **A day filter**, "Uploaded", by the device's local day *(P5)*.
> - **The search matches literally** (`%`, `_` and `\` escaped, `*`
>   removed) *(P11)*.
> - **Page sizes** become 48 for Needs Review and Library; Slideshow
>   stays 16 *(P3)*.

`NEEDS_REVIEW_PAGE_SIZE`/`SLIDESHOW_PAGE_SIZE`/`LIBRARY_PAGE_SIZE` (start
at 8/16/24 — matches the canvas mockup's "Showing 1-8 of 47" / "Showing
1-16 of 58" / "Showing 1-24 of 220") are tuning constants, not protocol.
"Load more" re-issues the same query with
`offset += PAGE_SIZE` and appends to the locally held array; the
`count`-with-`range` response gives the total for the "Showing X of Y"
label. Changing any Library filter/sort/search resets `offset` to 0 and
replaces (not appends to) the local array.

No RLS changes — the organizer's existing SELECT policy already scopes
this correctly; `range`/filters are just narrowing what that policy
already allows them to see.

## 2. Bulk actions

Local `Set<string>` of selected photo ids per section, cleared on a
successful bulk action or a filter/sort/search change. One request
instead of one-per-photo:

```js
// Approve/Reject selected, Add/Remove-from-slideshow selected:
supabase.from("photos").update(patch).in("id", Array.from(selectedIds));

// Delete selected:
supabase.storage.from("photos").remove(selectedPaths); // paths from local state
supabase.from("photos").delete().in("id", Array.from(selectedIds));
```

> **The delete sketch above is superseded, 2026-10-05.** It discards
> `remove()`'s result and deletes the rows unconditionally, which is
> the exact shape that let three weeks of deletions destroy rows while
> leaving every file in the bucket — `remove()` returns
> `{ data: [], error: null }` when it deletes nothing, so "no error"
> is not success (Feature 007 §3's correction box). The approve /
> reject / slideshow sketches above were unaffected by this
> correction, but are superseded for a different reason: see the next
> note.
>
> Delete is now: **files first, rows only for the files confirmed
> gone**, per photo, in chunks rather than one unbounded request. The
> ordering is deliberate — a failure after the row delete leaves a
> fetchable JPEG nothing in the app points at, while a failure after
> the file delete leaves a broken image a retry finishes, and under
> `CONSTITUTION.md` principle 2 the first is much the worse. A bulk
> delete is therefore **partially successful by design** and must
> report per-photo outcomes; "cleared on a successful bulk action"
> above has to mean "cleared of the ids that actually went", not all
> of them. See `PROJECT.md`, "Where the data lives", for how a file
> is confirmed gone and why that confirmation breaks when Feature 006
> makes the bucket private.

> **The approve / reject / slideshow sketch above is superseded,
> 2026-11-30, by Feature 009 Phase 1** (Feature 009 design §6, US-36).
> An update keyed only on `id` let a second reviewer's decision
> silently overwrite the first. Every status write now carries the
> photo's expected current status as a precondition:
> `.in("id", ids).eq("status", expected).select("id")`. The rows that
> come back are the ones actually changed, so a bulk action, like a
> bulk delete, is **partially successful by design**. It reports how
> many it applied and how many someone else had already decided. The
> selection is cleared once a bulk action reaches the database,
> whether every photo was applied or some had already been decided,
> since a photo someone else decided is no longer actionable. It is
> kept when the action errors, so that a retry is one click. Every status write, single or bulk, goes through one
> helper, `src/lib/review/decidePhoto.ts`; a write that bypasses it
> defeats the guarantee.

Same patch shapes as the existing single-photo actions (design.md §2 of
Feature 002), carrying the same expected-status precondition: a bulk
action is that same guarded write applied to many rows at once. Needs Review and Slideshow show selection
checkboxes by default — both are task-focused sections ("get through
this queue" / "get this off the screen"), not browsing views. Slideshow's
bulk action is "Remove from slideshow selected" (`in_slideshow: false`
patch) — the same action as its per-card button, batched. Library keeps
checkboxes behind an explicit "Select" toggle so ordinary browsing stays
uncluttered.

> **Amended by Feature 013 (K4; design §3-§5, §7), 2026-12-05.**
> - **A selection row of fixed height** above each grid holds "Select
>   all shown", the count and the bulk actions, so a selection starting
>   or ending no longer moves the grid *(Feature 013 P6)*. "Select all
>   shown" picks only cards whose image has loaded *(P4)*.
> - **"Select all matching"**, in the Library, for the owner *(P2)*:
>   the whole filtered set on the server, offered once every shown card
>   is selected. It offers **only** Remove from slideshow and Reject
>   *(P1)*, each confirmed with its count *(P7)*, each one filtered
>   update carrying the expected status in its filter and `event_id`
>   first, counted with `count: "exact"`, through `decideMatching` in
>   `decidePhoto.ts` *(P9)*. Afterwards the Library and Slideshow
>   sections reload their first page.
> - **A card that moves** because another left its grid ignores clicks
>   for 400 ms *(P6)*.
> - **Delete all matching** (Phase B, the gap): reads the matching rows,
>   confirms their exact count, and deletes exactly those through
>   `deletePhotos`, with progress *(P10)*.
>   *Amended 2026-12-10 (Feature 013 §7):* built now. It reads by `id`,
>   and the owner types the count back *(P13)*. Each group of 50 is
>   re-checked against the filters just before it is deleted, and a
>   photo that stopped matching is left alone. The database refuses
>   every deletion request to anyone but the owner. No migration.

## 3. Realtime + polling at scale (revises Feature 003 §1)

Feature 003 added a realtime subscription plus a 30s poll that
re-fetched *every* photo for the event — exactly the unbounded query
this feature removes. Revised behavior:

- **UPDATE**: if the row's id is in a currently-loaded page (any
  section), patch it in place — unchanged from Feature 003. If a patch
  changes `status`/`in_slideshow` such that the row no longer matches
  that section's filter (e.g. a photo approved elsewhere while
  stale-loaded in Needs Review, or removed from the slideshow from
  another tab while loaded in Slideshow), remove it from that local
  list. If the row now matches a *different* section it wasn't loaded in
  (e.g. approved from Needs Review — now belongs in Slideshow; or added
  to the slideshow from Library), do **not** insert it into that other
  section's already-loaded page — same reasoning as INSERT below. The
  organizer reaches it by paging or reopening that section; its count is
  corrected by the count refresh below.
- **INSERT**: do **not** append to an already-loaded page — Needs
  Review's oldest-first order means a new upload belongs at the end of
  the full set, not the page currently in view, so silently inserting it
  would misrepresent pagination bounds. The organizer reaches new photos
  by paging forward, same as any other queue; the badge/header count
  updates via the count refresh below.
- **DELETE**: remove by id from any loaded page, as today.
- **Counts are read from the server, never derived from payloads.**
  Every handler above must be safe to apply twice for the same row,
  because the organizer's own change arrives twice: once as the local
  optimistic update, then again as Supabase's realtime echo of that same
  UPDATE. Patching or removing a *loaded* row is naturally idempotent
  (the second pass finds nothing to do), but incrementing a count for a
  row that isn't loaded is not — it would count the same photo twice and
  leave the header stat visibly wrong until the next poll. So any change
  instead schedules a short debounced (~800ms) authoritative count query
  per section — the same `select("id", { count: "exact", head: true })`
  the poll runs, just triggered by the change. Debounced so a burst of
  uploads or one bulk action collapses into a single refresh.
- **Poll fallback**: the same count queries on a 30s timer, replacing
  Feature 003's full re-fetch, so a dropped realtime connection still
  self-heals the *counts* without re-pulling every row; a stale loaded
  page resolves itself next time the organizer pages or refreshes.

> **Amended by Feature 012 (design §2, §3), 2026-12-03, from the
> organizer's decision that day.** In the desktop layout, a Needs Review
> grid that holds **no** cards while photos are waiting now loads the
> next page by itself, oldest first ("top-up"). That also covers new
> arrivals into a grid that was empty because nothing was waiting
> (*Feature 012 P1, provisional*). Three rules keep this section's
> rules intact:
>
> - **A first page into an empty grid is not an insertion.** The INSERT
>   rule above guards a loaded page's bounds, and an empty grid has
>   none. A grid that holds any card gains photos only from a page the
>   organizer asks for, at the end.
> - **Photos decided while a page is in flight are dropped from it**
>   when it lands, whether or not they were held. A decided photo can no
>   longer come back as a waiting card when its realtime update beats
>   the response.
> - **The counts above drive it.** The top-up fires on the server's
>   count, at most once per count refresh while the count and the page
>   disagree.
>
> "Load more" now shows whenever more photos are waiting than the grid
> holds, including when it holds none, and says so when it fails.

> **Amended by Feature 013 (K4; design §4e), 2026-12-05.** After an
> action on all photos matching the Library's filters, the Library and
> Slideshow sections **reload their first page**, replacing what they
> held. That is not an insertion into a loaded page: the person has
> just changed the whole set, and a reload is the honest view of it.
> The reloaded cards ignore clicks for 400 ms. The realtime echoes of
> the action still arrive and are applied idempotently, as above.

> **Amended by Feature 011 (T4.5), 2026-12-06, from the organizer's live
> check (A6).** A photo that joins a section, live or by the person's own
> action, is **inserted in place when its `(created_at, id)` lies within
> the cards the section holds**, between its first and last card, in the
> section's own order (`reconcileSection`'s `order`: ascending for Needs
> review and the slideshow, the Library's sort for the Library). Such an
> insertion cannot misrepresent where the loaded page ends. Beyond that
> range, and into a section that holds no card, nothing is inserted and
> only the count changes (by the count refresh, as above); "Load more"
> reaches it. Without this, a photo taken off the TV and put back was
> lost from the slideshow section, because keyset "Load more" reads after
> the last card held. Applied twice it is the same as once: the second
> pass finds the row held. The insertion shifts the cards after it, so it
> starts the settle interval of Feature 013 §5 like a card leaving does:
> every card in that grid ignores clicks for 400 ms.

> **Corrected by Feature 011 (T4.7), 2026-12-06; live as `e499c73`.** The
> T4.5 rule above was wrong at its lower end. A section's held cards are
> always the **start** of its set, so a row sorting **before the first**
> card was never fetched by Load more and stayed lost. This was the
> organizer's own top-left case.
> - **The rule now:** a joining row that sorts **at or before the last
>   held card** is inserted in place, including before the first.
> - **Exception:** in a **newest-first** view, a row sorting before the
>   first held card is a fresh arrival. It is not inserted, so that
>   co-approvers' decisions don't shift the grid. A fixed-height "N new ·
>   Show" line counts it, and Show reloads the first page.
> - Rows after the last held card change only the count, and Load more
>   reaches them.
> - An emptied section loads its first page by itself (Feature 011
>   T4.6).
> - A card that leaves a section also leaves the selection.

## 4. "Review one at a time"

A focused view at its own route, `/dashboard/[slug]/review`, entered
from Needs Review's "Review one at a time" button and exited back to
the grid at any point. A route rather than a modal so the organizer can
deep-link/bookmark it and so a phone gets the whole screen for one
photo (§6) — this is the "revisit as a dedicated route if the combined
page gets unwieldy" escape hatch left open in Feature 002's out-of-scope
list, now taken. It reuses the management page's auth guard (Feature 001
US-6: only the owning organizer).

- Reuses the same oldest-first paginated query as the grid; shows one
  photo at a time, full-size, with Approve/Reject/Skip.
> **Amended by Feature 009 design §7 (US-37), and built 2026-11-30.**
> This section was first written for one reviewer: a `sessionTotal`
> count fixed when the session opened, "N of TOTAL" progress, and "stop
> advancing after `sessionTotal` items". A count is wrong once several
> people review: photos decided by someone else shifted the paged window
> and pending photos were silently skipped. The bullets below describe
> the behaviour as built. They keep the original intent: uploads
> arriving mid-session stay out, and the session ends.

- **A horizon, not a count.** On open, the session records the
  `(created_at, id)` of the newest pending photo, and walks pending
  photos at or before it, oldest first. Uploads arriving afterwards stay
  out of this session; the reviewer reaches them by exiting and
  reopening review, which starts a fresh session with a fresh horizon.
  This mirrors §3's INSERT rule for the grid: a new upload never
  silently reshapes a view already in progress.
- **Keyset paging.** Each page fetches rows strictly after the last one
  held, ordered by `(created_at, id)` with ties broken by `id`. Photos
  decided by other reviewers drop out of the walk instead of shifting
  it. This replaces `.range(items.length, …)` over a shrinking pending
  set, which skipped photos.
- **Two progress figures.** The reviewer's own tally, kept locally, and
  how many of the batch are still waiting: a server count, refreshed on
  the existing poll and realtime, never incremented from payloads. The
  progress bar tracks the second.
- **First decision wins.** Approve and Reject carry the photo's expected
  status as a precondition. If another reviewer decided it first, the
  write is refused and this reviewer is told it was already decided by
  someone else, and how. It does not count in their tally. Skip leaves
  the photo `pending` and unmodified, and moves on without counting as
  decided.
- **Realtime.** The queue subscribes to the event's photo changes. A
  photo in the batch that stops being pending is dropped; if it is the
  one on screen, the reviewer is told and moves on. The precondition,
  not the subscription, is the guarantee.
- **Completion state.** The session ends when nothing at or before the
  horizon is still pending, whoever decided it. The screen shows the
  reviewer's own tally, says that others may have decided some of the
  batch, shows how many photos have arrived since the horizon, and
  offers to go through any this reviewer skipped. No auto-redirect.

> **Amended by Feature 010 (design §3), 2026-11-30.** The phone half of
> "a phone gets the whole screen for one photo" was never built: the
> screen had no responsive layout and sat under the site header. It now
> has its own route group with **no site header at any width**, fills
> the screen exactly, and below `lg` shows a top-left "Exit review"
> control, two condensed progress lines, and a bottom bar of **Reject ·
> Skip · Approve** (that order at every width, so Reject is never beside
> Approve). Approve and Reject are accepted only once the photo has
> loaded and been on screen for 400ms (Feature 010 US-43), because a
> mis-tapped Approve has no undo. The end screen can start a fresh
> session in one tap. Session logic above is unchanged.

> **Amended by Feature 015 (K6), 2026-12-05.** The screen fetches the
> next photo's image once the current one has loaded or failed, and the
> next page of ten when two photos are left, so a decision does not
> wait on the network. The walk, the horizon, the keyset paging and
> the two figures above are unchanged. The 400ms rule runs from the
> moment a photo appears, whether or not it was fetched ahead.

## 5. Thumbnails — deferred, two options for later

Pagination removes most of the cost of opening the page (bounded number
of images per load instead of hundreds), but each loaded grid cell still
requests the *full* compressed photo (design.md §4 of Feature 002: up to
0.6MB) just to render a small square. Two ways to actually fix that,
neither built in this feature:

1. **Real thumbnails**: generate a second, small image (e.g. 320px)
   client-side at upload time alongside the existing compressed image,
   store its path (`photos.thumbnail_path`), and have grid cells load
   that instead. More storage per photo, a schema change, and more
   upload-path complexity.
2. **Lazy-loading only**: `loading="lazy"` on grid `<img>` tags, no
   schema change — cells outside the viewport don't fetch until
   scrolled into view. Doesn't shrink the per-image payload, but
   combined with pagination (bounded photos per page in the first
   place) may be enough in practice.

Recommendation: ship pagination + lazy-loading first (free); revisit
real thumbnails only if that's still not enough once there's a real
event to measure against.

**Two later decisions touch this, and the measure-first advice survives
both** (Feature 006 design §1a/§1b/§6):

- Feature 006 weighed moving display copies to a store with free egress
  and decided against it — but **not** on grounds that make thumbnails
  more urgent. It measured what these objects actually serve
  (`cache-control: no-cache` with an `ETag`) and found that a cell the
  organizer has already seen is answered with a zero-byte `304`. So the
  repeat-view cost this section worried about is mostly already gone,
  and what thumbnails would still buy is **first-view** bytes and fewer
  per-cell origin round trips on a slow connection. That is a real but
  smaller prize than "each cell pulls 0.6MB" suggests. Measure before
  building, exactly as recommended above.
- Display copies are also decided to become private, read through signed
  URLs. A grid page then needs a signature per visible object. Supabase
  can sign a batch in one call, so that is one extra round trip per page
  rather than one per cell — but a signature that changes per request
  produces a URL the browser has never cached, which would turn every
  cell back into a full download and make the first bullet false.
  Whoever builds the private-bucket feature should sign per page, not
  per cell, hold the signature stable across a window (Feature 006 §6),
  and not let the signing work quietly reintroduce the unbounded query
  this feature removed.

## 6. Mobile breakpoint (US-16)

> **Amended by Feature 010 (design §2-§5), 2026-11-30, after the
> organizer used this layout in Feature 009's live run.** What stands:
> one responsive component, no separate route, the `lg` boundary, and
> a read-only Library. What changes below `lg`:
>
> - **Order.** "Review first", the organizer's decision: Needs Review,
>   then the slideshow, then upload status with Stop as a visible row,
>   then the Library summary, then "Share with guests" and Settings
>   **collapsed**. The page used to open on upload status, sharing and
>   the full settings form. The desktop order is unchanged.
> - **Needs Review** is its live count and one big button into review,
>   shown whenever anything is waiting, even if the loaded cards have
>   been drained by other reviewers. The two inline Approve/Reject cards
>   below go, **provisionally** (Feature 010 P9): they were 56px crops
>   with 24px buttons, and after a decision the next card slid under the
>   thumb.
> - **Slideshow** becomes "On the TV": the newest 18, **newest first**
>   (it showed the six *oldest*, from the oldest-first first page), one
>   tap to take a photo off, removed photos marked in place, and a
>   Refresh. See Feature 010 §4c and §6.
> - **The banner** below goes, **provisionally** (P11); the Library's own
>   card carries the note.
> - **The review screen** now uses the same `lg` boundary. Its full top
>   bar needs ~950-1000px, so the reasoning in the paragraph on `lg`
>   below applies to it too.
>
> The bullets below are the original design, kept for the record.

> **Amended by Feature 012, 2026-12-03.**
> 1. **Confirmed.** P9 and P11 in the box above were confirmed by the
>    organizer on 2026-12-01 (Feature 010 T0.1) and are no longer
>    provisional. That is Feature 010 T5.5 item 5.
> 2. **"On the TV" now starts with what the TV is showing now.** The
>    owner's signed-in TV reports its photo over a private channel, and
>    the phone shows that photo and the two before it, each taken off in
>    one tap (Feature 012 US-56, §4). The newest-18 list below is
>    unchanged. The organizer rejected "Show more" for it on 2026-12-03.
> 3. **The desktop Needs Review grid refills itself when it empties**
>    (Feature 012 §2; §3 above, amended).

Manage Event is desktop-first — search, filters, sort, and bulk
multi-select are built for a mouse/keyboard and a wide grid, and stay
that way. But an organizer will open the same link on a phone (most
likely: standing in the room, during or right after the event), and
"basic functionality" there needs to include the two things a phone is
actually good for in the moment: catching up on Needs Review, and
pulling something off the live slideshow. It should **not** include
Library's search/filter/bulk tools, which don't work well on a touch
keyboard-less screen at this stage.

This is **one responsive component**, not a separate mobile route or
app — a single breakpoint swaps which controls render, using the same
data/queries from §1 and the same actions from Feature 002 §2. No
forked logic to keep in sync.

The breakpoint is Tailwind's `lg:` (1024px), not a phone-only boundary
like `sm:`: the desktop layout needs room for the Library toolbar
(search + three filter controls + Select) on one row *and* a 4-column
grid, and both get cramped well before phone width. So tablets and
narrow laptop windows get the simplified layout too. That's the
intended tradeoff — the simplified layout is a legitimate way to use
the page, not a degraded one.

Below the breakpoint:

- **Banner**: a persistent, dismissible note at the top — "Search,
  filters, and bulk tools work best on a bigger screen" — so the
  narrowed Library isn't mistaken for the whole feature missing.
- **Needs Review**: stays fully functional, but the primary path is the
  "Review one at a time" flow (§4) — it's already single-column,
  large-target, and exactly the right shape for a phone. The section
  shows a couple of pending photos with inline Approve/Reject plus a
  prominent button into that flow for the rest.
- **Slideshow**: stays fully functional — this is real-time, in-the-room
  control (an organizer spotting something on the TV and needing it gone
  from their phone right now), so it's not something to gate behind
  "use a bigger screen." Per-card single-tap "Remove from slideshow";
  bulk multi-select is skipped (a phone doing one photo at a time here is
  fine — the whole point is this section stays small).
- **Library**: read-only preview only — a handful of the most recent
  photos (no actions), total count, and the banner's nudge repeated
  inline ("Open on a computer to search, filter, or bulk-manage the
  library"). No search box, no filters, no bulk select on this
  breakpoint.
