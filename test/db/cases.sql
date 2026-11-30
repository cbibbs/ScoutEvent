-- Each "-- case:" line starts a case. The runner wraps every case in
-- begin ... rollback and runs it in its own psql session as the
-- superuser; a case switches role itself with t.login / t.visitor.
-- Fixtures: see helpers.sql. E1 holds a pending, a shown (approved and
-- in the slideshow), a hidden (approved, not in the slideshow) and a
-- rejected photo; E2 a pending and a shown one.

-- case: T2.1 both new tables exist with the designed constraints
select t.eq($q$select count(*) from information_schema.tables
  where table_schema='public' and table_name in ('event_approver_links','event_approvers')$q$,
  '2', 'both tables exist');
select t.eq($q$select count(*) from pg_indexes where schemaname='public'
  and indexname='event_approvers_approver_idx'$q$, '1', 'approver_id index exists');
select t.throws($q$insert into public.event_approver_links (event_id, token, place_limit)
  values (t.id('E1'), 'x', 0)$q$, 'check', 'place_limit 0 refused');
select t.throws($q$insert into public.event_approver_links (event_id, token, place_limit)
  values (t.id('E1'), 'x', 21)$q$, 'check', 'place_limit 21 refused');
select t.seed_members();
select t.throws($q$insert into public.event_approver_links (event_id, token)
  values (t.id('E2'), 'tok-e1')$q$, 'duplicate|unique', 'token is unique (and one link per event)');
select t.eq($q$select place_limit::text from public.event_approver_links
  where event_id = t.id('E1')$q$, '2', 'seeded limit');
insert into public.event_approver_links (event_id, token) values (t.id('E1'), 'tok-x')
  on conflict do nothing;
select t.eq($q$select place_limit::text from public.event_approver_links
  where event_id = t.id('E1')$q$, '2', 'one link per event');

-- case: T2.1 deleting a link cascades its memberships; deleting an event cascades both
select t.seed_members();
delete from public.event_approver_links where event_id = t.id('E1');
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'link delete removes memberships');
select t.seed_members();
delete from public.events where id = t.id('E1');
select t.eq($q$select count(*) from public.event_approver_links$q$, '1', 'event delete removes its link');
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'event delete removes memberships');

-- case: T2.1 deleting an auth user removes their membership
select t.seed_members();
delete from auth.users where id = t.id('A');
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'user delete removes membership');

-- case: T2.2 select is granted on both new tables to anon and authenticated
select t.ok(has_table_privilege('anon', 'public.event_approver_links', 'select'), 'anon select links');
select t.ok(has_table_privilege('anon', 'public.event_approvers', 'select'), 'anon select approvers');
select t.ok(has_table_privilege('authenticated', 'public.event_approver_links', 'select'), 'authenticated select links');
select t.ok(has_table_privilege('authenticated', 'public.event_approvers', 'select'), 'authenticated select approvers');

-- case: T2.2 both new tables have row level security on, and event_approvers has no write policy
select t.ok((select relrowsecurity from pg_class where oid = 'public.event_approver_links'::regclass), 'RLS on links');
select t.ok((select relrowsecurity from pg_class where oid = 'public.event_approvers'::regclass), 'RLS on approvers');
select t.eq($q$select count(*) from pg_policies where schemaname='public'
  and tablename='event_approvers' and cmd <> 'SELECT'$q$, '0', 'event_approvers has no write policy');

-- case: T2.2 link row: the owner reads, changes and deletes it
select t.seed_members(); select t.grant_writes();
select t.login('O');
select t.eq($q$select token from public.event_approver_links where event_id = t.id('E1')$q$, 'tok-e1', 'owner reads own link token');
select t.eq($q$select count(*) from public.event_approver_links$q$, '1', 'owner sees only their own link, not the other event''s');
select t.eq($q$with u as (update public.event_approver_links set place_limit = 5
  where event_id = t.id('E1') returning 1) select count(*) from u$q$, '1', 'owner changes place_limit');
select t.eq($q$with d as (delete from public.event_approver_links
  where event_id = t.id('E1') returning 1) select count(*) from d$q$, '1', 'owner deletes link');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'memberships went with the link');

