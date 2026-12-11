# Design: Event Readiness — the Wood Badge Course

Satisfies `requirements.md` US-24 … US-32 and US-40. Every section names
the requirement it serves.

**Dates.** **S1** = session 1 (Fri 2027-02-05 to Sun 02-07), **S2** =
session 2 (Fri 2027-03-05 to Sun 03-07), **R** = end of retention
(~2027-03-21). Confirmed by the organizer 2026-11-30. requirements.md,
"The dates, and how the first one hardened", records how the earlier
"E = 2027-02-05" came to be treated as confirmed when only the month
had been. Older text below says **E**; read it as S1's first day.

**Re-planned 2026-11-30.** Sections 1-14 are the October design,
amended in place where the re-plan changes them. **§15 is the plan**:
two branches (Supabase Pro or Free), three tiers each, and the dates.
**Decided 2026-11-30: Pro, upgrading 2027-01-22** (§15j). Questions
Q1-Q7 were answered the same day (§15i).
It also covers two organizer decisions taken on 2026-11-30, both of
which are now inputs rather than options: the course runs as **two
events**, one per weekend (§15b), and **full-resolution originals are
required** (§15c).

## 0. Verified platform figures, replacing the ones carried in the specs

Checked against the provider's published pricing on **2026-10-04**.
These supersede the figures `specs/PROJECT.md` has carried since
Feature 001, and partially close Feature 006 T0.4.

| Allowance (free plan) | Figure | Previously recorded here |
|---|---|---|
| File storage | 1 GB | 1 GB (unchanged) |
| Egress | 5 GB / month | **2 GB/mo — wrong, carried since Feature 001** |
| Cached egress | 5 GB / month, metered separately | not recorded at all |
| Database | 500 MB | 500 MB (unchanged) |
| Realtime concurrent peak connections | 200 | not recorded |
| Realtime messages | 2 M / month | not recorded |
| Idle pause | after 1 week of inactivity | after 7 idle days (unchanged) |

Paid tier for comparison: **$25/month**, 250 GB egress, 100 GB storage,
no idle pause.

**What is still not known, and it is the important one:** what the
platform does when free egress is exceeded — throttle, refuse, stop the
project, or bill. It is not on the pricing page. The difference between
a bill and a stopped project is the difference between an irritation
and a ruined course (US-25), so this is the first thing to settle and
it gates the thresholds in §11.

Two further figures are *not* verified and are deliberately not used as
load-bearing in this design: the paid tier's realtime caps, and whether
the free plan has any database backup at all. Both are confirmed at the
gate (tasks T0.5), not assumed here.

## 1. What is actually being decided (US-24)

One question — free plan or paid plan for the course months, now late
January to late March (§11e) — and it decomposes into five independent
ones, each of which can force the answer on its own. **A sixth was
added 2026-11-30:** where do ~6-9 GB of required originals live? The
free plan cannot hold them in its own storage under any arrangement
(§15c), so this one forces *how* the free path works, not only whether
it fits.

1. Does the event's data transfer fit in 5 GB? (§2)
2. Does 1500+ photos fit in 1 GB *at peak*? (§3)
3. Do 50-80 concurrent viewers fit under the live-update ceiling, and
   what do they see if they don't? (§4)
4. Can 2-4 people review 1500 photographs during the course? (§5)
5. Can the photographs be retrieved afterwards without the retrieval
   itself blowing the transfer allowance? (§8)

Only (1), (3) and (5) are affected by money. **(2) is affected by money
and by a retention step, (4) is not affected by money at all** — that
is worth stating early, because "upgrade and stop worrying" is the
tempting conclusion and it would leave the most likely failure mode
untouched.

## 2. The transfer model (US-26)

### 2a. Per-client transfer is distinct photographs, not watch time

Display objects are served `cache-control: no-cache` **with an
`ETag`** — measured, not assumed, in Feature 006 design §1b. `no-cache`
means "revalidate before reuse", not "do not store", so a client that
has already seen a photograph re-requests it and is answered **304 with
a zero-byte body**. Therefore:

> **per-client image transfer ≈ (distinct photographs that client
> displays) × (average display-copy size)**

Not watch-time × bitrate, and not the whole library per viewer. A
viewer who watches the loop twice costs the same as one who watches it
once. A projector running all day costs roughly one pass and then
almost nothing.

