# ScoutEvent

Collect photos from event participants via a link/QR code and show them
as a live slideshow — built entirely on free tiers of Supabase and
Vercel, inspired by [dropevent.com](https://dropevent.com/).

This project is developed spec-first: see [`specs/CONSTITUTION.md`](specs/CONSTITUTION.md)
for the process, and [`specs/001-photo-collection-slideshow/`](specs/001-photo-collection-slideshow/)
for the requirements/design/tasks behind everything currently built.

## How it works

- An **organizer** signs in (email magic link, no password) and creates
  an event.
- The event gets a **guest upload link** and a **slideshow link**, both
  shown with a QR code on the organizer's dashboard.
- **Guests** open the upload link on their phone — no account, no app —
  and add photos. Photos are compressed in the browser before upload.
- If the organizer turned on moderation, photos wait for approval before
  they're public; otherwise they appear immediately.
- The **slideshow link** is meant for a TV/screen at the event: it's a
  full-screen, auto-advancing, self-updating gallery of approved photos.

## Stack

Next.js (App Router) on Vercel's free Hobby plan, with Supabase's free
project tier providing auth, Postgres, storage, and realtime — see
[`specs/001-photo-collection-slideshow/design.md`](specs/001-photo-collection-slideshow/design.md)
for the reasoning and the full data model.

## Setting up Supabase (one-time)

1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase dashboard, open **SQL Editor** and run each file in
   [`supabase/migrations/`](supabase/migrations/) in filename order (each
   is a one-time migration, applied once and never edited after — see
   that folder for the current list). The first,
   [`20260913000000_init.sql`](supabase/migrations/20260913000000_init.sql),
   creates the `events`/`photos` tables, their Row Level Security
   policies, the `submit_photo()` function guests use to upload, and the
   public `photos` storage bucket. Later ones are additive on top of it.
3. The `photos` storage bucket gets an 8MB **file size limit**, set by
   `20260921000000_upload_abuse_protection.sql` via `update
   storage.buckets set file_size_limit = ...` — so an oversized object is
   refused by Supabase Storage itself, not only by the browser upload
   form (`UploadForm` already rejects anything over 15MB client-side,
   which anything calling Storage directly can ignore —
   specs/007-upload-abuse-protection/design.md §3). `storage.buckets` is
   an ordinary table, so this is set by the migration you already ran in
   step 2, not a separate dashboard click to remember; this step is just
   documenting what that migration does. (To change the limit later,
   either edit and re-run that `update` statement or use **Storage →
   photos → Edit bucket → File size limit** in the dashboard — both write
   the same column.)
4. In **Project Settings → API**, copy the **Project URL** and the
   **anon public** key.
5. In **Authentication → URL Configuration**, add your app's URL (e.g.
   `http://localhost:3000` for local dev, plus your Vercel URL once
   deployed) to the redirect allow-list — the magic-link email links back
   to `/auth/callback` on whichever origin sent the sign-in request.
6. In **Authentication → Email Templates → Magic Link**, set the subject
   to `Your ScoutEvent sign-in link` and paste in
   [`supabase/templates/magic-link.html`](supabase/templates/magic-link.html).
   Out of the box the email arrives with the subject "Magic Link" and no
   sign of what it's for, which organizers understandably ignore. Note
   the sender address stays Supabase's until you configure custom SMTP
   (see below) — the app's sign-in page tells people to expect that.
   If you change the subject here, change it on `/login` too; the page
   quotes it so people know what to look for.

7. In **Authentication → Providers**, switch on **Allow anonymous
   sign-ins**. This is what lets a co-approver take a place from a
   reviewer link with no account and no email; it cannot be set from SQL.
   **Switch it on only after
   [`20261130000000_multiple_approvers.sql`](supabase/migrations/20261130000000_multiple_approvers.sql)
   is applied**: that migration stops an anonymous session from creating
   events, and until it is live the setting would let anyone holding the
   public key do so. Anonymous sign-ins are rate limited (30 an hour per
   IP address by default, adjustable under **Authentication → Rate
   Limits**), and a venue shares one address, so a rehearsal that
   repeatedly claims places can reach it.

### Reviewer links (several people reviewing one event)

