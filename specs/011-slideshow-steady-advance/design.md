# Design: Slideshow Steady Advance

Satisfies `requirements.md` US-50 to US-53. Every section names the
requirements it serves. Decisions that change what the room sees
beyond "the screen no longer jumps" are **provisional defaults**,
labelled **Pn** where they are made and collected in §10 with the
recommendation and the main alternative, for the organizer to confirm.
References from other specs say "Feature 011 P1", so these do not clash
with Feature 010's P1-P15.

Plan item **F008 C26**. Amends Features 001, 002, 008 and 010, and
`PROJECT.md`; §12 lists every amendment, and each is also recorded in
place in the spec it changes.

**Against the constitution.** Nothing here changes who can reach a
photograph, how long it persists, or how it can be enumerated
(principle 2). No query, policy, bucket or URL changes, and the screen
fetches exactly the photos it fetches today. There is no migration, so
deploy order does not arise (`PROJECT.md`). The screen is on the live
path (principle 3): the one capability this must not lose, the screen
moving off a photo that has been taken off the TV, is kept and made an
explicit rule (§4), and a stale refresh can no longer undo it (§4c).
Nothing recurring is added (principle 4), and nothing to operate
(principle 5).

## 1. What the code does today (read 2026-12-01, at `74f011a`)

### 1a. Loading and order

`src/app/e/[slug]/slideshow/page.tsx:24-32` loads every photo of the
event that is approved and in the slideshow, ordered by `created_at`
ascending, with **no tie-breaker** (bursts of uploads can share a
timestamp: `src/lib/review/keyset.ts`, header comment) and no bound. It
passes them to `Slideshow` as `initialPhotos`.

> **Corrected 2026-12-05 (Feature 014 §1b).** "No bound" is wrong: the
> service returns at most 1,000 rows to one request unless the
> project's "Max rows" setting is changed (installed postgrest-js
> 2.116.0, `PostgrestQueryBuilder.ts:124`; the live value is
> unverified). Above 1,000 photos this load, and the refresh in §1b,
> are silently cut short. Under this feature's design the refresh is
> the authority on membership (§5b), so a photo past the 1,000th would
> be treated as having left. **Nothing in this feature changes for
> it**: the course's events are expected to stay under 1,000 in the
> slideshow (Feature 014 §1b), and Feature 014 (K5) pages past the cap.
> If K5 is cut, raise "Max rows" above the event's photo limit before
> S1 instead (Feature 014 §11).

### 1b. Three things write the list

`src/components/Slideshow.tsx` holds the list in `photos` (line 70).

1. **Live updates** (106-146): one channel per event, every event type,
   filtered to the event. A DELETE drops the row by `old.id` (123-129).
   An INSERT or UPDATE **removes the row and appends it at the end** if
   it is approved and in the slideshow (133-138). So an update to a
   photo that is already showing moves it to the end of the list. That
   will happen routinely once originals capture is live (C7, target
   12-18): `attach_photo_original()` updates the photo's row a few
   seconds after upload (Feature 006 §3), and with moderation off that
   photo is already in the slideshow.
   *Corrected 2026-12-01 (Feature 006 design §3b):*
   `attach_photo_original()` was removed before it shipped. Capturing
   an original no longer touches the photo's row, so this routine case
   does not arise, and screens receive no update for it. The defect in
   §1e and the rule in §5b do not depend on it: any update to a showing
   photo still moves it today.
2. **The background refresh** (195-236): every `POLL_FALLBACK_MS`
   (30 s), whether or not live updates are healthy (Feature 008
   §2b-i), re-reads the whole list in `created_at` order and **replaces
   it wholesale** (220). It also re-reads the event row and the photo
   count. Nothing stops two refreshes overlapping on a slow network.
3. **The event row's own live updates** (158-186) and the refresh's
   event half feed the join QR's state only. They never touch `photos`.

### 1c. What a screen is told live, and what it is not

This is inferred from the provider's documentation (Supabase,
"Postgres Changes", read 2026-12-01), ~~not observed here~~. *Observed
2026-12-06 for the two update columns; see the box below the table
(T3.1).* Feature 002
T5.1 recorded the open-screen removal path as unverified, and nobody
has checked it since. Two documented facts:

- *"Postgres Changes authorizes every event against each
  subscriber."* Read plainly: a screen is sent a change only if it may
  read the changed row as it now stands.
- *"RLS policies are not applied to DELETE statements"*, and *"You can
  only filter Delete events … if the table has the replica identity set
  to full."* No migration sets replica identity on `photos`, so it is
  the default (primary key only).

Read against this project's `photos` SELECT policy (anonymous readers
see a row only while it is approved **and** in the slideshow; owners
and co-approvers see every row of their event, `PROJECT.md` Access
control rule 2):

| The screen is running as | Joins (approve, put back) | Taken off the TV, or rejected | Deleted |
|---|---|---|---|
| **Signed out**: a guest's phone, or a TV in a private window | live | **not sent**: the screen cannot read the row afterwards. Learned from the refresh, ≤30 s | probably **never sent** to a filtered subscription. Refresh, ≤30 s |
| **The owner, or a co-approver**: the course laptop (Feature 008 T6.4: "the owner signed in there the day before") | live | live | as signed out. Refresh, ≤30 s |

So **the refresh is the only path that is guaranteed to deliver a
removal to every screen**, and a design that relied on the live update
would fail on every guest's phone. This design works whichever way the
facts fall. Task T4.3 observes which they are, and T3.1 corrects this
table and `PROJECT.md` if they differ. Feature 008 §4's remark that the
projector "receives and discards every pending insert and every
rejection" is true only of a signed-in projector.

