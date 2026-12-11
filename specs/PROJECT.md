# ScoutEvent — Project-Wide Technical Decisions

Decisions that span features live here. A single feature's decisions
stay in that feature's `design.md`.

`CONSTITUTION.md` covers *how* we work and what the project won't trade
away. This file covers *what we chose* and what those choices constrain.
The README covers how to set the thing up and run it — this file is for
whoever is designing the next feature and needs to know what they're
building on.

Promoted here from `specs/001-photo-collection-slideshow/design.md` §1
and §3, which the constitution said to do "if a second feature is added
later" — by the time it happened there were six. That spec stays as the
historical record of Feature 001; where the two disagree, this file
wins.

## Stack

| Concern | Choice | Notes |
|---|---|---|
| App framework | Next.js 16 (App Router, TypeScript) | See "Framework specifics" below — 16 differs from older App Router material in ways that have already caused bugs here |
| Hosting | Vercel (Hobby) | Free. Hobby forbids commercial use; fine for a unit running its own events, not fine if this is ever sold or run for others |
| Auth | Supabase Auth: email magic link for owners, **anonymous sign-in for co-approvers** | Owners sign in by email. A co-approver claiming an approver link gets a silent anonymous session, so RLS still keys on a real `auth.uid()` (Feature 009 design §1d). Guests never authenticate. **Anonymous sessions carry the `authenticated` role**, so any policy written `to authenticated` applies to them — the `events` write policy therefore carries an `is_anonymous` guard (Feature 009 §1e), without which anyone holding the public anon key could create events |
| Database | Supabase Postgres | RLS is the access control layer; the browser talks to it directly |
| Display photos | Supabase Storage | 1600px/2560px copies — every screen reads these. **Public-read today; decided to become a private bucket read through signed URLs** (Feature 006 design §6, `CONSTITUTION.md` decision 1). Not yet built |
| Original photos | Cloudflare R2, private bucket — **or, on a paid Supabase plan, a private Supabase bucket** | Specced in Feature 006. **Pro's database half (`20261201000000`) is merged, applied and verified live (2026-12-01, Feature 006 T3P.19).** ~~**Its client half, and a second migration it needs (`20261202000000`), are specced (Feature 006 §3c) and not built.**~~ *Corrected 2026-12-10:* both are live. `20261202000000` applied on 2026-12-01. The client half reached `main` the same day after its cold review (Feature 006 T3.9), and was first exercised live on 2026-12-02 against `2ed82a6` (T3.10). The budget stays at 0 until Feature 008 T6.9, so no original has been kept yet. R2 is not built, and is gated on an unanswered billing question (T0.1). Chosen for free egress, not capacity, and only for originals — see that design's §1a for why display copies did not follow. **Amended 2026-11-30:** the same rule gives a plan-dependent answer. On Pro, originals belong in a private Supabase bucket, owner-only, failing closed whenever the project is not on a paid plan. R2 stays the only free-plan route. **The Wood Badge course builds the private Supabase bucket**: Pro was decided 2026-11-30 (`CONSTITUTION.md` row 7; Feature 006 §1a, "on a paid plan"; Feature 008 §15c, §15j) |
| Realtime | Supabase Realtime (postgres_changes); **Broadcast on one private channel per event** for the TV's "now showing" report (Feature 012, specced 2026-12-03, ~~not built~~; *corrected 2026-12-10:* live since 2026-12-07 as `bfd7042`, and the live app code is now `cbe18a2`. Who may send and receive is not yet checked on the live project, Feature 012 T9.4) | Postgres Changes are always paired with a polling fallback. The Broadcast report stores nothing, so it has none and warns instead; see "Realtime" below |
| QR codes | `qrcode.react` | Renders locally, no API call, no rate limit |
| Fonts | Fraunces and Work Sans, **bundled woff2** via `next/font/local` (from DEPLOY-1) | No build-time download. `next/font/google` is banned by lint; see "Builds must not depend on the network" |
| Image compression | `browser-image-compression` | Runs in the guest's browser before upload |

One vendor for auth/DB/storage/realtime was a deliberate choice: fewer
moving parts, fewer free tiers to watch, and RLS meaning no backend to
write. Feature 006 spends that deliberately for originals only — if R2
is misconfigured or abandoned, every screen still works, because only
the download path reads from it.

**The rule that keeps it that way** (Feature 006 design §1a, which
argues it): *image bytes live in the same store as the rule that decides
who may read them, unless egress makes that impossible.* Display copies
are read under a live, per-photo, status-dependent RLS predicate, so
they stay where that predicate is; an original's rule is static
("the owning organizer, on an explicit download"), cheap to restate in
one route handler, and its egress — ~1.2GB for one bulk download — is
the single case no caching behaviour can rescue — display copies, by
contrast, are already revalidated into near-zero repeat transfer
(Feature 006 §1b). Apply the same test before moving any other bytes,
and measure the traffic before citing it; the answer is not "R2 is free"
by default. **Its answer can change with the plan**: on a paid plan,
egress stops making it "impossible" to keep originals with their rule,
so they come back to Supabase (Feature 006 §1a, amended 2026-11-30).

## Where the data lives

- **Postgres**: `events` and `photos` rows. Photo rows carry storage
  paths, never image bytes.
- **Postgres**, co-approvers (Feature 009): `event_approver_links` —
  one row per event holding the approver link's token and how many
  places it admits, readable by the owning organizer and nobody else;
  and `event_approvers` — one row per admitted person, holding an
  opaque user id and a claim time and **deliberately nothing else**.
  Nothing anywhere records which reviewer decided which photograph
  (Feature 009 §10). Two consequences worth keeping in mind: the
  approver token must never move onto `events`, whose SELECT policy is
  `using (true)` and therefore world-readable; and deleting a link row
  cascades every admission it granted, which is how revocation works.
