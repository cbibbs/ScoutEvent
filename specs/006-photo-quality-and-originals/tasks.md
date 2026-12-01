# Tasks: Photo Quality & Keeping Originals

Each task is checked off `[x]` only once actually implemented (and,
where applicable, verified) — per `specs/CONSTITUTION.md`.

**Decision made (design §1a):** originals go to Cloudflare R2; display
copies stay in Supabase Storage. Both halves follow one rule — image
bytes live with the rule that decides who may read them, unless egress
makes that impossible. Originals are the only case where it does: a bulk
download is ~1.2GB against a monthly allowance since **verified as
5GB, not the 2GB carried here** (Feature 008 §0) — and at the 1500-photo
scale of a real course it is ~6GB, which exceeds the whole allowance on
its own, so the conclusion is unchanged and strengthened. No cache can
help. Display copies stay because their access rule is live RLS that R2
cannot see, and because the projector must not gain a second vendor it
can die on. Their egress, once measured, was never the pressure it
looked like (design §1b) — which is why the decision does not rest on
it.

**Also decided (design §6):** display copies stop being public-read —
private Supabase bucket, reads through RLS-gated signed URLs. **Not
built here.** It touches the read path of every screen and has its own
hard problem (an unattended slideshow re-minting signatures), so it is
its own feature; `CONSTITUTION.md` open decision 1 tracks it. Nothing in
this feature may be read as re-endorsing public-read display copies.

Phases 1-2 (Fast and Sharp) touch neither store's arrangement and can
ship independently of the R2 work.

