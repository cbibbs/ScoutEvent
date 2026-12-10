# Design: Event Photo Collection & Slideshow

Traces to `requirements.md` in this directory.

> **Superseded in part.** The stack, storage and access-control
> decisions in §1 and §3 below were project-wide decisions that lived
> here only because this was once the only feature. They have been
> promoted to `specs/PROJECT.md`, which is authoritative where the two
> disagree. This document stays as Feature 001's record — later specs
> cite its section numbers, so it is deliberately left intact rather
> than gutted.

## 1. Stack choice

| Concern | Choice | Free-tier limits relied on | Satisfies |
|---|---|---|---|
| App framework | Next.js 16 (App Router, TypeScript) | n/a (open source) | all |
| Hosting | Vercel (Hobby plan) | 100GB bandwidth/mo, unlimited static requests | US-7 |
| Auth | Supabase Auth (magic-link email) | included in Supabase free project | US-1 |
| Database | Supabase Postgres | 500MB DB, project pauses after 1 week idle (free tier) | US-1, US-4, US-6 |
| File storage | Supabase Storage | 1GB storage, 2GB egress/mo | US-3, US-5 |
| Realtime updates | Supabase Realtime (Postgres changes) | included in Supabase free project | US-5 |
| QR codes | `qrcode.react` (client-side canvas/SVG render) | no network call at all | US-2 |
| Client image compression | `browser-image-compression` | n/a (runs in guest's browser) | US-3, US-7 |

**Rationale for one vendor (Supabase) covering auth/DB/storage/realtime:**
fewer moving parts to configure and keep within free limits, and RLS
(row-level security) lets the browser talk to Postgres/Storage directly
— no custom backend server to write, deploy, or pay for, per the
constitution's "no app-specific backend to operate" rule.

**Known free-tier risk:** a Supabase free project pauses after 7 days
with no API activity. Mitigation: document this in the README (organizer
should log in a day or two before the event to "wake" the project), and
optionally add a scheduled GitHub Actions ping (free, 2,000 min/mo) as a
future enhancement — out of scope for MVP but noted in `tasks.md`.

**Next.js 16 specifics.** This project is on Next.js 16, which differs
from older App Router material in ways that affect any code written
against these specs (the repo root `AGENTS.md` says to read
`node_modules/next/dist/docs/` before writing code, for exactly this
reason):

- Route middleware is `src/proxy.ts` exporting `proxy(request)`, not
  `middleware.ts`/`middleware()`.
- A route's `params` is a `Promise` and must be awaited.
- The React Compiler lint rules are enforced: no impure calls in a
  render body, no ref mutation during render, and no synchronous
  `setState` in an effect body (use derived state, a ref, or a real
  subscription callback instead).

## 2. Data model (Postgres, via Supabase migrations)

```sql
-- events
id              uuid primary key default gen_random_uuid()
organizer_id    uuid not null references auth.users(id)
name            text not null
slug            text not null unique          -- URL-safe, e.g. "troop1610-fall-2026"
description     text
event_date      date
upload_starts_at timestamptz
upload_ends_at   timestamptz
moderation_enabled boolean not null default true
slideshow_interval_seconds int not null default 5
created_at      timestamptz not null default now()

-- photos
id              uuid primary key default gen_random_uuid()
event_id        uuid not null references events(id) on delete cascade
storage_path    text not null                 -- path within the "photos" bucket
uploader_name   text
status          text not null check (status in ('pending','approved','rejected'))
width           int
height          int
created_at      timestamptz not null default now()
```

Indexes: `events(slug)` unique (already implied), `photos(event_id, status, created_at)`
for the slideshow/gallery queries.

## 3. Access control (maps to US-1, US-3, US-4, US-6, security notes)

**Postgres RLS on `events`:**
- `select`: allowed to everyone (anon + authenticated) — the guest
  upload and slideshow pages need to read event name/settings by slug.
  Only non-sensitive columns are ever selected by the client for the
  anon case (enforced by only ever querying the specific columns needed,
  not `select *`, in guest-facing code paths).
- `insert`/`update`/`delete`: only where `organizer_id = auth.uid()`.

**Postgres RLS on `photos`:**
- `insert`: allowed to `anon` and `authenticated`, but only via a
  Postgres function `submit_photo(event_id, storage_path, uploader_name)`
  (`security definer`) rather than a raw table insert. The function:
  1. Looks up the event; rejects if `now()` is outside
     `[upload_starts_at, upload_ends_at]` when those are set (US-3).
  2. Sets `status = 'pending'` if `moderation_enabled`, else `'approved'`
     (US-4).
  This keeps the "is upload currently allowed" and "what's the initial
  status" logic in one trusted place instead of duplicating it in RLS
  policy expressions and in client code.
- `select`: `status = 'approved'` rows are selectable by everyone
  (slideshow/public gallery, US-5); all rows for an event are selectable
  by that event's organizer (US-6).
- `update`/`delete`: only the owning organizer (`exists (select 1 from
  events where events.id = photos.event_id and events.organizer_id =
  auth.uid())`) — US-4, US-6.

> **Amended (Feature 009 design §4).** The `photos` `select` and
> `update` predicates are no longer owner-only: each now reads
> `public.can_moderate_event(photos.event_id)`, true for the owning
> organizer **or** for someone holding a place on that event's approver
> link, with the rule defined once in that function instead of being
> restated in each policy. **`delete` is deliberately excluded** — the
> `photos` DELETE policy and the storage DELETE policy stay exactly as
> written here and in Feature 007 §3, owner-only, because deletion is
> the only irreversible action in the app (Feature 009 §0a). The
> `events` line above is likewise unchanged and stays owner-only, which
> is what keeps event settings, the photo limit, the moderation toggle
> and Stop uploads out of a co-approver's reach by construction.

**Storage bucket `photos`:** public-read bucket (object paths are
`event_id/uuid.jpg` — unguessable, not listable by guests since bucket
listing is disabled by policy). Write access restricted to authenticated
+ anon `insert` only, mirroring the "guests never need an account"
requirement, with the actual DB row (and therefore visibility gating)
controlled by the RLS/function above. This is the accepted tradeoff
documented in `requirements.md`'s Security & privacy notes: a rejected
photo's *file* remains fetchable by direct URL even though the app never
links to it, until an organizer deletes it. Acceptable for MVP; a future
hardening pass could move to a private bucket + short-lived signed URLs
issued by an edge function.

> **Amended (Feature 006 design §6, and `CONSTITUTION.md` decision 1).**
> The tradeoff in the paragraph above — "acceptable for MVP" — has been
> re-decided against for production and is **no longer an accepted
> tradeoff**. Constitution principle 2 (these photographs are the most
> sensitive thing the system holds) was written after this paragraph and
> supersedes the weighing behind it. The decision: the bucket becomes
> private, and reads are signed under an RLS policy on `storage.objects`
> mirroring the `photos` policy — so an anonymous caller can sign only
> an `approved` and `in_slideshow` object (as amended by Feature 002
> design §3), and the owning organizer can sign any of their own. That
> ends three things this paragraph accepted: a rejected photo's file
> staying fetchable, a URL that is permanent, and a leak that cannot be
> revoked.
>
> Also re-decided: the "edge function" sketched above is **not** how it
> gets built, and neither is Cloudflare R2. Supabase's own signing under
> RLS needs no new endpoint and no second vendor on the path between the
> projector and its next frame. Feature 006 §1a argues why.
>
> **Not yet built.** Everything in the original paragraph still
> describes the live system. The amendment records that it is a known
> exposure, not a choice.

## 4. Application structure (Next.js App Router)

```
/                         marketing/landing page, sign-in CTA
/login                    organizer sign-in (magic link)
/dashboard                organizer's event list
/dashboard/new            create-event form
/dashboard/[slug]         manage one event: settings, share link + QR,
                          moderation queue, full photo grid
/e/[slug]                 guest upload page (public, no auth)
/e/[slug]/slideshow       public slideshow display (public, no auth)
```

Supabase client:
- `lib/supabase/client.ts` — browser client (anon key) used by guest
  upload, slideshow, and organizer dashboard pages.
- `lib/supabase/server.ts` — server component / route handler client
  (reads the user's session cookie) for pages that need the signed-in
  user server-side (dashboard layout auth guard).

## 5. Guest upload flow (US-3)

1. Guest opens `/e/[slug]`. Page fetches the event by slug (name,
   upload window, moderation flag not needed client-side beyond display).
2. Guest picks/captures photo(s) via `<input type="file" accept="image/*"
   multiple>`. Deliberately **no** `capture` attribute: that forces the
   camera open directly and skips the OS picker's gallery option, which
   guests need just as much as the camera — they may already have the
   photo taken. Leaving `capture` off still offers the camera as one of
   the native picker's choices on mobile.
3. For each file: validate type (`image/*`) and size (≤ 15MB pre-compression,
   configurable constant); reject with inline error if invalid, continue
   with the rest.
4. Compress/resize client-side (`browser-image-compression`, max
   dimension 1920px, target ≈0.8 quality JPEG) — keeps typical uploads
   well under 1MB to stretch the 1GB storage / 2GB egress free tier.
5. Upload to Storage bucket `photos` at `{event_id}/{uuid}.jpg`.
6. Call `submit_photo()` RPC to create the DB row (sets status per
   moderation flag, enforces upload window).
7. Show per-file progress/success/failure in the UI; failures don't block
   other files.

## 6. Slideshow flow (US-5)

1. `/e/[slug]/slideshow` fetches the event (for `slideshow_interval_seconds`)
   and the current list of `approved` photos ordered by `created_at`.
2. Subscribes to Supabase Realtime Postgres changes on `photos` filtered
   to `event_id = <this event>`; on `INSERT`/`UPDATE` where the new row's
   status is `approved`, appends it to the in-memory rotation without a
   page reload.
3. A local timer advances the displayed index every
   `slideshow_interval_seconds`; wraps around; if the list is empty shows
   a "waiting for photos" empty state (US-5's IF clause).
4. Falls back to re-fetching the photo list every 30s if the realtime
   subscription drops, so a screen left running overnight self-heals.

> **Amended by Feature 011 (design §1-§6), 2026-12-01.** Steps 2 and 3
> no longer describe the screen. Step 3's "advances the displayed
> index" was the defect: the photo shown was `photos[tick %
> photos.length]`, so every photo joining or leaving moved the screen
> to an unrelated one. The screen now holds **which photo it is
> showing**, by id, and advances to the next one in playing order,
> which it computes itself from `created_at` and `id` for every row
> from every source, so step 2's append and step 4's re-fetch can no
> longer disagree about order. A change to the list never moves the
> screen, except that a photo leaving while on screen is cut at once
> to the one that would have followed it. Two corrections to step 4:
> the re-fetch runs every 30s whether or not realtime is healthy
> (Feature 008 §2b-i); and for a signed-out screen it is the **only**
> way a removal arrives, because realtime does not send a screen the
> change that takes a row out of its view (Feature 011 §1c, inferred
> from the provider's documentation, ~~not yet observed~~ *observed
> 2026-12-06, Feature 011 T4.3*).

> **Amended by Feature 014 (K5), 2026-12-05; specced, not built.**
> Step 1's list and step 4's re-fetch were silently cut at 1,000 rows,
> the service's default per request (Feature 014 §1b). Step 4 becomes:
> every 30 s, while the screen is in view, read the ids of the photos
> in the slideshow, paged by id with a count on every page so none is
> lost past any cap; fetch full rows only for ids the screen lacks;
> apply the result through the rotation so a removal still reaches
> every screen. A hidden screen does not refresh and catches up at once
> on return; a refresh unanswered for 25 s is abandoned. Step 1 pages
> the same way.

> **Note for the private-bucket change (Feature 006 §6).** Step 1's
> photo list becomes a list of objects that must be *signed* before they
> can be shown, and this screen is the hard case: it runs unattended for
> hours, so a signature expiring at 21:40 in an empty hall must not
> black it out. The 30s poll in step 4 is the natural place to re-mint,
> since it already exists and already self-heals — but that makes the
> screen depend on it for pixels and not just freshness, which it does
> not today. Whatever expiry is chosen has to be longer than the poll's
> worst-case failure window, and a URL long-lived enough to skip
> re-minting entirely is a public URL with extra steps. Design it in
> that feature; it is listed here so it is not discovered there.
> *Added 2026-12-05 (Feature 014 §8):* once Feature 014 is built, the
> poll no longer carries every photo's path. Re-minting must sign from
> the rows the screen already holds, not from the poll's answer.

## 7. Non-goals / deferred (tracked, not built in this feature)

- Bulk ZIP export of an event's photos.
- Private storage + signed URLs. **Amended:** no longer a deferred
  non-goal to weigh later — decided in Feature 006 design §6 (private
  Supabase bucket, RLS-gated signed URLs) and tracked as
  `CONSTITUTION.md` decision 1. Originals took a different route (R2,
  Feature 006 §1a) and that half is specced. The display-copy half is
  decided and unbuilt.
- Scheduled keep-alive ping for the Supabase free project.
- Automated content moderation.

These are listed so future specs can reference them instead of silently
reintroducing scope.
