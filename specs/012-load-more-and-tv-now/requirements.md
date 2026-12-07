# Feature 012: "Load More" Design Review: Top-Up, and What's on the TV Now

Builds on Features 004, 009, 010 and 011. Plan item **F008 C25**
(Feature 008 design §15f): **specced 2026-12-03 (deadline 2026-12-18),
live by 2027-01-15, and live before the in-person staff weekend,
whatever its date** (Feature 008 §15e, Q8).

It was scheduled as "the 'Load more' design review" after Feature 009's
first live run (Feature 009 tasks.md, Phase 1 notes). Feature 010 handed
it four items (Feature 010 design §9). The organizer's two decisions of
2026-12-03, below, set its shape.

## Problem

1. **A drained Needs review grid says nothing is waiting when photos
   are.** On the laptop, the Needs review section shows a page of
   waiting photos. When co-approvers on their phones decide every photo
   that page holds while more are still waiting, the section says
   "Nothing waiting on you." under a heading that still counts the
   waiting photos, and its "Load more" control disappears with the last
   card. Only reloading the page recovers it. With one reviewer this is
   rare. With several, it is the normal course of a busy session.
2. **A photo someone points at on the TV can be hard to find on a
   phone.** The phone's On the TV list shows the newest 18 photos in
   the slideshow (Feature 010 US-46). A photo that is on the TV now may
   be older than that, because the slideshow plays every photo in
   upload order. Today the only way to find it is a computer.
3. **Four of Feature 009's concurrency paths have never been checked
   where they are wired up.** Their logic is tested; how the screens
   use it is not, and a defect has already lived there once (Feature
   009 tasks.md, Phase 1, "Known gaps"). The organizer decided on
   2026-11-30 that automated tests, not a second manual run, close them.
4. **Three small phone follow-ups** from Feature 010's review (Feature
   010 tasks.md T5.5, items 2-4).

## The organizer's decisions (2026-12-03)

These were given as answers, and this feature treats them as decided.

1. **The drained grid: "Top up when it empties."** When the grid on
   the laptop has been emptied while photos are still waiting, the next
   page loads into it by itself. Nothing moves under the pointer,
   because the grid is already empty. A "Load more" control still
   shows whenever more photos are waiting, including when the grid
   holds none. *Rejected:* a button-only "Load the next N".
2. **Pulling a photo off the TV: "Show what's on the TV now."** The TV,
   meaning the owner's signed-in browser running the slideshow (Feature
   011 P2), reports the photo it is showing. The phone's On the TV
   section shows that photo at the top, with the same one-tap "take off
   TV" as the other photos. About 1-2 extra days of work, alongside the
   slideshow fix (Feature 011), were accepted for this. *Rejected:*
   "Show more" older photos on the phone (finding one among ~1,100 on a
   phone is slow), and keeping the newest 18 only.

*Added 2026-12-07:*

3. **The phone's TV list: "follow the TV's playing order."** Decided on
   2026-12-06, at the co-approver live check (Feature 009 T3.8, B4):
   "images are shown in reverse order on my phone from what the
   slideshow is displaying". The list shows the photos in the order the
   TV plays them. The planner settled the window and how the list fits
   the now row (design §4k, P15), with no further question.

Earlier decisions this feature carries out: **Feature 009, 2026-11-30**,
that its tasks T1.3, T1.6, T1.7 and T1.9 close through automated tests
written with this change; and **Feature 010's confirmed defaults**,
especially P9 (no Needs review list on phones) and P10 (one tap takes a
photo off the TV, and nothing moves under a finger).

Everything else here is a **provisional default** chosen by the planner,
listed in design §8 with the main alternative, for the organizer to
confirm. **A criterion that rests on one names it in brackets**, e.g.
*(P5)*. References from other specs say "Feature 012 P5", so these do
not clash with Feature 010's or Feature 011's. Task T0.1 records the
organizer's answers; a criterion whose default is overturned is
rewritten before code is built against it.

**Confirmed 2026-12-03 (T0.1): every default stands**, including
three slots (P5) and a live row (P6). No criterion was rewritten.

## Terms