-- case: T2.2 link row: an owner cannot create a link on someone else's event
select t.grant_writes();
select t.login('O');
select t.throws($q$insert into public.event_approver_links (event_id, token)
  values (t.id('E2'), 'stolen')$q$, 'row-level security', 'insert on another owner''s event refused');

-- case: T2.2 link row: the token is invisible to approvers, other accounts, anonymous sessions and visitors
select t.seed_members();
select t.login('A', true);
select t.eq($q$select count(*) from public.event_approver_links$q$, '0', 'approver cannot read the link row');
select t.reset(); select t.login('N');
select t.eq($q$select count(*) from public.event_approver_links$q$, '0', 'other account cannot read it');
select t.reset(); select t.login('X', true);
select t.eq($q$select count(*) from public.event_approver_links$q$, '0', 'non-member anonymous session cannot read it');
select t.reset(); select t.login('O2');
select t.eq($q$select count(*) from public.event_approver_links where event_id = t.id('E1')$q$, '0', 'other event owner cannot read it');
select t.reset(); select t.visitor();
select t.eq($q$select count(*) from public.event_approver_links$q$, '0', 'visitor reads zero rows and does not raise');

-- case: T2.2 link row: approver cannot change or delete it
select t.seed_members(); select t.grant_writes();
select t.login('A', true);
select t.eq($q$with u as (update public.event_approver_links set place_limit = 20
  where event_id = t.id('E1') returning 1) select count(*) from u$q$, '0', 'approver cannot raise place_limit');
select t.eq($q$with d as (delete from public.event_approver_links returning 1) select count(*) from d$q$, '0', 'approver cannot delete the link');
select t.throws($q$insert into public.event_approver_links (event_id, token)
  values (t.id('E2'), 'mine')$q$, 'row-level security', 'approver cannot create a link');

-- case: T2.2 memberships: owner sees all of their event's, an approver only their own
select t.seed_members();
insert into public.event_approvers (event_id, approver_id) values (t.id('E1'), t.id('B'));
select t.login('O');
select t.eq($q$select count(*) from public.event_approvers$q$, '2', 'owner sees both memberships');
select t.reset(); select t.login('A', true);
select t.eq($q$select count(*) from public.event_approvers$q$, '1', 'approver sees only their own row');
select t.eq($q$select approver_id::text from public.event_approvers$q$, t.id('A')::text, 'and it is theirs');
select t.reset(); select t.login('N');
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'non-member sees none');
select t.reset(); select t.login('O2');
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'owner of another event sees none');
select t.reset(); select t.visitor();
select t.eq($q$select count(*) from public.event_approvers$q$, '0', 'visitor reads zero rows and does not raise');

-- case: T2.2 memberships: nobody can write them directly, even with table grants
select t.seed_members(); select t.grant_writes();
select t.login('O');
select t.throws($q$insert into public.event_approvers (event_id, approver_id)
  values (t.id('E1'), t.id('B'))$q$, 'row-level security', 'owner cannot insert a membership');
select t.eq($q$with d as (delete from public.event_approvers returning 1) select count(*) from d$q$, '0', 'owner cannot delete a membership directly');
select t.eq($q$with u as (update public.event_approvers set approver_id = t.id('B') returning 1) select count(*) from u$q$, '0', 'owner cannot update a membership');
select t.reset(); select t.login('A', true);
select t.throws($q$insert into public.event_approvers (event_id, approver_id)
  values (t.id('E2'), t.id('A'))$q$, 'row-level security', 'approver cannot add themselves to another event');
select t.eq($q$with d as (delete from public.event_approvers returning 1) select count(*) from d$q$, '0', 'approver cannot delete their own membership');

-- case: T2.3 an anonymous session cannot create an event
select t.login('X', true);
select t.throws($q$insert into public.events (organizer_id, name, slug)
  values (t.id('X'), 'Mine', 'mine')$q$, 'row-level security', 'anonymous session refused an event insert');

