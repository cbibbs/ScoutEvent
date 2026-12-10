# Design: Phone Layout for Review and the Event Page

Satisfies `requirements.md` US-41 to US-49. Every section names the
requirements it serves. The organizer's four decisions of 2026-11-30
are inputs (requirements, "The organizer's decisions"). Everything else
here is a **provisional default**, labelled **Pn** where it is made and
collected in §8 with the recommendation, the main alternative and the
reason, for the organizer to confirm.

Amends Feature 004 (US-15, US-16, design §4 and §6) and Feature 009
(design §5, §7c and §9; four tasks and its Phase 1 notes). §10 lists
every amendment, and each is also recorded in place in the spec it
changes.

**Against the constitution.** Nothing here changes who can reach a
photograph, how long it persists, or how it can be enumerated
(principle 2): no policy, query scope, bucket or URL changes, and the
one new query reads what the organizer's page already reads. The
layout check's fixtures must contain no photographs of people (§7a).
There is no migration, so deploy order does not arise (`PROJECT.md`).
The one live-path control on these pages, Stop uploads (principle 3),
stays visible on a phone without expanding anything (US-45). The one
capability removed on phones, inline Approve/Reject, is removed
deliberately and provisionally (P9, §4b), and the review screen still
offers it.

## 1. What the code does today (read 2026-11-30)

Line numbers are at commit `e2c7d55`.

### 1a. The review screen (`src/components/manage/ReviewQueue.tsx`)

- **No responsive classes anywhere in the file.** The phone gets the
  desktop layout.
- **Top bar** (lines 253-277): one `flex justify-between` row at `px-6`
  holding "Exit to grid" (a 14px text link with a 15px icon, about 20px
  tall), the tally sentence (`tallyText`, e.g. "You: 12 decided (9
  approved · 3 rejected · 2 skipped)"), a **fixed `w-[220px]`** progress
  bar and the badge "N of this batch still waiting". **Measured** in
  headless Chrome with the same font sizes: the right-hand group alone
  is 770-830px wide (Arial-metric and DejaVu fallbacks; Work Sans,
  the real font, is wider than Arial), so the whole bar needs roughly
  **900-1000px**. It overflows every phone and every upright tablet,
  not just phones. The exit link is the item that gets squeezed.
- **Action row** (389-413): "Skip for now" (ghost), Reject
  (`min-w-[168px]`), Approve (`min-w-[200px]`), in one row, measured at
  **524px**. On a 360-390px phone, Approve is off the right edge.
- **Vertical fit.** The screen's root is `min-h-screen` (250), and the
  route sits inside the `(site)` layout, which puts a tartan rule and
  the site `Header` above it (`src/app/(site)/layout.tsx`). So the page
  is always taller than the viewport by the header's height, and the
  action row, under a photo allowed `max-h-[65vh]` (374-380), is pushed
  below the fold on a phone. Approve can be off-screen vertically as
  well as horizontally. `ReviewQueue` also draws its own tartan rule
  (251), so two stack.
- **Keyboard hints** (414-424) render unconditionally, including on
  touch screens. The shortcuts themselves (219-228) are harmless on a
  phone.
- **No guard on what is decided.** Approve and Reject are enabled the
  moment the next photo's `<img>` is in the DOM, whether or not it has
  loaded. `busy` (54, 183-189) blocks a second tap only while a write is
  in flight. On a slow connection a reviewer can approve a photo whose
  image has not appeared, and a repeated tap that lands just after a
  write completes decides the *next* photo, which appears under the same
  thumb.

### 1b. The event page (`src/app/(site)/dashboard/[slug]/page.tsx`, `src/components/manage/PhotoManager.tsx`)

Top to bottom on a phone:

