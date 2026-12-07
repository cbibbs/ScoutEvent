-- Local stand-ins for what Supabase provides. NOT Supabase: this only
-- supplies what supabase/migrations/*.sql reference, so they can apply
-- to a throwaway Postgres. Never run against a real project.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

-- Supabase puts extensions in their own schema and adds it to the API
-- roles' search_path. A security definer function that sets
-- search_path = public therefore cannot see pgcrypto's functions.
create schema extensions;
create extension pgcrypto with schema extensions;
alter role anon set search_path = public, extensions;
alter role authenticated set search_path = public, extensions;
alter role service_role set search_path = public, extensions;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  is_anonymous boolean not null default false
);

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;

create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  -- Hosted Storage's own column (supabase/storage migrations 0062 and later; T3P.30).
  versioning_status text not null default 'DISABLED'
    check (versioning_status in ('DISABLED', 'ENABLED', 'SUSPENDED'))
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz default now(),
  metadata jsonb,
  -- Object versioning, as hosted Storage has it (supabase/storage migrations 0062,
  -- 0065-0067, 0071, 0072; Feature 006 T3P.30). A noncurrent version has
  -- archived_at set; a delete marker is a versioned row with no metadata.
  version text,
  archived_at timestamptz,
  is_delete_marker boolean not null default false,
  is_versioned boolean not null default false
);
-- Hosted Storage's own indexes, which replace the plain unique (bucket_id, name).
-- "One current object per name in a bucket" (Feature 006 design 3b, as corrected by
-- T3P.30) rests on the first two: uniqueness holds per current version only.
create unique index idx_objects_current_version
  on storage.objects (bucket_id, name collate "C") where archived_at is null;
create unique index idx_objects_null_version
  on storage.objects (bucket_id, name collate "C") where not is_versioned;
create unique index objects_bucket_id_name_version_key
  on storage.objects (bucket_id, name collate "C", version) nulls not distinct;
create index idx_objects_delete_markers on storage.objects (bucket_id, name) where is_delete_marker;
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;

create function storage.foldername(name text) returns text[]
language plpgsql immutable as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end $$;

create publication supabase_realtime;

-- Table privileges. Reproduces Supabase's default privileges on schema
-- public: anon, authenticated and service_role get ALL on every table,
-- function and sequence created there later (including table-wide UPDATE
-- on photos). Cases therefore exercise the migration's own grants and
-- revokes against the real baseline, and a grant the migration forgot is
-- not masked by the harness supplying it (design 009 §2b, T2.11).
-- Must come before any migration runs.
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;

grant usage on schema public, auth, storage, extensions
  to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
grant execute on all functions in schema storage to anon, authenticated, service_role;

-- The provider's `realtime` schema, as far as Feature 012's policies on
-- realtime.messages need it (design 012 §4b, §7f). A STUB, not Supabase: copied
-- from the live project's catalogue as the organizer exported it (tasks.md T0.3,
-- 2026-12-07: rows 1-3 and 5). The live table is partitioned (relkind p); this one
-- need not be, because no case depends on partitions.
create schema realtime;
create table realtime.messages (
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false,
  updated_at timestamp without time zone not null default timezone('utc'::text, clock_timestamp()),
  inserted_at timestamp without time zone not null default timezone('utc'::text, clock_timestamp()),
  id uuid not null default gen_random_uuid(),
  binary_payload bytea,
  skip_broadcast boolean not null default false,
  expires_at timestamp without time zone
);
alter table realtime.messages enable row level security;
-- The live grants: anon, authenticated and service_role insert, select and update;
-- postgres (the migrating role) everything. Row-level security is what decides.
grant insert, select, update on realtime.messages to anon, authenticated, service_role;
create function realtime.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')::text;
$$;
grant usage on schema realtime to anon, authenticated, service_role;
grant execute on function realtime.topic() to anon, authenticated, service_role;
