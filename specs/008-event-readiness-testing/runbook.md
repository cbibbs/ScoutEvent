# Run book — the Wood Badge course (DRAFT)

**Status: draft written 2026-12-11 for Feature 008 T6.4.** Not final: final by
**Wed 2027-01-20**, after the dry run's findings (T6.3) are folded in. Every
`[PLACEHOLDER]` is something only the organizer can supply; the list is in
"Open items" at the end. This file restates decisions from `design.md` §11-§15
and the Feature 009-015 hand-off notes. Where it disagrees with a design
section, the design section (and the organizer's latest decision) wins, and
this file is wrong.

**Staff hand-out (T6.8)** is a separate printed document, kept as a shareable
doc. This run book is the organizer's.

## 0. Who and when

| | |
|---|---|
| Owner (the only account; the only one who can delete, stop uploads, change settings) | Organizer, on site throughout both sessions (Q4) |
| Supabase account holder (gap checks) | [NAME — Pro: only the 01-04 wake check, T6.10] |
| Problem-report contact for staff | [NAME + CHANNEL] |
| Approvers (2-4) | [NAMES] |
| Course laptop | [MODEL / ID]. The same laptop for the dry run, S1 and S2 |

Sessions: **S1** Fri 2027-02-05 to Sun 02-07 (event 1; uploads close Mon 02-08
12:00). **S2** Fri 2027-03-05 to Sun 03-07 (event 2; uploads close Mon 03-08
12:00). Retention ends ~**2027-03-21**. Staff weekend (dry run): [DATE, Q8;
assumed 01-23/24].

## 1. Calendar (every date goes in a real calendar, not anyone's head)

| When | What | Task |
|---|---|---|
| Mon 01-04, before any push of the year | Is the project paused? Restore if so. Check the guest page and a slideshow. Record whether paused and how long a restore took. **Nobody pushes to `main` in 2027 until this is done.** | T6.10 |
| Wed 01-20 | Build cutoff. Budget closed after the pre-test; run book and hand-out final and printed | T6.4, T6.8 |
| Fri 01-22 | Upgrade to Pro (confirm proration, delete any second project, spend cap on, record all). Then raise originals budget to ~12 GB | T5.9 |
| Day before the staff weekend (assumed Fri 01-22) | Owner signs in on the course laptop (section 3) | T6.1 |
| Staff weekend (Q8) | Dry run (section 7). Findings in by Sunday evening | T6.2 |
| Fri 01-29 (E-7) | Wake check: guest page, slideshow, sign-in all serve | T6.5 |
| Thu 02-04 (E-1) | Section 2's "day before" list for event 1 | T6.6 |
| Fri 02-05 morning | Uploads open. Morning check (section 2) | T6.7 |
| Mon 02-08 12:00 | Event 1 uploads close on their own. Nothing to press | |
| Fri 02-26 (S2-7) | Wake check. Create event 2 (S2-7) | |
| Thu 03-04 (S2-1) | Day-before list for event 2; sign in again | |
| Mon 03-08 12:00 | Event 2 uploads close on their own | |
| By Sun 03-21 | Retrieve, verify, delete (section 8) | T7.1-T7.2 |
| Mon 03-22 | Close budget, wait, confirm empty, then downgrade | T7.3 |

## 2. Wake and event checklist (run once per session)

**E-7 days:** wake the project; the guest page, the slideshow and sign-in all
serve. Any API activity resets the idle clock, but never assume the project is
being used.

**E-1 day (Thu 02-04 for event 1; Thu 03-04 for event 2):**

1. Project still awake. Full pass on the real event: upload, approve, on
   screen, **and an original arriving that the owner can open**.
2. Owner signs in on the course laptop and **confirms the session persists**
   (section 3).
3. The event is configured exactly as it will run:
   - `photo_limit` about **1,100** (Q5). "1800" is retired;
   - moderation **on**;
   - upload window: event 1 from the morning of Fri 02-05 to **Mon 02-08
     12:00**; event 2 from the morning of Fri 03-05 to **Mon 03-08 12:00**;
   - quality setting on **Archive** (originals on);
   - slideshow interval [SECONDS];
   - uploads **not** stopped;
   - reviewer link created with places set to **staff + 2** (section 5).
4. Event 2 is created at S2-7 with its own window, limit, Archive mode and
   reviewer link; the course laptop opens event 2's slideshow at S2-1. Nothing
   is pressed at the end of S1. Event 1's reviewer link is withdrawn once its
   queue is empty.
5. Needs review, On the TV and the Library all read 0 on a fresh event.

**Morning of the session:** confirm the guest page and slideshow serve before
anyone arrives. Thirty seconds, and the last moment anything is fixable.

## 3. Sign-in (the owner is a single point of failure)

Magic-link email fails silently: the app says "link sent" and, for any address
not on the project's team, nothing ever arrives. The limit is **2 per hour**.
Reviewers never sign in (they use the approver link). So:

- **The owner signs in the day before** on the laptop that will drive the
  screen, and checks the session still holds. Repeat Thu 02-04 and Thu 03-04.
- Never request a link on the morning of a session.
- **"The owner does not receive their link"** is its own entry. There is no
  second account. Wait out the hourly limit; do not request repeatedly; this
  is why the day-before sign-in exists.
- Custom SMTP is **after the course** (organizer's decision, 2026-12-10).
- **Fallback for approvers (Q3), if Feature 009 is not live or fails on the
  day:** the owner's account signed in on one or two owner-controlled devices
  held by named staff [NAMES]. Each device needs its own link, **requested on
  that device and opened on that device**, at most two an hour, done the
  **afternoon before**. Those devices carry stop, delete and settings too, so
  they stay with trusted people, and **only the owner deletes or stops
  uploads**.

## 4. The course laptop and screen

- Power plugged in; sleep and screen-saver off; browser full screen on the
  slideshow.
- Open the slideshow with **"Open TV view"** in the **same signed-in browser**,
  never a private window or another browser. Signed in, a photo pulled from
  the TV leaves it at once; signed out, it can stay up to 30 s.
- **The TV's tab is the one showing in its window**, never a background tab or
  minimised: a hidden TV does not report.
- Signed-in slideshow on **one screen only**. A second signed-in screen makes
  the row say "1 of 2 screens".
- That signed-in slideshow is what makes phones show **"On the TV now"**.
- **"The TV isn't reporting"** on a phone means the TV is closed, asleep,
  offline, or opened signed out. Reopen it with "Open TV view" (the row
  returns); pull photos from the list below the row or from the laptop.

## 5. Approvers (Feature 009)

- Set reviewer places to **staff + 2** before the course.
- Hand out the approver link; replace it if needed (re-send, or raise places
  if full).
- Approvers take a place in their normal browser, **not a private window**
  (a private window costs a place).
- **Only the owner can delete photographs or stop uploads.** If the event
  fills up mid-course, raising `photo_limit` and clearing junk are owner
  actions.
- Each approver has **Exit review**, can take a photo off the TV, and sees
  "On the TV now".

## 6. During the course

- Monitoring line: [WHAT THE OWNER GLANCES AT AND HOW OFTEN — organizer to
  decide]. At minimum: Needs review count, "On the TV now" row, upload
  counts against `photo_limit`, originals meter.
- **Screen goes dark:** check the laptop (sleep, power), the tab (foreground,
  signed in), the network. Reopen with "Open TV view".
- **Uploads refused:** check `photo_limit`, the upload window, and whether
  Stop was pressed. Raising the limit and Resume are owner actions.
- **A reviewer cannot get in** (not "cannot sign in": reviewers never sign
  in): re-send the approver link; if places are full, raise the number.
- **The owner cannot sign in:** see section 3.
- **Day 3 curation** (Feature 013 Phase A and B live): filter to one day and
  "In slideshow: Yes", **Select all matching**, take them off and watch the TV
  cut through; put one page back with **Select all shown** and **Add to
  slideshow**. Use the Library's own selection bar and don't press Load more
  first [wording to be checked against the live UI]. Note any stall on the
  laptop while the TV cuts through.
- Originals: **never put files into `originals/{event}/` by hand**; the next
  deletion treats them as orphans (T3P.28). **Never turn on object versioning**
  on the `photos` or `originals` bucket (T3P.30).
- Free-plan per-event meter trigger: **not applicable on Pro** (design §11d).
  [Confirm after 01-22.]

## 7. Dry run (T6.2): the owner's sittings

The owner runs, besides the staff hand-out steps:

- **D6:** laptop + TV for a sustained period. Open the TV from the signed-in
  browser. Note any jump when photos are approved, how quickly a pulled photo
  leaves the TV, whether "On the TV now" showed the pointed-at photo, any
  "The TV isn't reporting", and whether Needs review ever said "Nothing waiting
  on you." while photos waited.
- **D7:** Stop then Resume with the TV in view (QR vanishes and returns without
  a reload); raise the limit; delete a junk photo and **confirm its original is
  gone**; rehearse day-3 curation (about three minutes; section 6).
- **D8:** the owner's session still holds on Sunday.
- **D4 (approvers):** the four concurrency steps (F009 T6.3) with at least 50
  pending photographs. Seconds per photo now include fetching ahead (F015);
  iPhone users note any "Loading photo…" between decisions.
- **D10 (after the weekend):** use Feature 013 Phase B first: (1) reject
  whatever is waiting with Select all shown in Needs review; (2) in the Library
  on "Any day": Select all shown, Select all N matching, Delete, type the
  count; (3) check the event's folder is empty in both buckets in the dashboard;
  (4) only then the no-code path for anything left, then delete the event.
  Anything left after step 2 goes to the planner.
- Use a **separate dry-run event**, configured as event 1 will be. Event 1 is a
  **new** event (T6.11), created after the dry run and before Mon 02-01; do not
  reuse "Wood Badge 2027".

## 8. Retention, deletion, downgrade

Order is load-bearing:

1. Retrieve and verify both events' photographs and originals (by Sun 03-14).
2. Close the originals budget **before** any deletion.
3. Delete photographs (objects **and** rows), then the event, in every store.
   **Owner only.** Verify bytes actually left; the dashboard folder delete is
   the fallback. Deleting the event first orphans its files forever.
4. Wait at least the signed-upload-URL lifetime measured in T6.9 (2 hours if
   unmeasured), then confirm `select count(*) from storage.objects where
   bucket_id = 'originals';` returns 0.
5. Downgrade only after storage reads under 1 GB; a downgrade is refused above
   the free limits.

## 9. Known problems and workarounds

[Filled after the dry run (T6.3). Anything not fixed in the one fix cycle goes
here with its workaround.]

## Open items (what the organizer must supply)

1. Announcement wording (also in the hand-out).
2. 2-4 approver names; the 2 testers' names.
3. Problem-report contact and channel.
4. Staff weekend date (Q8, ask Julie).
5. Slideshow interval; the monitoring routine for during the course.
6. Named holders for the fallback devices; the Supabase account holder.
7. Course laptop identity; the venue.
