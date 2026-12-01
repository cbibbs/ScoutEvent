-- Feature 006, database half of originals capture (Pro path).
-- Implements specs/006-photo-quality-and-originals/ tasks T1.1,
-- T3P.1-T3P.4 and T3P.7-T3P.8, and, after the 2026-12-01 cold review,
-- T3P.13-T3P.16 (design §1a "Amended 2026-11-30", §2, §3b, §4, §5).
-- The reservation (design §3b) replaced attach_photo_original(): the
-- submission reserves the original's name, and the upload is the attach.
-- Additive on top of the five earlier migrations; it does not edit any
-- of them. In particular 20261130000000_multiple_approvers.sql narrowed
-- UPDATE on public.photos to the columns status and in_slideshow, and
-- the new photos column below is deliberately NOT added to that grant:
-- display_bytes has no client writer, and no function writes it yet
-- (tasks T3P.9).
--
-- Every statement is idempotent (supabase/README.md).

-- ---------------------------------------------------------------------
-- T1.1 Columns (design §2)
--
-- An original's name is in public.photo_originals (below), not on photos:
-- {event_id}/{uuid}, bucket-relative like storage_path, with no extension
-- (the content type is in the object's metadata). Nothing may build a
-- public URL from it: the bucket is not public.
-- ---------------------------------------------------------------------

alter table public.events
  add column if not exists photo_quality text not null default 'fast'
    check (photo_quality in ('fast', 'sharp', 'archive'));

alter table public.photos
  add column if not exists display_bytes bigint;

-- attach_photo_original() was replaced by the reservation below. The
-- file was never applied anywhere, but a copy applied by hand must not
-- stay callable, so drop the old signature explicitly.
drop function if exists public.attach_photo_original(uuid, text, bigint);

-- ---------------------------------------------------------------------
-- T3P.1 The private originals bucket
--
-- Created private, and the migration FAILS if the bucket is public: one
-- wrong flag would make every original fetchable by URL. An existing
-- bucket is never flipped here, because quietly changing it would hide
-- the fact that something made it public. The size limit is modest on
-- purpose: with the budget check below, overshoot is bounded by uploads
-- in flight times this limit (tasks T3P.3).
--
-- Every run of this file resets the bucket's file_size_limit and MIME
-- list to the values below, and never touches `public` (it refuses to
-- run if the bucket is public). That is deliberate: the limit is a term
-- in the overshoot bound and the MIME list is a safety rule, so both
-- live in version control. A change made in the dashboard survives only
-- until this file is replayed (as when the migration history is reset),
-- then silently reverts. Change them with a new migration, never in the
-- dashboard.
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('originals', 'originals', false, 25 * 1024 * 1024,
        array['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'])
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from storage.buckets
             where id = 'originals' and public is distinct from false) then
    raise exception 'bucket originals is public; refusing to continue (originals must stay private)';
  end if;
end $$;

update storage.buckets
  set file_size_limit = 25 * 1024 * 1024,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
  where id = 'originals';

-- ---------------------------------------------------------------------
-- T3P.2 The originals budget: a byte ceiling, not a flag
--
-- One row, default 0 (closed). Operator-set, from the SQL editor or
-- service role:  update public.originals_budget set bytes = <n>;
-- anon and authenticated get no privilege at all (Supabase's default
-- privileges grant them everything on a new table, so revoke), and RLS
-- is on with no policy as a second lock. The predicate reads it as its
-- owner.
-- `on conflict do nothing`: re-running this file never resets a budget
-- an operator has opened.
-- ---------------------------------------------------------------------

create table if not exists public.originals_budget (
  singleton boolean primary key default true check (singleton),
  bytes     bigint  not null default 0 check (bytes >= 0)
);

alter table public.originals_budget enable row level security;
revoke all on public.originals_budget from public, anon, authenticated;

insert into public.originals_budget (singleton, bytes) values (true, 0)
  on conflict (singleton) do nothing;

-- ---------------------------------------------------------------------
-- T3P.13 Reservations (design 3b)
--
-- One row per photo that may have an original: the server-chosen,
-- bucket-relative object name {event_id}/{uuid}. Only
-- submit_photo_with_original() writes it. Anonymous callers have no
-- privilege at all; the event's owner may read, by identity (never
-- can_moderate_event(): design 1a). Not in the realtime publication.
-- ---------------------------------------------------------------------

