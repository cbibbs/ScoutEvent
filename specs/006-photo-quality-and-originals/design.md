# Design: Photo Quality & Keeping Originals

Traces to `requirements.md` in this directory. Extends Feature 002's
compression decision (design §4 there) and Feature 001's storage/RLS
model (design §2-3 there).

## 1. The three modes, and what each actually stores

| Mode | Display copy (Supabase, 1GB) | Archive copy (R2, 10GB) | Capacity |
|---|---|---|---|
| **Fast** (default) | 1600px, ~0.6MB | — | ~1,500 photos |
| **Sharp** | 2560px, ~1.5MB | — | ~650 photos |
| **Archive** | 1600px, ~0.6MB | original, ~3-5MB | ~1,500 photos, archives capped by R2 (~2,500 originals) |

The two copies live in **different stores**, and §1a is where that
split is argued rather than assumed: display copies stay in Supabase
Storage because the rule deciding who may read them is live,
status-dependent SQL that only Supabase can evaluate; originals go to
Cloudflare R2 because their access rule is static and their bulk
download is the one transfer nothing can make affordable. R2's free tier
is 10GB and, critically, charges nothing for egress.

Why those pixel numbers, since the organizer-facing wording hides them:

- **1600px is sharp on a 1080p screen**, which is not obvious, because
  1600 < 1920. The slideshow uses `object-contain`, so height is
  normally the limiting dimension: a 4:3 landscape photo at 1600x1200
  renders at 1440x1080 on a 1080p panel — downscaled, so crisp. On a 4K
  panel the same photo is upscaled ~1.8x and goes soft.
- **2560px covers 4K** (upscaled ~1.1x, effectively native) and prints
  cleanly at 6x4 (2560px ≈ 8.5in at 300dpi).
- **Original** is whatever the phone produced — typically 3-5MB for a
  12MP JPEG, more for high-resolution modes.

**Archive mode keeps two files, not one.** This is the key structural
decision. If Archive simply stored the original and pointed everything
at it, the slideshow would stream 3-5MB per photo against a 2GB/month
egress allowance, and every thumbnail in a paginated grid of hundreds
would pull a full-resolution image — undoing Feature 004's entire
reason for existing. So the original is *additive*: display copies
continue to serve every screen, and the original is touched only by an
explicit download.

Fast and Sharp stay single-file: their display copy *is* the copy you'd
download.

Sizes are tuning constants, not protocol. Note that Sharp roughly
triples slideshow egress versus Fast, which matters more than storage
for a screen that runs all day; Fast is the bandwidth-safe choice.

## 1a. Where each copy lives, and why the two differ

The rule this section applies, stated once so both halves are decided by
the same test rather than by habit:

> **Image bytes live in the same store as the rule that decides who may
> read them — unless egress makes that impossible.**

Authorization is the default pull, because this app's access control is
RLS next to the rows (PROJECT.md, "Access control") and every copy of a
rule kept somewhere else is a copy that can drift. Egress is the one
force allowed to override it, because an allowance that runs out takes
the whole project down with it, not just one feature.

Applied to the two copies, that test gives different answers, and the
reasons are worth writing down because an earlier version of this
section asserted the same split without arguing it.

### Originals leave, because egress makes keeping them impossible

The entire point of keeping originals is getting them back out again,
and a bulk download is the largest single transfer this app will ever
do: 300 archived photos at ~4MB is ~1.2GB, most of Supabase's 2GB
monthly allowance spent in one click, on the one action the archive
exists for. An organizer who downloads two events in a month exhausts
it. **No caching softens that** — a bulk download is a one-shot transfer
of bytes the recipient by definition does not already have, so it costs
full price every time. R2 does not charge for egress at all, which turns
the feature from "technically possible, practically rationed" into
something an organizer can just use.

Capacity agrees but does not decide: 10GB against a 1GB Supabase bucket
already shared with every display copy.

And the authorization half of the test is satisfied cheaply here.
An original's access rule is **static and coarse**: *the organizer who
owns the event, on an explicit download action.* One predicate, no
anonymous caller, evaluated a handful of times per event. Restating that
check inside a single route handler (§3a) is a small, auditable
duplication of RLS — the same shape as `submit_photo()`, which PROJECT.md
already blesses. So the override is bought at a price the rule permits.

### Display copies stay, and the same test is what keeps them

Three reasons, in the order they actually carry weight. The egress
argument is last, and deliberately so: it is the one that moved when it
was measured (§1b), and a conclusion that rests on a number which can
move is a conclusion waiting to be reopened.

**1. A display copy's access rule is per-photo, status-dependent, and
changes while the event is running.** Anonymous callers may read a photo
only while it is `approved` **and** `in_slideshow` (Feature 002 design
§3); the owning organizer sees all of their own at any status. Rejecting
a photo, or pulling it from the slideshow, flips that mid-event from a
phone at the back of the room. R2 knows nothing about `status`,
`in_slideshow`, or `organizer_id`, so every signed read would make our
route handler re-implement a predicate that already exists, correctly,
in RLS — and re-implement the *live* version of it, on every screen, for
anonymous callers. Feature 007 is this project's record of what a second
copy of a server-side rule costs: a client-side `photo_limit` pre-check
drifted from the server's and refused every guest at an event after the
organizer raised the limit. One static duplicated predicate for
originals is a rounding error. A constantly-changing one on the read
path of every screen is a defect with a date on it.

This is the load-bearing reason. It does not depend on any allowance,
any measurement, or any vendor's pricing page.

**2. Blast radius, against "an event happens once".** As scoped here, if
R2 is misconfigured, unreachable, or abandoned, every screen still
works, because only the download path reads from it — a failure between
events, which is an inconvenience. Move display copies and the same
failure is a black projector in a room full of people, with no fallback,
because the bytes would exist in exactly one place. Feature 001 §1 chose
one vendor deliberately; the right amount of that to spend is the
smallest thing that cannot be done any other way, and the projector is
not it.

**3. The egress case for moving them is weaker than it looks, and
weaker than an earlier draft of this section claimed.** That draft put
an all-day slideshow at ~3.4GB, above the whole monthly allowance, on
the assumption that display objects carry a one-hour cache header and
are therefore re-downloaded hourly. **The premise was half right and the
conclusion was wrong** (§1b): the stored per-object metadata really does
say `max-age=3600`, on all fifteen objects in the bucket — but what is
*served* is `cache-control: no-cache` with an `ETag`, and `no-cache`
means "revalidate before reuse", not "do not store". A warm client
revalidates and gets a **304 with a zero-byte body**, so an 8-hour
projector day transfers each photo roughly *once* — tens of megabytes,
not gigabytes — plus header-sized revalidation traffic. The grids behave
the same way for anything already seen. (Why the served header
contradicts the stored one is an open question, and §1b treats it as
one; it bears on the remedy, not on this conclusion.)

So display-copy egress was never the pressure the originals' bulk
download is, and the gap between the two is wider than the earlier draft
made it: ~1.2GB in one irreducible click against a projector day of tens
of megabytes. **Correcting this number strengthens the conclusion rather
than threatening it** — the less pressing the ceiling, the weaker the
case for buying a second vendor to relieve it. Had the number gone the
other way, reasons 1 and 2 would still have decided it.

What the measurement *did* surface is a different cost, and not an
egress one: `no-cache` forces a round trip to origin on every slide
advance for bytes the client already holds. §1b deals with it, because
it is a reliability problem on exactly the network Feature 001 compressed
to 0.6MB to survive — and it is a problem that gets *worse*, not better,
if the bytes move further away.

**The presigned-expiry problem, not waved away.** It cuts both ways and
deserves its arithmetic:

- Cheaper than it looks: SigV4 presigning is a local HMAC, not a call to
  the storage provider. Signing 300 keys for a grid page is one
  round-trip to our own route handler and no R2 operations at all, and
  it consumes none of R2's 1M/10M monthly Class A/B allowances.
