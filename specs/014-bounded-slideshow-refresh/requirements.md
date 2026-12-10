# Feature 014: A Bounded Slideshow Refresh

Builds on Features 001, 005, 008 and 011. Plan item **F008 K5**
(Feature 008 design §15f, "Comfortable"): **specced 2026-12-05** (the
plan said 12-04), **live by Fri 2027-01-15**, before the 01-20 cutoff.
**It is built after Feature 011** (the slideshow's rotation), which it
changes, and inherits Feature 011 design §5c: a signed-out screen must
still learn that a photo has left the slideshow. At the **Fri
2027-01-08 capacity checkpoint** it is second in the cut order put to
the organizer, after K6 (Feature 008 §15g). Design §10 gives its cost
and what is lost if it is cut.
*History, noted 2026-12-10:* live on 2026-12-05. The 01-08 cut order
was withdrawn on 2026-12-07, with nothing left to cut (Feature 008
design §15e).

## Problem

1. **Every screen re-reads every photo's details every 30 seconds.**
   The slideshow's background refresh fetches the full record of every
   photo in the slideshow, whether or not anything changed and whether
   or not anyone is looking (Feature 008 §2b-i). At the course's ~750
   photos an event that is ~220 KB a refresh before compression, about
   26 MB an hour for each open screen: the TV, and every guest phone
   with the slideshow open. On Pro the bytes cost nothing (§15j), but
   the venue's wifi carries them, alongside everyone's uploads.
2. **Above 1,000 photos, the newest silently go missing.** The service
   returns at most 1,000 rows to one request unless a project changes
   its setting (design §1b). The refresh and the screen's first load
   each ask once, so with more than 1,000 photos in the slideshow the
   newest beyond the 1,000th never reach a screen that is signed out,
   and on the signed-in TV each would appear when approved and vanish
   at the next refresh. The course plans for up to ~1,100 photos an
   event (Feature 008 §15i Q5).
3. **The refresh is how a signed-out screen learns of a removal.** A
   guest's phone is never told live that a photo was taken off the TV
   or rejected (Feature 011 §1c), so whatever makes the refresh cheaper
   must keep it able to say that a photo has gone (Feature 011 §5c).
4. **A refresh that never answers stops all later ones.** One refresh
   runs at a time (Feature 011 §4c). If a request hangs on a flaky
   network, no later refresh starts, and a signed-out screen stops
   learning of removals until it is reloaded.
5. **A screen nobody is looking at keeps refreshing**, and a phone
   brought back from the lock screen can show a photo removed while it
   was away until its next refresh, up to 30 seconds later.

## Terms

- **A screen**: any open slideshow (Feature 011, "Terms"). **The TV**
  is the one in the owner's signed-in browser (Feature 011 P2).
- **Membership**: which photos are in the slideshow, approved and not
  taken off.
- **A photo's details**: what a screen needs to show it (its image's
  address, its uploader's name, its time).
- **In view**: the screen's page is visible to someone: its tab is the
  one showing, and the device is not locked.
- **Provisional default**: listed in design §9 with the main
  alternative. A criterion that rests on one names it, e.g. *(P1)*.
  Other specs cite them as "Feature 014 P1". All of this feature's are
  the planner's calls: none changes what the room sees beyond the
  screens catching up sooner.

## User Stories

### US-67: The refresh carries membership, and details only for what is new

As someone running the TV over the venue's wifi while guests watch on
their phones, I want each screen's background refresh to carry little
more than which photos are in the slideshow.

- WHEN a screen refreshes in the background, THE SYSTEM SHALL learn
  the slideshow's membership without fetching the details of photos
  the screen already holds. *(P1)*
- WHEN the refresh finds photos in the slideshow that the screen does
  not hold, THE SYSTEM SHALL fetch the details of those photos only.
  *(P1)*
- WHILE a screen holds no photos, THE SYSTEM SHALL fetch every photo's
  details in its refresh, as it does when the screen opens. *(P5)*
- WHEN the refresh finds that a photo the screen holds is no longer in
  the slideshow, THE SYSTEM SHALL treat it as having left, exactly as
  Feature 011 US-51 requires, so that a removal still reaches every
  screen within one refresh: 30 seconds, plus the time the refresh
  takes, while the screen is in view.
- IF the details of new photos cannot be fetched, THE SYSTEM SHALL
  still apply every removal the refresh found, and SHALL add the new
  photos at a later refresh.
- THE SYSTEM SHALL keep every rule of Feature 011 US-50 to US-52: the
  photo on screen does not change because the collection changed, and
  a removed photo never comes back by itself.

### US-68: Every photo, however many

As the organizer, I want every photo in the slideshow on every screen,
at any number.

- THE SYSTEM SHALL include every photo in the slideshow, however many,
  when a screen opens and at every refresh. *(P2)* *Amended 2026-12-05
  (T5.2a, design §2c's box):* every photo is **listed** at every
  refresh, so removals always apply in full. The **details** of at most
  100 new photos are fetched per refresh, so a refresh stays inside the
  25 s abandon on a slow network. Every new photo therefore joins
  within ceil(missing ÷ 100) refreshes, and none is starved, because
  the missing list is worked out again each time.
- WHEN the service returns only part of a list to one request, THE
  SYSTEM SHALL ask for the rest. *(P2)*
- THE SYSTEM SHALL NOT treat a photo as having left the slideshow
  because a list came back short.
- IF a screen cannot tell whether it has the whole list, THE SYSTEM
  SHALL treat that refresh as failed and change nothing.

### US-69: A screen out of view, and a refresh that never answers

As the organizer, I want screens nobody is watching to stay quiet, and
every screen to catch up the moment someone looks at it.

- WHILE a screen is not in view, THE SYSTEM SHALL NOT make background
  refreshes. *(P3)*
- WHEN a screen comes back into view, THE SYSTEM SHALL refresh at once,
  so that a photo that left the slideshow meanwhile leaves the screen
  within the time that refresh takes. *(P3)*
- WHEN a screen comes back into view, THE SYSTEM SHALL bring the join
  QR's state up to date in the same refresh (Feature 005, Feature 007
  US-22 and US-23).
- IF a refresh has not been answered within 25 seconds, THE SYSTEM
  SHALL abandon it, change nothing because of it, and let the next
  refresh start on time. *(P4)*
- THE SYSTEM SHALL NOT change when the join QR is shown, or how often
  the screen advances (Feature 005 §2).

### US-70: Checked automatically

As the organizer, I asked for automated checks rather than manual
passes (Feature 009 tasks.md, Phase 1 status).

- THE PROJECT SHALL have automated checks, run without anyone signing
  in and without contacting the live project, for every criterion of
  US-67 to US-69 that does not depend on the provider's live
  behaviour, including a list cut short at 1,000 rows as the provider
  cuts it.
- THE TESTS SHALL extend Feature 011's check that no change to the
  collection, other than the photo on screen leaving it, ever changes
  the photo on screen, to the new way the refresh reports membership.
- THE CHECKS for new behaviour SHALL be written, and seen failing,
  before the behaviour is built.
- THE PROJECT SHALL observe once on the live project that a photo
  taken off the TV leaves a signed-out screen within about 30 seconds
  through the new refresh, inside a sitting that already exists.
  *(P6)*

## Out of scope (this feature)

- **Faster removal on signed-out screens** than the refresh allows
  (Feature 011 §13).
- **Where a screen starts, and a bounded working set** (Feature 008
  W3). This feature bounds what a refresh carries, not how many photos
  a screen plays.
- **Fetching a photo's details only when the rotation is about to
  reach it.** A larger change to the rotation (design §3c).
- **Preloading the next slide** (Feature 008 W5).
- **The event page's own refreshes.** Its 30-second poll reads counts
  only (Feature 004 §3).
- **Signed display-copy addresses** (Feature 008 W6). Design §8 says
  what this feature leaves for it.