1. Title and counts (page 72-85). The counts ("N in slideshow", "N
   waiting on you") are fixed at page load; the section headers below
   carry live counts, so the two disagree after the first change.
2. `UploadStatusControl` (page 91). Its button is `.btn`, which
   measures **41px** tall (`globals.css` 86-101: 15px text, 13px
   padding, line-height 1). Below 44.
3. "Share with guests" and the **full settings form** (page 100-109).
4. `PhotoManager` (page 111), whose phone layout is everything below
   Tailwind `lg` (1024px), per Feature 004 §6:
   - a dismissible banner, "Search, filters, and bulk tools work best on
     a bigger screen" (498-528). Its dismissal is written to
     `localStorage` but deliberately never read back (95-107), so it
     **returns on every visit**, including every return from review;
   - **Needs review** (657-707): the two oldest loaded photos as 56px
     thumbnails with inline Approve/Reject at `btn-sm px-2.5 py-1.5
     text-xs`, about **24px** tall, 6px apart; then "Review one at a
     time". **That button is inside the branch that renders only when
     cards are loaded** (546), so when other reviewers drain the loaded
     cards the phone loses its way into review while the count still
     says photos are waiting. (The desktop chip, 537-543, is outside
     that branch.) After an inline decision the next card slides into
     the decided card's place, so a repeated tap on Approve decides a
     photo the organizer never looked at;
   - **Slideshow** (824-853): `slideshow.items.slice(0, 6)`. The server
     loads the first page **oldest first** (page 53-54: `created_at`
     ascending, `range(0, SLIDESHOW_PAGE_SIZE - 1)`, which is
     `range(0, 15)`), so **the phone shows the six oldest photos on the
     TV**, captioned "Ordered the same way it plays on the TV — oldest
     approved photo first" (728-730; it is oldest *uploaded* first). The
     whole tile is the remove button, with no confirmation; a removal
     collapses the grid, so a second tap lands on a different photo.
     Then "+N more — see the full list on desktop";
   - **Library** (1111-1133): four read-only thumbnails and an "Open on
     a computer for the full library" card.

### 1c. Shared chrome

- `src/components/Header.tsx`: logo, "Dashboard" and "Sign out" as
  14px text with no padding, about 20px tall and 20px apart. Sign out
  signs out at once. For the owner, getting back in needs an email the
  default service sends at most twice an hour, silently failing
  (`specs/PROJECT.md`, free-tier limits). For a co-approver it costs
  their place (Feature 009 §5b).
- `src/components/ShareLinks.tsx` 38-41 still reads
  `window.location.origin` in a `useState` initializer, the hydration
  pattern `PROJECT.md` ("Framework specifics") and Feature 005 design §1
  forbid. Known (Feature 005 §1, Feature 009 T4.1). It matters here
  because §4a moves this component and §7's check renders it.

### 1d. What the TV plays

See §6. In short: oldest uploaded first, newly approved photos appended
until the next 30-second poll re-sorts, and no record anywhere of which
photo is on screen.

## 2. One boundary, `lg`, for both screens (US-41, US-42, US-45)

**Decided (P7, planner's call):** both screens switch to their phone
layout below Tailwind `lg` (1024px). Feature 004 §6 already uses `lg`
for the event page; this extends it to the review screen.

The reason is the measurement in §1a. The review screen's full top bar
needs about 900-1000px, so a review-specific `md` (768px) boundary
would still scroll sideways on upright tablets and narrow laptop
windows. Feature 004 §6's own principle, "switch where the desktop
layout stops fitting", gives `lg` for this screen too. One number for
the whole organizer area is also easier to test and to reason about.

Rejected:

| Alternative | Why not |
|---|---|
| `md` for the review screen | The full bar does not fit until ~950-1000px (§1a) |
| Switching on pointer type (touch vs mouse) | A landscape phone is touch, but a narrow desktop window is not, and both need the compact layout. Width is what runs out |
| Switching on height | Landscape phones (~844 × 390) fall below `lg` anyway and get the phone layout, which is built to fit any height (§3a). A height rule would add a second axis for no case it fixes |

Landscape phones and upright tablets get the phone layout. On a tablet
the action bar and content are width-capped and centred (§3d), so it is
a roomy version of the phone layout, not a stretched one.

Keyboard hints are the one thing keyed to the pointer as well: shown
only at `lg` **and** when the primary pointer is fine
(`lg:pointer-fine:` in Tailwind 4.3, which the project has), so a
touch-first tablet or laptop does not show them (US-42).

## 3. The review screen on a phone (US-41 to US-44)

```
360 × 640, deciding
┌────────────────────────────────────────┐
│ [‹ Exit review]  143 left in this batch│  top bar, ≥ 56px
│                          You: 12 decided│
│▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░│  progress, full width
│ Already decided by someone else …     ×│  notice (only when present)
│                                        │
│              ┌──────────┐              │  photo area: everything left,
│              │  photo,  │              │  object-contain
│              │  whole   │              │
│              └──────────┘              │
│                Jane Smith              │
├────────────────────────────────────────┤
│  [ Reject ]    [ Skip ]    [ Approve ] │  action bar, ≥ 48px buttons
└────────────────────────────────────────┘
```

### 3a. The frame: its own route group, filling the screen (US-41, US-42)

- **Move the review route out of `(site)`** into a new group,
  `src/app/(focus)/dashboard/[slug]/review/page.tsx`. The URL does not
  change, so the proxy's `/dashboard` matcher still guards it, and the
  page keeps its own auth guard. With no group layout, only the root
  layout applies: **no site header and one tartan rule** (the one
  `ReviewQueue` draws). Both groups share the root layout, so moving
  between the event page and review stays a client-side navigation.
  **P2:** no header at any width. The review screen is a focused mode
  (Feature 004 §4 chose a route "so a phone gets the whole screen for
  one photo"), and removing the header also takes Sign out, a trapdoor
  for co-approvers (Feature 009 §5b), off the screen they use most.
  *Rejected:* hiding the header on phones only, which needs a
  route-aware client wrapper around a server component for no desktop
  benefit; and a nested layout, which cannot remove its parent's UI.
- `ReviewQueue`'s root becomes a `<main>` landmark (the `(site)`
  layout's `<main>` no longer wraps it) that is **exactly the dynamic
  viewport height** (`100dvh`, falling back to `100vh` where
  unsupported) and lays out three rows: top bar, photo area
  (`flex-1 min-h-0`), action bar. The page never scrolls vertically
  while a photo is being decided. End states may scroll *inside* the
  photo area (§3i), never sideways.
- Nothing in any state may be wider than the viewport at 360px and up.
  Long uploader names truncate; counts of four digits fit (§7c tests
  "1100").

### 3b. The way out (US-41) — P1

- **Top-left, labelled "Exit review"** with a back chevron, styled as an
  outline button so it reads as a control, not a caption: the complaint
  was "hard to find". Touch target at least 44 × 44 (`min-h-11`, padding
  to match). Same label and target size at every width. The end and
  empty screens' buttons say **"Back to event"** (they said "Back to
  grid"; there is no grid on a phone).
- Destination unchanged: `/dashboard/<slug>` (decision 1: the
  destination was not the problem). The browser's own back gesture keeps
  working, since entering review is an ordinary navigation.
- *Rejected:* putting the exit in the bottom bar, nearer the thumb. It
  is used once per session, it would crowd the three decision buttons,
  and top-left is where every phone user looks for "back".

### 3c. Progress figures, condensed (US-44) — P3

Feature 009 §7c defines two figures, labelled, never one, and the
progress bar tracks the shared one. Below `lg`:

- Right side of the top bar, two right-aligned lines at ~12.5px:
  - **"143 left in this batch"**: the server count of pending photos at
    or before the horizon (`remaining` in `ReviewQueue`), the same
    figure the desktop badge shows as "143 of this batch still
    waiting". "Counting…" while unknown, as now.
  - **"You: 12 decided"**: approved plus rejected in this session,
    labelled as the reviewer's own, as now.
- The progress bar becomes a **full-width line directly under the top
  bar**, 3-4px tall, tracking the first figure (`progressFigures`, no
  change to the logic).
- The approved / rejected / skipped breakdown is dropped *during* review
  on a phone. It stays on the end-of-batch screen at every width
  (lines 333-348), and in the desktop bar.

At `lg` and above the bar is today's, with "Exit review" and a 44px
target, and the progress bar allowed to shrink (to no less than ~96px)
so nothing overflows at exactly 1024px. §7 checks 1024 and 1280.

*Rejected:* a tap-to-expand breakdown on phones, which adds a control
to a bar whose problem is too many controls; and showing one combined
figure, which Feature 009 US-37 forbids.

### 3d. The action bar (US-42) — P4

- **Pinned along the bottom** as the third row of §3a, full width, with
  its buttons in a centred grid capped at ~36rem so a tablet does not
  stretch them: `[ Reject ] [ Skip ] [ Approve ]`, Reject and Approve
  sharing the remaining width equally and Skip sized to its label.
- **Order: Reject, Skip, Approve.** Skip sits between the two decisions
  as a buffer: a slip from Reject lands on Skip, which changes nothing,
  and never on Approve, which has no undo (decision 4). Approve is on
  the right, the conventional "yes" side and the right thumb's side.
  **The same order at every width**, because staff move between the
  laptop and their phones and the buttons should not swap places. On
  desktop this changes today's Skip, Reject, Approve, which puts Reject
  directly beside Approve; the keyboard shortcuts (R, A, →) are
  unchanged.
- Each button **at least 48px tall** below `lg` (the requirement is 44;
  48 leaves margin for rounding), with visible gaps of at least 8px.
  Labels: "Reject", "Skip", "Approve" below `lg`; "Skip for now" at
  `lg` and up, as today.
- `touch-action: manipulation` on the bar, so a quick double tap
  neither zooms the page nor waits for a double-tap timeout. Pinch zoom
  elsewhere stays available for inspecting a photo.
- **The bar never moves.** A notice appears inside the photo area
  (§3a), which shrinks to make room; the bar keeps its position from
  photo to photo and as notices come and go (US-42, second criterion).

*Rejected:* keeping desktop's order on phones (Reject beside Approve on
the device most prone to mis-taps); two rows with Reject and Approve
side by side on top and Skip below (the two decisions adjacent again);
and a phone-only reorder (an extra breakpoint rule so the buttons move
between devices).

### 3e. Photo sizing (US-42)

The photo area takes everything between the progress line and the
action bar. The image is shown **whole** (`object-contain`), scaled to
the largest size that fits both dimensions, centred, with small (~8px)
margins below `lg` and today's border and shadow at `lg` and up. The
uploader's name sits under it on one truncated line. The `max-h-[65vh]`
rule goes: the flex layout bounds the image now, which is what keeps
the action bar on screen in landscape. Implementation note: a
percentage `max-height` on an `<img>` needs a parent with a definite
height, so the wrapper must be a `min-h-0` flex item; §7 checks that the
image's box ends above the action bar for portrait, landscape and very
wide fixtures.

### 3f. Keyboard hints (US-42)

Rendered only at `lg` with a fine primary pointer (§2). The key
handlers stay registered everywhere, so a tablet with a keyboard still
gets the shortcuts without the hints.

### 3g. The decision rule: only what has been seen (US-43) — P5

Two conditions, checked for **Approve and Reject**, by button and by
key, at every width. **Skip is never gated**: it is how a reviewer gets
past a photo that will not load.

1. **The photo has loaded.** Until the current photo's image has fired
   `load`, Approve and Reject are disabled and the photo area shows
   "Loading photo…". On `error`, the area says "This photo didn't load.
   Skip it and someone can try again later." Approve and Reject stay
   disabled; Skip is enabled.
2. **It has been on screen for `DECISION_DWELL_MS` (400ms).** Measured
   from the moment it loaded. A tap or key press before that is
   ignored, without any visual change (a 400ms flicker of disabled
   buttons would be worse than the rare ignored tap). 400ms is longer
   than a double tap and shorter than any real look at a photo; at
   Feature 008 §5a's ~8 seconds a photo nobody will notice it. It is a
   tuning constant.

Shape: a pure function in `src/lib/review/`, e.g.
`decisionReady({ load, loadedAt }, now, dwellMs)`, unit-tested, with
the component holding `{ photoId, load: "loading" | "loaded" |
"failed", loadedAt }` in state and comparing `photoId` with the current
photo's id, so nothing needs resetting in an effect (`PROJECT.md`: no
synchronous `setState` in an effect body). `loadedAt` comes from
`performance.now()` inside the `load` handler, never in render. Key the
`<img>` by photo id so each photo is a fresh element.

> **Corrected 2026-12-01 (T5.2 round 1, fixed in T5.2a item 1).**
> Keying the load record by `photoId` alone is a defect. It is **not
> what is built**, and it must not be reintroduced, for example by
> Feature 008 C25 or K6 (preloading).
> - **The bug:** a photo shown a second time, for instance through "Go
>   through the N you skipped", reused its first showing's `loadedAt`
>   and could be decided at once.
> - **The rule:** the record identifies **the showing**. As built, it
>   holds the `<img>` element itself, set from the ref callback and the
>   `load`/`error` event target, and counts only when that element is
>   the one on screen **and** its photo id matches. Every return to a
>   photo mounts a new element, so the 400 ms restarts each time it is
>   shown.
> - **Test that guards it:** the layout rows "a skipped photo shown
>   again cannot be decided at once" (at ~60 ms) and "the delay holds at
>   250 ms and is over by 550 ms".

**One trap:** the first photo's `<img>` is server-rendered, and its
`load` event can fire before React hydrates, in which case no handler
sees it. Handle an image that is already `complete` with a non-zero
`naturalWidth` when it mounts, or the first photo can never be decided.
§7 covers it with an image that loads before the page hydrates.

**Why it is needed now, not only prudent.** Feature 008's K6 (preload
the next photo, due 01-15 in the same window) makes the next photo
appear the instant a decision lands, under the same thumb. Without this
rule, K6 turns every accidental double tap into an unseen approval.

