# Design: The Review Screen Fetches the Next Photo Ahead

Satisfies `requirements.md` US-71 to US-73. Every section names the
requirements it serves. Choices are **provisional defaults**, labelled
**Pn** where they are made and collected in §7. All are the planner's
calls; none goes to the organizer. Other specs cite them as "Feature
015 Pn".

Plan item **F008 K6**. Amends Features 004, 008 and 010, and
`PROJECT.md`; §9 lists every amendment, each also recorded in place,
dated 2026-12-05.

**Against the constitution.**

- **Principle 1.** The risk Feature 010 §3g named, a photo fetched
  ahead appearing under the thumb and being approved by a double tap,
  is met by keeping the decision rule exactly as it is and measuring it
  from the moment a photo appears (§4). The rule's existing checks stay
  as they are, and one new check is seen failing against the trap
  before it is accepted (§6c).
- **Principle 2.** Nothing widens. The screen fetches, a few seconds
  early, the image the same reviewer is about to be shown, at the same
  address, through the same path.
- **Principle 3.** Not on the live path: the review screen, not the
  TV, sign-in or upload.
- **Principles 4 and 5.** Nothing recurring, nothing to operate.
- **Deploy order.** No migration.

## 1. What the code does today (read 2026-12-05, `src/` at `5a7ab39`)

`src/components/manage/ReviewQueue.tsx`, with its pure state in
`src/lib/review/session.ts`:

- **Batches of ten.** `REVIEW_BATCH = 10` (`session.ts`). The page
  fetch (196-221) runs only when `completion.phase === "loading"`,
  that is when the queue is **empty** and the walk is not exhausted.
  So after every tenth photo the reviewer waits for the next batch,
  then for its first image.
- **One image at a time.** The photo on screen is one `<img
  key={current.id}>` (461-472), invisible until it loads. Nothing asks
  for the next photo's image before it is on screen.
- **The decision rule** (Feature 010 §3g, as built). The load record
  belongs to the `<img>` element on screen: the ref callback (113-121)
  marks it loaded at once if it is already `complete` when it mounts,
  and `onLoad`/`onError` mark it otherwise (97-109). `decide`
  (227-256) refuses unless `decisionReady(photoLoad, now, 400)`. Skip
  is never gated.
- **Realtime** drops a photo decided elsewhere from the queue
  (`dropDecided`), and the next one moves up.

## 2. Fetching the next image (US-71) — P1, P2

### 2a. Which photo, and when — P1

**The next photo is `queue[1]`**: what the screen shows if the
reviewer approves, rejects or skips now. It is fetched **once the
current photo's image has loaded or failed**, and not before.

- **Not before:** on a slow link, a second download running alongside
  the one the reviewer is waiting for makes that one slower. The
  reviewer spends seconds on each photo, which is the window the next
  one needs.
- **Not after a failure either:** a photo that failed to load will be
  skipped, so the next one is needed sooner.
- **One ahead, not two:** a second photo ahead only helps if the
  reviewer is faster than the network, and then it competes with the
  first. If the dry run's seconds per photo (Feature 008 D4) show
  reviewers outpacing one ahead, two is a one-line change.

The target is recomputed from the queue on every render (pure:
`preloadTarget`, §5), so a photo decided elsewhere and dropped from the
queue stops being the target, and the photo after it becomes it.

### 2b. How: an image object that is never put in the page — P2

In an effect keyed on the target's address:

```ts
const img = new Image();
img.decoding = "async";
img.src = url;                     // the same string the <img> will use
img.decode().catch(() => {});      // waits for the load; failures ignored
preloadRef.current = img;          // kept so it is not collected mid-fetch
```

- **The address is the same string** the on-screen `<img>` uses
  (`publicUrlFor(storage_path)`), because the browser reuses an image
  only for an identical address.
- **It is never in the page.** Nothing is added to the document, so the
  layout, the accessibility tree and the harness's `querySelector("img")`
  helpers see exactly what they see today. The decision rule's load
  record cannot pick it up (§4).
- **No state.** Nothing renders from the preload, so the effect sets no
  state, and the React Compiler rules hold (`PROJECT.md`).
- **No cancellation.** An abandoned fetch (the next photo decided
  elsewhere, or the reviewer leaving) runs to completion. At most one
  image is wasted that way per abandonment.
