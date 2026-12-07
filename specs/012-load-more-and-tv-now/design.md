# Design: "Load More" Design Review: Top-Up, and What's on the TV Now

Satisfies `requirements.md` US-54 to US-59. Every section names the
requirements it serves. The organizer's two decisions of 2026-12-03 are
inputs (requirements, "The organizer's decisions"). Everything that
changes what people see beyond those decisions is a **provisional
default**, labelled **Pn** where it is made and collected in §8 with
the recommendation and the main alternative. Other specs cite them as
"Feature 012 Pn".

Plan item **F008 C25**. Amends Features 004, 008, 009, 010 and 011, and
`PROJECT.md`. §10 lists every amendment, and each is also recorded in
place, dated, in the spec it changes.

**Against the constitution.**

- **Principle 1 (moderation carries the safety burden).** The top-up
  shows exactly what "Load more" would. The now row is a faster way to
  the one remedy for a mistaken approval. Its one new risk is a forged
  report: a stranger making a member's phone show the wrong photo as
  "on the TV now", so the organizer pulls a good photo while the bad
  one stays up. That would weaken moderation, so who may send a report
  is designed as a safety property (§4b), checked locally and once
  live (§7), and the now row is **not built at all on a channel anyone
  can write to**.
- **Principle 2 (reach).** Nothing here widens who can reach a
  photograph, how long it persists or how it can be enumerated. A
  report carries photo ids only, to the event's members, who can
  already read every photo of the event. The phone reads rows through
  the existing `photos` policy. Nothing is written to the database or
  stored. Even a leaked report would name photos in the slideshow,
  which the public slideshow policy already lets anyone read.
- **Principle 3 (the live path).** The TV is on it. Reporting sits
  beside the rotation, not in it: it never changes what the screen
  shows, sends nothing before its channel is joined, swallows its own
  failures, and its one server-side check (is this the owner?) fails
  to "don't report", never to an error page (§4c).
- **Principle 4 (cost).** No new service and no new bill. The
  provider's realtime messages stay well inside the Free plan's
  verified allowance (§4h), which the course's plan does not need to
  exceed.
- **Principle 5.** Nothing to operate. One migration, adding two
  policies.
- **Deploy order** (`PROJECT.md`). The migration adds policies only.
  Without it, the TV's join is refused, so it never reports, and phones
  say the TV isn't reporting. Nothing that works today stops working.

## 1. What the code does today (read 2026-12-03, at `d85e4f7`)

> **Note 2026-12-07.** §1a, §1b and §1e describe the code Merge A
> started from. §1c and §1d are out of date for Merge B: Feature 011
> rebuilt the slideshow and Merge A built the realtime fake. §4l lists
> what Merge B now builds on.

### 1a. The grid (`src/components/manage/PhotoManager.tsx`)

- **The empty branch ignores the count.** The section's body
  (608-745) first renders "Nothing waiting on you." when the count is
  0, nothing is held and the count is known. Otherwise it renders the
  phone block (617-629, driven by the count, Feature 010 §4b) and the
  desktop block, whose first test is `needsReview.items.length === 0`
  (631). That branch prints "Nothing waiting on you." at `lg` whatever
  the count says (632). The grid, the bulk bar (637-668) and the "Load
  more" bar (726-739) are all inside the other branch, so they vanish
  with the last card.
- **Nothing refills it.** Realtime removes held cards that stop being
  pending (`reconcileAfterPatch`, 228-241, calling `reconcileSection`
  in `sections.ts`) and never inserts. The 30-second poll (288-293)
  refreshes counts only. Once drained, only a reload brings cards back.
- **"Load more" is already keyset.** `loadMoreNeedsReview` (333-353)
  calls `loadMorePending` (`src/lib/review/keyset.ts`), so Feature 009
  T1.6's fix is in the code; its component test is what is missing.
  Three weaknesses matter once loads start by themselves:
  1. the only guard against a second load is the button's `disabled`;
  2. a failure is silent (`r.ok` false does nothing);
  3. `mergeLoaded` keeps a held row removed during the request from
     coming back (the fix of Feature 009's second review round), but a
     row **not yet held** that is decided during the request, and whose
     realtime update arrives before the response, comes back as a
     waiting card. The write precondition then refuses it, so data is
     safe, but the card is wrong.
- **Selection is derived** (148-151): the raw set intersected with the
  held cards. A drained grid has no visible selection.

### 1b. The phone's On the TV list

- `tvList.ts`'s `canAct(tiles, id, refreshing)` lets a tile act the
  moment a refresh has replaced the list (Feature 010 T5.5 item 2).
- The empty message (810-815) depends on whether the fetch failed, not
  on the count, so "On the TV · 3" can sit above "Nothing is on the TV
  yet." (T5.5 item 4).
- The footer (850-855) says where older photos are: a computer.

### 1c. The slideshow (`src/components/Slideshow.tsx`, `src/app/e/[slug]/slideshow/page.tsx`)

- The photo on screen is `photos[tick % photos.length]` (261). Feature
  011, which replaces that with the photo's identity, is specced and
  not built (no `src/lib/slideshow/` yet).
- Nothing records or reports which photo is on screen. The page reads
  no session; it renders the same for the owner and for a guest.

### 1d. The test harness

- `npm test` is Vitest in Node (`vitest.config.ts`, `environment:
  "node"`), with no DOM library installed.
- `npm run test:layout` (Feature 010 §7) builds the app with fixture
  pages and drives Chrome against them. `test/layout/net.ts` answers
  `photos` reads and guarded writes and `events` reads and writes from
  `net.scenario.db`, which a test may change to stand for another
  reviewer. `page.clock` drives the 30-second poll (the T5.5 item 1
  rows). There is no `rpc` route.
- **Realtime is silent.** The fake accepts the socket and never
  answers, so every channel's join times out and retries, and nothing
  is ever delivered. Only the poll moves counts.

### 1e. What contradicts earlier specs

1. **Feature 004 design §1's Feature 009 amendment is wrong about the
   Slideshow and Library sections.** It says their sets "grow rather
   than shrink", so offset paging there can only repeat a photo. The
   Slideshow section's set shrinks whenever a photo is taken off the TV
   (day-3 curation does it in bulk), and Library's shrinks under a
   status or slideshow filter when a photo changes state. A skip there
   needs a removal that this page's realtime missed: removals the page
   sees are reconciled locally, which keeps the offsets aligned.
   Corrected in place; the defect itself is §6's.
2. **Feature 009's Phase 1 decision named jsdom** for the component
   tests, and Feature 010 §9 item 4 repeated it. Nothing provides a
   DOM to Vitest here. §7a chooses the fixture harness instead.
3. **Feature 008's "Build items" list (tasks.md) has a C26 line but no
   C24 or C25.** C25's is added by this feature. C24's is not, being
   Feature 010's.
4. **realtime-js sends a broadcast through a REST endpoint when its
   channel is not joined** (`RealtimeChannel.send`, the `canPush()`
   branch). With today's silent fake, a naive TV would therefore make
   an HTTP request the fake answers 501. The design forbids sending
   before the join (§4c), and the fake's rule enforces it.

## 2. Top-up (US-54)

### 2a. When it fires

**After every render, the event page starts a top-up when all of these
hold:**

1. the desktop layout is showing (§2e);
2. the grid holds no cards;
3. photos are waiting: the server's count is above 0, **or** the count
   is not known yet;
4. no Needs review load is in flight (§2b);
5. no load has already come back failed or empty at the current
   **count generation**: a counter the page increments each time a
   server count of waiting photos arrives, from the realtime-triggered
   refresh or the 30-second poll.

**At zero, not below a threshold.** This is the organizer's "when it
empties". A threshold would add cards while the person is still working
on the last few, and the organizer's reason for accepting the top-up was
that nothing can move under the pointer in an empty grid.

**A grid emptied any way refills the same way:** by co-approvers'
decisions arriving over realtime, by this person's own decisions or a
bulk action, by refused writes, by the server's first page failing to
load, or because nothing was waiting and photos then arrived. The last
is **P1**: the organizer's decision was about a drained grid, and an
empty grid receiving new arrivals is a small extension of it. It fills
a grid that holds nothing, so it does not break Feature 004 §3's rule
against inserting arrivals into a loaded page, which exists because an
insertion misrepresents a page's bounds. A first page has no earlier
bounds to misrepresent.

> **Note 2026-12-07 (Feature 011 T4.8 item 5).** Feature 004 §3's rule
> has since changed (its box "Corrected by Feature 011 (T4.7)"). A row
> joining a section is now inserted when it sorts at or before the last
> held card. New uploads still sort after the last card of an
> oldest-first grid, so they are not inserted, and the argument above
> stands. The top-up also now serves the Slideshow and Library sections
> (Feature 011 T4.6).

**An unknown count tries.** The first page answers the question the
count could not.

### 2b. One loader, one guard

- **One function serves both triggers**, the top-up and the person's
  click. A ref marks a Needs review load as in flight. A click while
  one is in flight does nothing, and the button shows "Loading…",
  disabled, while it is.
- **With nothing held it fetches the first page**: `loadMorePending`
  with nothing held reads from the oldest waiting photo, the same
  query and order as the server page's first load. With cards held it
  reads after the last of them, as today. Reading from the start is
  strictly safe, because any photo still waiting is in the result, and
  no keyset position needs to be kept for an empty grid.
- **Photos decided during the load are dropped.** When a load starts,
  the page opens a set of ids. `reconcileAfterPatch` adds every row
  that is no longer pending and `reconcileAfterDelete` every deleted
  id, whether held or not. When the response lands, rows in the set are
  dropped before merging, and the set is closed. This closes §1a's
  third weakness for both triggers. A decision whose realtime update
  arrives *after* the response needs nothing: the row is held by then,
  and `reconcileSection` removes it.
- **Outcomes are recorded with the count generation they happened
  at:** `{ outcome: "failed" | "empty", gen }`. "Empty" means the
  first page came back with nothing, so nothing is waiting as of that
  read and the count is stale. The page asks for a fresh count at once.
  Neither outcome fires again until the next generation, so with a
  count and a page that disagree there is at most one automatic load
  per count refresh. A failed top-up is retried at the next count
  refresh (within 30 seconds), and at once by "Try again".
  *Settled 2026-12-03, when tasks.md was written:* a load that brings
  back rows **clears** the recorded outcome. A load whose rows were
  **all** dropped as decided during it records nothing, so a top-up
  reads again at once. Each repeat needs a fresh decision during its
  own read, so it cannot loop.
- **What the bar can show while loading.** A load the person asked for
  is also held in state, set in the click handler as `loadingMore` is
  today, so the bar can say "Loading…" and, if it fails, "Couldn't load
  more. Try again." A top-up's loading is not held in state (next
  bullet); it is derived.
- **Why an effect.** Emptiness is only known after state settles, and
  the six ways of emptying (§2a) all reach the same rendered state. So
  a `useEffect` keyed on the five conditions starts the load. It sets
  no state before its first `await`, as `ReviewQueue`'s page fetch
  already does (`PROJECT.md`, React Compiler rules). The "loading" view
  is therefore **derived**, not set: an empty grid with photos waiting
  and no outcome recorded at this generation is, by construction,
  loading or about to.
- **The count is a hint; the page is the truth.** `reconcileSection`
  decrements the count locally when a held row leaves, and the server
  count corrects it within the 800 ms debounce. If the local figure
  reaches 0 early, the top-up waits for the server's; if it stays above
  0 wrongly, the "empty" outcome handles it.

### 2c. What the grid shows (US-54, US-55) — P4

A pure function chooses the view (`needsReviewView`, §2f). Desktop
layout only; the phone block (Feature 010 §4b) is unchanged and keeps
its 52 px reservation, which Feature 010's T5.5 item 1 rows guard.

| Grid holds | Waiting (server) | Load outcome at this generation | Body | Bar |
|---|---|---|---|---|
| H > 0 | N > H | — | the grid | "Showing 1–H of N pending" · **Load 8 more** |
| H > 0 | N ≤ H, or unknown | — | the grid | none (as today) |
| 0 | 0, known | — | "Nothing waiting on you." | none |
| 0 | N > 0, or unknown | none yet | "Loading the next photos…" | "N waiting" · **Loading…** (disabled) |
| 0 | N > 0, or unknown | failed | "Couldn't load the next photos. Check your connection." | "N waiting" · **Try again** |
| 0 | N > 0, or unknown | empty | "Checking what's waiting…" | "N waiting" · **Load 8 more** |

- With the count unknown, "N waiting" reads "Photos may be waiting".
- While any Needs review load is in flight, the bar's button is
  **Loading…**, disabled. A load the person asked for that fails shows
  "Couldn't load more. Try again." in the bar, with the button enabled
  (US-55). With an empty grid, a load the person asked for shows the
  "Loading the next photos…" row whatever outcome was recorded before
  it (§2b, "What the bar can show while loading").
- The heading ("Needs review · N") and the "Review one at a time" chip
  are unchanged, and the chip stays visible in every state.

**Provisional (P4)** for the wording only. The states themselves follow
from decision 1.

### 2d. Selection, and the settle interval (P2, P3)

- **A top-up arrives unselected.** When a top-up lands, the raw
  selection set is cleared in the same update. The visible selection
  was already empty, since the grid was. Clearing the raw set
  guarantees that no id from before can come back selected. *(P2.)*
- **"Load more" keeps the selection** (Feature 004 §2). Appending a
  page at the end changes nothing already selected.
