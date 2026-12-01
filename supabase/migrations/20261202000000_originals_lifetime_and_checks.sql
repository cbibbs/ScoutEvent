-- Feature 006, second database migration for originals (Pro path).
-- Implements specs/006-photo-quality-and-originals/ tasks T3P.20, T3P.21
-- and T3P.25 (design §3c: Decisions 1, 2 and 3, "The migration").
-- Additive on top of the six earlier migrations; it edits none of them.
-- No signature changes, so no drop is needed.
--
--   1. originals_upload_allowed(text): a reservation lasts 24 hours, not
--      one (Decision 1). Same signature and body as in
--      20261201000000, except the interval.
--   2. owner_objects_present(text, text[]): the existence check
--      (Decision 3).
--   3. orphan_originals(uuid): the sweep's list (Decision 2).
--
-- The originals bucket's settings (private, size limit, MIME list)
-- still belong to 20261201000000, and are not touched here.
--
-- An object in the originals bucket with no reservation is treated as an
-- orphan by orphan_originals(), and the client deletes it. So a
-- reservation (public.photo_originals row) must never be deleted by hand:
-- it goes away only when its photo is deleted.
--
-- Every statement is idempotent (supabase/README.md).

-- ---------------------------------------------------------------------
-- 1. Decision 1 (T3P.21)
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
             and po.reserved_at > now() - interval '24 hours'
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

-- ---------------------------------------------------------------------
-- 2. Decision 3 (T3.7): which of these objects exist?
--
-- Returns the subset of p_names present in the bucket, as an array
-- (PostgREST silently caps a set at 1,000 rows). Raises 42501 unless
-- every name's first segment is an event the caller owns, by identity,
-- and unless its own owner bypasses RLS: it must never answer "absent"
-- when it could not see.
-- ---------------------------------------------------------------------

create or replace function public.owner_objects_present(p_bucket text, p_names text[])
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_bucket is null or p_bucket not in ('photos', 'originals') then
    raise exception 'unsupported bucket' using errcode = '22023';
  end if;
  if coalesce(pg_catalog.cardinality(p_names), 0) > 1000 then
    raise exception 'too many names' using errcode = '22023';
  end if;
  if not coalesce((select r.rolbypassrls or r.rolsuper from pg_catalog.pg_roles r
                   where r.rolname = current_user), false) then
    raise exception 'existence check cannot see storage' using errcode = '42501';
  end if;
  if exists (select 1 from pg_catalog.unnest(coalesce(p_names, '{}')) n(name)
             where not exists (select 1 from public.events e
                               where e.id::text = (storage.foldername(n.name))[1]
                                 and e.organizer_id = auth.uid())) then
    raise exception 'not the owner of every named event' using errcode = '42501';
  end if;
  return coalesce((select pg_catalog.array_agg(o.name order by o.name)
                     from storage.objects o
                    where o.bucket_id = p_bucket and o.name = any (p_names)), '{}');
end $$;

revoke execute on function public.owner_objects_present(text, text[]) from public, anon, authenticated;
grant execute on function public.owner_objects_present(text, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Decision 2 (T3.6): the originals in an event's folder that no
-- reservation points at. Up to 1,000, sorted, as an array.
-- ---------------------------------------------------------------------

create or replace function public.orphan_originals(p_event_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select r.rolbypassrls or r.rolsuper from pg_catalog.pg_roles r
                   where r.rolname = current_user), false) then
    raise exception 'orphan sweep cannot see storage' using errcode = '42501';
  end if;
  if not exists (select 1 from public.events e
                 where e.id = p_event_id and e.organizer_id = auth.uid()) then
    raise exception 'not the owner of this event' using errcode = '42501';
  end if;
  return coalesce((select pg_catalog.array_agg(x.name order by x.name) from (
            select o.name from storage.objects o
             where o.bucket_id = 'originals'
               and o.name like p_event_id::text || '/%'
               and not exists (select 1 from public.photo_originals po
                               where po.original_path = o.name)
             order by o.name
             limit 1000) x), '{}');
end $$;

revoke execute on function public.orphan_originals(uuid) from public, anon, authenticated;
grant execute on function public.orphan_originals(uuid) to authenticated;
