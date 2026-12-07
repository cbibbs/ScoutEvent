# Feature 010: Phone Layout for Review and the Event Page

Builds on Features 004 and 009. This is plan item **F008 C24** (Feature
008 design §15f): **specced by 2026-12-18, fixes live by 2027-01-15, and
live before the in-person staff weekend, whatever its date** (Feature
008 §15e, Q8). It runs before C25, the "Load more" design review, which
is out of scope here except where this document says otherwise.

## Problem

In Feature 009's first live test (2026-11-30, Feature 009 tasks.md,
"Live run 1") the organizer reviewed photographs on a phone and found
the review screen hard to navigate, the way back to the event page
above all. From here on, the people moderating will mostly hold
phones: co-approvers (Feature 009 Phases 3-5) review on their own
phones, staff test on personal phones at the dry run (Feature 008
§12c), and the organizer works from a phone while a laptop runs the TV.

What a phone gets today, in the user's terms (design §1 has the code):

1. **The review screen is built for a wide screen.** Its top line is
   wider than any phone, so the page scrolls sideways and the way out
   is squeezed into a small text link. The three decision buttons sit
   in one row wider than a phone, and with the site's own header
   stacked above, Approve can be off the screen in either direction.
   Keyboard hints are shown on a touch screen.
2. **The event page puts setup first.** Stop uploads, the share links,
   and the whole settings form all come before the photographs. The
   two things the organizer needs mid-session are at the bottom.
3. **The phone's view of the slideshow shows the six oldest photos on
   the TV.** The one the organizer needs to pull is usually among the
   newest.

One decision raises the stakes on all three. **A mis-tapped Approve has
no undo** (the organizer's decision 4, below). The only remedy is to
take the photo off the TV, so that has to be fast and easy to find on a
phone. The screen should also make the mis-tap less likely.

## The organizer's decisions (2026-11-30)

These were given as answers, and this feature treats them as decided.

1. **What was wrong with going back from review:** it was "hard to
   find", "hard to tap", and "the page scrolled sideways". Not chosen:
   "went somewhere unhelpful", so the destination stays the event page.
2. **One tap away on a phone during a session:** reviewing waiting
   photos, and pulling a photo off the TV. *Not* one tap: stopping or
   resuming uploads, and showing the guest QR or link. Those must stay
   reachable but need not be at the top. Context: the laptop runs the
   TV slideshow; the phone is in the organizer's hand.
3. **Page order on a phone: "Review first".** Needs review and its big
   Review button at the top, then the slideshow ("On the TV now", tap
   to remove), then upload status with its Stop button as a visible
   row, then "Share with guests" and "Settings" collapsed at the
   bottom. Settings is rarely changed mid-session.
4. **No undo for a mis-tapped Approve.** A mistake is fixed by removing
   the photo from the slideshow.

Everything else in this feature is a **provisional default** chosen by
the planner, listed in design §8 with what was rejected, for the
organizer to confirm or overturn. **A criterion that rests on one names
it in brackets**, e.g. *(P4)*. Task T0.1 records the organizer's
answers; a criterion whose default is overturned is rewritten before
any code is built against it.

## Terms

- **Phone layout** — what a screen shows when it is too narrow for its
  full desktop layout. Design §2 sets the boundary. Tablets held upright
  and landscape phones get it too, as Feature 004 US-16 already decided
  for the event page.
- **Event page** — Manage Event, `/dashboard/<event>`. Older specs and
  the current screen call it "the grid".
- **Review screen** — "Review one at a time" (Feature 004 US-14).
- **On the TV** — the photos currently in the event's slideshow.
- **Touch target** — the area of the screen that responds to a tap on a
  control.
- **Owner, co-approver, reviewer** — as defined in Feature 009.

## User Stories

### US-41: Leaving review on a phone is easy to find and to hit

As a reviewer holding a phone, I want an obvious way out of review that
I hit first time, so that leaving never means hunting or scrolling.

- WHILE the review screen is shown in the phone layout, THE SYSTEM
  SHALL show a control for leaving review, labelled in words, at the
  top-left of the screen, visible without scrolling. *(P1)*
- THE SYSTEM SHALL make that control respond to a tap anywhere in an
  area at least 44 × 44 CSS pixels.
- THE SYSTEM SHALL NOT let the review screen scroll sideways at any
  screen width of 360 CSS pixels or more, in any of its states:
  deciding, a notice shown, a photo loading, a photo that failed to
  load, the end of the batch, nothing to review, and a page that could
  not be loaded.
- WHEN the reviewer leaves review, THE SYSTEM SHALL take them to the
  event page. Every decision already made stands, and photos they
  skipped stay waiting. *(Unchanged from Feature 004 US-14; restated
  because the control changes.)*
- THE SYSTEM SHALL NOT show the site's header (the home link, the
  dashboard link and Sign out) on the review screen, at any width.
  *(P2)*

