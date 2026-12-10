# Feature 015: The Review Screen Fetches the Next Photo Ahead

Builds on Features 004, 009 and 010. Plan item **F008 K6** (Feature
008 design §15f, "Comfortable"): **specced 2026-12-05** (the plan said
12-04), **live by Fri 2027-01-15**, before the 01-20 cutoff. At the
**Fri 2027-01-08 capacity checkpoint** it is **first** in the cut order
put to the organizer (Feature 008 §15g). Design §8 gives its cost and
what is lost if it is cut.
*History, noted 2026-12-10:* live on 2026-12-06. The 01-08 cut order
was withdrawn on 2026-12-07, with nothing left to cut (Feature 008
design §15e).

It is grounded in Feature 008 §5a, which puts a reviewer at about 3
seconds a photo when the image is already on screen and about 8 when
each step waits for a 0.4 MB image over venue wifi, because nothing
fetches the next photo ahead. *(Amended 2026-12-05: Feature 008 T2.1
measured the image at 0.19 MB on average and 0.42 MB at the p90, so a
typical wait may be about half that. The 3 s and 8 s are estimates
either way, and Feature 008 T4.1 measures them. Nothing here changes.)*

## Problem

1. **Every decision waits for the next photo.** The review screen
   (`Review one at a time`, Feature 004 US-14) asks for the next
   photo's image only once it is that photo's turn. On venue wifi the
   reviewer then looks at "Loading photo…" after every decision.
2. **Every tenth photo also waits for its record.** The screen fetches
   photos ten at a time and asks for the next ten only when it has none
   left, so after the tenth decision it waits for the list, then the
   image.
3. **Fetching ahead must not weaken the decision rule.** Approve has no
   undo (Feature 010, decision 4), and Approve and Reject act only on a
   photo that has loaded and been on screen briefly (Feature 010 US-43).
   Feature 010 §3g warned that preloading "turns every accidental
   double tap into an unseen approval" unless that rule holds, because
   a photo fetched ahead appears under the thumb the instant a decision
   lands.

## Terms

- **The review screen**: one-at-a-time review (Feature 004 US-14), the
  same for the owner and for co-approvers (Feature 009 §5, as amended
  by Feature 010).
- **The current photo**: the one on screen. **The next photo**: the
  one that will be shown if the reviewer decides or skips the current
  one now.
- **The batch**: the photos the screen has fetched and not yet shown,
  ten at a time (Feature 009 §7).
- **Fetching ahead**: asking for a photo's image, or the next batch,
  before it is needed, without showing anything.
- **Provisional default**: listed in design §7 with the main
  alternative. A criterion that rests on one names it, e.g. *(P1)*.
  Other specs cite them as "Feature 015 P1". All of this feature's are
  the planner's calls.

## User Stories

### US-71: The next photo is ready when the reviewer is

As a reviewer on my phone over venue wifi, I want the next photo
already loaded when I decide the current one.

- WHILE a photo is on the review screen and its image has loaded or
  failed to load, THE SYSTEM SHALL fetch the next photo's image in the
  background. *(P1)*
- THE SYSTEM SHALL NOT fetch the next photo's image before the current
  photo's image has loaded or failed, so that fetching ahead never
  slows the photo the reviewer is looking at. *(P1)*
- THE SYSTEM SHALL fetch at most one photo ahead of the one on screen.
  *(P1)*
- WHEN the reviewer approves, rejects or skips the current photo and
  the next photo was fetched ahead, THE SYSTEM SHALL show it without
  fetching it again. *(P2)*
- WHILE two or fewer of the batch's photos remain, **counting the
  current photo** (that is, from the ninth of ten), and more photos may
  follow, THE SYSTEM SHALL fetch the next batch in the background.
  *(P3)* *Clarified 2026-12-05 at the cold review:* "the batch" above
  is "fetched and not yet shown". Read literally, that made this the
  eighth of ten. Design §3, `PREFETCH_AT = 2` and the rows mean two
  held, current plus next.
- IF fetching the next batch in the background fails, THE SYSTEM SHALL
  NOT interrupt the reviewer. WHEN the batch runs out, THE SYSTEM SHALL
  try again, and only if that try fails SHALL it say that more photos
  could not be loaded (as today). *(P3)*
- THE SYSTEM SHALL keep every rule of the review session (Feature 009
  US-37): photos uploaded after the session began stay out of it, no
  waiting photo is skipped, and a photo someone else decides before it
  is shown is never shown.
- Fetching ahead SHALL NOT add anything to what the reviewer sees, and
  SHALL NOT move anything on the screen.

### US-72: Still seen before it is decided

As the organizer, I want fetching ahead to change nothing about the
rule that a photo must be seen before it is decided.

- THE SYSTEM SHALL measure the interval of Feature 010 US-43 (400 ms)
  from the moment a photo appears on the review screen, whether or not
  its image was fetched ahead. *(P4)*
- WHEN the reviewer taps Approve or Reject twice in quick succession,
  or presses its key twice, THE SYSTEM SHALL decide only the first
  photo, even though the next one appears at once. *(P4)*
- THE SYSTEM SHALL keep Skip available at all times, as today.

### US-73: Checked automatically

As the organizer, I asked for automated checks rather than manual
passes (Feature 009 tasks.md, Phase 1 status).

- THE PROJECT SHALL have automated checks, run without anyone signing
  in and without contacting the live project, for every criterion of
  US-71 and US-72, at phone and desktop widths.
- THE CHECKS for new behaviour SHALL be written, and seen failing,
  before the behaviour is built. THE PROJECT SHALL keep every existing
  check of the decision rule passing unchanged.
- THE PROJECT SHALL NOT need a live check by the organizer for this
  feature. The dry run's existing measurement of seconds per photo
  (Feature 008 §12c, D4) is where it first meets the venue's network.

## Out of scope (this feature)

- **Fetching ahead in the slideshow**, and the blank moment between
  slides (Feature 006 T2.3/T2.4; Feature 008 W5).
- **The event page's grids**, which load their images lazily (Feature
  004 §5) and are changed by Feature 013.
- **Thumbnails** (Feature 008 W4).
- **Fetching two or more photos ahead** (P1).
- **Any change to the decision rule** (P4; Feature 010 P5, confirmed).