> **Amended 2026-12-05: K6 is designed in Feature 015 (§2, §4), and
> relies on this rule exactly as built.** The next photo is fetched by
> an image object that is never put in the page, at the same address.
> When it is shown, its new `<img>` is already `complete` as it mounts
> (observed in the harness's Chrome on 2026-12-05; unverified in iOS
> Safari), so the ref callback marks it loaded then, and its 400 ms
> start when it appears. **The trap to avoid** is taking "loaded" from
> the preload itself, or from a hidden element later moved on screen:
> the photo would be decidable the instant it appeared. Feature 015
> writes a row that is seen failing against exactly that breakage.

*Rejected:* no rule, today's behaviour (above); and a confirmation
dialog on Approve, which doubles the taps on the common case and
becomes reflexive within a dozen photos, so it stops guarding anything.

### 3h. Gestures (US-42) — P6

**None.** No swipe to approve, reject, skip or leave. With no undo, a
mis-swipe puts a photo on the TV. A horizontal swipe from the screen
edge is also the browser's own back gesture on iOS and Android, so a
swipe-to-decide would fight it. The coordinator's provisional view was
the same. *Rejected:* swipe to decide; and swipe to skip only, which is
harmless but inconsistent and still competes with the back gesture.

### 3i. End states (US-41, US-42) — P13

- **End of batch** (296-370) and **skipped remain**: content scrolls
  vertically inside the photo area if it must; the tally card wraps or
  tightens below `lg`; every button at least 44px tall and full width
  (capped) below `lg`. "Back to grid" becomes "Back to event".
- **New since the session began.** When `newSinceHorizon > 0`, the end
  screen offers **"Review the N new photos"**, which starts a fresh
  session exactly as Exit then Review would: it calls `router.refresh()`
  so the server computes a new horizon, and the review page passes
  `ReviewQueue` a `key` derived from the horizon, so a new horizon
  mounts a fresh queue with a fresh tally. This is the "start a new
  session" Feature 009 §7c already names, made one tap. It saves a
  phone two page loads over venue wifi each time new photos arrive, and
  lets a co-approver stay on the review screen.
- **Nothing to review** (230-245): "Back to event" and **"Check again"**
  (the same `router.refresh()`).
- **Could not load** (427-433): "Try again" at least 44px; the top bar,
  with Exit review, is present as in every state except "Nothing to
  review", which has its own button.

*Rejected:* leaving "exit and reopen" as the only way, which works but
is the round trip this feature exists to shorten.

### 3j. What changes on desktop, and what does not

Changes, all from requirements: the header is gone (US-41); "Exit
review" label and 44px target; the button order (US-42); the decision
rule (US-43); "Back to event"; "Check again" and "Review the N new
photos" (P13); the screen fills the viewport instead of running one
header-height past it. Unchanged: the top bar's content at `lg` and up,
the keyboard shortcuts, the notice text, the end-screen tally, all
data and session logic in `src/lib/review/`.

## 4. The event page on a phone (US-45, US-46)

```
390 × 664, owner
┌──────────────────────────────────────────┐
│ ScoutEvent          Dashboard   Sign out │  site header
│ Wood Badge S1 · 2027-02-05               │  1 title
│ NEEDS REVIEW · 14                        │  2
│ [         Review 14 waiting  →         ] │
│ ON THE TV · 58                 [Refresh] │  3
│ Newest first. Tap a photo to take it     │
│ off the TV.                              │
│ [tile] [tile] [tile]                     │
│ [tile] [tile] [tile]   … the newest 18   │
│ Showing the newest 18 of 58. …           │
│ Uploads are open        [Stop uploads]   │  4
│ 312 / 1100 photos                        │
│ LIBRARY · 220   4 thumbnails, the note   │  5
│ [ Share with guests                 ▾ ]  │  6, collapsed
│ [ Settings                          ▾ ]  │
└──────────────────────────────────────────┘
```

### 4a. One page, two orders (US-45)

The desktop order (title, upload status, Share and Settings, then Needs
review, Slideshow, Library) is unchanged (US-45, last criterion). The
phone order is decision 3, with the library placed as P8 (§4e).

**Mechanism: the DOM keeps the desktop order; below `lg` the page is a
flex column and each block takes a CSS `order`.**

1. **Extract the page's composition into a component**,
   `src/components/manage/ManageEventView.tsx`, that takes everything
   as props (the event, the first-page results and counts the server
   page already fetches, and `origin`) and renders today's markup. The
   server page keeps its guard and its queries and renders
   `<ManageEventView …/>`. This is a
   refactor with no visual change, and it is what lets §7 render the
   real composition with fixture data. While doing it, **resolve
   `origin` on the server** (`resolveOrigin()`,
   `src/lib/requestOrigin.ts`) and pass it to `ShareLinks` as a prop,
   removing its `window.location` initializer (§1c). The fixture needs
   a deterministic origin anyway.
