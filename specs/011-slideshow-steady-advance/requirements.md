# Feature 011: Slideshow Steady Advance

Builds on Features 001, 002 and 005. Plan item **F008 C26** (Feature
008 design §15f): **specced 2026-12-01, live by 2027-01-15 (target),
cutoff 2027-01-20, and live before the in-person staff weekend (C18),
whatever its date**, so that staff see the TV behave under real
uploads. The organizer asked for this fix on 2026-12-01.

A defect fix, kept small on purpose. It is not the slideshow redesign
Feature 008 §7 describes (where a screen starts, how long its loop is);
that stays item W3.

## Problem

The TV jumps to an unrelated photo whenever the set of photos in the
slideshow changes. The photo it shows is worked out from a running
count of how many times it has advanced, divided by how many photos
there are, so any change in that number, or in their order, lands the
count on a different photo (design §1). It happens when:

1. a photo is approved, or put back in the slideshow;
2. any photo is taken off the TV, rejected or deleted, even one that
   was nowhere near the screen;
3. the screen's background refresh brings the list back in a
   different order, which happens after most live arrivals.

So the screen cuts mid-photo to something unrelated, then carries on
from there. At the course, with uploads and approvals arriving all
session in front of 50-80 people, the room will see it constantly. It
also makes the dry run harder to read: a jump and a stall look alike
from across a room.