This is the third time this project has written down an egress model.
The first two were both wrong — once by a factor of fifty in one
direction (Feature 006 §1a's original "3.4 GB projector day"), once by
assuming the stored `cache-control` was the served one. The reusable
lesson from §1b is that **reading the upload call tells you what was
requested, not what a client receives.** Everything in this section is
therefore written to be *measured* (§9), and the arithmetic below is
sizing, not a finding.

### 2b. The five contributors

Measured input: display copies in the live bucket are **0.3-0.46 MB**
(Feature 006 §1b recorded one at 463,360 bytes); the client compresses
to a 0.6 MB / 1600px target (`UploadForm`). **0.4 MB is used below as a
placeholder until T2.1 measures it over a realistic sample.**
**Measured 2026-12-05 (T2.1): mean 0.19 MB, p90 0.42 MB. The table is
re-derived in the box after it.** The
slideshow advance interval defaults to **5 s**, so a full pass of 1500
photographs takes **2 h 05 m**.

| # | Contributor | Arithmetic | Range |
|---|---|---|---|
| 1 | **Viewer phones** | 65 viewers × 100-300 distinct photos × 0.4 MB | **2.6 - 7.8 GB** |
| 2 | **The projector** | one pass of the library: 1500 × 0.4 MB, then 304s for the rest of the course | **~0.6 GB** |
| 3 | **Background queries** | the slideshow re-reads *every* approved row every 30 s (§2b-i) | **0.24 - 1.5 GB** |
| 4 | **Moderation** | 1500 full-size display copies loaded to be looked at, no thumbnails exist (§5) | **0.6 - 1.0 GB** |
| 5 | **Getting the photos out** | 1500 display copies in one retrieval (§8) | **~0.6 GB** |

**(1) is the dominant term and the one §6 is about.** (2) is small and
fixed. (3), (4) and (5) are each individually larger than anyone has
previously supposed this app's whole egress to be, and none of them has
ever appeared in a spec.

> **Amended 2026-12-05, T2.1 measured.** The 0.4 MB placeholder is
> replaced. The table above is kept as the October arithmetic.
>
> - **The measurement** (tasks T2.1; run by the organizer, read-only, on
>   production, after the orphan cleanup). The 70 display copies in the
>   bucket have a **mean of 0.19 MB** (190,039 bytes, exactly B ÷ 70), a
>   **median of 0.13 MB** and a **p90 of 0.42 MB**. 45 are under
>   200 KiB, 16 at 200-400 KiB, 9 at 400-800 KiB, none larger. T2.1
>   records these as 186, 126 and 412 "kB". Those are binary units (the
>   query's `pg_size_pretty`). This section's MB are decimal, as they
>   always were. The October sentence "display copies in the live
>   bucket are 0.3-0.46 MB" does not describe the bucket as measured:
>   45 of its 70 copies are under 0.2 MB.
> - **A ceiling, from the code.** Since 2026-09-14 every display copy
>   comes from one call, the same in every quality setting
>   (`UploadForm.tsx:172-177`: 1600 px, `maxSizeMB: 0.6`; Sharp is not
>   built, Feature 006 T2.1). So no display copy exceeds 0.6 MiB,
>   **0.63 MB**, and the sample's empty top bin agrees. The sample's
>   mixed quality settings therefore did not vary its display copies.
>   What can vary is the file each phone hands the page.
> - **Which figure the tables use, and why.** For a total, the mean is
>   the right statistic, and sampling noise is not the worry: estimated
>   from the bins, two standard errors are about ±20% of it. The worry
>   is whether the course's photographs look like these 70. The
>   compression (`browser-image-compression` 2.0.2, `compress()`)
>   encodes at full quality at 1600 px, keeps the result if it is under
>   0.6 MiB and no larger than the file it was given, and otherwise
>   steps size and quality down 5% at a time until both hold. A phone
>   camera's full-resolution photograph starts well above 0.6 MiB and
>   is stepped down only until it fits, so it tends to land in the
>   sample's upper part, where the earlier 0.3-0.46 MB readings also
>   sit. A 1600-px copy under 0.2 MB, as most of the sample is, most
>   plausibly came from a smaller file: a forwarded or saved image, or
>   one under 1600 px. *That is inferred from the code, not measured.*
>   The course's uploads are fresh camera photographs, and
>   under-estimating a budget is the error that hurts. So:
>   - **Planning figure: 0.42 MB, the sample's p90.** It is within 5% of
>     the placeholder, so **every conclusion drawn at 0.4 MB stands.**
>   - **Expected, if the sample is representative: 0.19 MB, the
>     mean.** Every byte figure in §2 and §3 then roughly halves.
>   - **Ceiling: 0.63 MB**, shown where a margin matters. No event's
>     average can reach it.
> - **What replaces the planning figure:** the same query over fresh
>   phone photographs. The owner's pre-test is the first sample (T6.9
>   step 3, before 01-20, an iPhone and an Android). S1's real uploads
>   are the second, and settle it (T6b.1).
>
> | # | Contributor | October, at 0.4 MB | Mean, 0.19 MB | Planning, 0.42 MB |
> |---|---|---|---|---|
> | 1 | Viewer phones, 65 × 100-300 distinct | 2.6-7.8 GB | 1.2-3.7 GB | 2.7-8.2 GB |
> | 2 | Projector, 1500 × s | ~0.6 GB | ~0.3 GB | ~0.6 GB |
> | 3 | Background queries | 0.24-1.5 GB | unchanged (rows, not images) | unchanged |
> | 4 | Moderation, 1500 copies, some loaded twice | 0.6-1.0 GB | 0.3-0.5 GB | 0.6-1.1 GB |
> | 5 | Retrieval, 1500 display copies | ~0.6 GB | ~0.3 GB | ~0.6 GB |
>
> **No decision changes.** The plan is Pro (§15j), on which none of
> these binds, and §15j's three reasons do not involve s. §2c-§3a,
> §5a-§5b, §8b, §11a-§11b, §15c-§15f, §15j and §15k carry their own
> dated notes.

#### 2b-i. The background query, which no spec has costed

`src/components/Slideshow.tsx:196-234` polls every 30 s with
`.select("*")` over **all** approved, in-slideshow rows for the event —
no `range()`, no bound. `src/app/e/[slug]/slideshow/page.tsx:23-33`
does the same on every page load. Feature 004 paginated the organizer's
three grids (T1.1-T1.3) and left the projector's own query unbounded;
that was invisible at a few dozen photographs and is not at 1500.

A photo row serializes to roughly 290 bytes of JSON, so 1500 rows is
~435 KB uncompressed. Whether the wire carries 435 KB or ~70 KB depends
entirely on whether the response is content-encoded, which **nobody has
checked** — a 6× swing on a term that could be anywhere from 0.24 GB
to 1.5 GB over the course. At 120 polls per client-hour, one projector
left running for 24 hours of course time is 100 MB to 630 MB **on its
own**, before a single photograph is displayed.

Note the shape of this: the poll is described in Feature 004 design §3
and Feature 006 §1b as a *fallback* for a dropped live-update
subscription. It is not conditional on anything — it runs every 30 s
whether or not live updates are healthy. So the mitigation in §4 (what
happens when subscriptions are refused) *increases* reliance on the
most expensive query in the app.

This is the cheapest thing on the list to fix and the measurement
should be taken before deciding whether to (T2.3).

> **Constraint added by Feature 011 (design §5c), 2026-12-01, for
> whoever specs K5.** This query is how a **signed-out** screen learns
> that a photograph has *left* the slideshow: realtime does not send it
> that change, because it can no longer read the row (Feature 011 §1c;
> `PROJECT.md`, Realtime). A bounded query that returns only rows
> changed since the last poll cannot report a row the reader can no
> longer see, so it would leave a pulled photograph on every guest's
> phone until a reload. Keep a cheap full-membership read (ids, or ids
> and `created_at`) at the poll's cadence and fetch full rows only for
> ids the screen lacks. Feature 011 §8 consumes the answer as a full
> snapshot of membership; if K5 changes its shape, amend §8 there. K5
> rewrites the same code as C26 and comes after it.

> **Amended 2026-12-05, by Feature 014 (K5), which meets that
> constraint.** Two corrections and the design.
>
> - **The query is not unbounded: it is silently cut at 1,000 rows.**
>   The installed client documents that Supabase projects return at
>   most 1,000 rows to a request unless the project's "Max rows" setting
>   is changed (`@supabase/postgrest-js` 2.116.0,
>   `PostgrestQueryBuilder.ts:124`; the live value is unverified). Above
>   1,000 photos in the slideshow, the newest go missing from every
>   screen, and after Feature 011 the TV shows a newly approved photo and
>   then cuts it away at the next refresh (Feature 014 §1b). The course's
>   limit is ~1,100 an event (§15i Q5).
> - **The design:** each refresh reads only the ids in the slideshow,
>   paged by id with a count on every page so nothing is lost past any
>   cap, and fetches full rows only for ids the screen lacks; a
>   `membership` action in Feature 011's rotation applies it, so a
>   removal reaches every screen exactly as before. About 34 KB a
>   refresh at 750 photos instead of ~218 KB. A hidden screen does not
>   refresh and catches up at once on return, and a refresh unanswered
>   for 25 s is abandoned so it cannot stop the ones after it.
> - **If K5 is cut**, raise "Max rows" above the event's photo limit
>   (Settings → API) before S1 instead (Feature 014 §11).

### 2c. The pivotal unknown: which meter moves

The free plan meters **egress** and **cached egress** separately, at
5 GB each. Display copies are public objects served through a CDN. So
for contributor (1), the dominant term, there are two possible worlds:

- **Worst case.** Every viewer's fetch is billed as origin egress.
  65 viewers × 150 distinct × 0.4 MB = **3.9 GB against 5 GB**, and
  contributors (2)-(5) put the total over.
- **Best case.** Every slideshow client starts at `tick = 0` and plays
  the same oldest-first order (`Slideshow.tsx:261`), so **all 65
  viewers request the same first ~150 objects**. If the edge serves
  those from cache, origin egress for contributor (1) collapses to
  roughly *one* viewer's worth — ~60 MB — and the other ~3.8 GB lands
  on the separately-allowanced cached-egress meter.

**That is a 60× swing on the single largest term, and it decides the
whole question.** The observed `cf-cache-status: REVALIDATED` on a
public fetch (Feature 006 §1b) says the edge is revalidating with
origin, but says nothing about which meter the body is billed to, or
whether a 304 is billed as a request at all.

So the highest-value measurement in this entire plan is not "how much
does a viewer cost" — it is **"when N clients fetch the same objects,
which meter moves?"** (T2.2). It is also one of the cheapest: fetch a
known byte-count of known objects from a known number of distinct
clients, wait for the usage accounting to settle, read both meters.
Everything else in §2 is sizing around that answer.

> **Amended 2026-12-05, T2.1 measured** (§2b's box). Worst case:
> 65 × 150 × s is **1.9 GB at the mean, 4.1 GB at the planning
> figure** (was 3.9 GB). Best case: one viewer's worth is ~30 MB or
> ~60 MB, and the rest, ~1.8 GB or ~4.0 GB, lands on cached egress (was
> ~60 MB and ~3.8 GB). The swing between the two worlds is the number of
> viewers, whatever s is. Still unmeasured (T2.2), and moot on Pro
> (§2e).

### 2d. The first cut, and what it already tells us

Only contributor (1) is CDN-cacheable — contributor (3) is an API
response, and (2), (4) and (5) are each a single client fetching mostly
distinct objects, so they land on the origin meter under either reading
of §2c. Summing §2b at both ends:

| | Egress (5 GB) | Cached egress (5 GB) |
|---|---|---|
| **§2c worst case** — all image bytes billed as origin | **5.2 - 11.6 GB** | ~0 |
| **§2c best case** — viewer image bytes served from edge | **2.1 - 4.3 GB** | **2.5 - 7.7 GB** |

Three honest conclusions follow, and only three:

1. **Under the worst-case reading, the free allowance is insufficient
   at both ends of the range.**
2. **Under the best-case reading it is still not comfortable, and the
   risk simply moves to the other meter.** The favourable answer to
   §2c does not produce a free lunch; it produces 2.1-4.3 GB against
   5 GB on one meter and up to 7.7 GB against 5 GB on another. This is
   worth stating plainly because "the CDN will absorb it" is the
   conclusion everyone will want to reach from §2c and it does not
   survive the arithmetic.
3. **The decision is nonetheless dominated by one unmeasured fact and
   four unmeasured multipliers**, all measurable in about three weeks
   of elapsed time (§9a's one-scenario-per-day constraint, not effort).
   This is exactly the position in which measuring beats arguing.

What this specifically does *not* support is a verdict in either
direction today. What it does support is that **the free path cannot be
assumed**, and that the mitigations in §14 are more likely to be needed
than not — which is why the gate date in §11c is set by their build
time rather than by the measurement's.

> **Amended 2026-12-05, T2.1 measured.** Re-summed from §2b's box.
> Worst case: all five contributors on the origin meter. Best case:
> (2)-(5) plus one viewer on origin, and the rest of (1) on cached.
>
> | | Egress (5 GB) | Cached egress (5 GB) |
> |---|---|---|
> | Worst case, at 0.4 MB, re-summed | 4.6-11.5 GB | ~0 |
> | Worst case, mean 0.19 MB | **2.3-6.3 GB** | ~0 |
> | Worst case, planning 0.42 MB | **4.9-12.1 GB** | ~0 |
> | Best case, at 0.4 MB, re-summed | 2.1-3.8 GB | 2.5-7.7 GB |
> | Best case, mean | **1.1-2.6 GB** | **1.2-3.7 GB** |
> | Best case, planning | **2.2-3.9 GB** | **2.7-8.2 GB** |
>
> - **The October sums do not reproduce from §2b.** At 0.4 MB the
>   worst case starts at 4.6 GB, not 5.2, and the best case's origin
>   figure tops out at 3.8 GB, not 4.3. So conclusion 1 was true
>   against §11b's thresholds (4.6 GB is over criterion 2's 4.0 GB),
>   not against the 5 GB allowance itself.
> - **At the planning figure, the three conclusions stand as written.**
> - **At the mean they soften.** The worst case's low end (2.3 GB) is
>   under criterion 1's 2.5 GB, and the best case fits both meters under
>   4.0 GB. Conclusion 3, that one unmeasured fact dominates, is
>   unchanged.
> - **Superseded for the course by §2e** (two events). The decision did
>   not rest on this table (§15j). No change.

### 2e. Two sessions, two events, two billing periods (added 2026-11-30)

The figures above were for one three-day event holding 1500
photographs. The course is now two events of about 750 each. *Even
split: assumption A3, §15d.* They are 28 days apart, so **each event
falls in a different monthly billing period.** The exception is a
billing period that starts on the 6th or 7th of the month, which would
put the end of S1 and the start of S2 in the same period. Which
periods apply is read from the dashboard (T0.7). It is not assumed.
Per event:

| # | Contributor | Per event | Why it does or does not halve |
|---|---|---|---|
| 1 | Viewer phones | **0.4-1.2 GB** if ~10 phones open it; **2.6-7.8 GB** if 65 do | Does **not** halve. A viewer's distinct-photo count depends on how long they watch, not on how many photos exist. **Which row applies is the organizer's answer to Q2 (§15i)**, and earlier revisions assumed the second without saying so |
| 2 | Projector | ~0.3 GB | 750 × 0.4 MB |
| 3 | Background poll | ~0.05-0.4 GB | Rows grow 0 → 750 within the event, so the average payload is about a quarter of §2b-i's 1500-row figure |
| 4 | Moderation | ~0.3-0.5 GB | 750 display copies, some loaded twice |
| 5 | Retrieval | display copies ~0.3-0.4 GB per event. **Originals: ~3-4.5 GB per event** (§15c) | Lands in whichever period the download happens in |

**Free plan, origin meter, worst case (§2c), per billing period:**
about **1.1-2.4 GB** with the room screen as the slideshow. That rises
to **3.3-9.3 GB** if 65 phones watch. The display-copy download adds
0.3-0.8 GB to whichever period it lands in. **Originals cannot be
retrieved from the free plan's own storage at all**, because they
cannot be held there (§15c). On the free branch they are in R2, whose
egress is not metered. Conclusion: on egress alone, the free plan is
viable **if and only if the room screen is the slideshow** (Q2). With
phones it is the same unresolved §2c question as before, and nothing
has been measured since.

**Decided 2026-11-30 (§15i):** the room screen is the main slideshow
(Q2), and the plan is Pro (§15j). So the first row of contributor 1
applies, and egress stops being a constraint on 250 GB.

> **Amended 2026-12-05, T2.1 measured** (§2b's box). Per event, per
> billing period:
>
> | # | Contributor | At 0.4 MB | Mean, 0.19 MB | Planning, 0.42 MB |
> |---|---|---|---|---|
> | 1 | Viewer phones, ~10 | 0.4-1.2 GB | 0.2-0.6 GB | 0.4-1.3 GB |
> | 1 | Viewer phones, 65 | 2.6-7.8 GB | 1.2-3.7 GB | 2.7-8.2 GB |
> | 2 | Projector, 750 × s | ~0.3 GB | ~0.14 GB | ~0.32 GB |
> | 3 | Background poll | 0.05-0.4 GB | unchanged | unchanged |
> | 4 | Moderation | 0.3-0.5 GB | 0.14-0.24 GB | 0.32-0.53 GB |
> | 5 | Retrieval, 750-900 display copies | 0.3-0.4 GB | 0.14-0.17 GB | 0.32-0.38 GB |
> | | **Origin, worst case, room screen** | **1.1-2.4 GB** | **0.5-1.4 GB** | **1.1-2.5 GB** |
> | | **Origin, worst case, 65 phones** | 3.3-9.3 GB (9.0 when re-summed) | 1.6-4.5 GB | 3.4-9.5 GB |
> | | Display-copy download, one event to both | +0.3-0.8 GB | +0.14-0.34 GB | +0.32-0.76 GB |
>
> At the planning figure the conclusion above stands: on egress, the
> free plan is viable only with the room screen as the slideshow. At the
> mean, even 65 phones stay under 5 GB a period, though over §11b's
> thresholds at the top. **No change.** The room screen is the
> slideshow (Q2) and the plan is Pro, where the largest figure here,
> 9.5 GB, is under 4% of 250 GB.

## 3. Storage, settled by arithmetic rather than by a test (US-26)

The retention input changes the question. Previously the bucket
accumulated every event forever with no retention policy
(`CONSTITUTION.md` open decision 4), so the binding figure was lifetime
accumulation. With a ~2-week post-event retention window (US-30) the
binding figure is **peak concurrent storage**:

| | Objects | At 0.40 MB | At 0.46 MB |
|---|---|---|---|
| 1500 approved | 1500 | 600 MB | 690 MB |
| + 20% rejected (rejection does **not** delete the file) | 1800 | 720 MB | 828 MB |
| + everything else currently in the bucket | +15 objects | negligible | negligible |

> **Amended 2026-12-05, T2.1 measured** (§2b's box). At the measured
> sizes, with the bucket's measured contents in place of "+15 objects":
>
> | | Objects | Mean, 0.19 MB | Planning, 0.42 MB | Ceiling, 0.63 MB |
> |---|---|---|---|---|
> | 1500 approved | 1500 | 285 MB | 633 MB | 944 MB |
> | + 20% rejected | 1800 | 342 MB | 759 MB | 1,132 MB |
> | + what is already in the bucket, B | +70 | +13 MB | +13 MB | +13 MB |
> | **Peak** | 1870 | **355 MB** | **773 MB** | **1,146 MB** |
>
> - **"+15 objects" was wrong.** Before the cleanup the bucket held
>   **85** objects, 17.9 MB, of which 15 were orphans (4.5 MB). After
>   it, 70 objects, 13.3 MB: 1.3% of 1 GB. Negligible, as assumed.
> - **"1500+ fit in 1 GB"** holds at the mean and at the planning
>   figure. At the ceiling, 1,800 uploads do not fit, but no event's
>   average can reach the ceiling.
> - **"Under 180 MB of headroom"** becomes **~230 MB at the planning
>   figure**, which is 27 MB inside §11b's 800 MB margin, and ~650 MB at
>   the mean.
> - **"2200 uploads do not fit at all" no longer holds.** With B they
>   are 431 MB at the mean and 941 MB at the planning figure: inside
>   1 GB, though over the margin at the planning figure.
> - Consequence 1's "1800 is the right cap" was already retired for
>   this course by §3a (two limits of ~1,100, Q5). Consequences 2 and 3
>   do not depend on s. **No decision changes.**

**1500+ photographs fit in 1 GB. 1800 uploads at the high end of the
measured size range leave under 180 MB of headroom, and 2200 uploads do
not fit at all.** No test is needed for this; it is arithmetic, and
designing an experiment to rediscover it would be theatre. What *is*
needed is a measurement of the one input (average display-copy size
over a realistic sample, T2.1) and three operational consequences:

1. **`events.photo_limit` defaults to 500** (Feature 007 T1.1). A
   1500-photo course hits that cap at photograph 501 and the join QR
   disappears (Feature 007 US-22). The limit must be raised
   deliberately before the course — and *not* to a number the bucket
   cannot hold. **1800 is the right cap**: it accommodates the stated
   1500 plus rejections, and it is under the 1 GB ceiling at the
   measured high end. Setting it to "a big number" would convert a
   clean refusal into a storage exhaustion that breaks uploads for
   every event on the project.
2. **Rejection does not free storage**, and neither does deleting the
   event row. **Amended by Feature 009 §0a:** co-approvers can reject
   but **cannot delete**, so every rejected or junk photograph sits in
   the bucket until the *owner* clears it. The arithmetic above is
   unchanged — it already assumed rejection frees nothing — but the
   hands are not: adding 2-4 reviewers adds no capacity to the
   deletion step, which stays one person's job, before the course
   (raising `photo_limit`), during it (if the cap is reached) and
   after it (§8c). `photos` rows cascade on event delete
   (`20260913000000_init.sql:26`); storage objects do not. Deleting the
   event at the end of the retention window would orphan ~1800 JPEGs in
   the bucket with no row left to find them by, permanently consuming
   most of the 1 GB. The deletion step in §8 has to delete objects,
   in this order: retrieve → delete photographs (objects + rows) →
   delete the event.
3. **Do not enable Sharp or Archive quality for this course** if
   Feature 006 ships before February. Sharp is 2560px / ~1.5 MB
   (Feature 006 §1): 1800 × 1.5 MB = 2.7 GB, which does not fit in 1 GB
   on any plan the project is on, and it roughly triples contributor
   (1) in §2b as well. Archive's display copy stays at 1600px and is
   safe on that axis, but see §8.

Database: 1500 rows at a few hundred bytes is under 1 MB against
500 MB. Not a constraint, no test, no further discussion.

### 3a. Amended 2026-11-30: two events, originals, and what is already in the bucket

Three things change the arithmetic above. None of them changes its
method.

1. **Two events.** The 1800-object figure becomes **about 900 per
   event**. Both events are held at once until R (decided, §15i Q1), so
   the free-plan peak is the same ~720-830 MB of display copies as
   before. The difference is how it is bounded: **each event has its
   own `photo_limit`**, and the two limits plus what is already in the
   bucket must fit together. The organizer's reason for choosing two
   events was exactly this headroom (§15b).
2. **Originals** are ~3-5 MB each, uploaded for every photograph
   including those later rejected: **~2.7-4.5 GB per event, ~5.4-9 GB
   for the course.** *Average original size: assumption A10, §15d;
   measured at the dry run.* That is 5-9 times the free plan's entire
   storage. §15c works out where they live.
3. **The bucket is not empty, and nobody knows how full it is.** Every
   in-app deletion before 2026-11-30 left its file behind (PROJECT.md,
   "Free-tier limits"). So the live usage figure includes an unknown
   volume of orphans as well as test events. The baseline is one SQL
   query (README, "Cleaning up orphaned photo files", step 1, with a
   `sum()`), and the cleanup is the README's dashboard procedure.
   Both are **Free-branch Cannot-run-without items** (§15f), because
   they set what the two photo limits can be. On Pro they are still
   worth doing: orphans are permanently fetchable by URL (principle 2).

**Photo limits, per branch.** On Pro, set each event's limit to
**about 1,100** (the organizer's planning figure, Q5, decided
2026-11-30). That keeps the limit as Feature
007 intends, a bound on abuse, with storage nowhere near binding. On
Free, set it from the measured baseline B and the measured average
display-copy size s: event 1's limit = (800 MB − B) / (2 × s). That
keeps the §11b criterion-4 margin. Before S2, recompute event 2's limit
from what event 1 actually used.

> **Amended 2026-12-05, T2.1 measured** (§2b's box).
>
> - **Item 3 is answered.** B was 17.9 MB (85 files, 15 orphans of
>   4.5 MB) before the cleanup and is **13.3 MB (70 files, no orphans)**
>   after it. The `originals` bucket is empty. C9 is done (§15f).
> - **Item 1, at the measured sizes.** Both events held to R, plus B:
>
>   | | Mean, 0.19 MB | Planning, 0.42 MB | Ceiling, 0.63 MB |
>   |---|---|---|---|
>   | ~900 uploads per event (A3, A5) | 355 MB | 773 MB | 1,146 MB |
>   | The decided limits, 2 × 1,100 (Q5) | 431 MB | 941 MB | 1,397 MB |
>
>   "The same ~720-830 MB as before" becomes 355-773 MB.
> - **Pro (decided): the limits stay at ~1,100.** Storage does not bind
>   there under any figure: 1.4 GB at the ceiling, plus the ~12 GB
>   originals budget, against 100 GB. The limit remains an abuse bound,
>   and T2.1 gives no reason to move it. What matters above 1,000
>   photos is the row cap (Feature 014), not storage.
> - **Free (rejected, for the record).** (800 MB − B) / (2 × s) is
>   **~2,070 per event at the mean and ~930 at the planning figure**
>   (~625 at the ceiling), against at most 1,000 at the placeholder. So
>   the organizer's ~1,100 fits with nearly twice the room at the mean
>   and breaks the margin at the planning figure. On Free, event 1's limit would have
>   been ~930 until S1 measured s.
> - **K0's budget** (§15k) is min(150 MB, 700 MB − 13.3 MB) =
>   **150 MB**. The room above it is re-derived in §15k's box.
> - **The downgrade** (§11e) needs storage under 1 GB. Both events'
>   display copies at their limits are 0.43 GB at the mean but 0.94 GB
>   at the planning figure. So deleting the originals alone would not
>   reliably get there with a margin. The decided order stands:
>   everything deleted at R, then the downgrade.

## 4. Live updates: connections, channels, messages (US-26)

**Message volume is arithmetically clear.** Row changes over the
course: ~1500 inserts + ~1500 approve/reject updates + bulk operations
≈ 3,500. Each is broadcast to every subscribed client. At a peak of 85
subscribers that is ~300,000 messages against 2 M/month — comfortable
by roughly 6×, even allowing that the projector subscribes to
`event: "*"` on all `photos` rows for the event
(`Slideshow.tsx:110-118`) and therefore receives and discards every
pending insert and every rejection. No test; confirm only *how the
provider counts a message* (T0.3) and move on.

> **Added by Feature 012 (design §4h), 2026-12-03.** The TV now sends a
> short report on a private Broadcast channel each time its photograph
> changes, and every 10 s when nothing changes (Feature 012 §4c). It is
> delivered to each member's phone that has the event page open. At 5-8
> s a photograph and up to five phones, that is at most **~0.4 million
> messages** over the dry run and both sessions (~90 hours of TV). With
> the ~0.3 million above, that is ~0.7 million, still inside the free
> plan's 2 M/month, so the Pro figure (unverified, §0) is not needed.
> **No new connection:** it is one more channel on sockets the TV and
> the phones already hold, so the concurrency question below is
> unchanged apart from that channel. On the TV, the reporting channel
> is open only in the owner's signed-in browser.

**Concurrency is not clear, and the ambiguity matters.** Each slideshow
client opens **two** channels — `photos-${eventId}` and
`event-${eventId}` (`Slideshow.tsx:110` and `:160`) — multiplexed over
one WebSocket. At 80 viewers + projector + 4 reviewers that is **85
connections or 170 channels**, against a cap published as "200
concurrent peak connections". 85/200 is comfortable; 170/200 is not,
and the difference is entirely in what the meter counts (T0.3).

If the meter counts channels, there is a cheap and obvious mitigation:
**merge the two subscriptions into one channel.** They are subscribed
in the same component with the same lifetime; nothing requires them to
be separate. That halves the figure. It is named here so that it is
available as a mitigation if T0.3 comes back badly, and it is not built
in this feature.

**What refusal looks like is the part that actually needs establishing**
(US-26). The app pairs every subscription with a 30 s poll
(`specs/PROJECT.md`, "Realtime"), so the predicted viewer experience
when connections are refused is: the slideshow keeps playing, new
photographs appear up to 30 s late instead of immediately, and nothing
visible fails. That prediction has never been tested and has two
plausible failure modes behind it — a client that retries a refused
subscription in a tight loop, and the fact that the fallback poll is
the most expensive query in the app (§2b-i), so **the failure mode of
the realtime cap is an egress increase, not an outage.** T3.4 tests it
by driving a disposable project past the cap and watching a real
client.

## 5. Moderation throughput, with 2-4 reviewers (US-29)

### 5a. What the course requires, per person

Assume 1500 photographs, a 3-day course, and reviewers working in the
dead time during presentations — the organizer's stated and rather
good use case. Review must keep pace with uploads rather than happen
afterwards, because the QR is gated on moderation being enabled
(Feature 007 US-21) and because unreviewed photographs do not reach the
screen.

| Reviewers | Photographs each | Over 3 days | Per person per day |
|---|---|---|---|
| 1 | 1500 | — | 500 |
| 2 | 750 | — | 250 |
| 4 | 375 | — | 125 |

At a sustained **3 s per photograph** (an optimistic rate that assumes
the image is already on screen when the reviewer looks up), one person
alone needs **25 minutes a day**, and each of four reviewers about 6
minutes. At a more realistic **8 s**, which is what it becomes when
each step waits on a 0.4 MB image over venue wifi because **nothing
preloads the next photograph** (`ReviewQueue.tsx` fetches rows in
batches of 10, but the `<img>` at line 187 loads on demand), one
person alone needs **~1 h 07 m a day** and each of four reviewers
~17 minutes.

> **Corrected 2026-11-30: the single-reviewer figures were wrong.**
> This paragraph used to say one person needs "1 h 40 m a day" at 3 s
> and "3 h 20 m" at 8 s. Both are wrong. 3 h 20 m is 1500 × 8 s, the
> **whole course's** total, not one day's. 1 h 40 m is 25 minutes
> multiplied by four instead of divided. The single-reviewer burden was
> overstated three to four times, and Feature 009's problem statement
> and `CONSTITUTION.md` row 3 both quoted the wrong figure. Both are
> corrected to point here.
>
> **For the course as it actually is** (two events of ~750, three days
> each, *assumption A3*), it is ~250 photographs a day. That is **12-33
> minutes a day for one person alone**, and 3-8 minutes each for four.

> **Amended 2026-12-05: K6 specced as Feature 015.** The review screen
> fetches the next photo's image once the current one has loaded, and
> the next batch of ten when two photos are left, so a decision no
> longer waits for the next image or, every tenth photo, for its
> record. That moves reviewers from the 8-second figure towards the
> 3-second one. The decision rule (Feature 010 US-43) is unchanged and
> runs from the moment a photo appears. T4.1's "decision time versus
> image wait" then measures the screen with K6 if it is live.

> **Amended 2026-12-05, T2.1 measured** (§2b's box). "A 0.4 MB image"
> above: the measured display copy is 0.19 MB on average (median
> 0.13 MB, p90 0.42 MB, never over 0.63 MB). If the sample is
> representative, a typical image wait is about half what that
> sentence assumed. The 3 s and 8 s figures were estimates, not derived
> from the size, and T4.1 still replaces them. K6's benefit is
> therefore probably smaller on average than this section implied,
> which agrees with its place first in the cut order (§15g). Nothing
> changes now.

**So the volume alone does not make one reviewer impossible.** The
earlier claim that it did rested on the arithmetic error. What makes
one reviewer a bad plan is **availability**. Photographs arrive in
bursts after each activity. Nothing reaches the screen until someone
reviews it. And the one person who can review today is the owner, who
is also the only person who can stop uploads, raise the limit or
delete anything (Feature 009 §0a), and is presumably running part of
the course. Feature 009's case rests on that problem and on its
"norms" problem, which survive the correction intact. The measurement
(T4.1) exists to replace "3 s or 8 s" with a number. It also has to
separate *decision time* from *image wait time*, because only the
second is ours to fix.

### 5b. The grid path does not scale, and it is the same blocker three times

The alternative to one-at-a-time is selecting photographs in the Needs
Review grid and approving them in bulk (Feature 004 US-13, design §2).
At this volume that path does not exist in practice:

- `NEEDS_REVIEW_PAGE_SIZE = 8` (`src/components/manage/constants.ts:2`).
  1500 pending photographs is **188 "Load more" clicks**.
- There is **no "select all"** affordance anywhere in `PhotoManager`
  (confirmed by search). Selection is one checkbox per photograph into
  a local `Set`. Bulk-approving 1500 photographs is 1500 clicks plus
  188 more.

The same two facts block the retention deletion in §8 (1500 photographs
to delete, 24 per Library page, no select-all) and inflate contributor
(4) in §2b (every grid cell fetches the full display copy; Feature 004
design §5 deferred thumbnails explicitly "until there's a real event to
measure against" — this is that event).

So **one small change — "select all matching the current filter", a
larger review page size, and optionally real thumbnails — is the
answer to three separate problems**: moderation throughput, retention
deletion, and ~560 MB of moderation egress (1500 × 0.4 MB full copies
versus 1500 × ~25 KB thumbnails; *2026-12-05, T2.1: ~250 MB at the
measured mean, ~600 MB at the planning figure, §2b's box*). That is an unusually good ratio and
it is the first mitigation to reach for if §11's gate goes against the
free plan. It is not designed here.

> **Amended by Feature 012 (design §2), 2026-12-03.** The "188 'Load
> more' clicks" above become none. A grid emptied by its own bulk
> action, or by other reviewers, now loads the next page by itself.
> The page size, the 188 pages and the lack of select-all are
> unchanged, so working the grid at this volume is still 188 rounds of
> select-and-approve. K4 remains the fix (§15f).

> **Amended 2026-12-05: K4 specced as Feature 013, with one correction
> to this section.** "Select all matching the current filter" must not
> reach Needs review: selecting every pending photo on the server and
> approving it is exactly the case where nobody looked, which the
> paragraph below rules out. So:
> - **Needs review** gets pages of 48 and **"Select all shown"**, which
>   selects only cards whose photo has loaded. The safety property
>   below holds.
> - **"Select all matching"** is the Library's, the owner's (Feature 013
>   P2, to confirm), and may only **take photos off the screen**
>   (Remove from slideshow, Reject; Delete in a later phase), never
>   approve, restore or add (P1, to confirm). Photos pulled from the TV
>   for cause look the same in the data as photos curated off it.
> - **Retention deletion** gets "Delete all matching" in the gap
>   (Feature 013 Phase B, by 02-26); the no-code path in §8c stays the
>   fallback. *Brought forward 2026-12-10 by the organizer: built now
>   (Feature 013 §7).*
> - **Thumbnails** stay W4.

Crucially, a grid of 48 thumbnails that a human scans, deselects the
bad ones from, and approves the rest **preserves the safety property**
that a person looked at every photograph. It is not "moderation off
with extra steps". That distinction is what makes it an acceptable
answer and the options in §5d largely not.

### 5c. Concurrent review is new risk, not free capacity

> **Update (Feature 009).** The feature this section anticipates now
> exists as a spec: `specs/009-multiple-approvers/`. It takes the three
> consequences below as design input — the unconditional
> `update … eq("id", …)` becomes a write carrying the status the
> reviewer was shown (009 §6), and the `.range()` paging becomes keyset
> paging so no undecided photograph is skipped (009 §7a) — and it
> absorbs the four-step test below as its own T6.3, to be run at the
> dry run. The *first* consequence is deliberately **not** removed:
> two reviewers entering together are still handed overlapping
> photographs, because partitioning the queue was considered and
> rejected (009 §6). What is removed is losing a decision silently and
> skipping photographs silently.

Several reviewers is a capability that **does not exist yet** — it is
its own feature, specced separately, and nothing here designs it. But
it introduces a failure mode this plan must name, because the plan
cannot test it:

Feature 004 design §4 pins the one-at-a-time review session to a
**snapshot** of the pending queue taken when the session is entered —
`ReviewQueue` is handed `sessionTotal` and pages forward through the
same oldest-first query with `.range(items.length, …)`. Two reviewers
entering at the same moment are therefore handed **the same
photographs**, and each decides them independently with a plain
`update … eq("id", …)`. Nothing in that path checks the row's current
status before writing it.

Consequences, all unverified:

- Two people spend their time deciding the same photographs while
  others go unreviewed — the throughput division in §5a silently fails.
- The second write wins. A reviewer who rejected a photograph can have
  it approved out from under them by someone who was handed the same
  photograph thirty seconds earlier, with no indication to either.
- The `.range()`-based paging shifts under concurrent decisions
  (rows leave the `status = 'pending'` filter as they are decided), so
  the two sessions skip photographs as well as duplicating them.

**This feature cannot verify any of it**, because there is no way today
for a second person to review an event's photographs. What it does is
state the test the multi-reviewer feature must pass (T4.3, written now,
runnable later):

1. Two reviewers enter one-at-a-time review within seconds of each
   other on an event with ≥50 pending photographs. Record whether they
   are handed overlapping work.
2. Both decide the same photograph, differently, within a second.
   Record the final state, and whether either reviewer is told.
3. One reviewer bulk-approves a page while the other is mid-session.
   Record whether the second reviewer's session paging skips rows.
4. Repeat with four reviewers, which is the stated number.

Pass condition: no photograph is presented as undecided work to two
reviewers at once, and no decision is replaced without the reviewer who
made it being told. That is US-29's acceptance criterion, restated as
a procedure.

### 5d. If the measurement says review cannot keep pace

Then the coupling in Feature 007 US-21 — join QR visible only while
moderation is enabled — does not survive this scale, and that is an
**amendment to Feature 007**, not a workaround to be noted in a run
book. The options, with the position this design takes on each:

| Option | What it costs | Position |
|---|---|---|
| **A.** Keep the coupling; review in batches; accept upload-to-screen latency | Nothing to build. Photographs reach the screen minutes-to-hours late | **Default.** The honest fallback if nothing is built |
| **B.** Make the grid path work at scale (§5b): select-all, larger page, thumbnails | One modest feature. Preserves "a human saw it" | **Recommended first.** Fixes three problems at once |
| **C.** Decouple the QR from moderation for events explicitly marked low-risk | A safety change under `CONSTITUTION.md` principle 1, requiring a recorded decision, on an event where anyone in the room can scan | Only with the owner's explicit recorded decision. Not a default, and not something this course should need |
| **D.** Show photographs immediately and pull bad ones afterwards | Moderation off with extra steps | **No.** This is the thing principle 1 exists to prevent |

Having 2-4 reviewers makes A survivable where it was not with one. It
does not make the question moot, and must not be recorded as having
resolved it (US-29).

## 6. The viewer multiplier: the link from the upload page (US-27)

`src/app/e/[slug]/page.tsx:93` renders "View live slideshow →" on the
guest upload page. The join QR (Feature 005) leads to that page, so the
path from *scan the QR to post a photo* to *become a continuously
fetching viewer* is **one further tap**. Every uploader is a
prospective viewer, and contributor (1) in §2b is the dominant term.

This link has **no requirement behind it anywhere in `specs/`** — a
search of all seven features finds only Feature 001 US-1's "generate a
guest upload link and a slideshow link". It was never decided, so
"leave it as it is" is not the conservative option; it is an
undocumented default.

Options, to be decided at the gate with the measured per-viewer figure
in hand:

| | Behaviour | Effect on §2b (1) | Cost |
|---|---|---|---|
| **Keep** | Unchanged | Full multiplier | None, but the multiplier stays unowned |
| **Remove** | Guests upload; the screen is the screen | Viewers reduce to people deliberately sent the slideshow URL | Loses a genuinely nice thing: people watching on their own phones |
| **Organizer setting** | Per-event toggle, default off at large events | Organizer owns the multiplier | A schema change and a settings control, for a decision most organizers cannot evaluate |
| **Warn** | Keep the link, show the organizer what viewers are costing | Nothing directly | Honest, and does nothing on its own |

**This design's recommendation is to decide between Keep and Remove at
the gate on the measured number, and not to build a setting.** A
per-event toggle is the answer that looks balanced and is worst: it
adds schema, a control, and a decision an organizer has no basis to
make, to manage a cost they cannot see. Feature 005 already declined a
per-event QR toggle for the same reason and that reasoning holds.

Note the interaction with §2c: if cached egress absorbs the viewer
term, Keep is nearly free and the question evaporates. If it does not,
Remove is worth 2-7 GB and is a one-line change. **The link decision
should be taken immediately after T2.2, because T2.2 effectively makes
it for us.**

Whichever way it goes, US-27 requires a written requirement for the
resulting behaviour, because at present there is none.

> **Re-planned 2026-11-30.** T2.2 was never run, so it has not made
> this decision for us. The decision now turns on a fact only the
> organizer has: **whether the 50-80 people watch the room's screen or
> their own phones** (§15i, Q2). On Pro the link costs nothing and Keep
> is the recommendation. On Free with the room screen as the
> slideshow, Remove is a one-line change worth 2-7 GB per billing
> period, and it is the recommendation. On Free with many phones, the
> free branch is not viable on egress without T2.2 (§2e). Decided by
> the plan decision (§11c). Per US-27, the resulting behaviour still
> needs a written requirement.
>
> **Decided 2026-11-30: Keep.** The room screen is the main slideshow,
> the plan is Pro, and the link stays for anyone who wants the
> slideshow on their phone. Rejected: Remove, whose only argument was
> free-plan egress. The requirement US-27 asks for is now written, as
> Feature 001 US-3's last criterion (tasks T5.4).

## 7. Recency at 1500 photographs, and its tension with §2 (US-28)

`Slideshow.tsx` holds every approved photograph in `photos`, ordered
oldest-first, and renders `photos[tick % photos.length]` with `tick`
starting at **0 on every page load** (`:261`). Newly approved
photographs are appended to the end (`:133-137`). At 1500 photographs
and a 5 s interval:

- **Every viewer begins at the oldest photograph in the event**, and a
  phone opened for ten minutes shows only the first 120.
- **A full pass takes 2 h 05 m.** A photograph approved during the
  closing ceremony is ~2 hours of screen time away from being shown.
- The projector restarted on day 3 spends its first two hours showing
  day 1.

Feature 001 US-5 says a newly approved photograph enters the rotation
without a refresh. That is still literally true and has stopped meaning
what it was written to mean — the gap between "in the rotation" and
"shown" was seconds at a dozen photographs and is hours at 1500. This
is precisely the failure mode `CONSTITUTION.md` warns about: an early
requirement that a later scale quietly invalidated. US-28 amends it.

**The tension that makes this a design decision rather than a bug
fix:** every client starting at index 0 is accidentally the best
possible case for the edge cache in §2c, because all 65 viewers request
the same objects in the same order. Randomizing each viewer's starting
point would fix recency and could multiply origin egress by up to the
number of distinct starting points. **Fixing US-28 naively makes US-26
worse.**

The shape that serves both, named here so the measurement can be aimed
at it and *not designed in this feature*:

> Bound the projector's working set to the most recent N approved
> photographs (N ≈ 300, a 25-minute loop), and derive every client's
> starting index from wall-clock time rather than from page load, so
> all clients stay in phase with each other.

That bounds the poll payload (§2b-i), caps distinct photographs per
client, keeps cache overlap maximal, makes recent photographs appear
within minutes, and has the pleasant side effect that a viewer's phone
shows roughly what the projector shows.

Its cost is a real cross-feature consequence that must not be smuggled
in: **Feature 004 US-15 requires the organizer's Slideshow section to
list photographs "in the same order the slideshow itself plays them".**
If the screen plays only the most recent 300 of 800, that section is
lying, and the amendment has to cover it. US-28's last criterion exists
for exactly this.

> **Re-planned 2026-11-30: two events make this smaller and later.**
> Each event holds ~750 photographs, not 1500, so a full pass is ~62
> minutes, not two hours. Session 2 starts on its own event, so its
> screen never opens on session 1's photographs (US-40). The bounded
> working set above is therefore **not built before S1** (§15f, "Can
> wait"). For S1 the substitute is operational. On day 3 the owner or a
> reviewer removes day 1's photographs from the slideshow. They stay
> approved and in the Library, and Feature 002's "remove from
> slideshow" is non-destructive. That keeps the loop to recent
> photographs, and it needs **select-all** (§5b) to be practical at a
> few hundred photographs. It goes back on the list for S2 only if
> session 1 shows the loop was still too long.

> **Amended by Feature 011 (plan item C26), 2026-12-01.** Three
> things.
>
> 1. **The rendering quoted at the top of this section is replaced.**
>    `photos[tick % photos.length]` also made every screen jump to an
>    unrelated photograph whenever one was approved or removed
>    (Feature 010 §6). Feature 011 holds the photograph on screen by
>    identity and advances from it. "Every viewer begins at the oldest
>    photograph" is unchanged: that is still W3.
> 2. **A constraint on W3's shape.** "Derive every client's starting
>    index from wall-clock time" may choose the **starting**
>    photograph. It must not choose **each frame** as an index computed
>    from the clock: `index = f(clock) mod length` is the same defect
>    with the clock in place of `tick`, and would jump on every
>    approval again. Start where the clock says, then advance by
>    identity (Feature 011 §2).
> 3. **US-28's bound is now stated** (Feature 011 US-52, provisional
>    P1): a newly approved photograph is shown when the rotation
>    reaches its place, **within one pass**, ~38 minutes at 450
>    photographs and 5 s. Day-3 curation is what keeps that pass short
>    at S1. **If K4 (select-all) slips to S2, curation becomes
>    impractical and the bound grows with the loop**, which is the main
>    argument for P1's alternative: about 90 seconds after approval,
>    whatever the loop's length (Feature 011 §3c).

> **Amended 2026-12-05, by Feature 013 (K4): how day-3 curation is
> done, and by whom.** The Library's filters could not select "day 1's
> photographs" at all, so select-all alone would not have made this
> practical. Feature 013 adds an **"Uploaded" day filter** (the
> laptop's local days). The procedure on day 3 is then: Library,
> "In slideshow: Yes", "Uploaded: <day 1>", "Select all shown", "Select
> all N matching", "Remove from slideshow", confirm. The TV cuts through
> the removals as Feature 011 §4a designs. **Putting photos back is a
> page at a time**, looking at them (Feature 013 P1), so a slip is
> undone in pages of 48. **"The owner or a reviewer" above becomes the
> owner** (Feature 013 P2, to confirm), or the owner's own devices under
> the Q3 fallback. It is rehearsed once on the dry-run event, inside D7
> (§12c).
>
> *Wording, 2026-12-11 (Feature 013 §15d):* "Remove from slideshow" has
> been "Take off TV" since 2026-12-06, and "In slideshow: Yes" has been
> "On the TV: Yes". Once Feature 013 T6.6 is built (it awaits the
> organizer's agreement), the filter reads **"Slideshow: In"**, and
> "Done" reads "Cancel selection". The procedure is unchanged.

## 8. Getting the photographs out, and the retention window (US-30)

### 8a. Bulk retrieval is now a prerequisite, not a noted gap

No bulk download exists; it has been deferred since Feature 001 §7 and
is listed in Feature 006 tasks under "Depends on / pairs with". The
retention input promotes it: **a two-week retention window is only safe
if the photographs can actually be got out first.** Deleting them
otherwise is not retention, it is loss.

~~Date: specced by E−10 weeks (2026-11-27), deployed by E−7 weeks
(2026-12-18), and exercised with real data during the dry run at E−4
weeks (2027-01-08).~~ **Re-dated 2026-11-30.** None of that happened,
and the two-event structure gives a better rehearsal than the dry run
could. Bulk retrieval is needed before the retention window closes,
not before S1. Event 1's real photographs and originals exist from
2027-02-07. So: **specced by Fri 2027-02-12, deployed by Fri 2027-02-26,
exercised end to end on event 1's real originals by Thu 2027-03-04**
(before S2, while there is still time to fix it). Both events are then
retrieved and verified by Sun 2027-03-14. The principle stands: a retrieval path first used on real photographs
after the only copy's owner has gone home is not a path, it is a hope.
Event 1 provides that first use with a month to spare.

It now has to retrieve **originals**, ~3-4.5 GB per event, as well as
display copies. A single in-browser ZIP of that size is unlikely to be
the right shape, which is the next spec's problem, not this one's. The
no-code fallback, to verify in the gap rather than assume: the
maintainer copies the event's folder out of storage with the
provider's command-line tool. *Assumption A11, §15d.*

### 8b. Bytes, not duration — the correction that matters

The organizer is "not worried about the duration of the download."
Duration is not the constraint. **Bytes are.**

| What is retrieved | Per item | 1500 items | Against 5 GB/month |
|---|---|---|---|
| Display copies (what exists today) | ~0.4 MB | **~0.6 GB** | 12% — affordable, but it lands in the event month and §2b counts it |
| Originals (if Feature 006 Archive mode ships) | ~3-5 MB | **~6 GB** | **Exceeds the entire monthly allowance on its own**, however slowly it is taken |

> **Amended 2026-12-05, T2.1 measured** (§2b's box). Display copies are
> 0.19 MB at the measured mean and 0.42 MB at the planning figure, so
> 1500 are ~0.3 GB (6%) or ~0.6 GB (13%). Point 1's "~0.4 MB" below and
> §8c's illustrative "~0.6GB" read the same way. Originals are A10's,
> not T2.1's, and are unchanged. No change.

The 6 GB figure is exactly what Feature 006 design §1a's move of
originals to Cloudflare R2 (unmetered egress) was for. So **the
bulk-download egress problem is already solved in spec and not in
code.** Today, with Feature 006 unbuilt, there are no originals at all
and any retrieval comes out of metered storage.

Two consequences for the timeline:

1. A bulk download built before Feature 006 retrieves **display
   copies** — 1600px, ~0.4 MB, not what most people mean by "the
   photos". If the course expects full-resolution photographs, Feature
   006 Phase 0 and Phase 3 must ship **before the course starts**,
   because originals that were never captured cannot be recovered
   afterwards (US-30). That is a decision to take at the gate, not in
   February, and it is gated in turn on Feature 006 T0.1 — the
   unanswered R2 billing question, which is a hard gate in that spec.
   **Superseded 2026-11-30.** The course does expect them (US-30), so
   this is no longer a decision. "Phase 0 and Phase 3" also understated
   the work. Phase 3 depends on Phase 1's schema and quality setting,
   and on Phase 4's server-side ceiling (§3a there). Neither Feature
   006 design ever specified deleting an original. And on Pro the
   design changes store entirely. §15c has the corrected dependency.
   The organizer confirmed **there is no backlog**: no photographs have
   been taken at the staff weekends, so nothing needs an original
   retrofitted, and the only constraint is that capture is live before
   S1.
2. If Archive mode does ship, 1500 originals at ~4 MB is **~6 GB
   against R2's 10 GB free tier** — one course consuming 60% of it —
   and the §3 note about not enabling Sharp still stands independently.
   **Re-sized 2026-11-30:** ~1800 uploads (rejections included, since
   the original is uploaded before anyone reviews it) at 3-5 MB is
   **5.4-9 GB**. That is 54-90% of R2's free tier if both events are
   held to R. It applies to the free branch only. On Pro the originals
   do not go to R2 at all (§15c).

### 8c. Deletion has to be possible

> **Amended by Feature 009 §0a.** Deletion is **owner-only** — a
> co-approver may not delete a photograph or its object. So nothing in
> this step can be shared out among the course's reviewers: the 63
> Library pages below are 63 pages for one person, and the
> pre-downgrade deletion in §11e / T7.3 that the bill depends on is
> that same person's job. This makes §5b's "select all matching the
> current filter" worth more than it was when three problems shared
> one fix: it is now the only thing that makes the retention step
> tractable for a single pair of hands.

Per §3(2) and §5b: deleting 1500 photographs today means 63 Library
pages at 24 each with no select-all, and deleting the event row frees
no storage at all. The run book's deletion step is therefore, in order:
retrieve and verify → delete the photographs (objects *and* rows) →
delete the event. Feature 007 T6.5 widened the storage DELETE policy to
key on the event folder, which makes in-app deletion of orphans
possible; the Storage dashboard's folder delete is the operational
fallback and should be written into the run book as such.

> **Corrected 2026-10-05.** The sentence above overstated what
> Feature 007 delivered: until
> `20261005000000_storage_select_policy_for_delete.sql` is applied,
> **in-app deletion removes no file at all** — not an orphan, not an
> ordinary photograph — because `remove()` also needs a SELECT policy
> on `storage.objects` and there was none (Feature 007 §3's
> correction box). This matters more here than anywhere else in the
> specs, because the whole deletion step exists to **free storage**,
> and a run book step that deletes 1500 rows while freeing zero bytes
> would leave the storage ceiling exactly where it was — and would do
> it silently, with the dashboard still showing ~0.6GB and the
> organizer believing the event was cleaned up. The pre-downgrade
> deletion in §11e / T7.3 depends on bytes actually going away, so
> **applying that migration is a prerequisite of the retention run
> book and of any downgrade that waits on freed storage**, not an
> optional tidy-up. Verify on one photograph before trusting the
> step on 1500 (`PROJECT.md`, "Applying `20261005000000` is a release
> gate"). The Storage dashboard's folder delete remains the
> fallback, and is the one route that was never affected.
>
> **Prerequisite met 2026-11-30**, and only partly verified. The
> migration is applied and a *single* photograph deleted through
> Manage Event took its file with it. The bulk path this run book
> actually depends on has **not** been exercised. The run book
> assumes deleting ~1500 photographs, which needs the bulk delete,
> and in practice the select-all and larger pages in §5b, none of
> which is built. Verifying one photograph satisfies "before trusting
> the step" for the mechanism, not for the volume.
>
> **Re-planned 2026-11-30.** Three changes. (1) **Two events, two
> deletions**, each in the order above. Both are due by R (~2027-03-21,
> decided, §15i Q1). (2) **Originals have to go too**, and they are most
> of the bytes. Neither Feature 006 design specified deleting one,
> which is a gap §15c hands back to that feature. Until in-app deletion
> covers originals, the per-event fallback is the dashboard folder
> delete in whichever store holds them: the private Supabase bucket on
> Pro, R2 on Free. (3) **The no-code path does not need select-all.**
> Delete the event's folder in each bucket from the dashboard (objects
> gone), then delete the event (rows cascade). That is retrieve →
> objects → rows → event, the same order as above, which keeps
> select-all out of the "Cannot run without" tier (§15f). Rehearse it
> once on the dry-run event (§12c) before relying on it for 1800
> photographs. On Pro, the downgrade waits on it (§11e).

> **Amended 2026-12-05, by Feature 013 (K4) Phase B.** An in-app
> **"Delete all matching"**, owner only, is specced for the gap, **live
> by Fri 2027-02-26** with the bulk download (W1). It reads every
> matching photo first, confirms that exact number, and deletes exactly
> those through the existing path (original, display copy, row, each
> confirmed gone), showing progress. The organizer may drop it at the
> S1 review (02-12). **The no-code path above stays the plan's
> fallback** and is what D10 rehearses; nothing in the retention step
> depends on Phase B.
>
> **Amended 2026-12-10 (Feature 013 §7, P14).** The organizer decided
> to build Phase B now. It is deployed after Feature 012 T9.4 passes,
> and the owner checks it on test data (Feature 013 T6.5).
> - **It covers the Library only.** Photos still waiting for review are
>   not included, so at R the queue must already be empty (T6b.2 empties
>   event 1's by 02-12), or what is left is decided first.
> - **It deletes only what is still matching.** The owner types the
>   count back, and each group is re-checked against the filters before
>   it is deleted.
> - **Retrieve first.** Bulk download (W1) must have run before it is
>   used at R, because originals go with the photos.
> - **The no-code path stays the fallback.** D10 now uses Phase B first
>   and the no-code path after it (§12c, D10).

### 8d. The window is an input, not a policy

Two weeks is recorded as **what one organizer wants for one course**.
It is evidence for `CONSTITUTION.md` open decision 4 (retention,
consent, deletion), not that decision being taken. Deleting
photographs of identifiable people is a policy question with consent
and expectation attached to it, and one organizer's convenience does
not settle it for the project. This feature records the input and the
operational steps; it does not write a retention policy and must not be
cited as having done so.

## 9. How to measure honestly (US-26)

### 9a. Ground truth is the provider's accounting

Client-side arithmetic is a **cross-check**, never the answer. The
reasons are specific, not pedantic: the browser's reported transfer
sizes do not include request headers or TLS overhead; a 304 may or may
not be billed as a request; and the entire §2c question — which of two
meters a byte lands on — is invisible from the client by construction.

Procedure for every transfer measurement:

1. Read both meters (egress, cached egress) and the timestamp.
2. Run exactly **one** scenario, with nothing else touching the
   project.
3. Wait for the accounting to settle before reading again. Usage
   reporting lags by hours and may aggregate daily — **plan one
   scenario per day**, which is the main reason the measurement phase
   needs three weeks rather than an afternoon.
4. Record both meter deltas, the client-side figure, and the ratio
   between them. A large divergence is itself a finding.

### 9b. Load generation must behave like browsers, not like `curl`

The §2a model stands or falls on revalidation behaviour. A script that
`GET`s image URLs in a loop has no cache and will **overstate** egress
by the number of passes; a script that fetches each URL once will
**understate** it by ignoring revalidation requests. Neither measures
the thing.

So: N headless browser contexts, each with **its own cache/profile**,
each loading the real slideshow URL and left to advance on its own.
This reproduces the actual request pattern — conditional requests,
304s, the 30 s poll, both WebSocket channels — because it *is* the
application.

Fidelity caveats, stated so they are not discovered later:

- All contexts share one source IP and one CDN point of presence. For
  this event that is arguably *realistic* — 65 phones on one venue
  wifi behind one NAT also share an IP and a POP — but it must be
  recorded as an assumption, because it is the assumption §2c's answer
  is most sensitive to.
- The test machine's connection is not venue wifi. §2's figures are
  about bytes, which do not change; §5's and US-31's are about
  latency, which does. Those run throttled (§9d).
- 65-80 headless contexts need roughly 8-16 GB of RAM. Batching is
  acceptable for transfer measurement (bytes add) and **not** for the
  concurrency measurement in §4, which needs them simultaneous.

### 9c. Where each measurement runs

| Environment | Used for | Why |
|---|---|---|
| **Disposable project** (second free project, **same region** as production) | 1500-photo seeding, 80-client load runs, the §2c meter experiment, deliberately exceeding a limit, realtime cap probing, moderation timing | Burning *this* project's allowance teaches us the answer at no risk; burning production's does not |
| **Production** | US-32 functional verification at small scale, the **owner's** sign-in test (§12b — the team-only refusal half of T6.1 belongs on the disposable project, since it costs the same 2/hour budget), the wake-from-pause rehearsal, the dry run | These are properties *of the production project* and cannot be learned elsewhere |

Two things make this non-optional rather than tidy:

- **A full-scale load run costs 3-8 GB of egress.** Run on production,
  the measurement would consume most or all of the very allowance it is
  measuring, and two runs in one month could trip the limit whose
  behaviour we do not yet know — i.e. the test could cause the outage.
- **Seeding 1500 photographs costs ~600 MB of the 1 GB bucket.** On
  production that is 60% of the project's total storage, plus orphaned
  objects afterwards. **Do not seed production.**

Check before relying on this: the free plan's limit on projects per
organization (T0.6). If a second free project is not available, the
fallback is to run the load measurements against production *once*,
early in a month with no event, accepting the allowance cost — and to
answer §11's overrun-behaviour question from documentation only, never
by experiment.

### 9d. Throttling

The venue network is the stated reason the app compresses to
1600px/0.6MB at all (`CONSTITUTION.md` principle 3; `specs/001-photo-collection-slideshow/design.md:180`). Every latency-sensitive measurement — per-slide round trips,
review step time, upload time — runs under a throttled profile as well
as an unthrottled one.

**Feature 006 T5.5 already specifies exactly this for the slideshow's
read path** (requests reaching origin per slide, bytes each, and
whether any slide visibly stalls, over several passes on a throttled
connection). This feature **references that task rather than
duplicating it**, and adds only the scale dimension: the same
observation with 80 clients in flight instead of one (T3.3). If T5.5
has not been run by the time T3.3 is reached, run T5.5 first — its
single-client baseline is what T3.3's numbers are compared against.

## 10. What cannot be tested, and the substitutes (US-25, US-29)

| Cannot be tested | Why | Substitute |
|---|---|---|
| What production does when its egress is exceeded | Doing it to production risks the outage we are preventing | Documentation or support first (T0.1); failing that, drive the **disposable** project past 5 GB and observe (T0.2) |
| Concurrent review collisions | The capability does not exist | Write the test now, run it when the multi-reviewer feature lands (§5c, T4.3) |
| The actual venue network | Not ours, and not until February | Throttled profiles (§9d) plus a dry run on real phones at or near the venue (T6.2) |
| 65 real phones, twice | Nobody has 65 phones | Headless contexts for bytes and concurrency; a handful of real phones in the dry run for everything that is about a phone |
| The sign-in email at full staff count, repeatedly | Testing it consumes the same 2/hour budget it is testing — and, per §12b, staff addresses are refused outright, so the test as originally conceived measures nothing | Test the **owner's** sign-in once, ≥2 weeks before the course, plus one non-team address to confirm the refusal (T6.1); never on course week |

## 11. The decision gate (US-24)

> **Decided 2026-11-30: Pro** (§15j). What follows is the analysis it
> was decided on.
>
> **Re-planned 2026-11-30.** §11a-§11b stand as the criteria. §11c
> records that the gate was missed and sets the new date. §11d now
> applies per event. §11e's shape changes for two sessions and for
> originals. §15 holds the two branches in full.
>
> **Most of §11a will not be completed for this course** (§15h). The
> free branch can still be taken, but only on the narrower basis set
> out in §15f's free-branch rows: the room screen as the slideshow, the
> measured baseline, T0.1, and the during-course trigger in §11d. Not
> on the measurement programme below.

### 11a. What must be complete before the call can be made

| Must be done | Task | Why it is load-bearing |
|---|---|---|
| Overrun behaviour known (bill / throttle / stop) | T0.1, fallback T0.2 | Sets the safety margin. "Stop" and "bill" imply different thresholds |
| Realtime meter semantics known (connections or channels) | T0.3 | 85/200 versus 170/200 |
| Average display-copy size measured | T2.1 | Every figure in §2 and §3 is denominated in it |
| **Which meter moves for shared objects** | **T2.2** | **Decision-dominant. A 60× swing on the largest term** |
| Per-viewer transfer measured, aggregate derived | T3.1, T3.2 | The actual quantity being decided |
| Background-query cost measured | T2.3 | 0.24-1.5 GB, currently unknown within 6× |
| Peak concurrency observed, and refusal behaviour observed | T3.4 | Decides whether the cap binds |
| Moderation rate measured, per-person requirement derived | T4.1, T4.2 | Not money-sensitive, but it is a go/no-go for the event itself |
| Peak storage computed from the measured size | T2.1 → §3 | Arithmetic, but needs the input |

*Amended 2026-12-05:* T2.1 is done, and §3 is re-computed from it
(§2b's and §3's boxes). It is the only row of this table that is.

Explicitly **not** required before the call: the concurrent-review test
(§5c — blocked on a feature that does not exist), and the dry run
(which comes after, and tests the chosen configuration).

### 11b. The criteria

Let **E₀** = projected origin egress for the event month, **E_c** =
projected cached egress, **S** = projected peak storage, **C** =
projected peak realtime units as a fraction of the cap.

**Take the paid plan if any of these holds:**

1. Overrun behaviour is *throttle / refuse / stop* **and** E₀ > 2.5 GB
   (50%). A hard ceiling gets a 2× margin, because the consequence is
   an event-ending failure and the projection is an extrapolation.
2. Overrun behaviour is *billing* **and** E₀ > 4.0 GB (80%). A bill is
   recoverable; the margin can be thinner.
3. E_c > 4.0 GB (80% of its own separate allowance).
4. S > 800 MB at peak (80% of 1 GB).
5. C > 70% of whatever the meter actually counts.
6. The mitigations needed to bring any of 1-5 under threshold cannot be
   specced, built, reviewed and **deployed** by E−7 weeks
   (2026-12-18), per the pipeline in `CLAUDE.md`.
   **Re-dated 2026-11-30:** deployed and verified by the build cutoff,
   **Wed 2027-01-20** (§15e).
7. *(Added 2026-11-30.)* The free branch's way of keeping originals
   (R2, §15c) cannot be set up, built and verified by the same cutoff.
   Or its billing terms (Feature 006 T0.1) are not accepted by the
   owner as a recorded decision.

E₀ and E_c are read **per billing period**, which under two events
means roughly per event (§2e). S is the peak across both events,
because both are held until R (decided, §15i Q1).

**Decided 2026-11-30: Pro** (§15j). The criteria above were never
evaluated against measurements, because none were taken. The owner
chose between the two branches of §15.

> **Amended 2026-12-05, T2.1 measured.** Criterion 4's input now
> exists. S, both events held to R plus B, is **431 MB at the mean and
> 941 MB at the planning figure** at the decided limits (2 × 1,100), so
> criterion 4 would not fire at the mean and would at the planning
> figure. At A3's ~900 uploads per event it is 355 or 773 MB, and fires
> at neither (§3a's box). For criteria 1-3, §2e's box gives E₀ per
> period with the room screen as 0.5-1.4 GB at the mean or 1.1-2.5 GB
> at the planning figure. That reaches criterion 1's 2.5 GB only at the
> planning figure's top, and only if T0.1's answer is "stop". The
> criteria stay unevaluated as a set: T0.1 is unanswered and Q2's "~10
> phones" is an estimate (tasks T5.2). **The decision does not move.**
> It was taken on §15j's three reasons, none of which involves s.

**Otherwise stay free**, with the monitoring regime in §11d.

Criterion 6 is the one most likely to decide this. The measurements may
well show that the free plan is reachable *with* the §5b grid work, the
§7 bounded working set and the §6 link decision — three changes, each
needing a spec, an implementation and a cold review, through a
December. **Twenty-five dollars buys all three deadlines.** That is a
legitimate thing to weigh and it is exactly the weighing principle 4
asks for.

### 11c. The date, and why it is that date

**The original date was 2026-11-20 (E−11 weeks), and it was missed.**
Its derivation counted back from a dry run on 2027-01-08 and a
mitigation deadline of 2026-12-18, with spec-implement-review-deploy
for up to three changes in between. Nothing on that path happened. No
measurement was taken, nothing was deployed between 2026-09-21 and
2026-11-30, and the gate passed silently. Per US-24 the answer then
was the paid plan, not an extension. **That rule fired on 2026-11-21
and was not acted on.** On 2026-11-30 the organizer asked to see the
plan both ways before deciding. US-24, as amended, records that as the
owner's extension and applies the same rule at the new date.

**New date: recorded no later than Fri 2026-12-11. Recommended by Fri
2026-12-04.** Derivation:

- **Originals now decide the date, and the two branches keep them in
  different stores** (§15c). Pro keeps them in a private Supabase
  bucket. Free has to use R2. Part of originals capture is the same in
  both: schema, the quality setting, upload sequencing, the attach
  function (*on Pro, replaced 2026-12-01 by a reservation made at
  submission: Feature 006 §3b*), and deletion taking the original with it. That part can be
  built from Mon 2026-12-07 without a decision. The store-specific part
  cannot.
- The free branch's store-specific part is the larger. It covers R2
  setup, the anonymous signing endpoint (which Feature 006 T3.2 gives
  its own review pass), and deletion and retrieval through route
  handlers holding R2 credentials: ~2.5 lane-weeks (*assumption A2*).
  To be live by Fri 2027-01-15 and verified by the cutoff on Wed
  2027-01-20, across the holidays (*assumption A1*), it must start
  Mon 2026-12-14. Hence a decision by **Fri 2026-12-11**. Feature 006
  T0.1, and the owner's recorded acceptance of R2's billing terms, are
  conditions of the free branch, so they are due by the same date.
- The Pro branch alone would tolerate a later decision: its
  store-specific part is ~1.5 lane-weeks and could start on Mon
  2027-01-04. But the question US-24 asks is when the free branch's
  work still fits, and that is 12-11.
- **Recommended 12-04** because §15g's slack is about a lane-week and a half on Pro and about a week per lane on Free.
  Deciding a week early gives that week back.

**After 2026-12-11, per US-24, the answer is the paid plan.** That is
no longer just the cautious policy. It is a description of what is
still buildable: after that date the free branch cannot both deliver
originals and have them tested at the dry run.

### 11d. If the free path is chosen

*Not chosen (2026-11-30, §15j). Kept as the design of the rejected
branch. The first bullet below, payment details on file, still applies
because the upgrade needs it.*

The decision must be reversible upward *during* the course, because the
projections are extrapolations from a synthetic load:

- **Payment details on file before the course regardless of the
  decision.** An upgrade is a few minutes; entering card details for
  the first time at 9pm on a Saturday while the screen is dark is not.
  This costs nothing and removes the only thing that makes a mid-course
  upgrade slow.
- **Read the usage meters every morning and evening of the course.**
  This is a named line in the run book with a named owner, not a good
  intention.
- **Pre-agreed trigger: if consumption passes 60% of any allowance by
  the midpoint of the course, upgrade immediately**, without further
  discussion. The trigger exists so that the judgement is made now,
  calmly, rather than then.
- Residual risk, stated: usage accounting lags by hours (§9a). A
  monitoring regime built on a lagging meter can be overtaken by a
  sharp spike. This is an argument for the 60% trigger being early
  rather than for monitoring more often.
- **Per event (added 2026-11-30).** "The midpoint of the course" means
  the midpoint of *each* session, Saturday evening, measured against
  that session's billing period (§2e). Read the meters on S1 and on S2,
  and once more after the display-copy retrieval, which lands in a
  period with no session to watch it. Also read **R2's storage figure**
  on S1 and S2 (free branch only, §15c): ~2.7-4.5 GB per event against
  10 GB, and the server-side ceiling refuses new originals at 85%.
- **An upgrade mid-course does not move the originals.** On the free
  branch they are in R2, and they stay there after an upgrade. The
  upgrade relieves Supabase's meters only.

### 11e. What the paid plan buys, and what it does not

**Buys:** 250 GB egress (~30-50× headroom, ending §2 as a concern);
100 GB storage (ending §3, and removing the dependency of the storage
answer on the retention step actually happening); no idle pause (closing
`CONSTITUTION.md` open decision 5 for the event months); higher realtime
caps and database backups (**both unverified — confirm at the gate,
T0.5**; the free plan's backup position in particular is unknown and a
real event's metadata sitting unbacked is its own small risk).

**Does not buy:** moderation throughput (§5 — the grid path is equally
broken on both plans); recency at 1500 photographs (§7); the existence
of bulk download (§8); **the sign-in email** (§12b — on every plan the
built-in service sends at most 2/hour *and only to project team
members*, so a second organizer cannot be given an account at any
price; the only fix is custom SMTP, `CONSTITUTION.md` open decision 6); or the unbounded background
query (§2b-i), which merely stops mattering financially while
continuing to cost a round trip per slide.

Money fixes exactly one of the five questions in §1 outright, and that
is worth saying out loud before anyone treats the upgrade as the end of
the work.

**Added 2026-11-30: originals, and the second session.** Pro also
buys **a place to keep originals without a second vendor** (§15c). On
Pro, Feature 006 §1a's own rule puts them in a private Supabase
bucket, which takes R2, the anonymous signing endpoint and Feature
006 T0.1 off the critical path. That is the largest single
simplification available to this plan, and it is why §15g finds that
only the Pro branch fits before S1 with any margin. It also buys **no
idle pause across the 26-day gap** between the sessions (§12a).

**What Pro still does not fix, restated for the course as it now is.**
Nothing below improves by paying. Each item has its own place in §15f:

- **Moderation availability.** Feature 009 has to be built, and it is
  the largest item on the plan. The owner remains the only person who
  can stop uploads, raise a limit, delete, or change settings.
- **The owner as the single point of failure for sign-in.** At most 2
  emails an hour, delivered only to team members, on every plan (§12b).
- **Originals capture still has to be built.** Pro changes where they
  go, not whether the code exists. Nor does it change what the venue
  network does to a 3-5 MB upload. Originals stay best-effort per
  photograph (US-30), so some will be missing.
- **Bulk download** does not exist, and select-all does not exist.
- **Recency** at ~750 photographs per event (§7).
- **The venue network**, and the per-slide round trip to origin
  (Feature 006 T2.4).
- **Display copies are publicly fetchable by URL**
  (`CONSTITUTION.md` decision 1).
- **Someone has to remember** event 2's setup, the wake checks before
  S2, and the deletions.
- **The deletion has to happen before the downgrade.** It is now ~6-10
  GB including originals, and it is the owner's alone (§8c, Feature 009
  §0a).

**Months, cost and shape — taken. Decided 2026-11-30** (§15j;
supersedes "upgrade 2027-01-25, ~$50"):

- **Covers:** the dry-run weekend, S1, the whole gap (no pause), S2,
  and retention until every original and display copy is deleted.
  **Upgrade on Fri 2027-01-22. The organizer fixed that date.** It was
  planned as the day before the staff weekend, which is still *assumed*
  to be 2027-01-23/24 (*assumption A12*, Q8 open). The dry run
  captures originals into the store the course will use (§12c). On Pro
  that store accepts originals at course volume only once the plan is
  in place and the budget has been raised (§15c). **If the staff
  weekend turns out to be before 01-22**, the dry run happens on the
  free plan. Its originals then fit only within a budget sized to the
  free plan's 1 GB (§15k), unless the organizer chooses to move the
  upgrade. That is their call, to be put to them when Q8 is answered.
  **Downgrade on Mon 2027-03-22**, after T7.2's deletion has brought
  storage under 1 GB.
- **The downgrade constraint, which sets the end date:** a downgrade
  is refused while storage exceeds the free limit. Originals are most
  of the ~6-10 GB, so **the bill runs until the owner has deleted
  them.** Close the originals budget (§15c) before downgrading, so the
  free plan's 1 GB can never receive one.
- **Cost:** 2027-01-22 to 2027-03-22 is 59 days, **~$49 if Pro is
  prorated by the day**, and **up to $75** if each billing period
  touched is charged in full (*assumption A6*). Confirm which on the
  billing page before the upgrade. *(The between-sessions downgrade
  considered here earlier depended on per-event retention, which Q1
  rejected. Moot.)*
- **Two things that can raise the bill.** First, any second project in
  the same organization, such as the disposable measurement project of
  §9c, may be charged its own compute once the organization is on Pro
  (*assumption A13*). Delete it before upgrading, or keep it in a
  separate organization. Second, the spend cap. Leave it **on**, so
  the plan restricts rather than bills at its own ceiling, and record
  that as the choice.

## 12. Event-day operations (US-31)

### 12a. Waking from idle

The project pauses after 1 week of inactivity and February is four
months out, so it will be asleep. Restoring is a dashboard action, but
it is not instantaneous and it is not something to discover on the
morning. Checklist, with timing:

- **E−7 days**: wake, confirm the guest page, the slideshow and
  sign-in all serve. Any API activity resets the idle clock, so a woken
  project stays awake as long as it is being used — but "is being used"
  must not be assumed.
- **E−1 day**: confirm still awake; full end-to-end pass (upload →
  approve → appears on screen) on the real event.
- **E−1 day**: event configured as it will run — `photo_limit` raised
  to ~~1800 (§3)~~ **about 1,100** *(corrected 2026-12-10: 1800 was
  retired for this course by §3a's two events, Q5 and T6.4)*,
  moderation enabled, upload window open, slideshow interval set,
  uploads not paused.
- **Morning of E**: confirm serving before anyone arrives.

#### 12a-i. Two sessions, and the 26-day gap (added 2026-11-30, US-40)

The checklist above runs **twice**: S1−7 (Fri 2027-01-29), S1−1 (Thu
02-04), the morning of S1, then S2−7 (Fri 02-26), S2−1 (Thu 03-04),
and the morning of S2. At S2−1 the "configured as it will run" line
applies to **event 2**, which is a new event: its own upload window
covering S2, its own `photo_limit` (§3a), moderation on, the quality
setting on Archive, the interval, a reviewer link with places set to
staff + 2 (Feature 009 §9), and uploads not stopped. Event 1 needs
nothing at the end of S1, because its window closes by itself (§15b).

**What keeps the project awake across the gap, by branch:**

- **Pro:** nothing is needed once the upgrade has happened (§11e). It
  can still pause **before** that, over the holidays: Sat 12-19 to Sun
  01-03 is 16 days with nobody working (*assumption A1*). The first
  action on Mon 2027-01-04 is therefore to check the dashboard and
  restore the project if paused. That comes **before** the first push
  of the year, because a migration pushed at a paused project fails its
  Migrate step while Vercel deploys the code anyway (PROJECT.md,
  "Migrations and deploy order"). *Task T6.10, owned by the organizer
  (added 2026-12-10; until then this check had no task).*
- **Free** *(not taken, 2026-11-30; kept as the rejected branch's
  design)*: two layers. They are not alternatives.
  - **Keep-alive (Comfortable).** A daily request from a scheduled job
    inside the existing deployment. This is Feature 001 §7's deferred
    "scheduled keep-alive ping", and `CONSTITUTION.md` decision 5 calls
    it the free option. Principle 5 permits it: it is a route handler,
    not a service. It rests on *assumption A7*, that any API request
    resets the idle clock. The README says "no API activity", and that
    is not verified. **It verifies itself only by surviving an idle
    week.** If it is live by Fri 12-18, the holiday stretch is that
    week, and "still active on 01-04" is the evidence. Otherwise the
    first evidence is the gap itself.
  - **Named checks (Cannot run without).** The Supabase account holder,
    named in the run book, opens the dashboard and the guest page on
    **Mon 02-15, Mon 02-22, Fri 02-26 (S2−7) and Thu 03-04 (S2−1)**. If
    the project is paused, they restore it. Restoring preserves the
    data and takes minutes, and the S−1 end-to-end pass follows. Under
    A7 each visit is itself activity. Without the keep-alive, letting
    the project pause in the gap is **acceptable**: both events'
    upload windows are closed, so the only visible effect is a dead
    link for anyone revisiting event 1's slideshow. But the restore at
    S2−7 is then mandatory, not a check. **Who has to remember:** the
    account holder, using calendar entries made on the day of the plan
    decision. The dates are not to be kept in anyone's head.

### 12b. The sign-in email, which fails silently

`specs/PROJECT.md` recorded that the magic-link email is rate-limited
to "a few per hour" and **fails silently** — the app reports "link
sent" and nothing arrives (`src/app/(site)/login/page.tsx:54`). This
section was written on the assumption that the risk was *volume*: 2-4
reviewers plus the organizer signing in on the morning of the course,
with the limit binding somewhere around 3-5 people.

> **Corrected 2026-10-05 against the provider's SMTP documentation.
> The framing above was wrong in kind, not in degree.** Two facts, both
> now in `specs/PROJECT.md`:
>
> 1. Without custom SMTP, the auth service **refuses to deliver to any
>    address that is not a member of the project's team.** A
>    co-organizer therefore **cannot receive a login link at all** —
>    not slowly, not unreliably, not at all — while the app still says
>    "link sent".
> 2. The limit is **2 messages per hour**, not "a few".
>
> So the risk is **categorical**: no second person can hold an account
> on this project as it stands, at any volume, on any plan (§11e —
> money does not buy this; only custom SMTP does). Everything below
> that reads as "test how many links arrive" is testing the wrong
> thing, and the day-before mitigation for *reviewers* was never
> available, because the reviewers could never have signed in.
>
> **What makes the course survivable is Feature 009**, whose
> co-approvers are admitted by a link and receive no email. The people
> who must get a working sign-in drop to **the owner alone**, which is
> the one case the free tier does support (the owner's address is the
> project team). The residual risk is correspondingly narrow and
> sharp: *one* person, whose single silently-undelivered link on course
> morning stops all authenticated access, with no second account
> possible as a fallback. The owner is a single point of failure for
> sign-in by construction, not by oversight.

Test (T6.1), re-scoped: confirm the **owner's** sign-in works and time
it, at least two weeks before the course; and confirm the team-only
restriction by attempting one sign-in from a non-team address and
recording what the app shows versus what arrives — once, on the
disposable project if possible, because it costs the same 2/hour
budget. Never on course week.

This does not reopen `CONSTITUTION.md` open decision 6 so much as
**re-base it** (that row is re-stated against these facts). It now
turns on one question: *does anyone other than the owner need an
account before the course?* Feature 009 is the reason the answer should
be no. If it turns out to be yes, custom SMTP is the only route, and
the dates are the decision by 2026-11-20 (Feature 008's gate, so it
does not land in December alone) and deployed and tested by E−7 weeks,
2026-12-18. The free operational mitigations that remain, and belong
in the run book regardless: the owner signs in **the day before** and
verifies the session persists; the owner's session on the device they
will actually use is confirmed at E−1 (§12a).

**Re-dated 2026-11-30.** Custom SMTP, if needed: decided with the plan
decision (by 2026-12-11), deployed and tested by the build cutoff (Wed
2027-01-20). The owner's timed sign-in test (T6.1) happens on the
**laptop that will drive the course screen**, the day before the staff
weekend (*assumed* Fri 2027-01-22). That also satisfies "at least two
weeks before S1". It is repeated the day before each session (Thu
02-04, Thu 03-04).

**If the multi-approver fallback is used** (decided 2026-11-30, §15i
Q3: the owner's account on one or two owner-controlled devices held by
named staff): each staff-held device gets the *owner's* session, and sign-in uses a
code-exchange flow, so the link is honoured only in the browser that
requested it (`src/app/auth/callback/route.ts`). Each device therefore
needs its own link, **requested on that device and opened on that
device**, and the service sends at most two an hour. For two devices
plus the owner's own, spread the sign-ins over the afternoon before.
Do not leave them to the morning.

### 12c. The dry run: the staff weekend before S1

> **Rewritten 2026-11-30.** The October version ("E−4 weeks,
> 2027-01-08 … the bulk download is run against real data") is
> superseded. Its date was derived from the placeholder E, and its
> coverage included a bulk download that will not exist until the gap
> between the sessions (§8a).

**The setup, from the organizer.** The dry run is the **in-person staff
weekend before S1**. Its date is not yet known. *Assumption A12: it is
the weekend of Sat-Sun 2027-01-23/24, the latest useful one* (below).
The organizer runs the slideshow on **a TV connected to their laptop**,
standing in for the course projector. Staff use **their own personal
devices**, not test accounts or emulators. Every staff member gets a
**printed hand-out** (T6.8) that also contains what the organizer will
announce to participants. So the dry run rehearses the announcement as
well as the app.

**Why that is the latest useful weekend.** Findings arrive by Sunday
evening. One fix cycle at the pipeline's real pace (*assumption A2*:
change, cold review, rework, push, organizer's live check, about one
working week) runs Mon 01-25 to Sun 01-31. The S1 freeze starts Mon
02-01, which leaves Thu 02-04 for the end-to-end pass on the build that
runs on Friday. A weekend ending after Sun 01-24 leaves no fix cycle,
so it is a briefing, not a dry run (US-31).

**What must be deployed and verified before it.** Everything in §15f's
"Cannot run without" tier for S1, by the **Wednesday before the
weekend** (*assumed* Wed 2027-01-20), plus the Pro upgrade on the Pro
branch (§11e). The run book (T6.4) and the hand-out (T6.8) are also
done by then. The dry run is the first and only time any of it meets
real phones, the real network and real people at once before S1.

**What it must prove, and what each proof needs live:**

| # | What the dry run proves | Needs live by the cutoff |
|---|---|---|
| D1 | **The participant path works on people's own phones over this network.** Scan the QR on the TV, upload, see "done", and see the photograph reach review. Covers a spread of phone makes and browsers, not the organizer's | Nothing new. It is today's path |
| D2 | **Originals are captured, and at what rate.** For every test upload: did an original arrive, how large is it, and what format did each phone actually hand the browser? (*Assumption A10*: an iPhone may give the page a full-resolution JPEG rather than its HEIC.) Also how long it takes after "done", and what happens when someone closes the page early. **This is US-30's capture-rate figure, and the only chance to get it before S1** | Originals capture: the store-agnostic part and the private Supabase bucket (Pro, decided, §15c). **The plan upgraded on 01-22, with the budget raised to the course figure.** If the free-plan pre-test (§15k) has run, D2 is the path's **second** production test. Otherwise it is the first (§15j, the accepted risk) |
| D3 | **Several people uploading at once** over the venue's actual network: success rate, time to "done" for the display copy, and time to the original attaching. Includes a deliberate burst (everyone uploads three photos within a minute), because that is what follows each course activity | As D1 and D2 |
| D4 | **Several people reviewing at once.** Approvers open the reviewer link on their own phones, take places and review together. **Feature 009 T6.3, the four-reviewer concurrency test, is run here**, with at least 50 pending photographs from D3. Record seconds per photograph for T4.1, so the corrected §5a figure becomes a measured one. **Added 2026-12-03 (C25, Feature 012):** while approvers decide on their phones, the laptop's Needs review grid refills by itself when they drain it, and never says "Nothing waiting on you." while photographs wait | **Feature 009 Phases 1-5**, with the anonymous sign-in setting on. **C25's Merge A** for the grid |
| D5 | **The join QR scans on a real screen at a real distance.** Each tester records the farthest distance at which their phone scanned it, their phone model, and the TV's diagonal. Feature 005 requires the code to scan "from a few steps from the screen", **not** from the back of a room. The October text here said "back of the room", and that is a stronger requirement than any spec makes. Record the distance. If the organizer wants back-of-room scanning, that is a Feature 005 amendment (a bigger card covering more of each photo), not a dry-run failure. A TV is physically smaller than the course projector, so the measured distance **understates** the course's. *Assumption A14: scan distance scales roughly with the code's physical width* | Nothing new |
| D6 | **The screen survives a weekend.** The laptop and TV run the slideshow for a sustained period. Watch for stalls or blanks between slides (Feature 006 T5.5's observation, on a real network), for photographs appearing after approval, and for the laptop sleeping, dimming or throttling a background tab. **Added 2026-12-01 (C26, Feature 011):** the TV opened from the owner's signed-in browser (Feature 011 P2); no jump when photographs are approved or removed; a photograph pulled from a phone leaves the TV at once, and a signed-out phone within ~30 s. Note how long new photographs take to come up (Feature 011 US-52). **Added 2026-12-03 (C25, Feature 012):** the owner's and approvers' phones show "On the TV now", following the TV. Note whether it showed the photograph someone pointed at, whether a photograph pulled from it left the TV, and any "The TV isn't reporting". If the owner's live check (Feature 012 T9.4, P14) was not done before, its steps run here before staff use the row | Nothing new for the stalls. Laptop power settings go in the run book. **C26** for the rest. **C25's Merge B** for the "On the TV now" row |
| D7 | **The owner's controls work under real conditions.** Stop, then Resume, from the owner's phone: does the QR vanish and return on the TV without a reload? Raise the photo limit. Delete a junk photograph and **confirm its original is gone as well** | Deletion covering originals (§15c) |
| D8 | **The owner's session holds.** The owner signed in on the laptop the day before (§12b). It is still signed in on Sunday | Nothing new |
| D9 | **The announcement works.** Staff given only the announcement text, as participants will be, can scan, upload and keep the page open long enough for the original to finish, without help. Note every point where someone asked a question | The hand-out (T6.8) |
| D10 | **Deletion of an event, by the no-code path.** After the weekend, the dry-run event is retrieved by hand if wanted, then cleared in the order §8c gives: objects in every store, then the event. This rehearses the retention step and the pre-downgrade step on a small scale. *Amended 2026-12-10 (Feature 013 P14):* if Feature 013 Phase B is live, the owner uses it first: reject what is still waiting, then delete all matching in the Library on "Any day", then check that the event's folder is empty in both buckets in the dashboard. Only then does the no-code path clear anything left and delete the event. Anything left after delete-all goes to the planner (Feature 013 §9d) | Nothing new; Phase B if live |

**Use a separate dry-run event**, configured exactly as event 1 will
be. Event 1 then starts the course empty, and the staff's test
photographs are deleted the following week (D10).
*Decided 2026-12-10 by the organizer:* event 1 is a **new** event,
created after the dry run and before the S1 freeze (Mon 2027-02-01).
The existing "Wood Badge 2027" test event, which holds test photos, is
not reused (tasks T6.11). Staff photographs are
still photographs of identifiable people (principle 2).

**If something is not ready by the cutoff:**

- **Feature 009 (approver links) not live.** D4 then runs on the
  fallback the organizer chose (decided 2026-11-30, §15i Q3): **the
  owner's account signed in on one or two owner-controlled devices
  held by named staff**. Those devices carry stop, delete and settings
  too, so they stay with trusted people. That rehearses the fallback,
  and its Feature 009 Phase 1 concurrency fixes are needed and tested
  either way. **Untested before S1 would be** the claim flow on staff
  phones, the place count, the approver's restricted view, the
  anonymous sign-in limit at one network address, and four-reviewer
  concurrency through approver sessions (Feature 009 T6.3). The
  recommendation is then to **run S1 on the fallback** and switch on
  Feature 009 for S2. An approver flow first used by real people on
  course morning is exactly what principle 3 warns against.
- **Originals capture not live.** It cannot give way (US-30: not
  retrofittable). D2's capture rate and the phone-format question go
  unmeasured. The minimum substitute before S1 is the same D2 checks
  done by staff from home, on their own phones, in the week after the
  weekend. That covers real phones but not the venue network. S1 then
  carries an unmeasured capture rate, and the organizer should be told
  so.
- **Select-all, the bounded poll, preloading.** Not in the dry run's
  proofs. Their absence changes nothing above.
  *Amended 2026-12-05 (Features 013-015):* if they are live, three
  small observations ride on sittings above, none of them a proof:
  **D7** gains the owner's rehearsal of day-3 curation on the dry-run
  event (about three minutes: one day off the TV in one action, then
  one page put back; note any stall on the laptop while the TV cuts
  through); **D4**'s seconds per photograph then include preloading,
  and iPhone users note any "Loading photo…" between decisions; and
  **D6**'s "a signed-out phone within ~30 s" goes through K5's refresh.
- **C26, the slideshow fix (Feature 011), not live** (added
  2026-12-01). The TV jumps to an unrelated photograph on every
  approval and removal, so D6 cannot tell a jump from a stall; brief
  staff to expect it. Pulling a photograph still works, because today's
  screen also moves off a photograph that leaves (Feature 011 §1e).
  S1 then runs on today's behaviour unless the fix lands in the week
  after the dry run.
- **C25, "Load more" (Feature 012), not live** (added 2026-12-03). It
  ships as two merges, and each can miss on its own.
  - **Merge A missing.** A laptop grid drained by approvers on phones
    says "Nothing waiting on you." with a non-zero count, and only a
    reload brings the next page. Brief the laptop's reviewer to reload,
    or to use "Review one at a time", which is unaffected. Feature
    009's T1.3, T1.6, T1.7 and T1.9 stay open, though their code is
    live.
  - **Merge B missing.** Phones show the newest 18 on the TV, and an
    older photograph is pulled from the laptop, as today.
    *Amended 2026-12-07 (Feature 012 §4k):* Merge B's first part (its
    Phase 5R) ships on its own, so even without the rest, the list is in
    playing order, as the organizer decided on 12-06.
  - **Neither is a safety loss.** Pulling a photograph works either
    way.

**If the staff weekend is earlier than assumed**, the cutoff moves to
its Wednesday.

> **Rewritten 2026-12-10.** The 2026-11-30 table here counted §15g's
> build lanes. It expected an earlier weekend to lose Feature 009
> Phases 3-5, the originals store and the C24-C26 fixes. **All of them
> are live now:**
> - Feature 009 Phases 3-5 on 12-05;
> - the originals store's client half on 12-01;
> - C24 on 12-02;
> - C25's Merge A on 12-03 and Merge B on 12-07;
> - C26 on 12-05;
> - K4's Phase A, K5 and K6 by 12-06.
>
> The old table is in git history. Code no longer binds an earlier
> weekend. Three things still do: **the fixed 01-22 upgrade**, **the
> organizer's live checks**, and **the run book and the hand-out**.

| Staff weekend | Cutoff | Testable | What still binds |
|---|---|---|---|
| 01-23/24 (assumed) | Wed 01-20 | All of D1-D10, on Pro from 01-22 | — |
| 01-16/17 | Wed 01-13 | All of D1-D10, but D2, D3 and D7's original half under a small budget | **The weekend falls before the fixed 01-22 upgrade.** So originals are capped by a free-sized budget (§15k: 150 MB, about 30-50 originals), unless the organizer moves the upgrade (§15i, Q8). The organizer's live checks move to 01-13: Feature 012 T9.4, Feature 009's remaining checks (T3.8's rest, T5.4, T6.1, T6.2, T6.4), K1 (T1.3-T1.6) and T6.9. So do the run book (T6.4) and the hand-out (T6.8). A fix cycle still remains before the freeze |
| 01-09/10 | Wed 01-06 | As for 01-16/17 | As above, but due 01-06, two working days after the holidays (A1). In practice the checks, the run book and the hand-out would have to be finished in December |
| December | — | The app as it is live today | As above, all before the weekend. Fixes would fall in the holidays (A1). It would rehearse the app, the room and the announcement, but not the course's configuration on Pro |

In every row, **Feature 012 T9.4's step 4 must have passed by the dry
run's start**, or the "On the TV now" row's phone half is reverted
(Feature 012 §9, "Never cut"; D6).

**What the dry run cannot prove** (stated so it is not assumed): load
at 50-80 viewers and ~750 photographs (§15h); the course venue's
projector, room and network, if they differ from the staff weekend's;
the bulk download (built in the gap, rehearsed on event 1, §8a); and
everything about S2 (event 2's setup, the gap). S1 is the rehearsal
for S2, so §15f schedules the S1 review in the week after S1.

## 13. Amendments and dependencies this feature creates

Per `CONSTITUTION.md`: a feature that changes an earlier feature's
behaviour must amend that earlier spec. The following are **identified
here and must be carried out by whichever feature implements the
change** — this feature writes no code and therefore does not yet
invalidate anything by itself.

| Earlier spec | What this feature puts in question | Trigger |
|---|---|---|
| **Feature 001 US-5** ("enters the rotation without a refresh") | True in letter, false in effect at 1500 photographs (§7) | Amended by US-28 here; must be amended again by whatever implements the bounded working set |
| **Feature 004 US-15** ("in the same order the slideshow itself plays them") | False if the screen plays a bounded recent subset (§7) | The §7 change |
| **Feature 004 design §5** (thumbnails deferred "until there's a real event to measure against") | This is that event; §2b(4) and §5b are the measurement | T4.1, T2.4 |
| **Feature 004 design §4** (review session snapshot) | Unsafe with concurrent reviewers (§5c) | **Done:** amended by Feature 009 design §7 (fixed batch, live remaining count, keyset paging); test handed to Feature 009 T6.3 |
| **Feature 005 US-17 / Feature 007 US-21** (QR gated on moderation) | May not survive 1500 photographs (§5d) | Only if T4.1/T4.2 show review cannot keep pace |
| **Feature 006 T0.4** (confirm the egress allowance) | Partially answered: the allowance is 5 GB, not 2 GB; cached egress exists and is metered separately (§0) | Done here; the 304-billing and cached-egress-accounting halves remain, and T2.2 answers them |
| **Feature 006 §1a / tasks preamble** (reasoning quoted against "a 2 GB monthly allowance") | The premise figure is wrong; the conclusion (originals to R2) is **unchanged and strengthened** — 6 GB against 5 GB is still an impossible download (§8b) | Noted in §0; the reasoning does not need redoing |
| **`specs/PROJECT.md` free-tier table** | Superseded figures | Updated by this feature |
| **`CONSTITUTION.md` open decision 4** (retention) | Receives an input, is not resolved (§8d) | — |
| **`CONSTITUTION.md` open decision 5** (idle pause) | Resolved for the event months *if* the paid plan is taken (§11e) | The gate |
| **`CONSTITUTION.md` open decision 6** (custom SMTP) | **Re-based, not reopened** (§12b, corrected 2026-10-05): the default service is team-only, so this is no longer a rate-limit question but "does anyone but the owner need an account". Feature 009 is designed so the answer is no | Decided by 2026-11-20 if the answer is yes; deployed by E−7. **Re-dated 2026-11-30:** with the plan decision, by 2026-12-11; deployed by 2027-01-20 |

**Amendments made by the 2026-11-30 re-plan**, all carried out in this
change rather than noted for later:

| Spec | What changed |
|---|---|
| **Feature 006 §1a, §5, tasks; requirements US-20** | Originals are required for this course. §1a's rule is re-applied: on Pro they live in a private Supabase bucket. R2 remains the only free-plan route. The old "if R2 bills silently, cut Archive" fallback is replaced. Deleting an original was never specified, and is now a task (§15c) |
| **Feature 006 §1a row above** ("the conclusion is unchanged and strengthened") | True on the free plan. On Pro the same rule gives the opposite answer (§15c) |
| **Feature 009 requirements, Problem 1, and the intro** | "3 h 20 m a day" was the whole course's total, not one day's (§5a correction). The case now rests on availability and norms |
| **Feature 009 design §13 and line 10; tasks header, T0.1, T6.3** | Dates re-derived. "E confirmed" corrected to "month confirmed". Migrations now ship on push. The anonymous sign-in setting must not be switched on before the `is_anonymous` guard is live |
| **`CONSTITUTION.md` rows 3, 5, 6, 6a, 7** | Row 3's "not tractable" claim corrected. Row 5 points to §12a-i. Row 6's dates re-derived. Row 6a's retention restated against two events. Row 7 rewritten as a two-branch decision with the new deadline |
| **`specs/PROJECT.md`** | The Stack row for originals, the "rule" paragraph, and the Pro row now point to the two-branch decision |

**New dependencies with dates, none built here.** Superseded by
§15f, which holds every item with its tier and date per branch. The
October list (bulk download at E−10/E−7/E−4; Feature 009 by
2026-11-27; Feature 006 "only if" originals are wanted) is kept in git
history, not here. Every one of those dates passed with nothing
built.

## 14. Deliberately not designed here

The bounded slideshow working set (§7), the grid-scale moderation work
(§5b), the link decision's implementation (§6), bulk download (§8),
multi-reviewer (§5c), and the realtime channel merge (§4). Each is
named with enough precision to be specced quickly if the gate calls for
it, and none is designed now — designing mitigations before the
measurement would be assuming the answer this feature exists to find,
which is the specific failure the brief asks to avoid.

**Amended 2026-11-30.** Two of those now have to be specced, because
§15f gives them dates: bulk download (between the sessions) and the
§5b select-all work (before S1 on Pro, S2 on Free). The bounded
working set and the channel merge stay undesigned (§15f, "Can wait"
and conditional). Originals capture is Feature 006's (§15c).

## 15. The plan, re-made 2026-11-30 (US-24, US-30, US-31, US-40)

This section is the plan. Everything above it is the analysis it rests
on, and it points there instead of repeating it. It is written in two
branches, **Pro** (Supabase Pro for the course months) and **Free**,
because the organizer asked to see both before deciding (§11c).

> **Decided 2026-11-30: Pro, upgrading Fri 2027-01-22** (§15j). The
> organizer also answered Q1-Q7 the same day (§15i). Only Q8, the
> staff weekend's date, is still open. **The Free branch was not
> taken.** Its rows, tags and tasks are kept as the record of the
> rejected alternative, and none of them is to be done for this
> course. §15k adds one mitigation the decision made worth having.

### 15a. What changed since October

| | Then | Now (2026-11-30) |
|---|---|---|
| Shape of the course | One three-day event, E = 2027-02-05 (a placeholder treated as confirmed) | **Two sessions**, S1 and S2, 26 days apart. Retention to R ≈ 2027-03-21 |
| Events in the app | One | **Two, one per weekend.** Decided by the organizer (§15b) |
| Originals | "Decide at the gate" (T5.5) | **Required.** The course director asked (§15c). No existing photographs need them, so there is nothing to retrofit |
| Decision gate | 2026-11-20 | Missed with nothing measured. New date in §11c. **Decided 2026-11-30: Pro, from 2027-01-22** (§15j) |
| Deploying | Migrations by hand. Nothing reached production 2026-09-21 → 11-30 | A push to `main` deploys code **and** applies migrations, verified 2026-11-30 (PROJECT.md) |
| Photo deletion | Silently left files behind | Works, verified for one photograph. Bulk unexercised (§8c) |
| Measurements | Planned (Phases 0-4) | **None taken.** Most will not be (§15h) |
| One-reviewer workload | "3 h 20 m a day" | Wrong. 12-33 min a day per session (§5a). Availability, not volume, is the problem |
| Built since | — | Nothing on this plan's list. Feature 009, select-all, bulk download, originals and the bounded poll are all unbuilt |

### 15b. Decided: two events, one per weekend (US-40)

**The organizer's decision and reasoning, 2026-11-30:** two events, one
per session. It is *"only slightly more work to manage, and it gives me
the headroom to handle the photo cap."* Each event has its own upload
window, photo limit, slideshow, review queue and reviewer link.

**Rejected: one event spanning both sessions.** What it would have
kept: one guest link and QR for the whole course, session 1's
photographs on session 2's screen, and one reviewer link. Why it lost:

- **One upload window per event** (`src/lib/uploadWindow.ts`, a single
  start and end). Closing uploads across the gap would have meant
  editing the window or pressing Stop at the end of S1, then undoing
  it a month later. US-40 is written against exactly that.
- **Session 2's screen would open on session 1.** The slideshow plays
  oldest-first from index 0 (§7). At ~1500 photographs a pass is about
  two hours, so S2's room would watch S1 until mid-morning.
- **One photo limit shared by both sessions.** A busy S1 could use up
  S2's share. This is the organizer's "headroom" point.
- **S1's unreviewed leftovers at the front of S2's queue**, because
  review is oldest-first too.

**What two events cost**, so it is not discovered later: a second guest
link and QR (anything printed for S1 must not be reused at S2); a
second reviewer link, which staff claim again at S2 (one tap each,
places staff + 2); two retrievals and two deletions; and no S1
photographs on S2's screen.

**How the upload window and Stop/Resume work across the gap:**

- **Each event's window is its session, closing at noon on the Monday
  after it**: Mon 2027-02-08 12:00 and Mon 2027-03-08 12:00 (decided,
  Q7). Event 1's window closes on its own after S1.
  Event 2's opens on its own at S2. **Nothing has to be pressed at the
  end of S1, and nothing has to be undone at S2.**
- **Stop/Resume is the emergency brake only**, and owner-only (Feature
  009 §0a). A Stop pressed during S1 is on event 1's row and cannot
  affect event 2. A new event starts with uploads not stopped. The S2−1
  check still confirms it.
- **The screen's URL changes.** At S2−1 the course laptop opens *event
  2's* slideshow. The QR on it then points at event 2's guest page by
  itself, because it is the event's own URL (Feature 005 §1).
- **Event 1's reviewer link**: withdraw it ("Stop sharing", Feature 009
  §9) once event 1's queue is empty, so no stray reviewer access sits
  open through the gap.

**Retention: decided 2026-11-30, two weeks after the course, for both
events (R ≈ 2027-03-21)** (Q1). The organizer's earlier words, "you
have two weeks after the event to download", could have meant two
weeks after each event. Event 1 would then have been retrieved and
cleared around 2027-02-21. **Rejected:** on Pro, peak storage does not
bind, so clearing event 1 early buys nothing. And it would have pulled
the bulk download's deadline into the weeks S1's fixes need.

### 15c. Decided: originals are required (US-30)

The course director asked for full-resolution originals, and the
organizer wants to meet that. It is a goal, not an option, so Feature
006's Archive mode (or its equivalent) must be live for **both events
from S1's first upload**. Originals are ~3-5 MB each (*assumption A10*)
and are uploaded for every photograph, rejected ones included:
**~2.7-4.5 GB per event, ~5.4-9 GB for the course** if both events are
held to R.

**(a) The free plan cannot keep them in its own storage, under any
arrangement.** Its 1 GB bucket is already the binding limit for
display copies alone (§3). Per-event retention does not change that:
one event's originals (~2.7-4.5 GB) are roughly three to four and a half times the whole bucket. **On the free
branch, originals go to Cloudflare R2 or they do not exist.** That
branch inherits Feature 006's whole R2 design and its unresolved
billing gate (T0.1).
*Amended 2026-12-05, T2.1 measured:* "already the binding limit for
display copies alone" holds at the planning figure (both events at
their limits are 941 MB, over §11b's 800 MB margin) but not at the
measured mean (431 MB; §3a's box). The conclusion does not depend on
it: one event's originals alone are several times the whole bucket.

**(b) On Pro, Feature 006 §1a's own rule brings them back into
Supabase. This was checked rather than adopted for convenience.**

- *The rule:* "image bytes live in the same store as the rule that
  decides who may read them, unless egress makes that impossible."
  Authorization is the default pull. Originals were the exception for
  **one** reason: a bulk download against a 5 GB monthly allowance
  (1.2 GB per event when written; ~3-4.5 GB per event here). §1a
  added that capacity "agrees but does not decide". On Pro, 250 GB
  egress makes even a 9 GB retrieval ~4% of a month, and 100 GB of
  storage makes 9 GB of originals ~9%. **The exception's reason is
  gone, so the rule returns originals to the store holding their
  access rule.** §1a's paragraph that "the authorization half is
  satisfied cheaply" explained why the exception was *affordable*. It
  was never a reason *for* R2.
- *Privacy does not favour R2.* R2's point in §6 was that there is no
  public URL for an original. A **private** Supabase bucket has none
  either: reads go through signed or authenticated requests, under an
  RLS SELECT policy. It is arguably better, because the owner-only read
  predicate then lives in RLS instead of being restated in a route
  handler, which is the rule's whole argument. Two conditions follow.
  The bucket must be created private, and its migration must assert
  that, because R2's private-by-default protects against exactly this
  one mistake and Supabase does not. And the read predicate must be an
  **identity match on the owner**, as in `20261005000000`, **not**
  `can_moderate_event()`. Co-approvers review display copies and have
  no reason to fetch originals (Feature 009 §0a; PROJECT.md, Access
  control rule 2).
- *Blast radius favours R2, but only off Pro.* §1a's reason 2 was about
  putting display copies on a second vendor. For originals, the risk
  of sharing one store is **sharing one quota**. On Pro, 9 GB against
  100 GB cannot exhaust it. On the free plan, originals in Supabase
  would fill the 1 GB that every event's display copies depend on,
  which Feature 006 §5 names as the failure that breaks an event. So
  **this arrangement is safe only while the project is on a paid
  plan**, and it must **fail closed** otherwise: original uploads are
  refused unless an operator-set originals budget is open. The budget
  defaults to closed, is opened at the upgrade (§11e) and is closed
  before the downgrade.
- **Conclusion: on Pro, originals belong in a private Supabase bucket.
  It follows from §1a, it is not a convenience reading, and it takes
  R2, the second vendor, the anonymous signing endpoint (Feature 006
  §3a) and T0.1 off the critical path.** The guest's write can be
  gated by an RLS INSERT policy on that bucket, the same shape as
  display copies'. Its conditions: the event exists, its quality is
  Archive, its window is open, it is not paused, and the bytes
  already stored are under the **byte** budget (§15k). It also gets a
  per-object size limit at the bucket. No route
  handler is needed (principle 5). It inherits Feature 007's residual
  byte-level risk: objects written without rows inside an open window.
  That is bounded per object and by the budget. Feature 006 §1a is
  amended to record all of this.
  *Amended 2026-12-01 (Feature 006 §3b):* it no longer inherits that
  risk. The INSERT policy also requires a reservation, which only a
  photo submission creates, so every original has a `photos` row,
  counted by the photo limit. Overshoot is still set by uploads in
  flight; see the bound in Feature 006 §3b, "The budget", and T6.9.
- *What it does not settle:* the R2 design stays the **only** way to
  keep originals on the free plan. For future events after the
  downgrade it is deferred, not deleted, and T0.1 still gates it.

**(c) Feature 006's fallback is replaced.** It said that if R2 bills
silently, Archive mode is cut, and originals are not put in Supabase.
For this course, both halves are void. Cutting is ruled out by the
director's requirement. "Not in Supabase" was argued from free-plan
premises (1 GB, then 2 GB egress) that do not hold on Pro. The
replacement:

- **Pro:** the private Supabase bucket. It is the primary design here,
  not a fallback.
- **Free:** R2. *Assumption A9: R2 needs a payment method on file and
  bills, rather than refuses, past 10 GB. T0.1 confirms or refutes it.*
  If so, the owner records a principle-4 decision accepting that,
  bounded by Feature 006 §5's server-side ceiling set at ~8.5 GB so the
  app refuses new originals before a bill can start, with Cloudflare
  billing alerts on. The cost of hitting that ceiling: photographs
  uploaded after it get no original. With both events held to R and
  originals at 5 MB, that is plausible late in S2 (Q1, Q5). **If the
  owner will not accept R2's terms, the free branch cannot deliver
  originals and the answer is Pro** (§11b criterion 7).

**(d) What "originals capture" actually requires.** It is more than
Feature 008 said in October ("Feature 006 Phases 0 and 3"):

- **Store-agnostic, both branches:** Feature 006 Phase 1 (schema and
  quality setting); upload sequencing, with the display copy first and
  then `submit_photo()` and then the original (§3 there; US-19); the
  attach function with its three guards (*on Pro, replaced 2026-12-01:
  the submission reserves the original's name, and the upload is the
  attach, Feature 006 §3b*); Archive's display copy staying
  1600 px; no screen ever loading an original (T3.5 there).
- **A gap in both of Feature 006's designs: deleting a photograph has
  to delete its original.** Neither design ever said so (Feature 006
  predates the 2026-10-05 deletion fix). Feature 001 US-4 requires
  deletion to remove "its file", and principle 2 does not care which
  copy is left behind. The present confirm-gone check probes the
  *public* endpoint, which cannot see into a private bucket or R2. So
  this needs the **authenticated existence check** that Feature 006 §6
  already requires for the display-copy flip. Build it once, here. The
  flip reuses it later.
- **Store-specific, Pro:** the private bucket, its policies, the
  budget.
- **Store-specific, Free:** Feature 006 Phase 0 (gated on T0.1), the
  signing endpoint (T3.2, with its own review pass), the ceiling
  (T4.3), and route handlers holding R2 credentials for deletion and
  retrieval.
- **Nothing to backfill.** The organizer confirmed no photographs have
  been taken at the staff weekends. Everything uploaded before capture
  is live would be display-size forever, but there is nothing.
- **Best-effort per photograph** (US-30, Feature 006 US-19). Some will
  be missing, and the dry run measures how many (§12c, D2).

**(e) What this does to the plan decision.** Originals do not make Pro
strictly required, because R2 delivers them. But they make Pro **the
only branch whose work fits before S1 with margin** (§15g). On the free
branch, T0.1 becomes urgent, the owner must open a Cloudflare account
with a card, and the largest single build item gains an anonymous-facing
endpoint and a second vendor. §11c's date is set by this.
**Decided 2026-11-30: Pro** (§15j). For this course, originals go to
the private Supabase bucket. R2, the signing endpoint and T0.1 are not
built.

### 15d. Planning assumptions

Each is labelled where it is used. Each says what changes if it is
wrong. **Ask before turning any of these into a fact.**

| | Assumption | Used in | If wrong |
|---|---|---|---|
| A1 | No project work and no organizer verification Sat 2026-12-19 to Sun 2027-01-03 | §11c, §15e, §15g | If work continues, every January date loosens by up to two weeks |
| A2 | A small change takes ~1 working week from approved spec to organizer-verified live. Not typing time: the implementer, cold reviewer, rework (today's one fix took two review rounds), push, and the organizer's live check. At most two changes in flight. Feature 009 Phases 1-5 ≈ 4 lane-weeks | §11c, §12c, §15g | The most consequential one. If changes take two weeks, §15g's Pro slack disappears and the free branch does not fit |
| A3 | ~750 photographs per event ("1500+" split evenly) | §2e, §3a, §5a | An uneven split moves the per-event limits (§3a), not the plan |
| A4 | ~~Display copy ≈ 0.4 MB (measured range 0.3-0.46)~~ **Measured 2026-12-05 (T2.1): mean 0.19 MB, p90 0.42 MB, never above 0.63 MB.** What is still assumed: that fresh camera photographs look like the sample's upper part, not its mean, so the tables plan on 0.42 MB (§2b's box) | §2, §3 | ~~Measured from the live bucket by T2.1~~ If they match the mean, every byte figure roughly halves. Re-measured on the pre-test's photographs (T6.9 step 3) and on S1's (T6b.1) |
| A5 | 20% of uploads rejected | §3, §15c | Rejected photographs still hold storage and an original |
| A6 | Pro is prorated by the day | §11e | Up to $75 instead of ~$49 |
| A7 | Any API request resets the free plan's idle clock, and the hosting plan allows a daily scheduled job | §12a-i | The keep-alive does nothing. The named checks remain |
| A8 | Each session falls in a different billing period (§2e) | §2e, §11d | Two sessions on one period's allowance. Read the dates (T0.7) |
| A9 | R2 requires a payment method, and bills rather than refuses past 10 GB | §15c | If it refuses instead, the free branch's R2 decision is simpler |
| A10 | Originals average 3-5 MB. Phones hand the browser a full-resolution file (an iPhone may give a JPEG conversion of its HEIC) | §3a, §8b, §15c | Measured at the dry run (D2) |
| A11 | The provider's command-line tool can copy an event's storage folder to disk | §8a | The no-code retrieval fallback does not exist |
| A12 | The staff weekend used as the dry run is Sat-Sun 2027-01-23/24, the latest useful one. The organizer is being asked for its real date | §11e, §12c, §15e | Earlier means less is testable (§12c table). Later means it is not a dry run (US-31) |
| A13 | A second project in a Pro organization is billed its own compute | §11e | Lower bill if wrong |
| A14 | QR scan distance scales roughly with the code's physical width | §12c, D5 | The TV result is less informative about the projector |
| A15 | The free plan's cap on a single upload is well above a phone original (believed 50 MB) | §15k | The bucket's per-object limit must sit under it |
| A16 | A storage INSERT policy cannot see the size of the object being written, so the budget check compares bytes **already stored** | §15k; Feature 006 T3P.3 | If it can see the size, the budget becomes exact and A16's overshoot bound disappears. *2026-12-01 (Feature 006 §3c), from open-source storage-api, unverified on hosted:* a direct upload is checked again when it completes, and that check may see the real size. A signed upload URL is checked only when minted, and lands up to 2 hours later unchecked. **Not relied on for the course.** T6.9 step 6b observes the re-check, and step 6a the signed URL |

*Removed 2026-11-30, because the organizer's answers resolved it:*
**A-ret** (both events held until R) is now a decision (Q1), not an
assumption.

### 15e. Calendar

*Re-issued 2026-11-30 after the decisions (§15i, §15j). Pro only. The
free branch's rows (T0.1 and R2 by 12-11, keep-alive, meters, gap wake
checks) are gone with the branch. The one remaining assumption is the
staff weekend's date (A12, Q8).*

| Date | What |
|---|---|
| Mon 2026-11-30 | **Decided:** Pro from 01-22. Q1-Q7 answered (§15i) |
| Tue 2026-12-01 | **C26 specced** (Feature 011, the slideshow's jumps), at the organizer's request the same day |
| Thu 2026-12-03 | **C25 specced** (Feature 012), after the organizer's two decisions that day: "top up when it empties" and "show what's on the TV now". Its seven questions (Feature 012 §8) go to the organizer with it. *Added 2026-12-03* |
| Fri 2026-12-04 | Select-all spec, Feature 006's store amendment detailed, small specs (poll, preload). **Feature 011's P1-P3 answered (C26)** *Done early: answered 2026-12-01*. *K4-K6 specced a day late, 2026-12-05, as Features 013, 014 and 015. Feature 013's two questions (P1, P2) go to the organizer by 12-11* |
| Fri 2026-12-11 | Feature 009 Phase 1 live. Payment details on file. **Storage baseline B and orphan cleanup** (now a prerequisite of §15k). *Done 2026-12-05: B = 13.3 MB, no orphans (T2.1).* **Feature 012's answers (its T0.1) at the latest** |
| Fri 2026-12-18 | Feature 009 Phase 2 live, then anonymous sign-ins on (after the guard). Originals' store-agnostic part live (target). **Both design reviews specced: the phone layout, then "Load more" (C24, C25)**. *Done early (2026-12-03): C24 specced 11-30 and live 12-02; C25 specced 12-03. C25's Merge A can be built in December if a lane frees*. *Added 2026-12-10, a planner's recommendation (the organizer schedules it):* **Feature 006 T3P.23's corrected block, then the originals pre-test (T6.9), by this date.** See the T6.9 row below |
| 12-19 → 01-03 | Holidays (*A1*) |
| Mon 2027-01-04 | Check the project is awake, and restore it if not, **before** the first push (§12a-i). *Task T6.10, the organizer's (added 2026-12-10)* |
| from the originals store going live (target ≤ Fri 01-15) | **Free-plan originals pre-test with a small budget** (§15k, T6.9). *Amended 2026-12-10 (planner's recommendation; the organizer schedules it):* the store has been live since 12-01/12-02, and every other precondition has held since 12-05 (T2.1's baseline). The one left is Feature 006 T3P.23's **corrected** block. **Recommended: run that block, then this pre-test, by Fri 2026-12-18**, so that early January can fix what it finds. The window still closes Wed 01-20 |
| Fri 2027-01-08 | **Capacity checkpoint** (§15g, decided 2026-12-01). If the build is behind, the cut order is put to the organizer, not applied: K6, then K5, then K4. **Added 2026-12-03 (Feature 012 §9):** plus one question. Is the "On the TV now" row (C25's Merge B) worth more than select-all (K4)? *Withdrawn 2026-12-07 (Feature 012 §9's box):* K4's Phase A, K5 and K6 went live on 12-05/12-06, so the row displaces nothing, and the cut order has nothing left to cut in January |
| Mon 2027-01-11 | If Feature 011 (C26) is not merged by today, C25's TV reporter is built on today's slideshow and C26 rebases (Feature 012 §4i). *Added 2026-12-03.* *Moot 2026-12-07: C26 went live on 12-05* |
| Fri 2027-01-15 | Feature 009 Phases 3-5, the originals store, Comfortable items live (target). **The design reviews' fixes live (C24, C25). The slideshow fix live (C26)**, built 01-04 to 01-15 and started by 01-08. Hand-out content fixed. *Amended 2026-12-03:* C26 should start on 01-04 rather than by 01-08, because C25's TV half follows it. C25's owner check runs in the same sitting as C26's (Feature 012 T9.4, Feature 011 T4.3). *Amended 2026-12-07:* C26 was live on 12-05 and its check ran alone on 12-06. C25's Merge B, about 2 lane-days, is recommended live by 12-18, with its own ten-minute check (Feature 012 §9's box) |
| Wed 2027-01-20 | **Build cutoff**: every S1 "Cannot run without" item verified live. Pre-test photographs deleted and the **budget closed** again. Run book and hand-out final |
| Fri 2027-01-22 | **Pro upgrade** (decided date). Budget raised to the course figure. Owner's timed sign-in on the course laptop |
| Sat-Sun 01-23/24 | **Dry run: the staff weekend** (*A12*, Q8 open). §12c. C24, C25 and C26 must be live before it. **If Q8 puts it earlier**: before 01-15, the C24/C25/C26 fixes move ahead of Phases 3-5 and the originals store; before 12-18, the reviews themselves do too, and the timing goes back to the organizer. *Moot 2026-12-10: all of those are live. What an earlier date still moves is in §12c's rewritten table* |
| Sun 2027-01-31 | Dry-run fixes verified live |
| Mon 2027-02-01 | **S1 freeze** |
| Fri 01-29, Thu 02-04, Fri 02-05 a.m. | S1−7 serving check; S1−1 configuration, owner sign-in, end-to-end pass; morning check |
| **Fri-Sun 02-05 → 02-07** | **S1** (event 1). Day-3 recency curation (§7) |
| Mon 2027-02-08 12:00 | Event 1's uploads close on their own (Q7) |
| Fri 2027-02-12 | S1 review written. Capture rate recorded. Bulk download specced. Event 1's queue empty, its reviewer link withdrawn |
| Fri 2027-02-26 | S1 fixes and the gap items live (bulk download; anything that slipped). S2−7 check. Event 2 created |
| Mon 2027-03-01 | **S2 freeze** |
| Thu 2027-03-04 | Bulk download exercised on event 1's real originals. S2−1: event 2 configured, its reviewer link made, laptop on event 2's slideshow, owner sign-in, end-to-end pass |
| **Fri-Sun 03-05 → 03-07** | **S2** (event 2) |
| Mon 2027-03-08 12:00 | Event 2's uploads close on their own (Q7) |
| Sun 2027-03-14 | Both events retrieved and verified on the organizer's storage |
| Sun 2027-03-21 | **R**: everything deleted, originals included, in §8c's order |
| Mon 2027-03-22 | Storage under 1 GB confirmed, originals budget closed, **downgrade** |

### 15f. The tiers, by branch

> **Decided 2026-11-30: Pro.** The **Free** column below is the
> rejected branch, kept as the record of what it would have cost.
> Nothing marked Free-only is done for this course.

**Cannot run without.** The course fails or degrades badly without it.

| # | Item | Pro | Free | Live / done by | Specced in |
|---|---|---|---|---|---|
| C1 | Organizer answers to §15i | ✓ | ✓ | **Done 2026-11-30**, except Q8 (the staff weekend's date) | §15i |
| C2 | Plan decision recorded | ✓ | ✓ | **Done 2026-11-30: Pro** | §15j; `CONSTITUTION.md` row 7 |
| C3 | Payment details on the Supabase organization | ✓ to upgrade | ✓ to upgrade mid-course | 12-11 | §11d |
| C4 | Feature 009 Phase 1: concurrency fixes. Needed by **any** multi-reviewer arrangement, the fallback included | ✓ | ✓ | live 12-11 | F009 tasks Phase 1 |
| C5 | Feature 009 Phase 2 migration, **then** the anonymous sign-in setting, never before its `is_anonymous` guard is live | ✓ | ✓ | live 12-18 | F009 Phases 0, 2 |
| C6 | Feature 009 Phases 3-5 and their verification | ✓ | ✓ | target 01-15, cutoff 01-20. **Missed → S1 runs on the decided fallback (Q3: the owner's account on one or two owner-controlled devices held by named staff); Feature 009 live for S2 by 02-26** | F009 Phases 3-6 |
| C7 | Originals capture, store-agnostic part, **including deletion of originals** | ✓ | ✓ | target 12-18, cutoff 01-20. **Cannot slip: not retrofittable** | F006 Phases 1, 3 (as amended) |
| C8 | Originals store: private Supabase bucket, owner-only read, gated write, fail-closed **byte** budget. "Verified" before 01-20 means the §15k pre-test. Without it, only the refusal half can be verified (§15k) | ✓ | — | target 01-15, cutoff 01-20 | F006 Phase 3P (new) |
| C8F | Originals store: R2. T0.1 answered and R2's terms accepted as a recorded decision by 12-11; Phase 0; signing endpoint; ceiling; deletion and retrieval routes | — | ✓ | target 01-15, cutoff 01-20 | F006 Phases 0, 3, T4.3 |
| C9 | Storage baseline (B, s) and orphan cleanup | Comfortable, but **a prerequisite of K0** | ✓ sets the limits | 12-11. **Done 2026-12-05:** B 13.3 MB, no orphans; s 0.19 MB mean, 0.42 MB p90 | §3a, T2.1 |
| C10 | T0.1: what Supabase does at an exceeded allowance, from documentation | — | ✓ | 12-11 | T0.1 |
| C11 | Viewer exposure settled: Q2 says the room screen, and the guest-page link is removed (one line), **or** T2.2 is measured and favourable | — | ✓ | decided 12-11, live 01-15 | §6, §2e |
| C12 | Monitoring regime per session, R2's storage included | — | ✓ | run book 01-20 | §11d |
| C13 | Named wake checks | 01-04 only | 01-04, 02-15, 02-22, 02-26, 03-04 | as listed | §12a-i |
| C14 | Run book (T6.4), covering two events, originals, the gap and the downgrade | ✓ | ✓ | 01-20 | T6.4 |
| C15 | **Staff hand-out** (T6.8) | ✓ | ✓ | content fixed 01-15, final 01-20 (*A12*) | T6.8, §12c |
| C16 | Pro upgrade, then the originals budget raised to the course figure | ✓ | — | **Fri 01-22 (decided)** | §11e, §15j |
| C17 | Owner's timed sign-in on the course laptop (T6.1) | ✓ | ✓ | 01-22, then each S−1 | §12b |
| C18 | **Dry run** at the staff weekend | ✓ | ✓ | must end by **Sun 01-24** | §12c, US-31 |
| C19 | Dry-run fixes live, then the S1 freeze | ✓ | ✓ | 01-31 / freeze 02-01 | T6.3 |
| C20 | Event 1 configured. S1−7, S1−1 and morning checks | ✓ | ✓ | 01-29, 02-04, 02-05 | §12a |
| C21 | S1 review, then S1 fixes, then the S2 freeze | ✓ | ✓ | 02-12 / 02-26 / 03-01 | T6b.1, T6b.5 |
| C22 | Event 2 created and configured, its reviewer link made. S2−7, S2−1 and morning checks | ✓ | ✓ | 02-26, 03-04, 03-05 | §12a-i, §15b |
| C23 | Event 2's photo limit recomputed from event 1's actual use | — | ✓ | 03-04 | §3a |
| C24 | **Design review: the phone layout** of review and manage, starting with the review queue's back-to-grid control, which the organizer found "hard to navigate" in F009 run 1. Then its fixes. Staff test on their own phones at the dry run, and co-approvers will mostly review on phones. Needs about 10 minutes of organizer input | ✓ | ✓ | ~~review specced 12-18; fixes live 01-15~~ **Done: specced 11-30, live 12-02** (Feature 010; corrected 2026-12-03). **Must be live before the staff weekend, whatever Q8's date** | F009 tasks.md, Phase 1 notes |
| C25 | **Design review: Needs review "Load more"**: absent below 1024px, and a grid drained by other reviewers shows "Nothing waiting on you." with a non-zero count. Then its fix, with the component tests that close F009 T1.3, T1.6, T1.7 and T1.9. Runs after C24, because both touch the phone layout. **Specced 2026-12-03 as Feature 012**, shaped by the organizer's two decisions that day. (1) The laptop's grid **tops up when it empties**, and "Load more" shows whenever more photographs are waiting. (2) Members' phones show **what's on the TV now**, reported by the owner's signed-in TV over a private channel, with one-tap removal. "Absent below 1024px" was settled by C24: phones review on the review screen (Feature 010 P9). It ships as two merges: A (top-up, the F009 tests, Feature 010's three follow-ups) and B (the "On the TV now" row). ~1.4 lane-weeks (§15g). Needs ~10 minutes of organizer input, plus a five-minute owner check in C26's sitting | ✓ | ✓ | specced 12-03; answers by 12-11; live 01-15. **Must be live before the staff weekend, whatever Q8's date.** Missed: without Merge A, the laptop needs a reload when drained; without Merge B, phones show the newest 18, as today. Neither is a safety loss (§12c) | **F012** (was: F009 tasks.md, Phase 1 notes) |
| C26 | **Slideshow steady advance** (added 2026-12-01, at the organizer's request). The TV jumps to an unrelated photograph whenever one is approved, removed or refreshed, because it shows `photos[tick % photos.length]`; with uploads and approvals all session in front of 50-80 people, the room would see it constantly. The fix holds the photograph on screen by identity; a photograph pulled from the TV still leaves it at once and can no longer be brought back by a stale refresh. Staff should see the TV behave under real uploads at the dry run (D6). ~0.5 lane-week (§15g). Needs about 10 minutes of organizer input (Feature 011 P1-P3) | ✓ | ✓ | specced 12-01; P1-P3 answered 12-01 (target was 12-04); live 01-15 (target), cutoff 01-20. **Must be live before the staff weekend, whatever Q8's date.** Missed: S1 runs on today's jumping screen, which is not a safety loss (pulling a photograph works either way) | F011 |

**Comfortable.** Materially reduces risk or workload. Listed in the
order they yield (§15g).

| # | Item | Pro | Free | Live by | Specced in |
|---|---|---|---|---|---|
| K0 | **Free-plan originals pre-test** with a small byte budget, so the dry run is the path's second production test, not its first. Shrinks Decision 1's accepted risk | ✓ | — | from C8 live (target ≤ 01-15) to Wed 01-20. *2026-12-10: open since 12-02 but for Feature 006 T3P.23's corrected block; recommended by 12-18 (§15e)* | §15k, T6.9 |
| K1 | Outstanding live checks: Feature 007 T5.3, T5.4, T5.6 and the T6.5 orphan case; Feature 004 T5.2. No code | ✓ | ✓ | 01-15 | tasks T1.3-T1.6 |
| K2 | Guest-page slideshow link: **Keep**, with its requirement written (US-27). No code | **Done 2026-11-30** (Q2; Feature 001 US-3) | (C11) | — | §6 |
| K3 | Keep-alive | — | ✓ | 12-18 if decided by 12-04, else 01-15 | F001 §7 (deferred item); new small spec |
| K4 | Select-all matching a filter, and a larger review page. Makes day-3 recency curation (§7) and bulk clean-up practical. *Specced 2026-12-05:* a day filter, "Select all matching" that only takes photos off the screen (owner only, P1-P2 to confirm), "Select all shown" and pages of 48. **Phase A ~5.5 lane-days, smallest form ~3.5.** Delete-all is Phase B, ~2.25 lane-days in the gap. Cut: day-3 curation impractical, S1's loop towards an hour by day 3. *Phase A live 2026-12-06. Phase B brought forward 2026-12-10 by the organizer (~2.75 lane-days), deployed after F012 T9.4* | ✓ 01-15 (Phase A); Phase B 02-26 | → S2 (02-26) | as shown | **F013** (§5b) |
| K5 | Bounded slideshow poll: egress on Free, venue-wifi load with many phones on both. *Specced 2026-12-05:* ids-only refresh paged past the 1,000-row cap, quiet while hidden, abandoned after 25 s. Builds after C26. **~3.5 lane-days, smallest form ~1.5.** Cut: raise "Max rows" above the photo limit instead (no code) | ✓ 01-15 | → S2 | as shown | **F014** (§2b-i) |
| K6 | Review queue preloads the next photograph. *Specced 2026-12-05:* one image ahead and the next batch at two left; decision rule unchanged. **~2.25 lane-days.** Cut: slower review on venue wifi, no safety loss | ✓ 01-15 | → S2 | as shown | **F015** (§5a) |
| K7 | Realtime channel merge, **only if** T0.3 says channels count and Q2 says many phones | — | conditional, 01-15 | as shown | §4 |

**Can wait.** After S1, between the sessions, or after the course.

| # | Item | When | Note |
|---|---|---|---|
| W1 | **Bulk download**, originals and display copies | spec 02-12; live 02-26; exercised on event 1 by 03-04; both events retrieved and verified by 03-14 (Q1 decided) | Waits only in time. Retention without it is deletion (US-30). Free: two stores. Fallback: *A11* |
| W2 | Retention deletion, both events, originals first in volume | by 03-21; downgrade 03-22 | §8c; owner-only |
| W3 | Bounded working set (§7) | S2 (02-26) only if S1 showed the loop too long; else after the course | Two events make it smaller (§7) |
| W4 | Thumbnails (Feature 004 §5) | after the course | — |
| W5 | Per-slide round trip (Feature 006 T2.3/T2.4) | after the course | The documentation question can be asked any time |
| W6 | Private display copies (`CONSTITUTION.md` decision 1) | after the course | **Exposure live throughout** |
| W7 | Honest sign-in failure messages / custom SMTP | after the course | Q3 and Q4 as decided create no second account |
| W8 | Storage visibility in the app (Feature 006 Phase 4, T4.1/T4.2) | after the course | The dashboard serves for this course |
| W9 | The R2 route for future free-plan events (Pro branch only) | after the course | T0.1 still gates it |
| W10 | The measurement programme (Phases 2-4) | **not run for this course** (§15h) | S1's real meter readings and T7.4 replace it |
| W11 | T7.4 write-up, T7.5 retention input, Feature 009 T7.x | after the course | — |

### 15g. Capacity: does it fit, and what gives way

In lane-weeks, under *assumption A2*. There are two lanes from Mon
12-01 to Fri 12-18 and from Mon 01-04 to Wed 01-20: **~11 lane-weeks**
before the cutoff. One is spent on the specs these items still need
(Feature 006's store amendment, select-all, small specs).

| Item | Pro | Free |
|---|---|---|
| Specs (week of 12-01) | 1 | 1 |
| Feature 009 Phases 1-5 and verification (C4-C6) | 4 | 4 |
| Originals, store-agnostic, with deletion (C7) | 1 | 1 |
| Originals, store-specific (C8 / C8F) | 1.5 | 2.5 |
| Free-only code: link removal, keep-alive (C11, K3) | — | 0.5 |
| **Cannot-run-without subtotal** | **7.5** | **9** |
| Select-all, bounded poll, preload (K4-K6) | 2 | 2 |
| **Total** | **9.5** | **11** |
| **Slack before the cutoff** | **~1.5** | **0** |

*Pro was decided 2026-11-30. The Free column is the record of why it
was not.* **K0** (§15k) adds no build work: it is the owner's time and
uses the store C8 already builds.

**Pro fits, with about a lane-week and a half of slack** (~14%).
Lane A runs Feature 009 to ~01-08, then the poll and preload. Lane B
runs specs, then originals to ~01-06, then select-all.

**Free fits only by moving K4-K6 to S2.** Laid out by lane, R2 work
cannot start before the decision. It runs Mon 12-14 to about Wed 01-13
and leaves about a week before the cutoff. Feature 009 leaves about a
week in the other lane. That slack is the free branch's *only*
protection against T0.1's answer and against onboarding a second
vendor, neither of which these estimates include. Spending it on K4-K6
leaves none. If the R2 work slips past 01-20, nothing on the free
branch recovers it. The emergency exit is to upgrade and build the
smaller Supabase store instead (C8, 1.5 lane-weeks), and that is only
possible if the slip is visible by ~01-08.

**What gives way, in order, on either branch:**

1. **K6 preload**, then **K5 bounded poll**. Review waits on images
   over venue wifi, and with many phones the poll loads the venue
   network. Consequence: slower review and higher egress. Survivable.
2. **K4 select-all → S2.** Consequence for S1: grid approval and
   day-3 curation are impractical at hundreds of photographs, so S1's
   loop grows to ~1 hour by day 3. Retention deletion is unaffected,
   because it has the no-code path (§8c).
3. **C6 Feature 009 Phases 3-5 → S2.** Consequence: S1 runs on the
   fallback the organizer decided (Q3): the owner's account signed in
   on one or two owner-controlled devices held by named staff. Those
   devices also carry stop, delete and settings, so they stay with
   trusted people. The dry run tests the fallback instead (§12c).
4. **C7/C8 originals never give way.** They cannot be retrofitted, and
   they are now a stated requirement. If they cannot be ready, the
   organizer has to be told before S1, not discovered during it: S1's
   photographs would exist only at 1600 px.

> **Amended 2026-12-01, by Feature 011 (design §11), when C26 was
> added.** The table above predates **C24, C25 and C26** and counts
> none of them. Feature 010 §12 had already reported that for C24 and
> C25 and left it to the coordinator. With all three:
>
> | Item | Pro |
> |---|---|
> | Slack before the cutoff, from the table above | ~1.5 |
> | C24, the phone layout (Feature 010 §12) | −1.3 |
> | C25, "Load more" (**not yet specced**; taken as 0.5-1) | −0.5 to −1 |
> | C26, the slideshow fix (Feature 011 §11; +0.2 if its P1 alternative is chosen) | −0.5 to −0.7 |
> | **Remaining** | **−0.8 to −1.5** |
>
> **The plan is over capacity**, by roughly one lane-week, and was
> already over before C26. Nothing is moved by this amendment. If the
> overrun holds once C25 is estimated, the order above applies
> unchanged, which is Feature 011's recommendation too:
>
> 1. **K6 preload to S2, then K5 bounded poll to S2.** K4-K6 total 2
>    lane-weeks and their split is not recorded; taking K5 and K6 at
>    about half a lane-week each, the two recover about one. Their
>    consequences are item 1's above, and neither is a safety loss. K5
>    moving does not affect C26, which uses today's poll; when K5 is
>    built it comes after C26 and keeps the constraint in §2b-i.
> 2. **If that is not enough** (C25 at the top of its range, or
>    Feature 011's P1 alternative chosen), the next item is **K4
>    select-all to S2**, with item 2's consequence: day-3 curation
>    impractical, S1's loop growing towards an hour, and with it the
>    time a new photograph takes to come up (Feature 011 US-52). **That
>    one goes to the organizer as a decision**, together with Feature
>    011 P1, whose alternative does not depend on the loop's length.
> 3. **No "Cannot run without" item needs to give way for C24-C26**,
>    because K4-K6 (2 lane-weeks) exceed the worst overrun above (1.5).
>    C6 (item 3) moves only if these estimates prove low; C7/C8 never
>    give way.
>
> **Decided 2026-12-01 by the organizer: keep K4-K6 for S1 and accept
> the risk of slipping.** Moving K6 and K5 to S2 was offered and
> declined. *Consequence, stated plainly:* the January plan is over
> capacity by about 0.8-1.5 lane-weeks, with no slack, so something may
> not be ready by the 01-20 cutoff. **Checkpoint on Fri 2027-01-08:** if
> the build is behind, the cut order above is put back to the organizer
> as a decision, K6 first. It is not applied silently. Whatever happens,
> "Cannot run without" items, C7 and C8 above all, take precedence over
> K4-K6 for the build lane.

> **Amended 2026-12-03, by Feature 012 (design §9), when C25 was
> specced.** C25 is no longer "taken as 0.5-1":
>
> | Item | Pro |
> |---|---|
> | Slack before the cutoff, from the table above | ~1.5 |
> | C24, the phone layout (Feature 010 §12) | −1.3 |
> | C25, "Load more" (Feature 012 §9): Merge A 0.8, Merge B 0.6 | −1.4 |
> | C26, the slideshow fix (Feature 011 §11; +0.2 if its P1 alternative is chosen) | −0.5 to −0.7 |
> | **Remaining** | **−1.7 to −1.9** |
>
> - **Against what was assumed.** Merge A, the original C25, is 0.8,
>   inside the 0.5-1 that was assumed. Merge B is the organizer's
>   decision 2 of 2026-12-03, accepted at "about 1-2 extra days".
>   Feature 012 estimates it at about 3 days, or 2.5 in its smallest
>   form. **That overrun goes to the organizer now**, with Feature
>   012's questions (its T0.1), not at the checkpoint.
> - **Nothing moves now.** The organizer's decision of 2026-12-01
>   stands: K4-K6 are kept for S1, the risk is accepted, and the
>   checkpoint is Fri 01-08.
>   - 1.7-1.9 is still below K4-K6's 2 lane-weeks. So **no "Cannot run
>     without" item has to give way, but only just**: at the top of the
>     range, all three Comfortable items would be needed to cover it.
>   - At the checkpoint the order above is put to the organizer, not
>     applied: K6, then K5, then K4.
> - **The checkpoint gains one question**, because Merge B is the
>   organizer's own addition, not a safety item: if the build is
>   behind, is the "On the TV now" row worth more than select-all (K4)?
>   Without it, phones show the newest 18, and the laptop running the
>   TV has the full list, as today.
> - **For the checkpoint, not a change to A2.** C24 was counted at 1.3
>   lane-weeks and went from spec (11-30) to live (12-02) in three days.
>   Feature 009 Phases 1 and 2 were live ahead of their 12-11 and 12-18
>   dates. If the checkpoint counts actuals rather than these estimates,
>   the overrun may be much smaller.

> **Amended 2026-12-05, by Features 013-015, when K4-K6 were specced.**
> The table above took K4-K6 together at 2 lane-weeks with no split.
> Specced, in lane-days under A2:
>
> | Item | January (before the cutoff) | Smallest form | In the gap |
> |---|---|---|---|
> | K4, Feature 013 Phase A | 5.5 | ~3.5 | — |
> | K4, Feature 013 Phase B (delete all matching) | — | — | 2.25, by 02-26 |
> | K5, Feature 014 | 3.5 | ~1.5 | — |
> | K6, Feature 015 | 2.25 | — | — |
> | **Total** | **11.25 (2.25 lane-weeks)** | | **2.25 (0.45)** |
>
> - **January is 0.25 lane-weeks over the assumption**, so the remaining
>   figure in the 2026-12-03 box becomes **−1.95 to −2.15**.
> - **Cutting all three still covers it, but only just:** they return
>   2.25 against a worst case of 2.15. So at the top of the range every
>   Comfortable item is needed to avoid touching C6, with 0.1 to spare.
>   Each smallest form returns part of its item without losing its
>   core: K4 to ~3.5 keeps day-3 curation; K5 to ~1.5 keeps the fix
>   for the 1,000-row cap.
> - **Phase B is not in that window.** It competes in February with
>   W1 and S1's fixes, and the no-code path is its fallback.
>   *Superseded 2026-12-10:* the organizer brought Phase B forward. It
>   is built in December (~2.75 lane-days), so February loses it and
>   January is not touched.
> - **The order put to the organizer at 01-08 is unchanged:** K6, then
>   K5, then K4. *Moot since 2026-12-07 (noted here 2026-12-10): K6, K5
>   and K4's Phase A were all live by 12-06, so the cut order has
>   nothing left to cut (§15e, the 01-08 row). The losses below are kept
>   as the record.* What each cut loses, from the specs:
>   - **K6:** slower review on venue wifi (§5a: up to 33 instead of 12
>     minutes a day for one reviewer alone). No safety loss.
>   - **K5:** every screen, hidden phones included, keeps re-reading
>     every photo's details every 30 s; a hung refresh can stop a
>     signed-out screen learning of removals until reloaded; and **the
>     1,000-row cap stays, so raise "Max rows" above the photo limit
>     before S1** (no code). No safety loss for the signed-in TV below
>     1,000 photos.
>   - **K4:** day-3 curation impractical and S1's loop towards an hour,
>     as item 2 above; grid approval stays 8 a page; the two grid
>     hazards Feature 013 §1d found stay. Retention keeps its no-code
>     path.
> - **The 12-03 question gains a number.** Is the "On the TV now" row
>   (Merge B, 3.0 lane-days) worth more than K4? K4's smallest form,
>   ~3.5 lane-days, is what keeps day-3 curation.
>   *Withdrawn 2026-12-07 (Feature 012 §9's box):* K4's Phase A is live
>   (12-06), so there is nothing to trade. Merge B is re-estimated at
>   about 2 lane-days from Merge A's actual, about 1.5 against 4.0.
> - **Actuals, for the checkpoint:** Feature 012 Merge A, estimated at
>   4.0 lane-days, was specced and live on 2026-12-03.
> - **K5 also has a date dependency:** it builds after Feature 011
>   (C26). If C26 is not merged by Mon 01-11, K5 cannot be live by
>   01-15 whatever the checkpoint decides.

### 15h. What is infeasible in the time available

- **The measurement programme** (Phases 2-4: a disposable project,
  1500 seeded photographs, 65-80-client load runs, realtime-cap
  probing). It cannot finish before 12-11, and after the decision it
  decides nothing. Not run. S1's real meter readings are the
  measurement (T7.4). On the free branch, the during-session trigger
  in §11d is what makes that acceptable.
- **The free branch with its Comfortable tier before S1.** It fits only
  without K4-K6 (§15g). *Moot: Pro decided.*
- **Bulk download before the dry run**, as October planned. Not needed
  before S1. Rehearsed on event 1 in the gap.
- **The bounded working set (§7) before S1**, alongside everything
  else. The operational substitute is used instead.
- **Private display copies before the course.** The exposure in
  `CONSTITUTION.md` decision 1 is live through both sessions and until
  deletion.
- **An original for every photograph.** Not without making guests wait
  for a 3-5 MB upload over venue wifi, which Feature 006 US-19 exists to
  prevent. Best-effort, with the rate measured.
- **A full rehearsal if the staff weekend is before 01-16.** §12c's
  table shows what goes untested.
- **Any test at the course's real scale** (50-80 viewers, ~750
  photographs per event) before S1.

### 15i. Questions for the organizer: answered 2026-11-30, except Q8

The organizer answered every question but one on 2026-11-30. Each row
gives the decision, the reasoning, and what was rejected. Their two
earlier answers (two events; originals required) are §15b and §15c.

| # | Question | Decision | Reasoning, and what was rejected |
|---|---|---|---|
| **Q1** | Two weeks after each event, or after the course? | **After the course, for both events: R ≈ 2027-03-21** | Planner's recommendation, accepted. *Rejected:* per-event retention (event 1 cleared ~02-21). On Pro peak storage does not bind, so it buys nothing, and it would pull the bulk download's deadline into the weeks S1's fixes need |
| **Q2** | Room screen or own phones? Keep the guest page's "View live slideshow" link? | **The room screen is the main slideshow. The link stays** | Accepted. *Rejected:* removing the link. Its only argument was free-plan egress, and the plan is Pro. The requirement US-27 asks for is written as Feature 001 US-3's last criterion |
| **Q3** | Fallback for S1 if multi-approver is not verified by 01-20 | **The owner's account, signed in on one or two owner-controlled devices held by named staff** | Accepted. *Rejected:* the owner reviewing alone, a single point of failure for moderation whenever they present (§5a). **Accepted caveat, kept visible:** those devices also carry stop, delete and settings, so they stay with trusted people. The run-book rule is that only the owner deletes or stops uploads. Sign-ins are spread over the afternoon before, at two an hour, each requested and opened on its own device (§12b) |
| **Q4** | Will the owner be on site throughout both sessions? | **Yes** | Owner-only stop, limit, delete, settings and the originals budget stand as designed (Feature 009 §0a). *Rejected:* creating the events under another account |
| **Q5** | What does "1500+" top out at? | **Plan for about 1,100 photographs per event**, with each event's limit set there | Accepted. On Pro it is an abuse bound, not a storage one (§3a). It sizes the originals budget at ~12 GB (§15k) |
| **Q6** | Must every photograph have an original? | **No: best effort**, with the dry run measuring the capture rate | Accepted. *Rejected:* a mandatory original, which would make every guest wait for a 3-5 MB upload over venue wifi (Feature 006 US-19) |
| **Q7** | A grace period after each session? | **Uploads close at noon on the Monday after each session**: 2027-02-08 12:00 and 2027-03-08 12:00 | Accepted. *Rejected:* longer, which would need someone reviewing in the gap |
| **Q8** | The staff weekend's date | **Open.** The organizer is being asked. *Assumed* 2027-01-23/24 (A12) | When it arrives: a weekend ending after 01-24 is a briefing, not a dry run (US-31). **A weekend before 01-22 falls before the fixed upgrade**, so the dry run would run on the free plan, with originals capped by a free-sized budget (§15k), unless the organizer moves the upgrade. That is their call, and it should be put to them then |
| **Q9** | Pro or Free? | **Pro** | §15j |

### 15j. The plan decision: decided 2026-11-30, Pro

**Decision (the organizer's, 2026-11-30):** Supabase Pro, **upgrading
on Fri 2027-01-22** and downgrading after the deletion at R (~Mon
2027-03-22). About **$49** if prorated, up to **$75** if each billing
period touched is charged in full (A6). This was the planner's
recommendation, for three reasons:

1. **Originals.** Pro is the only branch whose work fits before S1 with
   any margin (§15g). It removes a second vendor, an anonymous-facing
   signing endpoint and an unanswered billing question from the
   critical path (§15c).
2. **US-24's rule had already fired.** Nothing had been measured, so
   the free branch would have been taken on the narrower basis §11
   describes, not on numbers.
3. **The free branch's own conditions were unconfirmed.** It needed Q2
   = the room screen, Q5 ≤ ~1,800 uploads (*2026-12-05, T2.1: ~1,860
   at the planning figure, ~4,100 at the measured mean, with B; §3a's
   box*), T0.1 answered, R2's terms
   accepted, and a named person reading meters and checking the
   project through the gap.

**Rejected:**

- **Free, with originals in R2.** For the reasons above.
- **Upgrading around 2027-01-15**, when originals capture goes live,
  so that the dry run would be the *second* production test of
  originals rather than the first. **Offered and declined on cost**, at
  about $25 more as offered. Under A6 the prorated difference is nearer
  $6. The $25 applies if 01-15 starts an extra billing period. The
  offer is recorded as made.

**Accepted consequence, stated as the organizer accepted it:** the
first production test of originals capture is the staff-weekend dry
run, with **one week to fix before the 02-01 freeze**.

**Shrunk afterwards without changing the date (§15k).** A small
originals budget opened on the free plan, before the upgrade, lets the
owner run the full production capture path before 01-20. The dry run
then becomes its **second** production test, and the first at scale.
What stays exactly as accepted: the venue network, many phones at
once, and staff's own phones still first meet originals at the dry
run. If the originals store is not live before the cutoff, the pre-test
has no window, and the consequence applies exactly as stated.

**What Pro does not do** is in §11e, and it is most of the plan:
Feature 009, originals capture, select-all, bulk download, the owner's
sole control, the sign-in email, the venue network, the public display
copies, and remembering event 2.

### 15k. A production test of originals before the upgrade (added after the decision)

The decision accepts that originals capture first runs in production
at the dry run (§15j). The coordinator asked whether a small originals
budget opened on the free plan could test the path first. **It can,
and checking it showed that the plan needed it anyway.**

**The four checks:**

1. **Nothing in the store needs Pro.** The private bucket, the INSERT,
   SELECT and DELETE policies, the `security definer` write predicate,
   signed URLs, the bucket's per-object limit and the budget all exist
   on the free plan. One free-plan limit applies, the size cap on a
   single upload (*A15*), and phone originals sit far below it. Only
   **capacity** needs Pro.
2. **The budget protects the shared 1 GB with a small value open, but
   only because it is a byte ceiling.** Feature 006 §1a called it a
   budget "in bytes", but T3P.3 tested only whether it was "open". A
   flag cannot tell a few test originals from a course's worth.
   Feature 006 T3P.2-T3P.3 are amended to make it explicit: before each
   write, the predicate compares the bytes **already stored** in the
   `originals` bucket with the budget, reading the objects' own
   metadata so that orphans count too. It cannot see the incoming
   object's size (*A16*), so the cap can be overshot by at most
   (uploads in flight at once) × (the bucket's per-object limit). For
   one person testing, that is a few objects. While the budget is
   open, only an event with Archive on **and** its window open accepts
   an original at all. Keep the test event's window open only while
   testing. The budget bounds even scripted writes.
   *Qualified 2026-12-01 (Feature 006 §3c, Decision 2):* only at the
   moment of the check. A scripted client can mint a signed upload URL
   while under budget and land it up to 2 hours later, whatever the
   budget is by then. Each URL still needs a reservation, so T6.9's
   photo limit just above the test is what bounds it. T6.9 step 8 waits
   it out before reading the bucket as empty.
3. **The test originals are gone before the dry run, and deleting them
   is itself part of the test.** The in-app delete of each test
   photograph must remove its original (Feature 006 T3.6), confirmed
   by the authenticated check (T3.7). The dashboard then shows the
   `originals` bucket empty. They are photographs of people, so they do
   not linger (principle 2).
4. **It does not collide with the upgrade.** The budget is an
   application setting that a plan change does not touch. The sequence
   is: closed, then small on Free for the test, then **closed again by
   Wed 01-20**, then raised to the course figure on Fri 01-22 once the
   dashboard shows Pro. The upgrade date does not move (§15j).

**What the plan had wrong.** §15f's C8 required the store to be "live
and verified by the organizer" by 01-20. Before 01-22 the only thing
that can be verified with the budget closed is the refusal: an Archive
upload succeeds as a photograph with no original (Feature 006 T3P.7).
Without this step, "verified" could only ever mean "verified to
refuse", and the first original written in production would have been
at the dry run whether or not anyone had accepted that. So K0 is the
step that gives C8's verification its meaning, and it is listed
separately so that its absence would be visible.

**The steps** (run book T6.4; task T6.9):

- **By Fri 2026-12-11:** baseline **B** known, and the orphans cleared
  (T2.1; README). This was "Comfortable" on Pro and is now a
  prerequisite. *Done 2026-12-05: B = 13.3 MB, no orphans, so the
  budget below is 150 MB (box at the end of this section).*
- **Once C8 is live** (target on or before Fri 2027-01-15), the owner:
  *(Amended 2026-12-10: the store is live, so only Feature 006 T3P.23's
  corrected block stands in the way. Planner's recommendation: run it
  and this pre-test by Fri 2026-12-18. The organizer schedules it; T6.9
  and the §15e calendar say the same.)*
  - sets the budget to **min(150 MB, 700 MB − B)**, so that B plus the
    budget plus any overshoot stays under the 800 MB margin (§11b
    criterion 4);
  - creates a **test event**, with Archive on, moderation on, and the
    window open only while testing;
  - uploads ~20-30 photographs from their own phones, an iPhone and an
    Android if possible (A10's format question), including two closed
    early;
  - confirms each original arrives and opens through the owner's
    signed download (T3P.6);
  - **fills to the cap** and confirms the next upload still succeeds,
    without an original (T3P.7);
  - deletes several photographs and confirms their originals are gone
    (T3.6, T3.7);
  - if Feature 009 is live, confirms that a co-approver can neither
    read nor delete an original (T3P.4).
- **By Wed 2027-01-20:** every test photograph deleted in the app, the
  dashboard showing the `originals` bucket empty, the test event
  deleted, and the **budget closed**.
  *Amended 2026-12-01:* close the budget **before** reading the bucket,
  and wait out the signed-URL lifetime in between (T6.9 step 8). The
  pre-test can start as soon as Feature 006's client half is live,
  targeted 2026-12-18 (T6.9, preconditions).
- **Fri 2027-01-22:** upgrade, confirm the plan reads Pro, and raise
  the budget to the course figure: **~12 GB** (2 events × ~1,100 × up
  to 5 MB, Q5), against 100 GB.

**What it does not cover:** the venue network, many phones at once,
and staff's variety of phones. The dry run remains the first test of
those. It also says nothing about scale. It turns the dry run from the
path's first production test into its second.

> **Amended 2026-12-05, T2.1 measured.**
>
> - **The budget is 150 MB:** min(150 MB, 700 MB − 13.3 MB).
> - **The room above it is larger than Feature 006 §3b and T6.9 said.**
>   They took B plus the budget as up to 700 MB, leaving 100-300 MB,
>   "about 4-12 uploads". Measured, B plus the budget plus the test's
>   own display copies (~30 × at most 0.63 MB) is ~180 MB. That leaves
>   ~620 MB to the 800 MB margin and ~820 MB to 1 GB: **about 23-31
>   uploads at the 25 MiB per-object limit, not 4-12.** T6.9's
>   precautions stay (a photo limit just above the test, the window
>   open only while uploading). They are cheap, and the bound is still
>   set by whoever learns the test event's address.
> - **One measurement added to the pre-test** (T6.9 step 3, recommended,
>   about two minutes): before step 8 deletes them, read the test
>   event's display-copy sizes with T2.1's query. They are the first
>   sample of fresh phone-camera photographs, which is what §2b's
>   planning figure is standing in for.

> **Amended 2026-12-07: Storage versioning (Feature 006 T3P.30).** What
> it means for this pre-test, whichever days it runs (01-15 to 01-20 as
> planned, or earlier once its preconditions hold; *recommended by
> 12-18 since 2026-12-10, in "The steps" above*):
> - **The steps, the budget and the dates do not change.** Versioning is
>   off by default for every bucket, and `originals` read `DISABLED` live
>   on 2026-12-02. No migration is needed, so nothing new has to deploy
>   before it.
> - **One precondition is new:** Feature 006 T3P.23's **corrected**
>   block passes before step 1. Its rows 05 and 10 show that neither
>   bucket is versioned, and row 07 matches today's index. The old
>   block's row 07 fails on a healthy project, and would have stopped
>   step 1 for no reason.
> - **Step 8's "empty" is also read by SQL** (a count of every
>   `originals` row), because a bucket listing hides noncurrent versions
>   and delete markers.
> - **If rows 05 or 10 show versioning, the test does not run.**
>   Deleting a test photograph would keep its original's bytes, and
>   these are photographs of real people. It then goes to the planner.
>   There is no quick fix: versioning can be suspended but never turned
>   back off, so the remedy would be a new bucket and a migration.