- **Supabase Storage**, bucket `photos`: display copies at
  `{event_id}/{uuid}.jpg`. The bucket is **public-read today**, which
  means every display copy ever uploaded is fetchable by anyone holding
  its URL, permanently, including after the photo is rejected or pulled
  from the slideshow. That is no longer an accepted tradeoff: it has
  been decided against (Feature 006 design §6 — private bucket, reads
  signed under the same RLS predicate that already governs the `photos`
  rows) and is waiting on the feature that implements it. Treat it as a
  known live exposure, not a design choice.

  Three RLS policies govern `storage.objects` for this bucket, all
  keyed on the event named by the **first path segment**:

  | Op | Roles | Predicate | Added by |
  |---|---|---|---|
  | INSERT | `anon`, `authenticated` | that event row exists | `20260913000000_init.sql` |
  | DELETE | `authenticated` | `events.organizer_id = auth.uid()` | widened to the folder by `20260921000000` (Feature 007 §3) |
  | SELECT | `authenticated` | `events.organizer_id = auth.uid()` | `20261005000000` — see "Reach changes made outside a feature" below |

  There is no SELECT policy for `anon` and none is needed, because the
  bucket is public and **public-endpoint reads never consult RLS at
  all**. The SELECT policy exists so that *deletion* works; it widens
  enumeration (an owner can `list()` their own event's folder through
  the Storage API) and widens nothing about fetching.

  **The delete path is coupled to the bucket being public, and that
  coupling is load-bearing.** Deletion goes file first, then row, and
  the row only once the file is confirmed gone. The ordering is the
  decision: failing the other way round leaves an unfindable but
  permanently fetchable JPEG, which `CONSTITUTION.md` principle 2
  makes much the worse outcome, where this way leaves a visible broken
  image that a retry finishes. But `remove()` resolves with an empty `data`
  and no error both when it deleted nothing *and* when the object was
  already gone, so an unreported path is ambiguous. The app resolves
  that ambiguity by **probing the public endpoint with a cache-busted
  request**: only Storage's own `NoSuchKey` answer counts as "absent";
  a `200` is "present"; anything else — another 4xx, a 5xx, a network
  failure — is "unknown" and the row is kept.

  That probe works only while the bucket is public, because the public
  endpoint is the one read path that answers without RLS.
  **Feature 006's private-bucket flip breaks it**: that endpoint then
  returns "bucket not found" for every path, so every probe is
  "unknown", nothing errors, and nothing says why. Deletion fails safe
  and therefore never completes. The replacement must be an
  *authenticated* existence check made as the owner that still
  distinguishes "no such object" from "denied" from "transport
  failed". Whoever designs that flip must land the replacement in the
  same change; Feature 006 design §6 now records this as a dependency.
  *Added 2026-12-01:* that check is `owner_objects_present()`, a
  database function Feature 006 builds for its originals (§3c,
  Decision 3). It accepts the `photos` bucket too, so the flip switches
  the probe to it. Storage's own `exists()` is not a substitute: it
  reads an expired session as "absent".