- **The grid**: the Needs review section of the event page in the
  desktop layout (Feature 010 design §2: 1024 CSS pixels wide and up),
  where waiting photos are shown as cards with Approve, Reject and a
  selection box. Phones have no grid (Feature 010 US-45, P9).
- **Waiting photos**: photos awaiting review, as counted by the
  server. The count shown in the section's heading.
- **A page**: the next group of waiting photos, oldest first, the same
  size "Load more" fetches.
- **Top-up**: loading a page into the grid by itself, without the
  person asking.
- **The TV**: a slideshow running in the event owner's signed-in
  browser (Feature 011 P2). Other slideshows, such as a guest's phone
  using the guest page's link, are **screens** but not the TV.
- **The now row**: the strip at the top of the phone's On the TV
  section that shows what the TV is showing now (US-56).
- **Members**: the event's owner and its co-approvers (Feature 009).
- **Settle time**: how long a photo must have been in one place on
  screen before a tap on it is acted on.

## User Stories

### US-54: The grid refills itself when it empties

As a reviewer working on the laptop while others review on their
phones, I want the grid to keep showing me waiting photos, so that I
never see "nothing waiting" while photos are waiting, and never have to
reload the page to find them.

- WHEN the grid holds no photos and photos are waiting, THE SYSTEM SHALL
  load the next page into the grid by itself, oldest first, without the
  person asking.
- THE SYSTEM SHALL top up only a grid that holds no photos. WHILE the
  grid holds any photo, THE SYSTEM SHALL NOT add photos to it or
  reorder it, except by adding a page at the end when the person asks
  (US-55).
- WHEN photos arrive while the grid is empty because nothing was
  waiting, THE SYSTEM SHALL load them in the same way. *(P1)*
- WHILE the grid holds no photos and photos are waiting, or the number
  waiting is not yet known, THE SYSTEM SHALL NOT say that nothing is
  waiting. It SHALL say that the next photos are loading, or that they
  could not be loaded, and SHALL offer to try again. *(P4, the wording)*
- IF a top-up fails, THE SYSTEM SHALL say so, SHALL let the person try
  again in one click, and SHALL try again by itself the next time it
  learns how many photos are waiting.
- THE SYSTEM SHALL load each page once, however the person's click, a
  live update and the periodic check happen to coincide.
- WHEN a page is being loaded and the system learns that a photo in it
  has been decided, THE SYSTEM SHALL NOT show that photo as waiting
  when the page arrives.
- WHEN the grid is topped up, THE SYSTEM SHALL show the new photos
  unselected, and SHALL NOT act on Approve or Reject for them until
  they have been on screen for a short interval (the interval of
  Feature 010 US-43).
- WHEN the grid is topped up, THE SYSTEM SHALL keep its order and
  paging rules: oldest first, and no waiting photo skipped because
  others decided photos meanwhile (Feature 009 US-37).
- THE SYSTEM SHALL NOT top up in the phone layout, which has no grid.

### US-55: "Load more" is there whenever more are waiting

As a reviewer on the laptop, I want to see how many photos are waiting
and be able to load more of them, whatever the grid currently holds.

- WHILE the grid holds fewer photos than are waiting, THE SYSTEM SHALL
  show how many are waiting and offer to load more, including when the
  grid holds none.
- WHILE a page is being loaded, by top-up or by the person, THE SYSTEM
  SHALL show that it is loading and SHALL NOT start another load.
- IF a load the person asked for fails, THE SYSTEM SHALL say so and
  keep the offer to load more. *(It fails silently today.)*
- WHEN the person loads more, THE SYSTEM SHALL keep their current
  selection and SHALL add the page at the end of the grid, moving
  nothing already shown.

### US-56: What the TV is showing now, on a phone

As an organizer, or a co-approver, standing in the room with a phone,
when someone points at the TV I want the photo it is showing, or has
just shown, at the top of my phone, so that I can take it off in one
tap without hunting for it.

- WHILE the TV is running and reporting, THE SYSTEM SHALL show, at the
  top of the phone's On the TV section, the photo the TV is showing
  now, marked as such, and the two photos it showed just before.
  *(P5)*
- THE SYSTEM SHALL show these photos whether or not they are among the
  newest in the list below.