> **Observed 2026-12-06 (T4.3, steps A2 and A6; Feature 014 T5.4).
> Recorded 2026-12-10 (T3.1).** The table holds where it was tested.
> - **Taken off the TV, signed in:** live. On the TV opened with "Open
>   TV view" from the owner's browser, the photo left within a second
>   or two. Read live, that tab's `realtime.subscription` rows ran as
>   `authenticated` with the owner's `sub`.
> - **Taken off the TV, signed out:** not sent. A private window (role
>   `anon`) dropped it only at its next refresh, up to the full 30 s.
> - **Deleted:** still inferred. The optional delete step (A5) passed,
>   with the photo gone from both screens within ~30 s, but which path
>   delivered it was not recorded.
>
> P2 stands, and so does "design every removal around the refresh".

### 1d. Timing

One `setInterval` at `max(2, slideshow_interval_seconds)` seconds
(247-259) increments `tick` and re-checks whether uploads are open, from
`uploadWindowRef`. That is Feature 005 §2's deliberate single timer
("no second timer"). It runs whether or not there are photos, which is
what keeps the join QR correct while the screen shows its waiting
state.

### 1e. The defect

```tsx
const current = photos.length > 0 ? photos[tick % photos.length] : undefined;  // :261
```

The photo shown is a position computed from a counter and the list's
length. Every change to the length or the order re-points it:

- **A photo joins** over a live update: the length grows by one, and
  `tick % n` and `tick % (n + 1)` are unrelated positions.
- **Any photo leaves**, wherever it was: the length shrinks, and every
  photo after it shifts down one place.
- **A showing photo is updated** (1b, item 1): it moves to the end and
  everything after its old place shifts.
- **The refresh after a live arrival** re-sorts, moving rows back.

`<img key={current.id}>` (307) makes each jump a new image element, so
the screen also blanks briefly while the new photo loads.

The one property worth keeping (Feature 010 §6): because the photo is
derived rather than held, **if the photo on screen leaves the list, the
screen moves off it** on the next render. It just moves somewhere
unrelated.

## 2. Anchor on the photo's identity (US-50)

**Decision.** The screen holds **which photo it is showing**, by id,
and the collection in playing order. Everything it does is a function
of those two things, never of a count:

- **Advance** shows the photo after the current one in playing order,
  as the collection stands at that moment, and the first after the
  last.
- A change to the collection keeps the current photo unless it left
  (§4, §5).

**Playing order is computed on the screen, for every row from every
source:** `(created_at as an instant, id)`, ascending. It is the order
the screen already plays (Feature 001 design §6) with a tie-breaker,
and it matches the event page's Slideshow section on desktop (Feature
004 US-15) except within the same millisecond.

*Why compare instants rather than the strings.* The refresh's rows come
through the REST API; the live rows come through Realtime, whose client
passes `timestamptz` values through unchanged
(`node_modules/@supabase/realtime-js/dist/main/lib/transformers.js`,
`convertCell`). Nothing in the project records whether the two format
the same instant identically (`T` or a space; `+00:00` or `+00`; three
digits of fraction or six). If they differ, a string comparison sorts
every live row before or after every refreshed one. So the key is
parsed after normalising: a space between date and time becomes `T`, a
`±HH` offset gains `:00`, and fractional seconds are cut to three
digits. A value that still does not parse sorts last (by id), so a
surprise format misplaces a photo instead of breaking the screen.

*Rejected:*

| Alternative | Why not |
|---|---|
| Keep `tick`, and on each change re-base it so `tick % n` points at the current photo | The same idea held in two pieces of state that must change together, from callbacks that each see only one. One reducer is the same thing without the race |
| Hold an index into the list | An index is a position, and positions are exactly what change |
| Trust the server's order, and append live arrivals at the end until the next refresh places them | Needs no parsing. But a photo put back in the slideshow moves when the refresh lands, and if it is on screen then, the walk replays a stretch of the pass. It also needs both queries to gain an `id` tie-breaker. The client-side order is identical whatever the source, so nothing ever moves |
| Compare the `created_at` strings | Correct only if both sources format identically, which is unverified (above) |

## 3. A photo joins the slideshow (US-52) — P1

### 3a. The rule

**A photo that joins while the screen is running takes its place in
playing order, and is shown when the walk reaches that place.** A
newly approved photo is almost always newer than every photo already in
the slideshow, because review walks pending photos oldest first
(Feature 010 §6), so its place is at the end and it comes up at the end
of the current pass. A photo
put back with "Add back to slideshow" returns to its old place: if the
walk has passed it, it comes up next pass. **If the screen was showing
the waiting state, the photo is shown at once** (it is all there is).

**The bound** (Feature 008 US-28, second and third criteria): **within
one pass**, that is (photos in the slideshow) × (display time). At the
default 5 s: ~38 minutes at 450 photos (Feature 010 §6's day-3
estimate), ~62 at 750 (Feature 008 A3), ~92 at the limit of 1,100
(Feature 008 §15i Q5). Add up to 30 s on a screen whose live updates are down. **The
trade:** nothing is pushed ahead of the rotation, so nothing already in
it is shown less, and no photo is shown twice in a pass.

### 3b. Why this default

- **It is what the code already means to do.** Today a live arrival is
  appended at the end and the next refresh re-sorts it into its place
  (§1b); the jump then scrambles when it actually appears. So the
  default changes nothing the room sees except that the jumps stop.
- **Feature 008 §7 does not decide where an arrival enters,** and this
  does not contradict what it does decide. Its decided shape (W3,
  deferred) bounds the working set and sets where a screen starts; for
  S1 its substitute is day-3 curation, which shortens a pass and
  therefore shortens this bound with it. §7 is amended to record the
  bound and one constraint on W3 (§12).
- **It keeps the mis-approval window wide where it matters most.** A
  newly approved photo reaches the room at an unpredictable point in
  the next pass: at day-3 scale, about twenty minutes on average, which
  is time to pull it from a phone (Feature 010 US-46). Not always,
  though: at 450 photos about one approval in twenty-five comes up
  within ninety seconds. Early in a session, with a pass of a few
  minutes, the window is short under this default; only P1's
  alternative guarantees one. Feature 010 §6 sized the phone list on
  "typically within one loop", and that still holds.
