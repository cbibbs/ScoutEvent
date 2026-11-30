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
  allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz default now(),
  metadata jsonb
);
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

-- Table privileges. Supabase's default privileges would also hand anon
-- and authenticated every right on tables created later in public;
-- that is deliberately NOT reproduced, so a table the migration creates
-- has only the grants the migration itself writes.
grant usage on schema public, auth, storage, extensions
  to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
grant execute on all functions in schema storage to anon, authenticated, service_role;
-- Supabase also grants EXECUTE on new public functions to anon,
-- authenticated and service_role by default.
alter default privileges in schema public grant execute on functions
  to anon, authenticated, service_role;

-- Tables that exist before the migration under test get what Supabase
-- would have given them.
alter default privileges for role postgres in schema public
  grant all on tables to service_role;