- WHEN the TV moves to another photo, THE SYSTEM SHALL update the now
  row as soon as the TV reports it. *(P6)*
- WHEN a person taps a photo in the now row that is still on the TV,
  THE SYSTEM SHALL take it off the TV with that one tap, exactly as a
  tap on the list below does (Feature 010 US-46): it SHALL NOT delete
  the photo or change whether it is approved, and SHALL refuse and
  report a photo someone else has already taken off.
- THE SYSTEM SHALL keep each photo in the same place in the now row for
  as long as the row shows it, and SHALL replace the oldest of the
  three when a new one arrives. *(P5)*
- THE SYSTEM SHALL fill the now row in the order the TV plays the
  photos, from the left. WHEN the TV moves on, THE SYSTEM SHALL move the
  mark showing the photo on the TV now one place to the right, wrapping
  to the left. *(P5, P15; added 2026-12-07, decision 3)*
- THE SYSTEM SHALL list the photos below the now row in the order the
  TV plays them, and SHALL say so. The list SHALL be the newest photos
  on the TV, the last ones in each pass. *(P15; added 2026-12-07,
  decision 3. This amends Feature 010 US-46's first criterion, "newest
  first".)*
- THE SYSTEM SHALL act on a tap on the now row only for the photo that
  was under the finger when it came down, and only if that photo had
  been in that place for the settle time (design §4g). A tap that does
  not qualify SHALL do nothing. *(P6)*
- THE SYSTEM SHALL keep the now row the same size and in the same
  place in every one of its states, so that nothing below it moves when
  the TV changes photo, stops reporting or starts again.
- WHEN a photo shown in the now row has already left the slideshow, by
  this person's tap or anyone else's action, THE SYSTEM SHALL mark it
  as off the TV in place and SHALL NOT offer to take it off. WHEN the
  same photo is also in the list below, THE SYSTEM SHALL show the same
  state in both.
  *Corrected 2026-12-07 (P17):* the last sentence now reads: WHEN the
  same photo is also in the list below and either marks it off the TV,
  THE SYSTEM SHALL mark it off in both. WHEN the row has marked a photo
  off the TV, THE SYSTEM SHALL keep it marked off in that place, even
  if it is put back, until another photo takes the place. A photo put
  back shows as on the TV again in the list when the list is refreshed,
  and in the row when the TV next shows it.
- WHILE the phone has not yet heard from the TV since the page opened,
  or since it last came back into view, THE SYSTEM SHALL say it is
  waiting for the TV. IF it hears nothing
  within a short time (design §4d), or the TV stops reporting, THE
  SYSTEM SHALL say that the TV isn't reporting, SHALL point to the list
  below, and SHALL NOT show any photo as being on the TV. *(P7)*
- WHEN the TV reports that it is showing nothing, THE SYSTEM SHALL say
  that nothing is on the TV.
- WHEN more than one TV is reporting, THE SYSTEM SHALL follow the one
  that has been reporting longest, and SHALL say that others are
  reporting. *(P8)*
- THE SYSTEM SHALL show the now row to members only: the owner, and
  co-approvers once Feature 009 admits them (Feature 010 US-47).
- THE SYSTEM SHALL show the now row in the phone layout only. The
  desktop layout is unchanged. *(P10)*

### US-57: The TV says what it is showing, and only the TV can

As an organizer relying on the now row to pull the right photo, I want
it to describe the TV in the room and nothing else.

- WHILE the slideshow runs in the event owner's signed-in browser, THE
  SYSTEM SHALL report which photo is on screen, and the two distinct
  photos shown before it, each time the photo on screen changes, and at
  least every 10 seconds while it does not. *(P9)*
- WHILE the slideshow runs anywhere else, signed out, in a guest's
  browser or in a co-approver's, THE SYSTEM SHALL NOT report, and SHALL
  NOT attempt to. *(P9)*
- WHILE the slideshow's page is hidden, for example in a background tab
  or a minimised window, THE SYSTEM SHALL NOT report. WHEN it becomes
  visible again, THE SYSTEM SHALL report at once. *(P16; added
  2026-12-07)*
- THE SYSTEM SHALL accept a report only from the event owner's signed-in
  session, and SHALL deliver it only to the event's members. A person
  holding only the public parts of the app, or signed in to another
  event, SHALL NOT be able to send a report that a member's phone
  shows, nor receive one.
- THE SYSTEM SHALL NOT keep any record of which photo was on the TV, or
  when.
- Reporting SHALL NOT change what the TV shows or when (Feature 011
  US-50 to US-52), and a failure to report SHALL NOT affect the
  slideshow in any way.

### US-58: Three follow-ups on the phone's On the TV list

From Feature 010 tasks.md T5.5, items 2-4.

- WHEN a refresh replaces the On the TV list, THE SYSTEM SHALL NOT act
  on a tap on the list until it has been on screen for the interval of
  Feature 010 US-43.
- WHEN the list loaded with no photos while the count of photos on the
  TV is above zero, THE SYSTEM SHALL NOT say that nothing is on the TV.
  It SHALL say to tap Refresh to see them.
- THE SYSTEM SHALL give the site header's sign-in link, shown when
  nobody is signed in, a touch target of at least 44 × 44 CSS pixels
  in the phone layout (Feature 010 US-48).

### US-59: Checked automatically

As the organizer, I asked for automation rather than manual test passes
(Feature 009 tasks.md, Phase 1 status), and decided on 2026-11-30 that
Feature 009's four untested paths close this way.

- THE PROJECT SHALL have automated checks that run without anyone
  signing in and without contacting the live project, and that drive
  the real screens in a browser, for:
  - a bulk decision on several photos when someone else has already
    decided some of them (Feature 009 US-36, third criterion; its task
    T1.3);
  - "Load more" never skipping a waiting photo because others decided
    photos meanwhile (Feature 009 US-37, first criterion; T1.6);
  - a review session never including photos that arrived after it
    began, and never ending early or skipping because others decided
    photos (US-37, second criterion; T1.7);
  - the end-of-session screen: the reviewer's own tally, that others
    may have decided some of the batch, whether photos have arrived
    since, and the way back through skipped photos (US-37, last
    criterion; T1.9);
  - every criterion of US-54 to US-58 that does not depend on the
    provider's live behaviour.
- THE CHECKS for behaviour that already exists SHALL be shown to fail
  against a deliberate breakage of that behaviour before they are
  accepted. THE CHECKS for new behaviour SHALL be written, and seen
  failing, before the behaviour is built.
- THE PROJECT SHALL check automatically, against a local database, who
  may send and who may receive the TV's report (US-57, third
  criterion).