-- case: T2.3 an anonymous session with no is_anonymous claim at all is treated as not anonymous (claim absent = account)
select set_config('request.jwt.claims', json_build_object('sub', t.id('N'), 'role', 'authenticated')::text, true);
set local role authenticated;
select t.eq($q$with i as (insert into public.events (organizer_id, name, slug)
  values (t.id('N'), 'Legacy', 'legacy') returning 1) select count(*) from i$q$, '1', 'token without is_anonymous can still create (claim absent = false)');

-- case: T2.3 an account can still create, change and delete its own events (T2.7)
select t.login('N');
select t.eq($q$with i as (insert into public.events (organizer_id, name, slug)
  values (t.id('N'), 'Mine', 'mine') returning 1) select count(*) from i$q$, '1', 'account creates an event');
select t.throws($q$insert into public.events (organizer_id, name, slug)
  values (t.id('O'), 'Forged', 'forged')$q$, 'row-level security', 'account cannot create an event for someone else');
select t.eq($q$with u as (update public.events set uploads_paused = true, photo_limit = 10, moderation_enabled = false
  where slug = 'mine' returning 1) select count(*) from u$q$, '1', 'account updates own event settings and Stop');
select t.eq($q$with d as (delete from public.events where slug = 'mine' returning 1) select count(*) from d$q$, '1', 'account deletes own event');

-- case: T2.3 an anonymous session cannot hand an existing event to itself
select t.login('X', true);
select t.eq($q$with u as (update public.events set organizer_id = t.id('X') where id = t.id('E1') returning 1)
  select count(*) from u$q$, '0', 'cannot take over an event');

-- case: T2.3 an approver cannot touch the event row (settings, Stop, delete)
select t.seed_members();
select t.login('A', true);
select t.eq($q$with u as (update public.events set uploads_paused = true, moderation_enabled = false, photo_limit = 1
  where id = t.id('E1') returning 1) select count(*) from u$q$, '0', 'approver cannot update the event');
select t.eq($q$with d as (delete from public.events where id = t.id('E1') returning 1) select count(*) from d$q$, '0', 'approver cannot delete the event');
select t.reset();
select t.eq($q$select uploads_paused::text from public.events where id = t.id('E1')$q$, 'false', 'Stop untouched');

-- case: T2.3 events stay readable by everyone, as before
select t.visitor();
select t.eq($q$select count(*) from public.events$q$, '2', 'visitor reads all events');

-- case: T2.4 can_moderate_event is stable, security invoker, has no SET clause
select t.ok((select provolatile = 's' from pg_proc where oid = 'public.can_moderate_event(uuid)'::regprocedure), 'stable');
select t.ok((select not prosecdef from pg_proc where oid = 'public.can_moderate_event(uuid)'::regprocedure), 'security invoker');
select t.ok((select proconfig is null from pg_proc where oid = 'public.can_moderate_event(uuid)'::regprocedure), 'no SET clause');
select t.ok((select prolang = (select oid from pg_language where lanname = 'sql') from pg_proc where oid = 'public.can_moderate_event(uuid)'::regprocedure), 'language sql');
select t.ok((select prosrc ~ 'public\.events' and prosrc ~ 'public\.event_approvers' and prosrc ~ 'auth\.uid'
  and prosrc !~* '(from|join)\s+(events|event_approvers)\M' from pg_proc where oid = 'public.can_moderate_event(uuid)'::regprocedure), 'every table name schema-qualified');

-- case: T2.4 can_moderate_event is executable by anon and authenticated, and gets inlined into the photos policy
select t.ok(has_function_privilege('anon', 'public.can_moderate_event(uuid)', 'execute'), 'anon may execute');
select t.ok(has_function_privilege('authenticated', 'public.can_moderate_event(uuid)', 'execute'), 'authenticated may execute');
select t.login('O');
create temp table plan (line text);
grant all on plan to authenticated;
do $$ declare l text; begin
  for l in execute 'explain (verbose, costs off) select * from public.photos' loop
    insert into plan values (l);
  end loop; end $$;
select t.ok((select count(*) from plan) > 0 and (select count(*) = 0 from plan where line ilike '%can_moderate_event%'),
  'planner inlined can_moderate_event into the photos policy');