- Expensive where it counts: the slideshow runs **unattended for hours**.
  A signature that expires at 21:40 in an empty hall turns every frame
  into a broken image, and the only cure is re-minting — which makes the
  screen newly dependent on a serverless function staying reachable for
  the length of the show, on top of the two subscriptions it already
  self-heals. Robustness can be bought with a long expiry, but a
  long-lived signed URL is a public URL with extra steps: it hands back
  the privacy that was the reason for signing. That dial has no setting
  that is both safe and unattended-proof without re-minting logic.

That last point applies to *any* signing scheme, including the Supabase
one §6 now commits to — it is a problem the follow-on feature must
solve, not a reason to prefer one store. What it does rule out is taking
it on **for bytes that do not need to move, while also putting a second
vendor on the projector's critical path** — a path that §1b shows is
already sensitive to one network round trip per slide.

### Decision

- **Originals → Cloudflare R2**, private, presigned write (§3a) and
  presigned read — gated on the billing check ("what this costs", below;
  `tasks.md` T0.1). Unchanged from the previous
  version of this section, but now decided by a stated rule rather than
  by the egress number alone.
- **Display copies → stay in Supabase Storage**, because the rule
  deciding who may read them can only be evaluated there, because the
  projector should not gain a second vendor it can die on, and because
  the egress that looked like a reason to move them turned out, on
  measurement, not to be one (§1b).
- **Display copies stop being public-read** — private bucket, reads
  through signed URLs minted under the existing RLS predicate. This is
  the same "private bucket + signed URLs" mitigation deferred since
  Feature 001 §7, applied where it belongs. It is scoped as its own
  feature, not folded in here; §6 records what it changes and why it is
  separate.

The previous version of this section claimed the privacy mitigation for
originals only, and justified the split for display copies on the
grounds that they "stay in Supabase Storage where the rest of the app
already reads them". That was inertia, and it left the project's most
exposed asset — every photo of every child, fetchable by anyone holding
a URL, forever, including after rejection — resting on a sentence about
convenience.

### What this costs, stated honestly

- **A second vendor.** Feature 001 §1 chose one deliberately, for fewer
  moving parts and fewer free tiers to watch. This spends that on
  purpose and only for originals, so the failure mode stays "downloads
  are broken between events" rather than "the screen is dead during
  one."
- **A server-side signing endpoint** (§3a). Browsers cannot write to R2
  without a presigned URL, and R2 credentials must never reach the
  client. A serverless route handler is still nothing to patch or scale,
  so it bends rather than breaks the constitution's "no app-specific
  backend to operate" — but it is a real change in shape. Keeping
  display copies on Supabase is also what keeps that surface *narrow*:
  it stays a write-path endpoint, Archive mode only, a few calls per
  upload, and it is off the read path of every screen. Moving display
  copies would have promoted it to the busiest route in the app,
  anonymous-facing, signing hundreds of keys per page view, with a cold
  start standing between the projector and its next frame. That is the
  difference between bending the rule and relocating it.
- **T0.1, and what happens if it fails.** R2 is understood to require a
  payment method on file even within the free allowance, and the
  behaviour at the 10GB ceiling — refuse writes, or start billing — is
  **unverified**. The constitution forbids silently incurring charges
  (principle 4), so this is a hard gate on Phase 3 and nothing about R2
  should be built before it is answered.

  **If R2 bills silently past 10GB, the recommendation becomes: do not
  use R2, and cut Archive mode from this feature.** Ship Phases 1-2
  (Fast and Sharp), which touch neither store's arrangement. Do *not*
  fall back to putting originals in Supabase Storage: that reintroduces
  both problems this section spent its override on — 3-5MB files in the
  1GB bucket that §5 already calls the real constraint, and a 1.2GB
  download against a 2GB allowance — so it would be choosing the worse
  option because the better one was unavailable. Keeping originals then
  becomes its own decision, with its own vendor check (the same two
  questions asked of any candidate) recorded per principle 4. The
  display-copy half of this section does not depend on that answer and
  stands either way.

### Amended 2026-11-30: on a paid plan, the same rule brings originals back

The Wood Badge course **requires** originals. The course director
asked, and the organizer wants to meet that (Feature 008 US-30, §15c).
And the plan for that course may put the project on Supabase Pro for
the course months (`CONSTITUTION.md` row 7). That changes the one input
this section's exception for originals rested on, so the rule is
**re-applied here, not inherited**.

**The rule's answer depends on the plan, and on Pro it is Supabase.**
Authorization is the default pull. Originals were the exception for
exactly one reason, egress: a bulk download (1.2 GB when written,
~3-4.5 GB per event for the course) against a monthly allowance of a
few GB. Capacity "agrees but does not decide". On Pro, 250 GB of egress
makes even a 9 GB retrieval ~4% of a month, and 100 GB of storage makes
9 GB of originals ~9%. With the exception's reason gone, the rule
returns originals to the store that holds their access rule. The
paragraph above, "the authorization half of the test is satisfied
cheaply", explained why the exception was *affordable*. It was never a
reason *for* it.

**Privacy does not favour R2.** §6's case for R2 was "there is no
public URL for an original". A **private** Supabase bucket has none
either. Reads go through signed or authenticated requests under an RLS
SELECT policy, so the owner-only predicate lives next to the rows
instead of being restated in a route handler. That is this section's
own argument. Two conditions follow:

- **The bucket is created private, and the migration asserts it.**
  R2's private-by-default protects against one mistake, a bucket
  created public, that Supabase does not. One wrong flag would make
  every original fetchable by URL.
- **The read predicate is an identity match on the owner**
  (`organizer_id = auth.uid()`, exactly as in `20261005000000`), **not
  `can_moderate_event()`**. Co-approvers review display copies and
  have no reason to fetch an original (Feature 009 §0a; PROJECT.md,
  Access control rule 2).

**Blast radius favours R2, but only off Pro.** Reason 2 above is about
display copies on a second vendor. For originals, the risk of one store
is **one quota**: originals and display copies draw on the same
project allowance. On Pro, ~9 GB against 100 GB cannot exhaust it. On
the free plan, originals in Supabase would fill the 1 GB that every
event's display copies depend on, which is §5's "the one that breaks an
event". So this arrangement is safe **only while the project is on a
paid plan**, and it must **fail closed** otherwise:

- an **operator-set originals budget**, defaulting to closed, checked
  server-side before an original is accepted, not only when it is
  recorded. **It is a byte ceiling, not an on/off flag** (clarified
  2026-11-30). The check compares the bytes already stored in the
  bucket with the budget, so a small value can safely be opened on
  the free plan for a pre-upgrade test (Feature 008 §15k). Overshoot is
  bounded by the uploads in flight times the bucket's per-object
  limit;
- opened when the project is upgraded and closed before it is
  downgraded (Feature 008 §11e). After the course, Archive mode on the
  free plan therefore refuses originals instead of filling the bucket.

**Conclusion.** On Pro, originals live in a **private Supabase bucket**
(`originals`, objects at `{event_id}/{uuid}.{ext}`). That takes R2, the
second vendor, the anonymous signing endpoint (§3a) and T0.1 off the
critical path. For the write side, the recommendation is an RLS INSERT
policy on that bucket, the same shape as the display copies', calling a
`security definer` predicate. Its conditions: the event in the first
path segment exists, its `photo_quality` is `archive`, its window is
open, it is not paused, and the bytes already stored in the bucket are
under the budget. The bucket gets its own
`file_size_limit` and allowed MIME types. That needs no route handler
(principle 5), and it inherits Feature 007's residual byte-level risk
(objects written without rows inside an open window), bounded per
object and by the budget. A server-minted signed upload URL would be
the alternative. It is not recommended, because it re-creates §3a's
endpoint for no gain. `attach_photo_original()` and its three guards
(§3) are unchanged, except that the path guard names the new bucket.