- **Feature 004 US-15 stays true:** the desktop Slideshow section lists
  photos in the order the screen plays them.
- **It is the smallest change**, in a plan that is over capacity (§11).

**Provisional (P1)** only because it is now stated. "Your photo will
come up within the hour" is something the organizer should hear and
may want shorter.

### 3c. The alternatives

| Alternative | What the room sees | Why not the default |
|---|---|---|
| **Next up, at once** | A new photo within one display time of approval | **Rejected.** Every mistaken approval reaches the room before anyone can react, and a signed-out screen cannot be told to drop it for up to 30 s (§1c). That removes the only remedy Feature 010's "no undo" leaves, which makes it a safety change (`CONSTITUTION.md` principle 1), not a display preference |
| **About 90 seconds after it joins, ahead of the rotation, then again at its place** (the main alternative) | A new photo ~1½ minutes after approval, whatever the pass length; new photos in approval order between the rotation's; each new photo shown twice in its first pass | A visible change, and ~1 more day. Better for US-28 at scale, and the window for pulling a mistake is a guaranteed ~90 s instead of "somewhere in the pass". The strongest case for it is if select-all (K4) slips to S2, because then day-3 curation is impractical and the default's bound grows towards an hour (§11) |
| **At the end of the current pass** | For new uploads, the same as the default (they sort last). A photo put back appears at the end of the pass instead of its place | Needs a second queue to deliver no visible difference |

**The alternative, sketched** so that choosing it at T0.1 is an
amendment, not a redesign:

- A photo that joins after the screen loaded is **held** for
  `ceil(90 s / display time)` advances. While held, the walk skips it.
  90 s is a minute to notice and tap "Take off TV" on a phone, plus one
  30-second refresh for a signed-out screen to learn of it.
- At each advance, a photo whose hold has run out is shown **before**
  the walk continues (earliest released first). The walk then resumes
  from where it was. Afterwards the photo is an ordinary member and
  comes up again at its place.
- State gains a walk position separate from the photo on screen, a map
  of held ids to the advance at which each is released, and an advance
  count. A held photo that leaves is dropped from the map. A cut from
  an out-of-order photo continues the walk (§4a).
- Bound: ~90 s plus one display time for each released photo queued
  ahead. A select-all approval of 50 plays as about four minutes of new
  photos in a row.
- Amends Feature 004 US-15 (a new photo's first showing is out of
  playing order) as well as the amendments in §12.

## 4. The photo on screen leaves (US-51)

### 4a. Cut at once, to the photo that would have followed

**Decision.** When the screen learns that the photo on it has left the
slideshow, it **cuts at once**, without a transition, to the photo
after the departed one's place in playing order, as the collection
stands without it. That photo is the one that would have come next had
nothing happened. It then gets at least a full display time (§6). If
nothing is left, the screen shows the waiting state at once.

When many photos leave together, as in day-3 curation removing day 1,
a signed-in screen receives one live update per photo. Each cut moves
to the next survivor, so a run of removals ends on the first photo
after the run that survived. A signed-out screen gets one refresh
without them and cuts there directly. The two paths end on the same
photo (§9a). The intermediate cuts happen within milliseconds; at most
the screen blanks while the survivor loads.

This is a planner's call, not a provisional default: today the screen
also cuts (§1e), only to an unrelated photo.

*Rejected:*

| Alternative | Why not |
|---|---|
| Fade out | The slideshow has no transitions anywhere, so a fade is new machinery (two stacked images and a timer). It also keeps the photo visible for longer, and this removal is the organizer's safety action |
| Blank for the rest of its display time | Looks like a fault, and draws the room's attention to the moment a photo was pulled |
| Let it finish its display time | Delays a safety removal by up to a display time, for nothing |
| Restart from the first photo | A jump by another name |

### 4b. How quickly a screen learns (P2)

The bound is the refresh: **within 30 s on every screen**, while its
requests are being answered normally (§1c). That is today's bound, and
this feature must not lengthen it. One thing can stretch it: a refresh
does not start while the previous one is still waiting for an answer
(§4c), so on a network answering slower than every 30 s, removals wait
for it.

A screen running in the **owner's signed-in browser** learns of a photo
taken off the TV, or rejected, from the live update, at once. Deletion
reaches it by the refresh, like everyone else (§1c).