-- case: T2.4 can_moderate_event answers per role
select t.seed_members();
select t.eq($q$select public.can_moderate_event(t.id('E1'))::text$q$, 'false', 'superuser session has no uid: false');
select t.login('O');
select t.eq($q$select public.can_moderate_event(t.id('E1'))::text$q$, 'true', 'owner, own event');
select t.eq($q$select public.can_moderate_event(t.id('E2'))::text$q$, 'false', 'owner, other event');
select t.reset(); select t.login('A', true);
select t.eq($q$select public.can_moderate_event(t.id('E1'))::text$q$, 'true', 'approver, shared event');
select t.eq($q$select public.can_moderate_event(t.id('E2'))::text$q$, 'false', 'approver, other event');
select t.reset(); select t.login('X', true);
select t.eq($q$select public.can_moderate_event(t.id('E1'))::text$q$, 'false', 'non-member anonymous session');
select t.reset(); select t.login('N');
select t.eq($q$select public.can_moderate_event(t.id('E1'))::text$q$, 'false', 'non-member account');
select t.reset(); select t.visitor();
select t.eq($q$select public.can_moderate_event(t.id('E1'))::text$q$, 'false', 'visitor: false, does not raise');
select t.eq($q$select public.can_moderate_event(null)::text$q$, null, 'null event id yields null/false, no raise');

-- case: T2.6 visitors see exactly what the public slideshow saw before
select t.seed_members();
select t.visitor();
select t.eq($q$select count(*) from public.photos$q$, '2', 'visitor sees two photos in all');
select t.eq($q$select count(*) from public.photos where status = 'approved' and in_slideshow$q$, '2', 'both are approved and in the slideshow');
select t.eq($q$select count(*) from public.photos where status <> 'approved' or not in_slideshow$q$, '0', 'no pending, rejected or hidden photo leaks');

-- case: T2.6 an account that is not a member sees the same as a visitor
select t.seed_members();
select t.login('N');
select t.eq($q$select count(*) from public.photos$q$, '2', 'non-member account sees two');

-- case: T2.6 an anonymous session that is not a member sees the same as a visitor
select t.seed_members();
select t.login('X', true);
select t.eq($q$select count(*) from public.photos$q$, '2', 'non-member anonymous session sees two');
select t.eq($q$select count(*) from public.photos where status <> 'approved' or not in_slideshow$q$, '0', 'nothing pending among them');

-- case: T2.6 the owner sees all of their event, plus only the public rows of others
select t.login('O');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '4', 'owner sees all four E1 photos');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E2')$q$, '1', 'owner sees only the shown E2 photo');

-- case: T2.6 an approver sees every photo of their event and only public rows of others
select t.seed_members();
select t.login('A', true);
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '4', 'approver sees pending, shown, hidden and rejected');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1') and status = 'pending'$q$, '1', 'including the pending one');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E2')$q$, '1', 'in E2 only the shown photo');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E2') and status <> 'approved'$q$, '0', 'nothing pending in E2');

-- case: T2.6 membership of one event grants nothing on the other, in either direction
select t.seed_members();
insert into public.event_approvers (event_id, approver_id) values (t.id('E2'), t.id('B'));
select t.login('B', true);
select t.eq($q$select count(*) from public.photos where event_id = t.id('E2')$q$, '2', 'B sees both E2 photos');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '2', 'B sees only the two public E1 photos');

-- case: T2.6 an approver approves, rejects, restores and curates photos of their event
select t.seed_members();
select t.login('A', true);
select t.eq($q$with u as (update public.photos set status = 'approved', in_slideshow = true
  where id = t.id('p_pending') returning 1) select count(*) from u$q$, '1', 'approve and add to slideshow');
select t.eq($q$with u as (update public.photos set status = 'rejected', in_slideshow = false
  where id = t.id('p_shown') returning 1) select count(*) from u$q$, '1', 'reject');
select t.eq($q$with u as (update public.photos set status = 'pending'
  where id = t.id('p_rejected') returning 1) select count(*) from u$q$, '1', 'restore');
select t.eq($q$with u as (update public.photos set in_slideshow = true
  where id = t.id('p_hidden') returning 1) select count(*) from u$q$, '1', 'add to slideshow');
