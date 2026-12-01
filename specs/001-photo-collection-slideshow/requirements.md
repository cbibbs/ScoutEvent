# Feature 001: Event Photo Collection & Slideshow

## Summary

A tool (inspired by dropevent.com) that lets an event organizer collect
photos from event participants via a simple link/QR code, and display
those photos as a live slideshow on a screen at the event — built
entirely on free tiers of third-party services.

## Roles

- **Organizer** — creates and manages events. Has an account.
- **Guest** — attends the event, uploads photos. No account, no app
  install; uses their phone's browser.
- **Viewer** — whoever operates the display screen at the event (often
  the organizer). Views the public slideshow URL. No account required.

## User Stories

### US-1: Create an event

As an organizer, I want to create an event with a name and date, so that
I have a dedicated place to collect photos for it.

- WHEN an organizer submits a new event with a name, THE SYSTEM SHALL
  create the event and assign it a unique, URL-safe slug.
- WHEN an event is created, THE SYSTEM SHALL generate a guest upload link
  and a slideshow link, both derived from the event slug.
- IF an organizer is not signed in, THE SYSTEM SHALL require sign-in
  before allowing event creation.
- WHEN a sign-in link has been sent, THE SYSTEM SHALL tell the organizer
  which address it went to and how to recognize the email in their
  inbox, including that the sender is the authentication provider rather
  than ScoutEvent. An organizer who can't tell the sign-in email apart
  from noise is locked out just as surely as one who never received it.
- THE SYSTEM SHALL allow an organizer to set an optional upload window
  (start/end date-time) and an optional moderation toggle
  (approve-before-showing).

### US-2: Share the event with guests

As an organizer, I want a link and QR code I can display or send, so
guests can find the upload page without typing a URL.

- WHEN an organizer views an event's management page, THE SYSTEM SHALL
  display the guest upload URL as both plain text and a scannable QR
  code.
- THE SYSTEM SHALL generate the QR code without depending on a
  rate-limited or paid third-party QR API.

### US-3: Guest uploads photos

As a guest, I want to open a link on my phone and upload photos in a few
taps, without creating an account.

- WHEN a guest opens the guest upload URL for an event, THE SYSTEM SHALL
  show the event name and an upload control that works on mobile
  browsers, offering the guest a choice between taking a new photo and
  picking existing ones. THE SYSTEM SHALL NOT force the camera open
  directly, since guests often already took the photo earlier.
- WHEN a guest selects one or more photos, THE SYSTEM SHALL upload each
  photo and show per-photo upload progress and success/failure state.
- THE SYSTEM SHALL let a guest optionally attach a display name to their
  upload.
- IF the current time is outside the event's configured upload window,
  THE SYSTEM SHALL prevent new uploads and show a clear message instead.
- IF a guest selects a non-image file or a file over the configured size
  limit, THE SYSTEM SHALL reject that file with a clear message without
  blocking the other selected files.
- WHEN a photo is uploaded, THE SYSTEM SHALL compress/resize it in the
  guest's browser before transfer, to conserve storage and bandwidth.
- *(Added 2026-11-30 by Feature 008 US-27.)* THE SYSTEM SHALL offer, on
  the guest upload page, a link to that event's live slideshow. The
  link existed in the product with no requirement behind it. It was
  decided **Keep** for the Wood Badge course: the room's screen is the
  main slideshow, and the plan is Supabase Pro, so phone viewers cost
  nothing that matters (Feature 008 §6, §15i Q2). Every guest who opens
  it becomes a continuously fetching viewer. On a free-plan event with
  many phones, that link is the largest term in the egress budget
  (Feature 008 §2e). Revisit this criterion before any such event
  rather than inheriting it.

### US-4: Moderation (optional per event)

As an organizer, I want to optionally review photos before they appear
publicly, so inappropriate content doesn't reach the slideshow.

- IF an event has moderation enabled, THEN WHEN a guest uploads a photo,
  THE SYSTEM SHALL mark it "pending" and exclude it from the slideshow
  and public gallery until approved.
- IF an event has moderation disabled, THEN WHEN a guest uploads a photo,
  THE SYSTEM SHALL mark it "approved" immediately.
- WHEN an organizer views the moderation queue, THE SYSTEM SHALL let them
  approve or reject each pending photo.
- WHEN an organizer rejects a photo, THE SYSTEM SHALL remove it from the
  slideshow and public gallery, but SHALL keep its file and its row so
  the decision is reversible.
