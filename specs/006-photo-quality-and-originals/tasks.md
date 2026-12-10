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
(design §3b).)* *(Amended again 2026-12-01, after the second cold
review: the client half also needs a second migration,
`20261202000000` (T3P.24-T3P.27), and the owner's originals page
(T3P.6). The build order is in Phase 3P's "Client half" block, and the
design is §3c.)* Phase 2 (Sharp) is **not** needed. Archive's display copy stays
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
- [x] T1.3 Quality control in `EventSettingsForm`, worded by outcome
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
      **Amended 2026-12-01 (design §3c, "Reading the mode" and "The
      settings control"). Ready to build, test-first.**
      - **Logic** in `src/lib/originals/quality.ts`: `readQuality`,
        `qualityKnown`, `qualityPatch`, and the three options' labels and
        descriptions as data, word for word from §3c's table. Write
        `quality.test.ts` first and record the red count. Cases:
        - a missing property reads as `fast`, and as unknown;
        - `null`, `""` and `"ultra"` read as `fast`, and as known;
        - each valid value reads back as itself;
        - the patch is `{}` when unknown, and `{ photo_quality: v }`
          when known, for each value;
        - Sharp is marked unavailable; Fast and Archive are not.
      - **"Component or unit test" above means unit tests of these
        helpers.** Vitest runs `src/**/*.test.ts` in Node with no DOM,
        and this repo has no component-test harness. Adding one is out
        of scope.
      - **The control** in `EventSettingsForm.tsx`: §3c's radio group,
        the line under it, the "not available yet" text when the column
        is absent, Sharp disabled, and the link to T3P.6's page with
        `prefetch={false}`. The form spreads `qualityPatch(...)` into
        its update, as it does for `photo_limit` today.
      - **Feature 010 overlap** (§3c): this form is rendered in Feature
        010's layout check. It must make no request on render, every
        option row and the link must be at least 44 px tall, and nothing
        may scroll sideways at 360 px. Do not edit Feature 010's
        fixtures.
      - **Verify:** `npm test` (record the count), `npm run lint`,
        `npm run build`, and `npm run test:layout` if Feature 010 T1.1
        has landed. Live, in T3.10: the owner switches a test event to
        Archive and back, and every other setting still saves.

## Phase 2 — Display sizing (US-18)

- [ ] T2.1 `UploadForm` reads the event's mode and compresses to 1600px
      or 2560px accordingly; record `display_bytes` (design §1, §2).
      *Note 2026-12-01:* until this is built, Sharp behaves as Fast and
      the settings control shows it as "not available yet" (design §3c;
      T1.3). This task enables it there.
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
- [x] T3.3 Upload sequencing: display copy → `submit_photo()` →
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
      **Amended again 2026-12-01, after the second cold review (design
      §3c, "Submitting" and "The originals queue"). Ready to build,
      test-first.** Steps 1-7 stand, with these changes:
      - **Step 5 uploads directly**: `upload(name, file, { upsert:
        false })` on `originals`. Never use `createSignedUploadUrl`,
        `uploadToSignedUrl` or resumable uploads (Decision 2).
      - **Step 6 is oldest reservation first.** A job whose reservation
        is over 23 hours old is given up, not started.
      - **Step 7's "already exists" is decided by T3.4's
        classification.**
      - **Never log, render or put a reserved name in a URL.** It is a
        write credential.

      The work:
      - **`src/lib/originals/submit.ts`**: `submitPhoto(db, args,
        wantsOriginal)`, per §3c's table. Write `submit.test.ts` first,
        with a fake `rpc`, and record the red count. Cases:
        - not Archive calls only `submit_photo`;
        - Archive success returns the name;
        - a name of the wrong shape, or in another event's folder, or
          `null`, returns no name and the photo is still accepted;
        - `PGRST202` calls `submit_photo` exactly once, with identical
          arguments;
        - any other error (including one whose message is "event photo
          limit reached") makes no second call, and returns that error
          unchanged.
      - **`src/lib/originals/queue.ts`**: the queue (§3c). Write
        `queue.test.ts` first. Cases:
        - nothing starts while a display copy is busy, including one
          that becomes busy after a job was queued;
        - only one runs at a time;
        - the earliest reservation goes first;
        - a job waiting for its retry does not hold back a later job
          that is ready;
        - a job over 23 hours old is given up;
        - the count of jobs left, which drives O1's line.
      - **`UploadForm.tsx`**: the fresh read becomes `select("*")`, the
        mode is `readQuality`, and Archive means `wantsOriginal`. The
        queue lives in a ref and is pumped on every settle, every add
        and every timer. Each display copy marks itself busy from the
        moment its file is picked until it reaches done or error.
      - **Verify:** `npm test` (record the count), lint and build. Live:
        T3.10 with the budget closed, then Feature 008 T6.9 with it
        open.
- [x] T3.4 Archive-copy failure is non-fatal and non-alarming — the
      photo stays, the guest is not shown an error for it (US-19).
      *Amended 2026-12-01:* the photo's retry button re-runs only the
      photo's own pipeline, and never re-sends an original on its own.
      The original may be retried once, quietly, at the same name while
      its reservation is under an hour old. After that it is given up
      without a message.
      **Amended again 2026-12-01 (design §3c, "Retry and give-up";
      T3P.21).** "Retried once ... under an hour old" is replaced:
      - **At most 3 attempts**, waiting 30 seconds and then 2 minutes,
        each made only while the reservation is under 23 hours old;
      - **only for failures that may pass**, using
        `classifyUploadError` in `queue.ts` and §3c's table: done,
        retry, or give up. "Already exists" counts as done;
      - **a give-up shows nothing.**

      Write the classification and retry cases in `queue.test.ts`
      first:
      - a `StorageUnknownError`, and a plain thrown `TypeError`, are
        retried;
      - `status` 503, and `statusCode` "504" with `status` 400, are
        retried;
      - `ResourceAlreadyExists`, `KeyAlreadyExists` and 409 are done;
      - an RLS refusal (403, "new row violates row-level security
        policy"), 413, an invalid MIME type and an invalid JWT are given
        up;
      - the third failure is given up whatever its kind;
      - a retry due after the 23-hour mark is given up.

      **The guest's line (O1, confirmed by the organizer 2026-12-01; requirements US-19):**
      "Also saving full-size copies for the organizer (N left). Leaving
      this page open helps." It is shown only while N > 0, in the soft
      text colour, below the list, behind `SHOW_ORIGINALS_PROGRESS`.
      Each photo's own status does not change.
      **Verify:** `npm test`. Live: Feature 008 T6.9 step 6b (a refusal
      at completion is given up, silently) and Phase 5's T5.3.
- [x] T3.5 Audit that no screen loads `original_path`: slideshow, review
      queue, one-at-a-time, and all library grids stay on
      `storage_path` (design §4). Check `PhotoManager.tsx`,
      `ReviewQueue.tsx` and `Slideshow.tsx` specifically — all three
      build image URLs from `storage_path` today and are where a
      well-meaning "show the full-quality one" change would land.
      *Amended 2026-12-01:* on Pro, also check that nothing but the
      owner's download (T3P.6) and deletion (T3.6) reads
      `photo_originals` or the `originals` bucket.
      **Amended again 2026-12-01 (design §4, §3c).** Run `grep -rnE
      "originals|photo_originals|original_path" src`. Paste the output
      here. The only files it may name are:
      - `src/lib/originals/*`, `src/lib/storage/objectsPresent.ts` and
        their tests;
      - `src/components/UploadForm.tsx` (writes only);
      - `src/components/manage/deletePhotos.ts`;
      - `src/components/EventSettingsForm.tsx` (the link only);
      - the originals page and its button (T3P.6);
      - `src/lib/supabase/types.ts` and `src/test/fakeSupabase.ts`.

      Any other match is a finding.

## Phase 3 additions — needed on either store (added 2026-11-30)

- [x] T3.6 **Deleting a photograph deletes its original** (design §1a,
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
      **Amended again 2026-12-01, after the second cold review (design
      §3c, Decision 2 and "Deleting"; T3P.20). Ready to build,
      test-first.**
      - **The last bullet above is replaced by the sweep.** One name
        checked once cannot see an original that lands up to two hours
        later through a signed URL.
      - **The order is §3c's five steps**: reservations, then originals,
        then display copies, then rows, then the sweep. Use its three
        reason texts word for word.
      - `deletePhotos(supabase, photos)` keeps its signature and its
        existing result fields, and gains an optional `sweep` field. So
        `PhotoManager.tsx` is **not** edited (Feature 010 is changing
        it).
      - The display-copy steps (today's public probe and circuit
        breaker) are unchanged.
      - Comment in the code: the residual (an object that lands after
        the last sweep, until the next deletion or retention), and that
        a reservation must never be deleted by hand.

      Write `deletePhotos.test.ts` first, using T3.8's fake, and record
      the red count. Cases:
      - **Order.** Originals are removed before display copies, display
        copies before rows, and the sweep runs last. Assert it on the
        ordered call log.
      - **Reservation read.** A `PGRST205` error, or `42P01`, makes no
        call to the `originals` bucket, and the calls on `photos` are
        exactly today's. Any other error keeps every photo in the chunk
        with the "could not check" reason, makes no storage or row call
        for that chunk, and marks the rest not attempted.
      - **No reservation rows**: no `originals` call.
      - **Originals.**
        - Reported names count as gone.
        - Unreported names go to `owner_objects_present`. Absent means
          the photo goes on.
        - Present keeps the photo with the "refused" reason, and stops
          the run after the chunk.
        - `PGRST202`, `42501` or a transport error keeps the photo with
          the "did not confirm" reason, and stops the run after the
          chunk.
        - A `remove()` error keeps the chunk and stops.
      - **A kept photo is never touched later.** A photo whose original
        is not confirmed gone appears in neither the display-copy
        `remove()` nor the row delete.
      - **Sweep.**
        - It runs once per distinct event, even when the run stopped
          early.
        - It removes what `orphan_originals` returns, then asks again.
        - Names returned both times are counted as remaining.
        - An error, including `PGRST202`, never changes `deletedIds` or
          `failures`.
      - **The whole flow** for a photo with an original that never
        arrived (absent) deletes the photo.

      **Verify:** `npm test` (record the count), lint and build. Live:
      Feature 008 T6.9 steps 6 and 6a, with the budget open.
- [x] T3.7 **An authenticated "is this object gone?" check** that tells
      *no such object*, *denied* and *transport failed* apart, made as
      the owner. The public-endpoint probe cannot see into a private
      bucket or R2. Built here once. The display-copy privacy feature
      reuses it (design §6; `PROJECT.md`, "Where the data lives").
      **Amended 2026-12-01 (design §3c, Decision 3). Ready to build,
      test-first.**
      - **It is a database function**, `owner_objects_present(bucket,
        names)` (T3P.25). The Storage API cannot tell a hidden object
        from an absent one in a private bucket, and `exists()` turns
        Storage's 400 for an expired session into "absent".
      - **The client side is `src/lib/storage/objectsPresent.ts`:**
        `objectsPresent(db, bucket, names)`, returning `known` (the
        present set: every other name asked about is absent), `denied`
        or `unknown`.

      Write `objectsPresent.test.ts` first. Cases:
      - an empty list makes no call;
      - present names are returned; names that were not asked about are
        ignored;
      - error `42501` is `denied`;
      - `PGRST202`, any other code, or an error with no code, is
        `unknown`;
      - `data` that is not an array of strings is `unknown`;
      - more than 100 names are sent in chunks of 100, and any one
        chunk failing makes the whole answer `unknown`.

      Do not use it for the `photos` bucket in this feature: the public
      probe stays until the privacy flip.
      **Verify:** `npm test`. SQL behaviour: T3P.24-T3P.25. Live:
      Feature 008 T6.9 step 6.
- [x] T3.8 **Test fake: storage and RPC** (added 2026-12-01; design
      §3c, "Testing"). In `src/test/fakeSupabase.ts`, additively:
      - `rpc(fn, args)`, recorded as a query on `rpc:{fn}`;
      - `storage.from(bucket)` with `remove`, `upload`, `list` and
        `createSignedUrl`, each recorded as a query on
        `storage:{bucket}`.

      All of these go in the same ordered `queries` log and resolve from
      the same result queue. `FakeResult.error` may also carry `code`,
      `status`, `statusCode` and `name`.
      - **Nothing it does today changes.** The existing tests in
        `src/lib/review/` must pass untouched.
      - Feature 010 does not plan to edit this file. If it does, the
        second to land rebases onto the first.
      - **Verify:** `npm test`, with the same count as before plus any
        self-tests of the fake.
> **Client half built, 2026-12-01 (not yet reviewed or merged).**
> - **Commits:**
>   - T3.8: `8ba5f69` and `1136f0a`;
>   - T1.3: `bfd3cf6`;
>   - T3.3 and T3.4: `69b8518`;
>   - T3.7: `d75d946`;
>   - T3.6: `7677bf5`;
>   - T3P.6: `fe328d8`;
>   - T3.5 is an audit, so it has no commit.
> - **Checks:** `npm test` passes 218 of 218 and `npm run test:db` 115 of
>   115. Lint and build are clean. `test:layout` fails only Feature 010's
>   45 known event-page rows.
> - **T3.5's grep** names only allowed files, plus the tests of allowed
>   files (`deletePhotos.test.ts`, `fakeSupabase.test.ts`). Those count
>   as allowed. `PhotoManager.tsx`, `ReviewQueue.tsx` and `Slideshow.tsx`
>   have no match.
>
> **Judgement calls, accepted by the planner role on 2026-12-01:**
> 1. **The originals page lists every reservation with its photo's
>    status badge**, and does not filter. The status filter in §7 belongs
>    to the bulk download.
> 2. **When an existence-check chunk fails with `42501`, the answer is
>    `denied`; otherwise `unknown`.** Both keep the photo; the reasons
>    differ.
> 3. **The orphan sweep skips its confirming second call when the first
>    returns nothing.**
> 4. **Reserved names never reach the page payload.** The button reads
>    `original_path` as the owner when pressed, then mints a 60-second
>    URL.
> 5. **Dates show in UTC for now.**
> 6. **`fakeSupabase.ts` gained `delete` and `like`.** The change is
>    additive.
>
> **Not yet seen in a browser:** the upload page's O1 line and the
> originals page at 360 px. Both are covered by T3.10's live checks and
> Feature 008 T6.9.

- [x] T3.9 **Cold review of the client half** (added 2026-12-01). The
      `reviewer` agent, briefed with design §3b-§3c, requirements US-18
      to US-20, these tasks and the diff of `src/` since the client half
      began. Never give it the implementer's account (`CLAUDE.md`). It
      checks specifically:
      - the deletion order;
      - that no path makes a second submission;
      - that no reserved name is logged or rendered;
      - the `PGRST202` paths;
      - the Feature 010 file list in §3c.

      Record each round's findings and fixes here. **Gates merging the
      client half.**
      **Done 2026-12-01: Go.** Merged to `main` by **cherry-picking the
      seven client-half commits only**, as `6a4a19e`-`fa12df3`, because the
      branch tip also carried Feature 010, then under its own review.
      Verified on the cherry-picked tree: 202 tests, lint and build.
      - **The review's evidence:**
        - 3,000 randomized failure worlds;
        - a 400-world comparison with the old `deletePhotos`;
        - 28 of 29 mutations caught.
      - **The one property that held throughout:** no row was deleted
        while its display copy or original survived, given the live
        owner SELECT policy on `photo_originals`.
      - **Its findings** become T3.11-T3.13 and the notes below. None
        blocks anything.
- [x] T3.11 **The orphan sweep stops at 1,000 names** (T3.9 finding 2;
      T3P.28's note).
      - **The failure:** with more than 1,000 orphans, the second ask's
        new names are neither removed nor counted, so
        `sweep.remaining` reads 0.
      - **Fix:** repeat the sweep, at most 5 rounds, while the second
        answer contains names the first didn't. Log a count-only warning
        if names remain after the last round.
      - **Test first:** a case with new names in the second answer. A
        "count the whole second answer" mutation survives today.
      **Done 2026-12-06.** `sweepOrphans` loops remove-then-ask, at
      most `MAX_SWEEP_ROUNDS` (5) rounds, while an answer holds a name
      not yet attempted. `found` counts distinct names seen; `remaining`
      is the last answer's length (names that survived removal plus any
      still unreached after round 5). A failed remove or ask ends the
      loop. Two count-only warnings: the policy one for names that
      survived, and "N more ... left for the next deletion". Three
      cases in `deletePhotos.test.ts`, **seen red first** against the
      single-round code (second round never made; found 2 not 3;
      remove count 1 not 5), green after.
- [x] T3.12 **A truthful message when the original is gone but the display
      copy was refused** (T3.9 finding 4; decided 2026-12-01, planner
      role).
      - **The failure:** the photo is kept with `REASON_REFUSED`, which
        says "Nothing was lost or changed", but its full-size original
        is gone.
      - **Fix:** a new reason for exactly that case: *"This photo was
        not deleted. Its full-size original was deleted, but Storage
        refused to delete the photo itself, so it is still here and
        still shown. Try deleting it again."* Today's text stays for
        photos that never had an original.
      - **Test first.**
      **Done 2026-12-06.** `REASON_REFUSED_ORIGINAL_GONE` is exported,
      with the decided text word for word, and used for a photo whose
      original this run deleted (`originalGone`, per chunk). Three
      cases, with `fetch` stubbed to answer "present": one with an
      original, one without (today's text, pinned), one chunk with both.
      **Seen red first** with the choice replaced by `REASON_REFUSED`:
      the first and third fail. `fakeSupabase` gained a pure
      `getPublicUrl` (not recorded as a query), which the probe needs.
- [x] T3.13 **Fix the stale comment above `probeObject`** in
      `deletePhotos.ts` (T3.9 finding 1). It still recommends a signed
      URL or the SDK's exists/info call, which design §3c Decision 3
      rejected. Point it at `objectsPresent` / `owner_objects_present`.
      **Done 2026-12-06.** The comment now points at `objectsPresent()` and
      `owner_objects_present`. No test (a comment).
> **Notes from T3.9, recorded and not acted on:**
> - **(Finding 3)** The client cannot tell "no reservation" from "a
>   reservation hidden by RLS". It is safe only because the owner SELECT
>   policy on `photo_originals` is in place, which is verified live. If
>   that policy is ever changed, as in the display-copy privacy work
>   (design §6), revisit step 1 of deletion.
> - **(Finding 5)** `upload()` has no timeout and the SDK offers no
>   abort, so a stalled original holds the queue until the guest
>   reloads. Photos are unaffected. Watch the capture rate in Feature
>   008 T6.9.
> - **Only `PGRST202` falls back.** A future migration that revoked
>   execute on `submit_photo_with_original` would make every Archive
>   submission fail with `42501` instead of falling back. Keep its grant
>   asserted, as the harness and T3P.19 row 07 do.
- [x] T3.10 **Ship, and the first live checks** (added 2026-12-01).
      1. Push. Confirm a Production deployment has reached a terminal
         state, and that `20261202000000` applied (Branching → `main`,
         per PROJECT.md).
      2. The organizer runs T3P.23's block.
      3. **With the budget still 0**:
         - **T3P.7:** set a test event to Archive (T1.3), and upload two
           photos from a phone. Both arrive and are reviewable. The
           originals page says no photo was offered an original. No O1
           line appears.
         - **T1.3:** switch the event back to Fast, and confirm that
           every other setting still saves.
         - **Deletion still works with no originals:** delete one of the
           photos. No error appears, and the console shows no sweep
           warning.
         - **A Fast event behaves exactly as before.**
      4. Record the live commit.
      **Done 2026-12-02 by the organizer, on a Pixel 10 in Chrome and a
      laptop, against live commit `2ed82a6`.** Every step passed:
      - **T3P.7 live:** with Wood Badge in Archive and the budget at 0, 4
        guest uploads arrived normally with no O1 line, and the originals
        page said no photo was offered an original;
      - **T1.3:** switching back to Fast saved with no error;
      - deleting a photo with no original gave no error.

      **T3P.23's block: 17 of 18 rows as expected.**
      - `postgres` owns all three functions and bypasses RLS.
      - The grants are as designed.
      - The lifetime is 24 hours.
      - `versioning_status` is `DISABLED`.
      - The budget is `1, 0`.
      - The migration is recorded.
      - Row 06 recorded columns `allowed_mime_types`,
        `avif_autodetection`, `created_at`, `file_size_limit`, `id`,
        `lifecycle_c…` (truncated in the screenshot).

      **Row 07 returned 0, against 1 expected.** The `ilike` pattern for
      the unique `(bucket_id, name)` index matched nothing on hosted
      Postgres. That is likely a pattern mismatch (the review called it
      a safe false stop), but it is **unconfirmed**. **Before the budget
      opens (Feature 008 T6.9),** the organizer runs
      `select indexname, indexdef from pg_indexes where schemaname =
      'storage' and tablename = 'objects' order by 1;` and the result is
      recorded here. If no unique index on `(bucket_id, name)` exists,
      that goes to the planner. The reservation design's own uniqueness
      (`photo_originals.photo_id` primary key, `original_path` unique)
      does not depend on it, but T3.6's "confirmed gone" reasoning
      assumes one object per name.
      *Resolved 2026-12-07 (T3P.30):* the export showed no plain unique
      `(bucket_id, name)` index. Hosted Storage now has one per
      **current** version, because objects can be versioned. Row 07 is
      rewritten, and rows 05 and 10 now check that versioning is off for
      both buckets. Run the corrected block before the budget opens.

      This is C7's "live" for 12-18. Capture itself, with the budget
      open, is first exercised by Feature 008 T6.9.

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
>
> **Updated 2026-12-01, later: live, and the client half is specced.**
> - **Live.** T3P.19's block passed 38 of 38 on the live project.
> - **Second cold review.** Its findings (T3P.20-T3P.23) are resolved
>   in design §3c:
>   - a reservation lasts 24 hours, by a **new** migration,
>     `20261202000000`;
>   - our client uploads directly, never through signed URLs;
>   - deletion sweeps the event's folder for originals with no
>     reservation;
>   - the existence check is a database function.
> - **The budget stays at 0** until Feature 008 T6.9.
>
> **Client half: build order** (design §3c). Test-first throughout:
> write the red cases, record the failing count, then make them pass.
> A red case may not be deleted or weakened to reach green; report it
> instead.
>
> | # | Task | Needs | Critical for C7 (12-18)? |
> |---|---|---|---|
> | 1 | T3P.24 red phase (SQL) | — | yes |
> | 2 | T3P.25 migration `20261202000000` | 1 | yes |
> | 3 | T3P.26 types | 2's signatures | yes |
> | 4 | T3P.27 cold review of 1-3. Gates merging the migration | 1-3 | yes |
> | 5 | T3.8 test fake | — | yes |
> | 6 | T1.3 quality setting | 3 | yes |
> | 7 | T3.3, T3.4 sequencing, retry, O1 line | 3, 5 | yes |
> | 8 | T3.7 existence check (client) | 3, 5 | yes |
> | 9 | T3.6 deletion and sweep | 8 | yes |
> | 10 | T3P.6 owner's originals page | 3 | no: C8, needed by T6.9 step 4. May follow by 01-08 |
> | 11 | T3.5 audit | 6-10 | yes |
> | 12 | T3.9 cold review of the client half. Gates merging it | 5-11 | yes |
> | 13 | T3.10 ship, T3P.23 (organizer), T3P.7 live | 4, 12 | yes |
>
> Rows 1-4 and rows 5-11 can proceed side by side. The client compiles
> against T3P.26's types and is tested with fakes. Its calls to the new
> functions degrade safely while the migration is unapplied (§3c,
> "Deploy order").
>
> **Feature 010 is being built in the same working tree** (design §3c,
> "Overlap with Feature 010").
> - **No file is edited by both.** Feature 006 must not edit
>   `PhotoManager.tsx`, `ReviewQueue.tsx`,
>   `src/app/(site)/dashboard/[slug]/page.tsx`, `ManageEventView.tsx`,
>   `ShareLinks.tsx`, `src/test/layoutFixtures.ts`, `src/app/fixtures/`,
>   `test/layout/`, `next.config.ts`, `package.json` or `README.md`, and
>   adds no dependency. Feature 010 has already changed several of these
>   in the working tree.
> - **Shared by behaviour: `EventSettingsForm.tsx`** (T1.3). Feature 010
>   wraps it in `PhoneDisclosure` and renders it in its layout check,
>   whose fixture event already has `photo_quality: "fast"`. So the real
>   control is checked there. Add no element whose whole text is
>   "Settings", and no button whose name starts with "Settings": Feature
>   010's specs locate the panel that way.
> - **Order: either.** Whichever lands second runs both features'
>   checks (`npm test`, lint, build, and `npm run test:layout` once it
>   exists) before committing.
>
> **Estimate:** about 8 implementer-days plus two review rounds, against
> 13 working days from 12-02 to Fri 12-18.
> - The DB part (rows 1-4) takes about 1.5 days.
> - Rows 5-9 and 11 (the fake, the setting, sequencing, the check,
>   deletion, the audit) take about 4 days.
> - The originals page takes about 1 day.
> - The review fix rounds and shipping take about 1.5 days.
>
> C7 holds 12-18 with about 4 days of slack, if one lane works on it
> from 12-02. That is within Feature 008 §15g's allotment for C7 and C8
> together, but above its 1 lane-week for C7 alone. If it runs late,
> T3P.6 is the item that moves: it is C8, not C7. Feature 008 T6.9's
> earliest start moves with it, and T6.9 must still finish by 01-20.
>
> **Ticking.** T3P.20-T3P.22 are planner work, done in this spec, but
> each is ticked only when the tasks that carry it are done and
> exercised. Each names those tasks.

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
      (min(150 MB, 700 MB − baseline); *150 MB, the baseline measured
      at 13.3 MB on 2026-12-05, Feature 008 T2.1*) on the free plan for the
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
      for the name, under an hour old (24 hours from `20261202000000`,
      design §3c), in its photo's event's folder (T3P.15). An object of unknown size counts at the bucket's limit
      (T3P.16). The overshoot bound, and why one holder of the anon key
      can still open many uploads, is in design §3b, "The budget".
      Signed upload URLs add to it (§3b's box, §3c). The live refusals
      are Feature 008 T6.9 steps 5, 6a and 6b.
- [ ] T3P.4 SELECT and DELETE policies for `originals`: **owner identity
      match only** (`organizer_id = auth.uid()`, as `20261005000000`),
      never `can_moderate_event()`. Verify that a co-approver session
      is refused both, once Feature 009 exists.
- [ ] T3P.5 **Superseded 2026-12-01, not to be built** *(label moved to
      the front 2026-12-10, so the open box isn't read as work
      outstanding)*. The reservation replaced the path guard (T3P.13-
      T3P.15).
      `attach_photo_original()`'s path guard names this bucket's
      path shape. Upload sequencing (T3.3) writes to this bucket with the
      guest's anonymous client. No route handler.
      **Superseded 2026-12-01** (design §3b): the path guard is now the
      reservation. The name is chosen by the server inside the photo's
      event, and the INSERT policy checks it (T3P.15). "No route
      handler" stands.
- [x] T3P.6 Owner download: a short-lived signed URL per original,
      minted on an explicit action, and never embedded in a cached page
      (design §6's rule for originals, unchanged).
      *Amended 2026-12-01:* the name comes from `photo_originals`. It
      has no file extension, so give the download a filename with one
      taken from the object's stored content type. Next to the download,
      say that reviewers saw the display copies, not the originals
      (requirements US-19, added 2026-12-01; design §3b).
      **Amended again 2026-12-01 (design §3c, "The owner's originals
      page"). Ready to build.**
      - **Its own owner-only page**, `/dashboard/[slug]/originals`, in
        `src/app/(site)/dashboard/[slug]/originals/page.tsx`, with the
        manage page's guard. The button is
        `src/components/originals/OriginalDownloadButton.tsx`. Not a
        button in `PhotoManager`'s library tiles:
        - that file is Feature 010's to change now;
        - its tiles would have to query `photo_originals` on render,
          which Feature 010's layout check refuses;
        - the page also shows each original's size and format, which
          Feature 008 T6.9 step 3 and D2 record.
      - Its link is in T1.3's control. Settings is owner-only, and
        Feature 009 T5.3 omits it for co-approvers.
      - Read Next 16's docs in `node_modules/next/dist/docs/` before
        writing the page. `params` is a `Promise` (PROJECT.md,
        "Framework specifics").
      - **Contents**, from §3c:
        - the moderated-by-proxy line, word for word;
        - the counts;
        - the 100 most recent reservations, with status, size and type,
          or "Not received";
        - the error state, which never shows a zero.
      - **The button:** a 60-second signed URL with `download`, minted
        only on press. Nothing signed is rendered into the page.
      - **The filename:** `src/lib/originals/filename.ts`. Write
        `filename.test.ts` first. Cases: each of the five MIME types; an
        unknown type gives no extension; the slug and the first 8
        characters of the id.
      - Phone rules apply (PROJECT.md): 44 px targets, nothing sideways
        at 360 px.
      - **Verify:** `npm test`, lint and build. Live: T3.10 (the counts
        read 0 with the budget closed), then Feature 008 T6.9 steps 3-4.
- [x] T3P.7 With the budget closed, confirm an Archive upload still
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
      - **Decided 2026-12-01 (design §3c, Decision 2).**
        - Our client uses direct uploads only (T3.3).
        - Late arrivals are swept by `orphan_originals()` after every
          deletion (T3P.25, T3.6), not prevented.
        - Feature 008 T6.9 step 8 and T7.3 now close the budget, then
          wait at least the signed-URL lifetime before reading the
          bucket as final. T6.9 step 6a measures that lifetime and
          exercises a late landing on hosted Storage.
        - Tick when T3.6 is live and T6.9 step 6a is recorded.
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
      - **Decided 2026-12-01 (design §3c, Decision 1).**
        - A reservation lasts **24 hours**, by `create or replace` in
          the new migration `20261202000000` (T3P.25).
        - The window, the pause, the mode, the budget and deletion are
          still re-checked at completion, deliberately.
        - The client goes oldest reservation first, skips a reservation
          over 23 hours old, and retries transient failures twice
          (T3.3, T3.4).
        - **The incoming size is not relied on** for the course. It
          would change the policy and the function's signature two weeks
          before C7, and signed URLs bypass it anyway. T6.9 step 6b
          observes whether completion is re-checked at all, and records
          the answer in A16.
        - Tick when T3P.25 is live and T6.9 step 6b is recorded.
- [x] T3P.22 **Small follow-ups** (T3P.18 findings 4 and 5). None blocks.
      *Ticked 2026-12-10: its own condition, "T3P.24 and T3P.26 are
      done", has held since 2026-12-01.* All four folds were checked:
      - the harness case "a missing budget row refuses" is in
        `test/db/cases.sql`;
      - `display_bytes` is optional in `types.ts`;
      - design §7 says bulk download filters by status;
      - `PROJECT.md`'s policy table notes the INSERT policy's name.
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
      - **Folded 2026-12-01:**
        - the missing-budget-row case goes in T3P.24;
        - `display_bytes` optional goes in T3P.26;
        - the status filter is in design §7's box and the bulk-download
          bullet at the end of this file;
        - the policy-name note is made in PROJECT.md's table.
        - Tick when T3P.24 and T3P.26 are done.
- [ ] T3P.23 **Extend T3P.19's live block** (T3P.18, "could not check").
      - Add `storage.buckets.versioning_status` to row 08. If versioning
        were on, an owner's delete might archive rather than remove an
        original.
      - Add a `pg_indexes` row for `storage.objects`' unique
        `(bucket_id, name)` index.
      - Hosted Storage's real behaviour (T3P.20, T3P.21) is covered
        only by a live exercise in Feature 008 T6.9.
      **Amended 2026-12-01: one new block, run once `20261202000000`
      has applied (T3.10 step 2), and before the budget is opened
      (Feature 008 T6.9 step 1).** It replaces extending T3P.19's block,
      which has already run. The organizer runs it in the SQL editor;
      it is read-only.
      **Corrected 2026-12-07 (T3P.30): rows 05, 07 and 10, and the stop
      rules below.** Hosted Storage's schema now supports object
      versioning (T3P.30), so:
      - **row 05** reads both buckets and expects `DISABLED`;
      - **row 07** matches the current-version unique index, since the
        plain `(bucket_id, name)` index no longer exists;
      - **row 10 (new)** counts noncurrent versions, delete markers and
        versioned rows in each bucket, and expects none.

      The organizer's run of 2026-12-02 was of the old block. **Run
      this one before the budget opens**, and export the result as CSV
      or JSON rather than a screenshot.
      ```sql
      select '01 functions named ' || v.n as item, count(p.oid)::text as result, v.expected
        from (values ('originals_upload_allowed', '1'), ('owner_objects_present', '1'),
                     ('orphan_originals', '1'), ('attach_photo_original', '0')) v(n, expected)
        left join pg_proc p on p.proname = v.n and p.pronamespace = 'public'::regnamespace
       group by v.n, v.expected
      union all
      select '02 owner of ' || p.oid::regprocedure::text,
             pg_get_userbyid(p.proowner) || ' super=' || r.rolsuper || ' bypassrls=' || r.rolbypassrls
               || ' secdef=' || p.prosecdef || ' config=' || coalesce(p.proconfig::text, '(none)'),
             'bypassrls=true or super=true; secdef=true; config={"search_path=\"\""}'
        from pg_proc p join pg_roles r on r.oid = p.proowner
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('originals_upload_allowed', 'owner_objects_present', 'orphan_originals')
      union all
      select '02a ' || pg_get_userbyid(p.proowner) || ' (owner of ' || p.proname || ') may select ' || v.t,
             has_table_privilege(p.proowner, v.t, 'select')::text, 'true'
        from pg_proc p
       cross join (values ('storage.objects'), ('public.photo_originals')) v(t)
       where p.pronamespace = 'public'::regnamespace
         and p.proname in ('owner_objects_present', 'orphan_originals')
      union all
      select '02b authenticated may select ' || v.t,
             has_table_privilege('authenticated', v.t, 'select')::text, 'true'
        from (values ('storage.objects'), ('public.photo_originals')) v(t)
      union all
      select '02c select policies on ' || v.s || '.' || v.t || ' that apply to authenticated',
             count(pol.polname)::text, '(record it; at least 1)'
        from (values ('storage', 'objects'), ('public', 'photo_originals')) v(s, t)
        left join pg_class c on c.relname = v.t and c.relnamespace = v.s::regnamespace
        left join pg_policy pol on pol.polrelid = c.oid and pol.polcmd in ('r', '*')
                               and (pol.polroles = '{0}' or pol.polroles @> array['authenticated'::regrole::oid])
       group by v.s, v.t
      union all
      select '03 ' || v.who || ' may call ' || v.fn,
             has_function_privilege(v.who, v.fn, 'execute')::text, v.expected
        from (values ('anon',          'public.owner_objects_present(text, text[])', 'false'),
                     ('authenticated', 'public.owner_objects_present(text, text[])', 'true'),
                     ('anon',          'public.orphan_originals(uuid)',              'false'),
                     ('authenticated', 'public.orphan_originals(uuid)',              'true'),
                     ('anon',          'public.originals_upload_allowed(text)',      'true')) v(who, fn, expected)
      union all
      select '04 reservation lifetime is 24 hours',
             (strpos(pg_get_functiondef('public.originals_upload_allowed(text)'::regprocedure),
                     'interval ''24 hours''') > 0)::text,
             'true'
      union all
      select '05 bucket ' || b.id || ' versioning_status',
             coalesce(to_jsonb(b) ->> 'versioning_status', '(no such column)'),
             'DISABLED'
        from storage.buckets b where b.id in ('photos', 'originals')
      union all
      select '06 originals bucket columns',
             (select string_agg(k, ',' order by k) from jsonb_object_keys(to_jsonb(b)) k),
             '(record it)'
        from storage.buckets b where b.id = 'originals'
      union all
      select '07 unique index on storage.objects (bucket_id, name) where archived_at is null',
             count(*)::text, '1'
        from pg_indexes i
       where i.schemaname = 'storage' and i.tablename = 'objects'
         and i.indexdef ilike 'create unique index % on storage.objects using btree (bucket_id, name%) where (archived_at is null)'
      union all
      select '08 originals budget: rows, bytes', count(*) || ', ' || coalesce(sum(g.bytes)::text, 'none'), '1, 0'
        from public.originals_budget g
      union all
      select '09 migration 20261202000000 recorded', count(*)::text, '1'
        from supabase_migrations.schema_migrations m where m.version = '20261202000000'
      union all
      select '10 ' || v.b || ' objects: noncurrent, delete markers, versioned',
             count(*) filter (where (to_jsonb(o) ->> 'archived_at') is not null) || ', '
               || count(*) filter (where (to_jsonb(o) ->> 'is_delete_marker')::boolean) || ', '
               || count(*) filter (where (to_jsonb(o) ->> 'is_versioned')::boolean),
             '0, 0, 0'
        from (values ('photos'), ('originals')) v(b)
        left join storage.objects o on o.bucket_id = v.b
       group by v.b
      order by 1;
      ```
      Every row with an expected value must match. **If a row differs,
      do not open the budget**, and tell the planner:
      - ~~Row 05 shows a value, or row 06 lists any key mentioning
        versions~~ *(replaced 2026-12-07: on a healthy project row 05
        reads `DISABLED` and row 06 lists `versioning_status`, so this
        rule, read literally, stops every run)*.
      - **Row 05 is not `DISABLED` for either bucket, or row 10 is not
        `0, 0, 0`:** versioning is on, or has been. A delete then adds a
        delete marker and keeps the bytes as a noncurrent version, so
        T3.6's deletion would never confirm "gone" (T3P.30). **Do not
        change the setting:** a bucket can never return to `DISABLED`.
        Stop, and tell the planner.
      - **Row 05 reads `(no such column)`:** Storage's schema is not the
        one T3P.30 read. Stop, and tell the planner.
      - **Row 07 is 0:** paste `select indexname, indexdef from
        pg_indexes where schemaname = 'storage' and tablename =
        'objects' order by 1;`. "One current object per name" rests on
        that index.
      - **Rows 01-04:** the migration did not apply as written.
      - Row 06 is a record only.

      The implementer runs the block against the local harness to check
      it parses (as for T3P.19), with row 09 removed there, and records
      that here. Tick when the organizer's run matches.
      **Harness check of the corrected block, 2026-12-07 (planner
      role):** a throwaway Postgres 16 cluster with `test/db/stubs.sql`,
      every migration, `after_migrations.sql`, and a stub
      `supabase_migrations.schema_migrations`, so row 09 ran too.
      - **On the stub as it is today** (a plain unique `(bucket_id,
        name)` index, no versioning columns), the block parses and runs.
        Row 05 reads `(no such column)` and row 07 reads `0`, as they
        should for a schema that is not the live one. The **old** row 07
        reads `1` there, which is why the earlier harness check passed
        while the live run returned 0.
      - **On a live-shaped stub** (T3P.30's columns and indexes, from
        supabase/storage migrations 0062, 0065-0067, 0071 and 0072), all
        29 rows match. Row 05 is `DISABLED` for both buckets, row 07 is
        `1`, and row 10 is `0, 0, 0` for both. The old row 07 reads `0`
        there, reproducing the organizer's result.
      - **With `originals` set to `ENABLED`,** and one original deleted
        the way Storage does it (the row archived and a delete marker
        written), row 05 reads `ENABLED` and row 10 `1, 1, 2`. Both
        stop the run, as intended.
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

### Second migration, for the client half (added 2026-12-01; design §3c)

`20261201000000` is frozen. Everything here goes in a **new** file,
`supabase/migrations/20261202000000_originals_lifetime_and_checks.sql`.
Any later timestamp is fine, as long as it sorts after
`20261201000000`; if it differs, use it everywhere these tasks say
`20261202000000`. The work also touches `test/db/` and
`src/lib/supabase/types.ts`. It is idempotent like every migration here
(PROJECT.md), and the harness applies it twice. No signature changes,
so no `drop` is needed. T3P.23 is the organizer's block for after it
applies.

- [x] T3P.24 **Red phase: write every case below before writing the
      migration**, run them, and record here which fail. New cases
      should fail because the function or the lifetime they need does
      not exist yet. Every other case should pass. Same rule as T3P.12:
      **a red-phase case may not be deleted or weakened later to reach
      green; report it instead.** The one change to an existing case is
      the planner's, signed off here. Name each new case after T3P.25.
      - **Changed** (the T3P.15 case "a reservation admits one object,
        for an hour, in its own event's folder", `cases.sql` ~1055-1073):
        - 61 minutes becomes `interval '24 hours 1 minute'`, still
          refused;
        - 59 minutes becomes `interval '23 hours 59 minutes'`, still
          accepted;
        - the title says "for 24 hours";
        - the message says "24 hours and 1 minute old: refused".

        It will fail until T3P.25, for the reason it names.
      - "a missing budget row refuses" (T3P.22). As superuser, delete
        the row, then open E1 as Archive. A fresh reservation's upload
        is refused. The submission returns null, and the photo is
        accepted.
      - "`owner_objects_present`: the owner learns which of their names
        exist":
        - seed two objects in E1's `originals` folder and one in E1's
          `photos` folder;
        - the owner asks for those three names plus two absent ones,
          once per bucket;
        - each answer is exactly the present names, sorted;
        - an empty array gives `{}`.
      - "`owner_objects_present` refuses everyone else":
        - a list including a name in E2's folder (another owner's
          event) raises `42501`, even when the rest are the caller's;
        - a co-approver session raises `42501`, and so does any other
          account;
        - a visitor gets `permission denied`;
        - bucket `avatars` raises `22023`;
        - 1,001 names raise `22023`.
      - "`owner_objects_present` never answers absent when it cannot
        see". Re-own it to `t_nobypass`, built as in the T3P.8 case, so
        it can read `events` and see only some objects through a policy.
        It raises `42501`; it does not return a partial array.
      - "`orphan_originals` returns exactly the objects no reservation
        points at". In E1's folder:
        - A has a reservation, and its photo exists: not returned;
        - B's photo has been deleted: returned;
        - C was seeded with no reservation: returned.

        An orphan in E2's folder is not returned for E1. A `photos`
        object in E1's folder is not returned. With 1,001 orphans,
        exactly 1,000 come back.
      - "`orphan_originals` refuses everyone but the owner". A
        co-approver raises `42501`, and so does another account. A
        visitor gets `permission denied`.
      - "`orphan_originals` fails closed". Re-owned to `t_nobypass`, it
        raises `42501`.
      - "the two new functions: one each, `security definer`, search
        path pinned, execute for `authenticated` only". `pg_proc` has
        one row for each. `prosecdef` is true. `proconfig` pins
        `search_path`. `has_function_privilege` is false for `anon` and
        true for `authenticated`.

- [x] T3P.25 **The migration** (design §3c, "The migration").
      - **`originals_upload_allowed(text)`:** copy the body from
        `20261201000000` exactly, and change only `interval '1 hour'` to
        `interval '24 hours'`, written exactly so (T3P.23 row 04 reads
        it). Restate its revoke and grant exactly.
      - **`owner_objects_present` and `orphan_originals`:** as
        sketched. Revoke execute from `public, anon, authenticated`,
        then grant it to `authenticated`.
      - **A header comment** naming the tasks and design §3c, and
        saying:
        - the bucket's settings still belong to `20261201000000`;
        - an object without a reservation is treated as an orphan, so a
          reservation must never be deleted by hand.
      - **Verify:**
        - every T3P.24 case passes, and no case that passed before
          fails. Record the count;
        - a textual diff of the two definitions of
          `originals_upload_allowed` shows only the interval;
        - mutation checks, each recorded:
          - `'24 hours'` back to `'1 hour'` fails the changed T3P.15
            case;
          - removing `owner_objects_present`'s ownership check fails its
            refusal case;
          - removing its bypass guard fails the "never answers absent"
            case;
          - removing `orphan_originals`'s `not exists` fails its first
            case;
          - removing its ownership check fails its refusal case.
        - T3P.23's block parses against the harness.

- [x] T3P.26 **Types** (`src/lib/supabase/types.ts`).
      - Add `owner_objects_present` (`{ p_bucket: string; p_names:
        string[] }` returns `string[]`) and `orphan_originals` (`{
        p_event_id: string }` returns `string[]`) to `Functions`.
      - Make `Photo.display_bytes` optional, `display_bytes?: number |
        null` (T3P.22): it is absent until applied.
      - **Verify:** lint, build and `npm test` are clean, with
        `decidePhoto.test.ts` unchanged.

- [x] T3P.27 **Cold review of T3P.24-T3P.26**, by the `reviewer`
      agent. Brief it with design §3c, these tasks, and the diff of
      `supabase/migrations/20261202000000_*`, `test/db/` and `types.ts`.
      Never give it the implementer's account. **Gates merging the
      migration.** Its findings come back to the planner.

      **Done 2026-12-01: Go.** Merged to `main` by **cherry-picking
      `d5d3d3f` and `0b145cd` only**, as `a76ca29` and `15ae7fd`. The
      branch tip carried the unreviewed client half, so a fast-forward
      would have deployed it. The review's evidence, recorded here for
      T3P.24 and T3P.25:
      - **Red phase** (`d5d3d3f`'s tests, no new migration): 8 failing,
        107 passing. Each failure names its own reason: a missing
        function, or the old hour refusing 23h59m. The missing-budget-row
        case was already green, and mutation M19 shows it can fail.
      - **Green:** 115 of 115.
      - **Textual diff** of the predicate against `20261201000000`: only
        line 42 differs (`'1 hour'` to `'24 hours'`). All eight refusals
        are byte-identical, and the INSERT policy is untouched.
      - **Mutations:** 30 run, 28 caught, including all five T3P.25
        names. Two survive; T3P.28 covers them.
      - **Hosted-like owner** (bypasses RLS, not superuser, RLS forced):
        `orphan_originals` returned exactly 52 unreserved objects among
        1,100 reserved, in 3 ms. Without the bypass, both new functions
        raise `42501`.
      - **Test integrity:** the only change to an existing case is
        T3P.15's lifetime case, as signed off.
      - **T3P.23's block** parses on the harness, and its 17 rows match.
- [x] T3P.28 **Follow-ups from T3P.27** (none blocks anything).
      - **Strengthen two cases, against surviving mutations.**
        - Seed `ob` before `oa` in `owner_objects_present`'s "sorted"
          case (`cases.sql` ~1178); removing `order by` survives today.
        - Add a mixed-ownership list with the **foreign name first**
          (~1198); a "last name only" ownership check survives today.
      - **Extend T3P.23's live block, row 02.** Add, for both new
        functions and the replaced predicate, `prosecdef` and
        `proconfig` (the pinned search path), and the owner's read
        access to `storage.objects` and `photo_originals`.
      - **Run-book line** (Feature 008 T6.4): never put files into an
        event's `originals/{event}/` folder by hand. `orphan_originals`
        treats any unreserved object there as an orphan, and the sweep
        deletes it. That includes nested paths and the dashboard's
        `.emptyFolderPlaceholder`.
      - **Migration numbering.** `20261202000000` was dated a day ahead.
        **Every later migration must be numbered after it**, or the
        Supabase CLI refuses it as older than an applied one. Record
        this in `supabase/README.md`.
      - **For T3.9:** with more than 1,000 orphans, the sweep's second
        call returns names beyond the first 1,000. Those are neither
        removed nor counted as remaining in that run.

      **Done 2026-12-06 (no migration written).**
      - **Two cases strengthened**, in `cases.sql`. `ob` is now seeded
        before `oa`, and a mixed list with the foreign name first
        raises 42501. **Seen red against the surviving mutations**
        (migration edited temporarily, restored, `git status` clean):
        dropping `order by o.name` fails the "sorted" case; checking
        only the last name fails the new foreign-first assertion, and
        with the assertion removed that mutation passes 116 of 116, so
        it is the new line that catches it.
      - **T3P.23's block, row 02,** now also reports `secdef` and
        `proconfig`, with two new rows: `02b` the `authenticated`
        select privilege on `storage.objects` and `photo_originals`, and
        `02c` the count of select policies that apply to
        `authenticated` on each. The edited block (row 09 removed, as
        the harness has no `supabase_migrations`) was run on a scratch
        harness cluster and returned every row, with `secdef=true` and
        `config={"search_path=\"\""}` for all three functions. The
        organizer's earlier run of the old block stands; re-running
        needs this block.
      - **The run-book line** is in Feature 008 T6.4's Originals entry.
      - **Migration numbering** was already in `supabase/README.md`
        ("Numbering after 2026-12-01"); nothing to add.
      - **The T3.9 note** is T3.11, above.
- [x] T3P.29 **From the follow-up batch's cold review (2026-12-06;
      planner role).**
      1. **The live block's row 02 expected literal had doubled
         backslashes.** It would have stopped the organizer at Feature
         008 T6.9 step 1. Fixed in the spec: `config={"search_path=\"\""}`,
         checked against Postgres 16. **Row 02a was added:** each
         function's owner may select `storage.objects` and
         `public.photo_originals` (the function owner's privilege, which
         02b/02c don't check). Spec-only, done.
      2. **T3.12 must not claim a deletion that didn't happen.**
         `originalGone` also covers an original that never finished
         uploading. Use `REASON_REFUSED_ORIGINAL_GONE` only when this run
         deleted that photo's original. Otherwise keep the old reason and
         its "tell the maintainer" advice. Unit case, red first.
      3. **T3.11 leftovers.**
         - The `SweepSummary` docs (`deletePhotos.ts` near lines 48 and
           50) still say "the first ask" and "both asks". Design §3c
           step 5 still describes one round: add a dated note.
         - Deleting `stopped ||` (near line 536) passes every case. Add
           a case that fails without it.

      **Done 2026-12-06** (item 1 was spec-only).
      - Item 2: `originalGone` now needs a name that `remove()` reported
        deleting in this run (`deletedNames`). New case: a reservation
        whose original is absent, never uploaded, then a refused display
        copy, expects `REASON_REFUSED`. **Seen red first** (it got the
        new reason); green after.
      - Item 3: the `SweepSummary` docs are corrected; design §3c step 5
        has a dated amendment. New case: a failing removal with a fresh
        name in the next answer expects one removal, two asks and
        `found 3, remaining 3, errors 1`. **Seen red with `stopped ||`
        deleted** (2 removals instead of 1); restored.
      **Review round 2 (2026-12-06): Go.** `deletedNames` can't claim a
      deletion this run didn't make; three mutations were caught. **Live as
      `2c33e8e`.** *Accepted (planner role):* on a retry after run 1
      deleted the original and Storage refused the display copy, the
      message becomes `REASON_REFUSED` ("Nothing was lost or changed…
      tell the maintainer"). The client can't tell "deleted by an earlier
      run" from "never uploaded". At that point the maintainer advice is
      the right advice, so no change.
- [x] T3P.30 **`storage.objects` is versioned now (read live 2026-12-07,
      from Feature 012 T0.3's row 8). Planner work before Feature 008
      T6.9 opens the budget.**
      - **The live indexes** (organizer's export):
        - unique `idx_objects_current_version` on `(bucket_id, name
          COLLATE "C") WHERE archived_at IS NULL`;
        - unique `idx_objects_null_version` on the same `WHERE NOT
          is_versioned`;
        - unique `objects_bucket_id_name_version_key` on `(bucket_id, name
          COLLATE "C", version) NULLS NOT DISTINCT`;
        - unique `objects_archived_order_uq` on `(bucket_id, name, archived_at)
          WHERE archived_at IS NOT NULL`;
        - `idx_objects_delete_markers`, `objects_archived_due_idx`,
          `idx_objects_bucket_id_name`, `idx_objects_bucket_id_name_lower`,
          `name_prefix_search`, `objects_pkey`.
      - **So there is no plain unique `(bucket_id, name)`.** Uniqueness
        holds per *current* version only.
      - **Consequences to decide:**
        1. **The live block's row 07 would fail on a healthy project.**
           Its pattern (`create unique index % … (bucket_id, name)`)
           matches nothing now, and the block says "do not open the
           budget". Rewrite row 07 to the current shape, and add a row
           that proves our buckets (`photos`, `originals`) are **not
           versioned**: no row with `archived_at` set, or with
           `is_delete_marker` or `is_versioned` true. Also read the
           bucket's own versioning setting. Its column name is
           unverified; read the provider's storage source or
           documentation.
        2. **Delete semantics.** If a bucket were versioned, an owner's
           delete might archive the object or add a delete marker. The
           bytes would remain, and `owner_objects_present` (reading by
           name) would still see a row. That fails safe ("not confirmed
           gone") for T3.6, but quota would not be freed. Decide whether
           `owner_objects_present` and `orphan_originals` should count
           only current objects (`archived_at is null and not
           is_delete_marker`). That needs a migration, numbered after
           `20261202000000`, plus `test:db` cases with the versioning
           columns in the stub.
        3. Feature 008 T6.9 step 1 runs the corrected block. T3.10's
           question ("one object per name") is answered: **one current
           object per name**.

      **Done 2026-12-07 (planner role). The planner's part is complete:
      no migration.** The organizer's run of the corrected block is
      T3P.23's tick. T3P.31 is the implementer's.

      **How versioning works.** Sources:
      - **Source:** `github.com/supabase/storage` at `2ef33f3` (main,
        2026-12-04), cloned and read 2026-12-07. Hosted Storage may run
        another version, so the live block is the check of record.
      - **Documentation:** `supabase.com/docs/guides/storage/buckets/object-versioning`,
        `…/management/delete-objects` and `…/buckets/lifecycle-policies`,
        each "Updated Nov 25, 2026", read 2026-12-07. Versioning is
        marked **"Public Alpha"**.

      What they say:
      - **The bucket setting** is `storage.buckets.versioning_status`,
        `text not null default 'DISABLED'`, one of `DISABLED`, `ENABLED`
        and `SUSPENDED` (`migrations/tenant/0062-object-versioning-core.sql`
        lines 6-7 and 18-20). Added 2026-08-18, writable since 2026-10-09
        (`0074`).
      - **Off by default, for existing and new buckets.**
        - The column's default fills every existing bucket (0062:6-7).
        - The API creates a bucket `DISABLED` unless asked
          (`src/storage/database/pg.ts:670`). A bucket made by SQL, as
          `20261201000000` makes `originals`, takes the column default.
        - Documentation: "`DISABLED`: Versioning has never been turned
          on. This is the default."
      - **One way only.** `DISABLED` can become `ENABLED`, and then
        `ENABLED` and `SUSPENDED` swap freely. Nothing returns to
        `DISABLED`, and `DISABLED` cannot become `SUSPENDED`. A trigger
        enforces it (`0074-unlock-object-versioning.sql:3-26`), and the
        documentation's status table agrees.
      - **Who can turn it on:**
        - the API's `createBucket` or `updateBucket` (service role). On
          a multi-tenant host this is gated by a per-project feature
          flag (`src/storage/versioning/guards.ts:11-31`). *Unverified:*
          whether hosted projects have that flag on. The documentation
          shows the SDK call with no flag. Also unverified: whether the
          dashboard has a switch for it.
        - a direct SQL `update` of the column. Only the transition
          trigger guards it. The service-role trigger covers only the
          lifecycle columns (`0068-bucket-lifecycle-configuration.sql:150-158`).
      - **Object columns** (0062:40-43):
        - `archived_at timestamptz`: null for the current version, a
          time for a noncurrent one;
        - `is_delete_marker boolean not null default false`;
        - `is_versioned boolean not null default false`: true when
          written while `ENABLED`;
        - `version text` already existed and holds the version id.

        The indexes are the ones in the organizer's export (0065-0067,
        0071, 0077, 0078). `bucketid_objname` was dropped on 2026-09-11
        (0072).
      - **A delete with no version id**, which is what `remove()` sends:
        - **`DISABLED`:** the current row is deleted (`DELETE … AND
          archived_at IS NULL`), and its bytes are removed
          (`pg.ts:1777-1830`; `src/storage/object.ts:405-500`).
        - **`ENABLED`:** the current row is archived (`archived_at =
          clock_timestamp()`), and a delete-marker row with no metadata
          becomes the current version. No bytes are freed: "A delete
          marker keeps every versioned row" (`object.ts:477`;
          `pg.ts:1534-1540, 1567-1600, 1784-1800`).
        - **`SUSPENDED`:** a marker replaces the one non-versioned row in
          place, freeing only its bytes. Versioned rows are archived.

        The documentation's table "Writes and deletes by status" says
        the same.
      - **Lifecycle rules** delete noncurrent versions only, and do
        nothing while a bucket is `DISABLED` (documentation;
        `pg.ts:3694`).
      - **RLS** applies to every version (documentation, "Permissions").

      **What the live project holds.** `originals` read `DISABLED` live on
      2026-12-02 (T3.10's record, row 05). `photos` has not been read.
      The corrected row 05 reads both, and row 10 shows whether either
      bucket holds any noncurrent row or delete marker.

      **Item 1: done.** T3P.23's block, rows 05, 07 and 10, and its stop
      rules. The harness check is recorded under T3P.23.

      **Item 2: decided. No migration. The two functions keep counting
      every row with a given name, current or not.**
      - **Why.** Under versioning, a noncurrent row or a delete marker
        means the bytes still exist.
        - Counting only current objects would make `owner_objects_present`
          answer "absent" after a delete that only wrote a marker. T3.6
          would then delete the photo row while its original persisted
          as a noncurrent version. That is the unfindable but persisting
          image that `PROJECT.md` ("Where the data lives") orders
          deletion to avoid, and that principle 2 rules out.
        - Counting every row fails safe. Deletion refuses to confirm
          "gone", the photo stays, and the owner sees the failure.
        - Likewise `orphan_originals` keeps listing such a name, so the
          sweep's `remaining` stays above zero and warns rather than
          falling silent.
      - **With versioning off** (rows 05 and 10, before the budget
        opens), every row is current. The two readings then give the
        same answer, so there is nothing to change.
      - **Observed on the harness** with `originals` set `ENABLED` and one
        original deleted Storage's way: both functions return the
        deleted name, twice, once per row. The client reads a set, so
        the repeat is harmless.
      - **Also observed, recorded, not changed:** the budget predicate
        counts a delete marker, which has no `size`, at the bucket's
        limit of 25 MiB. A versioned `originals` bucket would close the
        budget after a few deletions. That fails closed.
      - **Pinned by T3P.31**, so that nobody "tidies" the functions into
        counting current objects only.

      **Item 3.** Feature 008 T6.9 is amended: its preconditions name the
      corrected block, and step 8 confirms the bucket empty by SQL. So
      are T5.9 (rows 05 and 10 again before the budget is raised), T7.3
      and T6.4's run book ("never turn on versioning"). Design §3b's
      guard table and §3c are amended, and so is `PROJECT.md`, "Where
      the data lives".
- [x] T3P.31 **The harness mirrors hosted Storage's versioning schema,
      and two cases pin T3P.30's decision.** Not a gate for the budget:
      the live block is. No migration.
      1. **`test/db/stubs.sql`.**
         - `storage.buckets` gains `versioning_status text not null
           default 'DISABLED'`, with its `check` on the three values.
         - `storage.objects` gains `version text`, `archived_at
           timestamptz`, `is_delete_marker boolean not null default
           false` and `is_versioned boolean not null default false`.
         - `bucketid_objname` is replaced by Storage's own indexes:
           - `idx_objects_current_version`, unique on `(bucket_id, name
             collate "C") where archived_at is null`;
           - `idx_objects_null_version`, unique on the same `where not
             is_versioned`;
           - `objects_bucket_id_name_version_key`, unique on `(bucket_id,
             name collate "C", version) nulls not distinct`;
           - `idx_objects_delete_markers`.
         - The comment names supabase/storage's migrations and T3P.30,
           and "one object per name" becomes "one current object per
           name".

         **Verify:** `npm run test:db` passes exactly as before (116 at
         the time of writing).
      2. **Two cases, appended to `cases.sql`.**
         - "T3P.31 owner_objects_present reports a name whose rows are a
           noncurrent version and a delete marker".
           - Seed in E1's `originals` folder:
             - `kept`: a noncurrent row (`archived_at` set,
               `is_versioned` true) and a delete-marker row
               (`is_delete_marker` and `is_versioned` true, no
               metadata);
             - `noncurrent-only`: one noncurrent row.
           - As the owner, ask for `kept`, `noncurrent-only` and
             `absent`. Expect `kept` and `noncurrent-only` in the
             answer, and `absent` not.
         - "T3P.31 orphan_originals lists a name whose only rows are a
           noncurrent version and a delete marker". Seed `kept` as above,
           with no reservation. As the owner, it is in the answer.

         Both pass on today's functions. **Breakage:** in the working
         tree, add `and o.archived_at is null and not
         o.is_delete_marker` to both functions' reads of
         `storage.objects`. Both cases must fail, and nothing else. Then
         restore it, and `git diff -- supabase` must be empty.
      3. **Review:** with the next merge that touches `test/db/`. Feature
         012's Phase 6 also edits `stubs.sql`, so the two stub edits can
         be reviewed together.

      **Prototyped by the planner, 2026-12-07,** in a scratch copy of
      `test/db/`, outside the repository:
      - with the stub change, all 116 existing cases pass, and so do the
        2 new ones (118);
      - with the breakage, exactly the 2 new ones fail (116 pass, 2
        fail).

      Nothing was committed from it. Write the cases from this
      description.

      *Record, 2026-12-07 (implementer).* Cases written first, against the
      old stub: both failed on `column "version" of relation "objects" does
      not exist` (116 passed, 2 failed). With the stub change: **118 of
      118**, the 116 unchanged. (The existing case that expects `bucketid_objname|duplicate|unique` on a second upload still passes, on "duplicate".)
      **Breakage**
      (both functions' reads of `storage.objects` given `and o.archived_at
      is null and not o.is_delete_marker`): exactly the two new cases
      failed (116 passed, 2 failed), then restored, `git diff -- supabase`
      empty. One departure from the description, forced by the functions:
      a name with two rows comes back twice (`array_agg` over rows, no
      `distinct`), so the cases compare the **distinct** names in the
      answer, which is the membership the task asks for; the functions are
      untouched. `test/db/README.md`'s description of the stub is updated.
      Review: with the next merge touching `test/db/`.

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
      *Amended 2026-12-01 (T3.4):* also go back online within 2 minutes,
      and confirm the original arrives on a retry. Then stay offline
      past the third attempt, and confirm the guest's line counts down
      to nothing with no message. Needs the budget open, so run it with
      Feature 008 T6.9.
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
      *Stale, noted 2026-12-10:* since 2026-11-30 every push to `main`
      deploys (`PROJECT.md`, "Migrations and deploy order"). There is no
      separate redeploy step. What is built of this feature is live:
      the client half since 2026-12-01 (T3.9, T3.10). The box stays
      open because Phase 2, Phase 4 and the R2 path are not built.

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
      *Added later on 2026-12-01 (design §7's box; T3P.22):*
      - filter by photo status, defaulting to `approved`. An original
        can arrive up to 24 hours after submission, so a rejected photo
        may have one;
      - reuse `src/lib/originals/filename.ts`;
      - do not read the bucket as final until the budget is closed and
        the signed-URL lifetime has passed.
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