select t.reset();
select t.eq($q$select status from public.photos where id = t.id('p_pending')$q$, 'approved', 'the write persisted');

-- case: T2.6 an approver cannot update photos of other events, nor move one there
select t.seed_members();
select t.login('A', true);
select t.eq($q$with u as (update public.photos set status = 'rejected'
  where id = t.id('q_pending') returning 1) select count(*) from u$q$, '0', 'cannot decide a photo of another event');
select t.eq($q$with u as (update public.photos set status = 'rejected'
  where id = t.id('q_shown') returning 1) select count(*) from u$q$, '0', 'cannot decide even a visible photo of another event');
select t.throws($q$update public.photos set event_id = t.id('E2') where id = t.id('p_pending')$q$,
  'row-level security', 'cannot move a photo into an event they do not belong to');
select t.reset();
select t.eq($q$select status from public.photos where id = t.id('q_pending')$q$, 'pending', 'other event untouched');

-- case: T2.6 non-members, anonymous non-members and visitors cannot update photos
select t.seed_members();
select t.login('N');
select t.eq($q$with u as (update public.photos set status = 'rejected' returning 1) select count(*) from u$q$, '0', 'non-member account');
select t.reset(); select t.login('X', true);
select t.eq($q$with u as (update public.photos set status = 'rejected' returning 1) select count(*) from u$q$, '0', 'non-member anonymous session');
select t.reset(); select t.visitor();
select t.eq($q$with u as (update public.photos set status = 'rejected' returning 1) select count(*) from u$q$, '0', 'visitor');

-- case: T2.7 the owner still reviews and curates their own photos
select t.login('O');
select t.eq($q$with u as (update public.photos set status = 'approved', in_slideshow = true
  where event_id = t.id('E1') returning 1) select count(*) from u$q$, '4', 'bulk approve all four');
select t.eq($q$with u as (update public.photos set status = 'rejected'
  where id = t.id('p_shown') returning 1) select count(*) from u$q$, '1', 'reject');
select t.eq($q$with u as (update public.photos set status = 'approved'
  where id = t.id('q_shown') returning 1) select count(*) from u$q$, '0', 'owner cannot touch another event');
select t.throws($q$update public.photos set event_id = t.id('E2') where id = t.id('p_pending')$q$,
  'row-level security', 'owner cannot move a photo to an event they do not own');

-- case: T2.6 an approver cannot delete a photos row
select t.seed_members();
select t.login('A', true);
select t.eq($q$with d as (delete from public.photos where id = t.id('p_pending') returning 1) select count(*) from d$q$, '0', 'delete matched nothing');
select t.eq($q$with d as (delete from public.photos where event_id = t.id('E1') returning 1) select count(*) from d$q$, '0', 'bulk delete matched nothing');
select t.reset();
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '4', 'all four rows still exist');

-- case: T2.7 the owner can delete photo rows of their event, and only theirs
select t.login('O');
select t.eq($q$with d as (delete from public.photos where id = t.id('p_pending') returning 1) select count(*) from d$q$, '1', 'owner deletes own photo row');
select t.eq($q$with d as (delete from public.photos where id = t.id('q_pending') returning 1) select count(*) from d$q$, '0', 'not another owner''s');

-- case: T2.6 an approver can neither read nor delete storage objects
select t.seed_members();
select t.login('A', true);
select t.eq($q$select count(*) from storage.objects$q$, '0', 'approver reads no storage objects');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'photos' returning 1) select count(*) from d$q$, '0', 'approver deletes no storage objects');
select t.eq($q$with d as (delete from storage.objects where name = t.id('E1')::text || '/p1.jpg' returning 1) select count(*) from d$q$, '0', 'not even one of their event''s');
select t.reset();
select t.eq($q$select count(*) from storage.objects$q$, '3', 'all three objects still exist');

-- case: T2.7 the owner can still read and delete their event's objects, including an orphan
select t.login('O');
select t.eq($q$select count(*) from storage.objects$q$, '2', 'owner reads their folder only');
select t.eq($q$with d as (delete from storage.objects where name = t.id('E1')::text || '/orphan.jpg' returning 1) select count(*) from d$q$, '1', 'owner deletes an orphan');
select t.eq($q$with d as (delete from storage.objects where name = t.id('E1')::text || '/p1.jpg' returning 1) select count(*) from d$q$, '1', 'owner deletes a photo object');
select t.eq($q$with d as (delete from storage.objects where name = t.id('E2')::text || '/q1.jpg' returning 1) select count(*) from d$q$, '0', 'but not another event''s');

