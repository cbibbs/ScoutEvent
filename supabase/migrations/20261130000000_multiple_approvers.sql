-- Feature 009 Phase 2: multiple approvers per event.
-- Implements specs/009-multiple-approvers/design.md §1e(1), §2, §2a, §2b
-- and §4. Additive on top of the four earlier migrations.
--
-- This file is the authoritative definition of every policy it recreates
-- (photos SELECT, photos UPDATE using + with check, events ALL). The
-- earlier migrations' copies are history: do not edit or re-run them
-- after this one.
--
-- It widens and never narrows: each recreated predicate is the old one OR
-- a membership row, so an owner's access is what it was (design §4, §12).
--
-- Deliberately NOT touched: the photos DELETE policy and the
-- storage.objects DELETE and SELECT policies. Deletion is not a
-- co-approver power (design §0a); those policies staying owner-only is
-- the enforcement.
--
-- Every statement is idempotent (supabase/README.md).

-- ---------------------------------------------------------------------
-- T2.1 Tables (design §2)
-- ---------------------------------------------------------------------

create table if not exists public.event_approver_links (
  event_id    uuid primary key references public.events (id) on delete cascade,
  token       text not null unique,
  place_limit int  not null default 4 check (place_limit between 1 and 20),
  created_at  timestamptz not null default now()
);

create table if not exists public.event_approvers (
  event_id    uuid not null
                references public.event_approver_links (event_id) on delete cascade,
  approver_id uuid not null references auth.users (id) on delete cascade,
  claimed_at  timestamptz not null default now(),
  primary key (event_id, approver_id)
);

create index if not exists event_approvers_approver_idx
  on public.event_approvers (approver_id);

alter table public.event_approver_links enable row level security;
alter table public.event_approvers enable row level security;

-- ---------------------------------------------------------------------
-- T2.2 Policies and grants on the new tables (design §2b)
--
-- Written against events.organizer_id directly, never through
-- can_moderate_event: a policy on event_approvers that called a function
-- reading event_approvers would recurse.
--
-- select is granted explicitly to anon and authenticated. can_moderate_event
-- is security invoker and is evaluated inside the photos SELECT policy for
-- every caller, including the public slideshow; without the table-level
-- grant that evaluation raises "permission denied" instead of returning
-- false. RLS, not the grant, decides which rows anyone sees.
-- ---------------------------------------------------------------------

grant select on public.event_approver_links to anon, authenticated;
grant select on public.event_approvers to anon, authenticated;

-- The owner's two direct writes (change place_limit, stop sharing) need
-- update and delete. Granted explicitly rather than left to Supabase's
-- default privileges (design §2b, added 2026-11-30); the owner-only policy
-- below still decides which rows. No insert grant: issuing a link goes
-- through rotate_approver_link, which runs as its owner. event_approvers
-- keeps select only.
grant update, delete on public.event_approver_links to authenticated;

drop policy if exists "owners manage their approver link" on public.event_approver_links;
create policy "owners manage their approver link"
  on public.event_approver_links for all to authenticated
  using      (exists (select 1 from public.events e
                      where e.id = event_approver_links.event_id
                        and e.organizer_id = auth.uid()))
  with check (exists (select 1 from public.events e
                      where e.id = event_approver_links.event_id
                        and e.organizer_id = auth.uid()));

-- No write policies on event_approvers: every write goes through the
-- security definer functions below.
drop policy if exists "owners and approvers read places" on public.event_approvers;
create policy "owners and approvers read places"
  on public.event_approvers for select to authenticated
  using (
    approver_id = auth.uid()
    or exists (select 1 from public.events e
               where e.id = event_approvers.event_id
                 and e.organizer_id = auth.uid())
  );

-- ---------------------------------------------------------------------
-- T2.3 is_anonymous guard on events (design §1e(1))
--
-- Anonymous sessions carry the `authenticated` role, so without this an
-- anonymous session could insert an event naming itself as organizer, and
-- anyone holding the public anon key could create events once anonymous
-- sign-in is switched on. Everything else about the policy is unchanged.
-- ---------------------------------------------------------------------

