# Feature 013: Select All, and a Larger Review Page

Builds on Features 004, 009, 010 and 012. Plan item **F008 K4**
(Feature 008 design §15f, "Comfortable"): **specced 2026-12-05** (the
plan said 12-04), **Phase A live by Fri 2027-01-15**, Phase B in the
gap between the sessions (by Fri 2027-02-26). At the **Fri 2027-01-08
capacity checkpoint** it is the **last** of K6, K5, K4 in the cut order
put to the organizer (Feature 008 §15g). Design §12 gives its cost and
what is lost if it is cut.

> **Phase B brought forward, 2026-12-10 (the organizer's decision).**
> Phase B (US-65) is built now, with T4.10 in the same push, not "in
> the gap" after the S1 review. It stays the owner's alone (P10). It
> deploys if its cold review passes, and only after Feature 012 T9.4
> has passed (tasks T6.5).

> **Follow-ups specced, 2026-12-11 (the organizer's decisions on tasks
> T6.6).** US-67 to US-69 come from the owner's check of Phase B. They
> are **specced, and the build awaits the organizer's agreement** to
> this text (tasks T6.6.1). Until they are built, the page behaves as
> US-60 to US-65 describe.

> **A further follow-up, agreed by the organizer 2026-12-11 (tasks
> T6.7).** US-74: the Library's search box says it searches the
> uploader's name, and every photo card in the three grids says who
> uploaded it, or "Guest". Specced 2026-12-11; not built. Until it is
> built, the search box reads "Search by name…" and a card with no
> uploader name shows no name at all.

It is grounded in Feature 008 §5b ("select all matching the current
filter, a larger review page size"), and it is what makes day-3
recency curation (Feature 008 §7) and bulk clean-up (§8c) practical.

## Problem

1. **Day-3 curation cannot be done in practice.** Feature 008 §7's
   substitute for a bounded slideshow at session 1 is operational: on
   day 3, take day 1's photos off the TV, so the loop stays short and a
   newly approved photo comes up sooner (Feature 011 US-52). That is
   about 200 photos. Today it means the Library's Select mode, one
   click per photo, 24 to a page. Nothing in the Library can even find
   "day 1's photos": its filters are status, slideshow membership, a
   name search and a sort.
2. **The review grid is too small to work at volume.** It shows 8
   waiting photos a page and selects one photo per click (Feature 008
   §5b). At ~750 photos an event that is ~94 rounds of
   select-and-approve, even with Feature 012's top-up.
3. **Clean-up at the end is one click per photo.** Deleting an event's
   ~1,800 photos at the retention date is 75 Library pages, by one
   person, because deletion is the owner's alone (Feature 008 §8c,
   Feature 009 §0a).
4. **A bigger grid makes two existing hazards worse.** Both are in
   today's code and in no spec (design §1d):
   - selecting the first photo makes the selection bar appear above
     the grid, which pushes every card down under the pointer;
   - when a card leaves the grid, the cards after it slide into its
     place. A click aimed at one card can land on the next, and a
     quick second click on Approve can approve the photo that slid
     under it. Approve has no undo (Feature 010, decision 4).
5. **The Slideshow and Library sections page by position**, so a photo
   can be missed when others leave meanwhile (Feature 009 T1.13,
   deferred to this item by Feature 012 §6).

## Terms

- **A grid**: one of the event page's three sections in the desktop
  layout (Feature 010 §2: 1024 CSS pixels and up): Needs review, the
  slideshow section, the Library. Phones have no grids (Feature 010
  P9), and the Library's tools are desktop-only (Feature 004 US-16).
- **Shown**: a photo in a grid whose image has loaded.
- **Matching**: every photo of this event that the Library's current
  filters select, on the server, whether or not it has been loaded
  onto the page.
- **Taking photos off the screen**: Remove from slideshow, Reject, and
  Delete. Each leaves the TV, and none puts a photo on it.
- **Putting photos on the screen**: Approve, and Add to slideshow.
  Restore is in neither group: it makes a photo approved again but does
  not put it on the TV.
- **Provisional default**: a choice the planner made, listed in design
  §11 with the main alternative. **A criterion that rests on one names
  it in brackets**, e.g. *(P1)*. Other specs cite them as "Feature 013
  P1". Rows marked "Confirm" go to the organizer (task T0.1); a
  criterion whose default is overturned is rewritten before code is
  built against it.

## User Stories

### US-60: Select every photo shown

As a reviewer at the laptop, I want to select the whole page in one
click and then untick the few I do not want, rather than ticking each
photo.

- WHEN the person chooses "Select all shown" in a grid, THE SYSTEM
  SHALL select every photo in that grid whose image has loaded. *(P4)*
- THE SYSTEM SHALL NOT select, by "Select all shown", a photo whose
  image has not loaded or failed to load, and SHALL say how many photos
  it left out for that reason. *(P4)*
- WHEN all shown photos are selected, THE SYSTEM SHALL let the person
  untick any of them and apply the section's existing bulk actions to
  the rest (Feature 004 US-13).
- THE SYSTEM SHALL show the selection control and the bulk actions in
  one row above the grid that keeps the same size and place whether or
  not anything is selected, so that starting, changing or clearing a
  selection moves nothing in the grid. *(P6)*

### US-61: A larger page, and a grid that does not move under a click

As a reviewer working through hundreds of photos at the laptop, I want
many photos to a page, without a click landing on a photo I did not aim
at.

- THE SYSTEM SHALL show up to 48 waiting photos a page in the Needs
  review grid, including each page it loads by itself (Feature 012
  US-54), and up to 48 photos a page in the Library. *(P3)*
- WHEN a photo leaves a grid, for whatever reason, THE SYSTEM SHALL
  NOT act on a click on any photo's buttons or selection box in that
  grid until the interval of Feature 010 US-43 (400 ms) has passed
  since it left. *(P6)*
- WHEN a grid's cards are replaced by a reload (US-63), THE SYSTEM
  SHALL NOT act on a click on any of them until the same interval has
  passed since they appeared. *(P7)*
- THE SYSTEM SHALL keep Feature 012's rules for the Needs review grid
  (US-54, US-55) unchanged apart from the page size.

### US-62: Find one day's photos

As the organizer on day 3, I want to find all of day 1's photos in one
step.

- WHEN the person views the Library, THE SYSTEM SHALL let them filter
  it by the day a photo was uploaded: "Any day", or one of the days
  from the event's earliest photo in the Library to its latest. *(P5)*
- THE SYSTEM SHALL decide which day a photo belongs to in the local
  time of the device in use. *(P5)*
- WHEN a new day's photos appear in the Library, THE SYSTEM SHALL offer
  that day the next time the person opens the list of days.
- THE SYSTEM SHALL apply the day filter to the Library's list, to its
  count, and to "all matching" (US-63) alike, together with the
  Library's other filters.

### US-63: Take every matching photo off the screen at once

As the organizer, I want to take every photo matching the Library's
filters off the TV, or reject them all, in one action, without paging
through them.

- WHILE every photo shown in the Library is selected and more photos
  match, THE SYSTEM SHALL offer to select all matching photos, saying
  how many match. *(P2: to the event's owner only)*
- WHILE all matching photos are selected, THE SYSTEM SHALL offer only
  the actions that take photos off the screen and that apply under the
  current filters: Remove from slideshow, Reject, and, for the owner,
  Delete once US-65 is built. *(P1)*
- THE SYSTEM SHALL NOT offer Approve, Restore or Add to slideshow for
  all matching photos. It SHALL say that putting photos on the TV is
  done by selecting them on the page. *(P1)*
- WHEN the person chooses an action for all matching photos, THE
  SYSTEM SHALL first ask them to confirm it, naming how many photos
  match, the filters in words, and what the action does. IF the person
  does not confirm, THE SYSTEM SHALL change nothing. *(P7)*
- WHEN the person confirms Remove from slideshow or Reject, THE SYSTEM
  SHALL apply it to every photo of this event, and no other event,
  that matches the filters and is in a state the action applies to at
  that moment. *(P9)*
- THE SYSTEM SHALL apply the same check of each photo's current state
  that every other decision carries (Feature 009 US-36), so that a
  photo someone else has already changed is not changed again.
- WHEN the action completes, THE SYSTEM SHALL report how many photos it
  changed, as counted by the server, and SHALL say so when that
  differs from the number the person confirmed. IF the action fails,
  THE SYSTEM SHALL say so and keep the selection, so that a retry is
  one click.
- WHEN the action completes, THE SYSTEM SHALL reload the Library and
  the slideshow section from their first page and refresh every count.
  *(P7)*
- WHEN any Library filter changes, THE SYSTEM SHALL clear a selection
  of all matching photos.
- A photo taken off the TV by an action on all matching photos SHALL
  leave every screen exactly as one taken off singly does (Feature 011
  US-51).
- THE SYSTEM SHALL match a name search literally, so that characters
  in it never stand for other characters. *(P11)*

### US-64: Loading more never skips a photo

As someone browsing the slideshow section or the Library while others
work, I want "Load more" to show every photo that belongs there.

- WHEN the person loads more in the slideshow section or the Library,
  THE SYSTEM SHALL NOT omit a photo that belongs there because other
  photos left the section meanwhile. *(P8)* This extends Feature 004
  US-12's third criterion, written for Needs review, to both sections.
- THE SYSTEM SHALL keep each section's order: the slideshow section in
  playing order (Feature 004 US-15); the Library newest or oldest
  first, as chosen.

### US-65: Delete every matching photo (Phase B)

As the owner at the retention date, I want to delete every photo of an
event, or every photo matching a filter, in one action. *(P10: built
now, decided by the organizer 2026-12-10; first planned for the gap.)*

"Every photo of an event" means every photo in the Library. Photos
still waiting for review are not in the Library, so the owner decides
them first (design §7b, B6).

*Amended 2026-12-10 (planner role, design §7). The changes: the count
is typed back (P13); a photo that stopped matching during the run is
left alone (B3); the TV is named in the confirmation (B5); a
co-approver and a guest are refused by the server, not only by the
page (B1); and the selection ends after a run (B8).*

- WHERE the person is the event's owner, WHILE all matching photos are
  selected, THE SYSTEM SHALL offer Delete, whatever the filters. THE
  SYSTEM SHALL NOT offer it to a co-approver (Feature 009 US-34).
- THE SYSTEM SHALL refuse every request that would delete a photo, its
  display copy, its original or its record, when it comes from anyone
  but the event's owner. This includes a co-approver, a session holding
  no place, another account, and a guest with no session, however the
  request is made (Feature 009 US-34, last clause).
- WHEN the owner chooses Delete for all matching photos, THE SYSTEM
  SHALL first read every matching photo. It SHALL then ask the owner to
  confirm, and the question SHALL:
  - name exactly how many photos were read;
  - name the filters in words;
  - say that the photos' original files go too, and that it cannot be
    undone;
  - say how many of them are on the TV now, when any are.
  *(P13)*
- THE SYSTEM SHALL NOT delete anything unless the owner types that
  number back. IF the owner cancels or types anything else, THE SYSTEM
  SHALL change nothing and keep the selection. *(P13)*
- WHEN the owner confirms, THE SYSTEM SHALL delete only photos that were
  counted in the confirmation and still match the filters when their
  turn comes. It SHALL NOT delete a photo that came to match after the
  read. It SHALL leave alone a photo that stopped matching or was
  deleted elsewhere since then, and SHALL report how many it left alone.
- THE SYSTEM SHALL delete each photo as a single deletion does: its
  original, then its display copy, then its record, each confirmed
  gone before the next (Feature 004 US-13, `PROJECT.md` "Where the
  data lives"), and SHALL report every photo it could not delete, with
  the reason.
- WHILE the deletion runs, THE SYSTEM SHALL show how far it has got.
  It SHALL NOT let any other action start in the Library, and SHALL
  ask before the page is closed or reloaded.
- WHEN the deletion ends, however it ends, THE SYSTEM SHALL end the
  selection of all matching photos, reload the Library and the
  slideshow section from their first page, and refresh every count.
- A deleted photo SHALL leave every screen as one deleted singly does.

### US-66: Checked automatically, and rehearsed once

As the organizer, I asked for automated checks rather than manual
passes (Feature 009 tasks.md, Phase 1 status).

- THE PROJECT SHALL have automated checks, run without anyone signing
  in and without contacting the live project, for every criterion of
  US-60 to US-65, and of US-67 to US-69 *(added 2026-12-11)* and US-74
  *(added 2026-12-11, T6.7)*, that does not depend on the provider's
  live behaviour.
- THE CHECKS for new behaviour SHALL be written, and seen failing,
  before the behaviour is built. A check of behaviour that already
  exists SHALL be seen failing against a deliberate breakage.
- THE PROJECT SHALL check automatically that an action on all matching
  photos never touches another event's photos.
- THE PROJECT SHALL check automatically, against the database's own
  policies, that a co-approver, a session holding no place, another
  account and a guest are refused each request that deleting all
  matching photos makes, and that the owner is not. *(Added
  2026-12-10.)*
- WHEN Phase B is live, THE PROJECT SHALL have the owner check it once,
  on test data, in about five minutes (tasks T6.5). *(Added
  2026-12-10.)*
- WHERE Phase A is live by the staff weekend, THE PROJECT SHALL have
  the owner rehearse day-3 curation once on the dry-run event, inside
  the dry run's existing check of the owner's controls (Feature 008
  §12c, D7). *(P12)*
- WHEN US-67 to US-69 are live, THE PROJECT SHALL have the owner look
  at them once, on test data, in about three minutes (tasks T6.6.6).
  *(Added 2026-12-11.)*
- WHEN US-74 is live, THE PROJECT SHALL have the owner look at it once,
  on test data, in about a minute (tasks T6.7.6). *(Added 2026-12-11.)*

### US-67: Always know what is selected, and how to stop selecting

*Added 2026-12-11 from the owner's check of 2026-12-10 (tasks T6.6,
item 1 and the bar half of item 2), on the organizer's decisions of
2026-12-11. Specced; the build awaits the organizer's agreement.*

As the owner at the laptop, I want the selection row to say which
section it belongs to and what is selected, and the control that stops
selecting to say that it ends the selection, so that I am never unsure
whether "every matching photo" is still armed.

- WHILE the person is selecting in the Library, THE SYSTEM SHALL label
  the control that stops selecting "Cancel selection".
- WHEN the person chooses "Cancel selection", THE SYSTEM SHALL end both
  the selection of photos on the page and the selection of all
  matching photos, and stop selecting.
- THE SYSTEM SHALL show in each selection row, in every state, a
  summary of what is selected: nothing; a number of photos, with how
  many were left out because they had not loaded; every matching
  photo, with how many; or, while a deletion runs, how far it has got.
  *(P16)*
- WHILE anything is selected, THE SYSTEM SHALL show "Clear" immediately
  after that summary. Clear ends the selection and leaves the person
  selecting.
- THE SYSTEM SHALL name, in each selection row, the section it belongs
  to. The Library's row SHALL say "Library". *(P16 for the other two
  sections.)*
- THE SYSTEM SHALL keep each selection row the size and place US-60
  requires in every one of these states, on one line, at every desktop
  width.

### US-68: One name for each thing

*Added 2026-12-11 (tasks T6.6, item 2), on the organizer's decision of
2026-12-11. Specced; the build awaits the organizer's agreement.*

As the owner, I want the section near the top and the Library's filter
not to share a name, so that I can tell which one I am using.

- THE SYSTEM SHALL label the Library's filter by slideshow membership
  in slideshow words: "Slideshow: Any", "Slideshow: In" and
  "Slideshow: Not in".
- THE SYSTEM SHALL keep "On the TV" as the name of the section that
  lists the photos in the slideshow, and SHALL keep the names of the
  actions "Take off TV" and "Put back on TV".
- WHEN a question or a result names the Library's filters in words,
  THE SYSTEM SHALL name this filter in the same slideshow words: "In
  the slideshow" or "Not in the slideshow". *(P16)*

### US-69: A large page deletion asks for the count too

*Added 2026-12-11 (tasks T6.6, item 3), on the organizer's decision of
2026-12-11. Specced; the build awaits the organizer's agreement.*

As the owner, I want deleting many photos selected on the page to be as
hard to do by a slip as deleting every matching photo, because once
every matching photo is on the page the two are the same deletion.

- WHEN the owner chooses Delete for at least 10 photos selected on the
  page, THE SYSTEM SHALL first ask, naming exactly how many photos will
  be deleted, saying that their original files go too and that it
  cannot be undone, and saying how many of them are on the TV now when
  any are. *(P15)*
- THE SYSTEM SHALL NOT delete anything unless the owner types that
  number back. IF the owner cancels, THE SYSTEM SHALL change nothing
  and keep the selection. IF the owner types anything else, THE SYSTEM
  SHALL change nothing, keep the selection, and say that nothing was
  deleted because the number did not match. *(P15)*
- WHEN the owner chooses Delete for fewer than 10 photos selected on
  the page, or for one photo on its card, THE SYSTEM SHALL ask a plain
  yes or no, as it does today. *(P15)*
- WHEN the owner confirms, THE SYSTEM SHALL delete those photos exactly
  as a page deletion does today (Feature 004 US-13).

### US-74: Who uploaded each photo, and what the search looks at

*Added 2026-12-11 (tasks T6.7); agreed by the organizer 2026-12-11.
Specced; not built.* Numbered 74 because US-70 to US-73 are taken by
Features 014 and 015.

The owner's note: "What does that search box even do? The images don't
have text." The search looks only at the name a guest may type when
uploading, and a photo uploaded without one shows nothing, so the box
looks pointless.

As the owner at the laptop, I want the Library's search box to say that
it searches the uploader's name, and every photo to show who uploaded
it, so that I can see what the search can find.

- THE SYSTEM SHALL label the Library's search box "Search by uploader
  name…", and SHALL give it the accessible name "Search by uploader
  name".
- THE SYSTEM SHALL show the whole label in the box at every desktop
  width, without cutting it off.
- THE SYSTEM SHALL show, on every photo card in Needs review, On the TV
  and the Library, the name its uploader gave, or the word "Guest" when
  none was given.
- THE SYSTEM SHALL show "Guest" in a style that tells it apart from a
  name an uploader gave, including an uploader who typed "Guest" as
  their name, and SHALL keep it as readable as a name. *(P17)*
- THE SYSTEM SHALL show the name or "Guest" on one line, shortening a
  name too long to fit, as it shortens a long name today.
- WHEN a question or result names the Library's filters in words, THE
  SYSTEM SHALL name the search as the uploader name: "Uploader name
  contains “…”".
- WHERE the phone's Library card describes the search, THE SYSTEM SHALL
  call it the uploader name search. *(P17)*
- THE SYSTEM SHALL keep the search matching only names that uploaders
  gave. A photo shown as "Guest" because no name was given SHALL NOT be
  found by searching for "Guest". *(P17)*

## Out of scope (this feature)

- **"Select all matching" in Needs review.** It would approve photos
  nobody has looked at, which is moderation off (Feature 008 §5b,
  §5d option D; `CONSTITUTION.md` principle 1). Needs review gets
  "Select all shown" only.
- **Putting all matching photos on the TV**, or restoring them (P1).
- **Thumbnails** (Feature 004 §5; Feature 008 W4). Lazy loading stays.
- **Marking a decided card in place** instead of closing the gap
  (Feature 012 §11). US-61's interval covers the click; the fuller fix
  stays for after the dry run.
- **Undo**, of anything (Feature 010, decision 4).
- **Recording why a photo was taken off the TV**, which would let a
  curation be undone safely in bulk (design §4b).
- **Bulk download** (Feature 008 W1).
- **Phones.** The Library's tools stay desktop-only (Feature 004
  US-16).
- **Making the page-level and all-matching Delete look different**,
  the other option raised in tasks T6.6 item 3. The organizer chose the
  typed count instead (US-69, 2026-12-11).
- **Renaming the "On the TV" section**, or the "Take off TV" and "Put
  back on TV" actions. Only the Library's filter is renamed (US-68).
- **"Guest" anywhere but the three grids' cards** (US-74, 2026-12-11):
  not on the TV's caption, which the room sees; not on the phone's
  one-at-a-time review; not on the phone's On the TV tiles or the
  phone's Library preview, which show no name today.
- **A search that finds photos with no uploader name** (US-74, P17).
  The search stays a search of names given.