- **`decode()`** asks the browser to decode the image off the main
  thread before it is shown. Whether it saves the paint a frame on the
  devices staff will use is unverified, and nothing relies on it.

*Rejected:* a hidden `<img>` in the page (the harness and the load
record would both find it, §4); `<link rel="preload">`, through React's
`preload()` (each link stays in the document's head for the rest of the
session, and Chrome warns about any preload not used within a few
seconds, which a reviewer looking at a photo often will not be).

### 2c. What the browser does with it

The HTML Standard keeps a **list of available images** per document.
An image element whose image has loaded adds it there, and a later
image element in the same document with the same address and CORS
mode takes it from the list at once, **without consulting HTTP caching**
("ignore higher-layer caching"). That is what lets a preloaded photo
appear with no second request, even though display copies are served
`cache-control: no-cache` (Feature 006 §1b), which would otherwise send
the browser back to Storage to revalidate.

**Observed, 2026-12-05,** in the container's Chrome for Testing
158.0.8127.36 (the browser `npm run test:layout` uses), with a local
server answering an image cross-origin: after `new Image()` had loaded
it, an `<img>` given the same address was `complete` synchronously and
**made no request at all**, neither a full one nor a revalidation, both
with `no-cache` plus an `ETag` (production's headers) and with
`no-store` (the layout fake's). Without the preload, the same `<img>`
made one request. **Unverified in Safari on iOS**, which the harness
cannot run (Feature 010 §7d). If WebKit revalidated instead, a
preloaded photo would still save its bytes and cost one round trip,
and nothing else here would change.

**Not observed:** a reviewer deciding before the preload finishes. The
`<img>` then makes its own request, and whether the browser shares the
one in flight is not verified. At worst the image is fetched twice and
the reviewer waits as today.

## 3. Fetching the next batch (US-71) — P3

- **When two or fewer photos are left in the queue** and the walk is
  not exhausted, fetch the next batch in the background:
  `PREFETCH_AT = 2`. That is the current photo and the next. By the
  time the reviewer reaches the next, the batch after it has arrived,
  and §2a fetches its first image as soon as the next is shown.
- **The walk is unchanged:** the same keyset page after the last row
  fetched, at or before the horizon (Feature 009 §7a, §7b), through
  the same `fetchPendingPage`, and `appendPage` already skips rows
  held, skipped or known decided. Fetching earlier changes when, not
  what.
- **One fetch at a time,** as today (`fetchingRef`).
- **A failure is reported only if the queue has run out when it
  fails.** Otherwise it is silent: the reviewer is still deciding the
  photos held, and nothing on screen changes. When the queue then runs
  out, the fetch is tried again in the foreground, as today, and only
  that failure shows "Couldn't load more photos" with "Try again".
- **`pageWanted`** (§5) says which: `"background"`, `"foreground"` or
  `"none"`. The page-fetch effect is keyed on it and on the cursor,
  instead of on `loading` alone.

*Rejected:* fetching when the queue is empty, as today (every tenth
photo waits a round trip plus its image); a larger batch (more rows
fetched that other reviewers will decide first).

## 4. The decision rule is unchanged (US-72) — P4

**The rule stays Feature 010 §3g's, confirmed by the organizer (its
P5): Approve and Reject act only on a photo whose image has loaded and
then been on screen for 400 ms, by button and by key; Skip is never
gated.** What changes is that a preloaded photo has already loaded when
it appears, so "loaded" and "appeared" now coincide. The rule holds
because of how the load record is already kept:

- The record belongs to **the `<img>` element on screen**, keyed by the
  photo's id, so each showing mounts a new element (Feature 010 §3g,
  corrected 2026-12-01).
- A preloaded photo's new element is **`complete` the moment it
  mounts** (§2c), so the ref callback marks it loaded then. Its 400 ms
  therefore start **when it appears**, which is what US-72 asks.
- The element stays invisible until its record says "loaded" (the
  `invisible` class, 469-471), and the record's time is taken when the
  element mounts. So the 400 ms can start at most a frame before the
  photo is painted, never earlier, whatever else the reviewer was
  looking at while it was fetched.