drop policy if exists "organizers manage their own events" on public.events;
create policy "organizers manage their own events"
  on public.events for all
  to authenticated
  using (organizer_id = auth.uid())
  with check (
    organizer_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

-- ---------------------------------------------------------------------
-- T2.4 can_moderate_event (design §2a)
--
-- stable, security invoker, NO SET clause, every name schema-qualified. It
-- is not inlined by the planner (design §2a, corrected 2026-11-30): it is
-- called per row, which is accepted. It works for a co-approver because
-- event_approvers lets a caller read their own row.
-- ---------------------------------------------------------------------

create or replace function public.can_moderate_event(p_event_id uuid)
returns boolean language sql stable as $$
  select exists (select 1 from public.events e
                 where e.id = p_event_id and e.organizer_id = auth.uid())
      or exists (select 1 from public.event_approvers a
                 where a.event_id = p_event_id and a.approver_id = auth.uid());
$$;

grant execute on function public.can_moderate_event(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- T2.5 rotate_approver_link, approver_link_preview, claim_approver_place
-- (design §2a)
-- ---------------------------------------------------------------------

-- Owner only. First call issues; later calls rotate. Returns the token.
create or replace function public.rotate_approver_link(p_event_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_token text;
begin
  if not exists (select 1 from public.events e
                 where e.id = p_event_id and e.organizer_id = auth.uid()) then
    raise exception 'not the owner of this event';
  end if;
  -- Schema-qualified: pgcrypto lives in `extensions` on Supabase and this
  -- function pins search_path = public (design §2a, corrected 2026-11-30).
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.event_approver_links (event_id, token)
    values (p_event_id, v_token)
    on conflict (event_id) do update
      set token = excluded.token, created_at = now();
  delete from public.event_approvers where event_id = p_event_id;
  return v_token;
end $$;

-- Anonymous-readable, so the claim page can name the event before
-- anything is consumed. Returns zero rows for an unrecognized token.
create or replace function public.approver_link_preview(p_token text)
returns table (event_name text, places_remaining int)
language sql security definer stable set search_path = public as $$
  select e.name,
         greatest(l.place_limit
                  - (select count(*) from public.event_approvers a
                     where a.event_id = l.event_id), 0)::int
  from public.event_approver_links l
  join public.events e on e.id = l.event_id
  where l.token = p_token;
$$;

-- Takes a place for the current session's user. Idempotent.
create or replace function public.claim_approver_place(p_token text)
returns table (event_id uuid, event_slug text)
language plpgsql security definer set search_path = public as $$
declare
  v_link  public.event_approver_links;
  v_uid   uuid := auth.uid();
  v_taken int;
begin
  if v_uid is null then
    raise exception 'no session to attach this place to';
  end if;

  -- A place may only be held by an anonymous session (design §5a guard 2).
  -- This is what makes "an approver sees only shared events" a total rule
  -- rather than a filter over an awkward combined state.
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false then
    raise exception 'places are for visitors without an account';
  end if;

  -- The row lock is the cap. Counting without it lets two simultaneous
  -- claims both read "3 of 4" and both insert (US-38).
  select * into v_link from public.event_approver_links
    where token = p_token for update;
  if v_link.event_id is null then
    raise exception 'approver link not recognized';
  end if;

  if not exists (select 1 from public.event_approvers a
                 where a.event_id = v_link.event_id and a.approver_id = v_uid) then
    select count(*) into v_taken from public.event_approvers a
      where a.event_id = v_link.event_id;
    if v_taken >= v_link.place_limit then
      raise exception 'approver places are full';
    end if;
    insert into public.event_approvers (event_id, approver_id)
      values (v_link.event_id, v_uid);
  end if;

  return query select e.id, e.slug from public.events e where e.id = v_link.event_id;
end $$;

-- Preview to anon and authenticated; claim and rotate to authenticated
-- only. Postgres and Supabase both grant execute on new functions to
-- other roles by default, so withdraw it before granting.
revoke execute on function public.rotate_approver_link(uuid) from public, anon;
revoke execute on function public.claim_approver_place(text) from public, anon;
grant execute on function public.rotate_approver_link(uuid) to authenticated;
grant execute on function public.claim_approver_place(text) to authenticated;
grant execute on function public.approver_link_preview(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- T2.6 The three predicates that change (design §4)
--
-- photos SELECT (supersedes 20260914000000) and photos UPDATE using +
-- with check (supersede 20260913000000). The DELETE policies are not
-- recreated, on purpose.
-- ---------------------------------------------------------------------

drop policy if exists "approved and in-slideshow photos are viewable by everyone" on public.photos;
create policy "approved and in-slideshow photos are viewable by everyone"
  on public.photos for select
  using (
    (status = 'approved' and in_slideshow)
    or public.can_moderate_event(photos.event_id)
  );

drop policy if exists "organizers update photos on their events" on public.photos;
create policy "organizers update photos on their events"
  on public.photos for update
  to authenticated
  using (public.can_moderate_event(photos.event_id))
  with check (public.can_moderate_event(photos.event_id));

-- ---------------------------------------------------------------------
-- T2.10 Column scope on photos updates (design §4, corrected 2026-11-30)
--
-- A policy limits rows, not columns. Without this a co-approver could
-- rewrite storage_path, uploader_name, created_at, id or event_id on any
-- photo of an event they hold a place on. The revoke is required: Supabase
-- grants table-wide update by default and a column grant adds nothing while
-- a table grant stands. It binds the owner too; the application only ever
-- writes status and in_slideshow (src/lib/review/actions.ts), and uploads go
-- through submit_photo(), which runs as its owner.
--
-- Any future feature that writes another photos column through the API must
-- add that column to this grant, deliberately.
-- ---------------------------------------------------------------------

revoke update on public.photos from anon, authenticated;
grant update (status, in_slideshow) on public.photos to authenticated;