**P2: the TV runs in the owner's signed-in browser.** The run book
already puts the slideshow on the course laptop with the owner signed in
(Feature 008 T6.4). P2 makes the reason explicit and adds one rule:
**open the TV view with "Open TV view" from that signed-in browser**
(it opens a new tab, which shares the sign-in), **not in a private
window or another browser**, which would run signed out and wait up to
30 s. It gives the TV no new powers: the slideshow reads and
never writes, and the laptop is already signed in. *Alternative:* a
signed-out TV, accepting up to 30 s on the screen the whole room
watches. Provisional because it is an instruction to the organizer, and
because its speed rests on §1c's reading of the documentation until
T4.3 observes it. *(T4.3 observed it on 2026-12-06: §1c's box.)*

> **Amended 2026-12-05, from T4.2's cold review (planner role; T4.2a).**
> "Skipped until it answers" had no bound when a request **never**
> answers. The guard would then stay set for the life of the page, and
> a signed-out screen would stop learning of removals. The old code
> polled every 30 s whatever happened, so this was new with this
> feature.
> - **Fix:** Feature 014 §5's rule is brought forward. Each refresh gets
>   an `AbortController`, aborted by a `setTimeout` of **25 s**
>   (`REFRESH_ABANDON_MS`), and passes its signal to every request it
>   makes, with `.abortSignal()`.
> - **An abandoned refresh is a failed one:** nothing is dispatched for
>   it, the `finally` clears the in-flight mark, and the next tick
>   starts a fresh refresh. `refreshStarted` replaces the sets it left.
> - **The removal bound** is unchanged while requests are answered. If
>   a request hangs, the bound becomes one extra interval instead of
>   never.
> - Feature 014 keeps §5 for its own new requests, and reuses this
>   constant.

### 4c. A removed photo never comes back by itself

Two races exist because a refresh takes time to answer:

1. **A removal overtaken by an older refresh.** A refresh is requested;
   the photo on screen is taken off and the live update cuts it; then
   the refresh's answer, read **before** the removal, arrives with the
   photo still in it. Applied as-is, it would put the photo back, and on
   a screen with only a few photos the walk can reach it again before
   the next refresh removes it. Today's code has this race too.
2. **An arrival overtaken by an older refresh.** The reverse: a photo
   joins over a live update, and an older refresh drops it again for 30
   seconds.

**Decision.** The screen records that a refresh is outstanding, and
which ids live updates have **added or removed since it was requested**.
When the refresh's answer lands, those live changes win for those ids:
a photo removed since the request stays removed, and a photo added
since stays. Every other id follows the refresh, which remains the
authority on membership. The refresh's own guard makes this exact: a
new refresh does not start while one is outstanding, so there is only
ever one request to reconcile against. That also stops refreshes piling
up on a slow venue network.

*Rejected:* applying every refresh as-is (race 1 is the safety failure
this feature is meant to rule out); requiring a photo to be missing from
two refreshes before it is removed (doubles a signed-out screen's
removal time to a minute, to guard against a race the record above
closes exactly); remembering removed ids for a fixed time (a guess at
how slow a refresh can be, and it delays a genuine "put back").

## 5. Anything else changes (US-50)

### 5a. Another photo leaves

It leaves the collection. The photo on screen stays, and its display
time runs on. At the next advance, "the photo after the current one"
is worked out from the collection as it then stands, so a departed
successor is simply passed over.

### 5b. A refresh, a reorder, an update in place

- **A refresh** replaces the collection's membership (§4c's exceptions
  aside) and changes nothing on screen unless the current photo is
  missing from it, which is §4a's cut. Missing means removed: the
  refresh is the authority, and on a signed-out screen it is the only
  way a removal arrives. See §4c for why it is not second-guessed.
- **A reorder** cannot happen any more, because the screen computes the
  order itself (§2). If a row's `created_at` ever changed, the photo
  would move to its new place and nothing on screen would change.
- **An update to a photo already in the slideshow** (for instance the
  original being attached, §1b; *no longer an example since 2026-12-01,
  see §1b. The rule stands for any update*) replaces the row in place. If it is the
  photo on screen, the image element is kept: same id, same key, same
  file, so it does not reload.

### 5c. What the refresh must keep providing (constraint on Feature 008 K5)

This design consumes the refresh as **a full snapshot of membership**:
every photo approved and in the slideshow, at the moment of the
request. K5 ("bounded slideshow poll", Feature 008 §2b-i) will change
that query. Whatever it does, a signed-out screen must still be able to
learn that a photo **left**. A query for "rows changed since the last
refresh" cannot report that, because the reader can no longer see the
row (§1c). Keeping a cheap full-membership read (ids, or ids with
`created_at`) at the refresh's cadence satisfies this, with rows fetched
only for ids the screen does not have. If K5 changes the snapshot's
shape, it amends §8 here. Recorded in Feature 008 §2b-i.

> **Met by Feature 014 (K5), 2026-12-05,** in exactly that shape. Each
> refresh reads the ids in the slideshow, paged by id with a count on
> every page, and fetches full rows only for ids the screen lacks. A
> new `membership` action (§8a, amended) builds the snapshot inside the
> reducer and applies `refreshed` to it, so §4c's rule and every
> invariant hold unchanged, and a signed-out screen still learns that
> a photo left within one refresh.

## 6. Display time (US-50, US-51)

**Decision.** The single interval stays, as Feature 005 §2 decided: it
advances the screen and re-checks whether uploads are open, and it runs
whether or not there are photos. **No change to the collection touches
it.** So a photo that stays on screen through any number of approvals,
removals and refreshes keeps exactly its display time.

**After a cut** (§4a), and when the first photo arrives on an empty
screen (§3a), the photo now showing must not be cut short by an
interval tick that happens to fall a moment later. So the **next tick
is absorbed**: the screen stays where it is, and the tick after that
advances. That photo is up for more than one display time and at most
two (5-10 s at the default). Nobody will notice, and the alternative is
a photo flashed for a fraction of a second.

*Rejected:*

| Alternative | Why not |
|---|---|
| Restart the interval at each cut | Gives an exact display time, but makes the timer an effect that depends on the screen's state, and moves Feature 005's upload re-check to a new cadence at every cut, for an exactness nobody sees |
| A one-second heartbeat comparing elapsed time | A render every second and a clock in the state, for the same invisible gain. It would only be worth it if a rule needed real time; even P1's alternative counts advances instead (§3c) |
| Give the new photo only what was left of the departed one's time | A cut a moment before the tick would flash the new photo for a fraction of a second |

## 7. Edge cases (US-50 to US-52)