-- case: T2.6 the DELETE policies are the ones from the earlier migrations, untouched
select t.eq($q$select count(*) from pg_policies where schemaname='public' and tablename='photos' and cmd='DELETE'$q$, '1', 'one photos DELETE policy');
select t.ok((select qual !~ 'can_moderate_event' and qual ~ 'organizer_id' from pg_policies
  where schemaname='public' and tablename='photos' and cmd='DELETE'), 'photos DELETE is still owner-only');
select t.ok((select bool_and(qual !~ 'can_moderate_event' and qual !~ 'event_approvers' and qual ~ 'organizer_id') from pg_policies
  where schemaname='storage' and tablename='objects' and cmd in ('DELETE', 'SELECT')), 'storage.objects DELETE and SELECT are still owner-only');
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects' and cmd='DELETE'$q$, '1', 'one storage DELETE policy');

-- case: T2.2 the public slideshow query does not raise for visitors (grants) and an approver sees no extra rows via the join
select t.visitor();
select t.eq($q$select count(*) from public.photos p join public.events e on e.id = p.event_id where p.status='approved'$q$, '2', 'join query as visitor works');
select t.eq($q$select event_photo_count(t.id('E1'))::text$q$, '4', 'event_photo_count unaffected');

-- case: T2.5 approver_link_preview: visitors can use it; unknown token returns nothing
select t.seed_members();
select t.visitor();
select t.eq($q$select event_name || '/' || places_remaining from public.approver_link_preview('tok-e1')$q$, 'Event One/1', 'name and places remaining');
select t.eq($q$select count(*) from public.approver_link_preview('nope')$q$, '0', 'unknown token: zero rows');
select t.eq($q$select count(*) from public.approver_link_preview('')$q$, '0', 'empty token: zero rows');
select t.reset(); select t.login('N');
select t.eq($q$select places_remaining::text from public.approver_link_preview('tok-e2')$q$, '4', 'authenticated may preview too');

-- case: T2.5 approver_link_preview never reports negative places and returns nothing but name and count
select t.seed_members();
update public.event_approver_links set place_limit = 1 where event_id = t.id('E1');
insert into public.event_approvers (event_id, approver_id) values (t.id('E1'), t.id('B'));
select t.visitor();
select t.eq($q$select places_remaining::text from public.approver_link_preview('tok-e1')$q$, '0', 'floor at zero when over-full');

-- case: T2.5 function grants: claim and rotate are for authenticated only, preview and can_moderate for both
select t.ok(has_function_privilege('anon', 'public.approver_link_preview(text)', 'execute'), 'anon previews');
select t.ok(has_function_privilege('authenticated', 'public.approver_link_preview(text)', 'execute'), 'authenticated previews');
select t.ok(has_function_privilege('authenticated', 'public.claim_approver_place(text)', 'execute'), 'authenticated claims');
select t.ok(not has_function_privilege('anon', 'public.claim_approver_place(text)', 'execute'), 'anon cannot claim');
select t.ok(has_function_privilege('authenticated', 'public.rotate_approver_link(uuid)', 'execute'), 'authenticated rotates');
select t.ok(not has_function_privilege('anon', 'public.rotate_approver_link(uuid)', 'execute'), 'anon cannot rotate');

-- case: T2.5 the three security definer functions pin search_path
select t.eq($q$select count(*) from pg_proc where proname in ('rotate_approver_link','approver_link_preview','claim_approver_place') and pronamespace = 'public'::regnamespace$q$, '3', 'three functions exist');
select t.ok((select bool_and(prosecdef and proconfig is not null and proconfig::text ~ 'search_path')
  from pg_proc where proname in ('rotate_approver_link','approver_link_preview','claim_approver_place')
  and pronamespace = 'public'::regnamespace), 'security definer with a search_path');