create table if not exists public.photo_originals (
  photo_id      uuid primary key references public.photos (id) on delete cascade,
  original_path text not null unique
                check (original_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  reserved_at   timestamptz not null default now()
);

alter table public.photo_originals enable row level security;
revoke all on public.photo_originals from public, anon, authenticated;
grant select on public.photo_originals to authenticated;

drop policy if exists "owners read their event reservations" on public.photo_originals;
create policy "owners read their event reservations"
  on public.photo_originals for select
  to authenticated
  using (
    exists (
      select 1 from public.photos p
      join public.events e on e.id = p.event_id
      where p.id = photo_originals.photo_id
        and e.organizer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------
-- T3P.3, T3P.8, T3P.15, T3P.16 The INSERT predicate and policy
--
-- security definer, search_path pinned to empty, everything
-- schema-qualified (Feature 009 design §2a). An upload is admitted only
-- if ALL of these hold:
--   * the executing role bypasses RLS (T3P.8, below);
--   * a reservation for exactly this name exists, is under an hour old,
--     belongs to a photo of the event in the name's first path segment,
--     and that event is Archive, not paused, and inside its upload
--     window (T3P.15, design §3b). So a guest can write only a name the
--     server chose when it accepted their photo. One object per name is
--     Storage's own unique (bucket_id, name) index; there is no UPDATE
--     policy, so nothing can be overwritten;
--   * the bytes already stored in the originals bucket are below the
--     budget. They are summed from the objects' own metadata, so orphans
--     (objects with no reservation) count. An object with no size in its
--     metadata counts as the bucket's file_size_limit, or as the whole
--     budget if the bucket has none: fail closed (T3P.16).
-- The incoming object's size is not visible to the policy (Feature 008
-- A16), so the budget can be overshot by (uploads that passed this check
-- while under budget and have not completed) x (the bucket's per-object
-- limit, 25 MiB). Each needs a reservation under an hour old, so that
-- count is bounded by the remaining photo limits of open Archive events;
-- one holder of the anon key can still open many (design §3b, "The
-- budget"). This check is the only gate: nothing re-checks the budget
-- after the upload. submit_photo_with_original() also consults it, so a
-- guest at a closed or full budget is not told to send an original.
-- A missing budget row, or an unreadable event, makes the result null or
-- false: refused.
-- Fail closed (design §1a, T3P.8): the sum runs as the function's owner,
-- and an owner that does not bypass RLS on storage.objects would see
-- fewer objects than exist (0, for the migration owner) and the budget
-- would never fill. So it refuses unless current_user (the owner,
-- inside security definer) has rolbypassrls or rolsuper. A missing
-- pg_roles row gives null: refused.
-- ---------------------------------------------------------------------

create or replace function public.originals_upload_allowed(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select r.rolbypassrls or r.rolsuper from pg_catalog.pg_roles r
          where r.rolname = current_user)
     and exists (
           select 1 from public.photo_originals po
           join public.photos p on p.id = po.photo_id
           join public.events e on e.id = p.event_id
           where po.original_path = p_name
             and po.reserved_at > now() - interval '1 hour'
             and e.id::text = (storage.foldername(p_name))[1]
             and e.photo_quality = 'archive'
             and not e.uploads_paused
             and (e.upload_starts_at is null or now() >= e.upload_starts_at)
             and (e.upload_ends_at   is null or now() <= e.upload_ends_at)
         )
     and (select coalesce(sum(coalesce((o.metadata ->> 'size')::bigint,
                                       (select b.file_size_limit from storage.buckets b
                                         where b.id = 'originals'),
                                       (select g.bytes from public.originals_budget g))), 0)
          from storage.objects o
          where o.bucket_id = 'originals')
         < (select b.bytes from public.originals_budget b);
$$;

revoke execute on function public.originals_upload_allowed(text) from public, anon, authenticated;
grant execute on function public.originals_upload_allowed(text) to anon, authenticated;

drop policy if exists "anyone can upload originals while the budget is open" on storage.objects;
create policy "anyone can upload originals while the budget is open"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'originals'
    and public.originals_upload_allowed(storage.objects.name)
  );

-- ---------------------------------------------------------------------
-- T3P.4 SELECT and DELETE: the event's owner, by identity, and nothing
-- else. Never can_moderate_event(): co-approvers review display copies
-- and have no reason to read or delete an original (Feature 009 §0a;
-- PROJECT.md, Access control rule 2). Same shape as 20261005000000.
-- These sit beside the photos-bucket policies; they do not replace them.
-- ---------------------------------------------------------------------

drop policy if exists "organizers read their event originals" on storage.objects;
create policy "organizers read their event originals"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'originals'
    and exists (
      select 1 from public.events e
      where e.id::text = (storage.foldername(storage.objects.name))[1]
        and e.organizer_id = auth.uid()
    )
  );

drop policy if exists "organizers delete their event originals" on storage.objects;
create policy "organizers delete their event originals"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'originals'
    and exists (
      select 1 from public.events e
      where e.id::text = (storage.foldername(storage.objects.name))[1]
        and e.organizer_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------
-- T3.1 (superseded), T3P.5, T3P.14 submit_photo_with_original() (design 3b)
--
-- Replaces attach_photo_original(), which is gone (dropped at the top of
-- this file). In Archive mode the guest submits through this function
-- instead of submit_photo(), with the same five arguments, and uploads
-- the original to the name it returns. The reservation records which
-- photo the object belongs to, so there is no third step and no UPDATE
-- of photos.
--
-- Calls public.submit_photo(), unchanged, so every Feature 007 rule runs
-- by the same code and its refusals reach the caller with the same
-- messages. Then, in its own exception block so that nothing below can
-- undo the photo (US-19), it reserves the original's name: only if the
-- event is Archive and originals_upload_allowed() agrees right now.
-- Otherwise it returns null: no original for this photo.
-- ---------------------------------------------------------------------

create or replace function public.submit_photo_with_original(
  p_event_id uuid,
  p_storage_path text,
  p_uploader_name text default null,
  p_width int default null,
  p_height int default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photo public.photos;
  v_path  text;
begin
  v_photo := public.submit_photo(p_event_id, p_storage_path,
                                 p_uploader_name, p_width, p_height);
  begin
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
end;
$$;

revoke execute on function public.submit_photo_with_original(uuid, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.submit_photo_with_original(uuid, text, text, integer, integer)
  to anon, authenticated;
