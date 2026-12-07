-- Test helpers, schema t. Everything here is plpgsql so it can be
-- created before the tables it mentions exist (the red phase).

create schema if not exists t;
grant usage on schema t to anon, authenticated;

-- Fixed ids so cases read like prose.
--  users:  O owner of E1 (account)     O2 owner of E2 (account)
--          N  account, no membership   A, B, C anonymous sessions
--          X  anonymous, no membership
--  events: E1 (owner O), E2 (owner O2)
create or replace function t.id(n text) returns uuid language sql immutable as $$
  select case n
    when 'O'  then '00000000-0000-0000-0000-0000000000a1'
    when 'O2' then '00000000-0000-0000-0000-0000000000a2'
    when 'N'  then '00000000-0000-0000-0000-0000000000a3'
    when 'A'  then '00000000-0000-0000-0000-0000000000b1'
    when 'B'  then '00000000-0000-0000-0000-0000000000b2'
    when 'C'  then '00000000-0000-0000-0000-0000000000b3'
    when 'X'  then '00000000-0000-0000-0000-0000000000b4'
    when 'E1' then '00000000-0000-0000-0000-0000000000e1'
    when 'E2' then '00000000-0000-0000-0000-0000000000e2'
    when 'p_pending'  then '00000000-0000-0000-0000-000000000001'
    when 'p_shown'    then '00000000-0000-0000-0000-000000000002'
    when 'p_hidden'   then '00000000-0000-0000-0000-000000000003'
    when 'p_rejected' then '00000000-0000-0000-0000-000000000004'
    when 'q_pending'  then '00000000-0000-0000-0000-000000000011'
    when 'q_shown'    then '00000000-0000-0000-0000-000000000012'
  end::uuid
$$;

-- Become a signed-in session: t.login('O') = account, t.login('A', true)
-- = anonymous-sign-in session. Both carry the authenticated role.
create or replace function t.login(who text, anonymous boolean default false)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', t.id(who), 'role', 'authenticated',
                      'is_anonymous', anonymous)::text, true);
  set local role authenticated;
end $$;

-- A visitor with no session at all (the public slideshow, a guest).
create or replace function t.visitor() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

create or replace function t.reset() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function t.ok(cond boolean, msg text) returns void
language plpgsql as $$
begin
  if cond is not true then
    raise exception 'ASSERT FAILED: %', msg;
  end if;
end $$;

create or replace function t.scalar(q text) returns text language plpgsql as $$
declare r text;
begin
  execute q into r;
  return r;
end $$;

-- Assert a query's single value. Reports actual vs expected.
create or replace function t.eq(q text, expected text, msg text) returns void
language plpgsql as $$
declare r text;
begin
  execute q into r;
  if r is distinct from expected then
    raise exception 'ASSERT FAILED: % (expected %, got %)', msg, expected, r;
  end if;
end $$;

-- Assert that running q raises an error whose message matches pattern.
create or replace function t.throws(q text, pattern text, msg text) returns void
language plpgsql as $$
declare ok boolean := false; got text;
begin
  begin
    execute q;
  exception when others then
    got := sqlerrm;
    ok := true;
  end;
  if not ok then
    raise exception 'ASSERT FAILED: % (expected an error matching "%", got none)', msg, pattern;
  end if;
  if got !~* pattern then
    raise exception 'ASSERT FAILED: % (expected an error matching "%", got "%")', msg, pattern, got;
  end if;
end $$;

-- A membership: link on E1 (limit 2) with A holding a place, and a link
-- on E2 (limit 4) with nobody. Run as the superuser.
create or replace function t.seed_members() returns void language plpgsql as $$
begin
  execute $q$insert into public.event_approver_links (event_id, token, place_limit)
    values (t.id('E1'), 'tok-e1', 2), (t.id('E2'), 'tok-e2', 4)$q$;
  execute $q$insert into public.event_approvers (event_id, approver_id)
    values (t.id('E1'), t.id('A'))$q$;
end $$;

-- Feature 006 (originals). Every condition of the originals INSERT policy
-- satisfied for E1: archive quality, window unset (open), not paused, and
-- a budget of 1,000,000 bytes. Cases then break exactly one thing.
create or replace function t.open_originals() returns void language plpgsql as $$
begin
  execute $q$update public.events set photo_quality = 'archive' where id = t.id('E1')$q$;
  execute $q$update public.originals_budget set bytes = 1000000$q$;
end $$;

-- A guest-style upload into the originals bucket, as whoever is logged in.
create or replace function t.put(p_name text, p_size bigint default 100) returns void
language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
    values ('originals', p_name, jsonb_build_object('size', p_size));
end $$;

-- An object that is already there (run as the superuser): an orphan, or
-- one whose photo row exists, the bucket cannot tell.
create or replace function t.seed_object(p_bucket text, p_name text, p_size bigint)
returns void language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
    values (p_bucket, p_name, jsonb_build_object('size', p_size));
end $$;

-- Feature 006 (reservations). Inserts a reservation as the superuser for
-- a photo (named as in t.id, e.g. 'p_shown'), at p_path or, by default,
-- {that photo's event}/{a fresh uuid}. Returns the name. Dynamic SQL so
-- this file loads before public.photo_originals exists.
create or replace function t.reserve(p_photo text, p_path text default null)
returns text language plpgsql as $$
declare v_name text;
begin
  execute $q$select coalesce($2, p.event_id::text || '/' || gen_random_uuid()::text)
               from public.photos p where p.id = t.id($1)$q$
    into v_name using p_photo, p_path;
  if v_name is null then
    raise exception 't.reserve: no such photo %', p_photo;
  end if;
  execute $q$insert into public.photo_originals (photo_id, original_path)
               values (t.id($1), $2)$q$ using p_photo, v_name;
  return v_name;
end $$;

-- Feature 006 (submission). Calls public.submit_photo_with_original as
-- whoever is logged in, with a fresh display path in the event's folder,
-- and returns the result (the reserved name, or null). Dynamic SQL so
-- this file loads before the function exists.
create or replace function t.submit_original(p_event text default 'E1')
returns text language plpgsql as $$
declare v_name text;
begin
  execute $q$select public.submit_photo_with_original($1,
               $1::text || '/' || gen_random_uuid()::text || '.jpg')$q$
    into v_name using t.id(p_event);
  return v_name;
end $$;

-- Assert that running q raises an error with this SQLSTATE (T3P.24).
create or replace function t.throws_state(q text, state text, msg text) returns void
language plpgsql as $$
declare got text := null;
begin
  begin
    execute q;
  exception when others then
    got := sqlstate;
  end;
  if got is null then
    raise exception 'ASSERT FAILED: % (expected SQLSTATE %, got no error)', msg, state;
  end if;
  if got <> state then
    raise exception 'ASSERT FAILED: % (expected SQLSTATE %, got %)', msg, state, got;
  end if;
end $$;

grant execute on all functions in schema t to anon, authenticated;

-- Feature 012 (design §7f): set the channel topic the way the provider does before
-- it checks a policy on realtime.messages (`realtime.topic()` reads this setting).
create or replace function t.topic(p_topic text) returns void language plpgsql as $$
begin
  perform set_config('realtime.topic', p_topic, true);
end $$;
grant execute on function t.topic(text) to anon, authenticated;
