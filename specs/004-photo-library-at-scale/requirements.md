# Feature 004: Photo Library At Scale

Builds on Features 001-003. Surfaced while designing the event
management screens in Claude Design: the current review queue and
library assume a handful of photos. A real troop event can produce
hundreds, and the page needs to hold up at that volume — both visually
and technically.

## Problem

`PhotoManagementGrid` (Feature 001/002/003) fetches every photo for an
event in one query and renders all of them in one unpaginated grid, with
no search, filter, or way to act on more than one photo at a time. At
hundreds of photos this breaks down three ways:

1. **The page itself** — hundreds of grid cells in the DOM, no way to
   find a specific photo, no way to act on more than one at a time.
2. **The query** — one unbounded `select("*")` per load, repeated in
   full every 30s by the polling fallback.
3. **Bandwidth** — each grid cell loads the *same full-resolution
   compressed photo* (up to 0.6MB, per Feature 002's compression target)
   used for the slideshow, just to render a small thumbnail. Hundreds of
   cells could mean 100+ MB transferred just to open the page.

## User Stories

### US-12: Paginated review and library

As an organizer with a large event, I want the review queue and library
to load in manageable pages instead of fetching everything at once, so
the page stays fast and the query stays bounded regardless of event
size.

- WHEN an organizer opens an event with more photos than fit on one
  page, THE SYSTEM SHALL load an initial page (Needs Review, Slideshow,
  and Library each independently — see US-15) and offer a way to load
  more, rather than fetching every photo for the event in one query.
- THE SYSTEM SHALL show an accurate total count (e.g., "Showing 1-24 of
  220") so the organizer knows how much is left.
- **Added by Feature 009 (US-37, design §7a):** THE SYSTEM SHALL NOT
  omit an undecided photo from a paginated queue because other photos
  left that queue while the organizer was working. Offset-based paging
  over a shrinking filter does exactly that, and at 1500 photos with
  several reviewers it means photos nobody has looked at are never
  shown to anybody.
- Consistent with Feature 003's realtime requirement (US-10): an update
  to a photo already loaded on the current page(s) SHALL still update
  live. A brand-new upload SHALL NOT be silently inserted into an
  already-loaded, position-sensitive page — see design.md §3 for why and
  how the count still updates live.
- **Added by Feature 012 (US-54, US-55), 2026-12-03, from the
  organizer's decision that day.** WHEN the Needs Review grid in the
  desktop layout holds no photos while photos are waiting, THE SYSTEM
  SHALL load the next page into it by itself, oldest first. THE SYSTEM
  SHALL offer to load more whenever more photos are waiting than the
  grid holds, including when it holds none, and SHALL NOT say that
  nothing is waiting while photos are. A page loaded into an empty grid
  is a first page, not an insertion, so the criterion above still
  holds: nothing is added to a grid that holds photos except a page the
  organizer asks for, at the end.
- **Added by Feature 013 (US-61, US-64), 2026-12-05.** The criterion
  that no photo is omitted because others left the section now applies
  to the Slideshow and Library sections too, not only Needs Review.
  Needs Review and Library pages hold up to 48 photos *(Feature 013
  P3)*.

### US-13: Find and act on photos in bulk

As an organizer curating a large library, I want to search/filter/sort
it and act on many photos at once, so I'm not clicking one button per
photo hundreds of times.

- WHEN an organizer views the Library, THE SYSTEM SHALL let them filter
  by status (approved/rejected) and by slideshow membership, search by
  uploader name, and sort by upload time.
- WHEN an organizer selects multiple photos in any section, THE SYSTEM
  SHALL let them apply one action to the whole selection: Approve/Reject
  selected in Needs Review; Remove from slideshow selected in Slideshow
  (US-15); Add to slideshow/Remove from slideshow/Delete selected in
  Library.
- A bulk action SHALL have the same effect as applying it to each
  selected photo individually (same RLS, same side effects — e.g. bulk
  Delete still removes each file from storage), just in fewer requests.
- **Added by Feature 013 (US-60, US-62, US-63), 2026-12-05.**
  - WHEN an organizer chooses "Select all shown" in any section, THE
    SYSTEM SHALL select every photo there whose image has loaded, and
    no other *(Feature 013 P4)*.
  - THE SYSTEM SHALL let the organizer filter the Library by the day a
    photo was uploaded *(P5)*.
  - WHERE the organizer is the event's owner, THE SYSTEM SHALL let them
    select every photo matching the Library's filters, not only those
    loaded *(P2)*, and SHALL offer for that selection **only actions
    that take photos off the screen**: Remove from slideshow, Reject,
    and Delete (from Feature 013's Phase B, planned for 2027-02-26
    *(P10)*). It SHALL NOT approve, restore or add to the slideshow
    photos nobody has looked at *(P1)*. Each such action is confirmed
    first, with its count.
  - Needs Review gets "Select all shown" only, never "all matching".
- **Amended by Feature 013 (US-65), 2026-12-10.** Delete for all
  matching photos is built now, not on 2027-02-26, by the organizer's
  decision, and stays the owner's alone. The owner types the count back
  before anything is deleted *(Feature 013 P13)*. Only photos counted
  and still matching when their turn comes are deleted. Photos waiting
  for review are not in the Library, so they are not included.
- **Amended by Feature 013 (US-69), 2026-12-11; specced, build awaiting
  the organizer's agreement.** Delete for 10 or more photos selected in
  the Library also asks the owner to type the count back *(Feature 013
  P15, a provisional threshold)*. Fewer than 10, and a single photo,
  keep a plain yes or no.

### US-14: Fast one-at-a-time triage

As an organizer facing a large backlog of pending photos, I want an
optional focused mode that shows one photo at a time with Approve/Reject
and automatically advances, so I can get through a big queue quickly
without hunting for tiny buttons in a grid.

- WHEN an organizer opens "Review one at a time" from the Needs Review
  section, THE SYSTEM SHALL show pending photos one at a time, full-size,
  with Approve/Reject actions that advance to the next pending photo, and
  a Skip action that leaves the photo pending and moves on without it.
- THE SYSTEM SHALL show progress (e.g., "12 of 47") and let the
  organizer exit back to the grid view at any point.
- THE SYSTEM SHALL fix the "of TOTAL" count to the pending count at the
  moment the organizer opened "Review one at a time." WHEN additional
  photos are uploaded while a review session is in progress, THE SYSTEM
  SHALL NOT add them to that session's count or queue — the organizer
  reaches them by starting a new session.
  **Amended by Feature 009 (US-37, design §7).** The *set* a session
  covers is still fixed at the moment it opens, and uploads arriving
  afterwards still stay out of it — that intent is kept. What changes
  is the number shown: with 2-4 reviewers working the same queue, a
  frozen "of 47" describes one person's share of everyone's work and is
  false from the second decision onward. The session now shows two
  labelled figures: **how many of that fixed set are still awaiting
  review** (from the server, falling as the whole team works) and
  **what this reviewer has decided** in this session. The fixed total
  as a single denominator is withdrawn.
- WHEN an organizer reaches the end of the session's photos, THE SYSTEM
  SHALL show a completion state summarizing how many were
  approved/rejected vs. skipped, rather than silently returning to the
  grid.
  **Amended by Feature 009 (US-37):** "the end" is when nothing in the
  fixed set is still awaiting review — whether this reviewer decided it
  or another did — rather than after a count of steps. The completion
  state states the reviewer's own tally, says that others may have
  decided part of the set, and says how many photos have arrived since
  the session began.

### US-15: Dedicated slideshow section

As an organizer, I want a section that shows exactly what's currently
playing in the slideshow, separate from the full library, so I can
quickly scan what's live and pull things without hunting through every
photo ever approved.

- WHEN an organizer opens Manage Event, THE SYSTEM SHALL show a
  "Slideshow" section — separate from Needs Review and Library —
  listing only approved photos currently in the slideshow, in the same
  order the slideshow itself plays them.
  **Put in question by Feature 008 (US-28, design §7):** if the screen
  is bounded to the most recent N approved photos to fix recency at
  1500, this section would list photos the screen never reaches, and
  "the same order the slideshow itself plays them" becomes false.
  Whatever implements that change must amend this criterion rather than
  leave it standing — it is exactly the kind of quietly invalidated
  requirement `CONSTITUTION.md` names. Not yet changed.
  **Amended by Feature 010 (US-46, design §4c, §6):** "the same order
  the slideshow itself plays them" now holds for the **desktop layout
  only**. In the phone layout the section is "On the TV" and lists the
  newest photos first, labelled as such, because a phone's job there is
  pulling a photo that has just gone up, and playing order puts the
  newest at the far end. A removed photo is marked in place rather than
  dropped from the list, so nothing moves under a finger.
  **Amended by Feature 012 (US-56, US-57), 2026-12-03.** In the phone
  layout the section now starts with what the TV is showing now and the
  two photos it showed before (*Feature 012 P5, provisional*), reported
  by the TV itself, each taken off in one tap. The newest-first list
  below it is unchanged. Neither is playing order; the desktop layout's
  section still is.
  **Amended by Feature 012 (US-56, design §4k), 2026-12-07,** from the
  organizer's decision of 2026-12-06. The phone's list is now **in
  playing order**: the newest 18 photos on the TV, oldest of them
  first. "The same order the slideshow itself plays them" holds on
  phones again, for the photos the phone lists. The now row fills in
  playing order too.
- THE SYSTEM SHALL let the organizer select photos in this section and
  remove them from the slideshow in bulk, using the same selection
  mechanism as US-13.
- Removing a photo from the slideshow here SHALL NOT delete it or change
  its approved status — it still appears in Library (Feature 002 design
  §2). Library's existing "in slideshow" filter is retained for
  full-archive search; this section is the fast path for the common
  "what's live right now" task.

### US-16: Usable on a phone, without pretending to be desktop

As an organizer who may open this link on a phone — most likely standing
in the room during or right after the event — I want Manage Event to
still let me review photos and manage what's live on the slideshow, so
I'm not stuck waiting for a computer, while the heavier tools (search,
filters, bulk actions) stay desktop-first.

- WHEN Manage Event is opened on a viewport too narrow for the full
  desktop layout (phone or tablet — see design.md §6 for where that
  boundary sits and why), THE SYSTEM SHALL keep Needs Review and
  Slideshow fully usable — inline Approve/Reject and a prominent path
  into "Review one at a time" for Needs Review; per-photo Remove from
  slideshow for Slideshow.
  **Amended by Feature 010 (US-45, US-46, design §4b, §4c), the inline
  half provisionally:** on that viewport Needs Review is its live count
  and one prominent button into "Review one at a time", shown whenever
  any photo is waiting, and **no inline Approve/Reject**. Every phone
  decision is made on the review screen, where the photo is shown whole
  (Feature 010 US-42, US-43). Removing that path is Feature 010's
  provisional default P9, pending the organizer's confirmation; if it
  is overturned, the inline cards return in Feature 010 §4b's form.
  Per-photo removal from the slideshow stays, as Feature 010 US-46
  describes it.
  **Confirmed 2026-12-01** by the organizer (Feature 010 T0.1, P9:
  "big button only"). The amendment above is no longer provisional.
  *Recorded 2026-12-03 by Feature 012, per Feature 010 T5.5 item 5.*
- THE SYSTEM SHALL show Library as a read-only summary on that viewport
  (recent photos, total count) rather than its full
  search/filter/sort/bulk toolset.
- THE SYSTEM SHALL show a persistent, dismissible note on that viewport
  that the full toolset is available on a larger screen.
  **Amended by Feature 010 (US-45, design §4e), provisionally (P11):**
  the note is the Library section's own persistent card ("Open on a
  computer for the full library"), not a dismissible banner at the top
  of the page. The banner returned on every visit and sat above the
  review button the organizer asked to be first.
  **Confirmed 2026-12-01** by the organizer (Feature 010 T0.1, P11).
  No longer provisional. *Recorded 2026-12-03 by Feature 012, per
  Feature 010 T5.5 item 5.*
- THE SYSTEM SHALL NOT require a separate app, route, or link for this —
  the same Manage Event page adapts to viewport width.

## Out of scope (this feature)

- Real thumbnails (a second, smaller generated image per photo). Kept
  out for now — pagination alone removes most of the cost of opening the
  page; a dedicated thumbnail pipeline is a larger, separate change (see
  design.md §5) and should only be built if pagination isn't enough.
- Bulk ZIP download — still deferred from Feature 001 design §7. This
  feature's multi-select mechanism is deliberately the same shape a
  future "download selected" action would reuse, but building that
  action itself is not part of this feature.