**Amended 2026-11-30: originals are required for the Wood Badge course,
and where they live depends on the plan** (design §1a, "on a paid
plan"; Feature 008 §15c). The course needs Archive mode live for both
of its events from 2027-02-05, and **cutting it is no longer an
option**. Which store gets built is decided by the plan decision
(Feature 008 §11c, by 2026-12-11 at the latest).
**Decided 2026-11-30: Pro** (`CONSTITUTION.md` row 7). **Build Phase
3P.** The R2 bullet below describes the rejected branch, and Phase 0,
T3.2 and T4.3 are not built for the course:

- **Pro:** originals go to a **private Supabase bucket** (Phase 3P
  below). Phase 0 and T3.2 (R2 setup and the signing endpoint) are not
  built for the course.
- **Free:** originals go to **R2**, as originally designed (Phases 0 and
  3, plus T4.3). T0.1 is urgent.

**Either way, before the course:** T1.1-T1.3 (schema, applied through
the push-to-`main` pipeline rather than by hand, and the setting);
T3.1, T3.3, T3.4, T3.5 (the attach function, sequencing, failure
tolerance, and no screen loading an original); and the new **T3.6/T3.7**
(deleting an original, and the authenticated existence check that
needs). Phase 2 (Sharp) is **not** needed. Archive's display copy stays
1600 px, and Feature 008 §3 still says not to enable Sharp. Dates are
in Feature 008 §15f (C7, C8, C8F). There is no backlog of existing
photographs to migrate: the organizer confirmed none were taken at the
staff weekends.

**One fact to confirm before Phase 0:** whether R2 requires a payment
method on file within the free allowance, and whether exceeding 10GB
refuses writes or silently bills. The constitution forbids silently
incurring charges. **If it bills silently: do not use R2, and cut
Archive mode from this feature** — ship Phases 1-2 only, and do not fall
back to putting originals in Supabase Storage, which reintroduces both
problems R2 was chosen to solve (design §1a, "what this costs").

## Phase 0 — R2 setup (design §1a)

Only blocks Phase 3. Phases 1-2 can proceed in parallel.

- [ ] T0.1 Confirm the billing question above before doing anything
      else. **Hard gate**: no bucket, no credentials, no endpoint code
      until it is answered, and the answer is recorded in design §1a
      rather than remembered. A "silently bills" answer cuts Phase 3 and
      Archive mode rather than being worked around.
      **Amended 2026-11-30.** "Cuts Archive mode" is no longer available
      for the course (design §1a, "on a paid plan"). **Due Fri
      2026-12-11 if the free branch is still in contention** (Feature
      008 T5.10). It is moot if Pro is decided first. **Moot for the
      course: Pro decided 2026-11-30.** It still gates R2 for any
      future free-plan event. If the answer is
      "bills past 10 GB", the free branch proceeds only on the owner's
      recorded principle-4 decision accepting it, bounded by T4.3's
      ceiling at ~8.5 GB and by billing alerts. Otherwise the course
      needs Pro.
- [ ] T0.2 Create the R2 bucket (private, no public access), an API
      token scoped to just that bucket, and a CORS rule permitting `PUT`
      from the app's origins. The CORS rule is easy to forget and fails
      only in the browser, never in server logs.
- [ ] T0.3 Add the credentials to Vercel environment variables and
      `.env.example`, and document the setup in the README beside the
      existing Supabase steps.
- [ ] T0.4 Confirm the Supabase egress accounting, for headroom rather
      than for the §1a decision, which no longer rests on it (design
      §1b): the **current** free allowance (the specs have carried 2GB
      since Feature 001 and the published figure has moved), whether a
      `304` revalidation is billed as a request, and whether CDN-cached
      bytes count as egress. Record the answers in `specs/PROJECT.md`'s
      free-tier table. Gates nothing.

      **Partially answered by Feature 008** (§0, 2026-10-04): the free
      allowance is **5GB/mo**, not 2GB, and a **separate 5GB cached-egress
      meter** exists that this task did not know to ask about.
      `specs/PROJECT.md`'s table is updated. The other two halves — is a
      `304` billed, and which meter do CDN-served bytes land on — remain
      open and are now decision-relevant rather than merely interesting:
      Feature 008 T0.4 asks them of the documentation and T2.2 measures
      them. Do not tick this box until those land.

## Phase 1 — Schema & settings (US-18)

- [ ] T1.1 Migration: `events.photo_quality` (`fast`/`sharp`/`archive`,
      default `fast`), `photos.original_path`, `photos.original_bytes`,
      `photos.display_bytes` (design §2).
- [ ] T1.2 Apply to the live Supabase project and verify, same method as
      Features 001/002.
- [ ] T1.3 Quality control in `EventSettingsForm`, worded by outcome
      ("sharp on a normal screen" / "sharp on a 4K screen" / "keeps the
      original") with the rough photos-per-GB figure beside each
      (US-18, design §1).

## Phase 2 — Display sizing (US-18)

- [ ] T2.1 `UploadForm` reads the event's mode and compresses to 1600px
      or 2560px accordingly; record `display_bytes` (design §1, §2).
- [ ] T2.2 Confirm the mode change applies only to new uploads and
      nothing retroactively rewrites existing photos (US-18).
- [ ] T2.3 **Determine the storage origin's cache-control rule, and
      whether anything we control reaches it** (design §1b, US-20).
      Already established and recorded there, so do not redo it: every
      object stores `cacheControl: max-age=3600`, every object is served
      `no-cache`, and the override is **not** a bucket/project setting
      (no such column exists on `storage.buckets`), **not** the
      public-object endpoint (the authenticated path serves the same
      header), and **not** the CDN edge (a `cf-cache-status: MISS`
      response still carries it). The header comes from the storage API
      origin.

      What is left is narrow. Check first the unverified lead in §1b:
      that Supabase's Smart CDN uses the stored `cacheControl` as the
      **edge** TTL while deliberately serving browsers `no-cache` so
      replacements propagate. If that is the mechanism, the stored value
      is working as designed and there may be no remedy available on
      this plan.

      **This is a documentation/support question, not an experiment** —
      the observable behaviour has already been measured about as far as
      it can be from outside. Answer it against Supabase's own docs, and
      if they do not settle it, ask Supabase support; do not keep
      probing. **Timebox it**: if neither settles it, record "origin
      behaviour, undocumented, treat as unavailable" in §1b and let T2.4
      close on the third branch. An unanswerable question should end as
      a recorded answer, not as an open task.
- [ ] T2.4 Apply the remedy T2.3's answer implies, and verify it by the
      `cache-control` header **actually served to a browser** for a
      freshly uploaded photo — not by confirming an argument was passed,
      which is exactly the check that would pass today while changing
      nothing (design §1b, US-20).
      - *Per-object* — **now unlikely** on T2.3's evidence: set
        `cacheControl: "31536000, immutable"` on the display-copy upload
        in `UploadForm`, for all three quality modes. Existing objects
        keep their current behaviour until re-uploaded, which the app
        never does; a metadata backfill is possible and out of scope.
      - *Server-side but reachable* — **this is not a `UploadForm`
        change at all**: a project or platform setting, with a different
        shape, different review, and probably a README/setup step beside
        the existing Supabase ones.
      - *Not available on this plan* — close T2.4 as "not possible" with
        the reason recorded in §1b. That is a legitimate outcome; do not
        invent a workaround to avoid it. The underlying risk does not
        close with the task: design §1b names client-side preloading of
        the next slide as the direction to spec instead, deliberately
        not designed here.

      Record which of the three it turned out to be.
      **Priority is unchanged, and the justification is reliability, not
      bytes.** Bandwidth is already near the floor because `no-cache`
      plus an `ETag` yields zero-byte `304`s; what the current header
      costs is a network round trip to origin on *every slide advance*,
      which on a congested venue network is a projector stalling between
      slides. That cost is real whatever the cause turns out to be — the
      finding makes the fix harder to get right, not less necessary.

## Phase 3 — Originals (US-19)

- [ ] T3.1 `attach_photo_original()` RPC with the write-once, time-window
      and path guards, plus the server-side ceiling check (design §3, §5).
- [ ] T3.2 Signing endpoint (`POST /api/originals/sign`): gate on event
      exists + mode is `archive` + upload window open, choose the object
      key server-side, cap content length, pin content type, short
      expiry, refuse at the ceiling (design §3a). This is the app's most
      exposed surface — anonymous callers can reach it — so it gets its
      own review pass.
- [ ] T3.3 Upload sequencing: display copy → `submit_photo()` →
      presigned PUT to R2 → `attach_photo_original()`, so the photo is
      live before the archive copy is attempted (design §3).
- [ ] T3.4 Archive-copy failure is non-fatal and non-alarming — the
      photo stays, the guest is not shown an error for it (US-19).
- [ ] T3.5 Audit that no screen loads `original_path`: slideshow, review
      queue, one-at-a-time, and all library grids stay on
      `storage_path` (design §4). Check `PhotoManager.tsx`,
      `ReviewQueue.tsx` and `Slideshow.tsx` specifically — all three
      build image URLs from `storage_path` today and are where a
      well-meaning "show the full-quality one" change would land.

## Phase 3 additions — needed on either store (added 2026-11-30)

- [ ] T3.6 **Deleting a photograph deletes its original** (design §1a,
      "a gap in both versions"; requirements US-20, last clause). Order:
      original, then display copy, then row, each object confirmed gone
      before the row goes. Bulk delete reports per-photo outcomes, as
      the display-copy delete already does (Feature 004 design §2,
      superseded sketch). Owner-only, like every delete (Feature 009
      §0a).
- [ ] T3.7 **An authenticated "is this object gone?" check** that tells
      *no such object*, *denied* and *transport failed* apart, made as
      the owner. The public-endpoint probe cannot see into a private
      bucket or R2. Built here once. The display-copy privacy feature
      reuses it (design §6; `PROJECT.md`, "Where the data lives").

## Phase 3P — Originals in a private Supabase bucket (Pro only; added 2026-11-30)

Replaces Phase 0 and T3.2 when the project is on a paid plan for the
course (design §1a, "on a paid plan").

- [ ] T3P.1 Migration: bucket `originals`, **`public = false`, asserted**
      (fail the migration if it is public), with its own
      `file_size_limit` and allowed MIME types. Idempotent, like every
      migration here (`PROJECT.md`). It ships through the push-to-`main`
      pipeline.
- [ ] T3P.2 **Originals budget: a byte ceiling, not a flag.** It is an
      operator-set number of bytes, default 0 (closed), not writable by
      `anon` or `authenticated`, and readable by the write predicate
      below. *Clarified 2026-11-30:* only a byte ceiling protects the
      shared 1 GB while a small value is open on the free plan.
      Lifecycle for the course (Feature 008 §15k): **a small value
      (min(150 MB, 700 MB − baseline)) on the free plan for the
      pre-upgrade test (Feature 008 T6.9), back to 0 by 2027-01-20,
      ~12 GB right after the upgrade on 01-22 (T5.9), and 0 before the
      downgrade (T7.3).**
- [ ] T3P.3 INSERT policy on `storage.objects` for `bucket_id =
      'originals'`, `to anon, authenticated`. It calls a `security
      definer` predicate: the event in the first path segment exists,
      is `archive`, its window is open, it is not paused, and **the
      bytes already stored in `originals`, summed from the objects' own
      metadata so that orphans count, are below the budget**. The
      incoming object's size is assumed not to be visible to the
      policy (Feature 008 §15d, A16), so the cap can be overshot by at
      most (uploads in flight) × (the bucket's per-object limit). Keep
      that limit modest (~25 MB, under the free plan's single-upload
      cap, A15). Exercise a refusal for each condition against the live
      project (PROJECT.md, Access control rule 4: a policy's text is
      not evidence). On the free plan before the upgrade, this is
      Feature 008 T6.9.
- [ ] T3P.4 SELECT and DELETE policies for `originals`: **owner identity
      match only** (`organizer_id = auth.uid()`, as `20261005000000`),
      never `can_moderate_event()`. Verify that a co-approver session
      is refused both, once Feature 009 exists.
- [ ] T3P.5 `attach_photo_original()`'s path guard names this bucket's
      path shape. Upload sequencing (T3.3) writes to this bucket with the
      guest's anonymous client. No route handler.
- [ ] T3P.6 Owner download: a short-lived signed URL per original,
      minted on an explicit action, and never embedded in a cached page
      (design §6's rule for originals, unchanged).
- [ ] T3P.7 With the budget closed, confirm an Archive upload still
      succeeds as a photograph and simply has no original (US-19, and
      requirements US-20's "refuse to keep them").
- [ ] T3P.8 **The budget sum fails closed** (design §1a, the box added
      2026-12-01). `originals_upload_allowed()` and
      `attach_photo_original()` refuse unless the executing role has
      `rolbypassrls` or `rolsuper`.
      - Harness case: re-own both functions to a role without
        BYPASSRLS, open the budget, and expect a refusal. Today that
        case would wrongly succeed with a sum of 0.
      - Live, read-only, after the migration applies: the owner and
        `rolbypassrls` query in that box.
      - Added before the first review, in the same unmerged file.
- [ ] T3P.9 **`display_bytes` has no writer** (found 2026-12-01).
      `submit_photo()` does not take it, and T2.1, which was to record
      it, is not built for the course. Decide in T4.1 whether to record
      it at upload or derive display usage from `storage.objects`
      metadata, as the budget does. Until then the column stays null.
      Not on the critical path: T4.1 is storage *visibility*.

## Phase 4 — Storage visibility (US-20)

- [ ] T4.1 Per-event usage from `display_bytes` + `original_bytes`, shown
      on the manage page beside the existing counts (design §5).
- [ ] T4.2 Warn visibly as usage approaches the free allowance, while
      uploads still work (US-20).
- [ ] T4.3 At the ceiling, stop saving originals while display copies
      keep uploading — enforced in the RPC, not only in the client
      (US-20, design §5).
      **Free branch of the course: required** (ceiling ~8.5 GB). On Pro
      its role passes to T3P.2's budget. T4.1/T4.2 are not needed for
      the course: the dashboard serves.

## Phase 5 — Verify

- [ ] T5.1 Build/lint clean.
- [ ] T5.2 Live check of each mode end to end: upload in Fast, Sharp and
      Archive; confirm the stored object sizes match expectations, the
      slideshow and grids still load the display copy in every mode, and
      an original lands only in Archive.
- [ ] T5.3 Deliberately fail the original's upload (offline mid-upload)
      and confirm the photo survives, appears in review, and shows no
      error to the guest.
- [ ] T5.4 Confirm the 4K claim rather than trusting the arithmetic:
      view a Sharp photo and a Fast photo on a 4K display and check the
      difference is real and worth the storage.
- [ ] T5.5 Measure the slideshow's read path rather than assuming it —
      the last assumption here was wrong in both directions (design
      §1b). With a slideshow running over several full passes, on a
      **throttled** connection (devtools "Slow 3G" or similar), record
      for photos already shown: (a) how many requests reach origin per
      slide, (b) how many bytes each transfers, and (c) whether any
      slide visibly stalls or blanks while a request is in flight. The
      pass condition is **(a) going to zero for already-seen photos
      after T2.4**, not a byte count — bytes were already near the floor
      because of `304`s. Write the numbers into this file rather than
      ticking the box bare. Run it against a photo uploaded *after*
      T2.4, since if the remedy turns out to be per-object it will not
      affect the existing library. **If T2.4 closed as "not possible"**,
      this task does not fail — it changes job: record (a), (b) and (c)
      as the measured residual risk an event carries on a bad network,
      so the decision to live with it is made against numbers.
- [ ] T5.6 Redeploy to production.

## Depends on / pairs with

- [ ] Bulk ZIP download (deferred since Feature 001 §7) — originals are
      only worth keeping if there's a way to get them out; schedule with
      this (design §7).
      **Scheduled 2026-11-30** for the course: specced by 2027-02-12,
      live by 02-26, between the two sessions, exercised on event 1's
      originals before S2 (Feature 008 §8a, §15f W1). It must read
      originals from whichever store the plan decision chose.
- [x] Private storage + signed URLs **for originals** — resolved by
      choosing R2 (design §1a, §6). Originals are private by
      construction: no public URL exists for one.
- [ ] Private storage + signed URLs **for display copies** — the
      direction is decided (design §6: private Supabase bucket, reads
      signed under the existing RLS predicate), the work is not done and
      is not in this feature. Its own feature; `CONSTITUTION.md` open
      decision 1 holds the entry. Until it ships, every display copy
      ever uploaded stays permanently fetchable by URL, including after
      rejection — which is the state Feature 001 §3 accepted and this
      project has now decided against.
      **Two things that feature must carry, added 2026-10-05 (design
      §6):** (1) it must replace the photo-delete path's
      public-endpoint existence probe with an authenticated one **in
      the same change as the bucket flip**, or deletion stops working
      the moment the bucket goes private — silently, with every probe
      returning "unknown"; (2) its mirrored SELECT policy on
      `storage.objects` is **in addition to**, not a replacement for,
      the owner SELECT policy added by `20261005000000`. Decide
      explicitly whether to keep both or fold them, and say which.