> **Amended 2026-12-01 (§3b).** Three statements in this paragraph no
> longer hold on Pro. (1) There is no `attach_photo_original()`: the
> submission reserves the original's name, and the INSERT policy
> admits only a reserved name, so the upload is the attach. (2) Objects
> are at `{event_id}/{uuid}`, with no extension; the content type is in
> the object's metadata. (3) Originals no longer inherit Feature 007's
> residual risk of objects written without rows, because every
> reservation belongs to a `photos` row.

> **Added 2026-12-01 (found while implementing): the sum must not be
> able to fail open.**
> The predicate sums `storage.objects` as the function's owner. If that
> owner does not bypass row-level security on `storage.objects`, the
> sum sees only what a SELECT policy grants that role. That is nothing
> for the migration owner, because those policies are written `to
> authenticated` or `to anon`. The sum is then 0 and **the budget
> never fills.**
> The local harness cannot show this, because it migrates as a
> superuser. Whether Supabase's migration owner (`postgres`) has
> `rolbypassrls` is believed but not verified.
> **Rule: the predicate and `attach_photo_original()` refuse, i.e. fail
> closed, unless the executing role bypasses RLS:**
> `if not (select r.rolbypassrls or r.rolsuper from pg_catalog.pg_roles r
> where r.rolname = current_user) then return false;` (and the
> equivalent refusal in attach).
> - With the budget at 0, this changes nothing: the budget already
>   refuses.
> - With the budget open, a misconfigured owner now refuses every
>   original instead of filling the shared 1 GB.
> - Every photograph still succeeds as a display copy (US-19, T3P.7).
>
> **Verify live, read-only, once the migration has applied:**
> `select p.proname, pg_get_userbyid(p.proowner) as owner, r.rolbypassrls, r.rolsuper
> from pg_proc p join pg_roles r on r.oid = p.proowner
> where p.proname in ('originals_upload_allowed', 'attach_photo_original');`
> Then prove a refusal at a small open budget during Feature 008 T6.9,
> as T3P.3 already requires.
> *Rejected:* a running byte counter maintained by
> `attach_photo_original()`. It cannot see orphans, and orphans are
> exactly the bytes a fail-closed budget must count (T3P.2).
>
> *Later the same day (§3b):* `attach_photo_original()` was removed.
> The guard stays on `originals_upload_allowed()`, which
> `submit_photo_with_original()` also consults, so a non-bypassing
> owner makes every submission return "no original". The verify query
> above is superseded by the two read-only blocks in tasks T3P.10
> (before merging) and T3P.19 (after applying).

**What this does not settle:** R2 remains the **only** way to keep
originals on the free plan. This section's original design stands for
that case. It is deferred for future free-plan events, not deleted, and
T0.1 still gates it. It was also the free branch of Feature 008's
plan for the course (§15c there), **which was rejected on 2026-11-30
when Pro was decided** (`CONSTITUTION.md` row 7). The course builds
the private Supabase bucket.

**The "cut Archive mode" fallback above is void for the course.**
Cutting is ruled out by the director's requirement. "Do not fall back
to Supabase" was argued from free-plan premises (a 1 GB bucket, a 2 GB
allowance) that do not hold on Pro. The replacement: on Pro, the
private Supabase bucket is the design, not a fallback. On Free, R2,
with T0.1's answer recorded. If R2 bills past 10 GB, the owner records
a principle-4 decision accepting that, bounded by §5's server-side
ceiling set at ~8.5 GB plus billing alerts. If the owner will not, the
free branch cannot deliver originals and the course needs Pro (Feature
008 §11b, criterion 7).

**A gap in both versions of this design: deleting a photograph never
deleted its original.** §3-§5 specify writing and reading originals,
never removing one. Feature 001 US-4 requires deletion to remove "its
file", and principle 2 does not care which copy survives. Required, in
whichever store: deleting a photograph removes its original, then its
display copy, then its row. Each object must be confirmed gone before
the row goes (PROJECT.md, "Where the data lives"). The present
confirm-gone check probes the **public** endpoint, which cannot see
into a private bucket or R2. This therefore needs the **authenticated
existence check** that §6 already requires for the display-copy flip.
Build it once, here, and the flip reuses it. Retention deletion has a
no-code fallback: the dashboard's folder delete in each store, then
deleting the event (Feature 008 §8c).

**Principle 2, recorded here as that principle requires.** Originals
are new, higher-resolution copies of photographs of identifiable
people. For this course they persist until the retention window closes
(~2027-03-21). They are readable only by the event's owner, never
public, never by co-approvers, and they are deleted with everything
else at the end of the window. That is narrower reach than the display
copies themselves have today (`CONSTITUTION.md` decision 1).

## 1b. What the display read path actually does, measured

Three facts hold at once here, and they do not agree with each other.
Two of them were established by measuring against the live project; the
third is the gap between them, and it is the one that matters for the
remedy. None of this was known when §1a was first written, which
asserted a read path from reading `UploadForm`'s upload call instead of
observing one.

**Fact 1 — the stored metadata asks for an hour.** Read across *every*
object in the bucket, not a sample:

```
cacheControl      objects   earliest     latest
max-age=3600         15     2026-09-14   2026-09-16
```

All fifteen, including one orphan uploaded through the same client path
but never attached to a `photos` row. So supabase-js's one-hour default
is real and is recorded per object, exactly as the original reading of
`UploadForm` supposed.

**Fact 2 — the read path serves `no-cache`.** A full header dump of a
display copy:

```
content-type: image/jpeg
content-length: 463360
cf-cache-status: REVALIDATED
cache-control: no-cache
etag: "7f41fe928772b56126480e92eb995727"
last-modified: Wed, 16 Sep 2026 18:21:09 GMT
x-robots-tag: none
```

and, on a conditional request:

```
If-None-Match: "7f41…"   ->  304, 0 bytes of body
unconditional            ->  200, 463360 bytes
```

Exactly one `cache-control` header, and it is not the stored one. This
was checked against the possibility of a measurement artifact rather
than assumed: known-immutable third-party assets fetched over the same
path arrive with their long `max-age`/`immutable` headers intact, so
nothing in the measuring environment is rewriting `cache-control`.

**Fact 3 — the origin emits `no-cache` regardless of the stored value.**
A per-object `max-age=3600` is served as `no-cache`, and the source of
that has been narrowed by elimination rather than guessed at:

- **Not a bucket or project setting.** The full `storage.buckets` row
  for `photos` is `public=true`, `type=STANDARD`,
  `file_size_limit=8388608`, `avif_autodetection=false`,
  `allowed_mime_types=null`, `owner=null`,
  `versioning_status=DISABLED`, `lifecycle_configuration=null`. Every
  column on that table was listed: **there is no cache-control column**,
  so a bucket-level override is not merely unset, it is not
  expressible.
- **Not the public-object endpoint.** The same object fetched both ways
  returns the same header:

  ```
  PUBLIC         /storage/v1/object/public/photos/<path>
                 cf-cache-status: REVALIDATED    cache-control: no-cache
  AUTHENTICATED  /storage/v1/object/photos/<path>   (anon key)
                 cf-cache-status: MISS           cache-control: no-cache
  ```

- **Not the CDN edge.** The authenticated fetch above is
  `cf-cache-status: MISS` — not served from Cloudflare — and still
  carries `no-cache`. The header is therefore emitted by the **storage
  API origin itself**, not added on the way out.

So the stored `cacheControl` (confirmed in each object's metadata JSON
alongside `eTag`, `size` and `mimetype`) is not what any client receives
on either path, and the remaining question is no longer "why" but
narrower: **what the origin's rule actually is, and whether any
project-level setting reaches it.**

