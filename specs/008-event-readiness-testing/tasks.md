# Tasks: Event Readiness — the Wood Badge Course

Each task is checked off `[x]` only once actually done — and for this
feature, "done" almost always means **a number or an answer written
into this file**, not an action performed. A ticked box with no
recorded figure behind it is worth nothing here; per
`specs/CONSTITUTION.md`, say plainly what was and wasn't checked.

**No application code is written by this feature.** Several tasks
*conclude* that code should change; those conclusions become their own
specs (design §14).

## Schedule anchor

**S1** = session 1, Fri 2027-02-05 to Sun 02-07 (event 1). **S2** =
session 2, Fri 2027-03-05 to Sun 03-07 (event 2). **R** = end of
retention, ~2027-03-21, two weeks after the course for both events
(decided 2026-11-30, design §15i Q1). Older text below says **E**:
read it as S1's first day.

- [x] **T-0 Confirm the actual course dates before anything below is
      scheduled.** Every date in this file is derived from E and moves
      with it. This is thirty seconds of work and invalidates the whole
      timeline if skipped.
      ~~Confirmed 2026-10-04 with the organizer (recorded in Feature
      009 design §13): the course is February 2027 and E = 2027-02-05,
      exactly as this file was anchored.~~
      **That tick was wrong, and is recorded rather than erased.** On
      2026-10-04 the organizer confirmed **"February 2027": the
      month.** The day 2027-02-05 was this file's own placeholder,
      restated back as if it were the organizer's answer. The thirty
      seconds were not spent asking the question that mattered: *what
      are the dates?* The answer would have been "two sessions".
      **Properly confirmed by the organizer on 2026-11-30:** S1
      2027-02-05 to 02-07, S2 2027-03-05 to 03-07, retention ~two weeks
      after the course. Ticked for that confirmation only. See
      requirements.md, "The dates, and how the first one hardened".

**The October milestone table is retired.** Every date in it passed
with its work undone (documentation answers by 10-30, measurements by
11-13, the gate on 11-20, mitigations specced by 11-27). It remains in
git history. **The plan is design §15**: the calendar is §15e, and each
item's tier and date per branch is §15f. The tasks below carry a
**[Pro]**, **[Free]** or **[both]** tag where the branch matters, and
the date by which they must be done.

> **Decided 2026-11-30: Pro, upgrading Fri 2027-01-22** (design §15j;
> `CONSTITUTION.md` row 7). **Every task tagged [Free] is not done for
> this course.** Each stays unticked, as the record of the rejected
> branch. The organizer answered Q1-Q7 the same day (design §15i). Q8,
> the staff weekend's date, is still open.

## Phase 0 — Answer from documentation, not by experiment (US-25)

Gates Phase 5. T0.1 gates the *thresholds* in design §11b, so it is
first. None of these needs a running test.

**Re-planned 2026-11-30.** None of these was done by the gate. Each now
carries its branch and its date. On the Pro branch only T0.5 and T0.7
are needed.

- [ ] T0.1 **What does the platform do when free egress is exceeded —
      bill, throttle, refuse writes, or stop the project?** Answer from
      the provider's own documentation (billing / usage / spend-cap
      pages) or support. **Do not answer this by driving the live
      project past a limit** (design §10). Record the answer and its
      source in design §0, replacing the "not known" text — an
      unanswerable question should end as a recorded answer, not as an
      open task. Note that free-plan support may be community-only;
      budget for that.
      **[Free] by Fri 2026-12-11** (design §15f, C10). Not needed on Pro.
- [ ] T0.2 *Only if T0.1 cannot be settled from documentation*: drive
      the **disposable** project (T1.5) past 5 GB of egress and record
      what happens — warning email, throttle, 402/403, project
      suspension — and how long after the threshold it happens.
      Timebox: if T0.1 is answered, skip this entirely.
      **Will not be run for this course** (design §15h). If T0.1 cannot
      be answered from documentation, the free branch applies
      criterion 1's 2× margin as though the answer were "stop".
- [ ] T0.3 **What does "200 concurrent peak connections" count** —
      WebSocket connections or channel subscriptions? The app opens two
      channels per slideshow client over one socket
      (`Slideshow.tsx:110`, `:160`), so the answer is 85/200 or 170/200
      at this event (design §4). Also record how a realtime *message*
      is counted (per broadcast, or per recipient), which decides
      whether the 2 M figure has 6× headroom or none.
      **[Free] only if Q2 says many phones**, by 2026-12-11. It decides
      K7, the channel merge.
- [ ] T0.4 Record whether a `304` revalidation is billed as egress, a
      request, or nothing, and whether CDN-cached bytes count against
      the separate cached-egress allowance. **This is the documentation
      half of Feature 006 T0.4**; T2.2 is the empirical half. Write the
      answers into `specs/PROJECT.md`'s free-tier table and tick the
      corresponding half of Feature 006 T0.4 there.
      **[Free] only if Q2 says many phones** (with T2.2), by 2026-12-11.
- [ ] T0.5 Confirm the paid tier's realtime caps and the free tier's
      database backup position (design §0, §11e). Both are currently
      assumed and neither is load-bearing yet; they become load-bearing
      at the gate.
      **[Pro] before the upgrade** (design §11e). Add the two billing
      questions §11e depends on: whether Pro is prorated (*assumption
      A6*), and whether a second project in the organization is charged
      compute (*assumption A13*).
      *Documentation answers, 2026-12-10 (Claude, read-only; pages
      fetched that day). The box stays open: the organizer confirms A6
      on the billing page, and A13 and backups are not yet answered.*
      - **Realtime caps, Free / Pro** (`supabase.com/docs/guides/
        realtime/limits`):
        - concurrent connections 200 / 10,000;
        - messages per second 100 / 2,500;
        - channel joins per second 100 / 2,500;
        - channels per connection 100 / 100;
        - broadcast payload 256 KB / 3,000 KB.

        Enforced by refusal (`too_many_joins`) or disconnection. "Pro
        and Team have the same limits, with or without a spend cap";
        support can raise them on paid plans. The pricing page's Pro
        quotas: 500 peak connections and 5 M messages a month, then
        $2.50 per million. All well above the course's 50-80 viewers.
      - **Proration (A6): not answered by the docs.** "The subscription
        plan fee is charged upfront … usage-charges … in arrears"
        (`…/platform/billing-faq`). **Organizer:** confirm the first
        charge on the billing page before 01-22.
      - **Does the upgrade restart anything?** The docs describe no
        restart for the plan change itself. Compute is **not**
        auto-upgraded ("because of the downtime incurred"), and a
        compute change means "less than 2 minutes of downtime"
        (`…/platform/compute-and-disk`). So: change the plan only, not
        compute, on 01-22.
      - **Spend cap:** on by default on Pro. When an item reaches its
        cap, "further usage of that item is disallowed until the next
        billing cycle" (`…/platform/cost-control`). It covers storage
        size, egress, Realtime messages and peak connections, MAU,
        disk size and others. It does not cover compute.
        - Storage: 100 GB included, then about $0.021 per GB a month.
        - Egress: 250 GB included, then $0.09 per GB.
      - **Pausing:** Free projects pause "after 1 week of inactivity".
        Pro: "Never" (`supabase.com/pricing`). The 01-04 wake check
        is still needed, because the project is on Free until 01-22.
- [ ] T0.6 Confirm how many free projects the organization may have. If
      the answer is one, design §9c's whole environment split falls
      back to "measure on production once, early, and answer T0.1 from
      documentation only" — record which world we are in before Phase 2
      is planned.
      **[Free] only if T2.2 is to be run** (Q2 says many phones).
- [ ] T0.7 **[both] Read the billing period's start and end dates** from
      the organization's billing page, and record which period each of
      S1, S2 and the retrieval falls in (design §2e, *assumption A8*).
      Five minutes. By 2026-12-11.

## Phase 1 — Functional verification that has never been run (US-32)

**Blocks all load testing.** Measuring the performance of behaviour
that has never been confirmed to work produces numbers about nothing.
All of these need a signed-in organizer session, which no previous
session has had, and T1.1 blocks most of them.

**Re-planned 2026-11-30.** The "signed-in session" blocker has gone:
the maintainer drove several of these live on 2026-10-05 (Feature 007's
tasks record which). T1.1 and T1.2 are ticked **on Feature 007's
recorded verifications, not re-run for this re-plan**. The rest are
**[both] Comfortable K1, by Fri 2027-01-15** (design §15f). They are
small live checks on production with no code. Load testing no longer
follows them (design §15h).

- [x] T1.1 Apply `20260921000000_upload_abuse_protection.sql` to the
      live project. **This is Feature 007 T1.3 and it has been blocked
      for two rounds.** Until it lands, `photo_limit`, `uploads_paused`,
      `event_photo_count()` and the bucket `file_size_limit` do not
      exist, and every Phase 1 task below is untestable. Tick Feature
      007 T1.3 and T1.4 when done, not this box alone.
      **Done 2026-09-21, as Feature 007 T1.3 records:** applied, and
      verified object by object, including `file_size_limit = 8388608`.
      The cap was exercised live in Feature 007 T5.2 on 2026-10-05.
      Feature 008 kept reporting it as missing because this box was
      never updated. That is the stale-task failure PROJECT.md
      describes. Ticked on those records.