**The trap, which must not be built:** taking "loaded" from the
preload. If the record came from the image object's `load` event, or
from a hidden element later moved on screen, a photo fetched while the
reviewer looked at the one before would be decidable the instant it
appeared, and a double tap would approve it unseen. The design keeps
the preload out of the page and out of the record (§2b). A check is
written to fail against exactly this breakage (§6c).

*Rejected:* lengthening the interval now that photos appear instantly.
400 ms is "longer than a double tap, shorter than any real look at a
photo" (Feature 010 §3g), and preloading changes neither.

## 5. Interfaces

**`src/lib/review/preload.ts`** (new, pure):

```ts
import type { LoadState } from "./decisionRule";
import type { QueueState } from "./session";

/** §2a: the photo to fetch ahead, or null. `queue[1]` once the current photo has loaded or failed. */
export function preloadTarget(q: QueueState, current: LoadState): Photo | null;
```

**`src/lib/review/session.ts`:**

```ts
/** §3: fetch the next batch when this many or fewer photos are left. */
export const PREFETCH_AT = 2;

/** §3: whether the queue wants its next page now, and how. */
export function pageWanted(
  q: QueueState,
  opts: { fetchFailed: boolean; backgroundFailed: boolean },
): "none" | "background" | "foreground";
```

`"foreground"`: the queue is empty, the walk not exhausted, no failure
shown. `"background"`: one or two photos left, not exhausted, no
background failure recorded since the last page arrived. Otherwise
`"none"`. `completionState` is unchanged.

**`src/components/manage/ReviewQueue.tsx`:** the page-fetch effect
keyed on `pageWanted`; a failure classified by whether the queue had
run out when it failed (§3); a `backgroundFailed` flag cleared when a
page arrives; the preload effect of §2b, keyed on the target's
address; a ref holding the current preload. Nothing about the `<img>`,
its key, its ref callback or `decide` changes.

## 6. Verification (US-73)

### 6a. Unit tests (`npm test`), written first

- **`preload.test.ts`:** the current photo loading gives null; loaded
  gives `queue[1]`; failed gives `queue[1]`; one photo left gives
  null; an empty queue gives null; after `dropDecided` of `queue[1]`,
  `queue[2]`.
- **`session.test.ts`:** `pageWanted` for every combination of queue
  length (0, 1, 2, 3), exhausted, `fetchFailed` and `backgroundFailed`;
  `appendPage` with a page fetched while photos are still held keeps
  their order and skips rows already held or gone.

### 6b. The fake

`test/layout/net.ts` records every image request as it arrives, held or
not, so a row can say which images were asked for and when. Nothing
else changes; images keep `no-store`, under which §2c's reuse was
observed.

### 6c. Layout rows (`npm run test:layout`), written red

On the review fixture, phone-390 and desktop-1280 unless stated.

| Row | Requirement |
|---|---|
| With images held: only the current photo's image has been requested; once released and loaded, the next photo's is requested before any decision; no third image is | US-71 (P1) |
| After Approve (past the 400 ms), the next photo appears `complete` with no new request for its image, and "Loading photo…" is never shown | US-71 (P2) |
| **A preloaded photo ignores Approve, tap and key, at about 100 ms after it appears, and takes it at about 500 ms** | US-72 (P4) |
| Skipping to the ninth of ten: a list read with the cursor after the tenth has been made; the eleventh photo then appears `complete`, with no "Loading…" between | US-71 (P3) |
| That background read failing: nothing is shown while photos remain; at the end of the batch a foreground read is made; its failure shows "Couldn't load more photos"; "Try again" then loads | US-71 (P3) |
| The next photo decided elsewhere over realtime while the current is on screen: after the decision, the photo shown is the one after it, and its image is the one fetched ahead | US-71 |
| Existing rows unchanged, in particular "pressing A twice in quick succession sends exactly one write", "the 400ms rule restarts on every showing" and "an image that finished loading before the page hydrated can be approved" | US-72, US-73 |