**A lead, explicitly not an answer.** Supabase's Smart CDN is documented
to use the stored `cacheControl` as the **edge** TTL while serving
browsers `no-cache`, so that replacing an object propagates promptly. If
that is the mechanism, then the stored value is working as designed, the
browser round trip is intended platform behaviour, and the remedy is not
an upload argument at all — it may not be available to us on this plan
at all. **This has not been verified** and must not be written up as the
cause until it is. It is recorded because it is the first thing the next
person should check, and because it is the hypothesis that, if true,
changes what T2.4 can even attempt.

### What this means for egress: already close to the floor

`no-cache` does not mean "do not store"; it means "revalidate before
reuse". With an `ETag` present, a warm client revalidates and is
answered `304` with an empty body. A slideshow therefore transfers each
photo about **once** over a session — not once per pass, and not once an
hour — so an 8-hour projector day on ~100 photos is tens of megabytes
plus header-sized revalidation traffic, not the ~3.4GB an earlier draft
of §1a claimed. There is no large egress saving available here, because
the 304 behaviour is already delivering it. Any spec text promising one
is wrong and has been removed.

Note the shape of that earlier error, because it is the reusable lesson:
the premise about the *stored* header was correct and the conclusion
about *served behaviour* was still wrong. Reading the upload call tells
you what was requested, not what a client receives.

### What this means for reliability: the real cost, and it is unfixed

`no-cache` with `cf-cache-status: REVALIDATED` means **every slide
advance makes a network round trip to origin**, even when the client
already holds the bytes and the answer will be "unchanged, download
nothing". That round trip is free in bandwidth and expensive in the one
currency the slideshow cannot spare: on a congested venue network — the
network Feature 001 compressed to 1600px/0.6MB specifically to survive —
an in-flight revalidation is a projector that stalls between slides, or
shows nothing, in a room full of people. Against constitution principle
3, that is a worse failure than an allowance overage, which arrives
later as a number rather than immediately as a dead screen.

That cost is real regardless of fact 3. What fact 3 changes is how hard
it is to remove.

### What to do about it (T2.3, then T2.4)

The remedy everyone reaches for first is "pass
`cacheControl: 31536000, immutable` at upload". On the evidence in fact
3, **that will probably do nothing**: if the origin emits `no-cache`
irrespective of the stored value, passing a longer one changes the
stored value and changes nothing a browser sees. Shipping it blind
produces a change that verifies green against the stored metadata and
alters no client behaviour at all — which is precisely why the
verification step is written against the **served** header rather than
the argument passed. That distinction is load-bearing, not pedantic.

So the work splits in two, and the order is the point:

1. **T2.3 — determine the origin's rule, and whether anything we control
   reaches it.** Fact 3 has already eliminated the bucket/project
   setting and the public endpoint, and localized the header to the
   storage API origin, so this starts from a narrow question rather than
   an open one. Check the Smart CDN lead first. Answer recorded here, in
   this section, with its evidence.
2. **T2.4 — apply whatever remedy that answer implies**, and verify it
   by the header actually served to a browser. Three possible shapes,
   and the likely one is no longer the first:
   - *Per-object* (now unlikely): the one-argument `UploadForm` change
     originally imagined, applied to all three quality modes.
   - *Server-side but reachable*: a project or platform setting, not a
     `UploadForm` change at all — different shape, different review, and
     probably a README/setup step beside the existing Supabase ones.
   - *Not available to us*: if `no-cache` is intended platform behaviour
     on this plan, there is no header remedy and T2.4 closes as "not
     possible", with the reason recorded. That is an acceptable outcome
     for this task and must not be worked around by inventing one.

   Say which it turned out to be, whichever it is.

**If there is no header remedy, the problem does not go away.** The
per-slide origin round trip is still a projector stalling on a bad
network, and principle 3 still applies; what changes is that the fix has
to move into the client — preloading the next slide's image ahead of the
advance, so a revalidation is in flight during the five seconds before
it is needed rather than at the moment it is displayed. That is **not
designed here and not in this feature**; it is named so that a "not
possible" answer to T2.4 closes the task without quietly closing the
risk.

**The justification is reliability, not bytes, and it survives every
answer.** `immutable` (or whatever produces the same effect) tells the
client it may reuse what it holds *without asking*, which removes the
per-slide origin round trip. The byte saving is small, because the 304s
already had it. Keep the priority — an unattended projector that does
not touch the network between slides is a better answer to principle 3
than any egress arithmetic — but do not let this be sold internally as a
storage-bill fix, because that claim will not survive the next person
who measures it.

Two caveats the implementer owns:

- **Existing objects.** All fifteen present today carry stored
  `max-age=3600` and are served `no-cache`. If the cause is per-object
  metadata, they keep that until re-uploaded, which the app never does,
  so the round trips persist for the existing library and stop only for
  photos uploaded afterwards — a backfill re-setting metadata is
  possible and is not in scope here. On fact 3's evidence this is the
  unlikely branch: a server-side cause would apply to old and new
  objects alike and need no backfill. Another thing T2.3's answer
  decides.
- **Signed URLs can undo it.** See §6: a signature that differs per
  request produces a URL the client has never seen, which defeats
  `immutable` completely and turns every slide into a full 200. This is
  the one way the privacy change could make the projector worse, and §6
  says how to avoid it.

**Thumbnails (not in scope, Feature 004 §5 option 1).** Grid cells
fetching 0.6MB to draw a square remains real waste — now understood as
mostly *first-view* waste and per-cell round trips rather than repeated
transfer. §1a's decision does not depend on thumbnails. Feature 004's
advice — measure against a real event first — still holds, and this
section is the argument for taking that advice literally.

**Still worth confirming (T0.4)**, though no longer load-bearing for
§1a's conclusion: the **current** Supabase free egress allowance (these
specs have carried 2GB since Feature 001 and the published figure has
moved), and how revalidation is accounted — whether a `304` is billed as
a request, and whether CDN-cached bytes count as egress. These size the
headroom; they no longer decide where display copies live.

**Partially answered (Feature 008 §0, 2026-10-04):** the allowance is
**5GB/mo**, not 2GB, and there is a **second, separately metered 5GB
cached-egress allowance** this section did not know existed. The
accounting questions remain open, and they stopped being a
headroom-sizing curiosity the moment a 50-80 viewer event appeared:
which meter a CDN-served display copy lands on is a ~60× swing on that
event's largest egress term (Feature 008 §2c). Wherever this design
reasons against "2GB", read 5GB — none of §1a's conclusions turn on it,
because the bulk-download case that decided it is ~6GB at a real
course's scale and exceeds the larger figure too.

## 2. Data model

Additive migration, same approach as Feature 002's:

```sql
alter table public.events
  add column photo_quality text not null default 'fast'
    check (photo_quality in ('fast', 'sharp', 'archive'));

alter table public.photos
  add column original_path text,
  add column original_bytes bigint,
  add column display_bytes bigint;
```

`display_bytes` is added alongside because §5 cannot report storage
usage honestly without knowing the size of every object, and neither
store makes that cheap to aggregate after the fact.

> **Amended 2026-12-01: on Pro, `photos` gains only `display_bytes`**
> (§3b). `original_path` and `original_bytes` are not added.
> - An original's object name lives in `public.photo_originals`. The
>   submission writes it, and only the event's owner can read it.
> - Its size is read from the object's own metadata, as the budget
>   already does. A recorded size was the caller's word for it (review
>   finding 4).
> - The name is bucket-relative, `{event_id}/{uuid}`, like
>   `storage_path`. Never prefix it with the bucket, and never build a
>   public URL from it: the bucket is private.
>
> The paragraph below about an R2 object key is the free branch's
> design, and stays as written.