-- case: T2.5 claim: an anonymous session takes a place, and is then able to review
select t.seed_members();
select t.login('B', true);
select t.eq($q$select event_slug from public.claim_approver_place('tok-e1')$q$, 'event-one', 'returns the slug');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1') and status = 'pending'$q$, '1', 'can now see the pending photo');
select t.eq($q$with u as (update public.photos set status = 'approved' where id = t.id('p_pending') returning 1) select count(*) from u$q$, '1', 'and decide it');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers where event_id = t.id('E1')$q$, '2', 'place recorded');

-- case: T2.5 claim: claiming twice consumes one place
select t.seed_members();
select t.login('B', true);
select t.eq($q$select count(*) from public.claim_approver_place('tok-e1')$q$, '1', 'first claim');
select t.eq($q$select count(*) from public.claim_approver_place('tok-e1')$q$, '1', 'second claim returns the event again');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers where approver_id = t.id('B')$q$, '1', 'one row only');

-- case: T2.5 claim: loading the preview consumes nothing
select t.seed_members();
select t.visitor();
select t.eq($q$select count(*) from public.approver_link_preview('tok-e1')$q$, '1', 'preview works');
select t.eq($q$select count(*) from public.approver_link_preview('tok-e1')$q$, '1', 'again');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers$q$, '1', 'no place consumed');

-- case: T2.5 claim: enforces the place cap, and a holder can still re-claim when full
select t.seed_members();
select t.login('B', true);
select t.eq($q$select count(*) from public.claim_approver_place('tok-e1')$q$, '1', 'second of two places taken');
select t.reset(); select t.login('C', true);
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'places are full', 'third claim refused');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers where event_id = t.id('E1')$q$, '2', 'cap held at two');
select t.login('A', true);
select t.eq($q$select count(*) from public.claim_approver_place('tok-e1')$q$, '1', 'existing holder re-claims while full');
select t.reset(); select t.visitor();
select t.eq($q$select places_remaining::text from public.approver_link_preview('tok-e1')$q$, '0', 'preview says none remain');

-- case: T2.5 claim: refuses a non-anonymous caller, even the event's own owner, and takes no place
select t.seed_members();
select t.login('N');
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'without an account', 'account refused');
select t.reset(); select t.login('O');
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'without an account', 'owner refused');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers$q$, '1', 'no place taken');

-- case: T2.5 claim: a token with no is_anonymous claim at all is treated as an account
select t.seed_members();
select set_config('request.jwt.claims', json_build_object('sub', t.id('B'), 'role', 'authenticated')::text, true);
set local role authenticated;
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'without an account', 'missing claim refused');

-- case: T2.5 claim: no session, and a visitor, are refused
select t.seed_members();
select set_config('request.jwt.claims', '{}', true);
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'no session', 'empty claims refused');
select t.visitor();
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'permission denied|no session', 'visitor refused');

-- case: T2.5 claim: unrecognized token
select t.seed_members();
select t.login('B', true);
select t.throws($q$select * from public.claim_approver_place('nope')$q$, 'not recognized', 'unknown token refused');
select t.throws($q$select * from public.claim_approver_place('')$q$, 'not recognized', 'empty token refused');
select t.throws($q$select * from public.claim_approver_place(null)$q$, 'not recognized', 'null token refused');

-- case: T2.5 claim: a place on one event gives nothing on the other
select t.seed_members();
select t.login('B', true);
select t.eq($q$select count(*) from public.claim_approver_place('tok-e2')$q$, '1', 'claims E2');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '2', 'sees only public rows of E1');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E2')$q$, '2', 'sees all of E2');

-- case: T2.5 rotate: replaces the token and ejects the approvers
select t.seed_members();
select t.login('O');
select t.ok(length(public.rotate_approver_link(t.id('E1'))) >= 32, 'a long token comes back');
select t.reset();
select t.eq($q$select count(*) from public.event_approvers where event_id = t.id('E1')$q$, '0', 'approvers ejected');
select t.ok((select token <> 'tok-e1' from public.event_approver_links where event_id = t.id('E1')), 'token replaced');
select t.eq($q$select place_limit::text from public.event_approver_links where event_id = t.id('E1')$q$, '2', 'place_limit kept');
select t.eq($q$select count(*) from public.event_approvers where event_id = t.id('E2')$q$, '0', 'other event unaffected (it had none)');