An event's owner can give a **reviewer link** to staff so they can review
photos without an account. It is made in the owner's event page under
"Reviewer link", and looks like `https://<your site>/approve/<token>`.

- `20261130000000_multiple_approvers.sql` adds the tables
  `event_approver_links` (one link per event, readable only by the owner)
  and `event_approvers` (who holds a place), the functions that make,
  preview and claim a link, and the `can_moderate_event()` check that the
  `photos` read and update policies now use. It also limits updates on
  `photos` to the `status` and `in_slideshow` columns. Deleting photos and
  changing event settings stay with the owner alone.
- Opening the link shows the event's name and the places left. Nothing is
  used up until the person presses the button, which signs them in
  anonymously (unless they already have a session) and takes a place.
  Pressing it again on the same device takes no second place.
- The owner sets how many places a link has (1 to 20, default 4), sees how
  many are taken, can **Replace link** (the old link stops working and
  everyone using it needs the new one) or **Stop sharing**.
- A signed-in organizer who opens a reviewer link is told why they cannot
  take a place and is not signed out. To help review someone else's event
  they use a private window.
- If the migration is not applied yet, the panel says reviewer links are
  not available yet and the rest of the page works as before.

## Running locally

```bash
cp .env.example .env.local
# fill in NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY

npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Layout check

```bash
npm run test:layout
```

Phone and desktop layout checks in Playwright (five viewport projects).
It uses the Chrome already in the dev container (`/opt/pw-browsers/chromium`;
set `SCOUTEVENT_CHROME` to use another binary), so nothing is downloaded.
It builds the app in fixture mode and drives fixture pages with synthetic
data. It never contacts the live Supabase project: fixture routes exist
only in a build made with `SCOUTEVENT_FIXTURES=1`, that build's Supabase
URL is a `.invalid` host, and the browser fails any request to any other
host. No sign-in is needed.

## Deploying (Vercel free tier)

1. Push this repo to GitHub.
2. In [Vercel](https://vercel.com), import the repo (Hobby/free plan).
3. Add the same two environment variables from `.env.local` under the
   project's **Settings → Environment Variables**.
4. Deploy. Every push to the main branch redeploys automatically.
5. Add the deployed URL to Supabase's auth redirect allow-list (see step
   4 above) so magic-link sign-in works in production too.

## Free-tier limits to be aware of

This app is designed to stay inside the free tiers of both providers at
the scale of a scout troop / small organization running a handful of
events at a time. Keep an eye on these as usage grows:

| Limit | Free tier | What happens as you approach it |
|---|---|---|
| Supabase database | 500MB | Event/photo metadata is tiny (a few hundred bytes per photo row); this is very unlikely to bind before storage does. |
| Supabase storage | 1GB | Guest photos are compressed client-side to ~0.6MB max before upload (see `UploadForm`), so this is roughly 1,500-1,800 photos **across every event you have ever created**. Delete old events' photos from the dashboard to free space — note that rejecting a photo does *not* free its file, and deleting an event deletes its rows but leaves its files in the bucket, so delete the photos (or the event's storage folder) first. Each event also has its own `photo_limit` (default 500, raisable per event from its Settings) so one event can't consume what every other event depends on — see `specs/007-upload-abuse-protection/`. |
| Supabase egress | 5GB/mo, plus a separate 5GB/mo for CDN-cached bytes (verified 2026-10-04) | The old figure here (2GB) and the old explanation were both wrong. Photos are served with an `ETag`, so a screen that has already shown a photo re-requests it and gets a zero-byte `304` — an all-day projector costs roughly *one pass* over the library, not one per pass. What actually drives egress is the number of **different people** watching: each viewer costs (distinct photos they see) × (~0.4MB). Fifty people on their phones costs far more than one screen running all day. See `specs/008-event-readiness-testing/` for the full model and the measurements behind it. |
| Supabase auth emails | A few per hour on the built-in mail service | This is the one most likely to bite you, because it fails *silently* — the app says "link sent" and the email simply never arrives, which looks like a broken app rather than a throttle. Only organizers ever receive email (guests never sign in), so it's rarely hit, but if several people sign in at once, configure custom SMTP under **Authentication → Settings → SMTP** with any provider's free tier. That also replaces Supabase's sender address with your own, which is the part the Magic Link template can't fix. |
| Supabase project pause | Auto-pauses after 7 days with no API activity | Sign in / open the dashboard a day or two before your event to make sure the project is awake. Restoring a paused project just takes one dashboard click. |
| Vercel bandwidth | 100GB/mo (Hobby) | Far above what a photo-collection app for one event needs; only a concern if the app gets wide public use. |

If any of these become a real constraint, the fix is almost always
"delete old events' photos" or "wake the Supabase project," not a code
change.

## Cleaning up orphaned photo files

An *orphan* is a file in the `photos` bucket with no `photos` row. They
come from photo deletions made before
`20261005000000_storage_select_policy_for_delete.sql` reached production
on 2026-11-30 — despite its October filename, every in-app deletion
before that date left the file behind — from guest uploads Storage accepted but `submit_photo()`
then refused, and from **deleting an event**: the storage DELETE policy
requires the event to still exist, so files under a deleted event can
never be removed through the app, only from the dashboard. (The step 1
query finds these too: their `photos` rows are gone with the event.)
The app has no screen for them — the fix stops new ones, it does not find
old ones. Orphans are still publicly fetchable by URL, so
clear them.

1. **Find them.** In **SQL Editor** (runs as `postgres`, so RLS does not
   hide anything):

   ```sql
   select o.name, o.created_at, (o.metadata->>'size')::bigint as bytes
   from storage.objects o
   where o.bucket_id = 'photos'
     and o.created_at < now() - interval '1 hour'   -- skip uploads in flight
     and not exists (select 1 from public.photos p where p.storage_path = o.name)
   order by o.created_at;
   ```

2. **Delete them in the dashboard**: **Storage → photos →** open the
   event's folder (`name` above is `{event_id}/{file}.jpg`), tick the files,
   **Delete**. Do **not** `delete from storage.objects` in SQL: that removes
   the bookkeeping row but not the stored bytes, which would hide the
   orphan from step 1 while still serving it and still counting against
   the 1GB.

3. **Check it worked**: a cache-busted request for the file should now be
   `400` (not `200`) —
   `curl -sI "<your NEXT_PUBLIC_SUPABASE_URL>/storage/v1/object/public/photos/<name>?x=$RANDOM"`
   (substitute the value from `.env.local`; it is not set in a plain shell
   unless you export it).

The opposite problem — a `photos` row whose file is missing (shown as a
broken image) — is found with:

```sql
select p.id, p.event_id, p.storage_path
from public.photos p
where not exists (
  select 1 from storage.objects o
  where o.bucket_id = 'photos' and o.name = p.storage_path
);
```

While the bucket is public, deleting such a photo again from Manage Event
finishes the job: the app asks the public endpoint, sees the file is
already gone, and removes the record. This depends on the bucket being
public. Once Feature 006 makes it private that check stops working, and a
broken-image photo will report that its state could not be confirmed; at
that point delete the row from the SQL Editor instead. (Deleting a photo
that another tab already deleted is not this case; the app now recognises
it and reports it as deleted.)

## Project structure

```
specs/                    Requirements/design/tasks (read this first)
supabase/migrations/      SQL to run once in your Supabase project
supabase/templates/       Auth email templates to paste into the dashboard
src/app/(site)/           Landing page, organizer login, dashboard
src/app/e/[slug]/         Public guest upload + slideshow pages
src/app/auth/callback/    Magic-link session exchange
src/proxy.ts              Auth guard for /dashboard (Next.js 16's
                           replacement for middleware.ts)
src/lib/supabase/         Browser/server Supabase clients + hand-written
                           Database types
src/components/           Client components (upload form, photo grid,
                           slideshow, share/QR panel, settings form)
```

## Known limitations (by design, for the MVP)

See "Out of scope" and "Security & privacy notes" in
[`specs/001-photo-collection-slideshow/requirements.md`](specs/001-photo-collection-slideshow/requirements.md) —
notably: no guest accounts (so abuse relies on unguessable file paths +
organizer moderation, not access control), no bulk ZIP download yet, and
the storage bucket is public-read rather than using signed URLs.