| Situation | What the screen does |
|---|---|
| Empty, then one photo joins | Shows it at once, with the next tick absorbed (§6) |
| Empty, then a refresh brings several | Shows the first in playing order at once, next tick absorbed |
| One photo only | Keeps showing it. An advance with nothing else to go to changes nothing, so the image is not re-created and does not flicker |
| The only photo leaves | Waiting state at once (§4a) |
| The photo on screen is missing from a refresh | Removed: cut to its successor (§4a, §5b), unless a live update since the request put it back (§4c) |
| A refresh fails | Nothing changes. The next refresh starts afresh and is reconciled on its own (§4c) |
| A refresh answers slower than every 30 s | The next one is skipped until it answers (§4b) |
| A live update for another event, or for a row the screen may not show (a pending upload, on a signed-in screen) | Ignored, or treated as "not in the slideshow", which removes nothing that is not there |
| The same change arriving twice (live and refresh) | No effect the second time. Every change is idempotent (`PROJECT.md`, Realtime) |
| Uploads closed, stopped, full, or moderation off | The photos behave exactly as above. The join QR and the caption's padding are decided as today, by the event's state (Feature 005 §2, Feature 007). The interval that re-checks the window is the same interval (§6) |
| Live updates down for hours | The refresh delivers joins and removals within 30 s. Nothing jumps either way |
| The page is reloaded | Starts at the first photo in playing order, as today (US-50) |

## 8. The interface

### 8a. `src/lib/slideshow/rotation.ts` (new, pure, no I/O)

```ts
import type { Photo } from "@/lib/supabase/types";

export type Rotation = {
  /** Every photo the screen may show, in playing order (§2). Ids unique. */
  photos: Photo[];
  /** The photo on screen. null exactly when `photos` is empty. */
  currentId: string | null;
  /** The photo on screen arrived by a cut or into an empty screen: absorb the next advance (§6). */
  fresh: boolean;
  /** A refresh is outstanding; ids changed by live updates since it was requested (§4c). */
  pending: { added: ReadonlySet<string>; removed: ReadonlySet<string> } | null;
};

export type RotationAction =
  | { type: "advance" }                    // the interval ticked
  | { type: "upsert"; photo: Photo }       // live: a row that is approved and in the slideshow
  | { type: "remove"; id: string }         // live: a row deleted, or no longer approved and in the slideshow
  | { type: "refreshStarted" }             // a refresh has been requested
  | { type: "refreshed"; photos: Photo[] } // its answer: the full membership as of the request

export function initRotation(photos: Photo[]): Rotation;
export function rotationReducer(state: Rotation, action: RotationAction): Rotation;
export function currentPhoto(state: Rotation): Photo | undefined;
/** Maps a live change to an action, or null to ignore it (§7). */
export function actionFromChange(
  change: { eventType: "INSERT" | "UPDATE" | "DELETE"; new?: Partial<Photo>; old?: Partial<Photo> },
  eventId: string,
): RotationAction | null;
/** Playing order (§2): (created_at as an instant, id). Exported for its own tests. */
export function comparePlayingOrder(a: Pick<Photo, "created_at" | "id">, b: Pick<Photo, "created_at" | "id">): number;
```

Behaviour, which the tests in §9a pin down:

- **`initRotation`**: keeps only rows approved and in the slideshow,
  de-duplicates by id, sorts. `currentId` is the first or null.
  `fresh` false, `pending` null.
- **`advance`**: with no photos, returns the same state object. If
  `fresh`, clears it and stays. Otherwise moves to the photo after the
  current one (the first whose order is greater, else the first). If
  that is the current photo (only one), returns the same state object.
- **`upsert`**: if a refresh is pending, adds the id to `added` and
  removes it from `removed`. An id already present is replaced in
  place. A new id is inserted at its place. If the screen was empty, it
  becomes current with `fresh` set.
- **`remove`**: if a refresh is pending, adds the id to `removed` and
  removes it from `added`. An id not present changes nothing else, and
  with no refresh pending returns the same state object. If it is the
  current photo: the current becomes the first photo after its place
  among those left, wrapping to the first if it was the last, or null
  only if none are left; `fresh` is set if there is one. *(Clarified
  2026-12-05 at the build: "or null" read as "past the end" contradicted
  §2's cycle and the invariant that the current is null exactly when the
  screen is empty. A unit case pins the wrap.)*
- **`refreshStarted`**: `pending` becomes two empty sets, replacing any
  left by a refresh that failed.
- **`refreshed`**: keeps rows approved and in the slideshow,
  de-duplicates. If pending: drops `removed` ids; for `added` ids,
  uses the screen's own row, adding it if the answer lacks it. Sorts.
  Clears `pending`. Then: current kept if present; else cut as in
  `remove`, measured from the departed photo's place; if the screen was
  empty and now is not, the first becomes current with `fresh` set.
- **`actionFromChange`**: DELETE with `old.id` is `remove`; without one,
  null. INSERT or UPDATE without `new.id`, or for another event, is
  null. A row approved and in the slideshow is `upsert`; any other is
  `remove`.
- **Invariants** after every action: ids unique and in playing order;
  `currentId` null exactly when `photos` is empty, otherwise one of
  them.
- **The property US-50 rests on:** for every action except `advance`,
  if the photo on screen before it is still in `photos` after it,
  `currentId` is unchanged.

> **Amended 2026-12-05 by Feature 014 (K5; its §2d), for after this
> feature merges. Do not build it in this feature.** One more action:
>
> ```ts
> | { type: "membership"; ids: string[]; rows: Photo[] }
> // A refresh's answer: exactly these ids were members as of the request;
> // `rows` holds full rows for some of them.
> ```
>
> It builds a snapshot (for each listed id: the screen's own row, else
> a listed fetched row that is approved and in the slideshow, else
> nothing) and applies `refreshed` to it. `refreshed` stays. The
> property and invariants above apply to it unchanged; Feature 014 T2.1
> extends §9a's seeded run to include it.

### 8b. Changes to `src/components/Slideshow.tsx`

Nothing else changes: `page.tsx`, the queries, the event-row channel
and the QR are untouched.

- `photos` and `tick` (lines 70, 74) become one
  `useReducer(rotationReducer, initialPhotos, initRotation)`. The
  rendered photo is `currentPhoto(rotation)`; `<img key={current.id}>`
  stays.