-- case: T2.5 rotate: the first call on an event with no link creates one
select t.login('O');
create temp table tk (v text); grant all on tk to authenticated;
insert into tk select public.rotate_approver_link(t.id('E1'));
select t.reset();
select t.eq($q$select count(*) from public.event_approver_links where event_id = t.id('E1')$q$, '1', 'link created');
select t.eq($q$select place_limit::text from public.event_approver_links$q$, '4', 'default of four places');
select t.ok((select token = v from public.event_approver_links, tk), 'stored token is the returned one');
select t.ok((select v ~ '^[A-Za-z0-9_-]+$' from tk), 'token is url-safe');

-- case: T2.5 rotate: the old token stops working and the new one works
select t.seed_members();
select t.login('O');
create temp table tk (v text); grant all on tk to authenticated;
insert into tk select public.rotate_approver_link(t.id('E1'));
select t.reset(); select t.visitor();
select t.eq($q$select count(*) from public.approver_link_preview('tok-e1')$q$, '0', 'old token previews nothing');
select t.eq($q$select count(*) from public.approver_link_preview((select v from tk))$q$, '1', 'new token previews');
select t.reset(); select t.login('A', true);
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'not recognized', 'old token cannot claim');
select t.eq($q$select count(*) from public.claim_approver_place((select v from tk))$q$, '1', 'new token claims (even for the ejected approver)');

-- case: T2.5 rotate: two rotations give two different tokens
select t.login('O');
create temp table tk (v text); grant all on tk to authenticated;
insert into tk select public.rotate_approver_link(t.id('E1'));
insert into tk select public.rotate_approver_link(t.id('E1'));
select t.eq($q$select count(distinct v) from tk$q$, '2', 'tokens differ');

-- case: T2.5 rotate: refuses anyone but the owner, and changes nothing
select t.seed_members();
select t.login('A', true);
select t.throws($q$select public.rotate_approver_link(t.id('E1'))$q$, 'not the owner', 'approver refused');
select t.reset(); select t.login('O2');
select t.throws($q$select public.rotate_approver_link(t.id('E1'))$q$, 'not the owner', 'other owner refused');
select t.reset(); select t.login('X', true);
select t.throws($q$select public.rotate_approver_link(t.id('E1'))$q$, 'not the owner', 'anonymous non-member refused');
select t.reset(); select t.login('O');
select t.throws($q$select public.rotate_approver_link('00000000-0000-0000-0000-00000000ffff')$q$, 'not the owner', 'unknown event refused');
select t.reset();
select t.eq($q$select token from public.event_approver_links where event_id = t.id('E1')$q$, 'tok-e1', 'token unchanged');
select t.eq($q$select count(*) from public.event_approvers$q$, '1', 'membership unchanged');

-- case: T2.5 rotate: a visitor cannot call it
select t.visitor();
select t.throws($q$select public.rotate_approver_link(t.id('E1'))$q$, 'permission denied|not the owner', 'visitor refused');

-- case: T2.5 stop sharing: the owner deletes the link and the approver loses access at once
select t.seed_members(); select t.grant_writes();
select t.login('O');
select t.eq($q$with d as (delete from public.event_approver_links where event_id = t.id('E1') returning 1) select count(*) from d$q$, '1', 'link deleted');
select t.reset(); select t.login('A', true);
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '2', 'former approver is back to public rows');
select t.eq($q$with u as (update public.photos set status = 'rejected' returning 1) select count(*) from u$q$, '0', 'and cannot decide anything');

-- case: T2.2 queries on photos never raise for any kind of caller (grants)
select t.seed_members();
select t.visitor(); select t.scalar('select count(*) from public.photos');
select t.reset(); select t.login('N'); select t.scalar('select count(*) from public.photos');
select t.reset(); select t.login('X', true); select t.scalar('select count(*) from public.photos');
select t.reset(); select t.login('A', true); select t.scalar('select count(*) from public.photos');