- **A bulk action that empties the grid** clears the selection as
  today (`selectionAfterBulk`), and the top-up follows. If realtime
  empties the grid while a bulk action is in flight, the top-up's cards
  are not in the bulk's ids and its result cannot select them.
- **Topped-up cards ignore Approve and Reject for 400 ms**
  (`DECISION_DWELL_MS`, Feature 010 §3g) after they land, without any
  visual change. A click aimed at a card that has just been decided
  elsewhere cannot land on its replacement. Selection boxes and the
  bulk bar are not gated, because they decide nothing. *(P3.)* The
  landing time is read with `performance.now()` in the load's
  continuation, never in render.

> **Note 2026-12-06 (Feature 011 T4.7 item 4):** Feature 013's settle
> rule gates every card control after a shift, and a grid going from none
> to some cards is a shift. So topped-up cards' selection boxes are gated
> for 400 ms too, superseding "Selection boxes and the bulk bar are not
> gated" above for that case.

### 2e. Desktop only

A small hook, `useMinWidth(1024)`, built on `useSyncExternalStore` over
`matchMedia("(min-width: 1024px)")`, with a server snapshot of `false`.
The top-up's effect runs only when it is `true`. A phone therefore never
tops up: its grid is hidden (Feature 010 P9), and a load would fetch
rows nobody sees. The same hook, negated, gates the now row (§4e). The
server renders "not desktop", and the client corrects it after
hydration without a mismatch, because `useSyncExternalStore` handles
that case.

> **Amended 2026-12-03, from Merge A's cold review (planner role;
> T3.8).** The query is **`(min-width: 64rem)`**, Tailwind's own
> `--breakpoint-lg`, not `1024px`.
> - A media query's `rem` follows the browser's default font size, so
>   `px` and `lg` disagree whenever that setting isn't 16 px.
> - With "Small" text (12 px) and a 900 px window, the desktop grid
>   shows but the gate reads "not desktop". An emptied grid then derives
>   "Loading…" with a disabled button forever.
> - The layout and the gate must be the same query. A unit test pins
>   the constant to `--breakpoint-lg` in the installed Tailwind theme,
>   and to any override in `src/app/globals.css`, so they cannot drift.

### 2f. Interface: `src/lib/review/topUp.ts` (new, pure)

```ts
export type LoadOutcome = { outcome: "failed" | "empty"; gen: number } | null;

export type NeedsReviewInput = {
  held: number;              // cards in the grid
  count: number | null;      // server count of waiting photos; null = unknown
  gen: number;               // count generation (§2a, item 5)
  last: LoadOutcome;         // last load's outcome, if it failed or was empty; see the boxes below for what clears it
  loading: boolean;          // a load the person asked for is in flight (state, §2b); a top-up's is derived
};

/** §2a: should the page start a top-up now? `inFlight` is the ref of §2b (either trigger). */
export function shouldTopUp(i: NeedsReviewInput & { desktop: boolean; inFlight: boolean }): boolean;

export type NeedsReviewView =
  | { body: "grid"; bar: null | { held: number; count: number; loading: boolean; failed: boolean } }
  | { body: "nothing" }
  | { body: "loading" | "failed" | "checking"; waiting: number | null };

/** §2c's table. */
export function needsReviewView(i: NeedsReviewInput): NeedsReviewView;

/** §2b: rows decided while the load was in flight are not shown. */
export function dropDecidedDuring(rows: Photo[], decided: ReadonlySet<string>): Photo[];
```

`PhotoManager` keeps `last`, `gen` and `loading` in state, the in-flight
flag and the decided-during set in refs, and `refreshCounts` increments
`gen` when the pending count arrives.

*Added 2026-12-03, when tasks.md was written:* `loading` and the bar's
`loading` and `failed` flags were missing from the draft, which left
§2c's bar states for a held grid without a source. With an empty grid,
the body is `loading` when `loading` is true, or when no outcome is
recorded at `gen`. With cards held, `bar.loading` is `loading`, and
`bar.failed` is a recorded `failed` outcome while nothing is loading.
Top-ups happen only with an empty grid, so with cards held a failure
can only be the person's.

> **Settled 2026-12-03, after Merge A's build (planner role; T3.7).**
> The implementer raised three cases the sections above left open.
>
> 1. **A page landing in an empty grid is a top-up landing, whatever
>    started it.**
>    - §2d's P2 (clear the raw selection in the same update) and P3
>      (the 400 ms settle) apply when a person's **Try again** or
>      **Load 8 more** fills an empty grid, too.
>    - The reason: with the grid empty, the bar and body sit where the
>      cards will land. A second click on "Try again" would otherwise
>      land on a fresh card's Approve.
>    - "Load more keeps the selection" still holds wherever a page is
>      *appended* to cards already held.
> 2. **A load that lands rows while the count is unknown asks for a
>    fresh count at once.** This is the same request §2b makes for an
>    empty first page. The heading then never reads "· 0" beside cards
>    for up to a poll's 30 seconds. It adds one count read, only when
>    the count is unknown.
> 3. **Any load that completes without error clears a recorded
>    `failed` outcome,** whether it brought rows, none, or only rows
>    dropped as decided during it.
>    - It then records `empty` only if it was a first page that came
>      back with nothing.
>    - A load onto a held grid that comes back with **no rows at all**
>      (none dropped) asks for a fresh count. Otherwise "Showing 1–H of
>      N pending" with **Load 8 more** would stay wrong until the poll.
>    - This replaces "a load that brings back rows clears the recorded
>      outcome" in §2b and the `last` comment in the interface above,
>      for `failed`. An all-dropped load still records nothing, so the
>      loop argument in §2b is unchanged.
>
> **Amended again 2026-12-03, from Merge A's cold review (T3.8):**
> - **"Landing in an empty grid" is judged when the page lands,** not
>   when the load started. P2 and P3 apply if the grid holds no cards at
>   the moment the response is applied.
>   - A **Load 8 more** started on a held grid that realtime empties
>     before the response arrives therefore lands as a top-up.
>   - Where the read *starts* (from the oldest waiting photo, or after
>     the last held card) is still decided when it starts.
> - **A load that throws is a failed load.** Whatever the loader
>   throws:
>   - `failed` is recorded at the current generation;
>   - the decided-during set closes;
>   - a click's loading state clears;
>   - the in-flight flag is released by the same path as any other
>     outcome.
>
>   Nothing can leave the grid on a disabled "Loading…".
> - **The in-flight release does nothing on mount.** It acts only on a
>   change of the outcome counter. Under React's development
>   double-mount, it would otherwise release the flag of a load still
>   in flight, and a second read would start. Production is unaffected,
>   but the rule is the same everywhere.
>
> Also recorded, as built and accepted:
> - With cards held, a failed load the person asked for shows "Couldn't
>   load more. Try again." in place of "Showing 1–H of N pending", and
>   the button stays **Load 8 more** and does the retry.

### 2g. Rejected

| Alternative | Why not |
|---|---|
| A button-only "Load the next N" | Rejected by the organizer (decision 1) |
| Top up below a threshold | Adds cards while the person works the last few; the decision was "when it empties" (§2a) |
| Refetch the grid on every count change, as a live list | Cards move under the pointer whenever anyone decides anything |
| Insert realtime arrivals into the grid | Feature 004 §3's rule; and arrivals are not ordered by when they arrive. *(2026-12-07: that rule now inserts a row sorting within the held cards. Arrivals sort after them, so this row stands.)* |
| Keep the old keyset position after emptying and read after it | Saves nothing, and a photo still waiting behind that position would be skipped |
| Start the load from the reconcile callbacks | Emptiness is only known inside state updaters, which must stay pure, and it misses the first-load, failed-page and arrival cases |

## 3. "Load more" whenever more are waiting (US-55)

The bar moves out of the non-empty branch and follows §2c's table: it
shows whenever photos are waiting beyond what the grid holds, including
when it holds none. The person's click and the top-up share §2b's
loader, guard and decided-during set. A failed click shows "Couldn't
load more. Try again." Today it shows nothing.

## 4. What's on the TV now (US-56, US-57)