`original_path` now holds an **R2 object key**, not a Supabase Storage
path — the two are never interchangeable, and nothing should construct a
Supabase public URL from it. Name it for what it is if that ambiguity
seems likely to bite (`original_r2_key`); the cost of being wrong here
is a broken download rather than anything dangerous, but the column is
cheap to name well now and awkward to rename later.

## 3. Upload sequencing (US-19)

The ordering is the requirement, not an optimization: **the photo must
become real before the archive copy is attempted.**

> **Amended 2026-12-01: on Pro, steps 3-5 and the RPC below are
> replaced by §3b.** The ordering stands. In Archive mode, step 3
> becomes `submit_photo_with_original()`, which returns the original's reserved
> name. Step 4 uploads to that name in the `originals` bucket. There is
> no step 5. The sketch below also builds `'originals/' || event_id`,
> a bucket-prefixed path. That was never right for a Supabase bucket,
> where paths are bucket-relative, and the harness refuses that form.
> The sketch's "only the uploader's own recent photo" was never
> delivered by a time window. That is review finding 1 (§3b), and it
> applies to this R2 design as well.
>
> **Added the same day, for the client (T3.3):** "before the archive
> copy" holds across a guest's whole selection, not just per photo.
> UploadForm processes the files a guest picks in parallel. An original
> started for photo 1 would compete for the venue network with photos
> 2-5's display copies and delay them, which US-19 forbids. Originals
> therefore start only when no display copy in the page is still being
> prepared, uploaded or submitted, and they go one at a time.

1. Compress to the display size for the event's mode.
2. Upload the display copy to `{event_id}/{uuid}.jpg`.
3. Call `submit_photo()` — the photo now exists, is visible to the
   organizer, and enters the slideshow exactly as fast as it does today.
4. Only in Archive mode, and only now: ask the app's own signing
   endpoint (§3a) for a presigned R2 upload URL, and PUT the untouched
   original to it.
5. Call a new `attach_photo_original()` RPC to record the R2 key and
   `original_bytes`.

If steps 4 or 5 fail — dropped connection, guest closes the tab, storage
full — the photo from step 3 is untouched. The UI should show the
archive copy's progress as secondary, and its failure as a quiet note
rather than an error on the photo itself.

**Why a second RPC.** Guests are anonymous, and the existing RLS lets
`anon` insert photos only through the `security definer` `submit_photo()`
function, never update them (Feature 001 design §3). Recording
`original_path` is an update, so it needs the same trusted-function
treatment:

```sql
create function public.attach_photo_original(
  p_photo_id uuid, p_storage_path text, p_bytes bigint
) returns void language plpgsql security definer as $$
begin
  update public.photos
     set original_path = p_storage_path, original_bytes = p_bytes
   where id = p_photo_id
     and original_path is null                    -- write once
     and created_at > now() - interval '1 hour'   -- only the uploader's own recent photo
     and p_storage_path = 'originals/' || event_id::text || '/' || ...;
end $$;
```

The three guards matter: write-once stops a caller re-pointing an
existing photo's original, the time window stops anyone attaching to
arbitrary historical photos, and the path check stops a row pointing at
an object belonging to another event. Anonymous callers can reach this
function, so it must not trust its arguments — the same reasoning that
put upload-window enforcement inside `submit_photo()` rather than in
client code.

## 3a. The signing endpoint

R2 credentials must never reach the browser, so uploads go through a
presigned URL minted by a Next.js route handler (e.g.
`POST /api/originals/sign`). **Guests are anonymous, which makes this
the most exposed surface in the app** — an ungated presigner is an open
write endpoint into your bucket, and it must be treated with the same
suspicion `submit_photo()` already applies to its arguments.

It must, server-side:

- Verify the event exists, that its `photo_quality` is `archive`, and
  that the upload window is currently open — the same gate
  `submit_photo()` enforces, not a client claim.
- **Choose the object key itself** (`originals/{event_id}/{uuid}.jpg`)
  rather than signing a key the caller supplied. A caller-chosen key is
  a request to overwrite anything in the bucket.
- Constrain the signed request: cap `Content-Length` to a sane maximum
  photo size, pin the content type, and give the URL a short expiry
  (minutes, not hours).
- Refuse when the archive is at its ceiling (§5), so the client's stale
  view of usage is never what decides.

Credentials live in Vercel environment variables (account id, bucket,
access key id, secret) and are read only inside the route handler.
R2 also needs a CORS rule permitting `PUT` from the app's origin, which
is easy to forget and produces a browser-only failure that never appears
in server logs.

## 3b. On Pro: the original is reserved at submission (added 2026-12-01)

Added after a cold review of the database half
(`20261201000000_originals_capture.sql`, unmerged). **On Pro this
section replaces** §3's steps 4-5, `attach_photo_original()` and its
sketch, §2's `original_path` and `original_bytes` columns, and §1a's
"`attach_photo_original()` and its three guards (§3) are unchanged".
§3 and §3a stay as the free branch's design, and that branch has the
same flaw (last paragraph).

### What was wrong

1. **Nothing tied an original to the guest who submitted the photo.**
   §3 says the one-hour window admits "only the uploader's own recent
   photo". A window cannot do that. Any anonymous caller could attach
   any object in the event's folder to any photo under an hour old that
   had no original. The review's scenario:
   1. guest A's photo is shown (at once, with moderation off), and A's
      original upload fails on the venue wifi;
   2. guest B reads A's photo id from the anonymous `photos` SELECT or
      from realtime;
   3. B uploads any image to `{event}/x.jpg` and calls
      `attach_photo_original(A's id, '{event}/x.jpg', 1)`;
   4. the owner's download then delivers an image no moderator saw, as
      an approved photo's original (principle 1).
2. **One object could be the original of several photos.** Nothing
   made `original_path` unique. A guest could read P1's `original_path`
   (anonymous callers can read it on approved, in-slideshow rows) and
   attach it to their own P2. When the owner deletes P2 as junk, T3.6
   deletes P1's original.
3. **Attach's ceiling check stranded uploads at the boundary.** With a
   budget of 1000 and 900 stored, two 100-byte uploads both pass the
   INSERT check. Each attach then sees 1000 bytes of "others" and
   refuses. Both objects become orphans: T3.6 never deletes them, and
   bulk download misses them. The check came from the R2 design, where
   the RPC was the gate because R2 cannot evaluate SQL. On Pro the
   INSERT policy is the gate.
4. **`original_bytes` stored the caller's number**, not the object's
   size, so the usage figure T4.1 would show was forgeable. §3 itself
   says attach "must not trust its arguments".

A fifth gap was not in the review. An original that was uploaded but
never attached had no row pointing at it: the guest closed the page
between the upload and the attach, the network dropped, or (3)
refused. T3.6 could not delete it and bulk download could not find it.
It counted against the budget until someone emptied the folder in the
dashboard. That is a photograph of a person outliving its deletion
(principle 2), and Feature 008 T6.9's "include two closed early"
step would have produced exactly that.

### Decision: the submission reserves the name, and the upload is the attach

1. **In Archive mode the guest submits through
   `submit_photo_with_original()`.** It calls `submit_photo()`,
   unchanged, so every Feature 007 rule runs, by the same code, and its
   refusals reach the client with the same messages. If the event is
   Archive and an upload would be allowed at that moment, it then
   records a **reservation**: a server-chosen object name
   `{event_id}/{uuid}`, in a table anonymous callers cannot read. It
   returns that name to its caller. Apart from the caller, only the
   event's owner can read it. Otherwise it returns null, meaning "no
   original for this photo".
2. **The guest uploads the original to exactly that name.** The
   originals INSERT policy now admits a name only if a reservation for
   it exists, was made in the last hour, and belongs to a photo of the
   event in the name's first segment, on top of every T3P.3 condition.
3. **There is no third step.** The reservation already records which
   photo the object belongs to. `attach_photo_original()` is removed,
   and with it the only path by which an anonymous caller could cause
   an UPDATE of `photos`.