- The photos channel's callback becomes `actionFromChange(payload,
  eventId)`, dispatched when not null. Its effect's dependencies are
  unchanged (`dispatch` is stable).
- The refresh: a ref records that one is in flight; the interval
  callback returns at once if so, otherwise sets it, dispatches
  `refreshStarted`, and clears it in a `finally` after the answer. *(Superseded by Feature 014's
  `refreshRunner.ts` (its §5, "Settled 2026-12-05 at the build"): one
  refresh at a time, released by the answer or by the 25 s abandon,
  and an aborted refresh dispatches nothing.)* A
  photos answer with data dispatches `refreshed`. The event and count
  halves are unchanged.
- The auto-advance interval dispatches `advance` where it called
  `setTick`, and keeps its upload-window re-check exactly as it is.
- Comments that describe `tick` and "append" are rewritten to describe
  this.

> **Amended by Feature 012 (design §4c, §4i), 2026-12-03.** "Nothing
> else changes" holds for this feature. **After T2.2**, Feature 012
> adds, as its own change:
> - a `report: boolean` prop on `Slideshow`, with its own effects:
>   - a private channel;
>   - a send whenever the photo on screen changes;
>   - a 10-second heartbeat timer that only sends;
> - an owner check in `page.tsx`, which passes `report` only to the
>   owner's signed-in browser.
>
> The reporter reads only the id of the photo on screen
> (`currentPhoto(rotation)?.id`), never the rotation's state. It sends
> only while joined and swallows its own failures. The rules above, the
> single interval (Feature 005 §2) and the channels are untouched. If
> this feature is not merged by Mon 2027-01-11, Feature 012 builds the
> reporter on today's component and this feature rebases onto it.
>
> *Settled 2026-12-07 (Feature 012 §4i's box):* this feature went live
> first (12-05), so the 01-11 fallback is moot. The reporter reads
> `rotation.currentId`, and it also sends nothing while the page is
> hidden (Feature 012 P16). It leaves T4.5's live interval and T4.7's
> event-update counter as they are.

**React Compiler rules** (`PROJECT.md`, framework specifics): the
reducer is pure (no `Date.now()`, no randomness); every dispatch is in
an interval, live-update or promise callback, never in an effect body
or in render; the in-flight ref is written only in callbacks. Per
`AGENTS.md`, read the relevant guide in `node_modules/next/dist/docs/`
before writing the code.

## 9. Verification (US-53)

The organizer asked for automation rather than manual passes (Feature
009 tasks.md, Phase 1 status). Almost all of this feature is the
reducer, so almost all of it is tested where Feature 009 tested
`src/lib/review/`: Vitest, in Node, no network (`npm test`).

### 9a. Unit tests: `src/lib/slideshow/rotation.test.ts` (the gate)

Written first, against the module's types, and seen failing before the
behaviour is written. Fixture rows are made-up ids and timestamps, no
photographs. Cases, by requirement:

- **Playing order (§2):** REST-style and space-separated timestamps of
  the same instant order equally; `+00`, `+00:00`, `Z` and a non-zero
  offset; zero, three and six fractional digits; equal instants order
  by id; an unparseable value sorts last.
- **Advance (US-50):** walks in order and wraps; one photo returns the
  same state; empty returns the same state.
- **Joins (US-52, P1):** an `upsert` behind, ahead of, and at the end
  relative to the current photo leaves it on screen, and the walk
  reaches the new photo exactly at its place; a `refreshed` that adds
  photos does the same; joining an empty screen shows it at once with
  the next advance absorbed; no photo is shown twice in a pass while
  photos join.
- **Another leaves (US-50):** `remove` and `refreshed` without some
  other photo leave the current on screen and `fresh` untouched; the
  next advance passes over a departed successor.
- **The current leaves (US-51):** by `remove` and by `refreshed`; it was
  first, middle and last; the cut goes to the next photo after its
  place, including a photo that joined in the same refresh; the next
  advance is absorbed, the one after moves on; the only photo leaving
  empties the screen.
- **Bulk (US-51):** the current and the next 299 leave in one
  `refreshed`, and separately by 300 `remove`s: both end on the same
  photo, the first survivor.
- **Refresh and update (US-50):** the same membership in another order;
  an identical refresh; an `upsert` of the current row with a changed
  column keeps it current and in place; duplicate ids collapse; rows not
  approved or not in the slideshow are dropped.
- **No resurrection (US-51, §4c):** `refreshStarted`, `remove(x)`,
  `refreshed` containing x: x stays out. `refreshStarted`,
  `upsert(x)`, `refreshed` lacking x: x stays. Remove then put back
  during one refresh: x stays. `refreshStarted` replaces sets left by a
  refresh that never answered. With nothing pending, a refresh is
  applied as it is.
- **`actionFromChange`:** each event type; a pending INSERT; UPDATE to
  rejected, to out of the slideshow, to approved and in it; DELETE with
  and without an id; another event's row.
- **The property (US-53, second criterion):** a seeded pseudo-random
  run of at least 2,000 actions over a pool of 30 ids, checking after
  each step the invariants of §8a, that no action but `advance` changes
  the current photo while it is still present, and that an id removed
  by a live update never becomes current again until it is upserted or
  appears in a refresh requested after the removal. Seeded, so a
  failure reproduces.

### 9b. Does a browser check add anything? Yes, a little, later

Feature 010 §7 builds a Playwright check that renders real components
on fixture pages, answers their requests itself, and cannot reach the
live project. **The reducer's tests cannot see the wiring**, and the
wiring has one class of fault that matters here: an effect that tears
down and restarts every render (`PROJECT.md`, framework specifics). If
the interval were restarted on every render, the screen would stall
whenever anything re-rendered it more often than once a display time,
as a burst of approvals does, and every unit test would still pass. A browser check with
Playwright's clock can also show that the refresh really goes through
the reducer, and that the image element survives a refresh.

What it would be: one fixture page rendering `Slideshow` with synthetic
rows and images; the fake answering the refresh's three requests (it
needs `rpc/event_photo_count` added); the test changing the fake's rows
between refreshes and driving time with `page.clock`. Steps: a photo
joins, another leaves, the same rows come back reordered, then the
current photo leaves. **The interval and list sizes are chosen so
today's `Slideshow.tsx` shows a different photo after the first
refresh: the scenario must fail against today's code before it passes
against the new one.**

What it cannot see: live updates (the fake keeps the websocket silent),
so the signed-in removal path stays with T4.3.

**Verdict: worth ~half a day, but not on C26's critical path.** The
harness is Feature 010 T1.1-T1.2, scheduled 01-04 to 01-15 alongside
this. Waiting for it would tie C26's date to C24's. So it is a
follow-on task (T5.1): done inside this change if the harness exists
first, otherwise right after it lands.

### 9c. On the live project, once (P3)

The provider's behaviour in §1c is the one thing no local test can see,
and US-51's fast path rests on it. **P3: one five-minute check by the
owner after deploy (T4.3), in the same sitting as Feature 010's phone
check (its T5.3)**, which already has the TV and a phone in hand: the
laptop's TV view signed in, a signed-out private window on the phone,
then an approval and a removal while watching both. It records which
path delivered each removal, and that settles §1c. *Alternative:*
automated checks only, with §1c left to the dry run, where a wrong
reading would leave one week to fix it. Provisional because it asks
for the organizer's time.

> **Amended 2026-12-03 (Feature 012 §4i, §7g).** Feature 010's T5.3 ran
> on 2026-12-02, before this feature was built, so the shared sitting
> above cannot happen. T4.3 now shares a sitting with **Feature 012's
> T9.4** instead. That check also needs the signed-in TV and the
> owner's phone, so it adds about five minutes, not another sitting.
>
> *Corrected 2026-12-07:* T4.3 ran alone on 2026-12-06 and passed (A1-A6).
> Feature 012's T9.4 is its own sitting of about ten minutes.

### 9d. What is not verified before the staff weekend

Real network conditions over a weekend, a pass at 450 or more photos,
and many screens at once. The dry run watches the first (Feature 008
§12c D6, amended); the others are S1's.

## 10. Provisional defaults for the organizer

"Confirm" rows change what the room sees, or ask for the organizer's
time. "Planner's call" rows are recorded and need no answer.

| # | Default (recommended) | Main alternative | Why the default | Status |
|---|---|---|---|---|
| P1 | **A newly approved photo comes up when the slideshow reaches it in upload order: within one pass.** About 40 minutes on day 3, up to ~90 at a full event; less after day-3 curation. Nothing is shown twice in a pass | About 90 s after approval, ahead of the rotation, then again at its place (§3c). ~1 more day | No change in the room except that the jumps stop; keeps a wide window for pulling a mistaken approval at day-3 scale; smallest change in an over-full plan. **Choose the alternative if guests seeing their own photo soon matters at S1, or if select-all slips to S2** (§11) | **Confirmed 2026-12-01** by the organizer: in its turn |
| P2 | **The TV runs in the owner's signed-in browser**, opened with "Open TV view" from it, not in a private window or another browser. A photo taken off the TV then leaves it at once | A signed-out TV: up to 30 s | Already the run book's arrangement (Feature 008 T6.4); gives the TV no new powers | **Confirmed 2026-12-01** by the organizer: signed-in browser |
| P3 | **One five-minute owner check after deploy**, in the same sitting as Feature 010's phone check | Automated checks only | The only check of the provider behaviour the fast removal rests on, at no extra sitting | Adopted 2026-12-01, consistent with Feature 010 P15, which the organizer confirmed; not asked separately |
| — | Identity anchoring (§2) | — | The defect fix itself | Planner's call |
| — | A cut, not a fade, to the photo that would have followed (§4a) | Fade | Today's screen also cuts; a fade keeps a pulled photo visible longer | Planner's call |
| — | A replacing photo gets one to two display times (§6) | An exact display time by restarting the timer | Invisible difference; keeps Feature 005's single timer | Planner's call |
| — | Live changes since a refresh was requested win over its answer (§4c) | Apply every refresh as it comes | Closes the race that could put a pulled photo back | Planner's call |

**Put to the organizer in plain words:**
1. When a photo is approved, should the TV show it when its turn comes
   round (anywhere from seconds to about an hour by the last day), or
   about a minute and a half later, ahead of its turn?
2. Will you open the TV view from the browser you are signed in on, so
   that a photo you pull leaves the TV at once?
3. After this ships, can you spend five minutes watching the TV while
   approving and pulling a photo, in the same sitting as the phone
   check?

## 11. Plan placement, cost and capacity

**C26 in Feature 008 §15f's "Cannot run without" tier:** specced
2026-12-01; P1-P3 answered by Fri 12-04; **live by Fri 2027-01-15
(target), cutoff Wed 01-20**; and, like C24 and C25, **live before the
staff weekend whatever Q8 decides**, so staff see the TV under real
uploads, and so D6 can tell a stall from a jump. If the weekend moves
earlier, C26 moves with C24 and C25.

**Why "cannot run without":** a TV jumping on every approval, in front
of 50-80 people for two three-day sessions, would be the room's main
experience of the app, and it makes the dry run's screen observations
(D6) unreadable. If it is missed anyway, S1 runs on today's behaviour. That is not a safety
regression: today's screen also moves off a pulled photo (§1e).

**Order and dependencies.** None: one new module, one component.
Nothing else in flight touches `Slideshow.tsx` except **K5**, which
rewrites the same refresh and must come after C26, inheriting §5c.
Both lanes are committed to Feature 009 and originals until 12-18, and
the holidays follow (Feature 008 *A1*), so it most likely builds
**01-04 to 01-15**. Under *A2* a small change takes about a week from
spec to verified, so it should start by Fri 01-08. If a lane frees
before 12-18, it can go then.

**Cost:**

| Part | Estimate |
|---|---|
| Rotation module and its tests, test-first (§8a, §9a) | ~1 day |
| Wiring in `Slideshow.tsx` (§8b) | ~0.5 day |
| Cold review and rework (Feature 009 Phase 1 took three rounds) | ~1 day |
| Deploy, and P3's check in Feature 010's sitting | minutes of the owner's time |
| **Total** | **~2.5 days, ~0.5 lane-week** |
| If P1's alternative is chosen | +~1 day (**~0.7 lane-week**) |
| Follow-on browser check (§9b), after Feature 010's harness | +~0.5 day, not on C26's path |
| Organizer input (P1-P3) | ~10 minutes |

**Capacity.** Feature 008 §15g has ~11 lane-weeks before the cutoff
and, on Pro, **~1.5 of slack**. That table predates C24, C25 and C26.
Feature 010 §12 puts C24 at ~1.3 lane-weeks and says C24 and C25
together likely use all of the slack. C25 is not yet specced; taking it
at 0.5-1 lane-week, **the plan is already 0.3-0.8 over before C26, and
0.8-1.5 over with it.** Saying that plainly:

1. **What gives way is §15g's own order, not something new.** First
   **K6** (the review queue preloading the next photo) to S2 (02-26),
   then **K5** (the bounded slideshow refresh) to S2. K4-K6 together are
   2 lane-weeks; the split is not recorded, so treating K5 and K6 as
   about half a lane-week each, moving both recovers about one.
   *Consequences, from §15g:* slower review on venue wifi, and a
   higher refresh load with many phones. Neither is a safety loss.
   Feature 010's P5 rule (decide only on a loaded photo) stays prudent
   rather than necessary. K5 moving is harmless to C26, which consumes
   today's refresh as is.
2. **That covers C26 unless C25 comes in at the top of its range or P1's
   alternative is chosen.** Then the next item in §15g's order is **K4
   (select-all) to S2**, whose stated consequence is that day-3 curation
   becomes impractical and S1's loop grows towards an hour. That also
   lengthens P1's bound. **That one is the organizer's decision**, and
   it is the strongest argument for P1's alternative, whose bound does
   not depend on the loop.
3. **Nothing in the "Cannot run without" tier needs to give way for
   C26**, because K4-K6 (2 lane-weeks) exceed the worst overrun (1.5).
   Feature 009 Phases 3-5 (C6, §15g's item 3) move only if these
   estimates prove low; originals (C7, C8) never give way.

None of these moves is made here. Feature 008 §15g is amended to record
the arithmetic and this order, and §15f gains C26's row, so the
decision is visible rather than taken by default.

## 12. Amendments this feature makes

Each is made in place, in that spec's amendment style, as part of
writing this feature (`CONSTITUTION.md`).

| Spec | What changes |
|---|---|
| `specs/001` requirements US-5 | The rotation is held by the photo on screen; when a new photo first appears is stated (US-52, P1) |
| `specs/001` design §6 | Steps 2-3 no longer describe the screen: identity, not an index; the order is computed on the screen; the refresh is the only guaranteed removal path for a signed-out screen |
| `specs/002` requirements US-9, last criterion | "Consistent with US-5's realtime behavior" is true only on a signed-in screen; signed-out screens learn by the refresh, within 30 s |
| `specs/008` requirements US-28 | Its second and third criteria now have their bound and trade (US-52) |
| `specs/008` design §2b-i | The constraint on K5 (§5c) |
| `specs/008` design §7 | The defect it quotes is fixed; the bound; W3 may choose a starting photo by the clock, but must not compute each frame as an index |
| `specs/008` design §12c, D6 and "if something is not ready" | What D6 watches once C26 is live; what happens if it is not |
| `specs/008` design §15e, §15f, §15g | Calendar rows, C26's row, the capacity arithmetic (§11) |
| `specs/008` tasks: T6.4, build items | The TV view opened in the owner's signed-in browser (P2); C26 listed |
| `specs/010` design §6 | Its jumping bullet is fixed here; "dropped at once over realtime" is true of a signed-in screen only |
| `specs/PROJECT.md`, Realtime | What a subscriber is not told (§1c), and that a removal must be designed around the refresh |

**If P1's alternative is chosen** (T0.1): also Feature 004 requirements
US-15 (a new photo's first showing is out of playing order), and the
P1 wording in Feature 001 US-5, Feature 008 US-28 and §7, and Feature
010 §6.

Deliberately **not** amended: **Feature 005 §2.** Its single interval,
its cadence and its running with no photos are all kept (§6); only the
counter it increments is replaced by an `advance` action. **Feature 004
US-15:** true as it stands under P1's default (§3b).

## 13. Deliberately not designed here

- **Where a screen starts, and a bounded working set** (Feature 008 §7,
  W3). The constraint on W3 is in §12.
- **Faster removal on signed-out screens.** A database trigger that
  broadcasts "this id left the slideshow" on a public channel would
  reach every screen at once. It is a migration, a new kind of live
  traffic from the database, and a new failure mode, for viewers'
  phones rather than the room's TV. Revisit if T4.3 or the dry run
  shows the signed-in TV is not removing at once.
- **Preloading the next photo**, and the blank moment at each advance
  (Feature 006 T2.3/T2.4; Feature 008 W5). Identity anchoring makes
  "the next photo" knowable a display time ahead, which preloading will
  need.
- **A deleted photo shown in the seconds before the screen learns of
  it.** Deletion removes the file before the row (`PROJECT.md`, "Where
  the data lives"), so if the walk reaches it in that window the image
  fails and its caption text shows on black. Rare, owner-only, short;
  an `onError` that advances would be the fix.
- **Fades and transitions** (§4a).
- **The TV reporting which photo it is showing** (Feature 010 §6).
  *Designed in Feature 012 (US-57, §4c), 2026-12-03,* and built after
  T2.2 (§8b, amended).
