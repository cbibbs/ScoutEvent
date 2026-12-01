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
needs). *(Amended 2026-12-01: on Pro there is no attach function. T3.1
is replaced by T3P.13-T3P.15, which reserve the original at submission
(design §3b).)* Phase 2 (Sharp) is **not** needed. Archive's display copy stays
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

- [x] T1.1 Migration: `events.photo_quality` (`fast`/`sharp`/`archive`,
      default `fast`), `photos.original_path`, `photos.original_bytes`,
      `photos.display_bytes` (design §2).
      *Amended 2026-12-01:* on Pro, `photos` gains only `display_bytes`.
      An original's name lives in `photo_originals` (design §2's box,
      §3b; T3P.13).
- [x] T1.2 Apply to the live Supabase project and verify, same method as
      Features 001/002.
      *Amended 2026-12-01:* on Pro, the verification is T3P.19's
      read-only block.
- [ ] T1.3 Quality control in `EventSettingsForm`, worded by outcome
      ("sharp on a normal screen" / "sharp on a 4K screen" / "keeps the
      original") with the rough photos-per-GB figure beside each
      (US-18, design §1).
      **Added 2026-12-01 (review finding 10): the column may not exist
      yet.** `photo_quality` is `undefined` at runtime until the
      migration applies, whatever `types.ts` says (T3P.17 makes the type
      optional). Two rules (PROJECT.md, "Migrations and deploy order"):
      - Read a missing value as `fast`, everywhere.
      - When the value was missing at load, render the control as "not
        available yet", and **leave `photo_quality` out of the save
        entirely**. An update naming a column that does not exist
        fails the whole save, which would take away every other
        setting, Feature 007's bug again.
      Test both with a component or unit test. "Absent" here means the
      property is missing, not `null`.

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
      **Superseded on Pro, 2026-12-01** (design §3b; T3P.13-T3P.15).
      There is no attach: the submission reserves the original's name,
      and the upload is the attach. Its guards are now carried by the
      reservation. The ceiling is checked once, by the INSERT policy. As
      written, this task stays only for the R2 branch, which must adopt
      the same binding (design §3b, last paragraph).
- [ ] T3.2 Signing endpoint (`POST /api/originals/sign`): gate on event
      exists + mode is `archive` + upload window open, choose the object
      key server-side, cap content length, pin content type, short
      expiry, refuse at the ceiling (design §3a). This is the app's most
      exposed surface — anonymous callers can reach it — so it gets its
      own review pass.
- [ ] T3.3 Upload sequencing: display copy → `submit_photo()` →
      presigned PUT to R2 → `attach_photo_original()`, so the photo is
      live before the archive copy is attempted (design §3).
      **Amended 2026-12-01: on Pro the sequence is** (design §3b, and
      §3's box):
      1. Read the event fresh, as `UploadForm` already does, **with
         `select("*")`**. Never name `photo_quality` in a select list:
         before the migration, a missing column fails the whole read,
         and that would silently switch off the advisory window and
         limit check. Missing means `fast`.
      2. Compress and upload the display copy, unchanged.
      3. If the mode is `archive`, call `submit_photo_with_original`
         with the same five arguments `submit_photo` takes. Otherwise
         call `submit_photo`, exactly as today.
         - If the new call fails with code **`PGRST202`** (function
           not found), it did not run. Call `submit_photo` with the
           same arguments, and keep the photo without an original.
         - Any other error came from `submit_photo` inside it. Handle
           it exactly as today, with the same messages and the same
           non-retryable "full" case. **Never submit a second time.**
           Match on the error code, not the message.
      4. The photo is done ("Uploaded ✓") here. Its status never waits
         for the original.
      5. If a name came back, queue the untouched original file for
         the `originals` bucket at **exactly that name**, with `upsert:
         false` and the file's own content type. Never call
         `attach_photo_original`: it does not exist.
      6. Start the originals queue only when no display copy in the page
         is still being prepared, uploaded or submitted. Upload one
         original at a time. A display copy picked later goes ahead of
         any original that has not started yet.
      7. An "already exists" answer for that name can only be this
         page's own earlier attempt whose reply was lost. Count it as
         success.
      Unit-test the decision logic (mode, error code, queue order)
      without a network.
- [ ] T3.4 Archive-copy failure is non-fatal and non-alarming — the
      photo stays, the guest is not shown an error for it (US-19).
      *Amended 2026-12-01:* the photo's retry button re-runs only the
      photo's own pipeline, and never re-sends an original on its own.
      The original may be retried once, quietly, at the same name while
      its reservation is under an hour old. After that it is given up
      without a message.
- [ ] T3.5 Audit that no screen loads `original_path`: slideshow, review
      queue, one-at-a-time, and all library grids stay on
      `storage_path` (design §4). Check `PhotoManager.tsx`,
      `ReviewQueue.tsx` and `Slideshow.tsx` specifically — all three
      build image URLs from `storage_path` today and are where a
      well-meaning "show the full-quality one" change would land.
      *Amended 2026-12-01:* on Pro, also check that nothing but the
      owner's download (T3P.6) and deletion (T3.6) reads
      `photo_originals` or the `originals` bucket.

## Phase 3 additions — needed on either store (added 2026-11-30)

- [ ] T3.6 **Deleting a photograph deletes its original** (design §1a,
      "a gap in both versions"; requirements US-20, last clause). Order:
      original, then display copy, then row, each object confirmed gone
      before the row goes. Bulk delete reports per-photo outcomes, as
      the display-copy delete already does (Feature 004 design §2,
      superseded sketch). Owner-only, like every delete (Feature 009
      §0a).
      **Amended 2026-12-01: on Pro** (design §3b, "Deleting a photo
      whose original is still uploading"):
      - Read the original's name from `photo_originals` before deleting
        anything. No row means no original, so go straight to the
        display copy.
      - If that read fails because the table does not exist (PostgREST
        `PGRST205`, or `42P01`), the migration has not applied and no
        original can exist. Proceed as today. **Any other error keeps
        the photo**, as an "unknown" probe does. A failed read treated
        as "no original" would cascade the reservation away and strand
        the original for good (principle 2).
      - A name whose object was never uploaded comes back as "no such
        object" from T3.7. That counts as gone.
      - After the row is deleted (which deletes the reservation), check
        the name once more and delete anything that landed. Write the
        residual in the code comment: an upload already past its check
        can land after this check, and the retention sweep catches it.
- [ ] T3.7 **An authenticated "is this object gone?" check** that tells
      *no such object*, *denied* and *transport failed* apart, made as
      the owner. The public-endpoint probe cannot see into a private
      bucket or R2. Built here once. The display-copy privacy feature
      reuses it (design §6; `PROJECT.md`, "Where the data lives").

## Phase 3P — Originals in a private Supabase bucket (Pro only; added 2026-11-30)

Replaces Phase 0 and T3.2 when the project is on a paid plan for the
course (design §1a, "on a paid plan").

> **Status of the database half, 2026-12-01: reworked, reviewed, and
> merged to `main`.**
> The first cold review found that nothing tied an original to the
> guest who submitted the photo. T3P.10-T3P.17 reworked the design
> (§3b) **in the same file**, which was possible only because it was
> unmerged. T3.1 and T3P.5 are superseded by T3P.13-T3P.15.
> - **The run.**
>   - T3P.11 kept the harness at 103 of 103.
>   - T3P.12's red phase: 28 failing, 79 passing (14 new cases, 14
>     changed).
>   - Each case turned green at the task that names it.
>   - Final: **107 of 107**, with mutation checks per guard.
>   - Two T3P.7 edits beyond T3P.12's literal list are signed off as
>     forced by the redesign: an assertion on removed columns now
>     asserts `count(*) from photo_originals = 0`, and an expected count
>     went 5 → 6 for the extra null submission. The review confirmed
>     neither weakens the case.
> - **T3P.18, cold review: Go.** About 14 mutations, each caught. Its
>   findings are T3P.20-T3P.23 below; none blocked the merge.
> - **The file is now frozen.** Any further change needs a new
>   migration, and a changed signature needs an explicit `drop`.
> - **Ticking.** T3P.11-T3P.17 are ticked. The live-facing tasks (T1.1,
>   T3P.1-T3P.4, T3P.7, T3P.8) are ticked only when T3P.19 passes on the
>   live project.
> - **Not built:** nothing in `src/` calls any of this yet. The client
>   half (T1.3, T3.3-T3.7, T3P.6) is not built, and the budget stays at 0.

- [x] T3P.1 Migration: bucket `originals`, **`public = false`, asserted**
      (fail the migration if it is public), with its own
      `file_size_limit` and allowed MIME types. Idempotent, like every
      migration here (`PROJECT.md`). It ships through the push-to-`main`
      pipeline.
- [x] T3P.2 **Originals budget: a byte ceiling, not a flag.** It is an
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
      *Amended 2026-12-01:* the predicate also requires a reservation
      for the name, under an hour old, in its photo's event's folder
      (T3P.15). An object of unknown size counts at the bucket's limit
      (T3P.16). The overshoot bound, and why one holder of the anon key
      can still open many uploads, is in design §3b, "The budget".
- [ ] T3P.4 SELECT and DELETE policies for `originals`: **owner identity
      match only** (`organizer_id = auth.uid()`, as `20261005000000`),
      never `can_moderate_event()`. Verify that a co-approver session
      is refused both, once Feature 009 exists.
- [ ] T3P.5 `attach_photo_original()`'s path guard names this bucket's
      path shape. Upload sequencing (T3.3) writes to this bucket with the
      guest's anonymous client. No route handler.
      **Superseded 2026-12-01** (design §3b): the path guard is now the
      reservation. The name is chosen by the server inside the photo's
      event, and the INSERT policy checks it (T3P.15). "No route
      handler" stands.
- [ ] T3P.6 Owner download: a short-lived signed URL per original,
      minted on an explicit action, and never embedded in a cached page
      (design §6's rule for originals, unchanged).
      *Amended 2026-12-01:* the name comes from `photo_originals`. It
      has no file extension, so give the download a filename with one
      taken from the object's stored content type. Next to the download,
      say that reviewers saw the display copies, not the originals
      (requirements US-19, added 2026-12-01; design §3b).
- [ ] T3P.7 With the budget closed, confirm an Archive upload still
      succeeds as a photograph and simply has no original (US-19, and
      requirements US-20's "refuse to keep them").
- [x] T3P.8 **The budget sum fails closed** (design §1a, the box added
      2026-12-01). `originals_upload_allowed()` and
      `attach_photo_original()` refuse unless the executing role has
      `rolbypassrls` or `rolsuper`.
      - Harness case: re-own both functions to a role without
        BYPASSRLS, open the budget, and expect a refusal. Today that
        case would wrongly succeed with a sum of 0.
      - Live, read-only, after the migration applies: the owner and
        `rolbypassrls` query in that box.
      - Added before the first review, in the same unmerged file.
      - *Amended 2026-12-01:* attach is gone (design §3b). The guard
        now covers `originals_upload_allowed()` and, through it,
        `submit_photo_with_original()`. The harness case changes in
        T3P.12, and the live query is T3P.10 row 3 plus T3P.19 rows
        01-04.
- [ ] T3P.9 **`display_bytes` has no writer** (found 2026-12-01).
      `submit_photo()` does not take it, and T2.1, which was to record
      it, is not built for the course. Decide in T4.1 whether to record
      it at upload or derive display usage from `storage.objects`
      metadata, as the budget does. Until then the column stays null.
      Not on the critical path: T4.1 is storage *visibility*.

### Rework after the cold review (added 2026-12-01; design §3b)

In order. All of it goes in `20261201000000_originals_capture.sql`,
`test/db/` and `src/lib/supabase/types.ts`. There is **no new
migration file**: this one is unmerged. T3P.10 and T3P.19 are the
organizer's, read-only, in the SQL editor. The rest is the
implementer's.

- [x] T3P.10 **Live, read-only, before merging: what the migration will
      meet.** The organizer runs this in the SQL editor. It does not
      depend on the migration, and it is best run before T3P.11 starts,
      because a "no bypass" answer changes the design.
      ```sql
      select '1 originals bucket exists' as item, count(*)::text as result, '0' as expected
        from storage.buckets b where b.id = 'originals'
      union all
      select '2 role ' || r.rolname, 'super=' || r.rolsuper || ' bypassrls=' || r.rolbypassrls,
             case r.rolname when 'postgres' then 'bypassrls=true or super=true' else '(record it)' end
        from pg_roles r where r.rolname in ('postgres', 'supabase_admin', 'supabase_storage_admin')
      union all
      select '3 who applied Feature 009: owner of ' || p.oid::regprocedure::text,
             pg_get_userbyid(p.proowner) || ' super=' || r.rolsuper || ' bypassrls=' || r.rolbypassrls,
             'bypassrls=true or super=true (record the owner)'
        from pg_proc p join pg_roles r on r.oid = p.proowner
       where p.pronamespace = 'public'::regnamespace and p.proname = 'rotate_approver_link'
      union all
      select '4 that owner can read ' || v.rel,
             has_table_privilege(pg_get_userbyid(p.proowner), v.rel, 'select')::text, 'true'
        from pg_proc p
       cross join (values ('storage.objects'), ('storage.buckets')) v(rel)
       where p.pronamespace = 'public'::regnamespace and p.proname = 'rotate_approver_link'
      union all
      select '5 size is a JSON ' || coalesce(jsonb_typeof(o.metadata -> 'size'), 'MISSING') || ' in ' || o.bucket_id,
             count(*)::text || ' objects', 'only "number" rows'
        from storage.objects o group by o.bucket_id, jsonb_typeof(o.metadata -> 'size')
      union all
      select '6 migration 20261201000000 recorded', count(*)::text, '0'
        from supabase_migrations.schema_migrations m where m.version = '20261201000000'
      order by 1;
      ```
      **Result, 2026-12-01, run by the organizer: every row as
      expected.**
      1. Row 1: no `originals` bucket.
      2. Row 2:
         - `postgres` super=false, bypassrls=**true**;
         - `supabase_admin` super=true, bypassrls=true;
         - `supabase_storage_admin` super=false, bypassrls=false.
      3. Row 3: Feature 009 was applied as `postgres`, which bypasses
         RLS.
      4. Row 4: that owner can read `storage.objects` and
         `storage.buckets`.
      5. Row 5: 74 objects in `photos`, all with a JSON `number` size,
         none `MISSING`.
      6. Row 6: `20261201000000` is not recorded.

      **The budget design stands.** The migration owner bypasses RLS,
      so the sum counts every object and T3P.8's guard passes.
      Paste the result here. If a row differs, **do not merge**. Tell
      the planner:
      - Rows 1 or 6 not 0: an earlier copy of this file was applied by
        hand, and `attach_photo_original` may be live.
      - Rows 2-3: the role that applies migrations (row 3 shows which)
        neither bypasses RLS nor is superuser. Then every original
        would be refused (fail closed, T3P.8), and the budget's sum
        needs another design.
      - Row 4 `false`: the budget's sum would raise rather than count.
      - Row 5: a `string` row still works. `MISSING` rows in `photos`
        mean such objects do occur, and T3P.16 would count each one in
        `originals` at 25 MiB.

- [x] T3P.11 **Harness: stubs and helpers.** Make no migration change.
      - `stubs.sql`: add `create unique index bucketid_objname on
        storage.objects (bucket_id, name);`. That is Supabase's own
        index. "One object per reserved name" rests on it, and the
        stub lacked it.
      - `helpers.sql`, in plpgsql with dynamic SQL so it can be created
        before the table and function exist (the file's convention):
        `t.reserve(p_photo text, p_path text default null) returns
        text` inserts a reservation as the superuser, defaulting to
        `{that photo's event}/{gen_random_uuid()}`, and returns the
        name. `t.submit_original(p_event text default 'E1') returns
        text` calls `public.submit_photo_with_original` as whoever is
        logged in, with a fresh display path, and returns the result.
      - `test/db/README.md`: name the index in the stubs bullet.
      - **Verify:** `npm run test:db` passes exactly as before (103 of
        103 when this was written).

- [x] T3P.12 **Red phase: write every case below before changing the
      migration**, run them, and record here which fail. Each new case
      should fail for the reason it names. A changed case may fail only
      because something it calls does not exist yet (`photo_originals`,
      `submit_photo_with_original`). Every other case should pass. Same
      rule as Feature 009: **a
      red-phase case may not be deleted or weakened later to reach
      green; report it instead.** The changes to existing cases below
      are the planner's, signed off here.
      Name each new case after the task that turns it green.
      - *T3P.13 cases:*
        - "photos carries `display_bytes` and no original columns".
          `original_path` and `original_bytes` are absent. Nobody can
          update `display_bytes`, the owner and a co-approver included.
        - "no function named `attach_photo_original` exists, in any
          signature".
        - "`photo_originals`: one row per photo, one photo per name, a
          bucket-relative name". Refused: a second row for a photo; a
          second photo for a name (review finding 2);
          `originals/{E1}/{uuid}`; a name with a third segment.
        - "`photo_originals`: the owner reads their own event's rows;
          nobody else reads any; nobody writes". The owner sees E1's
          rows only. A co-approver, another account and an anonymous
          session see 0. A visitor gets `permission denied`. The
          owner's insert, update and delete are each denied. RLS is
          on, and the table is not in `supabase_realtime`.
        - "deleting a photo deletes its reservation".
      - *T3P.14 cases:*
        - "Archive and open: the submission returns a reserved name and
          the photo `submit_photo` would make". It matches
          `^{E1}/[0-9a-f-]{36}$`, and exactly one reservation holds it,
          for the new photo. With moderation on the photo is `pending`;
          with it off, `approved` and in the slideshow. The uploader's
          name is trimmed, as `submit_photo` trims it.
        - "no name and no reservation when the event is Fast or Sharp,
          or the budget is closed or full, and the photo is accepted
          every time".
        - "refuses exactly as `submit_photo` does, and leaves nothing".
          Anchored messages: `^event not found$`, `^uploads have not
          opened yet for this event$`, `^uploads are closed for this
          event$`, `^uploads are paused for this event$`, `^event photo
          limit reached$`. No new photo, and no reservation.
        - "a failing reservation never fails the photo". With a test
          trigger on `photo_originals` that raises, the call returns
          null and the photo exists.
        - "one function per name; `submit_photo`'s signature is
          unchanged". There is one `pg_proc` row each for
          `submit_photo`, `submit_photo_with_original` and
          `originals_upload_allowed`. `submit_photo`'s identity
          arguments are still `p_event_id uuid, p_storage_path text,
          p_uploader_name text, p_width integer, p_height integer`, and
          it returns `photos`. The new function is `security definer`,
          has its search path pinned, returns `text`, and anon and
          authenticated may execute it.
      - *T3P.15 cases:*
        - "a stranger cannot write an original for another guest's
          shown photo". This is the review's scenario. Moderation off,
          guest A submits and gets a name. Visitor B can read A's
          `photos` row. B's upload to `{E1}/x.jpg` is refused, and B
          cannot read `photo_originals`. A's upload to the name
          succeeds, and the bucket holds only A's object.
        - "a reservation admits one object, for an hour, in its own
          event's folder". A second upload to the same name is refused.
          A reservation 61 minutes old is refused; one 59 minutes old is
          accepted. A reservation seeded with another event's folder is
          refused, with both events Archive and open.
        - "once the photo is deleted, its name is refused". T3.6's
          second check rests on this.
      - *T3P.16 case:* "an object of unknown size counts as the bucket's
        file size limit, and as the whole budget when the bucket has
        none". One object with null metadata: a budget of 26214400
        refuses and 26214401 admits. With `file_size_limit` null and a
        budget of 999999999, the upload is refused.
      - *Existing cases that change* (line numbers as of `e839784`):
        - 623-644 (T1.1, photos columns): replaced by the first T3P.13
          case. 646-648: assert `.display_bytes is null` instead of
          `.original_path`.
        - 682-789 (T3P.3 control, refusals, boundary): every upload goes
          to a reserved name, so each refusal is the condition the case
          names, not the missing reservation. 693-699 ("the event does
          not exist") keeps its unreserved names, and its last,
          accepted upload uses a reserved one.
        - 791-801: delete the `nometa` line (795). The T3P.16 case
          replaces it, with signed-off reasoning in design §3b, "The
          budget". The rest stays.
        - 811-820: the functions are `originals_upload_allowed` and
          `submit_photo_with_original`; `attach_photo_original` must be
          absent.
        - 867-968 (every T3.1 attach case): deleted with the function.
          Their guards are now the T3P.13 and T3P.15 cases (design §3b,
          the guard table). The ceiling is the T3P.3 cases' alone
          (review finding 3).
        - 977 (T3P.7): the submission returns null, and no reservation
          exists. The rest stays.
        - 984-1026 (T3P.8): re-own `originals_upload_allowed(text)` and
          `submit_photo_with_original(uuid, text, text, integer,
          integer)`. Give the plain role every ordinary privilege the
          two need, and nothing else. Expect the submission to return
          null and still create the photo, and an upload to a seeded
          reservation to be refused. The control runs under the
          bypassing owner. The restored-ownership tail submits and
          uploads rather than attaching.
      - `run.mjs`: add "re-applying the file resets the originals
        bucket's limit and MIME list, and never its public flag". Set
        the limit to 1 and the list to `{image/gif}`, re-apply, and
        expect 26214400 and the migration's list, with `public` still
        false (review finding 8: deliberate, and pinned).

- [x] T3P.13 **Migration: the reservation table; attach and the two
      `photos` columns go.** Design §3b's SQL:
      - `drop function if exists public.attach_photo_original(uuid,
        text, bigint);`, then delete its definition and grants from the
        file;
      - remove `original_path` and `original_bytes` from the `photos`
        alter, keeping `display_bytes`;
      - create `public.photo_originals` with its primary key, unique
        name and shape check; enable RLS; `revoke all ... from public,
        anon, authenticated`; `grant select ... to authenticated`; one
        SELECT policy, `to authenticated`, matching the owner by
        identity through `photos` and `events`; no write policy; not
        added to the realtime publication.
      - **Verify:** the T3P.13 cases pass, and no case that passed
        before fails. Record which cases are still red, each waiting on
        T3P.14-T3P.16.

- [x] T3P.14 **Migration: `submit_photo_with_original()`**, as in design
      §3b's sketch. It calls `public.submit_photo` and never copies its
      checks. The reservation goes in its own `begin ... exception when
      others` block, after `submit_photo` returns. The name is
      `p_event_id::text || '/' || pg_catalog.gen_random_uuid()::text`.
      Issue it only if the event is `archive` and
      `originals_upload_allowed(name)` is true right after the insert;
      otherwise delete the row and return null. Use `security definer`
      and `set search_path = ''`, with every name schema-qualified.
      Revoke execute from `public, anon, authenticated`, then grant it
      to `anon, authenticated`.
      - **Verify:** the T3P.14 cases pass. Mutation-check: removing the
        exception block makes "a failing reservation never fails the
        photo" fail.

- [x] T3P.15 **Migration: the INSERT predicate admits only a fresh
      reservation in its own event's folder.** Add design §3b's
      `exists (...)` to `originals_upload_allowed()`, keeping the bypass
      guard, the T3P.3 event conditions and the budget sum. The policy
      text is unchanged.
      - **Verify:** the T3P.15 cases and the changed T3P.3 and T3P.8
        cases pass. Mutation-check each new condition: removing the
        reservation join fails the stranger case; removing the hour
        fails the 61-minute case; removing the folder check fails the
        other-folder case.

- [x] T3P.16 **Migration: unknown sizes fail closed, and the comments say
      what the file does** (review findings 5, 6 and 8).
      - In both sums, an object's size is
        `coalesce((o.metadata ->> 'size')::bigint, <the originals
        bucket's file_size_limit>, <the budget>)`.
      - Rewrite the file's comments to match: the header's task list;
        the overshoot bound (design §3b, "The budget"); that every run
        resets the bucket's limit and MIME list and never `public`, so
        change them by a new migration, never in the dashboard; and the
        T3.1 block replaced by one for the submission.
      - **Verify:** the full harness passes, including the T3P.16 case
        and the new `run.mjs` test. Record the count here.
        Mutation-check: with `coalesce(..., 0)` restored, the T3P.16
        case fails.

- [x] T3P.17 **Types** (`src/lib/supabase/types.ts`, hand-maintained;
      review finding 10).
      - `Event.photo_quality` becomes optional (`photo_quality?:
        PhotoQuality`). It is `undefined` until the migration applies,
        and the compiler should make every reader say what that means
        (`fast`; T1.3, T3.3).
      - `Photo` loses `original_path` and `original_bytes`;
        `display_bytes` stays server-only.
      - Add `photo_originals` (`photo_id`, `original_path`,
        `reserved_at`), typed so that a client insert or update does
        not compile.
      - Replace `attach_photo_original` in `Functions` with
        `submit_photo_with_original`: `submit_photo`'s arguments,
        returning `string | null`.
      - Drop the two fields from `src/lib/review/decidePhoto.test.ts`'s
        fixture.
      - **Verify:** lint, build and `npm test` are clean. Nothing in
        `src/` calls the new function yet. That is T3.3.

- [x] T3P.18 **Cold review** of the reworked database half, by the
      `reviewer` agent. Brief it with design §3b, these tasks and the
      diff from `e839784`, covering the migration, `test/db/` and
      `types.ts`. Do not give it the implementer's account of the
      work. Its findings come back to the planner. **This gates
      merging.**

- [ ] T3P.20 **Signed upload URLs outlive every time-dependent check**
      (T3P.18 finding 1, from the open-source storage-api and SDK, not
      yet verified against hosted Storage).
      - **The mechanism.** `createSignedUploadUrl` runs the INSERT policy
        once, when the URL is created. The later upload goes through as
        superuser, and the SDK says the URL is valid for 2 hours. So a
        submitter's crafted client can land an original after the
        hour, after the window closes, after a pause, after a switch to
        Fast, after the budget is set back to 0, and after the owner
        has deleted the photo.
      - **What stays bounded.** The bytes: each URL needs a reservation
        that passed while the bucket was under budget, and only the
        submitter holds the name.
      - **What breaks.** §3b's "a leftover only during the minute its
        original is arriving" becomes "for the token's lifetime".
      - **Planner: amend before T3.6 is built and before the budget
        opens.**
        - T3.6 should sweep objects in the event's folder that no
          reservation points at, rather than check one name once.
        - Feature 008 T6.9 step 8 and T7.3 should wait out the token
          lifetime before treating the bucket as final.
      - It cannot be fixed in SQL: the policy sees URL creation exactly
        as it sees the start of a direct upload.
- [ ] T3P.21 **The hour runs from submission and is re-checked when an
      upload completes** (T3P.18 finding 2).
      - **The mechanism.** Current storage-api runs the INSERT policy
        again inside the final transaction.
      - **The failure.** A guest queueing 20 originals of about 4 MB
        each at 0.2 Mbit/s (T3.3 step 6 sends them one at a time, after
        every display copy) has the last ones refused after all their
        bytes are sent. T3.4 then gives up silently, and the course
        requires originals.
      - **Planner: decide before T3.3.** For example, a longer window,
        or a window measured from when that photo's upload starts, as a
        one-line `create or replace` in a new migration.
      - **An opportunity, same source:** the final check sees the real
        `metadata.size`, so "the incoming size is not visible"
        (Feature 008 A16) may be false for direct uploads. The budget
        could be nearly exact. Verify on hosted Storage first.
- [ ] T3P.22 **Small follow-ups** (T3P.18 findings 4 and 5). None blocks.
      - Add a harness case for a missing budget row; a probe shows it
        fails closed.
      - `types.ts:42` types `display_bytes` as required, but it is
        undefined until applied. Make it optional, as T3P.17 did for
        `photo_quality`.
      - Bulk download (§7) should filter originals by photo status. An
        original can still arrive for a photo rejected within its hour.
      - The INSERT policy's name, "…while the budget is open", now
        understates what it checks. Leave it, since the file is frozen;
        note it in PROJECT.md's policy table.
- [ ] T3P.23 **Extend T3P.19's live block** (T3P.18, "could not check").
      - Add `storage.buckets.versioning_status` to row 08. If versioning
        were on, an owner's delete might archive rather than remove an
        original.
      - Add a `pg_indexes` row for `storage.objects`' unique
        `(bucket_id, name)` index.
      - Hosted Storage's real behaviour (T3P.20, T3P.21) is covered
        only by a live exercise in Feature 008 T6.9.
- [x] T3P.19 **Live, read-only, after the migration has applied, and
      before the budget is opened** (Feature 008 T6.9 step 1, and T5.9).
      The organizer runs this in the SQL editor. It completes T1.2.
      ```sql
      select '01 role ' || r.rolname as item,
             'super=' || r.rolsuper || ' bypassrls=' || r.rolbypassrls as result,
             case r.rolname when 'postgres' then 'bypassrls=true or super=true' else '(record it)' end as expected
        from pg_roles r where r.rolname in ('postgres', 'supabase_admin', 'supabase_storage_admin')
      union all
      select '02 owner of ' || p.oid::regprocedure::text,
             pg_get_userbyid(p.proowner) || ' super=' || r.rolsuper || ' bypassrls=' || r.rolbypassrls,
             'bypassrls=true or super=true (the owner T3P.10 row 3 showed)'
        from pg_proc p join pg_roles r on r.oid = p.proowner
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('originals_upload_allowed', 'submit_photo_with_original')
      union all
      select '03 functions named ' || v.n, count(p.oid)::text, v.expected
        from (values ('submit_photo', '1'), ('submit_photo_with_original', '1'),
                     ('originals_upload_allowed', '1'), ('attach_photo_original', '0')) v(n, expected)
        left join pg_proc p on p.proname = v.n and p.pronamespace = 'public'::regnamespace
       group by v.n, v.expected
      union all
      select '04 function owner can read ' || v.rel,
             has_table_privilege(pg_get_userbyid(p.proowner), v.rel, 'select')::text, 'true'
        from pg_proc p
       cross join (values ('storage.objects'), ('storage.buckets'), ('public.events'), ('public.photos'),
                          ('public.photo_originals'), ('public.originals_budget')) v(rel)
       where p.pronamespace = 'public'::regnamespace and p.proname = 'originals_upload_allowed'
      union all
      select '05 ' || v.who || ' ' || v.priv || ' on ' || v.rel,
             has_table_privilege(v.who, v.rel, v.priv)::text, v.expected
        from (values ('anon',          'public.originals_budget', 'select,insert,update,delete', 'false'),
                     ('authenticated', 'public.originals_budget', 'select,insert,update,delete', 'false'),
                     ('anon',          'public.photo_originals',  'select,insert,update,delete', 'false'),
                     ('authenticated', 'public.photo_originals',  'insert,update,delete',        'false'),
                     ('authenticated', 'public.photo_originals',  'select',                      'true')) v(who, rel, priv, expected)
      union all
      select '06 authenticated update photos.' || v.col,
             has_column_privilege('authenticated', 'public.photos', v.col, 'update')::text, v.expected
        from (values ('status', 'true'), ('in_slideshow', 'true'),
                     ('display_bytes', 'false'), ('storage_path', 'false')) v(col, expected)
      union all
      select '07 anon may call submit_photo_with_original',
             has_function_privilege('anon', 'public.submit_photo_with_original(uuid, text, text, integer, integer)', 'execute')::text,
             'true'
      union all
      select '08 bucket ' || b.id,
             'public=' || b.public || ' limit=' || coalesce(b.file_size_limit::text, 'null')
               || ' mime=' || coalesce(array_to_string(b.allowed_mime_types, ','), 'null'),
             case b.id when 'originals' then 'public=false limit=26214400 mime=image/jpeg,image/png,image/heic,image/heif,image/webp'
                       else 'public=true limit=8388608 mime=null' end
        from storage.buckets b where b.id in ('photos', 'originals')
      union all
      select '09 originals budget: rows, bytes', count(*) || ', ' || coalesce(sum(b.bytes)::text, 'none'), '1, 0'
        from public.originals_budget b
      union all
      select '10 size is a JSON ' || coalesce(jsonb_typeof(o.metadata -> 'size'), 'MISSING') || ' in ' || o.bucket_id,
             count(*)::text || ' objects', 'only "number" rows'
        from storage.objects o group by o.bucket_id, jsonb_typeof(o.metadata -> 'size')
      union all
      select '11 policy ' || pol.tablename || ': ' || pol.policyname || ' (' || pol.cmd || ')',
             array_to_string(pol.roles, ','), 'compare with the migrations'
        from pg_policies pol
       where (pol.schemaname = 'storage' and pol.tablename = 'objects')
          or (pol.schemaname = 'public' and pol.tablename in ('photo_originals', 'originals_budget'))
      union all
      select '12 new tables in the realtime publication', count(*)::text, '0'
        from pg_publication_tables pt
       where pt.pubname = 'supabase_realtime' and pt.tablename in ('photo_originals', 'originals_budget')
      union all
      select '13 migration 20261201000000 recorded', count(*)::text, '1'
        from supabase_migrations.schema_migrations m where m.version = '20261201000000'
      order by 1;
      ```
      Every row with an expected value must match. Row 11 must list
      exactly the migrations' policies: on `storage.objects`, two each
      of INSERT, SELECT and DELETE, one per bucket. On `photo_originals`
      there is one SELECT, and on `originals_budget` none. Any extra
      policy was made outside the migrations, and permissive policies
      are OR'ed. **If a row differs, do not open the budget**, and tell
      the planner.
      This query was run against the local harness while this task was
      written, to check that it parses. Rows that need Supabase (13,
      and real values in 01-02 and 10) can only be checked live.
      **Result, 2026-12-01, run by the organizer: all 38 rows as
      expected.**
      - Roles and function owners: `postgres` bypasses RLS and owns both
        new functions.
      - `attach_photo_original` is absent; the other three functions
        exist once each. The owner can read all six relations.
      - Guest and authenticated privileges match rows 05-07.
      - The `originals` bucket: `public=false`, a 25 MiB limit, image
        MIME types. `photos` is unchanged.
      - The budget is one row at 0.
      - Row 10: 74 objects, all numeric sizes.
      - Row 11: exactly the 7 expected policies. On `storage.objects`,
        two each of INSERT, SELECT and DELETE (one per bucket). On
        `photo_originals`, one SELECT. On `originals_budget`, none.
      - Neither new table is in `supabase_realtime`.
      - The migration is recorded.

      Ticked from this: T1.1, T1.2, T3P.1, T3P.2 and T3P.8. **Still
      open:**
      - T3P.3 needs a live refusal per condition (Feature 008 T6.9).
      - T3P.4 needs a live co-approver refusal once Feature 009 Phase 3
        exists.
      - T3P.7 needs a real Archive upload once the client half exists.
      **Opening the budget**, here or at T6.9 and T5.9:
      `update public.originals_budget set bytes = <n>;` must report
      **`UPDATE 1`**. `UPDATE 0` means the row is missing: originals
      stay refused (fail closed) while the operator believes them open.
      Stop and tell the planner. Then read it back with `select bytes
      from public.originals_budget;`. **Repeat rows 05 and 06** with
      Feature 009 T2.7's privilege rows at Feature 008 T6.1 and on each
      S−1.

## Phase 4 — Storage visibility (US-20)

- [ ] T4.1 Per-event usage from `display_bytes` + `original_bytes`, shown
      on the manage page beside the existing counts (design §5).
      *Amended 2026-12-01:* on Pro there is no `original_bytes`. Sum the
      originals from the objects' own metadata, the source the budget
      reads, so a guest cannot misstate it (design §5's box, §3b;
      review finding 4).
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
      *Added 2026-12-01 (design §3b):* on Pro, a photo's original is
      named in `photo_originals`, and a name with no object means the
      upload never finished. Name the files from the stored content
      type. Before the archive is shared, tell the owner it is
      moderated by proxy (requirements US-19, added 2026-12-01).
- [x] Private storage + signed URLs **for originals** — resolved by
      choosing R2 (design §1a, §6). Originals are private by
      construction: no public URL exists for one.
      *Note 2026-12-01:* the tick records a decision, not a build. On
      Pro the decision is carried out by T3P.1's private, asserted
      bucket. That is checked live only by T3P.19's bucket row.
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