- [x] T1.2 **Feature 007 T6.2** — with uploads stopped, save an
      unrelated setting and confirm uploads stay stopped and the QR
      does not return. Confirmed structurally only; this is the
      behavioural check.
      **Done 2026-10-05 by the maintainer, as Feature 007 T6.2
      records**, with `upload_ends_at` confirmed unchanged afterwards.
- [ ] T1.3 **Feature 007 T5.2 / T5.6** — set a low `photo_limit`,
      confirm a guest is refused server-side with the "event is full"
      message and **no Retry affordance**.
      *Half done:* the server-side refusal was verified on 2026-10-05
      (Feature 007 T5.2). The guest-facing message and the absent Retry
      (Feature 007 T5.6) were not. That half matters on the free branch,
      where the limit may genuinely be reached (design §3a).
      *Amended 2026-12-11, before the December sitting: "no Retry" was
      the wrong live expectation.* The shipped code has three paths, and
      a guest can reach only two of them on purpose:
      - **Page loaded while the event is full** (`src/app/e/[slug]/page.tsx`):
        the card "This event has reached its photo limit — let the
        organizer know." and **no upload form at all**.
      - **Page already open when the event fills**: the pre-upload
        advisory check (Feature 007 T6.4, T7.2) puts the same message in
        that file's row **with a Retry button, by design**. Advisory may
        be weaker than `submit_photo()`, never stricter, so it may not
        set `retryable: false`. A Retry after the owner raises the limit
        (Feature 007 US-22) re-checks and uploads.
      - **`submit_photo()` itself refuses** (a race past the advisory
        check): same message, **no Retry**. This cannot be produced
        deliberately by hand. **No test covers it:**
        `src/lib/originals/submit.test.ts` only shows the error is
        passed through unchanged; nothing renders `UploadForm`. Follow-up
        T1.3a.

      **Live steps** (about 5 minutes, a test event with the window
      open): set `photo_limit` to the current count + 1. On a phone,
      open the guest page and upload one photo (it succeeds). Without
      reloading, pick another: expect the message in its row and a
      Retry. Reload: expect the card and no form. Restore the limit.
      Record both. Runs in the organizer's December sitting.
- [ ] T1.3a **Follow-up, proposed 2026-12-11 (implementer; not
      scheduled).** A component test for `UploadForm` covering both
      refusals with a faked Supabase client: the advisory "full" result
      shows the message **with** Retry; a `submit_photo()` error
      `'event photo limit reached'` shows it **without** Retry. Each seen
      red first by flipping the `retryable` value it pins. This is the
      only route to the third case above, so until it exists that case
      is code-reviewed only. Small; the organizer decides whether it is
      worth a slot before 01-15.
- [ ] T1.4 **Feature 007 T5.4 / T5.5 / T6.9** — with a slideshow
      running, (a) disable moderation, (b) press Stop uploads, (c) hit
      the limit, and confirm the QR disappears in each case without
      anyone reloading the screen. Record which arrive by realtime and
      which by the 30 s poll.
      *(b) done* 2026-10-05 (Feature 007 T5.5, T6.9: Stop hid the QR and
      Resume restored it, without a reload). (a) and (c) not done. The
      dry run repeats (b) on a real TV (design §12c, D7).
- [ ] T1.5 **Feature 007 T5.3** — confirm the bucket `file_size_limit`
      refuses an oversized object at the storage layer.
      *Method, added 2026-12-11:* the browser form cannot produce an
      oversized object (it compresses to a ~0.4 MB JPEG first), so the
      practical caller is the dashboard: Storage → `photos` → upload
      any JPEG over 10 MB. Expected: refused, "The object exceeded the
      maximum allowed size" (413). The limit is `8388608`
      (`20260921000000`), enforced by the Storage API whatever the
      caller. Record the message and confirm nothing was added. If it
      lands, delete it at once and tell the planner.
      *How strong a proof this is:* adequate for the bucket limit
      itself, which is what Feature 007 design §3 asks for ("regardless
      of caller"). It is one caller (the dashboard, service role,
      possibly resumable upload), not the anon key a hostile client
      would use. The limit is per bucket, not per role, so the
      difference should not matter, but that is read from the
      provider's behaviour, not observed. If an anon-key check is wanted,
      it is a one-line console upload like T6.9 step 6a's; not required.