```sql
create table if not exists public.photo_originals (
  photo_id      uuid primary key references public.photos (id) on delete cascade,
  original_path text not null unique
                check (original_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  reserved_at   timestamptz not null default now()
);
-- RLS on. No privilege for anon. Authenticated: SELECT only, under a
-- policy matching the event's owner by identity (organizer_id =
-- auth.uid()), never can_moderate_event() (§1a). No write policy:
-- only submit_photo_with_original() writes it.

create or replace function public.submit_photo_with_original(
  p_event_id uuid, p_storage_path text, p_uploader_name text default null,
  p_width int default null, p_height int default null
) returns text   -- the reserved name, or null
language plpgsql security definer set search_path = '' as $$
declare
  v_photo public.photos;
  v_path  text;
begin
  v_photo := public.submit_photo(p_event_id, p_storage_path,
                                 p_uploader_name, p_width, p_height);
  begin  -- nothing below may undo the photo (US-19)
    if exists (select 1 from public.events e
               where e.id = p_event_id and e.photo_quality = 'archive') then
      v_path := p_event_id::text || '/' || pg_catalog.gen_random_uuid()::text;
      insert into public.photo_originals (photo_id, original_path)
        values (v_photo.id, v_path);
      if not coalesce(public.originals_upload_allowed(v_path), false) then
        delete from public.photo_originals where photo_id = v_photo.id;
        v_path := null;
      end if;
    end if;
  exception when others then
    v_path := null;
  end;
  return v_path;
end $$;

-- originals_upload_allowed(p_name) keeps its bypass guard, event
-- conditions and budget sum, and gains:
--   exists (select 1 from public.photo_originals po
--           join public.photos p on p.id = po.photo_id
--           join public.events e on e.id = p.event_id
--           where po.original_path = p_name
--             and po.reserved_at > now() - interval '1 hour'
--             and e.id::text = (storage.foldername(p_name))[1]
--             and <the T3P.3 event conditions on e>)
-- and each object's size in the sum becomes
--   coalesce((o.metadata ->> 'size')::bigint,
--            <the bucket's file_size_limit>, <the budget>)
```

This SQL was run against the local harness while writing this section,
with cases for each guard. It is a sketch for the implementer, not the
migration.

**How each guard holds now:**

| Guard | Before | Now |
|---|---|---|
| Only the submitter | a one-hour window (did not hold) | the name is returned only to the caller of the submission that created the photo |
| Write once | `original_path is null` | one reservation per photo (primary key); one object per name (Storage's unique `(bucket_id, name)`; no UPDATE policy, so no overwrite) |
| Only a recent photo | `created_at` within an hour | the reservation is under an hour old when the upload is checked |
| Own event's folder | a path regex | the name is chosen by the server inside the photo's event; the predicate also checks the folder is that event |
| One photo per original (review finding 2) | none | `original_path` unique; `photo_id` primary key |
| Budget (finding 3) | the INSERT, then again at attach | the INSERT alone |
| Size (finding 4) | the caller's argument | read from the object's metadata wherever it is needed (§5); no column |

**A failed reservation never fails the photo.** The reservation runs in
its own exception block, after `submit_photo()` has returned. Any error
there returns null and keeps the photo. It is part of the same request,
so it adds two inserts' worth of time to the submission and no network
round trip.

**Advisory at submission, gate at upload.** The submission consults the
predicate before issuing a name, so a guest at a closed or full budget
never sends a 3-15 MB original across the venue network for nothing.
That makes the submission stricter than the upload in exactly one race:
an operator raising the budget between a photo's submission and its
upload, seconds apart. That photo gets no original. Accepted, because
the budget is opened before an event, not during one, and the INSERT
check stays the gate.

**What this changes beyond the four findings:**

- **Writes narrow.** A guest may write only a name a submission
  reserved, where before it could write any name in an open Archive
  event's folder. So originals no longer inherit Feature 007 §3's
  residual direct-write risk (§1a said they did): every original has a
  `photos` row, counted by `photo_limit` and visible to moderators.
- **Reach does not widen (principle 2).** Anonymous callers gain
  nothing readable. The owner can read their own event's reservation
  names, which their storage SELECT policy already lets them list.
- **No closed-early orphans.** The reservation points at the object
  from the moment of submission, whether or not anything happens after
  the upload.
- **Screens no longer receive an UPDATE for every Archive photo**
  (Feature 011 §1b, amended).
- **Guests send one request fewer per photo.** Nothing they see
  changes.

### What it does not close (principle 1)

The binding proves **who** uploaded an original. It does not prove the
original is the picture a moderator approved. A guest with a crafted
client can submit a harmless display copy and upload something else
under their own reservation. The app's own client never does this,
because both copies come from one file. Nothing server-side can compare
two images without the image processing this project does not run
(principle 5). The original never reaches a screen (§4). It reaches the
owner's download, and from there whoever the owner shares the archive
with.

So the review's scenario is **narrowed, not closed**. Before, anyone
could put an image onto anyone's photo. Now only a photo's submitter
can, and only onto that photo. **The archive is moderated by proxy.**
The owner's download (T3P.6) says so, and the bulk download spec
(Feature 008 §8a; §15f, W1) must say so too, before an archive is
shared (requirements US-19, added 2026-12-01).

### The budget (review findings 5, 6 and 8)

- **One gate.** The INSERT policy is checked before an object exists.
  With no attach, an object it admits is the photo's original. On R2,
  the signing endpoint would be the gate, and the same rule applies:
  one gate, before the bytes.
- **An object of unknown size counts as the bucket's
  `file_size_limit`, or as the whole budget if the bucket has no
  limit.** This fails closed, per §1a's 2026-12-01 box. It was the one
  input left that could make the sum read "allowed" falsely. No
  Storage object without `metadata.size` has been observed. This rule
  pins what one would mean. The harness case that asserted it counted
  as 0 (`cases.sql` ~795-797) is changed, with the planner's sign-off.
- **Overshoot is set by the uploaders, not the server.** The predicate
  sees the bytes already stored, not the incoming object (Feature 008
  A16). The bound is: (uploads that passed the check while the bucket
  was under budget and have not completed) × 25 MiB. Each such upload
  now needs a reservation less than an hour old, so the count is also
  bounded by the remaining photo limits of open Archive events. **One
  holder of the anon key can still open many.**
  - On Pro this is negligible. Even ~1,100 × 25 MiB per event is well
    inside 100 GB.
  - On the free plan, during Feature 008 T6.9, it is not. B plus the
    budget stays under 700 MB, so the room above it is 100-300 MB
    (the 800 MB margin, or the 1 GB limit), which is 4-12 such
    uploads. Keep the test event's window open only while testing, and
    its photo limit just above what the test is about to upload. T6.9
    records the overshoot it actually sees.
  - *Rejected:* counting every open reservation at 25 MiB so the budget
    is exact. It would refuse originals during every upload burst, and
    for up to an hour after abandoned uploads, losing the originals the
    course requires.
- **The bucket's settings belong to the migration.** Every run of the
  file resets the `originals` bucket's `file_size_limit` and MIME list
  to the migration's values. It never sets `public` (it refuses to run
  if the bucket is public). This is deliberate: the limit is a term in
  the overshoot bound, and the MIME list is a safety rule, so both live
  in version control. A change made in the dashboard survives only until
  the file is replayed, which happens when the migration history is
  reset, as it was when the GitHub integration was connected. Then it
  silently reverts. Change them with a new migration.

### Deleting a photo whose original is still uploading

T3.6 reads the reservation's name before it deletes anything. It
deletes the original, confirms it gone (T3.7), deletes the display copy
and then the row, which takes the reservation with it. From then on the
INSERT policy refuses any upload to that name **that it checks**. So
T3.6 checks the name once more after the row is gone and removes
anything that landed in between.