2. **One module holds the phone order** as literal class strings, e.g.
   `src/components/manage/phoneOrder.ts`:
   `title: "max-lg:order-1"`, `needsReview: "max-lg:order-2"`,
   `tv: "max-lg:order-3"`, `uploadStatus: "max-lg:order-4"`,
   `library: "max-lg:order-5"`, `panels: "max-lg:order-6"`. Both
   `ManageEventView` and `PhotoManager` import it, so the sequence is
   written down once. (Literal strings in a `.ts` file under `src/` are
   picked up by Tailwind's source scanning.)
3. `ManageEventView`'s container is `max-lg:flex max-lg:flex-col
   max-lg:gap-8` and stays a plain block at `lg` and up, so desktop
   spacing is untouched. Blocks that carry their own bottom margin today
   (the title block's and `UploadStatusControl`'s `mb-8`, the panels
   grid's `mb-10`) keep it only at `lg` and up.
4. `PhotoManager`'s root becomes **`max-lg:contents`**, so below `lg`
   its sections are flex items of the page column and can be ordered
   among the page's own blocks. At `lg` and up it is today's
   `flex flex-col gap-10`. Its fixed-position decision notice is out of
   flow and unaffected.

**Accepted cost:** below `lg`, reading order (screen readers, keyboard
focus) follows the DOM, which is the desktop order, not the visual one.
For a sighted organizer and staff on touch phones nothing changes; a
screen-reader user on a phone hears the page in its desktop order, which
is still a coherent order. Recorded rather than ignored.

*Rejected:*

| Alternative | Why not |
|---|---|
| DOM in phone order, CSS order on desktop | Moves the cost onto desktop keyboard users, and changes the verified desktop markup |
| Render each block twice, one per breakpoint | `UploadStatusControl` and `EventSettingsForm` hold state and polls; two copies means two polls and two forms out of step |
| Choose the order in JavaScript from a media query | The server cannot know the width, so the first paint is wrong on every phone and hydration has to correct it (`PROJECT.md`, framework specifics) |
| Split `PhotoManager` into a context provider and three section components | The cleanest end state, but a refactor of a 1,139-line component that C25 and Feature 009 Phases 4-5 are about to change too, in the same three weeks. Worth doing later, not under this deadline |

### 4b. Needs review on a phone (US-45) — P9

Below `lg`, the section is: the label "Needs review · N" (live count, as
now), then **one full-width primary button, "Review N waiting →"**, at
least 52px tall (`btn-lg`). When the count is 0: "Nothing waiting on
you." and no button.

> **Amended 2026-12-02 (T5.5 item 1).** Below `lg` the block **reserves
> 52 px in every state**: a positive count, a known zero (both render
> paths) and an unknown count ("Review waiting photos"). That way the On
> the TV tiles below never move when the count changes, as US-46 and
> PROJECT.md's "nothing moves under a finger" require.
> - The guard is the layout rows "the TV tiles do not move when the
>   pending count changes".
> - Measured: the section is 84.75 px in every state at 360, 390 and
>   landscape, up to "Review 99999 waiting".
> - **Residual:** the reserve is in px. A browser that enlarges text
>   without zooming the page could grow the button past 52 px. T5.3's
>   owner phone check covers it.

> **Amended 2026-12-03 (T5.5 item 5), recorded by Feature 012.**
> - **A third state, built by T5.2a item 4.** When the server's pending
>   count is unknown (its query failed), the button reads **"Review
>   waiting photos"**, with no number, until the poll supplies one. It
>   never says "Nothing waiting on you." while the count is unknown.
>   "When the count is 0" above means a **known** 0.
> - **The drained-grid gap on desktop**, which the first bullet below
>   leaves to C25, is designed in Feature 012 §2: the desktop grid tops
>   up when it empties. The phone block here is unchanged by it.

- **The button is driven by the server count, not by loaded cards.**
  It renders whenever `needsReview.count > 0`, outside the branch that
  checks `needsReview.items` (§1b). The count is the one already
  refreshed by realtime and the 30-second poll. This is what US-45's
  second criterion requires, and it removes the drained-grid gap's
  effect on phones without touching the gap itself, which stays C25's
  (§9).
- **No inline Approve or Reject on phones, and no preview cards.** Every
  decision on a phone happens on the review screen, where the photo is
  shown whole, the buttons are 48px and apart, and §3g's rule applies.
  Reasons, in order of weight:
  1. *Seeing the photo.* The cards are 56px, cropped squares. Approving
     from one is the least-informed decision anywhere in the app, and
     Approve has no undo.
  2. *The slide-under.* After an inline decision the next card moves
     into its place (§1b), so a repeated tap approves a photo nobody
     looked at.
  3. *Feature 004 §6 already named the review screen as "the primary
     path… exactly the right shape for a phone".* This makes it the
     only path.
  4. *It leaves C25 nothing to page on phones* (§9).

  What it costs: one more tap and a page load for a quick decision on
  one or two photos. P13 (§3i) offsets most of that for anyone who
  stays on the review screen.

**The main alternative, if the organizer prefers it:** keep up to two
cards below the button, each with a thumbnail of at least 96px, Reject
and Approve each at least 44px tall with Skip-style spacing between
them, and decided cards **marked in place** rather than removed, by the
same rule as §4c. The list's length and any "Load more" then become
C25's.

Desktop is unchanged: the grid, the selection checkboxes, the bulk bar
and the "Review one at a time" chip.

### 4c. On the TV (US-46) — P10

Below `lg` the section is headed **"On the TV · N"** (live count), with
a **Refresh** text button (at least 44px) on the right, and the caption
"Newest first. Tap a photo to take it off the TV." "Open TV view" is
hidden below `lg`: the TV is run from the laptop, and the slideshow link
is in "Share with guests" (§4f).

**Data.** A separate list from desktop's, because desktop keeps playing
order (Feature 004 US-15, amended):

- New helper `fetchSlideshowRecent(supabase, eventId, limit)`:
  `status = approved`, `in_slideshow = true`, ordered by
  `(created_at desc, id desc)`, `limit`. Returns `{ ok, rows }` like
  `fetchPendingPage`. Unit-tested against `src/test/modelSupabase.ts`.
- `SLIDESHOW_RECENT_COUNT = 18` in `src/components/manage/constants.ts`
  (six rows of three). A tuning constant. Why 18 is §6. Tiles below the
  fold load lazily, as every grid image already does.
- The server page fetches it in the same `Promise.all` as its five
  existing queries and passes it to `PhotoManager` as `tvRecent`.
  Desktop's oldest-first first page is unchanged.

**Tiles.** A three-column grid of square tiles (~100px at 360px wide).
The whole tile is one button whose accessible name begins "Take off the
TV" (plus the uploader's name when there is one), with a "Take off TV"
strip across its foot. One tap, no confirmation (decision 3: "tap to
remove"). The write is the existing guarded `removeFromSlideshow`
(`decidePhoto`, expected status `approved`), so a photo someone else has
already rejected or removed is refused and reported, as everywhere
else.

**Nothing moves under a finger.** Tile states: `live`, `busy` (dimmed,
not tappable, while its write is in flight), `off` (greyed photo,
labelled "Off the TV", not tappable). The list's state lives in a small
pure module, `src/components/manage/tvList.ts`, unit-tested:

- a tile whose photo stops matching the slideshow, by this person's tap,
  by someone else's action arriving over realtime, or by deletion, turns
  `off` **in place**. It is never removed from the array until a
  refresh. That is the whole of US-46's third criterion;
- realtime never inserts. A photo newly approved after the list loaded
  does not appear until a refresh;
- a refused write turns the tile `off` if the read-back shows it is no
  longer in the slideshow, and shows the existing decision notice; a
  failed write returns it to `live` with the notice;
- every reconcile is idempotent, because the organizer's own change
  arrives twice (`PROJECT.md`, Realtime).

**Refresh.** Replaces the whole list with `fetchSlideshowRecent`'s
result. Triggered by the Refresh button and by `visibilitychange` to
`visible` (the phone unlocked, the browser brought back), which is how a
phone in a pocket comes back up to date. While it runs, every tile is
inert and the grid shows it is refreshing (US-46: no tap acts during a
refresh). A refresh does not start while a tile is `busy`; it waits for
that write. On failure the old list stays, re-enabled, with
"Couldn't refresh". The refresh callback has a stable identity, since
the visibility listener's effect depends on it (`PROJECT.md`, framework
specifics).

This respects `PROJECT.md`'s rule against silently inserting rows into a
loaded page: nothing is inserted, and a refresh replaces a "newest 18"
window wholesale, which cannot misrepresent bounds the way a spliced
oldest-first page does.

**Footer.** When the count exceeds the live tiles: "Showing the newest
18 of 58. To find an older one, open this page on a computer." C25 may
replace the second sentence with a way to see more (§9). When the count
is 0: "Nothing is on the TV yet."

**Accepted consequence** (US-46): a mis-tapped removal from a phone can
be put back only from a computer's Library ("Add back to slideshow").
It is the safe direction, and no undo is offered (decision 4).

*Rejected:* keeping playing order on phones (shows the oldest; the
urgent photo is at the far end); live insertion of newly approved
photos at the top (the grid would shift under a finger whose tap removes
a photo); a confirmation per tap (doubles the remedy's cost, and the
remedy's own mistake is the safe one).

> **Amended 2026-12-03 (T5.5 item 5), recorded by Feature 012.** What
> §4c now is, beyond the text above:
> - **The status line** (built by T5.2a item 2). "Refreshing…" and
>   "Couldn't refresh…" sit in a line that is always present and one
>   line high, truncated, with `aria-live`. Its text changing never
>   moves the tiles.
> - **The empty list's message follows the count** (Feature 012 US-58,
>   from T5.5 item 4). With the list empty and its fetch not failed,
>   "Nothing is on the TV yet." shows only when the count is 0.
>   Otherwise the message is "Tap Refresh to see them." A failed fetch
>   says "Couldn't load the list. Tap Refresh to try again." The
>   footer's "When the count is 0" sentence above means exactly this.
> - **Tiles ignore taps for 400 ms after a refresh replaces the list**
>   (Feature 012 US-58, P11, from T5.5 item 2). The first load is not a
>   replace.
> - **"On the TV now"** (Feature 012 US-56, §4f) sits at the top of the
>   section, under the heading and above the caption. It is a fixed row
>   of three slots that follows the TV. The list below it is unchanged.
> - **"Show more" was rejected** by the organizer on 2026-12-03. The
>   footer keeps sending people to a computer, so "C25 may replace the
>   second sentence" above does not happen.

> **Amended 2026-12-07, by Feature 012 (design §4k, P15), from the
> organizer's decision of 2026-12-06: the list is in playing order.**
> - **The window is unchanged:** the newest 18 by `(created_at, id)`.
>   `fetchSlideshowRecent` keeps its query and returns the rows
>   reversed, so the oldest of the 18 comes first and the newest last.
> - **The caption** is "In the order the TV plays them. Tap a photo to
>   take it off the TV." The footer is unchanged.
> - **Nothing else changes:** the tiles, their states, Refresh, the
>   400 ms after a replace, and no inserts. A refresh now shifts tiles
>   up rather than down.
> - The rejected alternative above, "keeping playing order on phones
>   (shows the oldest; the urgent photo is at the far end)", meant the
>   whole loop. Within the newest 18 the urgent photo is at most one
>   scroll away, which is the cost the organizer's decision accepts.

### 4d. The upload-status row (US-45)

Position 4. Unchanged content. Below `lg`: the status and count on the
left, Stop/Resume on the right with a 44px minimum height, wrapping
under the text if the "event is full…" sentence needs the width. For a
co-approver the same row without the button (Feature 009 T5.3; §5).
Stop stays a visible row, not collapsed (decision 3), and is not at the
top (decision 2).

### 4e. Library summary, and the banner (US-45) — P8, P11

- **Position 5, after the upload row and before the collapsed panels
  (P8).** The organizer's order did not mention the library. It is
  read-only on phones and the least urgent thing on the page, but it is
  also short (four thumbnails and a note), and placing it after the
  collapsed panels would make them no longer "at the bottom". *Rejected:*
  the very bottom, below Settings; and collapsing it too, which would
  hide the only on-page explanation of what phones cannot do.
- **The top banner goes (P11).** It renders only below `lg`, so this
  deletes it, with its write-only `localStorage` key. It returns on
  every visit and would sit above the review button the organizer asked
  to be first. The library's own card ("Open on a computer for the full
  library", 1125-1132) is the note Feature 004 US-16 requires, in the
  section it describes. *Rejected:* keeping it and remembering the
  dismissal per device, which still costs the top of the screen on each
  new device and needs a hydration-safe read for a decoration.
- Contents otherwise unchanged (Feature 004 §6).

### 4f. Collapsed panels (US-45)

Position 6: **Share with guests**, then the **reviewer-link panel** when
Feature 009 Phase 4 adds it (owner only), then **Settings**.

A small client component, e.g. `PhoneDisclosure`, wraps each panel's
card:

- below `lg`: the card shows only a full-width header button (at least
  48px; the panel's title and a chevron; `aria-expanded`,
  `aria-controls`). The body is hidden until tapped. Closed on every
  page load; nothing is remembered;
- at `lg` and up: today's card with today's `section-label` heading and
  the body always shown. Render the two headings separately (the button
  with `lg:hidden`, the plain heading with `hidden lg:flex`) rather than
  a button that does nothing on desktop;
- **the body stays mounted while hidden**, so `EventSettingsForm` keeps
  its unsaved input and `ShareLinks` its state; only visibility changes.

### 4g. Title block (US-45) — P14, planner's call

Below `lg`: the event's name and date only. The "N in slideshow" and
"N waiting on you" figures are fixed at page load and sit directly
above the live counts in the sections beneath, where they would visibly
disagree after the first change (US-45: each count once, kept current).
At `lg` and up, unchanged.

### 4h. The site header, and Sign out (US-48) — P12

- Below `lg`, "Dashboard" and "Sign out" get 44px touch targets
  (`min-h-11` with horizontal padding); the header's height grows a
  little.
- **Sign out asks first**, at every width, using the browser's own
  confirmation dialog (as photo deletion already does): *"Sign out?
  Getting back in needs a new sign-in email."* Only on confirmation
  does it sign out. For a co-approver session, Feature 009 T5.1a's text
  goes here instead: leaving gives up their place, and getting back in
  needs the reviewer link and a free place.
- *Rejected:* hiding Sign out on phones (then a borrowed or shared
  device cannot be signed out); leaving it as is (a 20px target whose
  cost, for the owner mid-session, is a sign-in email limited to two an
  hour that can fail silently).

### 4i. Spacing

Below `sm` (640px) the page's horizontal padding drops from 24px to
16px, giving 328px of content at 360px; vertical padding from 40px to
20px. Section gaps 32px. Everything else at `lg` and up unchanged.

## 5. The co-approver's phone view (US-47)

Feature 009 Phases 3-5 build the co-approver's screens. They inherit
this layout rather than designing one. By role, below `lg`:

| Position | Owner | Co-approver |
|---|---|---|
| 1 Title | name, date | same |
| 2 Needs review and its button | yes | yes |
| 3 On the TV, tap to take off | yes | yes: removing from the slideshow is a co-approver power (Feature 009 US-34) |
| 4 Upload-status row | with Stop/Resume | **read-only**, no button (US-34 requires the state and fullness to be visible) |
| 5 Library summary | yes | yes |
| 6a Share with guests, collapsed | yes | **yes**: Feature 009 §5 shows guest links to co-approvers ("a co-approver standing in the room may need to re-show the QR"). This design keeps that |
| 6b Reviewer-link panel, collapsed | yes (Feature 009 Phase 4) | **omitted** |
| 6c Settings, collapsed | yes | **omitted** |
| Delete controls | none on phones for anyone (the library is read-only) | none |

- **The review screen is identical for both roles.** Nothing on it
  depends on role, so Phase 5 changes nothing there.
- **Omitted means not rendered**, never disabled (Feature 009 §5). With
  §4a's order map, an omitted block simply leaves no item at its
  position.
- **The claim page** (`/approve/[token]`, Feature 009 §3, Phase 3) sits
  outside `(site)` like the review screen. It is one column: the
  event's name, places remaining, and the one button, full width and at
  least 48px. Every failure message wraps, with no sideways scroll at
  360px. Feature 009 T3.1 adds it to §7's check.
- **The approver's `/dashboard` list** (Feature 009 T5.1): rows at least
  44px tall, no sideways scroll. Nothing else is phone-specific.
- **Sign out** for an approver session reads as leaving review (§4h;
  Feature 009 T5.1a).

> **Amended by Feature 012 (US-56; design §4b), 2026-12-03.** Position
> 3 gains the "On the TV now" row for **both roles**. Co-approvers may
> receive the TV's report, because removing from the slideshow is
> already their power. Only the owner's signed-in TV may send it.
> Feature 009 T5.3's approver scenario includes the row.

What Feature 009 must do, recorded there as amendments (§10): T4.1
places the reviewer-link panel in position 6 inside `PhoneDisclosure`;
T5.3 adds a `role` to `ManageEventView`, applies the table above, and
adds an approver scenario to §7's check; T5.1a's text goes in §4h's
confirmation; T3.1 meets US-47's third criterion and adds a claim-page
scenario.

## 6. What the TV plays, and why the phone list is newest first (US-46)

**What the TV does** (`src/components/Slideshow.tsx`):

- It loads every slideshow photo **oldest uploaded first**
  (`src/app/e/[slug]/slideshow/page.tsx` line 31) and shows
  `photos[tick % photos.length]` (line 261), advancing every
  `slideshow_interval_seconds` (default 5).
- A photo approved while it runs is **appended to the end** of its list
  over realtime (133-138). The 30-second poll then replaces the list,
  again oldest uploaded first (197-206, 220), which moves the photo to
  its upload-time place, normally near the end.
- **Every change in the list's length moves the screen to an unrelated
  photo.** `tick` is a running counter, so `tick % 100` and `tick % 101`
  point at unrelated positions: each approval or removal arriving over
  realtime makes the TV jump. When a newly approved photo first appears
  is therefore unpredictable, typically within one loop. This jumping is
  slideshow behaviour outside this feature, recorded here because it
  bounds §4c's list and reported to the coordinator rather than changed.
- A photo taken off the slideshow is dropped from the list at once over
  realtime, or within 30 seconds by the poll. **If it is on screen at
  that moment, the screen moves on immediately**, because the current
  photo is derived from the list rather than held. This is why "take it
  off the TV" is an effective remedy for a mis-tapped Approve.
- **Nothing records which photo is on screen.** The TV does not publish
  its position, so no other device can know it. "On the TV" therefore
  means "in the rotation", not "this frame". (Feature 004 design §1's
  claim that the desktop panel "matches what's coming up next on the
  TV" has the same limit: it shows playing order, not position.)
  *Amended 2026-12-03 (Feature 012 US-57):* the owner's signed-in TV
  now **reports** which photo is on screen, though it still records
  nothing. The list below stays "in the rotation". The "On the TV now"
  row above it is the frame.

> **Amended by Feature 011 (plan item C26), 2026-12-01.** The third
> bullet's jumping is fixed there: the TV holds the photo on screen by
> identity, and no approval, removal elsewhere or refresh changes it
> (Feature 011 US-50). A newly approved photo is first shown when the
> rotation reaches its place in upload order, within one pass (Feature
> 011 US-52, provisional P1). That is the same bound as "typically
> within one loop" above, now predictable rather than random, so the
> sizing of 18 below still holds. The fourth bullet stays true and
> becomes a rule: a photo taken off the TV while on screen is cut at
> once to the photo that would have followed it, and a refresh already
> under way can no longer bring it back (Feature 011 US-51).
> **Correction to "dropped from the list at once over realtime":** that
> holds only for a screen signed in as the owner or a co-approver, as
> the course laptop is. Realtime does not send a signed-out screen the
> change that takes a photo out of its view, and probably sends no
> deletions at all, so such a screen learns from the 30-second refresh
> (Feature 011 §1c, inferred from the provider's documentation and to
> be observed at Feature 011 T4.3; *observed for updates on
> 2026-12-06, §1c's box*). Deletion reaches even the signed-in
> TV only by the refresh. If Feature 011's P1 is overturned (a new
> photo shown about 90 s after approval), a mistaken approval reaches
> the TV in about 90 s rather than somewhere in the next pass; the
> newest-first list still finds it.

> **Amended 2026-12-07 (Feature 012 §4k, P15).** The list is now in
> playing order, at the organizer's decision of 2026-12-06. What
> follows still holds, but for the **window**, not the order. It is why
> the list is the **newest** 18 rather than the photos around the one
> the TV is showing: the photo just approved is among the newest
> uploads, so the newest 18 find it even before the TV reaches it.
> Where it says "above it in a newest-first list", read "after it, in
> the newest 18".

**Why newest uploaded first finds the photo that just went up.** Every
review path walks pending photos oldest first: the review screen and
the Needs review grid both do (Feature 009 §7a). So photos are approved
in close to upload order, and when a photo is approved, few photos
uploaded after it are already in the slideshow. The most recently
approved photos are therefore, to a close approximation, the newest
uploads in the slideshow. The exceptions are bounded: photos skipped
and then decided at the end of a batch (still within a batch of the
top); photos restored or re-added from the desktop library (where the
full list is); and with moderation off, uploads go straight to the TV
and newest first is exact.

**How far the list must reach.** A mis-approved photo first appears at
an unpredictable point, typically within one loop, and every approval in
that time lands above it in a newest-first list. By day 3 of a session,
with ~450 photos on the TV at 5 seconds each, a loop is ~40 minutes. At
the course's average pace (~750 photographs per event over three days,
Feature 008 A3; ~80% approved, A5; spread over a ~12-hour day) that is
about 10-12 approvals in a full loop, fewer in the usual case. Uploads
come in bursts around activities, so at peaks it can be two or three
times that. **18** (six rows of three) therefore covers the average full
loop with some margin, and not a peak. When the photo is further down,
the footer points to a computer, and C25 decides whether a phone can
page further (§9). These are estimates from planning assumptions, not
measurements; the dry run is the first real test, and
`SLIDESHOW_RECENT_COUNT` is a tuning constant. *Rejected:* 12 (four
rows), which covers the average full loop only just; showing every
photo on the TV, which is C25's paging question by another name.

*Rejected:*

| Alternative | Why not |
|---|---|
| Playing order on the phone (today) | Shows the oldest; the urgent photo is at the far end |
| Order by when each photo was approved: a new `decided_at` column set by a trigger | Exact, and not attribution (Feature 009 US-39 forbids *who*, not *when*). But it is a migration and a trigger landing in the same weeks as Feature 009 Phase 2's migration, for a gain the upload-order proxy mostly already delivers. Revisit if the dry run shows the newest 18 missing the photo people need |
| The TV broadcasts its position so the phone can show "on screen now" | New realtime traffic from an unauthenticated screen, a slideshow change outside this feature, and it only helps while the photo is on screen. **Overturned 2026-12-03 by the organizer's decision ("show what's on the TV now"), and built in Feature 012.** Each objection is met there. Only the owner's **signed-in** TV reports, on a private channel only members receive (Feature 012 §4b). It is Feature 012's change, built after Feature 011's. The row also shows the two photos shown before, so it helps after the photo has left the screen (P5, provisional) |

## 7. Verification: an automated layout check (US-49) — P15

The organizer asked for automation instead of manual passes (Feature
009 tasks.md, Phase 1 status), and a layout is exactly what a person
re-checks by hand on every change. This section designs a check that
needs no sign-in and never touches the live project, and then weighs it.

**This is not the option Feature 009 rejected.** Its Phase 1 notes
reject "Playwright end-to-end, which needs an owner sign-in and a
non-production database, and this project has neither". This check
drives a browser too, but against fixture pages that render the
components from synthetic props, with every network request answered
by the test itself. It needs no sign-in, no database and no second
project, and so it also cannot test the server pages' guards and
queries (§7d).

### 7a. Shape

- **Playwright** (`@playwright/test`, a dev dependency, free) driving
  the **Chrome already in the dev container** (`/opt/pw-browsers/chromium`; *amended 2026-12-01, was `/usr/bin/google-chrome`*,
  Chrome for Testing 158), so nothing is downloaded. The path is
  overridable by an environment variable. No CI exists; it runs where
  `npm run test:db` runs, as `npm run test:layout`.
- **Fixture pages inside the Next app** render the real components with
  fixture props:
  - `src/app/fixtures/review/page.fixture.tsx` renders `ReviewQueue`;
  - `src/app/fixtures/manage/page.fixture.tsx` renders
    `ManageEventView` (§4a), which is why the composition is extracted.
  - A `?s=<scenario>` search parameter picks the scenario. Scenario data
    lives in `src/test/layoutFixtures.ts`.
  - They live outside `/dashboard`, so the proxy's sign-in redirect
    never applies, and they render no server-side Supabase call.
- **A network fake on the Playwright side.** The components still create
  their own Supabase client and talk to it; Playwright's request
  interception answers for it:
  - `/rest/v1/photos` GET and HEAD, evaluated against the scenario's
    rows: `eq`, `neq`, the keyset `or` filters (reusing
    `src/test/modelSupabase.ts`'s parser), `order`, `limit` and
    `offset`, and `Prefer: count=exact` answered with `Content-Range`;
    PATCH applies the patch under the expected-status precondition and
    returns the changed rows, or none when refused;
  - `/rest/v1/events` GET, which `UploadStatusControl`'s poll issues,
    answered with the scenario's event;
  - `/storage/v1/object/public/photos/…`: **synthetic images** of known
    size (portrait 1200 × 1600, landscape 1600 × 1200, wide 2560 × 800),
    for example SVGs with explicit dimensions. **No photographs, and
    nothing of a person** (`CONSTITUTION.md` principle 2);
  - the realtime websocket is accepted and kept silent;
  - **any request the fake does not recognise is answered 501 and fails
    the test**, so a new query cannot pass by silently getting nothing.

### 7b. Three locks against production

1. **The fixture routes are not in a deployed build.** `next.config.ts`
   adds `fixture.tsx` to `pageExtensions`, and sets `distDir` to
   `.next-fixtures`, only when `SCOUTEVENT_FIXTURES=1`. Without it, a
   file named `page.fixture.tsx` is not a page, so Vercel's build, which
   never sets the flag, contains no `/fixtures` route at all. Each
   fixture page also calls `notFound()` unless the flag is set at
   runtime, as a second lock.
2. **The fixture build cannot reach the live project.** The check builds
   with `NEXT_PUBLIC_SUPABASE_URL=http://supabase.fixture.invalid` and a
   dummy anon key set in the process environment, which Next reads
   before any `.env` file. `.invalid` never resolves.
3. **The browser refuses everything else.** Any request to a host other
   than the local fixture server and the fixture origin is aborted and
   fails the test.

`.next-fixtures/`, `test-results/` and `playwright-report/` go in
`.gitignore`.

### 7c. What it checks

Projects (viewport, touch): **phone-360** 360 × 640 and **phone-390**
390 × 664 (an iPhone's visible area with Safari's bars), both
`isMobile` and `hasTouch`; **landscape** 844 × 390, touch;
**desktop-1024** 1024 × 768 and **desktop-1280** 1280 × 800, mouse. The
first test asserts that touch emulation really makes
`(pointer: coarse)` match, since the hint check depends on it.

Review scenarios: deciding (portrait, landscape and wide images, a
60-character uploader name, "1100 left in this batch"); a notice shown;
an image held loading; an image that fails; an image that finishes
loading before the page hydrates (§3g's trap; the test makes this
deterministic by delaying the page's script bundles, not by hoping the
image wins a race); end of batch with arrivals; skipped remain; nothing
to review; could not load.

Event-page scenarios: owner busy (14 pending, 58 on the TV, 220 in the
library, a long event name, near the photo limit); owner empty; owner
drained (no pending cards loaded, count 5). Feature 009 adds approver
and claim-page scenarios (§5).

Assertions:

| Check | Where | Requirement |
|---|---|---|
| Nothing scrolls sideways (the document's `scrollWidth` ≤ the **project's viewport width**; *amended 2026-12-01: not `innerWidth`, which Chrome's mobile emulation widens to fit overflow, so that comparison can never fail*) | every scenario, every project | US-41, US-45 |
| Exit review, Approve, Reject, Skip, Review N waiting, each TV tile, Refresh, each disclosure header, Stop/Resume are at least 44 × 44 | phone and landscape | US-41, US-42, US-45, US-46 |
| Exit review and the three decision buttons are fully inside the viewport at scroll 0, and the page does not scroll vertically while deciding | phone and landscape | US-41, US-42 |
| Skip lies between Reject and Approve | all | US-42 |
| The action bar's position is the same before and after a decision and before and after a notice | phone | US-42 |
| The image's box ends above the action bar | phone and landscape, each image shape | US-42 |
| Approve and Reject disabled while the image is held; enabled after it loads; disabled when it fails; the image loaded before hydration can be approved | phone | US-43 |
| Keyboard hints hidden | phone and landscape | US-42 |
| Keyboard hints shown | desktop-1280 | US-42 |
| No "Sign out" or "Dashboard" on the review screen | all | US-41 |
| Section order by vertical position: Needs review, On the TV, upload row, Library, Share, Settings | phone | US-45 |
| Desktop order: upload row, then Share and Settings, then Needs review, Slideshow, Library | desktop-1280 | US-45 |
| Settings' fields hidden until its header is tapped, then shown | phone | US-45 |
| The Review button is present in the drained scenario | phone | US-45 |
| The first TV tile is the newest fixture photo | phone | US-46 |
| Tapping a tile marks it off; the other tiles' boxes do not move | phone | US-46 |
| Tiles do not respond while a refresh is held | phone | US-46 |

The decision rule's timing (400ms) is a unit test of the pure function,
not a browser test, so it cannot be flaky. Every scenario also saves a
screenshot per project to `test-results/layout/` as an artifact, not an
assertion, for the cold reviewer and the organizer to look at.

### 7d. What it cannot see, and the small manual remainder

It cannot see: Safari on iOS (WebKit, and its collapsing toolbars;
Chrome's emulation is not WebKit); real thumbs; a phone's own text-size
setting; the server pages' guards and queries (the fixtures bypass
them); real realtime; and the venue network. If Playwright's WebKit can
be installed in the container, running the phone projects in it as well
is worthwhile but not required.

So **P15**: after deploy, **one five-minute check by the owner on their
own phone**, with a list (tasks T5.3), not a test pass: the order; Review
and Exit review; one photo off the TV (watching it leave the TV); open
and close Settings; Sign out then Cancel. Staff then use their own
phones at the dry run (Feature 008 D4), which is the first test on many
devices.

### 7e. Is it worth it

**Cost:** a dev dependency, a config switch, two fixture pages, a
network fake of roughly 150 lines, a dozen specs, and the §4a
extraction (needed anyway). About two days of the ~1.3 lane-weeks in
§12.

**What it buys:** every assertion above re-runs on every later change
to these screens for nothing. C25 changes the same code in the same
three weeks, and Feature 009 Phases 3-5 add the approver view, the
reviewer-link panel and the claim page, all phone-first. Without it,
each of those needs an owner-signed-in pass on a phone, which is the
scarcest time in the plan, and which the organizer has already declined
once.

**Verdict: worth it.** If time runs short, build the review-screen half
first: it covers the organizer's actual complaint and needs no
extraction.

## 8. Provisional defaults for the organizer

The organizer's four decisions are not here. Each row below is the
planner's choice. "Confirm" means it changes what people see or do and
should be put to the organizer; "planner's call" means it is technical
and is recorded for the record.

| # | Default (recommended) | Main alternative | Why the default | Status |
|---|---|---|---|---|
| P1 | "Exit review", top-left, outline button with a back chevron, 44px; end screens say "Back to event" | In the bottom bar, nearer the thumb; or keep "Exit to grid" | Top-left is where people look for "back" ("hard to find"); used once per session, so reach matters less than findability; there is no grid on a phone | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P2 | No site header on the review screen, at any width | Hide it on phones only; or keep it | Whole screen for the photo; takes Sign out away from co-approvers' main screen | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P3 | Phone progress: "143 left in this batch" / "You: 12 decided" on two lines, a full-width progress line, the approved/rejected/skipped breakdown only on the end screen | A tap-to-expand breakdown | Keeps both labelled figures (Feature 009 US-37) in the width a phone has | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P4 | Bottom bar **Reject · Skip · Approve**, at every width | Today's Skip · Reject · Approve, or phone-only reorder | Reject is never beside Approve, so the likeliest slip lands on Skip; same order on laptop and phone | **Confirmed 2026-12-01** by the organizer |
| P5 | Approve and Reject only after the photo has loaded and been on screen 400ms; Skip always | No rule (today); or confirm each Approve | No undo means an unseen photo must not be approvable; needed once K6 preloads | **Confirmed 2026-12-01** by the organizer |
| P6 | No swipe gestures | Swipe to decide; swipe to skip only | A mis-swipe is an approval with no undo, and edge swipes are the browser's back | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P7 | One boundary, `lg` (1024px), for both screens; keyboard hints only at `lg` with a mouse or trackpad | `md` (768px) for the review screen | The full review bar needs ~950-1000px | Planner's call |
| P8 | Library summary after the upload row, before the collapsed panels | At the very bottom; or collapsed | Short, read-only, and keeps Share and Settings at the bottom as asked | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P9 | **No inline Approve/Reject on phones**: Needs review is a count and one big "Review N waiting" button, shown whenever anything is waiting | Keep two inline cards, with 96px thumbnails, 44px buttons, decided cards marked in place | Approving from a 56px crop is the least-informed decision in the app, and the next card slides under the thumb; review shows the whole photo with P5's rule | **Confirmed 2026-12-01** by the organizer: big button only |
| P10 | On the TV: newest 18, newest first; whole tile takes it off in one tap; removed tiles stay in place marked "Off the TV" until Refresh; Refresh button plus a refresh when the page comes back into view; putting one back needs a computer | Keep playing order; or confirm each removal | The photo to pull is among the newest; nothing moves under a finger; the remedy stays one tap | **Confirmed 2026-12-01** by the organizer: one tap, no confirmation. **Order overturned 2026-12-06** by the organizer: the newest 18 are listed in playing order (Feature 012 §4k, P15). The rest stands |
| P11 | Remove the top "bigger screen" banner on phones; the library's own note stays | Keep it and remember the dismissal per device | It returns on every visit and sits above the button that should be first | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P12 | Sign out asks for confirmation, at every width | Leave it; or hide it on phones | A stray tap costs the owner a sign-in email (two an hour, may fail silently) mid-session | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P13 | End screen: "Review the N new photos" starts a fresh session in one tap; empty screen: "Check again" | Exit and reopen, as today | Saves two page loads per round on venue wifi; lets co-approvers stay on review | **Confirmed 2026-12-01** by the organizer ("yes to all") |
| P14 | Phone title shows name and date only | Keep the counts, which are fixed at load | Avoids two disagreeing numbers one line apart | Planner's call |
| P15 | Automated layout check, plus one five-minute owner check on their own phone after deploy | Automated only; or manual only | The check cannot see iOS Safari or real thumbs | **Confirmed 2026-12-01** by the organizer ("yes to all") |

If the organizer overturns P9, §4b's alternative applies, and its list
length becomes C25's.

## 9. Handed to C25 ("Load more")

C25 runs after this feature and changes the same code.

1. **Needs review on phones.** If P9 stands, phones have no Needs review
   list, and C25 has nothing to page there. If P9 is overturned, C25
   decides the cards' length and paging, and the cards follow §4c's
   in-place rule.
2. **On the TV beyond the newest 18.** C25 decides whether phones get
   "Show more": older photos fetched by keyset on `(created_at, id)`
   descending and **appended below**, so no tile moves. Until then the
   footer sends people to a computer.
3. **The drained grid** stays C25's. On phones its effect on the way into
   review is removed here (§4b), on desktop not at all.
4. **Component tests.** C25 writes the jsdom component tests that close
   Feature 009 T1.3, T1.6, T1.7 and T1.9. If P13 stands, the end
   screen's new controls belong in T1.9's.
5. **The layout check.** C25 adds its own scenarios to §7's check rather
   than a manual pass.

> **Settled by C25 (Feature 012), 2026-12-03.** Item by item:
> 1. **P9 stood** (confirmed 2026-12-01), so phones have nothing to page.
> 2. **No "Show more"**, by the organizer's decision of 2026-12-03.
>    Instead, the owner's signed-in TV reports what it is showing, and
>    the phone shows it at the top of On the TV (Feature 012 US-56).
> 3. **The drained grid tops up** on desktop (Feature 012 §2).
> 4. **The component tests use this feature's §7 harness, not jsdom**
>    (Feature 012 §7a, P13). They close Feature 009 T1.3, T1.6, T1.7
>    and T1.9, and P13's end-screen controls are in T1.9's rows.
> 5. **Feature 012 adds its scenarios here**, together with a realtime
>    fake on the socket, which is silent by default so no existing row
>    changes.

## 10. Amendments this feature makes

Per `CONSTITUTION.md`, each is made in the spec it changes, in that
spec's amendment style, as part of writing this feature.

| Spec | What changes |
|---|---|
| `specs/004` requirements US-15 | "The same order the slideshow itself plays them" holds for the desktop layout; the phone layout lists newest first (US-46) |
| `specs/004` requirements US-16 | Inline Approve/Reject on phones withdrawn (P9, provisional); the "bigger screen" note is the library's own card, not a top banner (P11, provisional); per-photo removal follows US-46 |
| `specs/004` design §4 | The review screen has no site header, applies the decision rule, and has a phone layout (this design §3) |
| `specs/004` design §6 | The phone layout is re-specified here (§2-§4): order, Needs review, On the TV, banner. The `lg` boundary is kept and extended to the review screen |
| `specs/004` tasks T5b.1 | Superseded in part by this feature |
| `specs/009` design §5 | Phone order and role differences per §5 here |
| `specs/009` design §7c | The phone presentation of the two figures (§3c). Meaning unchanged |
| `specs/009` design §9 | The reviewer-link panel is collapsed below `lg`, between Share and Settings |
| `specs/009` tasks: Phase 1 notes, T3.1, T4.1, T5.1a, T5.3 | Design review 1 specced here; each phase inherits §5 and adds its scenarios to §7's check; T5.1a's text goes in §4h's confirmation |
| `specs/PROJECT.md` | New short sections: "Organizer screens on phones" (the cross-cutting rules of §2-§3) and "Automated checks" (§7's locks) |

Deliberately **not** amended:

- **Feature 008.** Its §15f rows C24 and C25 stand as written. Its §15g
  capacity table predates C24 and C25 and does not count them (§12);
  that is reported to the coordinator rather than edited here.
- **Feature 003 US-11** (removal is not deletion): kept, and made more
  visible by the "Take off TV" label.
- **Feature 001 US-6** and the guards: unchanged; the review route moves
  group, not URL.

## 11. Deliberately not designed here

- "Load more" anywhere (C25, §9). *Designed in Feature 012, 2026-12-03.*
- Which photo the TV is showing now (§6). *Designed in Feature 012
  (US-56, US-57), 2026-12-03.*
- A `decided_at` column (§6).
- Undo (decision 4).
- Thumbnails (Feature 004 §5), and preloading (Feature 008 K6, which
  depends on §3g). *Preloading designed in Feature 015, 2026-12-05.*
- The dashboard's event list beyond §5's note, the login page, and the
  guest pages: not the screens this review covers.
- Splitting `PhotoManager` into a provider and sections (§4a): worth
  doing after the course.

## 12. Size and schedule

Under Feature 008's *assumption A2* (a small change is about a week from
approved spec to verified live):

| Part | Estimate |
|---|---|
| §7 check, with the §4a extraction | ~2 days |
| §3 review screen | ~1.5 days |
| §4 event page | ~2 days |
| Cold review and rework | ~1 day |
| **Total** | **~1.3 lane-weeks** |

**Capacity.** Feature 008 §15g's table (11 lane-weeks, ~1.5 of slack on
Pro) was written before C24 and C25 were added to the plan and counts
neither. Together they likely use all of the slack. That is the
coordinator's to weigh; it is not changed here.

**Order.** Holidays run 12-19 to 01-03 (Feature 008 *A1*), and both
lanes are on Feature 009 Phases 1-2 and originals until 12-18, so this
most likely builds **01-04 to 01-15**, before C25. If the staff weekend
(Q8) turns out to be before 01-15, these fixes move ahead of Feature 009
Phases 3-5 (Feature 008 §15e).

**If time runs short, cut in this order:** P13; P14 and P12; the
refresh-on-return trigger (keep the button); the event-page interaction
assertions in §7 (keep overflow, size and order). **Never cut:** §3a-§3d
(the organizer's complaint), §4b's count-driven button, §4c's newest
first with in-place marking, and §3g if K6 ships.