- [ ] T1.6 **Feature 004 T5.2** — the organizer screens live: paginated
      load, search/filter/sort, a bulk action, and one-at-a-time
      review, against real data with a signed-in organizer. Every
      moderation measurement in Phase 4 runs through these screens, so
      an unverified screen is an unmeasurable one.
      *Re-scoped 2026-12-11, before the December sitting.* Most of it
      has since been exercised live by later features' checks:
      - **Paginated load / Load more:** Feature 013 T6.5's owner check
        (2026-12-10) pressed Load more in the Library past 48; the
        organizer's checklist step C1 (2026-12-06, "Load 48 more").
        Feature 012 T9.4 passed too, but it checked the "On the TV now"
        row, not paging.
      - **Filters:** checklist C2 and C4; Feature 013 T6.5 ("On the TV:
        Yes").
      - **Bulk actions:** checklist C5 and C6; Feature 013 Phase B's
        owner check (T6.5), "Delete all matching", passed.
      - **Review as a co-approver:** Feature 009 T3.8 step B4
        (2026-12-06), passed.
      The checklist (C1-C6) is the organizer's artifact, not in the
      repository; those steps are cited from it, not re-read here.
      **Left, about 5 minutes, on a test event with some photos waiting
      for review, on the owner's laptop:**
      1. The Library's **name search** ("Search by name…", matching the
         uploader's name): a name finds that person's photos, a
         non-match empties the grid, clearing it restores.
      2. The **sort** select: Newest first, then Oldest first, reverses
         the order.
      3. The **owner's own** "Review one at a time": one Reject, one
         "Skip for now" (the laptop's label), one Approve, each landing
         where expected.
      "Hundreds of photos" is dropped: design §15h already says the
      1500-photo seeding will not be run. Runs in the organizer's
      December sitting (checklist page "December Live Checks", section
      M). Tick this and Feature 004 T5.2 when it passes.
- [ ] T1.7 **[Free] only if T2.2 is to be run.** Delete it before any
      Pro upgrade (*assumption A13*). Stand up the **disposable project** (design §9c): a second
      free project **in the same region as production**, a preview
      deployment pointed at it, the same migrations applied, and an
      organizer account on it. Record the region and confirm it
      matches — a different region invalidates every §2c measurement.
- [ ] T1.8 Seed the disposable project with **1500 realistic display
      copies** through the real upload path, so object sizes, metadata
      and `cache-control` behaviour match production. Record the actual
      size distribution; this is the input to T2.1. **Do not seed
      production** (design §9c) — 1500 photographs is 60% of its total
      storage.
      **Will not be run for this course** (design §15h). T2.2 needs
      tens of objects, not 1500.

## Phase 2 — Baseline, single client (US-26)

One scenario per day (design §9a — usage accounting lags). Record both
meters before and after every run.

**Re-planned 2026-11-30.** Only T2.1 is needed on both branches, and it
is now measured from the live bucket rather than from a seeded one.
T2.2-T2.5 are free-branch tasks, conditional on Q2.

- [x] T2.1 **Average display-copy size** over the 1500 seeded objects:
      mean, median, p90, and the distribution. Every figure in design
      §2 and §3 is denominated in this. Replace the 0.4 MB placeholder
      in design §2b with the measured figure and re-derive the tables.
      **Re-scoped: [Free] Cannot run without (C9); [Pro] Comfortable.
      By 2026-12-11.** *Since 2026-11-30, a **prerequisite of T6.9** on
      Pro: the free-plan pre-test sizes its budget from B.* Measure from production's own objects with the
      README's orphan query plus a `sum()` and `avg()` over
      `metadata->>'size'`. Record the **baseline B**: total bytes
      already in the bucket, orphans included, before cleanup and after.
      Record **s**, the average display copy. The sample is small; S1's
      real uploads replace it, and event 2's limit is recomputed from
      them (design §3a).
      **Before cleanup, 2026-12-05, run by the organizer.** The query
      was read-only, over the `photos` and `originals` buckets (bytes
      from `metadata->>'size'`; orphans as the README defines them).
      - **B = 17,850,501 bytes (17 MB), 85 files.**
      - **Orphans: 15 files, 4,441 kB.** 85 = 70 with a row + 15
        orphans, so the figures agree.
      - **Originals bucket: 0 files** (the budget is 0).
      - **s, over the 70 display copies with a row: mean 186 kB,
        median 126 kB, p90 412 kB.** That is under half of design
        §2b's 0.4 MB placeholder.
      - **Distribution:** 45 under 200 kB, 16 at 200-400 kB, 9 at
        400-800 kB, none at 800 kB or more.
      - *Caveat:* 70 test photos from the organizer's own events, at
        whatever quality setting each had. S1's uploads replace this
        figure (design §3a).

      **After cleanup, 2026-12-05, organizer:** the 15 orphans were
      deleted in the dashboard (Storage → photos) and the query re-run.
      - **B = 13,302,702 bytes (13 MB), 70 files.**
      - **Orphans: 0.**
      - Originals: 0.
      - s is unchanged: 186 kB mean, 126 kB median, 412 kB p90, over 70
        files.

      ~~**Still to do:**~~
      - ~~**Then the planner** replaces the 0.4 MB placeholder in design
        §2b with s and re-derives §2 and §3's tables.~~
      - ~~**K0's budget** is min(150 MB, 700 MB − B). B is about 13 MB
        after cleanup, so that is **150 MB**.~~

      **Re-derived 2026-12-05 by the planner.** Ticked: B and s are
      measured, the placeholder is replaced, and every table that
      depended on it is re-derived in dated notes (design §2b, §2c,
      §2d, §2e, §3, §3a, §5a, §5b, §8b, §11a, §11b, §15c, §15d A4,
      §15e, §15f C9, §15j, §15k).
      - **Units.** The "kB" and "MB" above are binary (the query's
        `pg_size_pretty`). The mean is exactly B ÷ 70 = 190,039 bytes,
        0.19 MB in the design's decimal MB.
      - **Figures used.** **0.42 MB, the p90, for planning.** Every
        display copy comes from one compression call whatever the
        quality setting (1600 px, at most 0.6 MiB = 0.63 MB), and a
        fresh camera photograph tends to land in the sample's upper
        part. Most of the sample is too small for that and probably
        came from smaller files (design §2b's box: inferred from the
        code, not measured). The mean, 0.19 MB, is shown as the
        expected value, and 0.63 MB as the ceiling.
      - **Before → after** (planning / mean). Peak display storage for
        both events, 1,800 uploads: 720-830 MB → 773 / 355 MB, B
        included; at the decided 2 × 1,100, 941 / 431 MB. Origin egress
        per period with the room screen: 1.1-2.4 → 1.1-2.5 / 0.5-1.4 GB.
        Free's per-event limit: at most 1,000 → ~930 / ~2,070.
      - **K0's budget** is min(150 MB, 700 MB − B) = **150 MB**. The
        overshoot room above it is ~23-31 uploads, not 4-12 (design
        §15k's box).
      - **No decision changes.** Propagated as dated notes where a
        figure came from the placeholder: `PROJECT.md` (storage and
        egress rows), Feature 006 (design §3b "The budget", T3P.2),
        Feature 009 design, Feature 012 design, Feature 013 design,
        Feature 014 design §1d and §11, and Feature 015 (requirements,
        design §8).
      - **Not done here, and not needed to tick this:** whether the
        sample represents the course's photographs. T6.9 step 3 (a
        query added 2026-12-05) and T6b.1 measure that, and the
        planning figure stands until they do.
      - Three earlier sums did not reproduce from their own inputs: two
        in design §2d (5.2 and 4.3 GB, which re-sum to 4.6 and 3.8) and
        one in §2e (9.3 GB, which re-sums to 9.0). Recorded in those
        boxes; no decision depended on them.
- [ ] T2.2 **The decision-dominant measurement (design §2c): when N
      clients fetch the same objects, which meter moves?** Fetch a
      known byte-count of known objects from, say, 10 independent
      browser contexts; wait for accounting to settle; read **both**
      egress and cached egress. Record the split, and the ratio of
      metered bytes to bytes the clients think they received. A result
      near 1× origin means the worst case in design §2c; a result near
      1/N means the best case and the free plan becomes very likely.
      **Report this one on its own, as soon as it exists** — design §6's
      link decision effectively follows from it.
      **[Free] only if Q2 says many phones and the organizer wants to
      keep the guest-page link. By 2026-12-11** (design §15f, C11).
      Otherwise not run.
- [ ] T2.3 **The background query** (design §2b-i): capture one
      slideshow client's 30 s poll against the 1500-photo library.
      Record the uncompressed payload, the bytes actually on the wire,
      whether the response is content-encoded, and the per-client-hour
      cost. Extrapolate to 24 projector-hours and 32 viewer-hours.
      A 6× unknown on a 0.24-1.5 GB term is not acceptable going into
      the gate.
      **[Free] Comfortable**: one devtools capture of the live poll on
      any slideshow settles "content-encoded or not". It informs K5.
      Not needed on Pro.
- [ ] T2.4 **Moderation's own transfer cost**: load the Needs Review
      grid and the one-at-a-time flow over ~100 photographs and record
      bytes transferred, first view and repeat view. Extrapolate to
      1500 and to the number of reviewers. This is the number that
      sizes the thumbnail question (design §5b, Feature 004 design §5).
      **Not run for this course.** S1's meter readings answer it in
      aggregate (T7.4).
- [ ] T2.5 **One viewer's transfer** for a realistic session: 10 and 30
      minutes at the 5 s interval, cold cache. Record distinct
      photographs displayed, bytes on the wire, and the ratio to
      (distinct × T2.1). If that ratio is not close to 1, the model in
      design §2a is wrong **again** and everything downstream of it is
      void — say so loudly rather than adjusting the model to fit.
      **[Free] only alongside T2.2.**

## Phase 3 — Scale (US-26)

Runs on the disposable project. Headless browser contexts with
independent caches, not `curl` loops (design §9b).

**Not run for this course: all of Phase 3** (design §15h). Its
results would arrive after the decision they were meant to inform. On
the free branch, the per-session monitoring trigger (design §11d) is
what replaces it. Each box below stays open and unticked, so that
nobody reads the phase as having been done. T7.4 is where the real
numbers land. Re-open the phase for a future event if T7.4 shows the
model was wrong.

- [ ] T3.1 **65 concurrent viewers**, each a real browser context, each
      watching ~20 minutes. Record both meters, per-client distinct
      photographs, and the aggregate. Compare against T2.5 × 65 — the
      divergence *is* the §2c effect, measured a second way.
- [ ] T3.2 **80 concurrent viewers plus a projector plus 4 organizer
      sessions**, the stated worst case. Same recording. Project the
      event-month total by combining with T2.3, T2.4 and §8b's
      retrieval figure, and write the projection into design §2d.
- [ ] T3.3 **Throttled, at scale.** Re-run T3.2's observation with a
      throttled profile and record (a) origin round trips per slide for
      already-seen photographs, (b) bytes each, (c) whether any slide
      stalls or blanks. **This extends Feature 006 T5.5 rather than
      duplicating it** — run T5.5's single-client version first if it
      has not been run; it is the baseline this is compared against.
- [ ] T3.4 **The realtime cap.** Raise concurrent clients until
      subscriptions are refused. Record (a) at what number, in the unit
      T0.3 identified, (b) what a refused client does — retry
      behaviour, backoff, any tight loop, (c) **what a viewer actually
      sees**: does the slideshow keep advancing, how stale does it get,
      is anything visibly broken, (d) whether egress rises as clients
      fall back to the 30 s poll. (c) is the requirement (US-26); (a)
      is just the number.
- [ ] T3.5 Record the fidelity caveats that applied to these runs —
      single source IP, single CDN point of presence, datacenter
      connection (design §9b) — alongside the numbers, not in a
      footnote. The §2c conclusion is most sensitive to exactly these.

## Phase 4 — Moderation throughput (US-29)

- [ ] T4.1 **Time a real review session.** One person, ~100
      photographs, in the one-at-a-time flow, fast network and
      throttled. Record median seconds per photograph, **split into
      decision time and image wait time**, and the extrapolation to
      1500 with the extrapolation stated. Only image wait time is
      fixable by us.
      **Re-scoped: run at the dry run** (design §12c, D4), on the
      venue's network, with real reviewers on their own phones. That
      replaces "fast and throttled" with the network that matters.
      Compare against design §5a's corrected figures.
- [ ] T4.2 **Time the grid path**, and record the mechanical cost
      honestly: `NEEDS_REVIEW_PAGE_SIZE = 8` means 188 "Load more"
      clicks for 1500, and there is no select-all
      (design §5b). State whether this path is usable at this volume at
      all. Then derive the **required review rate per person per day**
      at 2, 3 and 4 reviewers (design §5a) and compare it to T4.1's
      measured rate. The output of this task is one sentence: *"N
      reviewers can / cannot keep pace, at R photographs per person per
      day."*
      **Re-scoped 2026-11-30:** write the sentence after the dry run
      from T4.1's measured rate, against ~250 photographs a day per
      event (design §5a, corrected). The grid path is not timed. It is
      known to be unusable at this volume until select-all exists
      (K4), and the plan does not depend on it.
- [x] T4.3 **Write the concurrent-review test, to be run later.**
      Cannot be executed now — nothing lets a second person review an
      event's photographs (design §5c). Record the four-step procedure
      from design §5c and its pass condition as a deliverable to the
      multi-reviewer feature. **This task is complete when the test is
      written and handed over, and it must say so rather than being
      ticked as though the risk were cleared.**
      **Written (design §5c) and handed over: the multi-reviewer
      feature is `specs/009-multiple-approvers/`, which absorbs the
      four steps and the pass condition verbatim as its T6.3, to be
      run with four real devices at the dry run (2027-01-08).**
      *(Re-dated 2026-11-30: the dry run is now the staff weekend,
      assumed 2027-01-23/24, design §12c, D4.)*
      Ticked for the hand-over only. **The risk is not cleared** — no
      step of the test has been run, and it cannot be until Feature
      009's Phases 1-5 are deployed. Feature 009 Phase 1 addresses the
      two defects design §5c predicted (the unconditional write and
      the `.range()` paging); whether that is sufficient is what T6.3
      measures.
- [ ] T4.4 From T4.2's sentence, take the position design §5d requires:
      option A (batch review), B (grid at scale), C (decouple the QR —
      a safety change needing the owner's recorded decision) or D (no).
      **If B or C, that is an amendment to Feature 007 US-21 and
      Feature 005 US-17**, to be written as one, not noted as a
      workaround.
      *Expected after the 2026-11-30 correction:* A, with Feature 009
      supplying the reviewers and B's select-all as a Comfortable item.
      No amendment to US-21 is expected. Confirm from T4.2's sentence,
      not from this expectation.

## Phase 5 — The decision gate (US-24)

**Due 2026-11-20 (E−11 weeks).** Blocked on T0.1, T0.3, T2.1, T2.2,
T2.3, T3.1, T3.2, T3.4, T4.1, T4.2.

**Missed, and re-dated 2026-11-30** (requirements US-24, design §11c).
None of the blocking tasks was done. Per US-24 the answer became the
paid plan on 2026-11-21. On 2026-11-30 the organizer asked to see both
branches first, and that extension is recorded as theirs. **New due
date: recommended Fri 2026-12-04, latest Fri 2026-12-11. After that,
per US-24, the answer is Pro.** The decision is no longer "measured
numbers against thresholds". It is a choice between the two complete
branches in design §15f, made by the owner with §15j's recommendation
in front of them.

**Decided 2026-11-30: Pro, upgrading Fri 2027-01-22** (design §15j).

- [x] T5.1 Assemble the projections: E₀ (origin egress), E_c (cached
      egress), S (peak storage), C (peak realtime units), and the
      moderation sentence from T4.2. Show the arithmetic from the
      measured inputs, not from design §2b's placeholders.
      **Re-scoped 2026-11-30:** there are no measured projections, and
      none will exist by the decision (§15h). Instead, put in front of
      the owner design §15f's two branches, filled in with the
      organizer's answers to §15i and with T0.7 (billing periods). On
      the free branch, add T2.1's B and s, the per-event limits they
      imply (§3a), and T0.1's answer. **By the decision date.**
      **Done 2026-11-30 as re-scoped:** the two branches were put to the
      organizer, who decided from them. Ticked for that alone. No
      measured projection exists, and the original wording of this
      task was never met.
- [ ] T5.2 Apply design §11b's six criteria and record which, if any,
      fire. A criterion that fires decides the answer; none firing
      means the free path.
      **Now seven criteria** (design §11b). Criteria 6 and 7 are the
      ones that can actually be evaluated by the decision date, from
      design §15g's capacity and §15c's R2 conditions. Criteria 1-5 can
      only be evaluated on the free branch's narrower basis (Q2, T2.1,
      T0.1).
      **Not done, and superseded.** The owner decided Pro on the
      branches (§15j), so criteria 1-5 were never evaluated against
      anything. Left unticked so nobody reads them as passed or failed.
      *2026-12-05:* T2.1 now supplies criterion 4's input. Design
      §11b's box records what it would say; the set is still
      unevaluated (T0.1 is not answered).
- [x] T5.3 **Record the decision** — in `specs/PROJECT.md` and in
      `CONSTITUTION.md`'s open-decision table (row 7, added by this
      feature), with the numbers it rests on and the date.
      `CONSTITUTION.md` principle 4 requires a *recorded* decision for
      new recurring cost; a decision taken in conversation does not
      satisfy it.
      **By Fri 2026-12-11 at the latest** (recommended 12-04). Record
      the months and the expected cost (design §11e) and the spend-cap
      choice. On the free branch, also record the R2 billing decision
      (T5.10).
      **Recorded 2026-11-30** in `CONSTITUTION.md` row 7 (struck through
      as decided), `specs/PROJECT.md` (the Pro row), and design §15j,
      with the date, months, cost range, reasoning, rejected
      alternatives and accepted risk. There are no measured numbers to
      rest on, and the record says so. **Still to record at the
      upgrade:** the spend-cap setting and whether billing proved
      prorated (T5.9).
- [x] T5.4 **Decide the slideshow link** (design §6, US-27): Keep or
      Remove. Not a per-event setting. Write the resulting behaviour as
      a requirement in whichever spec implements it — today it exists
      in the product with no requirement behind it at all
      (`src/app/e/[slug]/page.tsx:93`).
      **Turns on Q2** (design §6, re-planned). Pro: Keep, and write the
      requirement. Free: Remove, unless T2.2 says otherwise. **By
      2026-12-11.** The code change, if any, is live by 2027-01-15.
      **Decided 2026-11-30: Keep** (Q2: the room screen is the main
      slideshow, and the link stays on Pro). The requirement is written
      as Feature 001 US-3's last criterion. No code change.
- [x] T5.5 Decide whether the course needs full-resolution originals
      (design §8b). If yes, Feature 006 Phases 0 and 3 must ship before
      the course and that is gated on Feature 006 T0.1 — escalate it
      now, not in January. Originals never captured cannot be
      recovered.
      **Decided 2026-11-30 by the organizer: required**, at the course
      director's request. No existing photographs need them. Ticked for
      the decision only. What follows from it is design §15c. In
      particular, "Phases 0 and 3, gated on T0.1" is right **only on
      the free branch**. On Pro, originals live in a private Supabase
      bucket and T0.1 is off the critical path. Capture itself is
      §15f's C7/C8/C8F, and it is not built.
- [x] T5.6 Put payment details on file **whichever way T5.2 goes**
      (design §11d). This costs nothing and is the difference between a
      five-minute and a one-hour recovery at 9pm on a Saturday.
      **[both] by 2026-12-11.** On Pro it is what the upgrade on 01-22
      needs.
      **Done 2026-11-30**, as reported by the organizer, who added the
      details to the Supabase account. No charge until the upgrade.
- [ ] T5.7 If the free path is chosen: write the monitoring regime into
      the run book — which meters, read morning and evening by a named
      person, and the pre-agreed 60%-by-midpoint upgrade trigger
      (design §11d).
      **[Free] by 2027-01-20, per event** (design §11d as amended): S1
      and S2 separately, plus a reading after the retrieval, plus R2's
      storage figure.
- [ ] T5.8 If the free path is chosen: confirm the mitigations it
      depends on can be specced, built, cold-reviewed and **deployed**
      by 2026-12-18, per the pipeline in `CLAUDE.md`. If they cannot,
      criterion 6 fires and the answer is the paid plan after all —
      this is the criterion most likely to decide it, and the easiest
      to wave through.
      **Superseded by design §15g**, which does this check in advance.
      The free branch fits its Cannot tier only with K4-K6 moved to S2,
      and its originals path then has about a week of slack. Record at
      the decision whether the owner accepts that. If not, criterion 6
      fires.
- [ ] T5.9 **[Pro] Upgrade on Fri 2027-01-22** (the organizer's
      decided date; design §15j). Before upgrading: confirm proration
      (A6), delete any second project (A13), set the spend cap on, and
      record both (design §11e). Check that the budget is closed and the
      `originals` bucket is empty after T6.9. After upgrading: confirm
      the plan shows Pro, the guest page and slideshow serve, and then
      **raise the originals budget to the course figure, ~12 GB** (2 ×
      ~1,100 × up to 5 MB; design §15k).
      *Amended 2026-12-07 (Feature 006 T3P.30):* just before raising the
      budget, re-run Feature 006 T3P.23's rows 05 and 10. Both buckets
      must still read `DISABLED` and `0, 0, 0`. Two courses' originals
      are about to arrive, and their deletion at retention relies on it. If the staff weekend turns out
      to be before 01-22 (Q8), the date does not move by itself. Put
      design §15i Q8's consequence to the organizer.
- [ ] T5.10 **[Free] R2's billing terms, by 2026-12-11.** Feature 006
      T0.1 answered from Cloudflare's documentation, and the answer
      recorded there. If R2 needs a payment method and bills past 10 GB
      (*assumption A9*), the owner records a principle-4 decision
      accepting that, bounded by the server-side ceiling (~8.5 GB) and
      billing alerts (design §15c). **If the owner declines, the free
      branch cannot deliver originals**, criterion 7 fires, and the
      answer is Pro.

## Phase 6 — Event-day readiness (US-31)

- [ ] T6.1 **Sign-in email — re-scoped twice, and the second one
      changes what is being tested** (design §12b, corrected
      2026-10-05 against the provider's SMTP documentation).
      The original task — "have the real staff count sign in within a
      few minutes and count how many links arrive" — **measures
      nothing**, because without custom SMTP the service refuses to
      deliver to any address that is not on the project's team. A
      staff member's link does not arrive slowly; it never arrives,
      and the app says it did. The limit is also 2/hour, not "a few".
      Feature 009 removes the need for staff accounts entirely
      (co-approvers hold a link, not an account), so what remains to
      test is:
      1. **The owner's own sign-in**, timed, at least two weeks before
         the course and never on course week. This is the one account
         the free tier can serve, and it is now a single point of
         failure for all authenticated access — record how long the
         link takes to arrive.
      2. **One sign-in attempt from a non-team address**, to confirm
         the refusal and to record exactly what the app displays while
         nothing is delivered. Run this on the disposable project if
         it exists (T1.7); it consumes the same 2/hour budget either
         way.
      3. The run book line regardless of results: **the owner signs in
         the day before** and verifies the session persists on the
         device they will use (T6.4, design §12a).

      If anyone other than the owner turns out to need an account,
      that is `CONSTITUTION.md` open decision 6 (custom SMTP) and it
      has dates: decided by 2026-11-20, deployed and tested by
      2026-12-18. No vendor is chosen; Resend has been mentioned.

      **Re-dated 2026-11-30.** Part 1 is done **on the laptop that will
      drive the course screen, the day before the staff weekend**
      (*assumed* Fri 2027-01-22), and repeated on Thu 02-04 and Thu
      03-04. Part 2 needs the disposable project, which will exist only
      if T2.2 is run, so otherwise it is skipped: the refusal is already
      documented, and Feature 009 means nobody else signs in. Custom
      SMTP, if needed: decided by 2026-12-11, live by 2027-01-20. If
      Q3's fallback (b) is chosen, schedule the extra owner sign-ins on
      staff devices for the afternoon before each session, at two per
      hour, each requested and opened on its own device (design §12b).
      **Q3 decided 2026-11-30: fallback (b)**, the owner's account on
      one or two owner-controlled devices held by named staff. If it is
      invoked, the sign-ins above are part of the day before.
- [ ] T6.2 ~~Dry run, 2027-01-08 (E−4w)~~ **[both] Dry run at the staff
      weekend before S1, ending no later than Sun 2027-01-24**
      (requirements US-31; *assumption A12* until the organizer gives
      the date). The organizer's laptop drives a TV in place of the
      projector, staff use their own phones, and everyone works from
      the printed hand-out (T6.8). Prove D1-D10 in design §12c, on a
      separate dry-run event configured exactly as event 1 will be, and
      write each result into this task. Run Feature 009 T6.3 here (D4)
      and T4.1's timing. The October text's "QR from the back of a
      room" is replaced by D5's measured distance, and its "bulk
      download" moves to the gap (design §8a). **Preconditions:**
      everything in design §15f's Cannot tier for S1 verified live by
      the Wednesday before. On Pro, T5.9 done. If any precondition is
      missing, record which proofs ran on what (design §12c, "If
      something is not ready") and what therefore goes untested before
      S1.
- [ ] T6.3 Act on T6.2's findings; **change freeze 2027-01-22 (E−2w)**.
      **Re-dated:** findings in by Sunday evening of the staff weekend;
      fixes verified live by **Sun 2027-01-31**; **S1 freeze Mon
      2027-02-01**. One fix cycle (*assumption A2*). Anything that
      cannot be fixed in it is written into the run book as a known
      problem with its workaround, not shipped untested.
- [ ] T6.4 **Write the run book.** Pre-event wake checklist with
      timings (design §12a); the settings an event of this size needs
      (`photo_limit` 1800 — not "a big number", design §3; moderation
      on; window open; interval); the during-course monitoring line;
      the sign-in-the-day-before step; the upgrade trigger and who
      pulls it; and what to do when the screen goes dark, uploads are
      refused, or a reviewer cannot sign in.
      **Correction, per design §12b:** "a reviewer cannot sign in" is
      not a troubleshooting entry, it is the expected state — reviewers
      have no accounts and never sign in. Replace it with "a reviewer
      cannot get in" (re-send the approver link; if places are full,
      raise the number) and keep a separate entry for **the owner**
      not receiving their link, which has no second account to fall
      back to and is why the owner signs in the day before.
      **Add, per Feature 009:** reviewer places set to staff count + 2
      before the course; how to hand out and (if needed) replace the
      approver link; and the fact that **only the owner can delete
      photographs or stop uploads** — if the event fills up mid-course,
      raising `photo_limit` and clearing junk are both owner actions
      and no reviewer can do either (Feature 009 §0a).
      **Add, per the 2026-11-30 re-plan** (design §15). **[both] By
      Wed 2027-01-20.**
      - **Two events.** One checklist per session. Event 2 is created
        at S2−7 with its own window, limit, Archive mode and reviewer
        link. The course laptop opens event 2's slideshow at S2−1.
        Nothing is pressed at the end of S1 (design §15b). Event 1's
        reviewer link is withdrawn once its queue is empty.
      - **Upload windows** (Q7, decided): event 1 from the morning of
        Fri 02-05 to **Mon 02-08 12:00**; event 2 from the morning of
        Fri 03-05 to **Mon 03-08 12:00**. They close on their own.
      - **Photo limits** per event from design §3a. "1800" is retired.
        **About 1,100 per event** (Q5, decided).
      - **Originals.** Archive mode on for both events. **The budget's
        life:** closed by default; **small on the free plan for the
        pre-test (T6.9), closed again by Wed 01-20**; raised to ~12 GB
        right after the upgrade on Fri 01-22 (T5.9); closed before the
        downgrade on Mon 03-22 (T7.3).
        The R2 storage figure is read with the meters (Free). Deleting
        a photograph must take its original. The dashboard fallback
        exists for each store.
        **Never put files into an event's `originals/{event}/` folder
        by hand** (Feature 006 T3P.28). `orphan_originals` treats any
        object there that no reservation names as an orphan, and the
        next deletion in that event's sweep deletes it. That includes
        nested paths and the dashboard's `.emptyFolderPlaceholder`.
        **Never turn on object versioning for the `photos` or
        `originals` bucket** (Feature 006 T3P.30; added 2026-12-07).
        With it on, deleting a photograph keeps its bytes, and it can
        never be turned fully off again.
      - **The course laptop.** Power plugged in, sleep and screen-saver
        off, the browser in full screen on the slideshow, and the
        owner signed in there the day before. The same laptop for the
        dry run, S1 and S2.
        **Added 2026-12-01 (Feature 011 P2, provisional):** open the
        slideshow with "Open TV view" in that same signed-in browser,
        never a private window or another browser. Signed in, a
        photograph pulled from the TV leaves it at once; signed out,
        it can stay up to 30 s (Feature 011 §4b).
        **Added 2026-12-03 (Feature 012 US-56, US-57; P7, P8, P9):**
        - **It is also what makes phones show "On the TV now".** Only a
          slideshow in the owner's signed-in browser reports its
          photograph.
        - **"The TV isn't reporting"** on a phone means the TV is
          closed, asleep, offline, or opened signed out. Then pull
          photographs from the list below the row, or from the laptop,
          and check the TV's browser.
        - **Run the slideshow signed in on one screen only.** If the
          owner also opens it signed in on a phone, the row follows the
          screen that has been reporting longest, and says "1 of 2
          screens".
      - **The gap** (design §12a-i). Who checks the project on which
        dates, and how to restore it.
      - **Retention and downgrade.** Retrieve, verify, then delete
        objects in every store, then the event. Downgrade only after
        storage reads under 1 GB (Pro).
      - **The decided multi-approver fallback** (Q3), written out in
        full, in case Feature 009 is not live or fails on the day: the
        owner's account signed in on one or two owner-controlled
        devices, held by named staff. **Those devices carry stop,
        delete and settings too, so they stay with trusted people, and
        only the owner deletes or stops uploads.** Sign-ins happen the
        afternoon before (T6.1).
      - **The owner is on site throughout both sessions** (Q4,
        decided). Every owner-only control assumes that.
      - **The per-event meter trigger** (Free; design §11d).
      *Drafted 2026-12-11:* `runbook.md` in this folder. Placeholders listed at its end; final by 01-20 after the dry run.
- [ ] T6.10 **[both] Mon 2027-01-04, before any push of the year: is
      the project awake?** *Added 2026-12-10* (design §12a-i, "Pro";
      §15e, the 01-04 row). Until now this lived only in the design,
      with no task and no owner. Numbered after T6.9 but placed here,
      because it comes before T6.5's wake check.
      **Owner: the organizer.** Only the Supabase dashboard shows a
      pause, and agents never connect to the live project.
      **Why:** the project is on the free plan until 01-22, and that
      plan pauses after 7 idle days. Sat 12-19 to Sun 01-03 is 16 days
      with nobody working (*assumption A1*). A migration pushed at a
      paused project fails its Migrate step, while Vercel deploys the
      code anyway (`PROJECT.md`, "Migrations and deploy order").
      1. Open the project in the Supabase dashboard. If it is paused,
         restore it, and wait until it shows as healthy.
      2. Open an event's guest page and its slideshow. Both serve.
      3. Record here the date, whether it was paused, and how long a
         restore took.

      **Nobody pushes to `main` in 2027, person or agent, until this box
      is ticked.** No sign-in is needed, so the 2-an-hour email budget
      is untouched (design §12b).
- [ ] T6.11 **[both] Create event 1, the course's event, as a new
      event, after the dry run and before Mon 2027-02-01** (the S1
      freeze). Owner: the organizer. *Added 2026-12-10, the organizer's
      decision* (design §12c's box).
      - Configure it exactly as the dry-run event was (§12c): its
        upload window covering S1, its `photo_limit` (§3a), moderation
        on, the quality setting, the interval, and a reviewer link
        with places set to staff + 2.
      - Don't reuse the "Wood Badge 2027" test event, which holds test
        photos.
      - Afterwards, check that it is empty: Needs review, On the TV
        and the Library all read 0.
- [ ] T6.5 **E−7 days (2027-01-29)**: wake the project; confirm the
      guest page, slideshow and sign-in all serve.
- [ ] T6.6 **E−1 day (2027-02-04)**: confirm still awake; full
      end-to-end pass on the real event (upload → approve → on screen);
      event configured exactly as it will run; every reviewer signed in
      and their session confirmed to persist.
      *(Amended 2026-11-30:* "every reviewer signed in" means every
      reviewer **holding a place** on event 1's reviewer link. They
      never sign in (§12b). The end-to-end pass must include **an
      original arriving** and being openable by the owner. The owner's
      own sign-in on the course laptop is part of this.*)*
- [ ] T6.7 Morning of E: confirm serving before anyone arrives.
      Thirty seconds, and it is the last moment anything is fixable.
- [ ] T6.8 **[both] The staff hand-out for the dry run. A deliverable,
      not a note.** It is the printed sheet the organizer gives every
      staff member at the staff weekend. **Contents fixed by Fri
      2027-01-15, final and printed by Wed 2027-01-20** (the Wednesday
      before the weekend, *assumption A12*; if the weekend is earlier,
      the Wednesday before it). The contents can be fixed only once
      it is known what will be live at the cutoff, because the sheet
      may only ask staff to test what actually exists (design §12c,
      "If something is not ready"). **Not written here.** The
      coordinator produces it from this list. It must cover:
      1. **The participant announcement, word for word as the organizer
         will give it at S1**, so that D9 rehearses the real words:
         - what the QR on the screen is, and that it needs no app and
           no account;
         - what to upload: photographs of fellow participants having a
           good time, kept BSA-appropriate in the organizer's wording,
           and nobody photographed who would rather not be;
         - that every photograph is **reviewed before it reaches the
           screen**, so a delay is normal and not a failure;
         - **keep the page open until it says the upload is done.**
           That is when the original has finished (D2, Q6);
         - whether to watch the room screen or open the slideshow on
           your own phone. *Decided (Q2): the room screen is the
           slideshow, and the link on the upload page also opens it on
           a phone for anyone who wants it;*
         - that **full-resolution copies are kept**, who receives them
           (the organizer), and when they are deleted: *about two weeks
           after the course, ~2027-03-21 (Q1, decided)*.
           People should know this before they upload (principle 2);
         - when uploads open and close: *from the session's start
           until noon on the following Monday (Q7, decided)*.
      2. **Staff test steps, by role, each tied to a proof in design
         §12c and saying what to write down:**
         - *Everyone, acting as participants:* scan from a few steps
           away, then step back until it fails, and record the farthest
           working distance and the phone model (D5). Upload one
           photograph, then join the **burst** at the organizer's
           signal (D3). Note the time to "done" and whether the
           photograph reached the TV after approval (D1, D6).
         - *Two named testers:* deliberately close the page early, or
           lose signal mid-upload, and report what they saw (D2).
         - *Approvers (2-4, named in advance):* take a place from the
           reviewer link in your normal browser (**not** a private
           window, which costs a place). Then run Feature 009 T6.3's
           four steps together at the organizer's signal, and record
           seconds per photograph (D4). If Feature 009 is not live,
           the steps for the decided fallback go here instead: named
           staff review on the owner-signed-in devices (Q3).
         - *The organizer only, not on the staff sheet but in the same
           running order:* Stop and Resume with the TV in view, raise
           the limit, delete a junk photograph and confirm its original
           went too (D7, D8).
      3. **How to report a problem:** one named person and one channel,
         not the app. Each report gives the time, phone model and
         browser, what you did, what you saw, and a screenshot if you
         can. A three-level severity: *could not do it at all* /
         *slow or confusing* / *cosmetic*. A deadline of **Sunday
         evening of the weekend**, so the fix cycle starts Monday (T6.3).
      4. **About the test photographs:** they are of staff, they stay in
         the dry-run event, and they are deleted the following week
         (D10).
      *Drafted 2026-12-11:* as a shareable doc, Staff hand-out: dry-run weekend (DRAFT) (https://claude.ai/artifact/SMmSoWdjSjmzgCYYJ2weKF). Announcement wording, names, contact and weekend date are placeholders.
- [ ] T6.9 **[Pro] Free-plan production pre-test of originals capture,
      before the upgrade** (design §15k; added 2026-11-30 after the Pro
      decision). Its purpose is to make the staff-weekend dry run the
      **second** production test of the capture path rather than its
      first, without moving the 01-22 upgrade. It is also the only way
      §15f's C8 can be verified as *working* rather than only as
      *refusing* before the cutoff.
      **Preconditions:** T2.1's baseline B known and orphans cleared (by
      2026-12-11; *met 2026-12-05: B = 13.3 MB, no orphans*). Feature 006 Phase 3P live with a **byte** budget
      (T3P.2-T3P.3 as amended). T3.6 and T3.7 (deleting originals)
      live.
      **Window:** from the originals store going live (target on or
      before Fri 2027-01-15) until **Wed 2027-01-20**. If the store goes
      live only at the cutoff, this task cannot run. Say so here, and
      design §15j's accepted consequence applies as stated.
      *Amended 2026-12-10 (spec housekeeping), so the three places that
      give this window agree (here, design §15e's T6.9 row and design
      §15k):*
      - **The window is open, but for one thing.** The store has been
        live since 2026-12-01/02 (Feature 006 T3.10), and every other
        precondition below has held since 12-05. The one left is
        Feature 006 T3P.23's **corrected** block, about five minutes in
        the SQL editor. It gates step 1.
      - **Planner's recommendation: run that block, then this task, by
        Fri 2026-12-18.** Findings then land before the holidays, with
        early January to fix them, not in the dry-run fix week.
      - **The organizer schedules it.** Wed 01-20 stays the hard end:
        budget closed, the wait, and `count(*) = 0` on `originals`
        (step 8).
      **Steps, by the owner, recording each result here:**
      1. Set the budget to **min(150 MB, 700 MB − B)**: **150 MB**,
         from T2.1's B.
      2. Create a test event: Archive on, moderation on, window open
         only while testing.
      3. Upload ~20-30 photographs from the owner's own phones, an
         iPhone and an Android if possible. Include two closed early.
         Record each original's size and format (A10).
         *Added 2026-12-05, recommended (design §15k's box):* before
         step 8 deletes them, run T2.1's size query over the test
         event's folder in `photos` and record the display copies'
         mean, median and p90, by phone if possible. It is the first
         sample of fresh camera photographs, which design §2b's
         planning figure (0.42 MB) stands in for. About two minutes.
      4. Confirm each original arrived and opens through the owner's
         signed download (Feature 006 T3P.6).
      5. Fill to the cap. Confirm the next upload still succeeds as a
         photograph, with no original (T3P.7).
      6. Delete several photographs in the app. Confirm their originals
         are gone, by the authenticated check (T3.6, T3.7).
      7. If Feature 009 is live, confirm a co-approver can neither read
         nor delete an original (T3P.4).
      8. **By Wed 01-20:** delete every test photograph, confirm in the
         dashboard that the `originals` bucket is empty, delete the
         test event, and **set the budget closed**.
         *Amended 2026-12-01 (Feature 006 design §3c, Decision 2;
         T3P.20). The order changes, and there is a wait:*
         1. delete every test photograph in the app;
         2. **set the budget closed**;
         3. **wait at least the lifetime step 6a measured** (2 hours if
            6a was not run). A signed upload URL minted earlier can land
            until then, whatever the budget is;
         4. only then, confirm in the dashboard that the `originals`
            bucket is empty. Anything still there has no photograph,
            by construction. Delete it in the dashboard, and record it
            as a finding with its time and size;
            *amended 2026-12-07 (Feature 006 T3P.30):* also confirm by
            SQL: `select count(*) from storage.objects where bucket_id
            = 'originals';` returns **0**. That counts noncurrent
            versions and delete markers too, which a listing hides by
            default. Anything above 0 with an empty listing means
            versioning has been turned on: stop, and tell the planner;
         5. delete the test event.
            *Amended 2026-12-11:* the app has **no "delete event"
            control**, for the owner or anyone. Do it in the dashboard's
            Table Editor (`events`, the test event's row); its photos,
            approver link and admissions cascade. First confirm no
            object is left under its folder in either bucket:
            `select bucket_id, count(*) from storage.objects where name
            like '<test event id>/%' group by 1;` returns **no rows**.
            Once the row is gone the app can no longer delete anything
            there. This is design §8c's no-code path, and acceptable.
            Skipping it is acceptable too if the folder query is clean;
            an empty event with a closed window holds nothing. Record
            which. Before deleting, run Feature 009 T3.8's idle repeat
            (below), which needs this event's reviewer link.
         **Paired with step 3's wait, added 2026-12-11: Feature 009
         T3.8's idle-over-an-hour repeat.** Before step 2, create a
         reviewer link on the test event if it has none. After step 2,
         **close every app tab** in the owner's browser profile, all
         windows; any open app tab refreshes the shared session token
         and defeats the test. The Supabase dashboard is another site
         and may stay open. After the wait (more than an hour in any
         case), the first thing the owner opens is the test event's
         reviewer link: expect "This is your event" with Manage, the
         places count unchanged, then `/dashboard` listing the events.
         Record it in Feature 009 T3.8.
      Not covered, and still first met at the dry run: the venue
      network, many phones at once, and staff's own phones.
      **Added 2026-12-01 (Feature 006 design §3c; T3P.20, T3P.21):
      two more steps, after step 6, and changed preconditions.** Hosted
      Storage's behaviour was read from open source, not observed. These
      steps observe it. Record each answer here, in design A16, and in
      Feature 006 §3c's "What the design does not depend on".
      - **Preconditions, added:**
        - Feature 006's client half is live (its T3.10), including
          migration `20261202000000`;
        - Feature 006 T3P.23's block has passed;
          *amended 2026-12-07 (Feature 006 T3P.30):* the **corrected**
          block, whose rows 05 and 10 show that neither bucket is
          versioned and row 07 matches today's index. The run of
          2026-12-02 used the old block and does not count. With
          versioning on, a deletion here would keep the original's
          bytes, so this precondition is what makes step 6's "gone"
          mean gone;
        - the owner's originals page (Feature 006 T3P.6) is live. It
          shows each original's size and format for step 3, and whether
          it arrived for step 4.
      - **The window can open as soon as those are true.** That is
        targeted for **2026-12-18**, not 01-15. Running this before the
        holidays leaves early January to fix what it finds.
      - **6a. The signed upload URL's lifetime, and a late landing after
        deletion.**
        1. From a phone, upload one photo to the test event. As soon as
           it shows "Uploaded ✓", switch the phone to airplane mode,
           then close the page, so its original is never sent. Confirm
           the originals page says "Not received" for it. If not,
           repeat with another photo.
        2. In the SQL editor, read its reserved name:
           `select po.original_path from public.photo_originals po join
           public.photos p on p.id = po.photo_id where p.event_id =
           '<test event id>' order by po.reserved_at desc limit 1;`
        3. On a computer, open the browser console on any page of the
           app. The project URL and the anon key are public, in the
           page's source. Run:
           ```js
           const U = '<project url>', K = '<anon key>', N = '<name>';
           const r = await fetch(`${U}/storage/v1/object/upload/sign/originals/${N}`,
             { method: 'POST', headers: { apikey: K, Authorization: `Bearer ${K}` } });
           const { url } = await r.json();
           const token = new URL(`${U}/storage/v1${url}`).searchParams.get('token');
           const { iat, exp } = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
           console.log('lifetime (s):', exp - iat);
           ```
           Record the lifetime. 7200 is expected.
        4. Delete that photograph in the app.
        5. Send a tiny generated image to the URL. It is not a
           photograph, so nobody's picture is involved:
           ```js
           const blob = await new Promise(res => { const c = document.createElement('canvas'); c.width = c.height = 8; c.toBlob(res, 'image/jpeg'); });
           const put = await fetch(`${U}/storage/v1${url}`, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'false' }, body: blob });
           console.log(put.status, await put.text());
           ```
           **A 200 confirms T3P.20 on hosted Storage:** an original
           landed after its photograph was deleted. A refusal means
           signed uploads are re-checked after all. Record either.
        6. If it landed, delete any other test photograph in the app.
           The deletion's sweep should remove the late object. Confirm
           in the dashboard that it is gone.
      - **6b. Is a direct upload re-checked when it completes?**
        1. On a computer, open the test event's guest page. In devtools,
           throttle the network to "Slow 3G", or to a custom profile
           with about 400 kbit/s up. Pick one large photo, 8-15 MB.
        2. Its display copy shows "Uploaded ✓", and a request to
           `/storage/v1/object/originals/…` is pending in the Network
           panel. While it is pending, press Stop uploads on the manage
           page, in another tab or on the phone.
        3. When the request finishes, record its status and body.
           **A 4xx about row-level security means completion is
           re-checked.** A 200 means the policy runs only at the start.
        4. Resume uploads. Confirm the photograph itself stayed in
           review (US-19). Confirm that, with a refusal, the guest page
           shows no error, and that its "full-size copies" line counted
           down (Feature 006 T3.4).
      **Added 2026-12-01 (Feature 006 design §3b, "The budget").** The
      budget's overshoot is set by uploaders, not the server: uploads
      that passed the check while under budget × 25 MiB. A stranger
      who learns the test event's address while its window is open
      could start several of these, and the room above
      min(150 MB, 700 MB − B) is only 100-300 MB, about 4-12 uploads.
      *(Re-derived 2026-12-05 from T2.1's B, design §15k's box: ~620-820
      MB, about 23-31 uploads. The precautions below stay.)*
      So:
      - set the test event's **photo limit just above the number of
        photos about to be uploaded**, and raise it in steps if step 5
        needs more to fill the cap (Feature 007 US-22 allows that at
        any time);
      - keep its **window open only while uploading**, and never show
        its join QR;
      - at step 5, **record the bucket's total against the budget**.
        That is the measured overshoot, which the design can only
        bound.
      Step 1 also needs Feature 006 T3P.19's read-only block to have
      passed, and the budget update to report `UPDATE 1`. The
      "two closed early" in step 3 should leave no orphan: step 8's
      empty bucket is that check.

## Phase 6b — Between the sessions (US-40, US-30)

*Added 2026-11-30.* The 26 days between S1 and S2 are where session 1
gets reviewed, the bulk download gets built and rehearsed, and event 2
gets set up. Design §15b and §12a-i.

- [ ] T6b.1 **[both] S1 review, by Fri 2027-02-12.** What went wrong, in
      the same form as T6.2's findings. Record **the originals capture
      rate** (US-30: the share of event 1's photographs with an
      original), review timings, how long the slideshow loop got by
      day 3 and whether the day-3 curation kept it short (design §7),
      and, on Free, every meter reading against design §2e. Decide here
      whether the bounded working set (W3) is needed for S2.
      *Added 2026-12-05 (T2.1):* also run T2.1's size query over event
      1's display copies. That s replaces design §2b's planning figure
      in T7.4 and in `PROJECT.md`'s free-tier rows.
- [ ] T6b.2 **[both] Event 1 closed out, by Fri 2027-02-12.** Its review
      queue is empty. Its reviewer link is withdrawn, which ends every
      admission in one action (Feature 009 §9).
- [ ] T6b.3 **[both] Bulk download** (design §15f, W1): specced by Fri
      02-12, live by Fri 02-26, and **exercised on event 1's real
      photographs and originals by Thu 03-04**. Verify the file counts
      against the event, and that originals open at full resolution.
      *(The per-event alternative was rejected in Q1, 2026-11-30.)*
- [ ] T6b.4 **[Free] Named wake checks, Mon 02-15 and Mon 02-22**
      (design §12a-i). Record each date and what the dashboard showed.
- [ ] T6b.5 **[both] S1's fixes, and anything moved to S2, live by Fri
      2027-02-26.** On Free that means K4-K6. On either branch it
      includes Feature 009 if it slipped (design §15g). **S2 freeze Mon
      2027-03-01.**
- [ ] T6b.6 **[both] S2−7, Fri 2027-02-26.** Wake and serving check.
      **Event 2 created**: window from the morning of Fri 03-05 to
      Mon 03-08 12:00 (Q7),
      moderation on, Archive on, the interval set. On Free, event 2's
      photo limit is recomputed from event 1's actual use (design §3a).
- [ ] T6b.7 **[both] S2−1, Thu 2027-03-04.** Event 2 configured exactly
      as it will run, with uploads **not** stopped. Event 2's reviewer
      link created, places at staff + 2. The course laptop on **event
      2's** slideshow. The owner signed in on it. A full end-to-end
      pass on event 2, including an original.
- [ ] T6b.8 **[both] Morning of S2:** confirm serving before anyone
      arrives.

## Phase 7 — After the course (US-30)

*Dates re-derived 2026-11-30. Both events are held until R ≈
2027-03-21, as the organizer decided (Q1).*

- [ ] T7.1 Bulk download of the whole event, verified against the
      photograph count, onto the organizer's own storage. **Before any
      deletion.** Record the bytes it actually cost and against which
      meter — this is the first real measurement of design §8b and
      belongs back in `specs/PROJECT.md`.
      **Both events, originals included, verified on the organizer's
      storage by Sun 2027-03-14.**
- [ ] T7.2 At the end of the retention window: delete photographs
      (**objects and rows**), then the event — in that order.
      **Owner-only work** (Feature 009 §0a): co-approvers cannot delete,
      so this cannot be shared out and should be scheduled as one
      person's task rather than assumed to be covered by "the reviewers
      are still around". T7.3's downgrade depends on it completing. Deleting
      the event first orphans ~1800 JPEGs in the bucket forever with no
      row left to find them by (design §3, §8c). If select-all still
      does not exist, the Storage dashboard's folder delete is the
      documented fallback.
      **By Sun 2027-03-21, for both events, and in every store that
      holds originals**: the private originals bucket on Pro, R2 on
      Free. Originals are most of the bytes. A deletion that clears the
      display copies and leaves the originals frees almost nothing
      (design §8c, as amended).
- [ ] T7.3 **Mon 2027-03-22 [Pro]:** close the originals budget
      (design §15c), confirm storage is back under the free ceiling,
      **then** downgrade if the paid plan was taken. A downgrade is refused
      while usage exceeds free limits, so this order is load-bearing on
      the bill (design §11e).
      *Amended 2026-12-01 (Feature 006 design §3c, Decision 2; T3P.20).*
      1. Close the budget **before** T7.2's deletions start.
      2. Wait at least the signed-upload-URL lifetime T6.9 step 6a
         measured (2 hours if unmeasured) after the later of: closing
         the budget, and each event's window closing.
      3. Only then confirm that the `originals` bucket is empty and
         storage is under the free ceiling.
         *Amended 2026-12-07 (Feature 006 T3P.30):* "empty" by SQL as
         well, as in T6.9 step 8.4: `select count(*) from
         storage.objects where bucket_id = 'originals';` returns 0.
         That count includes noncurrent versions and delete markers.

      Both windows close weeks before, so normally nothing can arrive.
      The wait is what makes "empty" final rather than momentary.
      Anything still in the bucket has no photograph, because T7.2
      deleted them all. Delete it in the dashboard and record it.
- [ ] T7.4 **Write up what the event actually cost**, against every
      projection in Phase 5, and update `specs/PROJECT.md`. This is the
      first real data this project has ever had, and the next event's
      planning is only as good as this write-up.
- [ ] T7.5 Feed the retention experience into `CONSTITUTION.md` open
      decision 4 as **input**, not as a policy (design §8d). Two weeks
      is what one organizer found convenient for one course.

## Build items this plan depends on (owned by other specs)

*Added 2026-11-30.* This feature writes no code. These are the items
design §15f gives dates, and each is ticked only when it is **live and
verified by the organizer**, not when it is merged. IDs match §15f.

- [x] C4 Feature 009 Phase 1, concurrency (F009 tasks Phase 1). **[both]
      live 2026-12-11.**
      *Ticked 2026-12-10: live and verified by the organizer.* Deployed
      2026-11-30 as `448bb7c`. The organizer's live run 1 passed the
      same day. By the organizer's 11-30 decision, the paths run 1 could
      not reach got automated rows instead, ticked on 12-03 with Merge A
      (F009 T1.3, T1.6, T1.7, T1.9). F009 T1.11 and T1.13 were closed
      2026-12-10, on run 1's record and on Feature 013 Phase A.
- [x] C5 Feature 009 Phase 2 migration, **then** anonymous sign-in on,
      never before its guard is live (F009 T0.1, Phase 2). **[both]
      live 2026-12-18.**
      *Ticked 2026-12-10: live and verified by the organizer.* The
      migration was verified as the owner on 2026-12-01: smoke test and
      the read-only query, 25 of 25 rows (F009 T2.7). Anonymous
      sign-ins were turned on the same day, after the guard was
      verified. An anonymous session's event insert was refused, `403`
      `42501` (F009 T0.1).
- [ ] C6 Feature 009 Phases 3-5, verified (F009 Phases 3-6). **[both]
      target 2027-01-15, cutoff 01-20.** Missed: S1 on the decided
      fallback (Q3: owner's account on one or two owner-controlled
      devices held by named staff),
      F009 live for S2 by 02-26.
- [ ] C7 Originals capture, store-agnostic, **including deletion of
      originals** (F006 Phases 1 and 3, as amended). **[both] target
      2026-12-18, cutoff 2027-01-20. Cannot slip.**
- [ ] C8 **[Pro]** Originals in a private Supabase bucket (F006 Phase 3P).
      Target 01-15, cutoff 01-20.
- [ ] C8F **[Free] Not built: Pro decided 2026-11-30.** Originals in R2 (F006 Phases 0, 3, T4.3). Target
      01-15, cutoff 01-20. Needs T5.10 first.
- [ ] K3 **[Free] Not built: Pro decided 2026-11-30.** Keep-alive (new small spec; F001 §7's deferred item).
      Live 12-18 if decided by 12-04, else 01-15.
- [x] C25 "Load more" design review (F012, added 2026-12-03):
      - the laptop's Needs review grid tops up when it empties, and
        "Load more" shows whenever more photographs are waiting;
      - the tests that close F009 T1.3, T1.6, T1.7 and T1.9;
      - Feature 010's three phone follow-ups;
      - members' phones show what's on the TV now.

      **[both] Specced 2026-12-03; answers by 12-11; live 01-15; before
      the staff weekend whatever Q8 decides.** Two merges. Ticked when
      F012 T9.4 is done, not when Merge A alone ships.
      *2026-12-07:* Merge A has been live since 12-03. Merge B is
      re-planned (F012 §9's box): its Phase 5R ships first, on its own,
      with the list in playing order. Phases 6-9 follow, about 2
      lane-days in all, recommended live by 12-18.
      *2026-12-10:* Phase 5R went live on 12-07 (`d28a6a3`), and Merge
      B the same day (`bfd7042`). The live app code is now `cbe18a2`.
      This box stays open until F012 T9.4's owner check passes.
      *Ticked 2026-12-10:* F012 T9.4 passed: T1-T8, step 4's
      negative check included. F012 T9.5 (the dry-run hand-off) is
      still to do.
- [x] C26 Slideshow steady advance (F011): the TV holds the photograph
      on screen instead of jumping when photographs are approved,
      removed or refreshed. **[both] Specced 2026-12-01; live 01-15
      (target), cutoff 01-20; before the staff weekend whatever Q8
      decides.** Ticked when F011 T4.3 is done.
      *Ticked 2026-12-10: F011 T4.3 is done.* Live 2026-12-05
      (`3b7c43c`). The owner's check passed A1-A6 on 2026-12-06. Its
      follow-ups went live as `e499c73` the same day.
- [x] K4 Select-all and a larger review page (new spec, design §5b).
      Specced by 12-04. **[Pro] live 01-15; [Free] live 02-26.**
      *Specced 2026-12-05 as **Feature 013**, a day late.* Phase A
      (day filter, "Select all shown", "Select all matching" for
      taking photos off the screen, pages of 48) live 01-15; Phase B
      (delete all matching, owner only) live 02-26. Its P1 and P2 go to
      the organizer by 12-11 (F013 T0.1). Ticked per phase at F013
      T5.4 and T6.5.
      *2026-12-10:* Phase A live since 2026-12-06 (`a225dca`,
      `7a2452c`). Phase B was brought forward by the organizer. It is
      built now, deployed after F012 T9.4 passes, and then checked by
      the owner (F013 T6.5).
      *2026-12-10, later:* Phase B is live (`a14d6eb`), and the owner's
      check passed (F013 T6.5). Phase B's part is done. The box stays
      open for Phase A's hand-off (F013 T5.4).
      *Ticked 2026-12-11:* Phase A's hand-off is done (F013 T5.4).
      Only F013 T6.6, the organizer's design follow-ups, remains open.
      *2026-12-11:* T6.6 is specced (F013 US-67 to US-69, design §15);
      its build awaits the organizer's agreement (F013 T6.6.1).
- [x] K5 Bounded slideshow poll (new spec, design §2b-i). **[Pro] 01-15;
      [Free] 02-26.**
      *Specced 2026-12-05 as **Feature 014**.* Builds after C26. If cut,
      raise "Max rows" above the photo limit before S1 (design §15g,
      2026-12-05 box). Ticked at F014 T5.4.
      *Ticked 2026-12-10: F014 T5.4 is done.* Live 2026-12-05
      (`a9869f0`). During the organizer's 12-06 sitting, a signed-out
      screen dropped a removed photo at its next refresh, within one
      interval (F014 T5.4).
- [ ] K6 Review queue preloads the next photograph (new spec, design §5a).
      **[Pro] 01-15; [Free] 02-26.**
      *Specced 2026-12-05 as **Feature 015**.* Ticked at F015 T5.4.
- [ ] C11 **[Free] Not built: Pro decided, and Q2 keeps the link.** Guest-page slideshow link removed, if Q2 and T5.4 say
      so. Live 01-15.
- [ ] W1 Bulk download, originals included (new spec; T6b.3). Live
      02-26.