An upload that had already passed its check when the row went can
still land afterwards. Whether Storage checks the policy again when an
upload completes is not documented here (it is the same unknown as
A16). The residual is a deleted photograph's original, left behind only
when the owner deletes a photo during the minute its original is
arriving. The retention sweep (Feature 008 §8c) empties the folder
regardless, and T6.9 step 8 checks that the bucket is empty.

### Deploy order and PostgREST

- **Migration first, today's client.** `submit_photo()` is not
  redefined; the new function calls it. `photos` and `events` gain
  columns that `select("*")` returns harmlessly. The new table is
  invisible to the app. Nothing changes.
- **New client first.** `photo_quality` is absent, which reads as Fast,
  so the client calls `submit_photo()` exactly as today. It calls the
  new function only when the event reads `archive`, which only the same
  migration can make true.
- **The schema-cache moment.** `select("*")` returns a new column as
  soon as it exists, but PostgREST can call a new function only after
  it has reloaded its schema cache. In between, the call fails with
  `PGRST202` **without running**, and the client calls `submit_photo()` with the same
  arguments: a photo without an original. Only `PGRST202` triggers this.
  Any other error came from `submit_photo()` inside the new function,
  so the photo was not created, and the client handles it exactly as
  today. It must not make a second submission.
- **How PostgREST resolves it.** A distinct name with one signature, so
  PostgREST finds it by name; `submit_photo()` keeps its one signature.
  It is **not** an overload of `submit_photo()`: with defaulted
  parameters PostgREST can refuse a call as ambiguous (`PGRST203`), and
  the call refused could be today's deployed client.
- **The old signature.** `attach_photo_original()` never reached
  production, because the migration was not merged. The file drops it
  anyway (`drop function if exists public.attach_photo_original(uuid,
  text, bigint)`), so a copy applied by hand cannot stay callable.
  T3P.19 asserts no function of that name exists.

### Rejected alternatives

- **An attach secret returned by the submission**, its hash stored where
  anonymous callers cannot read it, and required by attach. That closes
  finding 1 too. But it keeps attach and its UPDATE (screens jumping,
  Feature 011), keeps writes open to any name in the folder, and keeps
  closed-early originals as orphans. The reservation is the same secret,
  used as the object's name, and it does more.
- **A separate reserve call after `submit_photo()`.** Anyone who sees
  the photo id over realtime could race the submitter to it.
- **Redefining or overloading `submit_photo()`.** Redefining puts a
  second copy of Feature 007's rules in this file, the drift §1a reason
  1 describes. Overloading risks `PGRST203` for today's client.
- **Keeping the pending name on `photos` and revoking anonymous SELECT on
  that column.** It breaks `select("*")` in `Slideshow.tsx` and
  `slideshow/page.tsx`. Readable, it hands B the name before A's upload
  lands, which is the attack again.
- **Anonymous sign-in for guests, keying originals on `auth.uid()`.**
  The limit is 30 sign-ins per hour per IP address, and a venue is one
  address (PROJECT.md). That puts a new failure in front of every guest
  upload (principle 3).
- **A trigger on `storage.objects` that attaches on upload.** Storage's
  tables belong to Supabase's storage role, and the reservation makes
  attaching unnecessary anyway.

**The free branch has the same flaw.** If R2 is ever built (§3, §3a),
its signing endpoint must sign only a name reserved by the submission,
in the same way, and its attach step goes too.

## 4. Where originals must never be used

State this as a rule because it is easy to violate by accident later:
the slideshow, the review queue, the one-at-a-time view, and all library
grids load `storage_path`. Only an explicit download action loads
`original_path`. *(On Pro, amended 2026-12-01: only an explicit
download, and deletion (T3.6), may read `photo_originals` or the
`originals` bucket, §3b.)* A future thumbnail (Feature 004 design §5, deferred)
would sit below the display copy, giving a ladder of thumb → display →
original, with each screen using the smallest that will do.

(Once display reads are signed, §6, "loads `storage_path`" becomes
"signs `storage_path`" — the rule is unaffected: a screen signs the
display copy, only a download signs the original.)

## 5. Storage accounting and graceful degradation (US-20)

Splitting the stores splits the budget, and the two behave differently
enough that collapsing them into one "storage used" number would
mislead:

| | Budget | Filled by | Pressure |
|---|---|---|---|
| Supabase Storage | 1GB | display copies, every mode | The real constraint — ~1,500 photos across all events |
| Cloudflare R2 | 10GB | originals, Archive mode only | Roomy — ~2,500 originals, and egress is free |

Summing object sizes on demand is slow and unbounded in both stores,
which is why §2 records bytes at upload time. `sum(display_bytes)` and
`sum(original_bytes)` are then cheap enough to show on the manage page
beside the existing counts.

- Show both, labelled by what they mean to the organizer ("photos" vs
  "archived originals") rather than by vendor.
- Warn visibly as either approaches its ceiling (~85%).
- At the Supabase ceiling, uploads genuinely cannot continue — this is
  the one that breaks an event, and it is why the display side still
  needs the warning even though the archive side is now roomy.
- At the R2 ceiling, the signing endpoint (§3a) refuses and the client
  stops attempting step 4. Display copies keep uploading, so the event
  carries on and only the archive stops growing. The organizer sees why;
  the guest sees nothing unusual, because this is not their problem to
  solve.

Both ceilings are enforced server-side — in the RPC and in the signing
endpoint — because the client's view of usage is necessarily stale.

**Amended 2026-11-30 (§1a, "on a paid plan").** With originals in a
private Supabase bucket on Pro, the table above collapses into one
store with a 100 GB allowance. The R2 ceiling's role passes to the
**originals budget**: closed by default, checked before an original is
written, and opened only while the project is on a paid plan. The
"photos" and "archived originals" figures are still shown separately,
because they fill at very different rates. They are no longer
different allowances.

**Amended 2026-12-01 (§3b).** On Pro there is no `original_bytes`. The
originals figure is summed from the objects' own metadata in the
event's folder of the `originals` bucket, the same source the budget
reads, so a guest cannot misstate it. "Summing object sizes on demand
is slow" above was written about R2's API. In Postgres it is one
aggregate over a few thousand rows at a course's scale, which the
budget already runs on every upload. The budget is checked only by the
INSERT policy (and consulted by the submission). Nothing checks it
after an upload, so "in the RPC" above is the free branch's design.

## 6. Privacy

Feature 001 accepted a public-read bucket with unguessable UUID paths,
noting that a photo's file stays fetchable by direct URL until deleted,
and that organizers should be told not to use it for sensitive photos.
That tradeoff was made about 1600px display copies for a proof of
concept.

Archive mode stores **full-resolution photographs of children**. The
exposure would have been the same in kind — an unguessable URL, never
linked — but the consequence of one leaking is meaningfully worse, and
the audience for this app is scouting units.

Choosing R2 resolves this rather than deferring it. R2 buckets are
private by default; originals are written through a presigned PUT (§3a)
and read through a presigned GET that expires. There is no public URL
for an original, so there is nothing to leak that stays valid. Download
links must therefore be minted per request and kept short-lived, and
must never be embedded in a page that gets cached or shared.

### Display copies: decided, and it is not "unchanged"

The previous version of this section said display copies "remain
public-read on Supabase, unchanged", on the grounds that a 1600px copy
of a photo already on a screen in a public room is a smaller exposure
than the 12MP original. That defence does not survive contact with what
public-read actually means here:

- The URL is **permanent**. It outlives the slide, the event, and the
  organizer's attention.
- It survives **rejection**. Feature 001 §3 wrote this down as an
  accepted MVP tradeoff — a rejected photo's file stays fetchable by
  direct URL until someone deletes the photo. The one moderation action
  whose entire purpose is "this should not be visible" does not make it
  un-fetchable.