What must **not** be lost in fixing it: today, when the photo on screen
is taken off the TV, the screen moves off it as soon as it learns. That
is the organizer's only remedy for a mistaken approval, because Approve
has no undo (Feature 010, the organizer's decision 4).

Feature 010 design §6 recorded this defect and left it out of scope.
This feature is where it goes.

## Terms

- **The screen** — any open slideshow: the TV in the room, or a
  viewer's phone using the guest page's link (Feature 001 US-3).
- **Playing order** — the order the screen walks through the photos:
  oldest upload first, as today (Feature 001 design §6, Feature 004
  US-15). Photos uploaded at the same instant keep one fixed order
  between them.
- **A pass** — one walk through every photo in the slideshow, in
  playing order.
- **Display time** — how long each photo stays up: the event's
  slideshow interval (default 5 seconds).
- **Leaves the slideshow** — taken off the TV ("Remove from
  slideshow"), rejected, or deleted.
- **Joins the slideshow** — approved, or put back with "Add back to
  slideshow".
- **Provisional default** — a choice the planner made that changes what
  the room sees beyond "the screen no longer jumps". Each is listed in
  design §10 with the main alternative, for the organizer to confirm.
  **A criterion that rests on one names it in brackets**, e.g. *(P1)*.
  Task T0.1 records the answers; a criterion whose default is
  overturned is rewritten before code is built against it.

## User Stories

### US-50: The photo on screen stays put while the collection changes

As someone in the room, I want each photo to stay up for its full time
and then give way to the next one, whatever is being approved or
removed behind the scenes.

- WHILE a photo is on screen and remains in the slideshow, WHEN any
  other photo joins or leaves the slideshow, THE SYSTEM SHALL keep the
  photo on screen until its display time ends.
- WHEN the screen refreshes its list of photos in the background, THE
  SYSTEM SHALL NOT change the photo on screen, unless that photo has
  left the slideshow (US-51).
- WHILE a photo is on screen and remains in the slideshow, THE SYSTEM
  SHALL neither restart nor shorten its display time because the
  collection changed.
- WHEN a photo's display time ends, THE SYSTEM SHALL show the photo
  that follows it in playing order, as the collection stands at that
  moment, and SHALL show the first photo after the last.
- WHILE exactly one photo is in the slideshow, THE SYSTEM SHALL keep
  showing it without flicker.
- WHEN the screen is opened or reloaded, THE SYSTEM SHALL begin with the
  first photo in playing order, as it does today. *(Unchanged. Where a
  screen starts is Feature 008 W3's, not this feature's.)*
- WHILE uploads are closed, stopped, the event is full, or moderation
  is off, THE SYSTEM SHALL advance and hold photos exactly as above.
  This feature SHALL NOT change when the join QR is shown (Feature 005,
  Feature 007 US-22, US-23).

### US-51: A photo taken off the TV leaves the screen at once

As an organizer who has just approved the wrong photo, I want taking it
off the TV to take it off the screen straight away, and never have it
come back by itself.

- WHEN the screen learns that the photo on it has left the slideshow,
  THE SYSTEM SHALL replace it at once, without a transition, with the
  photo that would have followed it in playing order.
- WHEN a photo replaces one that has left the slideshow, THE SYSTEM
  SHALL show it for at least one full display time.
- WHEN the last photo leaves the slideshow, THE SYSTEM SHALL show the
  waiting state at once.
- THE SYSTEM SHALL let every screen learn that a photo has left the
  slideshow within one background refresh of the change: 30 seconds,
  plus the time the screen's request takes to be answered. *(The bound
  today's refresh already gives; restated because this feature must
  not lengthen it.)*
- WHILE a screen is running in the owner's signed-in browser, WHEN a
  photo is taken off the TV or rejected, THE SYSTEM SHALL let that
  screen learn of it as soon as the live update arrives. *(P2. Design
  §4b says why this differs by screen; it is inferred from the
  provider's documentation ~~and not yet observed~~.)* *Observed
  2026-12-06 (tasks T4.3): within a second or two on the signed-in
  TV, and at the next refresh on a signed-out screen.*
- WHEN a photo has left the slideshow, THE SYSTEM SHALL NOT show it
  again on that screen unless it joins the slideshow again. In
  particular, a background refresh that was already under way when the
  screen learned of the removal SHALL NOT bring it back.

### US-52: When a newly approved photo first appears

As a guest who has just uploaded a photo, I want to know it will come
up, and as an organizer I want a chance to pull a mistaken approval
before the room sees it. Feature 008 US-28 requires the bound to be
stated; this is the statement.

- WHEN a photo joins the slideshow while a screen is running, THE
  SYSTEM SHALL add it to that screen's rotation at its place in playing
  order, and SHALL show it when the rotation reaches that place: within
  one pass. *(P1)* At the default 5 seconds a pass is about 38 minutes
  at 450 photos and about 92 minutes at the event's limit of 1,100
  (Feature 008 §15i Q5). It is shorter wherever the organizer removes
  older photos from the slideshow, as day-3 curation does (Feature 008
  §7).
- WHEN a photo joins the slideshow while the screen is showing the
  waiting state, THE SYSTEM SHALL show it at once.
- THE SYSTEM SHALL NOT, because a photo joined the slideshow, show any
  photo more than once per pass. *(The trade Feature 008 US-28 asks to
  have stated: nothing new is pushed ahead of the rotation, so nothing
  old is shown less.)* *(P1)*

### US-53: The behaviour is checked automatically

As the organizer, I asked for verification to be automated rather than
done by hand (Feature 009 tasks.md, Phase 1 status).

- THE PROJECT SHALL have automated tests, run without anyone signing in
  and without contacting the live project, that check every criterion
  of US-50 to US-52 that does not depend on the provider's live updates
  or on timing in a real browser.
- THE TESTS SHALL include a check that no change to the collection,
  other than the photo on screen leaving it, ever changes the photo on
  screen.
- THE PROJECT SHALL check once on the live project, after deploying,
  that a photo taken off the TV leaves the TV at once, and record how
  long a signed-out screen took. *(P3; that criterion rests on the
  provider's behaviour, which no local test can see.)*

## Out of scope (this feature)

- **Where a screen starts, and how long its loop is.** Every screen
  still starts at the oldest photo, so US-28's first criterion ("recent
  activity within a few minutes" of opening) stays unmet. That is
  Feature 008 W3, with day-3 curation as S1's substitute (Feature 008
  §7).
- **Fades or any other transition** (design §4a).
- **Faster removal on signed-out screens** than the 30-second refresh
  allows. It needs a new kind of live message from the database (design
  §13), and the TV in the room is the owner's signed-in screen.
- **Loading the next photo ahead of time**, or the blank moment between
  photos (Feature 006 T2.3/T2.4; Feature 008 W5).
- **What the screen shows for a deleted photo** in the up-to-30 seconds
  before it learns of the deletion (design §13).
- **The background refresh's cost** (Feature 008 K5). This feature
  constrains its shape (design §5c) and does not change it.
  *Specced 2026-12-05 as Feature 014*, built after this feature. It
  keeps every criterion here, and fixes a loss this feature would
  otherwise make visible: above 1,000 photos the refresh's list is cut
  short (Feature 014 §1b).
- **Knowing which photo the TV is showing at this moment** (Feature 010
  design §6).
  *Amended 2026-12-03:* Feature 012 (US-57) designs this. It is built
  after this feature's T2.2, as its own change. The owner's signed-in
  TV sends a report beside the rotation, and the report changes nothing
  that US-50 to US-53 require: what the screen shows, and when.