### US-42: Deciding on a phone

As a reviewer working through a batch on a phone, I want the decision
buttons where my thumb is and the photograph as large as the screen
allows.

- WHILE a photo is awaiting a decision on the review screen in the
  phone layout, THE SYSTEM SHALL show Approve, Reject and Skip together
  along the bottom of the screen, fully visible without scrolling,
  upright or sideways, each with a touch target of at least 44 × 44 CSS
  pixels. *(P4)*
- THE SYSTEM SHALL keep those three controls in the same place from one
  photo to the next, and SHALL NOT move them when a notice appears or
  is dismissed.
- THE SYSTEM SHALL NOT place Approve and Reject next to each other.
  Skip sits between them, so a slip from either lands on the one
  control that changes nothing. The order SHALL be the same at every
  screen width. *(P4)*
- THE SYSTEM SHALL show the whole photo, uncropped, as large as the
  space between the top of the screen and the decision buttons allows.
- THE SYSTEM SHALL NOT show keyboard shortcut hints in the phone layout
  or on a device whose main pointer is touch. The shortcuts SHALL keep
  working wherever a keyboard is present.
- THE SYSTEM SHALL NOT approve, reject, skip or leave review in
  response to a swipe. Every decision is a tap on a labelled control.
  *(P6)*
- WHEN the end-of-batch screen reports that new photos have arrived
  since the session began, THE SYSTEM SHALL offer to review them in one
  tap, starting a new session exactly as leaving and reopening review
  would (Feature 009 US-37). WHEN the review screen opens with nothing
  to review, THE SYSTEM SHALL offer to check again in one tap. *(P13)*

### US-43: A decision is only taken on a photo the reviewer has seen

As an organizer who cannot undo an Approve, I want the screen to refuse
a decision on a photo I have not actually seen, so that a double tap or
a slow connection cannot put an unseen photo on the TV. *(P5, every
criterion below.)*

- WHILE the photo on the review screen has not finished loading, THE
  SYSTEM SHALL NOT accept Approve or Reject for it, SHALL show that it
  is loading, and SHALL accept Skip.
- WHEN a photo appears on the review screen, THE SYSTEM SHALL NOT
  accept Approve or Reject for it until it has been on screen for a
  short interval (design §3g), so that a repeated tap meant for the
  previous photo cannot decide this one.
- IF a photo cannot be loaded, THE SYSTEM SHALL say so, SHALL NOT
  accept Approve or Reject for it, and SHALL offer Skip, which leaves it
  waiting for someone who can see it.
- THE SYSTEM SHALL apply these rules at every screen width, and to the
  keyboard shortcuts as well as to the buttons.

### US-44: Progress on a phone keeps its meaning

As one of several reviewers, I want the two progress figures Feature
009 gave me to survive on a small screen, without being confused for
each other.

- WHILE the review screen is shown in the phone layout, THE SYSTEM
  SHALL show both figures Feature 009 US-37 requires, each labelled:
  how many of this session's batch are still waiting, which is shared
  and kept current; and how many photos this reviewer has decided in
  this session, labelled as theirs.
- THE SYSTEM SHALL make the progress indicator track the first of
  those figures (Feature 009 design §7c), and SHALL size it to the
  screen rather than to a fixed width.
- THE SYSTEM SHALL show the reviewer's approved, rejected and skipped
  breakdown on the end-of-batch screen at every width. In the phone
  layout it SHALL NOT be required during review. *(P3)*

### US-45: The event page on a phone starts with the live jobs

As an organizer standing in the room with a phone while a laptop runs
the TV, I want reviewing what is waiting and pulling a photo off the TV
at the top, and the setup tools out of the way.

- WHEN the event page is opened in the phone layout, THE SYSTEM SHALL
  present, from top to bottom:
  1. the event's name and date;
  2. **Needs review**: how many photos are waiting, and a prominent way
     into the review screen;
  3. **On the TV**: the photos in the slideshow (US-46);
  4. the upload state and how full the event is, with Stop/Resume
     uploads for the owner, as a visible row;
  5. the library summary (Feature 004 US-16) *(P8)*;
  6. "Share with guests", then the reviewer-link panel where Feature
     009 provides one, then "Settings", each collapsed.
- WHILE any photo is waiting for review, THE SYSTEM SHALL show the way
  into the review screen, however many waiting photos the page has
  loaded and however many others have decided since it loaded.