- It survives **removal from the slideshow**, which Feature 002 US-9
  promises is non-destructive and reversible — true of the row, not of
  the file's reachability.
- It is **not revocable**: once a URL has been seen, copied, put in a
  browser history, or pasted into a group chat, there is no action in
  the app that invalidates it short of deleting the photo.

Against constitution principle 2 — these photographs are the most
sensitive thing the system holds — "smaller than the original" is not a
standard. **Decision: display copies stop being public-read.**

**How: a private Supabase bucket read through signed URLs, not a move to
R2.** §1a argues the store; this is the access-control half of the same
decision, and Supabase wins it for a reason R2 cannot match — the
predicate that decides who may read a display copy is already written,
in SQL, next to the rows it reads:

- Make the `photos` bucket private. Reads go through
  `createSignedUrl(s)`, which is batchable, so a grid page costs one
  call and not one per cell.
- Gate signing with an RLS policy on `storage.objects` that mirrors the
  policy already on `photos` (Feature 002 design §3): the object is
  signable by an anonymous caller only while a `photos` row with that
  `storage_path` is `approved` **and** `in_slideshow`, and by the owning
  organizer at any status.
  **Amended by Feature 009 design §11: the organizer branch must be
  `public.can_moderate_event(p.event_id)`, not
  `organizer_id = auth.uid()`.** A co-approver is neither "an anonymous
  caller" nor "the owning organizer", so under the predicate as
  originally written they could sign only approved, in-slideshow
  objects — meaning every pending photograph in the review queue and
  every rejected one in the Library becomes a broken image on the
  screens whose entire purpose is looking at them. The failure is total
  and arrives silently with a deploy nobody associates with the
  multi-approver feature. The mirrored policy is the same predicate as
  the one on `photos`, which is exactly what this bullet asks for — it
  is only that the predicate on `photos` has since changed. The enforcement point stays RLS, per
  PROJECT.md; no new endpoint, no second copy of the rule, and no
  credentials anywhere near the client.

What that buys is not secrecy from someone standing in the room — the
slideshow is public by design and anyone who can see the screen can see
the photos. It is **revocability and status-gating**: a rejected photo
becomes unfetchable, a photo pulled from the slideshow becomes
unfetchable, a leaked URL dies on its own, and nothing is enumerable or
permanent. That is the exposure the constitution actually objects to.

**Why it is not built in this feature.** It touches the read path of
every screen in the app — slideshow, review queue, one-at-a-time, three
paginated grids — which is the hot path this feature has deliberately
left alone, and it has one genuinely hard problem of its own: a
slideshow runs unattended for hours, so signatures must be re-minted
without anyone present (§1a). Folding that into a feature about quality
modes would put Phases 1-2, which touch neither store's arrangement,
behind it. So it is scheduled as its own feature.

**What happens to the photos already there.** Nothing moves: the objects
stay at `{event_id}/{uuid}.jpg` in the same bucket, and no `photos` row
changes, which is most of why this direction was chosen over relocating
bytes to another vendor. The migration is a bucket flag plus a policy,
not a copy job. But it is not a no-op either, and the follow-on feature
owns these:

- **Every existing public URL stops working at the moment of the flip.**
  That is the point — it is the revocation this decision is for — but it
  means any link previously copied out of the app, pasted into a chat,
  or bookmarked dies. That is acceptable and should be stated to
  organizers rather than discovered by them.
- **Every screen must be converted in the same deploy as the flip**, or
  it shows broken images. This is the one change in this project where
  the code cannot go first and degrade gracefully (PROJECT.md,
  "Migrations and deploy order") — the safe order is code that signs but
  tolerates a still-public bucket, deployed first, then the flip.
- **Signed URLs must not destroy client caching.** A browser caches by
  full URL including query string, so a signature that differs per
  request produces a URL it has never seen: no `ETag` to revalidate
  against, no `immutable` entry to reuse, and therefore a **full 200
  download per slide** — worse than today's `no-cache` + 304 behaviour
  (§1b), and it would undo whatever remedy T2.4 lands on. Mint URLs with
  an expiry rounded to a fixed boundary, so every client in a window
  gets a byte-identical URL, and re-sign on a schedule rather than per
  render.
  Getting this wrong is the one way this privacy change could make the
  projector *less* reliable than leaving it public-read — a bad trade
  however good the privacy is.
- **Photo deletion breaks on the flip, and fails closed.** Added
  2026-10-05, after a fix that this section did not anticipate. The
  delete path now confirms a file is really gone by probing the
  **public** endpoint — the one read path that answers without
  consulting RLS — and deletes the `photos` row only on a confirmed
  "no such object". It has to, because `remove()` returns an empty
  `data` with no error both when it deleted nothing and when the
  object was already absent. The moment the bucket goes private that
  endpoint answers "bucket not found" for every path, so **every probe
  returns "unknown"**: nothing errors, nothing says why, the
  organizer is told to try again, and retrying cannot help.

  Deletion fails safe — no row is destroyed while its file survives —
  but it never completes. And if `remove()` can return an empty `data`
  on a genuine success, which the vendor's own docstring shows as an
  example response, then **deletion becomes permanently inoperative**,
  not merely degraded: the one case that needed the probe is the only
  case left. On a feature whose whole purpose is making rejected
  photographs unfetchable, shipping it alongside a broken delete would
  be a poor result.

  So this feature owns the replacement, in the same change as the
  flip: an **authenticated** existence check made as the owner — a
  signed URL, or the installed `storage-js`'s authenticated
  `exists`/`info` call, whichever that version actually provides —
  which must still tell "no such object" apart from "denied" apart
  from "transport failed", because collapsing those is what makes the
  public probe safe today. See `PROJECT.md`, "Where the data lives",
  which records the coupling, and the banner comment on `probeObject`
  in `src/components/manage/deletePhotos.ts`.
- **The owner SELECT policy added on 2026-10-05 sits *beside* this
  feature's mirrored policy; it is not a draft of it.** Migration
  `20261005000000` added SELECT on `storage.objects` for
  `bucket_id = 'photos'` where the event in the first path segment has
  `organizer_id = auth.uid()`, `to authenticated` — the exact
  predicate of the owner DELETE policy, added so that deletion works
  at all. The policy this section specifies is a different predicate
  (anonymous callers for `approved` + `in_slideshow`; the organizer
  branch being `can_moderate_event()` per Feature 009 §11).
  **Postgres OR-es permissive policies**, so leaving both in place
  means an owner is covered twice and nothing is narrowed — harmless,
  because one predicate implies the other for owners. What would not
  be harmless is assuming the new policy *is* the mirrored one and
  skipping it, which would leave anonymous slideshow viewers and
  co-approvers unable to sign anything. Decide explicitly whether to
  fold `20261005000000`'s policy into the new one or keep it
  alongside, and say which in the migration.

Two things that must not be lost in the handoff:

- **The deferral is now bounded.** Feature 001 §7 listed "private
  storage + signed URLs" as an open non-goal and it stayed open for five
  features. It is no longer a "worth revisiting"; it is decided, and
  what remains is scheduling. `CONSTITUTION.md`'s open decision 1
  records it as such.
- **This does not close Feature 007's byte-level risk.** A private
  bucket changes who may *read*; guests still write directly to Storage
  under a blanket anonymous INSERT policy, so the residual risk 007
  records stays exactly as it recorded it. The fix for that is routing
  guest *writes* through a gated signed URL, the shape §3a uses for R2 —
  still its own change, and not to be mistaken for this one.

## 7. Interaction with bulk ZIP download

Originals are only worth storing if they can be retrieved. The bulk
download deferred since Feature 001 §7 is what makes this feature pay
off, and it is the natural consumer of `original_path`. Not in scope
here, but these two should be scheduled as a pair.