> **Decided by the organizer 2026-12-06 (from the live check, step B4):
> the phone's TV list follows the TV's playing order.** Today it shows
> the newest 18 newest-first while the TV plays oldest-first, which the
> organizer found counterintuitive ("images are shown in reverse order
> on my phone from what the slideshow is displaying", Feature 009
> T3.8's record).
> - ~~For Merge B's planning, decide: the window; how it joins the "On
>   the TV now" row; that nothing moves under a finger.~~
> - **Settled by the planner 2026-12-07 in §4k (P15):** the list is the
>   **newest 18 on the TV, in playing order**, and the now row also
>   fills in playing order. No question for the organizer.
>   US-56 and Feature 010 US-46 are amended.
>
> **Reconciled 2026-12-07 against the code at `d045f6a`** (§4l). Since
> this section was written, Features 011, 013 and 014 have shipped, and
> so has Merge A. §4c, §4e, §4g, §4i, §4j, §7 and §9 are corrected in
> place, each marked with that date.

### 4a. Transport: a private Broadcast channel per event

**Decision.** The TV sends a short report on the provider's realtime
**Broadcast**, on one **private** channel per event, `tv-now:<event
id>`. Members' phones on the event page listen to it. Nothing is
written to the database and nothing is stored.

| Option | For | Against |
|---|---|---|
| **Broadcast, private channel** (chosen) | Ephemeral, as the decision asked; authorization by row-level policies the provider checks when a client joins; one more channel on sockets the TV and phones already hold; messages well within the allowance (§4h) | A migration on the provider's message table; enforcement can be shown only on the live project (§7g); a phone waits up to one report after joining (§4d) |
| Presence, private channel | A phone gets the TV's state the moment it joins; a closed TV leaves by itself | More protocol (state, diffs, leave timing) to fake and reason about. A TV whose socket stays open while its page has stopped advancing still needs the phone's own staleness rule, so the automatic leave saves nothing. Authorization the same |
| A row the TV updates, delivered by Postgres Changes | Ordinary table policies, fully testable locally | A write every display time all session (~720 an hour); persisted state, which the decision ruled out; the provider authorizes each change against each subscriber; a second table in the realtime publication |
| A public channel, the phone checking each id is in the slideshow | No migration | Anyone with the public key and the event's id, both public, could send. The check stops ids from outside the slideshow, not misdirection to another photo in it. A safety change (principle 1) |
| The phone works out the TV's position from playing order and the interval | No traffic | It cannot know when the TV loaded, where it started or when it cut; wrong by an unknown amount |

### 4b. Who can send and who can receive

**The policies**, in a new migration `<ts>_tv_now_showing.sql`, on the
provider's `realtime.messages` table, both `to authenticated`:

```sql
drop policy if exists "tv-now: members receive" on realtime.messages;
create policy "tv-now: members receive" on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and exists (
      select 1 from public.events e
      where (select realtime.topic()) = 'tv-now:' || e.id::text
        and public.can_moderate_event(e.id)
    )
  );

drop policy if exists "tv-now: the owner sends" on realtime.messages;
create policy "tv-now: the owner sends" on realtime.messages
  for insert to authenticated
  with check (
    extension = 'broadcast'
    and exists (
      select 1 from public.events e
      where (select realtime.topic()) = 'tv-now:' || e.id::text
        and e.organizer_id = (select auth.uid())
    )
  );
```

- **Receive is membership** (`can_moderate_event`, `PROJECT.md` Access
  control rule 2): the owner, and co-approvers once Feature 009 admits
  them. They already hold the power the now row exercises (Feature 009
  US-34).
- **Send is the owner's identity**, not membership, as deletion is. A
  co-approver can listen and cannot send, so only the owner's screens
  can report (US-57). An anonymous session without a place gets
  neither, and the `anon` role gets nothing, because both policies are
  `to authenticated`.
- **`exists` with string equality** never raises on a malformed topic;
  a cast of the topic's tail to `uuid` would. `(select …)` evaluates
  `realtime.topic()` and `auth.uid()` once per statement.
- **Broadcast only.** Presence is not used. If T0.2 finds that a join
  with presence switched off still needs read access to presence, add
  `'presence'` to the **receive** policy only, never to send.

**What the database cannot show**, and where each is settled. Read from
the provider's Realtime Authorization documentation; **T0.2 confirms
each and records the source and date here** before any Phase 6 code:

1. A private channel's join is checked against these policies, using
   `realtime.topic()` and the message's `extension`.
2. The check happens at join and holds for the connection. So
   **revoking a co-approver** (rotating the link, Feature 009 §9)
   removes their access to photographs at once, but their phone may
   keep receiving reports until it reconnects or its token refreshes,
   within about an hour. Accepted: a report names an approved photo on
   the room's own screen and grants nothing.
3. **A public channel with the same name is a different channel.** A
   client with only the public key that joins `tv-now:<id>` without
   `private` cannot reach a private subscriber.
4. Private channels are available on the Free plan and on Pro, with
   the project's "allow public access" setting left on. The guest
   slideshows' Postgres Changes channels are public and must stay so.
5. Broadcasts sent by clients are not stored.
6. *(Added 2026-12-03, when tasks.md was written. Read live at T0.3,
   not from documentation.)* The role that applies migrations on push
   may create policies on `realtime.messages`. `create policy` needs
   the table's owner, or a member of its owner's role, and the provider
   owns its own schemas. Nothing in the draft checked this. If it is
   false, the migration fails on push.
>
> **Item 6 holds (read live 2026-12-07, T0.3).** `postgres` is not the
> owner (`supabase_realtime_admin`) or a member of it, so `pg_has_role`
> reads `false`. But Supabase's `supautils.policy_grants` lists
> `realtime.messages` for `postgres`, which lets the migrating role manage
> policies on it, as it already does on `storage.objects`.

> **T0.2 record, 2026-12-03 (planner role).** Read the provider's
> documentation, then the Realtime server's source, because the
> documentation was ambiguous on item 4 and silent on item 3.
>
> Sources:
> - **Documentation:** `supabase.com/docs/guides/realtime/authorization`,
>   `…/broadcast`, `…/settings` and `…/limits`, read 2026-12-03. The pages
>   carry no date.
> - **Server source:** `github.com/supabase/realtime` at `8ccb3f2`
>   (main, 2026-12-03). It is open source, but the hosted service may
>   run another version, so §7g step 4 remains the check of record.
>
> 1. **Holds.**
>    - *Authorization:* "adding Row Level Security policies to the
>      `realtime.messages` table"; `realtime.topic()` "returns the Channel
>      topic the user is attempting to connect to"; "For Broadcast
>      messages, the value of `realtime.messages.extension` is
>      `broadcast`."
>    - *Source:* `realtime_channel.ex` runs `maybe_assign_policies`
>      whenever the join is private (`private?: true`). It admits the
>      join only if broadcast or presence **read** is granted.
>    - So the sender must also pass the receive policy. The owner does,
>      as a member.
> 2. **Holds, with the window stated.**
>    - *Authorization:* "Client access policies are cached for the
>      duration of the connection." They are refreshed when "A new JWT
>      is sent to Realtime from a client via the `access_token` message".
>      A revoked user keeps receiving "until their JWT expires or a new
>      one is sent".
>    - *Source:* on `access_token` the channel re-evaluates its policies,
>      and leaves if read was revoked (`check_read_permissions_revoked`).
>    - supabase-js sends a new token on every refresh (step 3 below). So
>      a revoked co-approver stops receiving at their next token refresh,
>      within the token's lifetime (an hour by default), as this section
>      assumed.
> 3. **Holds, by source.**
>    - The documentation states it only for database broadcasts: "A
>      public broadcast only reaches public channels and a private
>      broadcast only reaches private channels".
>    - *Source:* `Tenants.tenant_topic/3` names a public join's PubSub
>      topic `<tenant>:<topic>` and a private one's
>      `<tenant>-private:<topic>`.
>    - So a public `tv-now:<id>` is a different channel. Its broadcasts
>      run no write check and never reach private subscribers.
> 4. **Holds, by source. The documentation reads otherwise; the source
>    decides it.**
>    - *Authorization* says: "To enforce private channels you need to
>      disable the 'Allow public access' setting". *Settings* says that
>      while enabled, "no policy check runs, but anyone holding your
>      project's anon key can subscribe to and broadcast on any public
>      channel".
>    - *Source:* the setting is the tenant's `private_only` flag, and its
>      only effect is `only_private?/2`, which rejects **non-private**
>      joins. A private join runs the policies either way.
>    - So the documentation's "enforce" means *forcing every channel to
>      be private*, which this design does not need. Item 3 keeps a
>      public join of the same name apart.
>    - The guest slideshows' public Postgres Changes channels need the
>      setting **left on**, and turning it off would break them.
>    - *Plan:* the documentation names no plan limit, and the source has
>      no plan gate.
>    - Because the documentation reads otherwise, §7g step 4 gains (c),
>      and T0.3 reads the setting.
> 5. **Holds.**
>    - *Authorization:* "Realtime does not store any messages in your
>      `realtime.messages` table." Only database broadcasts are stored,
>      for 3 days.
>    - *Source:* clients can now ask, per message, for a broadcast to be
>      persisted. That needs a separate `persistence` write policy
>      (`extensions_to_probe`).
>    - The send policy here admits `extension = 'broadcast'` only, so no
>      report is ever stored. **Never widen it to other extensions.**
>
> **Presence (Broadcast only): no presence policy is needed.**
> - The client sends `presence.enabled: false` when no presence listener
>   is bound (`RealtimeChannel.js`, realtime-js 2.116.0).
> - The server admits a join on broadcast read alone.
>
> **How the browser client sends the token** (realtime-js and
> supabase-js 2.116.0):
> - supabase-js's `_handleTokenChanged` calls `realtime.setAuth(token)`
>   on `INITIAL_SESSION`, `SIGNED_IN` and `TOKEN_REFRESHED`, and clears
>   it on `SIGNED_OUT`.
> - realtime-js puts `access_token` in the join payload and pushes an
>   `access_token` message to channels that have already joined
>   (`RealtimeClient._performAuth`).
> - **For the build (T7, T8):** call `await supabase.realtime.setAuth()`
>   before subscribing to the private channel, as the documentation's
>   own example does ("Needed for Realtime Authorization").
> - That way a join on page load cannot go out before the session's
>   token is set, which would make the server refuse it as the anon
>   role.
>
> **Stop condition: not met.** Items 1, 3 and 4 hold. Phase 6 may start
> once T0.3's live reads are recorded.

**Stop condition.** If T0.2 finds item 1, 3 or 4 false, the now row is
not built. Phase 6 onward stops and returns to the planner, and the
organizer is told. It is never built on a public channel (§4a). If
T0.3 finds item 6 false, Phase 6 stops and returns to the planner
before the migration is written. The policies might still be applied
another way, but that is a deploy-order decision for the spec, not for
the implementer.

**Verified without the live project** (§7f): the two policies' logic,
against a local stub of `realtime.messages` and `realtime.topic()` that
mirrors the live definitions T0.3 reads. **Verified once on the live
project** (§7g, P14): items 1 and 3, positively and negatively.

**Deploy order.** The migration adds policies only. Without it, the
private join is refused for everyone: the TV never sends, and phones
say the TV isn't reporting. Push it in its own commit and confirm it
applied by its effect (`PROJECT.md`, "Migrations and deploy order").

### 4c. The report (US-57) — P9

- **Shape.** Broadcast event `showing`, payload
  `{ v: 1, screen: string, ids: string[] }`. `ids` holds the photo on
  screen first, then the distinct photos shown before it, most recent
  first, **at most three**, and is empty while the TV shows nothing.
  `screen` is a random id made once per page load, inside the effect
  that opens the channel, never in render.
- **When.** At once on joining; whenever the photo on screen changes
  (an advance, a cut after a removal, the first photo arriving, the
  last one leaving); and whenever nothing has been sent for
  **10 seconds** (`REPORT_HEARTBEAT_MS`), so that a TV showing one
  photo, or none, still reports. *Granularity, ruled 2026-12-07:* the
  timer checks once a second, so a heartbeat goes 10-11 s after the
  last send. `NOW_FIRST_WAIT_MS` (12 s) and `NOW_STALE_MS` (25 s)
  already allow for that. The heartbeat is a second timer on
  the TV that only sends. Feature 005 §2's single interval, which
  advances the screen and re-checks the upload window together, is
  untouched.
- **Only while joined.** Nothing is sent unless the channel's status is
  `SUBSCRIBED`, so realtime-js never falls back to its REST endpoint
  (§1e item 4). On every (re)join, the current report is sent at once.
- **Who reports. P9:** only a slideshow running in the **event owner's
  signed-in browser**. The slideshow page asks the server for the
  signed-in user (`getUser()`) and passes `report={user?.id ===
  event.organizer_id}` to `Slideshow`. An error counts as "no". A
  guest's browser has no session, so it neither reports nor joins the
  channel at all. A co-approver's session is not the owner. This
  follows Feature 011 P2, confirmed: the TV runs in the owner's
  signed-in browser. A TV opened signed out does not report, and the
  phones say so (§4d), which also warns that its removals take up to
  30 seconds (Feature 011 §4b).
  *Added 2026-12-07:* `page.tsx` already reads `fetchSlideshowAll` and
  `event_photo_count` in one `Promise.all` (Feature 014 §3). The
  `getUser()` call joins that `Promise.all`, so the owner check adds no
  round trip to the page load.
- **What it watches.** The reporter reads only the id of the photo on
  screen, and keeps the last three distinct ids itself (`pushShown`,
  §4j). It does not read the rotation's state, so it works the same on
  today's component and on Feature 011's (§4i).
  *Corrected 2026-12-07:* Feature 011 is live, so there is one
  component. The id is `rotation.currentId` in `Slideshow.tsx`
  (`null` while the screen shows nothing). It changes on an advance,
  on a cut when the photo on screen leaves, and when the first photo
  arrives or the last one leaves. A refresh or a live change elsewhere
  does not change it, which is Feature 011's whole point, so the report
  changes exactly when the screen does.
- **Only while visible. P16** *(added 2026-12-07)*. A TV page that is
  hidden (a background tab, a minimised window) is not on any screen,
  so it sends nothing, heartbeat included. When it becomes visible
  again it sends at once. Phones then say "The TV isn't reporting"
  after 25 seconds (§4d), which is true. This matches Feature 014's
  refresh, which also pauses while the page is hidden (Feature 014 §4).
  The rotation keeps advancing while hidden, as it does today; only the
  report pauses.
- **Never affects the slideshow.** All channel work sits in its own
  effects; every send is wrapped so a failure is ignored; the rotation,
  the poll, the event channel and the QR are untouched (US-57).
  *Made exact 2026-12-07,* against today's `Slideshow.tsx`. Untouched:
  the rotation reducer and its dispatches; the live interval
  (`intervalSeconds` state) and the advance effect keyed on it; the
  event-update counter (`eventStampRef`); the refresh runner and its
  visibility listener (Feature 014); the `photos-<id>` and
  `event-<id>` channels; and the QR. The reporter adds its own effects
  and refs only. It must not add `rotation` to any existing effect's
  dependencies, which is Feature 011 T5.1 row 6's breakage: that
  restarts the interval on every live change.
- **Nothing kept.** No row, no log. T0.2 item 5 confirms the provider
  does not store client broadcasts.

### 4d. The phone's rules: waiting, staleness, several screens — P7, P8

- **Waiting.** From the moment the now row appears (page load, or the
  page coming back into view), the phone says "Waiting for the TV…"
  until a report arrives.
- **Not reporting. P7:** if no report arrives within **12 seconds**
  (`NOW_FIRST_WAIT_MS`: the 10-second heartbeat plus margin), or the
  screen being followed sends nothing for **25 seconds**
  (`NOW_STALE_MS`), the phone says **"The TV isn't reporting. Use the
  list below."**, and clears the slots. A TV that has been closed, gone
  offline, slept, or been opened signed out all look the same, and in
  each case the phone cannot know what is on the screen. *(2026-12-07:
  so does a TV page that is hidden, P16, §4c.)* *Alternative:*
  keep the last photos, greyed, with "last reported a minute ago".
  Rejected as the default because a greyed photo still reads as "on
  the TV" at a glance, and is a tap target that may be wrong.
- **Between photos** there is no state to show. Feature 011's cuts are
  instant, and a TV showing nothing reports `[]`: "Nothing is on the
  TV."
- **Several screens. P8:** each report names its screen. The phone
  tracks every screen it hears from, and follows the one it has heard
  from **longest** among those not stale. A reloaded TV is a new
  screen. When others are reporting too, the label line says "1 of 2
  screens". On a stale followed screen, the phone moves to the next
  longest. The course has one room screen (Feature 008 §15i, Q2), and
  the longest-running screen is the one that has been on the wall all
  day, rather than an owner's phone opened to check something.
  *Alternative:* one slot per screen.
- **A hidden phone** stays subscribed while the page is open. It loads
  rows and images only while the page is visible. On coming back into
  view with no fresh report, it shows "Waiting for the TV…" again,
  timed from that moment.
  *Made exact 2026-12-03, when tasks.md was written:* on coming back
  into view (`shown`), the phone **forgets every screen and empties the
  slots**, then waits for the next report. A report's age cannot be
  trusted across a hidden period, because a sleeping phone may suspend
  its socket and its clock. The cost is up to one display time, or one
  heartbeat, of "Waiting for the TV…" after unlocking. The first report
  then fills the row left to right (§4e).
- **A refused join** (the channel reports an error, not a timeout)
  dispatches `joinFailed`, which shows "The TV isn't reporting" at
  once. A join that times out is retried by the client, and the
  12-second rule covers it. *(Added 2026-12-03, as above.)*
- **No polling fallback, and why that is allowed.** `PROJECT.md`
  (Realtime) pairs every subscription with a poll. Here there is
  nothing stored to poll, because decision 2 asked for nothing to be
  kept. So the fallback is the warning and the list below it, which
  keeps its own refresh. *(Added 2026-12-03, as above;
  `PROJECT.md` amended to say so.)*

### 4e. The phone's state (US-56)

A pure reducer, `src/components/manage/nowOnTv.ts`, driven by:
`shown(now)` (the row appears or the page comes back into view),
`report(payload, now)`, `tick(now)` (a one-second interval in the
component), and `joinFailed(now)`. `now` is `performance.now()` read in
each callback, never in render. A tick that changes nothing returns the
same state object, so the page does not re-render every second.

| Constant | Value | Why |
|---|---|---|
| `NOW_SLOTS` | 3 | The photo on screen and two before it: at 5-8 seconds a photo, 15-24 seconds of TV, which covers getting a phone out (P5) |
| `NOW_FIRST_WAIT_MS` | 12,000 | One heartbeat plus margin |
| `NOW_STALE_MS` | 25,000 | Two and a half heartbeats |
| `NOW_SETTLE_MS` | 1,000 | §4g |
| `REPORT_HEARTBEAT_MS` (TV) | 10,000 | §4c |

All are tuning constants.

**Slots keep their photo. P5.** A report's ids are placed so that a
photo already in a slot stays in that slot. New ids take the slots
whose photo is no longer in the report, lowest first. When the row is
filled from empty, the report's order fills it left to right: now,
then just before, then before that. So after the first fill each new
photo replaces the **oldest**, and each photo holds one place for about
three display times. The "Now" badge moves from slot to slot; the
photos do not. Each slot records when its photo arrived (`since`), for
§4g. *Alternative:* a single "Now" slot, the decision's literal words.
It misses the photo someone pointed at whenever the TV has moved on
before the phone is out, which at 5 seconds a photo is often.

> **Corrected 2026-12-07: the row fills in playing order (P15, §4k).**
> The sentence "fills it left to right: now, then just before, then
> before that" contradicted §4f's sketch, which shows `[Before]
> [Before] [NOW]`. It also put the row in the reverse of the TV's
> order, which is what the organizer objected to in the list. The rule
> is now:
> - **From empty**, the report's ids go in **oldest first, from the
>   left**: with three ids, `[before that] [just before] [NOW]`. With
>   fewer, they fill from the left and the rest stay empty.
> - **After that**, new ids take the free slots: empty ones, and those
>   whose photo is no longer in the report. They go in oldest first,
>   starting at the slot right of the newest photo kept, and wrapping.
>   With a full row and one new photo, that is the oldest photo's slot.
>   So as the TV advances, the "Now" badge moves **one slot to the
>   right, wrapping to the left**, and every photo stays put. More than
>   one new id at once happens only after a missed report.
> - **A report that shares nothing with the slots** (another screen
>   followed, or after `shown`) is a fill from empty.
>
> Read left to right, the row is the TV's order with one wrap in it.
> That is the cost of P5 (nothing slides), and the organizer confirmed
> P5.

**Rows for the slots.** `PhotoManager` keeps a map of known photo rows,
filled from the TV tiles and the desktop slideshow list, patched by its
existing realtime handler and by every write's result. The now row asks
for ids it lacks with `fetchPhotosByIds(supabase, eventId, ids)` (new,
`src/lib/review/photosById.ts`): this event's photos only, through the
existing `photos` policy, only while the page is visible. An id the
fetch does not return is shown as an empty slot marked "Not available",
with no action. A row that is not approved and in the slideshow is
shown as "Off the TV", with no action.

> **Corrected 2026-12-07: an off slot stays off, and the rows live with
> the slots (P17).**
> - **The gap.** The paragraph above derives "Off the TV" from the row
>   as it is now. Since Feature 011 T4.5-T4.7, putting a photo back is
>   a first-class flow (the organizer's R2 check). A photo taken off
>   from the row and put back within a few seconds would flip its slot
>   from "Off the TV" back to "Take off TV" under a finger. Meanwhile
>   the list below keeps its tile off until Refresh (`tvList.ts`). So
>   US-56's "the same state in both" could not hold.
> - **The rule.** A slot that has shown its photo as off the TV **stays
>   off until a different photo takes that slot**, even if the photo is
>   put back. That is `tvList.ts`'s rule for tiles, applied to slots.
>   When the TV next reaches the photo, it arrives in a slot as a new
>   photo with its current state. Taking a photo off from either the
>   row or the list marks it off in both. Putting one back shows it on
>   the TV again in the list after a Refresh, and in the row when it
>   next arrives there, so the two can differ for up to three display
>   times after a put-back and a Refresh. Both are safe: the slot's tap
>   does nothing, and the tile's takes off a photo that is on the TV.
> - **Where the rows live.** The latch needs to see every change to a
>   slot's row, so the slots' rows move into the reducer (§4j), and
>   `PhotoManager` no longer passes a `knownRows` map. It forwards every
>   row that passes through `reconcileAfterPatch` (realtime and every
>   write's result) and every id through `reconcileAfterDelete`, as it
>   already does for the tiles. A hook keeps a cache of rows it has
>   seen, seeded from the tiles and the desktop slideshow page, so a
>   photo already on the page costs no read. It fetches the rest by id,
>   only while the page is visible.
> - **Deletions.** Filtered subscriptions probably receive none
>   (`PROJECT.md`, Realtime). A photo deleted while in a slot shows as
>   on the TV until a tap's guarded write reads it back as gone, which
>   marks it off. The TV itself drops it at its next refresh (≤ 30 s).

### 4f. Layout (US-56): a fixed row above the list

```
390 × 664, owner, the TV reporting
┌──────────────────────────────────────────┐
│ ON THE TV · 58                 [Refresh] │  heading, as today
│ On the TV now                            │  label line: one line, fixed height
│ [ Before ] [ Before ] [  NOW   ]         │  three fixed square slots; the badge
│ [take off] [take off] [take off]         │  moves, the photos do not
│ In the order the TV plays them. Tap a    │  caption (2026-12-07, §4k)
│ photo to take it off the TV.             │
│ (Refreshing…)                            │  status line, fixed height, as today
│ [tile] [tile] [tile]                     │  the newest 18, in playing order
│ …                                        │  (§4k): oldest of them first
└──────────────────────────────────────────┘
```

- **The label line** is one line high in every state, truncated, with
  `aria-live="polite"`, like the list's status line (Feature 010 §4c).
  It reads "On the TV now", or "On the TV now · 1 of 2 screens", or
  carries the waiting, not-reporting and nothing-on-the-TV messages.
- **The slot row** is always three squares in the tiles' own grid
  (`grid-cols-3`, the same gap), so it is exactly one tile row high at
  every width. In states without photos the squares are empty, and the
  message sits in the label line. The row's box, and the tiles' boxes
  below it, are identical in every state (§7e checks this).
- Each slot looks like a tile: the photo, a "Take off TV" strip across
  its foot, "Now" as a small badge on the current one, "Off the TV" and
  greyed when off. Its accessible name begins "Take off the TV" and
  says "on the TV now" or "shown just before", plus the uploader's
  name.
- Phone layout only (**P10**). The desktop slideshow section keeps
  playing order and gains nothing.
- The list's footer is unchanged: "Showing the newest 18 of 58. To find
  an older one, open this page on a computer." Decision 2 rejected
  "Show more".
- *Added 2026-12-07:* an empty slot (waiting, not reporting, nothing
  on the TV) holds **no `<img>` and no button**. Existing rows find the
  list's tiles with `img:visible` inside the section and with buttons
  named "Take off the TV…", and the manage fixtures' realtime is
  silent, so those rows keep finding tiles. If a state used by an
  existing row does put an image in a slot, scoping that row's locator
  to the list is signed off here: the claim each row tests is about the
  list.

### 4g. The tap (US-56) — P6

The row is **live**: it follows the TV. A tap must still never act on a
photo the person did not mean.

- **A tap acts on the photo that was in the slot when the finger came
  down.** On `pointerdown` the component records the slot, its photo
  id, when that photo arrived in the slot (`since`) and the time. On
  `click` it acts on that recorded id, even if the slot has changed
  since. *(`since` added to the record 2026-12-03: without it, the
  settle rule below cannot be judged once the slot has changed.)*
- **Only if that photo had been in that slot for `NOW_SETTLE_MS`**
  (1 second) when the finger came down. Otherwise nothing happens, with
  no visual change, as with the review screen's rule (Feature 010 §3g).
  A keyboard activation has no `pointerdown`, so it uses the slot's
  photo and the time of the click.
- **Why 1 second, not 400 ms.** The review screen's 400 ms exists for
  a second tap after the person's own decision. Here the content
  changes by itself, while the person is aiming. Noticing a change and
  holding back a tap takes longer than a double tap, and with photos
  holding their slot for about three display times (§4e), a 1-second
  wait costs almost nothing. A tuning constant.
- **The write** is the existing guarded removal: `updateOne(photo,
  "removeFromSlideshow")`, through `decidePhoto` with expected status
  `approved` (Feature 009 §6). A slot shows busy while it is in flight,
  then off, or live again with the existing notice if it failed. The
  result goes through `reconcileAfterPatch`, so a tile for the same
  photo in the list below turns off too, and a removal made from the
  list, or by anyone else, turns the slot off.
- Then the TV cuts away from the photo at once (Feature 011 US-51,
  signed-in TV), reports the next photo, and the next one takes the
  oldest slot. The photo just pulled keeps its slot, marked "Off the
  TV", until it is the oldest.
  *Added 2026-12-07 (P17, §4e):* it stays marked off even if someone
  puts it back meanwhile. A slot never turns from off to live, so the
  settle rule only ever has to judge a photo's arrival.
  *Checked 2026-12-07:* Feature 011 T4.3 step A6 (second run, 12-06)
  saw a photo taken off the signed-in TV leave it within a second or
  two, so "at once" is observed, not only designed.

*Alternative (P6):* a **snapshot**, captured with the list (page load,
Refresh, coming back to the page) and never changing by itself. Nothing
moves at all, but the row then describes the TV as it was when the list
was last refreshed. Someone already looking at the phone when a photo is
pointed out would need a Refresh first, and the row would not show "what
is on the TV now", which is what the organizer asked for.

### 4h. Cost

- **Messages.** One report per photo change, about 450-720 an hour at
  5-8 seconds a photo, each delivered to every member's phone that has
  the event page open, say up to five. Over the course's two sessions
  and the dry run, about 90 hours of TV, that is at most ~0.4 million
  messages. With Feature 008 §4's existing ~0.3 million, about 0.7
  million fits inside the **Free** plan's verified 2 million a month
  (Feature 008 §0). *Corrected 2026-12-03:* the draft also cited "5
  million on Pro". Feature 008 §0 records Pro's realtime figures as
  unverified and not load-bearing, and this estimate does not need them.
- **Connections.** None new: one more channel on sockets the TV and
  phones already hold.
- **Egress.** A phone with the page visible loads each new photo's
  display copy once, as a slideshow viewer does (Feature 008 §2a:
  distinct photos × size), about 80 KB a second at 5 seconds a photo,
  only while visible. *(Amended 2026-12-05, Feature 008 T2.1: ~40 KB/s
  at the measured mean display copy, ~85 KB/s at the p90.)* Bounded by staff phones held open, a handful
  against Feature 008's 50-80 viewers; negligible against Pro's 250 GB.
  Over venue wifi it is one more viewer per phone held open.
- **Database.** The policies run at each join, not per message. The
  phone's row fetches are one small read per new photo while visible,
  and fewer once its map holds the slideshow.

### 4i. Ordering with Feature 011

Feature 011 (C26) holds the photo on screen by identity. **The now row
is built after it, as its own change, not inside it.**

- **Why not inside it.** Feature 011 is a defect fix kept small on
  purpose, with its defaults already confirmed. The now row adds a
  migration, a new channel, the phone's half and its own review. Tying
  them together would tie C26's date to C25's, and C26 is the one the
  room sees.
- **Why after.** Both change `Slideshow.tsx`. Building the reporter
  after Feature 011's T2.2 means writing it once, against the final
  component.
- **The dependency is soft.** The reporter watches only the id of the
  photo on screen (§4c), which today's component also has. If Feature
  011 is not merged by Mon 2027-01-11, build the reporter on today's
  component, and let Feature 011 rebase. Its report is exact either
  way; it just changes more often while the screen still jumps.
- **Division of work.** Feature 011 owns the rotation, the refresh and
  the fixture page `src/app/fixtures/slideshow/page.fixture.tsx` (its
  T5.1). This feature owns the reporter, the `report` prop, the
  slideshow page's owner check, and the realtime fake. Whichever change
  lands first creates the slideshow fixture page and the fake's
  `rpc/event_photo_count` route, and the other uses them.
- **One live sitting.** This feature's check (§7g) runs in the same
  sitting as Feature 011's T4.3, which already has the TV and a phone
  in hand.

Feature 011 is amended in place to say so.

> **Settled 2026-12-07: Feature 011 shipped first, so this section's
> conditions are moot.**
> - Feature 011 went live on 2026-12-05 (`3b7c43c`), and its T4.5-T4.7
>   (the live interval, the event-update counter, in-range inserts on
>   the manage page) on 2026-12-06 (`e499c73`). Feature 014's bounded
>   refresh went live on 12-05 (`a9869f0`). The reporter is built on
>   today's `Slideshow.tsx`; the 01-11 fallback no longer applies.
> - The fixture page `src/app/fixtures/slideshow/page.fixture.tsx` and
>   the fake's `rpc/event_photo_count` route exist (Feature 011 T5.1).
>   This feature adds only the `?report=1` switch.
> - **The sitting is this feature's own.** Feature 011 T4.3 ran alone
>   on 12-06, every step passing. T9.4 is now about ten minutes of the
>   organizer's time on its own (§7g).

### 4j. Interfaces

**`src/lib/slideshow/nowShowing.ts`** (new, pure; shared by the TV and
the phone):

```ts
export const NOW_EVENT = "showing";
export const NOW_MAX_IDS = 3;
export const REPORT_HEARTBEAT_MS = 10_000;

export type NowReport = { v: 1; screen: string; ids: string[] };

/** "tv-now:<event id>", the private channel's name. */
export function nowTopic(eventId: string): string;
/** The last NOW_MAX_IDS distinct ids shown, most recent first; [] when nothing is shown. */
export function pushShown(history: string[], currentId: string | null): string[];
/** Validates an incoming payload: v 1; screen a short string; 0-3 distinct UUIDs. Anything else is null. */
export function parseReport(payload: unknown): NowReport | null;
/** Whether the TV's heartbeat should send now. */
export function heartbeatDue(lastSentAt: number | null, now: number): boolean;
```

**`src/components/manage/nowOnTv.ts`** (new, pure): the reducer of
§4e, its constants, `nowView(state)` (`waiting`, `notReporting`,
`nothing`, `showing` with the slots, the "Now" slot and the count of
other screens), and

```ts
/**
 * §4g: the id a tap acts on, or null. `slot` is the slot as it is now.
 * `down` is the pointerdown record (that slot's photo, when it arrived
 * there, and when the finger came down), absent for a keyboard activation.
 * With `down`: down.id, if down.at - down.since >= NOW_SETTLE_MS.
 * Without: slot.id, if now - slot.since >= NOW_SETTLE_MS.
 */
export function tapTarget(
  slot: { id: string | null; since: number },
  down: { id: string | null; since: number; at: number } | null,
  now: number,
): string | null;
```

`tapTarget` only chooses the id. Before writing, the component checks
that the row is still approved and in the slideshow and that no write
for it is in flight. *(Signature corrected 2026-12-03, §4g.)*

**`src/lib/review/photosById.ts`** (new): `fetchPhotosByIds(supabase,
eventId, ids)`, `{ ok, rows }` like `fetchPendingPage`; no request
when `ids` is empty.

**`src/components/manage/NowOnTv.tsx`** (new): the channel
subscription (phone layout only, §2e's hook negated), the reducer, the
one-second tick, the row, and the tap. Its props come from
`PhotoManager`, which keeps the one realtime channel for photos and the
one write path:

```ts
{
  eventId: string;
  knownRows: ReadonlyMap<string, Photo>;      // PhotoManager's map (§4e)
  ensureRows: (ids: string[]) => void;        // fetch missing ids into the map
  busyIds: ReadonlySet<string>;               // writes in flight
  takeOff: (photo: Photo) => void;            // updateOne(photo, "removeFromSlideshow")
  publicUrlFor: (path: string) => string;
}
```

**`Slideshow.tsx`**: a `report: boolean` prop; when true, one effect
opens the private channel and sends on join, one effect sends when the
id on screen changes, and a heartbeat timer sends when due (§4c).
**`src/app/e/[slug]/slideshow/page.tsx`**: the owner check of §4c.

**The migration**: §4b's two policies, idempotent (`drop policy if
exists` before each `create policy`).

> **Corrected 2026-12-07** (§4e's two boxes, §4c's P16, §4k). Where this
> box and the interfaces above differ, this box wins.
>
> **`nowOnTv.ts`**: the reducer also holds each slot's row and its off
> latch.
> ```ts
> export type Slot = {
>   id: string | null;   // the photo in this slot; null when empty
>   since: number;       // when that photo arrived here (performance.now())
>   row: Photo | null;   // its row, once known
>   missing: boolean;    // asked for by id and not returned: "Not available"
>   off: boolean;        // latched (P17): set when its row stops matching the
>                        // slideshow or it is gone; cleared only when another
>                        // photo takes the slot
> };
> export type NowAction =
>   | { type: "shown"; now: number }
>   | { type: "report"; payload: unknown; now: number } // parsed with parseReport
>   | { type: "tick"; now: number }
>   | { type: "joinFailed"; now: number }
>   | { type: "rows"; rows: Photo[] }     // any row seen: realtime, a write, the cache, a fetch
>   | { type: "gone"; ids: string[] }     // deleted, or a write read back as gone
>   | { type: "missing"; ids: string[] }; // fetched by id and not returned
> /** Slot ids that have no row yet and are not missing: what to look up or fetch. */
> export function rowsWanted(state: NowState): string[];
> ```
> - `report` places ids by §4e's corrected rule: oldest first from the
>   left when filling from empty; otherwise new ids into the free slots,
>   starting right of the newest photo kept, so the badge moves right
>   and wraps. A new id in a slot starts with `row: null`, `missing:
>   false`, `off: false`.
> - `rows`, `gone` and `missing` touch only slots holding those ids, and
>   return the same state object when nothing changes. `rows` clears
>   `missing` for a slot it fills, and never clears `off`.
> - `nowView(state)` gives each slot one of `empty`, `loading`, `live`,
>   `off` or `missing`, plus the "Now" slot's index and the count of
>   other screens.
>
> **`src/components/manage/useNowOnTv.ts`** (new; replaces `knownRows`
> and `ensureRows`):
> ```ts
> export function useNowOnTv(opts: {
>   supabase: Client;
>   eventId: string;
>   enabled: boolean;   // the phone layout: !useMinWidth(LG_MIN_WIDTH)
>   seed: Photo[];      // rows already on the page at mount: tvRecent and the
>                       // slideshow section's first page; read once
> }): {
>   view: NowView;
>   patch: (rows: Photo[]) => void;           // stable identity
>   gone: (ids: Iterable<string>) => void;    // stable identity
> };
> ```
> - It owns the private channel (`await supabase.realtime.setAuth()`
>   before subscribing, T0.2), the reducer, the one-second tick and the
>   `visibilitychange` → `shown` listener. It subscribes only while
>   `enabled`.
> - It keeps a cache of every row it has seen, in a ref. After each
>   `report`, it dispatches `rows` with the cached rows for
>   `rowsWanted`, then fetches the rest with `fetchPhotosByIds`, only
>   while visible, and dispatches `rows` and `missing` from the answer.
> - `patch` updates the cache and dispatches `rows`. `gone` drops the
>   ids from the cache and dispatches `gone`.
> - **`PhotoManager`** calls `now.patch(rows)` in `reconcileAfterPatch`
>   (beside `updateTiles`), and on every slideshow read it applies
>   (`refreshTv`, `loadMoreSlideshow`, `topUpSlideshow`). It calls
>   `now.gone(ids)` in `reconcileAfterDelete`. Both callbacks' deps gain
>   the stable `now.patch` and `now.gone`.
>
> **`NowOnTv.tsx`** props become:
> ```ts
> { view: NowView; busyIds: ReadonlySet<string>;
>   takeOff: (photo: Photo) => void; publicUrlFor: (path: string) => string }
> ```
> The `pointerdown` record also carries that slot's **row**, so a click
> can act on the recorded photo even after its slot has changed (§4g).
> The write is skipped if the photo now sits in a slot marked off, or
> its id is in `busyIds`. Otherwise the guarded write's expected status
> refuses a photo someone else has already taken off.
>
> **`fetchSlideshowRecent`** (`src/lib/review/slideshowRecent.ts`): the
> same query (`created_at desc, id desc`, `limit`), so the window is
> exactly the newest `limit`. It **returns the rows reversed**, in
> playing order (§4k).
>
> **`Slideshow.tsx`**: `report?: boolean`, default `false`. Its own
> effects:
> - the channel, keyed on `report`, `eventId` and `supabase`. `screen`
>   comes from `crypto.randomUUID()` inside it. It holds "joined" in a
>   ref, set from the subscribe callback's status;
> - an effect keyed on `rotation.currentId` that updates the history
>   (`pushShown`, in a ref) and sends;
> - a one-second interval that sends when `heartbeatDue`;
> - a `visibilitychange` listener that sends at once on return to
>   visible.
>
> One `send` helper does nothing unless the channel is joined **and**
> `document.visibilityState === "visible"`. It catches the promise's
> rejection, and records the time it sent.

### 4k. The list below the row: playing order (US-56; Feature 010 US-46) — P15

*Added 2026-12-07, settling the organizer's decision of 2026-12-06 (the
box at the top of §4).*

**Decision.** The list shows the **newest 18 photos on the TV, in the
order the TV plays them**, the oldest of the 18 first. They are the
last 18 photos of every pass. With 18 or fewer on the TV, the list is
the TV's whole loop in its order, which is what the organizer saw at
B4. The window, its refresh and its tap rules are unchanged. Only the
order changes.

**Why this window, and not the photos around the one the TV reports:**

| | The newest 18, in playing order (chosen) | The photos around the one on now, falling back when the TV isn't reporting |
|---|---|---|
| What it finds | A photo just approved. Review walks oldest first, so the photos approved last are the newest uploads (Feature 010 §6). A mistaken approval is found here **before** the TV reaches it, which can be 40 minutes away at 450 photos | Photos just shown and about to be shown. The one just shown is already in the row, for about 15-24 seconds |
| Depends on the report | No. It is stored data with its own refresh. It still works when the TV isn't reporting, which is exactly when the row says "Use the list below" | Yes. Without a report it falls back to another window, so the list has two meanings, and "Use the list below" points at whichever is showing |
| Nothing moves under a finger | It changes only on Refresh and on return to view, as today, with P11's 400 ms | Either it follows the TV every few seconds, which breaks Feature 010 P10, or it is a snapshot. A snapshot is out of date within about 90 seconds (18 × 5 s), and on page load it can appear only after the first report, up to 12 seconds late, or appear and then jump |
| Cost | Reverse one array, change a caption | A second query shape (before and after a cursor, wrapping at the end of the loop), a fallback, and a list keyed on a live report |

**The accepted cost, stated.** In playing order the newest photo is at
the **bottom** of the list, six rows down, where newest-first put it at
the top. On a 390 × 664 phone that is about one screen of scrolling to
the photo approved last. Feature 010 §6 rejected playing order for this
reason, but there it meant the whole loop, where the urgent photo is
hundreds of tiles away. Within 18 it is one scroll, and it is the order
the organizer asked for. If the dry run shows it costing time, the
order is one line to reverse (T9.5 asks). *Not put to the organizer:*
it follows directly from their decision, and is not a new tradeoff.

**How the list joins the row.** One section, two parts, one live and
one stored:
- **The row** says what the TV is showing now, from the TV's report, in
  three fixed slots. It reads in playing order, left to right, and its
  "Now" badge moves right as the TV advances (§4e).
- **The list** is the end of the TV's loop, in the same order, read from
  the database. It changes only when the person refreshes it or comes
  back to the page.
- **A photo can be in both.** Taking it off from either marks it off in
  both (§4e, P17).
- **The caption sits between them and names the list:** "In the order
  the TV plays them. Tap a photo to take it off the TV." The footer
  still says how many are shown and where the rest are.
- **No "Now" mark in the list.** The row is the one place that says what
  is on the TV now. A badge moving through the list would be a second
  live element in the part whose rule is that it changes only when
  refreshed. It would also show only while the TV plays the newest 18,
  about 4% of a 450-photo loop.

**Nothing moves under a finger (Feature 010 P10; P11).**
- The order changes once, when the new code loads. That is a page load,
  not a change under a finger.
- After that the list behaves as today:
  - realtime never inserts or moves a tile;
  - a tile taken off turns off in place;
  - only Refresh and a return to view replace the list, and its tiles
    then ignore taps for 400 ms (P11, `canAct`).
- The one difference is the direction a refresh shifts tiles. New
  photos now join at the bottom and the oldest leave the top, so tiles
  move up instead of down. P11 covers either direction.
- The row above is always one tile row high (§4f), so nothing it does
  moves the list.

**Data.** `fetchSlideshowRecent` keeps its query and returns its rows
reversed (§4j). The server page, `refreshTv`, `tvList.ts` and the tiles
are otherwise unchanged. The fixtures' `tvRecent` is built the same
way.

**Signed off here,** as design §5 did for Merge A. These existing
assertions change with the order, and nothing else in them does:
- `test/layout/manage.spec.ts`, "the first tile is the newest photo on
  the TV" (asserts `-1057.svg`). It becomes "the tiles are the newest
  18, in playing order": the first is `-1040.svg` and the last
  `-1057.svg`.
- `src/lib/review/slideshowRecent.test.ts`:
  - "returns the newest first" expects `["a", "b", "c"]`;
  - the tie-break case expects `["p1", "p2", "p3"]`;
  - "returns at most `limit` rows, the newest ones" expects `rows[0]`
    to be `id-12` and `rows[17]` to be `id-29`.

  The query assertion (`order` descending, `limit`) is unchanged.

**It ships first, on its own** (Phase 5R). It needs nothing from the
channel. The organizer then sees the decision on their own phone weeks
before the row lands, so the "newest at the bottom" cost is met early.

### 4l. What changed since 2026-12-03, and what it does to Merge B

*Added 2026-12-07, read against the code at `d045f6a`.*

| Change | Where | What it does to Merge B |
|---|---|---|
| Feature 011: the photo on screen held by identity (live 12-05, `3b7c43c`) | `Slideshow.tsx`, `src/lib/slideshow/rotation.ts` | The reporter reads `rotation.currentId` (§4c). §4i's conditions are moot |
| Feature 011 T4.5: the display time is live | `intervalSeconds` state, the advance effect keyed on it | Untouched. The heartbeat does not depend on it. At a 30 s display time the row's three slots cover about 90 s |
| Feature 011 T4.7 item 2: the event-update counter | `eventStampRef` | Untouched |
| Feature 014: ids-only refresh, `refreshRunner`, paused while hidden, abandoned at 25 s (live 12-05, `a9869f0`) | `Slideshow.tsx`, `src/lib/slideshow/refreshRunner.ts`, `membership.ts` | Untouched. Its pause while hidden is the reason the reporter pauses too (P16) |
| Feature 014: the page load reads `fetchSlideshowAll` and the count in one `Promise.all` | `src/app/e/[slug]/slideshow/page.tsx` | `getUser()` joins it (§4c) |
| Feature 011 T4.5-T4.7 on the manage page: in-range inserts, the emptied-section top-up, a leaving card leaves the selection, the settle for inserted cards (live 12-06, `e499c73`) | `sections.ts`, `PhotoManager.tsx` | The row's rows come from the same two callbacks, `reconcileAfterPatch` and `reconcileAfterDelete`, which also feed `now.patch` and `now.gone` (§4j). Putting a photo back is now a first-class flow, hence P17. None of the desktop grid rules apply to the phone's row or list |
| Feature 013: select-all, `cardReady`, pages of 48 (Phase A live 12-06) | `PhotoManager.tsx`, `constants.ts` | Desktop grids only. Production's Needs review reads "Load 48 more"; the fixtures behind Merge A's rows keep 8 (`pageSize`). A bulk "Take off TV" arrives as many realtime rows, and each slot holding one turns off |
| Feature 010 T5.7 and Feature 011 T4.6: "Take off TV", "Put back on TV", "On the TV", "Off the TV" | everywhere | The slots already use "Take off TV" and "Off the TV" (§4f). In code the action is still `removeFromSlideshow` |
| Merge A's realtime fake, plus `pushChange(…, table)` (Feature 011 T4.5), `holdListReads(pattern)` (T4.7), `holdCountReads` (T3.3), the 1,000-row cap and the event lock (Features 013, 014), and the image log (Feature 015) | `test/layout/` | Merge B uses `answer`, `refuse`, `pushBroadcast`, the recorded joins (with `private`) and the sent broadcasts as built. Nothing new is needed in the fake. It does not check a join's `access_token`, so `setAuth()` before subscribing is checked by the cold reviewer (T9.2) |
| The slideshow fixture and `rpc/event_photo_count` (Feature 011 T5.1) | `src/app/fixtures/slideshow/`, `test/layout/net.ts` | Exist. T8.1 adds only `?report=1`. The `hydrated` helper does not work there (no button), so its rows wait on the image, as Feature 011 T5.1's rows do |
| Merge A's residuals: T5.4 items 1 and 3, T5.4a (live 12-06, `2c33e8e`); item 2 decided for the slideshow only (Feature 014 §5) | `PhotoManager.tsx` | Done. T5.4b's three are carried into Phase 5R |
| Feature 011 T4.8 (six residuals from round 2) | `rejoin.spec.ts`, `PhotoManager.tsx` | Phase 5R |
| T0.3's live reads, complete 12-07 | tasks T0.3 | T6.1 copies the export recorded there |
| The latest migration is `20261202000000` | `supabase/migrations/` | The policies migration is numbered after it (T6.3) |

**Contradictions found and fixed in this pass:**
1. §4e's text filled the row now-first, left to right. §4f's sketch put
   "Now" on the right. Settled for the sketch, in playing order (§4e).
2. US-56 said a photo in the row and the list shows "the same state in
   both". The list latches off and the row did not, so a put-back broke
   it. Settled by P17.
3. §4i and §7g placed the live check in Feature 011 T4.3's sitting.
   That sitting ran alone on 12-06. T9.4 is now its own.
4. Feature 008's 01-08 checkpoint asks whether the row is worth more
   than select-all (K4). K4's Phase A is live, so nothing competes
   (§9).
5. Feature 010 P10 ("newest 18, newest first", confirmed 12-01) is
   overturned in its order only, by the organizer's decision of 12-06.
   The window stays.

## 5. Feature 010's follow-ups (US-58)

From Feature 010 tasks.md T5.5:

- **Item 2 (P11, planner's call; Feature 010 recommended it).** After a
  refresh replaces the On the TV list, its tiles ignore taps for 400 ms
  (`DECISION_DWELL_MS`). `canAct` gains the milliseconds since the last
  replace: `canAct(tiles, id, refreshing, msSinceReplace)`. The time of
  the replace is read in the refresh's continuation. The first load
  does not count as a replace.
- **Item 3.** The signed-out header's "Organizer sign in" link gets the
  44 px target below `lg` that "Dashboard" already has
  (`max-lg:inline-flex max-lg:min-h-11 max-lg:items-center
  max-lg:px-3`). The header fixture gains a signed-out variant.
- **Item 4.** When the list is empty and did not fail, the message
  follows the count: "Nothing is on the TV yet." only when the count is
  0; otherwise "Tap Refresh to see them." **This changes an existing
  row's assertion, and the change is signed off here:** Feature 010's
  row "a list that loaded empty says 'Nothing is on the TV yet.'" runs
  on the `tvempty` scenario, whose count is 58. That is exactly the
  contradiction item 4 removes. The row moves to the `empty` scenario
  (count 0), and `tvempty` gets a new row expecting "Tap Refresh to see
  them."
- **Item 5** (spec text) is done in this spec pass: Feature 010 §4b
  and §4c and Feature 004 §6 are amended (§10).

## 6. Feature 009 T1.13: not folded in — P12

T1.13 moves the desktop Slideshow and Library sections' "Load more"
from offsets to keyset paging. **Deferred** to Feature 008 K4
(select-all), or to after the course if K4 does not touch those
queries. Reasons:

- **The failure is narrow.** A skip needs a removal this page's
  realtime missed (§1e item 1), and its result is one photo missing
  from a list someone is browsing. The Needs review queue, where a skip
  means a photo nobody reviews, is already keyset.
- **K4 is about to change these queries.** "Select all matching a
  filter" works on the server's set, not the loaded pages, and Library
  needs keyset in both sort directions with its filters. Doing it here
  and again in K4 is double work in an over-full plan.
- **The cost is not small for its benefit:** about half a day with its
  tests.

K4's spec must either move these sections to keyset paging or record
why not. Feature 004 §1's amendment is corrected in place (§1e item 1),
and Feature 009 T1.13 records the deferral.

> **Settled 2026-12-05: K4 does it** (Feature 013 §6, P8). Both sections
> move to keyset paging there, through one shared Library filter.

## 7. Verification (US-59)

### 7a. The fixture harness, not jsdom — P13

Feature 009's Phase 1 decision, and Feature 010 §9 item 4, named jsdom
for these component tests. **This design uses the Playwright fixture
harness instead.**

| | jsdom under Vitest | The fixture harness (Feature 010 §7) |
|---|---|---|
| Exists | No. Two new dev dependencies, plus mocks for `next/link`, `next/navigation`, the Supabase client and its realtime | Yes: real components, a real build, a network fake, `page.clock`, 400-odd rows |
| Layout | None: no boxes, so "nothing moves" and "same size in every state" cannot be checked | Real CSS, so they can |
| Images and timing | Load events must be faked, so the 400 ms and 1-second rules cannot be checked realistically | Real images and a controllable clock |
| Breakpoint | `matchMedia` must be mocked | Real |
| Realtime | A fake channel object | A fake on the socket itself (§7b), so the real client library is exercised |
| Cost | A second harness to build and keep in step | Extend one fake |

It needs no sign-in and cannot reach the live project, for the three
locks of Feature 010 §7b. It is slower than a unit test, and runs in
the container's Chrome. The pure modules (§2f, §4j) are still unit
tests under `npm test`, where timing rules are exact.

### 7b. The realtime fake

`test/layout/realtime.ts`, reached as `net.realtime`. **Silent by
default**, as today, so no existing row changes. A test that needs it
calls `net.realtime.answer()` before opening the page. Then the fake:

- answers `phx_join` (echoing each requested Postgres Changes binding
  with an id, as the server does), heartbeats and `phx_leave`;
- records every join: topic, and whether it is private;
- `refuse(topic)`: answers matching joins with an error;
- `pushChange(type, record, old?)`: sends a Postgres Changes event for
  `photos` to every joined channel whose bindings match;
- `pushBroadcast(topic, event, payload)`: sends a broadcast;
- records every broadcast the page sends, decoding the binary
  user-broadcast frames realtime-js uses for them.

**The wire format is taken from the installed library, not from
memory:** `node_modules/@supabase/realtime-js/dist/main/lib/serializer.js`
and the `phoenix/` adapters, and `RealtimeChannel.js`'s join reply and
Postgres Changes handling (`_updatePostgresBindings`, the payload's
`ids`, `columns` and records). The file's header says which version it
was read from (2.116.0 today). Guard rows prove it works end to end:
a pushed update reaches the event page; a pushed broadcast reaches a
listener; a broadcast sent by the page decodes to its payload. A REST
broadcast (`/realtime/v1/api/broadcast`) is not answered, so it fails
the test as an unrecognized request.

### 7c. Red first

- **New behaviour** (top-up, the "Load more" states, the now row, the
  report, US-58): the unit tests and layout rows are written first and
  seen failing against today's code, then the code is written.
- **Behaviour that already exists** (Feature 009 T1.3, T1.6, T1.7,
  T1.9): a row written now passes at once, so "seen failing" means
  **failing against a deliberate breakage**: the implementer breaks
  the behaviour in the working tree, runs the row, records the failure,
  and restores the code. Each task names its breakage. A row that
  survives its breakage is not accepted.
- A row that cannot pass is a spec problem: stop and come back to the
  planner. Never loosen an assertion to fit the code. The one assertion
  this spec changes is signed off in §5.

### 7d. Unit tests (`npm test`)

- `topUp.test.ts`: `shouldTopUp` over every combination of §2a's five
  conditions; `needsReviewView` for every row of §2c, the bar's
  `loading` and `failed` flags, and an empty grid's `loading` taking
  precedence over a recorded outcome; `dropDecidedDuring`.
- `nowShowing.test.ts`: `nowTopic`; `pushShown` (distinct, at most
  three, the same id twice changes nothing, `null` empties);
  `parseReport` (valid; extra fields ignored; another version; four
  ids; a non-UUID; duplicate ids; not an array; not an object);
  `heartbeatDue`.
- `nowOnTv.test.ts`: waiting, then the first report filling left to
  right; the next report replacing the oldest slot with the others'
  `since` unchanged; a report sharing nothing with the slots; `[]`;
  the first-wait and stale bounds, at one millisecond either side;
  recovery after stale; two screens (following the earlier, switching
  when it stales, counting others); a malformed report ignored; the
  same report twice at the same `now` returning the same state object
  (a repeat at a later `now`, which is what a heartbeat is, returns a
  new state with a refreshed last-heard time but the **same** `slots`
  array and slot objects; ruled 2026-12-07); a tick changing
  nothing returning the same object; `shown` forgetting every screen
  and emptying the slots; `joinFailed` showing not-reporting at once;
  `tapTarget` at the settle bound (999 and 1,000 ms), with a pointerdown
  record, with a record whose photo has since left the slot (it still
  acts on the recorded photo, judged by the record's `since`), and
  without one.
- `photosById.test.ts`, against `src/test/modelSupabase.ts`: only this
  event's rows; only the ids asked for; nothing asked, no query.
- `tvList.test.ts`: `canAct` before and after 400 ms from a replace.

> **Added 2026-12-07** (§4e's boxes, §4k):
> - `nowOnTv.test.ts`, the fill order: a first report `[n, b1, b2]`
>   fills `[b2, b1, n]`; `[n]` alone fills the left slot; then `[n2,
>   n]` puts `n2` in the second slot, and the "Now" index moves right;
>   with three full, the next new id takes the oldest's slot, so the
>   index wraps from 2 to 0; two new ids at once (a missed report) take
>   the free slots oldest first, starting right of the newest photo
>   kept.
> - `nowOnTv.test.ts`, rows and the latch: `rows` sets a slot's row and
>   ignores ids in no slot (same object back); a row no longer approved
>   and in the slideshow sets `off`; a later `rows` showing it back
>   leaves `off` set; `gone` sets `off`; `missing` marks only slots
>   without a row; a new photo in the slot clears `off`, `row` and
>   `missing`; `rowsWanted` lists only slots without a row that are not
>   missing.
> - `slideshowRecent.test.ts`: the three assertions §4k signs off, and
>   a new case that the window is still the newest `limit` (30 rows,
>   limit 18: ids 12-29, ascending).

### 7e. Layout rows (`npm run test:layout`)

New fixture scenarios: review `horizon` (15 waiting up to the horizon,
the first ten given, and one more uploaded after it); a signed-out
header variant; the slideshow fixture (Feature 011 T5.1) with a
`report` switch. The manage scenarios already cover the rest: `busy`
(8 of 14 held), `drained` (none of 5 held), `empty`, `unknowncount`,
`tvempty`.

| Row | Projects | Requirement |
|---|---|---|
| **Feature 009's four paths** | | |
| Bulk Approve with one of three already decided elsewhere: the write carries the expected status; "Approved 2; 1 had already been decided by someone else."; the three cards leave; the selection clears | desktop | US-59 (F009 T1.3) |
| All three already decided: "Nothing was approved; all 3 had already been decided by someone else." | desktop | US-59 (T1.3) |
| Five held cards decided elsewhere without the page knowing; "Load 8 more" shows every remaining waiting photo, none skipped | desktop | US-59 (T1.6) |
| A session never shows a photo uploaded after its horizon; photos decided elsewhere before their page loads are passed over, and every remaining one up to the horizon is shown | phone-390, desktop-1280 | US-59 (T1.7) |
| The end screen: own tally, "Other reviewers may have decided some of it.", the arrivals sentence (0 and N), "Review the N new photos" only with arrivals; skipped photos offered, shown again, decided, then the end | phone-390, desktop-1280 | US-59 (T1.9) |
| **Top-up and "Load more"** | | |
| Drained: the grid fills by itself, oldest first, and never says "Nothing waiting on you." | desktop | US-54 |
| Drained by this person's own decisions, and by a bulk action: the next page appears without a click | desktop | US-54 |
| Drained by others over realtime: the grid refills | desktop | US-54 |
| While the load is held: "Loading the next photos…", "5 waiting", the button disabled; released: the cards | desktop | US-54, US-55 |
| A failed top-up: the message and "Try again"; "Try again" loads; a failed top-up retries at the next poll | desktop | US-54 |
| A click, the poll and the top-up together: exactly one list read | desktop | US-54, US-55 |
| A photo decided over realtime while the page is loading is not shown | desktop | US-54 |
| Two cards selected, then the grid drained: the topped-up cards are unselected and there is no bulk bar | desktop | US-54 (P2) |
| A topped-up card ignores Approve at ~100 ms and takes it at ~500 ms | desktop | US-54 (P3) |
| Arrivals into an empty grid load by themselves | desktop | US-54 (P1) |
| Unknown count, nothing held: loads, and never says "Nothing waiting on you." | desktop | US-54 |
| A failed "Load more": "Couldn't load more. Try again.", the selection kept | desktop | US-55 |
| Phones: the drained scenario makes no list read; Feature 010's T5.5 item 1 rows still pass | phone, landscape | US-54 |
| **The now row** | | |
| The phone joins `tv-now:<event id>` as a private channel; desktop does not join it | all | US-56, US-57 |
| A report fills the slots, the photo on screen marked "Now", including a photo outside the newest 18 | phone, landscape | US-56 |
| The next report puts its new photo in the oldest slot; the other two slots' images are unchanged | phone | US-56 (P5) |
| The row's box and the first six tiles' boxes are identical, page-relative, while waiting, showing, after a new report, not reporting, and with nothing on the TV | phone, landscape | US-56 |
| A tap one second after a slot filled takes that photo off: one guarded write; the slot, and the same photo's tile, read "Off the TV" | phone | US-56 |
| A tap ~300 ms after a slot changed does nothing | phone | US-56 (P6) |
| A reported photo already off the slideshow is marked "Off the TV" and cannot be tapped; an unknown id shows "Not available" | phone | US-56 |
| No report within 12 s, and none for 25 s after the last: "The TV isn't reporting. Use the list below.", the slots empty | phone | US-56 (P7) |
| A report from a second screen: the row stays on the first and says "1 of 2 screens" | phone | US-56 (P8) |
| Slots and their tap targets are at least 44 × 44 | phone, landscape | US-56 |
| **The TV** | | |
| With `report` on: joins `tv-now:<id>` privately, sends `[first]` on joining, then `[next, first]` after an advance, at most three distinct ids | desktop-1280 | US-57 |
| One photo, nothing changing: a report within 10 s | desktop-1280 | US-57 |
| With `report` off (a guest's screen): never joins `tv-now`, sends nothing | desktop-1280 | US-57 |
| Join refused, or never answered: the slideshow keeps advancing and nothing is sent (no REST request) | desktop-1280 | US-57 |
| **US-58** | | |
| After a refresh replaces the list, a tile ignores a tap at ~100 ms and takes it at ~500 ms | phone | US-58 |
| An empty list with a count above 0 says "Tap Refresh to see them."; with a count of 0, "Nothing is on the TV yet." | phone | US-58 |
| The signed-out header's "Organizer sign in" is at least 44 × 44 | phone, landscape | US-58 |

Timed rows use `page.clock` where it controls the timer in question,
and otherwise real waits with the margins Feature 010's T5.2a rows use
(about 60, 250 and 550 ms around a 400 ms rule).

> **Added 2026-12-07.** Rows for §4e's corrections, §4k and P16. The
> carried residuals' rows are in tasks Phase 5R.
>
> | Row | Projects | Requirement |
> |---|---|---|
> | **The list** | | |
> | The tiles are the newest 18 in playing order: the first `-1040.svg`, the last `-1057.svg`; the caption reads "In the order the TV plays them." (replaces "the first tile is the newest photo", signed off in §4k) | phone, landscape | US-56 (P15) |
> | **The now row** | | |
> | A first report `[n, b1, b2]` shows `b2`, `b1`, `n` left to right, with "Now" on the right slot; the next report puts its new photo in the left slot and moves "Now" there; the other two slots' images are unchanged | phone | US-56 (P5, P15) |
> | A photo taken off from a slot, then put back over realtime while it still holds the slot, stays "Off the TV" and does not take a tap; the same photo's tile in the list is off too | phone | US-56 (P17) |
> | While waiting and not reporting, the section has no slot image and no slot button named "Take off the TV…" | phone | US-56 (§4f) |
> | **The TV** (on Feature 011's fixture, `?report=1`) | | |
> | Hidden (`visibilityState` overridden to `hidden` and the event dispatched): no report across 30 s of `page.clock`; visible again: one report at once | desktop-1280 | US-57 (P16) |
> | An advance, a live removal of the photo on screen (a cut), and a refresh that changes nothing: a report on the first two, none on the third beyond the heartbeat | desktop-1280 | US-57 |
> | A new display time pushed over the `events` row (Feature 011 T4.5) still advances at the new pace, and the reports follow the screen | desktop-1280 | US-57 (nothing changes what the TV shows) |

### 7f. Database cases (`npm run test:db`)

`test/db/stubs.sql` gains a `realtime` schema: `realtime.messages` with
the live table's columns, row-level security on, the live table's
grants, and `realtime.topic()` defined as the live project defines it.
All three are read from the live project at T0.3, read-only, by the
organizer in the SQL editor, and mirrored exactly. If the live table is
partitioned, the stub need not be. The stub says it is a stub, as the
others do.

Cases, each with `realtime.topic` set as the provider sets it:

- The owner of event A can send (insert) and receive (select) on
  `tv-now:<A>`, and can do neither on `tv-now:<B>`.
- A co-approver on A can receive on `tv-now:<A>` and cannot send; can
  do neither on `tv-now:<B>`.
- An anonymous session holding no place, and the `anon` role, can do
  neither.
- The owner cannot send a `presence` message on `tv-now:<A>`.
- A malformed topic (`tv-now:`, `tv-now:not-a-uuid`, `tv-now:<A>x`,
  `other:<A>`) and a topic for an event that does not exist are
  refused without an error.
- Both policies are `to authenticated`.

### 7g. Once on the live project — P14

The provider's enforcement is the one thing no local check can see.
**One check by the owner after Merge B deploys, about five minutes, in
the same sitting as Feature 011's T4.3**, on an event with at least 25
photos in the slideshow (so many are older than the newest 18), at 5
seconds a photo, the TV opened with "Open TV view" in the owner's
signed-in browser, and the owner's phone on the event page:

1. Within about ten seconds the phone's now row shows the TV's photo,
   marked "Now", and the two before it. As the TV advances, the row
   follows, and nothing below it moves.
2. When a photo older than the newest 18 is on the TV, tap it in the
   row: the TV leaves it at once; the slot reads "Off the TV".
3. Close the TV's tab: within about 25 seconds the phone says the TV
   isn't reporting. Reopen it with "Open TV view": the row returns.
4. **Negative**, with a one-off script the implementer provides and
   runs from a machine where nobody is signed in, using only the
   site's public URL and key: (a) joining `tv-now:<event id>` as a
   private channel is refused; (b) joining the same name as a public
   channel and sending a report naming a photo in the slideshow
   changes nothing on the owner's phone.
   *(c), added 2026-12-03 (T0.2):* joining the same name as a public
   channel while the TV runs receives no report within 30 seconds.

This deliberately touches production, as Feature 009's T0.1 and T2.7
did, because it checks production's enforcement. It reads nothing and
writes nothing but one broadcast. **If step 4 fails, the now row is
unsafe:** revert Merge B's phone half, tell the organizer, and return to
the planner.

*Alternative (P14):* automated checks only, with the provider's
behaviour first seen at the dry run, a week before the freeze.

> **Amended 2026-12-07.**
> - **Its own sitting**, about ten minutes. Feature 011 T4.3 ran alone
>   on 12-06 (§4i's box). Reload every tab first, as the organizer's
>   checklist now says after every deploy: Feature 011 T4.8's R2 first
>   failed on a stale tab.
> - **Step 1 adds:** the first report fills the row from the left with
>   "Now" on the right, and as the TV advances, "Now" moves one slot to
>   the right and wraps (§4e). The list below reads in the TV's order,
>   newest at the bottom (§4k).
> - **Step 5, new:** switch the TV's browser to another tab for 30
>   seconds. The phone says the TV isn't reporting. Switch back; the
>   row returns within a few seconds (P16).
> - **Step 4 needs both people at once.** T9.3's script runs from a
>   machine with no session while the organizer watches the phone.
>   Whether the build container can reach the live project's realtime
>   socket through its proxy is unverified. If it cannot, the script
>   runs from any computer with Node where nobody is signed in to the
>   app.

## 8. Provisional defaults

"Confirm" rows change what people see, or ask for the organizer's
time. "Planner's call" rows are recorded and need no answer.

> **Answered 2026-12-03 (T0.1): every default stands.** The organizer
> chose the recommended option for all seven questions: P1, P4, P5
> (three slots), P6 (live), P7 (empty and say so), P14 (the
> five-minute check in Feature 011's sitting), and question 7 below.

| # | Default (recommended) | Main alternative | Why the default | Status |
|---|---|---|---|---|
| P1 | **Photos arriving into an empty grid load by themselves**, by the same rule as a drained grid | Only a drained grid tops up; arrivals into an already-empty grid wait for "Load more" | One rule; nothing can move in an empty grid; the reviewer sees new work arrive | **Confirmed 2026-12-03** |
| P2 | Topped-up cards start unselected; "Load more" keeps the selection | — | Nothing from before can come back selected | Planner's call |
| P3 | Topped-up cards ignore Approve and Reject for 400 ms | No delay | A click aimed at a card just decided elsewhere cannot land on its replacement; the same rule as review | Planner's call |
| P4 | **The empty grid's wording**: "Loading the next photos…"; "Couldn't load the next photos. Check your connection." with **Try again**; "Checking what's waiting…"; a bar saying "N waiting" | Other wording | Says what is happening, never "nothing waiting" while photos wait | **Confirmed 2026-12-03** (wording as written) |
| P5 | **Three slots: the photo on the TV now and the two before it. Each photo keeps its slot; a new one replaces the oldest**, and the "Now" badge moves | One "Now" slot | At 5-8 seconds a photo, the photo someone pointed at has often gone from the TV by the time a phone is out; three cover about 15-24 seconds, and nothing slides | **Confirmed 2026-12-03** |
| P6 | **The row is live.** A tap acts on the photo under the finger when it came down, once that photo has been in its slot for 1 second | A snapshot taken with the list (load, Refresh, return), never changing by itself | It is what "show what's on the TV now" means; the tap rule keeps a tap on the photo the person aimed at | **Confirmed 2026-12-03** |
| P7 | **When the TV isn't reporting** (nothing within 12 s of opening, or 25 s since the last report), the row empties and says "The TV isn't reporting. Use the list below." | Keep the last photos, greyed, "last reported N s ago" | A greyed photo still reads as "on the TV", and may be wrong | **Confirmed 2026-12-03** |
| P8 | Several screens: follow the one reporting longest; say how many others are | One slot per screen | The course has one room screen (Q2); the longest-running screen is the one on the wall | Planner's call |
| P9 | Only a slideshow in the **owner's signed-in browser** reports; co-approvers' and guests' never do | Any member's signed-in slideshow | Follows Feature 011 P2 (confirmed); only the owner can send (§4b) | Planner's call |
| P10 | Phone layout only; the desktop slideshow section unchanged | Also on desktop | Decision 2 was about phones; desktop already lists every photo | Planner's call |
| P11 | The phone's TV list ignores taps for 400 ms after a refresh replaces it (Feature 010 T5.5 item 2) | No delay | Feature 010 recommended it | Planner's call |
| P12 | Feature 009 T1.13 (keyset for Slideshow and Library) deferred to K4 or after the course | Fold it in (about half a day) | A narrow failure, and K4 is about to change those queries (§6) | Planner's call |
| P13 | The component tests use the Playwright fixture harness, not jsdom | jsdom under Vitest | No second harness; real layout, images, clock and realtime client (§7a) | Planner's call |
| P14 | **One five-minute owner check after deploy**, with Feature 011's T4.3, including the negative check | Automated checks only. The provider's behaviour is first seen at the dry run, where §7g runs before staff use the row. Until then, about a week, the row is live with its safety resting on the documentation (§4b item 3) and the local cases (§7f) | The only check of the provider's enforcement, which the now row's safety rests on | **Confirmed 2026-12-03** |
| P15 | *(Added 2026-12-07, carrying out the organizer's decision of 12-06.)* **The list is the newest 18 on the TV, in playing order**, and the row fills in playing order, "Now" moving right (§4k, §4e) | The photos around the one the TV reports, falling back to the newest 18 when it doesn't | Finds a mistaken approval before the TV reaches it; does not depend on the report; changes only on Refresh. Cost: the newest is at the bottom, one scroll down | Planner's call (the order is the organizer's) |
| P16 | *(Added 2026-12-07.)* **A hidden TV page does not report**, and reports at once when visible again (§4c) | Report while hidden | A hidden page is on no screen; matches Feature 014's pause while hidden | Planner's call |
| P17 | *(Added 2026-12-07.)* **A slot marked off stays off until another photo takes it**, even if the photo is put back (§4e) | Follow the row, so a put-back slot turns live again | A label never flips under a finger, as in the list (`tvList.ts`); the row and the list then agree on every take-off | Planner's call |

**Put to the organizer in plain words:**

1. If the laptop's Needs review is empty and new photos come in, should
   they appear by themselves? (P1)
2. Are these wordings fine: "Loading the next photos…", "Couldn't load
   the next photos", "Checking what's waiting…"? (P4)
3. Should the phone show the photo on the TV now **and the two before
   it**, each staying in its place, or only the one on now? (P5)
4. Should that strip follow the TV live (a tap counts only on a photo
   that has been there a second), or only update when you refresh?
   (P6)
5. When the TV isn't reporting, should the strip go blank and say so,
   or keep the last photos greyed out? (P7)
6. After this ships, can you spend five minutes with the TV and your
   phone, in the same sitting as the slideshow check? (P14)
7. *Not a default, a cost (§9):* "what's on the TV now" comes to about
   three days of work, not the one to two you accepted. Still want it
   as designed, or in its smallest form, about two and a half days,
   with one "Now" photo instead of three?

## 9. Plan placement, cost and capacity

**C25 in Feature 008 §15f's "Cannot run without" tier:** specced
2026-12-03; P1, P4-P7 and P14 to the organizer (about ten minutes);
**live by Fri 2027-01-15**, before the staff weekend whatever Q8
decides, in two merges, each with its own cold review:

- **Merge A, top-up and tests:** Phases 0-5. Depends on nothing in
  flight; it can start whenever a lane frees, in December if one does.
- **Merge B, what's on the TV now:** Phases 6-9. The policies and the
  phone half can start any time after T0.2 and T0.3. The TV half
  follows Feature 011's T2.2 (§4i). Most likely built 01-04 to 01-15,
  after C26, which itself should start on 01-04 rather than by 01-08.

**Cost**, under Feature 008 *assumption A2*:

| Part | Lane-days |
|---|---|
| Phase 0: documentation and read-only live reads, the library's wire format | 0.25 |
| The realtime fake and its guard rows | 0.75 |
| The tests closing Feature 009 T1.3, T1.6, T1.7, T1.9, with their breakages | 0.75 |
| Top-up and "Load more": module, tests, rows, wiring | 1.25 |
| Feature 010 T5.5 items 2-4 | 0.25 |
| Cold review and rework, Merge A | 0.75 |
| **Merge A** | **4.0** |
| Policies: migration, local stubs, cases | 0.5 |
| The phone: report module, reducer, fetch by id, rows, component | 1.25 |
| The TV: fixture page, rows, reporter, the page's owner check | 0.5 |
| Cold review and rework, Merge B | 0.75 |
| The live check (P14), in Feature 011's sitting | minutes of the owner's time |
| **Merge B** | **3.0** |
| **Total** | **7.0 lane-days, about 1.4 lane-weeks** |

**Against what was assumed.** Feature 008 §15g took C25 as 0.5-1
lane-week before it was specced. Merge A, the original C25, is 0.8, in
that range. Merge B, the organizer's decision 2, is 0.6 lane-week
(three days) against the 1-2 days accepted: **1-2 days more than the
organizer accepted**. Its smallest honest form is about 2.5 days (cut
items 1 and 2 below). This is put to the organizer at T0.1 with §8's
questions, not left for the checkpoint, because it is their acceptance
that it exceeds.

> **Answered 2026-12-03 (T0.1): as designed.** The organizer accepted
> Merge B at about three days, with three slots, rather than the
> smallest form. Cuts 1 and 2 are not applied; they stay listed below
> for the 01-08 checkpoint.

**What it displaces.** Feature 008 §15g, as amended 2026-12-01, was
already over capacity by 0.8-1.5 lane-weeks with C25 at 0.5-1, and the
organizer chose to keep K4-K6 and accept the risk, with a checkpoint on
Fri 2027-01-08. With C25 at 1.4 the overrun is **1.7-1.9
lane-weeks**. That is still below K4-K6's 2 lane-weeks, so **no "Cannot
run without" item has to give way, but only just**: at the top of the
range, all three Comfortable items would be needed to cover it. Nothing
moves now. At the checkpoint, the existing order is put to the
organizer, not applied: **K6, then K5, then K4**. This feature adds one
question to that list, because Merge B is the organizer's own addition
and not a safety item: if the build is behind, is the now row worth
more than select-all (K4)? Without it, the phone shows the newest 18
and the laptop running the TV has the full list, as today.

**An observation for the checkpoint, not a change to A2.** Feature 010
(C24) was counted at 1.3 lane-weeks and went from spec (11-30) to live
(12-02) in three days. Feature 009 Phases 1 and 2, half of C4-C5's
counted work, were live ahead of their 12-11 and 12-18 dates. If the
01-08 checkpoint counts actuals rather than these estimates, the
overrun may be much smaller. *(Reworded 2026-12-03: the draft said
"live by 12-01", which Feature 009's tasks do not date.)*

**If time runs short, cut in this order** (each returns its estimate):
1. The TV-side layout rows (keep the unit tests and the live check),
   about 0.25 day.
2. P5's three slots, for one "Now" slot (the organizer's literal
   words), about 0.25 day.
3. Feature 010 T5.5 item 3 (the sign-in link), about 0.1 day.
4. All of Merge B: the question above, for the organizer.

**Never cut:** the top-up and the "Load more" control, the drained
grid's message, §2b's single loader and decided-during set, the tests
closing Feature 009's four tasks, and §4b's authorization. The now row
is never built on a public channel. It **never stays live past the dry
run's start without step 4 of §7g having passed**, and a failed step 4
reverts its phone half (§7g).

*Corrected 2026-12-03, when tasks.md was written.* The draft said "never
shipped without step 4". Step 4 can only run against the deployed code,
so that could not be met. It also contradicted P14's alternative. Under
P14 as recommended, step 4 runs in the sitting straight after deploy.
Under its alternative, it runs at the dry run, before staff use the row.

> **Re-estimated 2026-12-07, from actuals.**
>
> **What the estimates were worth.** Merge A was estimated at 4.0
> lane-days. It was specced, built, reviewed and live on 12-03, and its
> follow-up batch (T5.4, T5.4a, including one No-go round) took about
> half a day on 12-06: **about 1.5 in all**. Features 013 Phase A (5.5),
> 014 (3.5) and 015 (2.25) each went from spec to live in one or two
> days. So A2 runs about three to four times high on this project's
> build work. What it does not overstate is review: every merge since
> 12-03 has needed a fix round after its first cold review, at about a
> quarter to half a day each.
>
> | Part | 12-03, under A2 | Realistic now |
> |---|---|---|
> | Phase 5R (new): Feature 011 T4.8, T5.4b, the list's order | — | 0.4 |
> | Phase 5R's cold review, fix round and push | — | 0.3 |
> | Phase 6: stub (copied from T0.3), cases, migration | 0.5 | 0.15 |
> | Phase 7: modules, reducer with rows and latch, hook, component, rows | 1.25 | 0.5 |
> | Phase 8: `?report=1`, rows, reporter with the visibility rule, owner check | 0.5 | 0.2 |
> | T9.3's script | (in the above) | 0.1 |
> | Merge B's cold review and fix round | 0.75 | 0.4 |
> | **Merge B in all** | **3.0** | **about 2 lane-days (1.5-2.5)** |
> | The organizer's time | five minutes | a glance at the list after 5R; about ten minutes for T9.4 |
>
> The top of the range is a second fix round, or a migration that has
> to be pushed twice. What Merge B has that Merge A did not: a migration
> with a deploy order, the provider's own enforcement (step 4 can fail
> and revert the phone half), and a live sitting.
>
> **When.** Nothing else in the January build competes for a lane. K4's
> Phase A, K5 and K6 are live (12-05/12-06), and C24 and C26 are live.
> **Recommended: build it now.** Phase 5R by Fri 12-11; Phases 6-9 and
> T9.4 before the holidays, by Fri 12-18. The deadline is unchanged:
> live by Fri 2027-01-15, and before the staff weekend.
>
> **The 01-08 checkpoint's question about this row no longer stands.**
> It asked whether the now row is worth more than select-all (K4) if
> the build is behind. K4's Phase A is live, so the row displaces
> nothing; K4's Phase B is in February, against the gap's own work
> (Feature 008 §15g's 12-05 box). If Merge B is somehow not live by
> 01-08, the only decision left is the dry run's fallback, which
> already exists (P14's alternative: §7g's steps run at the dry run
> before staff use the row). Cuts 1 and 2 below stay listed and are not
> expected to be needed. Feature 008's calendar and §15g are amended to
> say so.

## 10. Amendments this feature makes

Each is made in place, dated 2026-12-03, as part of writing this
feature (`CONSTITUTION.md`).

| Spec | What changes |
|---|---|
| `specs/004` requirements US-12 | The grid tops up when empty; "Load more" shows whenever more are waiting |
| `specs/004` requirements US-15 | The phone's On the TV section starts with what the TV is showing now |
| `specs/004` requirements US-16 | P9 and P11 of Feature 010 are confirmed, no longer provisional (Feature 010 T5.5 item 5) |
| `specs/004` design §1 | Correction: the Slideshow and Library sets do shrink; when they can skip; deferred (§6) |
| `specs/004` design §3 | An empty grid's top-up is a first page, not an insertion; photos decided during a load are dropped |
| `specs/004` design §6 | P9 and P11 confirmed; the now row |
| `specs/008` design §4 | The report's message volume |
| `specs/008` design §5b | Working the grid a page at a time needs no "Load more" clicks after top-up |
| `specs/008` design §12c | D4 sees the laptop's grid refill; D6 watches the now row; what happens if C25 is not live |
| `specs/008` design §15e, §15f, §15g | Calendar rows; C25's row; the capacity arithmetic (§9) |
| `specs/008` tasks | Build items: C25's line; T6.4: what "the TV isn't reporting" means |
| `specs/009` design §8 | One private Broadcast channel per event, received by members |
| `specs/009` tasks: Phase 1 notes, T1.3, T1.6, T1.7, T1.9, T1.13, T5.3 | The fixture harness instead of jsdom; review 2 specced here; the drained grid designed; the four tasks close with this feature's rows; T1.13 deferred; the approver scenario includes the now row |
| `specs/010` requirements, US-46 and "Out of scope" | The now row; "Show more" rejected; which photo the TV is showing is now designed |
| `specs/010` design §4b, §4c, §5, §6, §9, §11 | The unknown-count state and the fixed status line (T5.5 item 5); the now row; the overturned rejection of a TV that reports; §9's five items settled |
| `specs/010` tasks T5.5, "Handed on" | Items 2-4 moved here; item 5 done; C25 specced |
| `specs/011` requirements, "Out of scope"; design §8b, §9c, §13; tasks | The reporter follows T2.2; the `report` prop and the page's owner check; one live sitting (T4.3's "same sitting as Feature 010's T5.3" is stale: that check ran on 12-02 without it); the shared fixture page |
| `specs/PROJECT.md` | Stack (Realtime); Access control (the private channel's policies); Realtime (Broadcast for state that is not stored); Organizer screens on phones (live slots and refills); Automated checks (the realtime fake; the `realtime` stub) |

Deliberately **not** amended: **`CONSTITUTION.md`**, because no reach
changes (principle 2) and no new cost (principle 4). **Feature 005
§2**: the TV's single interval is untouched; the heartbeat only sends.
**Feature 001 US-5**: what the TV shows is Feature 011's, unchanged
here.

**Made 2026-12-07** (the list's order, P15-P17, the reconciliation in
§4l and the re-estimate), each dated in place:

| Spec | What changes |
|---|---|
| `specs/004` requirements US-15 | The phone's list is the newest photos in playing order, not newest first |
| `specs/008` design §12c, §15e, §15g | "Merge B missing" no longer means a newest-first list; the 01-08 question withdrawn; the 01-11 fallback and the shared sitting moot |
| `specs/008` tasks, build items | C25's line: Merge B re-estimated |
| `specs/009` design §5 table note | "On the TV (newest first…)" is now playing order |
| `specs/010` requirements US-46 | First criterion: playing order, the newest 18 |
| `specs/010` design §4c, §6, §8 (P10) | The same, with why the window still holds |
| `specs/011` design §8b, §9c; tasks T4.8 | The 01-11 fallback moot; T9.4 its own sitting; T4.8 carried into Phase 5R |
| `specs/PROJECT.md` | Realtime: the TV reports only while its page is visible |

Deliberately **not** amended on 12-07: Feature 014, whose note that
"whichever lands second rebases" is simply now true of Merge B.

## 11. Deliberately not designed here

- **Cards closing up in the grid** when one in the middle is decided
  elsewhere. The following cards move under the pointer, which is the
  hazard decision 1 avoided for an empty grid. A fix would mark decided
  cards in place, as the phone's TV list does (Feature 010 US-46).
  Worth raising with the organizer after the dry run.
  *Amended 2026-12-05 (Feature 013 §1d, §5):* the same shift happens
  after the person's **own** decision, so a double click on Approve can
  approve the card that slid under it. Feature 013 makes every card
  control in the three desktop grids ignore a click within 400 ms of a
  card leaving, which covers both. Marking in place is still not
  designed: it would change what "empty" means for the top-up.
- **"Show more" on the phone's TV list** (decision 2).
- **Keyset paging for Slideshow and Library** (§6, P12).
- **The TV reporting what a guest's screen shows.** Only the TV
  reports.
- **A record of what was on the TV, and when.** Ruled out (US-57).
- **Faster removal on signed-out screens** (Feature 011 §13).
- **Splitting `PhotoManager`** (Feature 010 §4a). The now row is its own
  component so that this feature adds as little to it as possible.