- WHEN an organizer deletes a photo, THE SYSTEM SHALL remove its file
  and its row permanently. Delete is the only action that destroys a
  photo (see US-6, and Feature 003 US-11 for why the two must stay
  visibly distinct).
  **Unmet in production until 2026-11-30, and restated unchanged.**
  Deleting a photo removed the row and left the file reachable
  indefinitely — the half of this criterion that protects the subject
  of the photograph was the half that did not happen, and nothing
  surfaced it because the app showed exactly the right thing. The
  criterion was correct all along and is not being weakened; it is
  flagged here so nobody reads it as a description of what the system
  did. Fixed by the change recorded in `PROJECT.md`, "Reach changes
  made outside a feature", committed 2026-10-05 but not live until
  2026-11-30, when both the code and its migration first reached
  production. **Met since then, and verified**: an owner deleted a
  photograph and its file was gone afterwards (Storage answered
  `NoSuchKey`). Files deleted *before* 2026-11-30 were left behind and
  remain orphaned until cleaned up by hand (`README.md`, "Cleaning up
  orphaned photo files").
  The same correction applies to the identical criterion under US-7.

### US-5: Live slideshow

As a viewer, I want a full-screen, self-advancing slideshow of approved
photos that updates automatically as new ones come in, so I can leave it
running on a screen at the event without touching it.

- WHEN a viewer opens an event's slideshow URL, THE SYSTEM SHALL display
  approved photos full-screen, automatically advancing on a timer.
- WHEN a new photo is approved while the slideshow is open, THE SYSTEM
  SHALL include it in the rotation without requiring a manual page
  refresh.
  **Amended by Feature 008 (US-28):** at 1500 photos this is still
  literally true and no longer means what it was written to mean. Every
  client starts at the oldest photo and a full pass takes over two
  hours, so a photo "in the rotation" may be hours from being shown and
  a viewer watching for ten minutes sees only the event's opening. The
  requirement now carries a *bound*: a newly approved photo must appear
  within a stated time, and a viewer must see recent activity within a
  few minutes. Feature 008 §7 holds the shape of the fix and the
  tension it has with egress; the behaviour has **not** changed yet.
  **Amended by Feature 011 (US-50 to US-52), 2026-12-01.** Including a
  new photo no longer moves the screen: before this, every photo
  joining or leaving made the screen jump to an unrelated photo,
  because the photo shown was computed from a count. The screen now
  holds the photo it is showing and advances from it. The bound the
  paragraph above asks for is stated in Feature 011 US-52: a new photo
  is shown when the rotation reaches its place in upload order, within
  one pass. *Provisional (Feature 011 P1) until the organizer
  confirms.* Where a viewer **starts** is unchanged, so the other half
  of that bound (recent activity within minutes of opening) is still
  Feature 008's W3.
- IF an event has zero approved photos, THE SYSTEM SHALL show a
  waiting/empty state instead of a blank screen.
- THE SYSTEM SHALL let the organizer configure the slideshow's
  advance interval per event.
- THE SLIDESHOW SHALL be viewable without any account or sign-in.

### US-6: Organizer manages photos

As an organizer, I want to see and manage all photos for my event, so I
can curate the collection and remove anything unwanted.

- WHEN an organizer views an event, THE SYSTEM SHALL show all photos
  (pending, approved, rejected) in a grid with their status.
- WHEN an organizer deletes a photo, THE SYSTEM SHALL remove its file
  and metadata permanently. **Unmet in production until 2026-11-30;
  met and verified since — see the note on the identical criterion
  under US-4.**
- THE SYSTEM SHALL let an organizer see only their own events and photos
  for those events; organizers SHALL NOT see other organizers' events.
  **Amended by Feature 009 (US-34, US-35).** An owner may now admit
  **co-approvers** to one event through a shareable approver link. A
  co-approver sees that event's photographs and may make moderation
  decisions on them — approve, reject, restore, add to and remove from
  the slideshow — and sees **nothing else**: not the owner's other
  events, not their existence or count. The second half of this
  criterion therefore still holds in full; the first is narrowed to
  "only the events they own or hold a place on". Two powers stay the
  owner's alone: **deleting a photograph and its file** (the criterion
  above about deletion is unchanged and is an owner action), and
  changing an event — its settings, photo limit, moderation toggle,
  upload pause, or existence.

### US-7: Cost and operational safety

As the project owner, I want the app to run entirely on free-tier
services, so it costs nothing to operate at scout-troop scale.

- THE SYSTEM SHALL be deployable using only free tiers of its chosen
  hosting/database/storage providers.
- THE SYSTEM SHALL document, in the design, the specific free-tier limits
  relied upon and what happens as those limits are approached.

## Out of scope (MVP)

- Video collection (photos only).
- Guest accounts / guest login.
- ~~Multiple organizers per event.~~ **No longer out of scope** —
  specced as co-approvers in Feature 009 and recorded as decided in
  `CONSTITUTION.md`'s open decisions (row 3). Guests still never
  authenticate; a co-approver is not a guest.
- Automated (AI) content moderation.
- Paid/premium tiers, billing.
- DSLR tethering, photo booth hardware integration.
- Bulk ZIP download of an event's photos (candidate for a later feature).
- Custom branding/themes per event.

## Security & privacy notes

- No guest account means no guest authentication; abuse mitigation relies
  on unguessable identifiers (UUIDs), upload-window enforcement, and
  organizer moderation/delete — not on access control of individual
  files. This is an accepted tradeoff for a free, frictionless MVP and
  must be stated to organizers (e.g., "don't use for sensitive photos").

  **Amended.** The clause above was written about a proof of concept and
  is no longer the project's position. `CONSTITUTION.md` principle 2
  says photographs of identifiable young people are the most sensitive
  thing this system holds — so "don't use it for sensitive photos" is
  advice the product cannot follow, because sensitive photos are the
  product. Access control of individual files is now **decided**:
  private bucket, reads signed under the same RLS predicate that governs
  the rows (Feature 006 design §6; `CONSTITUTION.md` decision 1). Until
  that ships the sentence above still describes the live system, which
  is why it is amended rather than deleted.
- Only a photo's display name (optional, guest-supplied) is collected;
  no other guest PII is stored.