- THE PROJECT SHALL check once on the live project, after deploying,
  that the now row follows the TV, that a photo taken off from it
  leaves the TV, and that a client that is not signed in can neither
  receive a report nor send one that a member's phone shows. *(P14;
  these rest on the provider's behaviour, which no local check can
  see.)*

## Out of scope (this feature)

- **"Show more" on the phone's On the TV list.** Rejected by the
  organizer's decision 2. The list stays the newest 18, and its note
  still says where the rest are (Feature 010 US-46). *(Since
  2026-12-07, in playing order: decision 3.)*
- **A Needs review list on phones.** Feature 010 P9, confirmed: phones
  review on the review screen. Nothing to page there.
- **Moving the Slideshow and Library sections' "Load more" to the same
  paging as Needs review** (Feature 009 T1.13). Deferred, with reasons,
  in design §6. *Taken by Feature 013 (US-64), 2026-12-05.*
- **Cards moving in the grid when a photo in the middle of it is
  decided elsewhere.** Today the cards after it close the gap. It is
  the same hazard the organizer's decision 1 avoids, but it is not what
  the decision covered (design §11).
  *Amended 2026-12-05 (Feature 013 US-61):* the cards still close the
  gap, but a click within 400 ms of it no longer acts, which also
  covers the person's own double click on Approve.
- **The desktop layout's slideshow section.** It keeps playing order
  and gains no now row (P10).
- **Which photo a guest's screen is showing.** Only the TV reports.
- **Select-all and a larger review page** (Feature 008 K4), **the
  bounded slideshow refresh** (K5) and **preloading in review** (K6).
  *Specced 2026-12-05 as Features 013, 014 and 015.*
- **Undo** (Feature 010, the organizer's decision 4).