**Red first:** the new rows run against today's code, and their
failures are recorded. The ~100 ms row passes today, because today the
next photo is still loading at 100 ms; so it must also be **seen
failing against a deliberate breakage**: take the load record's time
from the preload's `load` event instead of from the element on screen,
run the row, record the failure, restore. A row that survives the
breakage is not accepted (Feature 012 §7c's rule).

### 6d. Live

None by the organizer. The dry run's D4 already records seconds per
photo on staff phones over the venue's network (Feature 008 §12c); with
this live, that figure includes it. Safari on iOS first meets it there.

## 7. Provisional defaults

All are the planner's calls.

| # | Default | Main alternative | Why | Status |
|---|---|---|---|---|
| P1 | One photo ahead, fetched once the current photo has loaded or failed | Two ahead; or at once | On a slow link a second download slows the one being looked at | Planner's call |
| P2 | An image object never put in the page, at the same address the screen uses | A hidden `<img>`; a preload link | Nothing in the page changes, and the decision rule's record cannot see it | Planner's call |
| P3 | The next batch fetched when two photos are left; a failure shown only if the batch has run out | Fetch when the batch is empty, as today | Otherwise every tenth photo waits for a list and an image | Planner's call |
| P4 | The 400 ms rule unchanged, measured from the photo appearing | A longer interval | Feature 010 P5 (confirmed) was designed for exactly this | Planner's call |

**Put to the organizer:** nothing.

## 8. Plan placement, cost, and what is lost if it is cut

**K6 in Feature 008 §15f's Comfortable tier: live by Fri 2027-01-15.**
It depends on nothing in flight, and nothing else in flight changes
`ReviewQueue.tsx` (Feature 009 Phase 5 changes the review page's guard,
not the component). It can start whenever a lane frees, in December if
one does.

**Cost**, in lane-days under Feature 008 *assumption A2*:

| Part | Lane-days |
|---|---|
| `preload.ts` and `pageWanted`, with their tests | 0.5 |
| Wiring in `ReviewQueue.tsx` | 0.5 |
| The fake's image log, rows written red, the breakage run | 0.75 |
| Cold review and rework | 0.5 |
| **Total** | **2.25 (0.45 lane-weeks)** |

**Bytes.** Fetching ahead changes when an image is fetched, not how
many, except that a photo fetched ahead and then decided by someone
else, or left behind when the reviewer exits, is never shown. At worst,
with several reviewers on the same oldest-first photos (Feature 009
§6), that doubles the images each reviewer fetches. On Pro it is not
billed; on venue wifi it is at most one extra ~0.4 MB image per
decision. *(Amended 2026-12-05, Feature 008 T2.1: ~0.19 MB on average,
0.42 MB at the p90. As a bound, "at most" is the compression cap,
0.63 MB.)*

**If K6 is cut:**

- Every decision waits for the next image over venue wifi, and every
  tenth for its batch as well. Feature 008 §5a's arithmetic: about
  ~250 photos a day per event is 12 minutes a day for one reviewer at
  3 seconds a photo, 33 at 8; for four reviewers, 3 against 8 minutes
  each. This feature moves reviewers towards the first figure.
- **Not a safety loss.** The decision rule holds either way; Feature
  010's P5 stays prudent rather than necessary.

**Capacity:** with Features 013 (Phase A, 1.1) and 014 (0.7), K4-K6
come to 2.25 lane-weeks in January against the 2 Feature 008 §15g
assumed (Feature 013 §12).

## 9. Amendments this feature makes

Each is made in place, dated 2026-12-05.

| Spec | What changes |
|---|---|
| `specs/004` design §4 | The review screen fetches the next photo and the next batch ahead; the session's rules are unchanged |
| `specs/008` design §5a, §15e, §15f, §15g; tasks K6 | Specced; what it changes in §5a's 3 s and 8 s; K6's row; capacity |
| `specs/010` requirements "Out of scope"; design §3g, §11 | Preloading is designed here; the rule it relies on, observed; the trap |
| `specs/PROJECT.md`, "Organizer screens on phones" | The 400 ms run from the moment a photo appears, a photo fetched ahead included |

Deliberately **not** amended: **Feature 009 §7** (the walk, its horizon
and its paging are unchanged); **Feature 006 §1b** (its preloading note
is about the slideshow).

## 10. Deliberately not designed here

- **Fetching ahead in the slideshow** (Feature 008 W5).
- **Two or more photos ahead** (§2a).
- **Cancelling an abandoned fetch** (§2b).
- **Signed image addresses** (Feature 008 W6): the photo fetched ahead
  must use the very address the screen will show, so whatever signs
  them must sign each photo once and reuse it.