- **R2**, private (Feature 006): originals at
  `originals/{event_id}/{uuid}.jpg`, reachable only via short-lived
  presigned URLs.
  **Or, on a paid plan** (Feature 006 §1a, amended 2026-11-30): a
  private Supabase bucket `originals`, with SELECT and DELETE by the
  owner's **identity match** only, as in `20261005000000`, never
  `can_moderate_event()`. Writes are gated by an RLS INSERT policy and
  by an originals budget that is closed by default. **Deleting a
  photograph deletes its original** (Feature 006 T3.6, live 2026-12-01):
  original first, then display copy, then row, each confirmed gone,
  followed by an orphan sweep.

  **As designed on 2026-12-01** (Feature 006 §3b). Migration
  `20261201000000` holds this. It was **merged to `main` on 2026-12-01
  after a cold review**, and is frozen from then on. It is live once
  the pipeline applies it, and **verified** only when Feature 006
  T3P.19's read-only block passes. *(Applied and verified 2026-12-01:
  T3P.19 passed 38 of 38. `20261202000000`, the 24-hour lifetime and
  owner-only existence checks, applied the same day.)* **The client half
  (uploads, deletion, the owner's originals page) is live from
  2026-12-01** after its cold review. The budget stays at 0 until
  Feature 008 T6.9, so no original is kept yet.
  - Objects at `{event_id}/{uuid}`, bucket-relative, with no extension;
    the content type is in the object's metadata. 25 MiB per object, and
    image MIME types only. Both are reset by every run of the migration,
    so change them by a new migration, never in the dashboard.
  - `photo_originals`: one row per photo that was offered an original,
    holding the object's name. Written only by
    `submit_photo_with_original()`, at submission. Readable only by the
    event's owner, by identity. Anonymous callers have no privilege on
    it, and **must not be given one**: the name is the credential that
    lets a guest upload that photo's original.
  - `originals_budget`: one row, a byte ceiling, default 0 (closed).
    Operator-set from the SQL editor. No privilege for `anon` or
    `authenticated`.

  `storage.objects` policies for this bucket, keyed like `photos`' on
  the first path segment:

  | Op | Roles | Predicate | Added by |
  |---|---|---|---|
  | INSERT | `anon`, `authenticated` | `originals_upload_allowed(name)`, `security definer`: a reservation for this exact name, under an hour old (**24 hours once `20261202000000` applies**, Feature 006 §3c), belonging to a photo of the event in the first segment; that event is Archive, its window is open and it is not paused; the bytes already in the bucket are below the budget (unknown sizes count at the bucket's limit); and the function's owner bypasses RLS, or it refuses | `20261201000000` |
  | SELECT | `authenticated` | `events.organizer_id = auth.uid()` | `20261201000000` |
  | DELETE | `authenticated` | `events.organizer_id = auth.uid()` | `20261201000000` |

  There is no UPDATE policy, so an object cannot be overwritten. The
  INSERT policy's name, "anyone can upload originals while the budget
  is open", understates what it checks. It is kept because the
  migration that created it is frozen (Feature 006 T3P.22).

  **An object can land after its check** (Feature 006 §3c, from
  open-source storage-api; Feature 008 T6.9 steps 6a-6b observe it on
  hosted Storage). A signed upload URL is checked once, when minted,
  and its upload lands up to 2 hours later as superuser, after a
  deletion, a pause or a closed budget. A direct upload is checked again
  when it completes. The app's own client uses direct uploads only. So
  before the bucket is read as final, close the budget and wait out the
  URL's lifetime.

  **Two owner-only functions, once `20261202000000` applies** (Feature
  006 §3c):
  - `owner_objects_present(bucket, names)`: the authenticated existence
    check (T3.7). It tells *no such object* from *denied* from
    *transport failed*, for either bucket. The Storage API cannot, in a
    private bucket.
  - `orphan_originals(event)`: the objects in an event's `originals`
    folder that no reservation points at. Every owner deletion sweeps
    them (T3.6).

  Both execute for `authenticated` only, check ownership by identity,
  and raise rather than answer when their owner cannot bypass RLS.
  **Never delete a `photo_originals` row by hand.** The sweep treats an
  object without one as an orphan, and deletes it.

  **Never turn on object versioning for `photos` or `originals`.**
  *Added 2026-12-07 (Feature 006 T3P.30).* Hosted Storage can now keep
  versions per bucket (`storage.buckets.versioning_status`, default
  `DISABLED`, public alpha).
  - With it on, a `remove()` writes a delete marker and keeps the bytes
    as a noncurrent version. That keeps an image a person deleted.
  - Once on, it can be suspended but never turned back to `DISABLED`.
  - The two functions above count every row with a name, noncurrent
    versions and delete markers included. So with versioning on,
    deletion fails safe and never reports "gone". **Keep them that
    way.** Counting only current objects would report a kept image as
    deleted.
  - Feature 006 T3P.23's live block checks both buckets before the
    originals budget opens. "One object per name" is now one
    **current** object per name; Storage's unique index is per current
    version.

## Access control

RLS is the enforcement point, not client code. These rules have held
across every feature and should keep holding:

1. **Anonymous writes go through `security definer` functions, never
   raw inserts.** `submit_photo()` owns "is this upload allowed" and
   "what status does it start in", so that logic exists once, server
   side, and cannot be argued with by a client. Feature 006's signing
   endpoint follows the same shape for the same reason.
   *(Added 2026-12-01.)* On a paid plan, Feature 006's
   `submit_photo_with_original()` follows it too. It calls
   `submit_photo()` rather than copying it, then reserves the original's
   name. The guest's upload of an original is a direct Storage write,
   but the INSERT policy admits only a reserved name, so it is tied to
   a submission the same way (Feature 006 §3b).
2. **A photograph may be read and changed by the people who moderate
   its event.** Until Feature 009 that meant the owning organizer
   alone, and every policy spelled out `organizer_id = auth.uid()` in
   nine places. It is now one predicate — `can_moderate_event(event_id)`
   — meaning *the owner, or someone holding a place on that event's
   approver link*. It gates reading and **moderating** a photograph:
   the `photos` SELECT and UPDATE policies call it rather than
   restating the predicate. Organizer-facing queries still rely on the
   policy rather than filtering in the client. Two things did **not**
   move, and both are deliberate (Feature 009 §0a, §4):
   **deletion stays owner-only** — the `photos` DELETE and
   `storage.objects` DELETE policies are untouched and know nothing
   about membership, because deletion is the only irreversible action
   in the app — and `events` stays owner-only, which keeps settings,
   the photo limit, the moderation toggle and Stop uploads out of a
   co-approver's hands by construction rather than by hiding buttons.
   One addition since Feature 009, and it does not disturb the above:
   `20261005000000` gave `storage.objects` an owner **SELECT** policy
   whose predicate is character-for-character the DELETE policy's. It
   is an **identity match (`organizer_id = auth.uid()`), not a role or
   membership match**, so an anonymous co-approver session — which
   carries the `authenticated` role but never an organizer's `uid` —
   is excluded by construction, exactly as it is from DELETE. Deletion
   and its prerequisite both stay owner-only. Do not "tidy" this
   predicate into `can_moderate_event()`: that would hand
   co-approvers the read half of a power Feature 009 §0a deliberately
   withheld.
3. **Image bytes should be governed by the same predicate as the rows
   that point at them.** Decided, not yet true: the `photos` bucket is
   public-read, so today rule 2 governs the row and nothing governs the
   file — rejecting a photo hides the row and leaves the JPEG fetchable.
   Feature 006 design §6 settles the direction (private bucket, signing
   gated by an RLS policy on `storage.objects` mirroring the one on
   `photos`). This is also the reason display copies did not follow
   originals to R2: a store that cannot see `status` cannot enforce the
   predicate, and re-implementing it elsewhere is the mistake Feature
   007's `photo_limit` pre-check already made once.
4. **A policy on `storage.objects` governs the Storage API, not the
   public endpoint — and "can write" does not imply "can read back".**
   Learned expensively on 2026-10-05. The two halves:
   - **Two doors, one of them unlocked.** Objects in a public bucket
     are served by a public endpoint that never evaluates RLS. So a
     `storage.objects` policy decides what the *SDK* can do and says
     nothing about who can fetch the bytes. A reviewer reading only
     the policies will conclude the files are protected; they are not.
     The same split is why a three-week-old bug was invisible: the
     deletes resolved nothing, and the images kept rendering anyway.
   - **Storage operations need more grants than their name suggests.**
     The vendor documents `remove()` as requiring both `delete` *and*
     `select` on the objects table, and `upload()` of a new file as
     requiring only `insert`. The project had INSERT and DELETE and no
     SELECT, which is why uploads worked and deletion did not. Before
     adding or narrowing a policy here, check the installed SDK's
     docstring for every operation the app performs — reasoning from
     the operation's name is what produced this.

   The practical rule: **a claim that an RLS change grants a capability
   is not evidence that the capability works.** Exercise it against the
   live project and record that you did. Feature 007 §3 asserted one
   that never worked for anybody, and nothing caught it because nothing
   tried it.
5. **A realtime channel that members act on is private, and its
   policies follow rules 2 and 4's split.** *Added 2026-12-03 (Feature
   012 §4b; ~~specced, not built~~ live since 2026-12-07 as `bfd7042`,
   corrected 2026-12-10).* The TV's "now showing" report travels
   on `tv-now:<event id>`, a **private** Broadcast channel. The provider
   checks a join against policies on its `realtime.messages` table:
   - **Receive** is membership, `can_moderate_event()`, as for reading
     photographs.
   - **Send** is an identity match on the owner
     (`organizer_id = auth.uid()`), as for deletion. Only the owner's
     signed-in TV may tell members' phones what is on screen.
   - Both policies are `to authenticated`, so the `anon` role gets
     nothing, and an anonymous session without a place matches neither.
   - **Never put anything a member acts on over a public channel.**
     Anyone with the public key and an event id, both public, can send
     on one. A forged "on the TV now" would make the organizer pull the
     wrong photograph, which is a moderation failure (`CONSTITUTION.md`
     principle 1).
   - **The check runs at join**, so revoking a co-approver stops their
     reports only when their phone reconnects (within about an hour).
   - As rule 4 says, the policies' effect is checked on the live project
     (Feature 012 T9.4), not assumed from the SQL.
     *Status 2026-12-10:* the two policies were confirmed present by
     effect on 2026-12-07 (T9.4's migration check). Their effect, who
     can send and who can receive, is not yet checked: T9.4's steps 1-5
     are still open.

## Reach changes made outside a feature

`CONSTITUTION.md` principle 2 requires any change to who can reach
these images, how long they persist, or how easily they can be
enumerated to be an **explicit recorded decision**. It names a
feature's `design.md` as the place, which leaves a bug fix with
nowhere to go — so bug fixes record here. One entry each: what
widened, what did not, and what it was weighed against. This is not a
lighter standard, only a different file; a change that needs more
argument than an entry here needs a feature.

### 2026-10-05 — owner SELECT on `storage.objects` (`20261005000000`)

**What widened.** The owner of an event can now *enumerate* that
event's folder through the Storage API (`list()`). Before, nobody
could, because `storage.objects` had no SELECT policy at all.

**What did not.** Nothing becomes newly fetchable. The bucket is
public-read, so every object was already retrievable by anyone with
its URL through an endpoint that never consulted RLS — the SELECT
policy cannot widen a door that was never shut. The predicate is
character-for-character the existing owner DELETE policy's, so it
grants no reach that DELETE did not already imply, and it is
`to authenticated` with an identity match, so `anon` gets nothing and
Feature 009's anonymous co-approvers are excluded (Access control rule
2).

**Why it was worth it.** It is what makes deletion work. Without it,
the only way to remove a photograph from this system did not remove
the photograph — see the next section. Weighed against principle 2, an
unreferenced, permanently fetchable image of a young person is the
worse outcome by a wide margin, and folder enumeration by the person
who owns the folder is close to the smallest possible price.

**Confidence.** The root cause is the best-supported explanation, not
a proven one: the production symptom (rows gone, a cache-busted GET of
each object returning `200`, a never-existent path returning `400`)
plus the vendor's documented permission list for `remove()` and the
consistency check that `upload()` — documented as needing only
`insert` — was unaffected. It has not been reproduced against a live
Storage service, and less likely causes (an error the old code
discarded; the DELETE policy's `auth.uid()` branch failing inside the
Storage request context) were rated unlikely rather than excluded. The
confirmation is in the migration header: after applying, an owner's
`remove()` of a real path must return `data` with one entry, not `[]`.
**If it still returns `[]`, the cause is something else and this entry
is wrong** — say so here rather than adding a second guess on top.

**Confirmed 2026-11-30, by a controlled comparison.** The same deployed
code, the same owner and photographs on the same event, tested twice
on the same day with exactly one difference between the runs. Without
the policy, the delete was refused: "Storage refused to delete this
photo's file", with row and file both left intact. After the policy
reached production, the delete succeeded: the photograph left the
page, its record was removed, and a fresh request for its file
returned Storage's own `{"code":"NoSuchKey"}`. The policy was the only
variable, so the mechanism above is now an observation rather than the
best-supported reading. The less likely causes are excluded by the same
comparison.

### Applying `20261005000000` is a release gate

It is not a follow-up. The code shipped in `86f1295` **refuses to
delete a photo** until the policy exists: it will not remove a row
whose file it cannot confirm gone, so with the migration unapplied
deletion fails visibly, with row and file both intact.

That reads as a violation of "Migrations and deploy order" below,
which says code must never remove capability that existed before it.
The judgment, recorded here because it is a judgment and not an
oversight:

- The capability **never existed**. What "delete" did before was
  destroy the row and leave the image permanently fetchable with
  nothing left in the app pointing at it — the worst available
  outcome under principle 2, and worse than refusing.
- Failing visibly is strictly better than the silent destructive
  success it replaces, and an organizer who needs a photograph off the
  screen still has Reject and Take off TV (named "Remove from slideshow" before 2026-12-06).
- So the deploy-order rule is satisfied in substance: nothing that
  worked was taken away.

The window where this is true should still be as near zero as
possible. **Apply the migration before or with the deploy**, and treat
"deletion verified working as the owner" as the gate on calling the
fix shipped. Until that verification happens, the fix is deployed, not
done.

**Gate passed 2026-11-30.** The window lasted from 2026-10-05 to
2026-11-30: eight weeks, and almost none of it was spent on this
migration. Until 2026-11-30 the fixed code was not deployed either, so
production kept running the old silent-orphaning delete throughout.
The refusal described above was live for about half an hour on
2026-11-30, from the first Production deploy of the code (14:17:52 UTC)
until the push that applied the migration (`30db4e1`, about 14:46 UTC). Deletion was then verified as the
owner (see "Confidence" above).

## Free-tier limits

Supabase figures **re-checked against the published pricing on
2026-10-04** (Feature 008 design §0), which closes half of Feature 006
T0.4. The egress figure these specs had carried since Feature 001 was
wrong by 2.5×, and a second egress meter nobody had recorded exists.
Where an older spec reasons against "2GB/mo", the premise is wrong;
check whether its conclusion depended on it before reusing it (Feature
006 §1a's did not — see Feature 008 §13).

| Limit | Allowance | What happens at the edge |
|---|---|---|
| Supabase database | 500MB | Metadata only; storage binds long before this. 1,500 photo rows is under 1MB — not a constraint at any scale this project has |
| Supabase storage | 1GB | ~1,500-1,800 display copies at the measured 0.3-0.46MB, **shared across every event ever created**. The real capacity constraint. Rejection does not free it, and deleting an event row does not either — rows cascade, storage objects do not (Feature 008 §3). **Nor did deleting a photograph, until 2026-10-05**: in-app deletion removed the row and left the bytes, so the live project's usage figure includes every photo ever "deleted" through Manage Event. Freeing bytes requires `20261005000000` applied *and* verified; the already-orphaned files are not found by anything in the app and need the README's dashboard procedure. *Measured 2026-12-05 (Feature 008 T2.1):* over the 70 display copies in the live bucket, mean **0.19 MB**, median 0.13 MB, p90 0.42 MB, and the client's compression caps every display copy at 0.63 MB. So 1 GB holds ~5,200 at the mean, ~2,300 at the p90 and at least ~1,550 at the cap. Plans use the p90 until fresh camera photographs are measured (Feature 008 §2b). After the orphan cleanup the bucket held 13.3 MB, with no orphans |
| Supabase egress | **5GB/mo** (verified 2026-10-04) | Display objects are served `cache-control: no-cache` with an `ETag` (**measured**, Feature 006 §1b), so a warm client revalidates and gets zero-byte `304`s. Per-client cost is therefore **(distinct photos displayed) × (display-copy size)**, not watch-time × rate — an all-day projector costs about one pass. What that model does *not* make cheap is many *different* clients: 65 viewers × 100-300 distinct photos is 2.6-7.8GB (*2026-12-05, Feature 008 T2.1: 1.2-3.7GB at the measured mean display copy, 2.7-8.2GB at the p90 it plans on*), which is why Feature 008 exists. Three further contributors no spec had costed: the slideshow's unbounded 30s poll, moderation loading full-size copies, and bulk retrieval (Feature 008 §2b). The `no-cache` round trip per slide remains a latency problem (Feature 006 T2.3/T2.4). *2026-12-05:* the poll is not unbounded but cut at 1,000 rows (row below), and Feature 014 (K5, **live 2026-12-05**) makes it ids-only, ~34 KB a refresh at 750 photos instead of ~218 KB, paused while hidden |
| Supabase cached egress | **5GB/mo, metered separately** (verified 2026-10-04) | Newly recorded. **Which of the two meters a CDN-served display copy lands on is unknown and is the single most decision-relevant unmeasured fact in the project** — a ~60× swing on the largest egress term, because every slideshow client starts at the same photo and requests the same objects. Feature 008 T2.2 measures it |
| Supabase Data API: rows per response | **1,000 by default** ("Max rows", Settings → API). From the installed client's documentation (`@supabase/postgrest-js` 2.116.0, `PostgrestQueryBuilder.ts:124`); **the live project's value is unverified** (Feature 014 T0.1). *Added 2026-12-05* | **Truncates silently**: the request succeeds with the first 1,000 rows, while a `count` still reports the full number. Every list of photos the app reads is paged below this except the slideshow's (its page load and 30 s refresh), which lost the newest photos past 1,000 until Feature 014 (K5) paged it. **Paged since 2026-12-05 (`a9869f0`).** **Rule:** a read that must be complete pages by a stable key, with a count on every page, and never trusts a page's length (Feature 014 §2b). If K5 is cut, raise the setting above the event's photo limit before S1 |
| Supabase realtime | 200 concurrent peak connections; 2M messages/mo | Messages have ~6× headroom at this project's scale (Feature 008 §4). Concurrency is unclear: each slideshow client opens **two** channels over one socket, so 80 viewers is either 85/200 or 170/200 depending on what the meter counts (Feature 008 T0.3). On refusal, clients fall back to the 30s poll — which is the most expensive query in the app, so the failure mode is an egress rise, not an outage |
| **Exceeding any of the above** | **unknown** | Not documented on the pricing page. Bill, throttle, refuse, or stop the project — the difference between an irritation and a ruined event. Feature 008 T0.1 settles it from documentation; T0.2 only on a disposable project, never on the live one |
| Supabase auth email (default service) | **2 messages per hour**, and **only to addresses on the project's team** | **Verified against the provider's SMTP documentation on 2026-10-05**, and worse than this table previously said ("a few per hour", with no mention of the team restriction). Two separate facts: (a) the rate limit is 2/hour; (b) **without custom SMTP the service refuses to deliver to any address that is not a project team member** — so a second organizer cannot receive a login link *at all*. That is categorical, not a delay. Both fail *silently* from the app's side: it says "link sent" and nothing arrives. The provider calls the default service "best-effort only", intended for exploring Auth and testing templates, and urges custom SMTP for everything else. (c) **Editing the templates does require custom SMTP** — the dashboard gates it: *"Set up custom SMTP to edit templates. Emails will be sent using the default templates."* An earlier revision of this row claimed the opposite, taken from the provider's SMTP documentation, which lists template setup as a supported use of the default service; **the product gates what the documentation permits, and the dashboard is what is true**. So `supabase/templates/magic-link.html` cannot be installed at all without custom SMTP. **A paid plan does not fix any of it**; only custom SMTP does (`CONSTITUTION.md` open decision 6). Consequence to state plainly: **the owner is a single point of failure for all authenticated access** — nobody else can be given an account on the free tier. Feature 009's approver link is what keeps that from also meaning "a single point of failure for moderation", since co-approvers never receive an email |
| Supabase anonymous sign-ins | **30 per hour per IP address**, adjustable (Authentication → Rate Limits) | Checked against the provider's auth documentation on 2026-11-30 (Feature 009 T0.2). Per IP, so everyone on the venue's one shared connection (Feature 007 §1) shares it. Feature 009 needs one sign-in per co-approver per device, so 2-4 staff use a small fraction. Don't test it by exhausting it on the live project |
| Supabase monthly active users | Free 50,000; Pro 100,000 (then $0.00325 each) | Checked 2026-11-30 (Feature 009 T0.4). **The documentation doesn't say whether anonymous users count.** Its rule ("distinct users who sign in or refresh their token") implies they do. Not a constraint either way: a handful of co-approvers plus the owner |
| Supabase project pause | after 7 idle days | Wake it before an event |
| Supabase Pro, for comparison | $25/mo: 250GB egress, 100GB storage, no pause | *Corrected 2026-12-10: this row's opening was stale. Pro is **decided, upgrading Fri 2027-01-22, not yet taken** (the decision is at the end of this cell). The struck text is kept as history.* ~~Not taken. **Pending decision for the February 2027 course**~~ — see the open-decisions table in `CONSTITUTION.md` (row 7) and Feature 008 §11, which sets the criteria, the thresholds and the 2026-11-20 deadline. Money resolves egress, storage and the idle pause; it does **not** resolve moderation throughput, slideshow recency at 1500 photos, the absence of bulk download, or the auth-email rate limit. **Re-planned 2026-11-30:** the 11-20 deadline was missed. **Decided 2026-11-30: taken for the Wood Badge course**, from Fri 2027-01-22 to ~2027-03-22, at ~$49-75, downgrading once storage is under 1 GB (`CONSTITUTION.md` row 7; Feature 008 §11e, §15j). It also decides **where the required originals live** (row above, "Original photos") |
| R2 storage | 10GB | ~2,500 originals. **Unverified and gating**: whether a payment method is required inside the free allowance, and whether the ceiling refuses writes or bills silently (Feature 006 T0.1). If it bills silently, Archive mode is cut rather than moved to Supabase |
| R2 egress | unmetered | The reason it was chosen |
| Vercel bandwidth | 100GB/mo (Hobby) | Far above need |

## Migrations and deploy order

**Changed 2026-11-30.** Both halves now deploy from a push to `main`:
Supabase's GitHub integration applies pending migrations from
`supabase/migrations/`, and Vercel builds and deploys the code. Neither
waits for the other, and neither is aware the other exists.

**How to tell the Supabase half is actually live.** The Integrations
settings page (Settings → Integrations → GitHub) holds the repository,
working directory, production branch and a "Deploy to production"
toggle, and it shows all of them filled in and switched on *before* the
integration has been enabled. Enabling is a separate button on the same
page. Until it is pressed nothing listens to GitHub at all: on
2026-11-30 four pushes to `main` went by with the settings page looking
complete, and Supabase did nothing, posted no check run and recorded no
deployment. The reliable signal is **Branching → GitHub connection**,
which read "Not connected" the whole time. Check that line, not the
settings form.

**A Supabase check run on a commit proves only that the integration is
connected, not that production migrated.** On the Free plan the one
check that appears is "Supabase Preview", and it always concludes
*skipped*: "This git branch is not associated with any Supabase
Branch". That is the paid Branching feature declining a branch it was
never set up for, and it is harmless. The production deploy posts no
check and no GitHub deployment at all. So a push to `main` that applied
its migrations and one that failed to look identical from GitHub. Get
the evidence from the effect instead: exercise what the migration
enables, or read the deployment history under Branching → `main` in the
Supabase dashboard. On 2026-11-30, production migrations did apply on a
direct push to `main` (no pull request), despite the settings page
describing them as happening "when you merge".

Before this, migrations were pasted into the Supabase SQL Editor by
hand while code went to Vercel from a CLI run on a developer's machine.
That cost real time twice: Feature 007's migration sat unapplied long
enough that its own task file recorded a live reconfirmation that the
columns did not exist — a note already false when written, which later
made Feature 008 report the photo cap as missing — and the fix for
silent photo-delete orphaning, reviewed and committed on 2026-10-05,
reached production on 2026-11-30. For those eight weeks neither half
shipped. The storage policy needed someone to paste it into a
dashboard, and the code needed someone to run a deploy. "Pushed" had
been treated as "shipped" without anyone checking which commit
production was actually serving. Neither was a knowledge gap. Both were
manual steps nobody was prompted to take.

**The window did not close; it changed shape.** It used to be "somebody
has to remember to paste the SQL", which could last weeks. It is now
"two independent pipelines started at the same moment", which lasts as
long as a build — but it is no longer avoidable by being careful, and
either side can fail on its own while the other succeeds. The rule
below therefore matters more than it did, not less.

**Code must tolerate its own migration not being applied yet, and must
never remove capability that existed before it.** Degrading a new
feature to "not working yet" is acceptable. Taking away something that
worked yesterday is not — and it is easy to do by accident, because a
missing column reads as `undefined` and flows into validation and
boolean logic as though it were a value.

This is not hypothetical. Feature 007 added a guard rejecting a
non-numeric `photo_limit`; with the column absent, `undefined` failed
that guard and the event settings form refused *every* save, including
the upload-window edit that was the only way to stop uploads before that
feature existed. Shipping it ahead of its migration would have left an
organizer with no way to stop an upload mid-event — strictly worse than
not deploying at all.

So, concretely:

- Validate a field only when it has a value to validate. Absent is not
  invalid.
- A boolean gate over a possibly-absent column has to state which way it
  fails, and should fail toward the pre-existing behavior. `count <
  undefined` is `false`, which silently disables whatever it guards.
- Do not reason about which half lands first. One push starts both, and
  the ordering is whatever the two build queues happen to do that day.
  A change that is only correct in one order is not correct.
- **A Production deployment lags its Preview by about a minute, so an
  early check reads as a failure that did not happen.** On the first
  push through the pipeline the same commit went to the feature branch
  and then to `main`. The Preview appeared at 14:17:08 and the
  Production deployment for the same commit at 14:17:52 — 44 seconds
  later. Checking in that gap showed only a Preview and an unchanged
  live site, which looks exactly like "production never built", and was
  wrongly recorded here as Vercel skipping a duplicate commit. It does
  not: both branches build, Preview and Production are separate
  deployments of the same SHA, and push order does not matter.
  Before concluding a deploy failed, confirm a deployment whose
  environment is Production has reached a terminal state, and compare
  what the live site serves. Absence a few seconds after a push is not
  evidence.
- A migration that fails leaves the code deployed anyway, because Vercel
  never hears about it. Supabase's documentation says a failed Migrate
  step skips the steps that depend on it; it says nothing about whether
  the database is left partially migrated, and nothing about rollback.
  So check that the Migrate step succeeded rather than inferring it from
  the site being up.
- Keep migrations idempotent, so re-running a partially applied batch is
  safe. Every migration to date is (`create table if not exists`,
  `create index if not exists`, `drop policy if exists` before each
  `create policy`, `create or replace` for functions, `on conflict do
  nothing` on the bucket insert). That convention is what made this
  switch safe: the migration history table was empty, because the first
  three were applied out of band, so connecting the repository re-runs
  all of them against live data.

**One deliberate exception was live from 2026-10-05**, and it is the
only one there has been: until `20261005000000` is applied, photo
deletion refuses rather than degrading. The argument for it, and why it
does not actually take away a capability that worked, is in "Reach
changes made outside a feature" above — read it there rather than
re-deriving it.

**Closed 2026-11-30.** The first push to reach the integration after it
was enabled (`30db4e1`) applied the pending migrations, including this
one. An owner then deleted a photograph and the file was gone
afterwards (Storage answered `NoSuchKey`). That one observation
confirms both the pipeline and the fix: nobody applied the migration by
hand, so only the integration can have put the policy there, and the
delete worked only because the policy was there. No exception to the
rule above is live now.

### Builds must not depend on the network (decided 2026-12-02)

**What happened.**
- On 2026-12-02 the Production build of `edeebc3` failed after 8 s with
  12 errors of the form `Module not found: Can't resolve
  '@vercel/turbopack-next/internal/font/google/font'`, followed by
  `next/font/google queries have exactly one entry`.
- That is Turbopack's way of reporting that it **could not download the
  Google font files** (Fraunces and Work Sans), which `next/font/google`
  fetches at every build.
- The same commit had built as a Preview two minutes earlier. A
  reviewer hit the same failure in the dev container the day before.
- The live site was unaffected, because Vercel kept serving the last
  good deploy, but the tile-shift fix (Feature 010 T5.5 item 1) did not
  go live.
- During a course weekend, an urgent fix could fail the same way.

**Rule.** A build fetches nothing from the network beyond `npm install`.

**Fonts are bundled.**
- The woff2 files live in the repository and are loaded with
  `next/font/local`.
- `next/font/google` is banned by an ESLint `no-restricted-imports` rule,
  so the dependency can't come back unnoticed.

*Rejected:*
- **Retrying failed builds**, because the failure is silent on GitHub
  (above) and nobody may be watching.
- **The `@fontsource` npm packages loaded from `node_modules`.** They work,
  but every font update would be a dependency bump, and the files are
  small enough to own.

**Also:** spec-only commits are no longer pushed to `main` on their own.
Each push is a Production build, and so another chance of a failed one.
Spec changes travel with the next code merge, or wait on the feature
branch.

- [x] **DEPLOY-1 Bundle the fonts.**
  1. **The files.** Commit woff2 files under `src/app/fonts/` for exactly
     what is loaded today:
     - Fraunces at 500, 600 and 700;
     - Work Sans at 400, 500, 600 and 700;
     - the **latin** subset only, as today (`subsets: ["latin"]`);
     - normal style.

     Take the same files Google serves: fetch the Google Fonts CSS API
     (`fonts.googleapis.com/css2?family=Fraunces:wght@500;600;700&display=swap`,
     and likewise for Work Sans) with a modern browser user agent, and
     download the latin `src` URLs. If Google serves one variable file
     for a family, commit that one file and declare the weight range.
     Commit each family's SIL OFL licence text beside the files.
  2. **`src/app/layout.tsx`** switches to `next/font/local`, keeping:
     - the CSS variable names `--font-fraunces` and `--font-work-sans`
       (`globals.css` depends on them);
     - `display: "swap"`;
     - a fallback-metric adjustment **of the same category as today's**.
       *Corrected 2026-12-02 (DEPLOY-1 review):* `next/font/local`
       defaults to `"Arial"` for every font, which is not equivalent for
       a serif. So Fraunces uses `adjustFontFallback: "Times New Roman"`
       and Work Sans keeps `"Arial"`, as `next/font/google` chose by
       category. Otherwise a first visit on a slow link could flip a
       heading from a sans fallback to Fraunces.

     No other file changes how fonts are named or used.
  3. **ESLint:** `no-restricted-imports` bans `next/font/google`, with a
     message pointing here.
  4. **Checks:**
     - `npm run lint`, `npm run build`, `npm test` and `npm run
       test:layout` (fully green; the layout check renders the real
       fonts);
     - **a build with fonts.googleapis.com and fonts.gstatic.com
       unreachable succeeds**, e.g. by pointing those hosts at
       127.0.0.1 for one run, so the build is proven not to fetch them;
     - **the same look:** one screenshot of a layout fixture page with
       the old Google fonts and one with the bundled fonts, at 390 px,
       with the text rendering identical or differing only by
       sub-pixel antialiasing. If the old build can't run here because
       the Google fetch fails, say so.
  5. A cold review, then merge. The Production deploy must reach
     `success`.

  **Done 2026-12-02, live as `e8bfdfc`.**
  - **The files:** one variable woff2 per family, as Google serves them
    (Fraunces 36,620 bytes, Work Sans 50,316 bytes), plus their OFL
    texts.
  - **The review: Go.**
    - **No network:** a build with only loopback succeeded, while
      `origin/main` failed the same test with "Failed to fetch Fraunces
      from Google Fonts".
    - **The look:** screenshots before and after were byte-identical.
    - **The fallback:** Fraunces now uses `"Times New Roman"`, per the
      corrected step 2. The generated CSS is `size-adjust: 126.68%`,
      `ascent-override: 77.2%`, `descent-override: 20.13%`.
  - **The deploy:** the Production deploy reached `success`, and that
    build also carried Feature 010's tile-shift fix (`414f8d8`).
  - **Checked live:** the login page preloads the two bundled files,
    served at their exact committed sizes, and references no Google
    font host.

## Framework specifics (Next.js 16)

These have each already caused a real bug in this codebase:

- Route middleware is `src/proxy.ts` exporting `proxy(request)`, not
  `middleware.ts`.
- A route's `params` is a `Promise` and must be awaited.
- React Compiler lint rules are enforced: no impure calls (`Date.now()`)
  in a render body, no ref mutation during render, no synchronous
  `setState` in an effect body. Use derived state, a ref, or a real
  subscription callback.
- A handler a `useEffect` depends on needs a stable identity, or the
  effect tears down every render.
- Don't get the origin from `window.location` in a client component to
  render something server-side too — it hydrates differently than it
  renders and React throws out the tree. Resolve it on the server from
  request headers and pass it down.

Read `node_modules/next/dist/docs/` before writing code against any of
this, per the repo's `AGENTS.md`.

## Realtime

Every realtime subscription is paired with a polling fallback, because a
screen or dashboard may be open for hours and a dropped socket must
self-heal. Two rules learned the hard way, and a third read from the
provider's documentation:

- **Counts come from the server, never from arithmetic on payloads.** A
  change arrives twice — once as the local optimistic update, once as
  the realtime echo — so anything that increments will double-count.
  *Amended 2026-12-06 (Feature 011 T4.5/T4.7):* a section may add 1 when
  it inserts a row it did not hold. Applying the row twice gives the
  same result, so the echo can't double it, and the server count
  corrects it within the debounce.
- ~~Never silently insert a new row into an already-loaded, paginated
  page.~~ **Amended 2026-12-06 (Feature 011 T4.7; Feature 004 §3's corrected box; live as `e499c73`):** a
  section's held cards are always the **start** of its sorted set. So a
  row that joins and sorts **at or before the last held card** is
  inserted in place, or it could never be reached: Load more only reads
  after the last card.
  - **The one exception:** in a **newest-first** view, a row that sorts
    **before the first** held card (a fresh arrival at the top) is not
    inserted. A fixed-height "N new · Show" line above the grid counts
    it, and a click reloads the first page.
  - Rows after the last held card change only the count, and Load more
    reaches them.
  - Inserted cards take the 400 ms settle rule.
- **A subscriber is not told when a row leaves its view.** Added
  2026-12-01 (Feature 011 design §1c), **read from the provider's
  documentation, ~~not yet observed here~~** *and observed for updates
  on 2026-12-06 (note below)*. Postgres Changes "authorizes
  every event against each subscriber", so an update that takes a row
  out of what the subscriber may read is not sent to it: a signed-out
  slideshow is never told a photo was rejected or taken off the TV,
  while the owner's screens are. Separately, RLS is not applied to
  deletions, but a deletion can be matched to a filter such as
  `event_id=eq.…` only when the table has replica identity full,
  which `photos` does not. So filtered subscriptions, the organizer's
  included, probably receive **no deletions at all**. Consequence:
  **design every removal around the poll.** It is the only path that
  reaches every screen, so its interval is the removal bound, and a
  poll made cheaper must still be able to report that a row has gone
  (Feature 008 §2b-i). ~~Feature 011 T4.3 observes this; correct this
  paragraph from what it finds.~~
  *Observed 2026-12-06 (Feature 011 T4.3, steps A2 and A6; Feature 014
  T5.4); recorded here 2026-12-10 (Feature 011 T3.1).*
  - **Updates behave as written.** On the TV opened from the owner's
    signed-in browser, a photo taken off the TV left within a second or
    two, by realtime. Its live `realtime.subscription` rows carried the
    `authenticated` role and the owner's `sub`. On a signed-out screen
    (a private window, role `anon`) it left only at the next refresh, up
    to the full 30 s.
  - **Deletions are still inferred.** The optional delete step (A5)
    passed: the photo was gone from both screens within ~30 s. Which
    path removed it was not recorded.
  - So the rule above stands: design every removal around the poll.
  *Added 2026-12-05 (Feature 014; live 2026-12-05 as `a9869f0`):* the slideshow's
  poll keeps that ability with a smaller answer. It reads the ids in
  the slideshow, paged past the row cap (Free-tier limits), fetches
  full rows only for ids the screen lacks, and applies the result
  through Feature 011's rotation. A hidden screen does not poll and
  polls at once on return, and **a poll unanswered for 25 s is
  abandoned**, because one poll runs at a time and a hung one would
  otherwise stop every later removal on a signed-out screen.
- **Broadcast for state that is not stored.** *Added 2026-12-03 (Feature
  012 §4a-§4d; ~~specced, not built~~ live since 2026-12-07 as `bfd7042`,
  corrected 2026-12-10).* The TV's "now showing" report is a
  Broadcast message on a private channel. It writes no row, so **there
  is nothing to poll, and it is the one subscription without a polling
  fallback**. In place of the poll:
  - **The sender re-sends** on every (re)join, and every 10 s when
    nothing changes. *Added 2026-12-07 (Feature 012 P16):* it sends
    only while its page is visible. A hidden TV is on no screen, so its
    silence is the true answer, and it sends at once on return.
  - **The receiver treats silence as an answer.** When nothing arrives
    for a set time, or the join is refused, it says the TV isn't
    reporting and points to the stored list, which keeps its own
    refresh.
  - **A receiver coming back into view forgets what it had**, because a
    sleeping phone's socket and clock cannot be trusted.
  - **Send only once the channel is joined.** realtime-js falls back to
    a REST endpoint for a `send()` on an unjoined channel, so an
    unguarded send becomes an HTTP request nobody designed for.

## Organizer screens on phones

Decided in Feature 010 (design §2-§4) for the review screen and the
event page, and binding on every organizer-facing screen after them,
including Feature 009's claim page, approver panel and approver views.
Moderation is increasingly done on phones: co-approvers use their own,
and the organizer's laptop is busy running the TV.

- **One boundary: Tailwind `lg` (1024px).** Below it a screen shows its
  phone layout. Feature 004 §6 chose `lg` for the event page; Feature
  010 §2 measured the review screen and found it needs the same.
- **Below it:** nothing scrolls sideways at 360 CSS px and up; every
  control has a touch target of at least 44 × 44 CSS px; a screen's
  primary actions are visible without scrolling.
- **No decision by gesture.** Approve has no undo (Feature 010, the
  organizer's decision 4), so decisions are taps on labelled controls,
  and a decision is accepted only on a photo that has loaded and been on
  screen briefly **each time it is shown** (Feature 010 US-43; P5 and P6
  confirmed 2026-12-01).
  *Added 2026-12-05 (Feature 015):* "briefly" runs from the moment the
  photo **appears**, including a photo fetched ahead, whose image has
  loaded before it is shown. Take "loaded" only from the element on
  screen, never from a preload.
- **Nothing moves under a finger.** A list whose tap acts on a photo
  marks an acted-on item in place rather than removing it, until the
  person refreshes (Feature 010 US-46; P10 confirmed 2026-12-01). That
  includes status lines: a "Refreshing…" or "Couldn't refresh" message
  must never push the list down.
  *Extended 2026-12-03 (Feature 012).* The refresh rule and the empty
  grid's top-up are built in its Merge A; the now row is Merge B, ~~not
  yet built~~ *live since 2026-12-07 as `bfd7042` (corrected
  2026-12-10)*. There are now
  three ways content can change under a tap, each with its own rule:
  - **Content that changes by itself** (the "On the TV now" row) keeps
    each item in its own place while it is shown, and is the same size
    in every state. A tap acts only on the item that was under the
    finger when it came down, and only if that item had been in place
    for a settle time (1 s).
  - **A list a refresh has just replaced** ignores taps for the
    decision rule's 400 ms.
  - **A grid that refills itself** does so only when it is empty, so
    nothing already shown moves. The new cards ignore decisions for
    400 ms.
  - *Added 2026-12-05 (Feature 013; Phase A live 2026-12-06 as `a225dca`, and its latest round as `7a2452c` the same day, corrected 2026-12-10), for the desktop
    grids:* **a card that slides** because another left or joined its grid
    (joined: Feature 011 T4.5/T4.7), for
    any reason including the person's own decision, ignores clicks on
    its buttons and selection box for 400 ms; the time is taken in a
    layout effect, so no click can see the new layout first. **A
    selection never moves the grid**: the selection control and the
    bulk actions share one fixed-height row above it.
    *Added 2026-12-11 (Feature 013 §15c, US-67; specced, build
    awaiting the organizer's agreement):* that row names its section
    and always says what is selected, "Nothing selected" included,
    with Clear right after it.
- Keyboard hints only at `lg` with a fine pointer.
- **Hide on a plain wrapper, never on a component class.** `.chip`,
  `.select-chip`, `.btn` and `.section-label` are unlayered CSS that set
  `display`, which defeats Tailwind's `hidden` and `lg:hidden` on the
  same element. Put `hidden` / `lg:block` / `max-lg:hidden` on a plain
  `div` around them. Hide the inactive width's heading with
  `display: none`, not `sr-only`, so a screen reader hears one heading.

## Bulk actions on photos nobody has looked at

*Added 2026-12-05 (Feature 013 §4a, P1, confirmed by the organizer
2026-12-06). Binding on every later feature that acts on many photos at
once, bulk download's selection included.*

- **An action over photos nobody has looked at may only take photos
  off the screen**: Take off TV (formerly "Remove from slideshow"), Reject, Delete. It never
  approves, restores or adds to the slideshow. Putting a photo in front
  of the room needs a person to have seen it (`CONSTITUTION.md`
  principle 1).
- **Why "add" is included:** the data cannot tell a photo curated off
  the TV from one pulled off it because it should not be there. Both
  are approved and out of the slideshow, so "put all of Friday back"
  would put back the pulled ones too.
- **"Seen" means its image loaded on the person's screen.** "Select
  all shown" selects only those; "select all matching" covers photos
  never loaded, so it gets only the actions above.
- **Such an action names its event first** (`event_id`) and carries the
  expected status in its filter, like every other decision (Access
  control rule 2; Feature 009 §6). The owner holds two events at once
  for the course, and RLS alone would let an unfiltered write reach
  both.
- **A bulk deletion never deletes by a filter.** *Added 2026-12-10
  (Feature 013 §7, Phase B).*
  - It reads the rows first, event first, and names their count.
  - The owner types that count back.
  - It deletes those rows by id, through `deletePhotos`, each group
    re-checked against the filter just before its files go.
  - A row that came to match after the read is never deleted, and one
    that stopped matching is left alone.

  The reason: a filtered `DELETE` would remove rows before their files,
  the order "Where the data lives" forbids. It would also act on
  whatever matches at that moment, not on what the owner confirmed.
- **Deleting 10 or more photos in one action asks for the typed count,
  by either path.** *Added 2026-12-11 (Feature 013 §15e, US-69, P15;
  specced, build awaiting the organizer's agreement).* Once every
  matching photo is on the page, a page selection and "all matching"
  are the same deletion, so the cheaper confirmation must not be the
  way round the dearer one. The threshold is provisional.

## Automated checks

> **Live service versions, read by the organizer 2026-12-06 (Project
> Settings → General → Service versions):** Postgres **17.6.1.166**,
> PostgREST **14.17**, Auth **2.199.0**. The dashboard offers an upgrade
> to Postgres 17.12.0.002. **Leave it until after the course** unless the
> provider forces it: it restarts the project, and nothing needs it.
> - `npm run test:db` runs the migrations on a local **Postgres 16**. The
>   SQL in this project uses nothing that differs between 16 and 17, and
>   the live reads (Feature 006 T3P.19 and its successor block, Feature
>   012 T0.3) check the hosted catalogue itself. Moving the harness to 17
>   is a nice-to-have, not a blocker.
> - The Data API's settings (incl. "Max rows") have moved under
>   **Integrations → Data API** in the dashboard
>   (`supabase.com/docs/guides/api/api-settings`, read 2026-12-06). Since
>   Feature 014 pages by count, every list the app reads is complete
>   whatever "Max rows" is set to, so reading it is no longer needed.

None of these runs against the live project, and none needs anyone to
sign in.

| Command | What it checks | Why it cannot touch production |
|---|---|---|
| `npm test` | Vitest unit tests of pure logic (`src/**/*.test.ts`), including the in-memory model of `photos` | No network at all |
| `npm run test:db` | Feature 009 T2.9: RLS policies, against a throwaway local Postgres with every migration applied twice. Also Feature 006's originals policies and functions, and `run.mjs`'s re-apply tests (an opened budget survives a re-run; the migration refuses a public `originals` bucket) | It starts its own cluster and is kept outside `supabase/migrations/` |
| `npm run test:layout` | Feature 010 §7: phone and desktop layout, in Playwright, against fixture pages with synthetic data. **Built 2026-12-01** (325 rows) | The fixture routes exist only in a build made with `SCOUTEVENT_FIXTURES=1`, which deployments never set; that build's Supabase URL is a `.invalid` host; and the browser fails any request to any other host |

A new check that needs real data should follow the same rule:
synthetic data, a store of its own, and no path to the live project.
Never point a check at production to save setting one up.

*Added 2026-12-03 (Feature 012 §7).* The realtime fake is built in
Merge A; the policy cases come with Merge B. *(2026-12-10: Merge B is
live since 2026-12-07, so the stub and its policy cases are in
`test:db`. The live check below, T9.4, is still open.)* Two things
reach further without breaking that rule.
- **`test:layout` gains a realtime fake** on the socket itself
  (`test/layout/realtime.ts`). It is **silent by default**, so no
  existing row changes. A row that needs it switches it on to answer
  joins, push `photos` changes and broadcasts, and record what the page
  sends. Its wire format is read from the installed realtime-js, and
  its header names the version. A REST broadcast is not answered, so
  an unguarded send fails the row.
- **`test:db` gains a stub of the provider's `realtime` schema**: the
  messages table, its grants, and `realtime.topic()`. They are copied
  from a read-only query of the live project, made by the organizer in
  the SQL editor, so that channel policies can be tested locally.
  Like the other stubs, it says it is not the provider's schema.
- **Who sends and who receives on the channel is checked once on the
  live project** (Feature 012 T9.4), because no local check can see the
  provider's enforcement. That check uses a one-off script run by hand,
  never by a command in this table.

*Added 2026-12-05 (Features 013-015; the row cap built with Feature 014, live 2026-12-05; ~~the rest specced, not built~~; corrected 2026-12-10: the event lock was built with Feature 013 Phase A and the image log with Feature 015, both live 2026-12-06).* The fake
gets closer to the provider in two ways, and records one more thing:
- **The row cap.** Every `photos` read returns at most 1,000 rows, its
  count unaffected, as the provider does by default (Free-tier limits).
  An existing row that fails under it was relying on more than
  production returns.
- **The event lock.** A `photos` update with neither an `id` filter
  nor an `event_id` filter is answered 400, as an `events` update
  without an `id` already is.
- **Image requests are logged** as they arrive, so a row can say which
  photos were fetched ahead.

*Added 2026-12-10 (Feature 013 Phase B, specced, not built).* The fake
answers deletion: Storage `remove()` for both buckets, `photo_originals`
and `orphan_originals`. A `photos` DELETE without an `id` filter is a
400, the event lock's delete half. `test:db` gains one case that walks
each request a deletion makes, as a co-approver, a session holding no
place, another account and a visitor, with the owner as the contrast.
