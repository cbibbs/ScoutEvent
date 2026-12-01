-- Feature 006, database half of originals capture (Pro path).
-- Implements specs/006-photo-quality-and-originals/ tasks T1.1, T3.1,
-- T3P.1-T3P.5 (design §1a "Amended 2026-11-30", §2, §3, §4, §5).
-- Additive on top of the five earlier migrations; it does not edit any
-- of them. In particular 20261130000000_multiple_approvers.sql narrowed
-- UPDATE on public.photos to the columns status and in_slideshow, and
-- the new photos columns below are deliberately NOT added to that grant:
-- only attach_photo_original() (security definer) writes them.
--
-- Every statement is idempotent (supabase/README.md).

-- ---------------------------------------------------------------------
-- T1.1 Columns (design §2)
--
-- original_path holds a path inside the private `originals` bucket,
-- {event_id}/{uuid}.{ext}, bucket-relative like storage_path. Nothing
-- may build a public URL from it: the bucket is not public.
-- ---------------------------------------------------------------------

alter table public.events
  add column if not exists photo_quality text not null default 'fast'
    check (photo_quality in ('fast', 'sharp', 'archive'));

alter table public.photos
  add column if not exists original_path text,
  add column if not exists original_bytes bigint,
  add column if not exists display_bytes bigint;

-- ---------------------------------------------------------------------
-- T3P.1 The private originals bucket
--
-- Created private, and the migration FAILS if the bucket is public: one
-- wrong flag would make every original fetchable by URL. An existing
-- bucket is never flipped here, because quietly changing it would hide
-- the fact that something made it public. The size limit is modest on
-- purpose: with the budget check below, overshoot is bounded by uploads
-- in flight times this limit (tasks T3P.3).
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
-- is on with no policy as a second lock. The predicate and
-- attach_photo_original() read it as their owner.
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
-- T3P.3 The INSERT predicate and policy
--
-- security definer, search_path pinned to empty, everything
-- schema-qualified (Feature 009 design §2a). The bytes already stored
-- are summed from the objects' own metadata, so orphans (objects with
-- no photos row) count. The incoming object's size is not visible to
-- the policy, so the cap can be overshot by (uploads in flight) x
-- (the bucket's per-object limit). A missing budget row, or an
-- unreadable event, makes the result null or false: refused.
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
           select 1 from public.events e
           where e.id::text = (storage.foldername(p_name))[1]
             and e.photo_quality = 'archive'
             and not e.uploads_paused
             and (e.upload_starts_at is null or now() >= e.upload_starts_at)
             and (e.upload_ends_at   is null or now() <= e.upload_ends_at)
         )
     and (select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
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
-- T3.1, T3P.5 attach_photo_original() (design §3, §5)
--
-- The only writer of original_path / original_bytes. Guests are
-- anonymous and cannot update photos, so this runs as its owner and
-- trusts none of its arguments. Refuses, each with its own message:
--   * a size that is null or negative;
--   * an unknown photo;
--   * a photo that already has an original (write once);
--   * a photo older than an hour (only the uploader's own recent photo);
--   * a path that is not {this photo's event_id}/{one segment} naming an
--     object that exists in the originals bucket (so not another event's
--     folder, not another bucket's object, not a made-up name);
--   * the ceiling, checked here as well as at the INSERT: the bytes in
--     the bucket other than this object must still be below the budget.
--     The object itself is already counted in the bucket, so excluding
--     it is what lets the last in-flight upload be recorded (the
--     overshoot the INSERT policy already allows) while a closed budget
--     (0) refuses everything.
-- ---------------------------------------------------------------------

create or replace function public.attach_photo_original(
  p_photo_id uuid,
  p_storage_path text,
  p_bytes bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photo  public.photos;
  v_budget bigint;
  v_others bigint;
begin
  -- Fail closed (T3P.8): the budget sum below is only true if this role
  -- sees every row of storage.objects.
  if not coalesce((select r.rolbypassrls or r.rolsuper from pg_catalog.pg_roles r
                   where r.rolname = current_user), false) then
    raise exception 'originals budget cannot be checked: owner does not bypass row-level security';
  end if;

  if p_bytes is null or p_bytes < 0 then
    raise exception 'invalid original size';
  end if;

  select * into v_photo from public.photos where id = p_photo_id for update;
  if not found then
    raise exception 'photo not found';
  end if;

  if v_photo.original_path is not null then
    raise exception 'original already attached';
  end if;

  if v_photo.created_at <= now() - interval '1 hour' then
    raise exception 'attach window has closed';
  end if;

  if p_storage_path is null
     or p_storage_path !~ ('^' || v_photo.event_id::text || '/[^/]+$')
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'originals' and o.name = p_storage_path) then
    raise exception 'original path is not valid for this photo';
  end if;

  select b.bytes into v_budget from public.originals_budget b;
  select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into v_others
    from storage.objects o
    where o.bucket_id = 'originals' and o.name <> p_storage_path;
  if v_budget is null or v_others >= v_budget then
    raise exception 'originals budget is closed or full';
  end if;

  update public.photos
     set original_path = p_storage_path, original_bytes = p_bytes
   where id = p_photo_id;
end;
$$;

revoke execute on function public.attach_photo_original(uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.attach_photo_original(uuid, text, bigint) to anon, authenticated;