- THE SYSTEM SHALL reach the review screen from the event page in one
  tap, and SHALL take a photo off the TV in one tap (US-46).
- THE SYSTEM SHALL show the collapsed panels closed each time the page
  opens, open any of them in one tap, and show the same contents when
  open as on a larger screen.
- THE SYSTEM SHALL show the upload state, and for the owner Stop/Resume
  uploads, without anything having to be expanded.
- In the phone layout, THE SYSTEM SHALL offer decisions on waiting
  photos only through the review screen, where each photo is shown
  whole (US-42, US-43). **This amends Feature 004 US-16**, which put
  inline Approve and Reject on phone-sized previews. *Provisional:
  design §8, P9.*
- In the phone layout, THE SYSTEM SHALL show each count once, kept
  current, rather than repeating near the top a figure fixed when the
  page loaded. *(P14, the planner's call.)*
- In the phone layout, THE SYSTEM SHALL carry the note that the full
  library tools need a larger screen in the library section, and SHALL
  NOT show it as a separate banner at the top of the page. **This
  amends Feature 004 US-16**, third criterion. *Provisional: design §8,
  P11.*
- THE SYSTEM SHALL give every control on the event page in the phone
  layout a touch target of at least 44 × 44 CSS pixels, and SHALL NOT
  let the page scroll sideways at any width of 360 CSS pixels or more.
- WHEN the event page is opened on a screen wide enough for its desktop
  layout, THE SYSTEM SHALL present it as it does today.

### US-46: Taking a photo off the TV from a phone

As an organizer who has just seen something on the TV that should not
be there, possibly because of my own mis-tapped Approve, I want to find
it and pull it from my phone in seconds. *(P10, every criterion
below.)*

- THE SYSTEM SHALL list the photos on the TV in the phone layout newest
  first, and SHALL say so. **This amends Feature 004 US-15**, whose
  "same order the slideshow itself plays them" now applies to the
  desktop layout only.
- WHEN a person taps a photo in that list, THE SYSTEM SHALL take it off
  the TV with that one tap. It SHALL NOT delete the photo or change
  whether it is approved; the photo stays in the library (Feature 004
  US-15, last criterion, unchanged).
- WHEN a photo in that list leaves the TV, whoever removed it, THE
  SYSTEM SHALL mark it in place as off the TV and SHALL NOT move the
  other photos in the list until the list is refreshed, so that a
  second tap can never land on a different photo.
- THE SYSTEM SHALL let the person refresh the list in one tap, and
  SHALL refresh it when the page comes back into view after being
  hidden, for example when the phone is unlocked or the browser is
  brought back from another app.
- WHILE the list is being refreshed, THE SYSTEM SHALL NOT act on taps on
  it.
- THE SYSTEM SHALL show how many photos are on the TV in total. WHEN
  the list does not show all of them, THE SYSTEM SHALL say so and say
  where the rest can be reached.
- THE SYSTEM SHALL give each photo in the list a touch target of at
  least 44 × 44 CSS pixels.

  *Accepted consequence, stated rather than discovered:* a photo taken
  off the TV by mistake from a phone can be put back only from a
  computer, because the library is read-only on phones (Feature 004
  US-16). That is the safe direction: the mistake keeps a photo off the
  screen rather than putting one on it. No undo is offered (decision
  4).

  **Amended by Feature 012 (US-56 to US-58), 2026-12-03, from the
  organizer's decision that day ("show what's on the TV now").**
  - **A new row at the top of the section.** It shows the photo the TV
    is showing now and the two before it, reported by the owner's
    signed-in TV, each taken off with the same one tap. The criteria
    above still hold for the list below it, which stays the newest 18.
  - **"Show more" was rejected** by the organizer, so "where the rest
    can be reached" stays a computer.
  - **Two criteria above are tightened by Feature 012 US-58:**
    - after a refresh replaces the list, a tap acts only once the list
      has been on screen briefly (the interval of US-43);
    - an empty list never says nothing is on the TV while the count
      says otherwise.

  **Amended by Feature 012 (US-56; design §4k, P15), 2026-12-07, from
  the organizer's decision of 2026-12-06 ("follow the TV's playing
  order").** The first criterion now reads: THE SYSTEM SHALL list the
  photos on the TV in the phone layout **in the order the TV plays
  them**, and SHALL say so. The list is still the newest 18, so the
  newest photo is now last. "This amends Feature 004 US-15" no longer
  holds: the phone's list is in playing order too, but it shows only
  the newest photos, where US-15's section shows them all.

### US-47: Co-approvers inherit the phone layout

As an owner handing staff a reviewer link, I want their phones to show
the same layout as mine, minus what they are not allowed to do, so that
Feature 009 does not need a second phone design.

- WHEN a co-approver opens the event page in the phone layout, THE
  SYSTEM SHALL use US-45's order, omitting what Feature 009 US-34
  withholds: Stop/Resume uploads, Settings, and the reviewer-link
  panel. The upload state and how full the event is SHALL stay, read
  only, in the same place. The guest links SHALL stay, collapsed
  (Feature 009 design §5).
- THE SYSTEM SHALL show a co-approver the same review screen as the
  owner. Nothing on the review screen depends on the reviewer's role.
- WHEN a person opens an approver link on a phone (Feature 009 US-33),
  THE SYSTEM SHALL meet the standard of US-41 and US-45: no sideways
  scrolling at 360 CSS pixels and up, and touch targets of at least
  44 × 44 CSS pixels.

### US-48: Signing out is not one slip away

As an owner whose only way back in is a sign-in email limited to two an
hour that can fail without telling anyone (`specs/PROJECT.md`, free-tier
limits), I do not want a stray tap to sign me out in the middle of a
session. *Provisional: design §8, P12.*

- WHEN someone chooses Sign out, THE SYSTEM SHALL ask them to confirm,
  saying what getting back in will take, and SHALL sign them out only if
  they confirm.
- WHEN the session belongs to a co-approver, THE SYSTEM SHALL say in
  that confirmation that leaving gives up their place (Feature 009
  design §5b).
- THE SYSTEM SHALL give the site header's controls in the phone layout
  a touch target of at least 44 × 44 CSS pixels.

### US-49: The phone layout is checked automatically

As the organizer, I do not want to spend a manual test pass on every
layout change. I asked for automation (Feature 009 tasks.md, Phase 1
status). *(P15)*

- THE PROJECT SHALL have a check that runs without anyone signing in and
  verifies, for the review screen and the event page, at screen widths
  of 360 and 390 CSS pixels and on a short landscape screen:
  - that nothing scrolls sideways;
  - that the leave-review control, the decision buttons, the way into
    review, each photo in the On the TV list and Stop/Resume have touch
    targets of at least 44 × 44 CSS pixels;
  - that the decision buttons and the leave-review control are fully on
    screen without scrolling;
  - that the event page's sections appear in US-45's order;
  - that the desktop layout's order is unchanged at desktop width.
- THE CHECK SHALL use made-up data and made-up images that contain no
  photographs of people, and SHALL NOT contact the live project.
- THE CHECK's test pages SHALL NOT exist in what is deployed.
- THE CHECK SHALL let later work (C25, Feature 009 Phases 3-5) add its
  own cases without rebuilding it.

## Out of scope (this feature)

- **"Load more" on phones (C25).** That includes how many waiting
  photos the event page lists anywhere a list exists, and how a phone
  reaches photos on the TV beyond the newest it shows. US-46 only
  requires the phone to say where the rest are. Design §9 hands both to
  C25.
  *Settled by C25 (Feature 012), 2026-12-03:* phones get no "Show more"
  (the organizer's decision), and no Needs review list (P9 stands).
  What a phone gains instead is the "On the TV now" row (Feature 012
  US-56).
- **The drained-grid gap** (Feature 009 tasks.md, Phase 1, "Known
  gaps"): a Needs review list emptied by other reviewers reads "Nothing
  waiting on you." while photos are pending. That is C25's. US-45's
  second criterion means it can no longer take away a phone's way into
  review, which is the one part of it this feature touches.
  *Designed in Feature 012 (US-54, US-55), 2026-12-03:* the desktop
  grid tops up when it empties.
- **Library management on phones.** Feature 004 US-16 keeps it
  read-only.
- **Undo** of any decision (decision 4).
- **Knowing which photo the TV is showing at this moment.** The TV does
  not report its position to anything (design §6).
  *Designed in Feature 012 (US-56, US-57), 2026-12-03:* the owner's
  signed-in TV reports it over a private channel, to members only.
- **Desktop layout changes**, except: the leave-review control's label
  and size, the decision buttons' order (US-42), the decision rule
  (US-43), the review screen losing the site header (US-41), and the
  sign-out confirmation (US-48).
- **Preloading the next photo** (Feature 008 K6). It is separate work,
  but it makes US-43's second criterion necessary rather than prudent
  (design §3g).
  *Designed in Feature 015 (US-71, US-72), 2026-12-05:* one photo
  ahead, and US-43 unchanged, its interval running from the moment a
  photo appears.
- Thumbnails (Feature 004 §5) and the slideshow's own playing order.
