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
delete from public.event_approver_links;
select t.seed_members();
delete from public.events where id = t.id('E1');
select t.eq($q$select count(*) from public.event_approver_links where event_id = t.id('E1')$q$, '0', 'event delete removes its link');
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
select t.seed_members();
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
select t.seed_members();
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
select t.seed_members();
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
-- The update is already stopped by the policy's USING clause, so it does
-- not exercise the is_anonymous guard. The insert does: organizer_id =
-- auth.uid() holds, so the guard is the only thing in the way.
select t.login('X', true);
select t.eq($q$with u as (update public.events set organizer_id = t.id('X') where id = t.id('E1') returning 1)
  select count(*) from u$q$, '0', 'cannot take over an event');
select t.throws($q$insert into public.events (organizer_id, name, slug)
  values (t.id('X'), 'Grabbed', 'grabbed')$q$, 'row-level security', 'anonymous insert naming itself organizer is refused by the guard alone');
select t.reset();
select t.eq($q$select count(*) from public.events where slug = 'grabbed'$q$, '0', 'nothing was created');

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

-- case: T2.4 can_moderate_event is executable by anon and authenticated
select t.ok(has_function_privilege('anon', 'public.can_moderate_event(uuid)', 'execute'), 'anon may execute');
select t.ok(has_function_privilege('authenticated', 'public.can_moderate_event(uuid)', 'execute'), 'authenticated may execute');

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
select t.eq($q$select public.can_moderate_event(null)::text$q$, 'false', 'null event id yields false, no raise');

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
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '1', 'B sees only the one public E1 photo');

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
-- T2.10 now refuses event_id writes at the column grant, before RLS runs.
-- Re-grant the column inside this rolled-back transaction so the RLS
-- WITH CHECK is still what this case tests; the grant-level refusal is
-- pinned by the T2.10 cases.
grant update (event_id) on public.photos to authenticated;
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
-- Changed by T2.10: anon has no update privilege on photos at all, so a
-- visitor is refused outright rather than matching zero rows.
select t.throws($q$update public.photos set status = 'rejected'$q$, 'permission denied for table photos', 'visitor');
select t.reset();
select t.eq($q$select count(*) from public.photos where status = 'rejected'$q$, '1', 'only the fixture''s own rejected photo');

-- case: T2.7 the owner still reviews and curates their own photos
-- As above: re-grant event_id here so the RLS WITH CHECK is what is tested.
grant update (event_id) on public.photos to authenticated;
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

-- case: T2.6 the storage DELETE policy itself refuses an approver, even if SELECT would let them see the object
-- The owner-only SELECT policy normally hides every object from an
-- approver, which alone makes a delete match nothing. A probe SELECT
-- policy removes that cover so the DELETE policy is what is tested.
select t.seed_members();
create policy t_probe_select on storage.objects for select to authenticated using (true);
select t.login('A', true);
select t.eq($q$select count(*) from storage.objects$q$, '3', 'probe: the approver can now see all objects');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'photos' returning 1) select count(*) from d$q$, '0', 'approver still deletes no storage objects');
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
-- Feature 006 T3P.4 adds the originals DELETE policy beside the photos one: two, one per bucket (was 1).
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects' and cmd='DELETE'$q$, '2', 'one storage DELETE policy per bucket');
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects' and cmd='DELETE' and qual !~ 'originals'$q$, '1', 'exactly one is not the originals one: the photos policy, unchanged');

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
select t.eq($q$select string_agg(k, ',' order by k) from (select jsonb_object_keys(to_jsonb(p)) k
  from public.approver_link_preview('tok-e1') p) s$q$, 'event_name,places_remaining', 'the returned column set is exactly name and count (no token, no event id)');
select t.eq($q$select string_agg(a, ',' order by a) from pg_proc p, unnest(p.proargnames) a
  where p.oid = 'public.approver_link_preview(text)'::regprocedure and a <> 'p_token'$q$, 'event_name,places_remaining', 'and the declared output columns are the same two');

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
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'permission denied for function claim_approver_place', 'visitor refused by the missing execute grant, not by a session check');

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
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '1', 'sees only public rows of E1');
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
create temp table tk (v text); grant all on tk to anon, authenticated;
insert into tk select public.rotate_approver_link(t.id('E1'));
select t.reset();
select t.eq($q$select count(*) from public.event_approver_links where event_id = t.id('E1')$q$, '1', 'link created');
select t.eq($q$select place_limit::text from public.event_approver_links$q$, '4', 'default of four places');
select t.ok((select token = v from public.event_approver_links, tk), 'stored token is the returned one');
select t.ok((select v ~ '^[A-Za-z0-9_-]+$' from tk), 'token is url-safe');

-- case: T2.5 rotate: the old token stops working and the new one works
select t.seed_members();
select t.login('O');
create temp table tk (v text); grant all on tk to anon, authenticated;
insert into tk select public.rotate_approver_link(t.id('E1'));
select t.reset(); select t.visitor();
select t.eq($q$select count(*) from public.approver_link_preview('tok-e1')$q$, '0', 'old token previews nothing');
select t.eq($q$select count(*) from public.approver_link_preview((select v from tk))$q$, '1', 'new token previews');
select t.reset(); select t.login('A', true);
select t.throws($q$select * from public.claim_approver_place('tok-e1')$q$, 'not recognized', 'old token cannot claim');
select t.eq($q$select count(*) from public.claim_approver_place((select v from tk))$q$, '1', 'new token claims (even for the ejected approver)');

-- case: T2.5 rotate: two rotations give two different tokens
select t.login('O');
create temp table tk (v text); grant all on tk to anon, authenticated;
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
select t.throws($q$select public.rotate_approver_link(t.id('E1'))$q$, 'permission denied for function rotate_approver_link', 'visitor refused by the missing execute grant, not by the owner check');

-- case: T2.5 stop sharing: the owner deletes the link and the approver loses access at once
select t.seed_members();
select t.login('O');
select t.eq($q$with d as (delete from public.event_approver_links where event_id = t.id('E1') returning 1) select count(*) from d$q$, '1', 'link deleted');
select t.reset(); select t.login('A', true);
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '1', 'former approver is back to public rows');
select t.eq($q$with u as (update public.photos set status = 'rejected' returning 1) select count(*) from u$q$, '0', 'and cannot decide anything');

-- case: T2.2 queries on photos never raise for any kind of caller (grants)
select t.seed_members();
select t.visitor(); select t.scalar('select count(*) from public.photos');
select t.reset(); select t.login('N'); select t.scalar('select count(*) from public.photos');
select t.reset(); select t.login('X', true); select t.scalar('select count(*) from public.photos');
select t.reset(); select t.login('A', true); select t.scalar('select count(*) from public.photos');

-- case: T2.7 the owner restores a rejected photo and removes a shown one from the slideshow
select t.login('O');
select t.eq($q$with u as (update public.photos set status = 'pending'
  where id = t.id('p_rejected') returning 1) select count(*) from u$q$, '1', 'restore a rejected photo');
select t.eq($q$with u as (update public.photos set in_slideshow = false
  where id = t.id('p_shown') returning 1) select count(*) from u$q$, '1', 'remove from the slideshow');
select t.eq($q$with u as (update public.photos set in_slideshow = true
  where id = t.id('p_hidden') returning 1) select count(*) from u$q$, '1', 'add to the slideshow');
select t.reset();
select t.eq($q$select status from public.photos where id = t.id('p_rejected')$q$, 'pending', 'restore persisted');
select t.eq($q$select in_slideshow::text from public.photos where id = t.id('p_shown')$q$, 'false', 'removal persisted');
select t.eq($q$select in_slideshow::text from public.photos where id = t.id('p_hidden')$q$, 'true', 'addition persisted');

-- case: T2.10 photos update privileges are column-level: status and in_slideshow for authenticated, nothing for anon
select t.ok(not has_table_privilege('authenticated', 'public.photos', 'update'), 'no table-wide update for authenticated');
select t.ok(not has_table_privilege('anon', 'public.photos', 'update'), 'no table-wide update for anon');
select t.ok(has_column_privilege('authenticated', 'public.photos', 'status', 'update'), 'status updatable');
select t.ok(has_column_privilege('authenticated', 'public.photos', 'in_slideshow', 'update'), 'in_slideshow updatable');
select t.ok(not has_column_privilege('anon', 'public.photos', 'status', 'update'), 'anon cannot update status');
select t.ok(not has_column_privilege('anon', 'public.photos', 'in_slideshow', 'update'), 'anon cannot update in_slideshow');
select t.eq($q$select count(*) from information_schema.column_privileges
  where table_schema='public' and table_name='photos' and privilege_type='UPDATE'
  and grantee in ('anon','authenticated')$q$, '2', 'exactly two (column, role) update grants exist');

-- case: T2.10 a co-approver can set status and in_slideshow on their event's photos
select t.seed_members();
select t.login('A', true);
select t.eq($q$with u as (update public.photos set status = 'approved', in_slideshow = true
  where id = t.id('p_pending') returning 1) select count(*) from u$q$, '1', 'approve and show');
select t.eq($q$with u as (update public.photos set status = 'rejected', in_slideshow = false
  where id = t.id('p_shown') returning 1) select count(*) from u$q$, '1', 'reject and hide');
select t.reset();
select t.eq($q$select status || '/' || in_slideshow from public.photos where id = t.id('p_pending')$q$, 'approved/true', 'persisted');

-- case: T2.10 a co-approver cannot set storage_path, uploader_name, created_at, id or event_id, not even to move a photo between two events they hold places on
select t.seed_members();
insert into public.event_approvers (event_id, approver_id) values (t.id('E2'), t.id('A'));
select t.login('A', true);
select t.throws($q$update public.photos set storage_path = t.id('E1')::text || '/p2.jpg'
  where id = t.id('p_pending')$q$, 'permission denied for table photos', 'storage_path refused');
select t.throws($q$update public.photos set uploader_name = 'someone' where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'uploader_name refused');
select t.throws($q$update public.photos set created_at = now() where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'created_at refused');
select t.throws($q$update public.photos set id = gen_random_uuid() where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'id refused');
select t.throws($q$update public.photos set event_id = t.id('E2') where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'move to another event they hold a place on refused');
select t.throws($q$update public.photos set status = 'approved', storage_path = 'x' where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'a permitted column does not carry a forbidden one along');
select t.reset();
select t.eq($q$select event_id::text || '|' || storage_path from public.photos where id = t.id('p_pending')$q$,
  t.id('E1')::text || '|' || t.id('E1')::text || '/p1.jpg', 'row unchanged');

-- case: T2.10 the owner cannot write other photos columns either (intended)
select t.login('O');
select t.throws($q$update public.photos set storage_path = 'x' where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'owner: storage_path refused');
select t.throws($q$update public.photos set uploader_name = 'x' where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'owner: uploader_name refused');
select t.throws($q$update public.photos set event_id = t.id('E1') where id = t.id('p_pending')$q$,
  'permission denied for table photos', 'owner: event_id refused even to the same value');
select t.eq($q$with u as (update public.photos set status = 'approved' where id = t.id('p_pending') returning 1)
  select count(*) from u$q$, '1', 'owner: status still fine');

-- case: T2.10 the column scope does not break submit_photo or anything that reads photos
select t.login('O');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '4', 'owner still reads every column of their photos');
select t.reset(); select t.visitor();
select t.eq($q$select count(*) from public.photos where status = 'approved'$q$, '2', 'visitor still reads');
select t.eq($q$select (public.submit_photo(t.id('E1'), t.id('E1')::text || '/scope.jpg')).status$q$, 'pending',
  'visitor: submit_photo still works under the column scope, and the photo is pending');

-- ======================================================================
-- Feature 006: originals capture, database half (T1.1, T3.1, T3P.1-T3P.5, T3P.7)
-- ======================================================================

-- case: T1.1 events.photo_quality defaults to fast and accepts only fast, sharp, archive
select t.eq($q$select photo_quality from public.events where id = t.id('E1')$q$, 'fast', 'existing events are fast');
select t.eq($q$select is_nullable from information_schema.columns
  where table_schema='public' and table_name='events' and column_name='photo_quality'$q$, 'NO', 'not null');
update public.events set photo_quality = 'sharp' where id = t.id('E1');
update public.events set photo_quality = 'archive' where id = t.id('E1');
select t.throws($q$update public.events set photo_quality = 'ultra' where id = t.id('E1')$q$, 'check', 'unknown mode refused');
select t.throws($q$update public.events set photo_quality = null where id = t.id('E1')$q$, 'null', 'null refused');

-- case: T1.1 the owner can set the mode, nobody else can
select t.login('O');
select t.eq($q$with u as (update public.events set photo_quality = 'sharp' where id = t.id('E1') returning 1) select count(*) from u$q$, '1', 'owner sets quality');
select t.eq($q$with u as (update public.events set photo_quality = 'sharp' where id = t.id('E2') returning 1) select count(*) from u$q$, '0', 'not on another owner''s event');
select t.reset(); select t.visitor();
select t.eq($q$with u as (update public.events set photo_quality = 'archive' where id = t.id('E1') returning 1) select count(*) from u$q$, '0', 'visitor changes nothing');
select t.reset(); select t.login('A', true);
select t.eq($q$with u as (update public.events set photo_quality = 'archive' where id = t.id('E1') returning 1) select count(*) from u$q$, '0', 'nor does a co-approver or guest session');
select t.reset();
select t.eq($q$select photo_quality from public.events where id = t.id('E1')$q$, 'sharp', 'stays what the owner set');

-- case: T3P.13 photos carries display_bytes and no original columns
select t.eq($q$select string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' order by column_name)
  from information_schema.columns where table_schema='public' and table_name='photos'
  and column_name in ('original_path','original_bytes','display_bytes')$q$,
  'display_bytes:bigint:YES', 'display_bytes alone, nullable bigint');
select t.eq($q$select count(*) from information_schema.columns where table_schema='public' and table_name='photos'
  and column_name in ('original_path','original_bytes')$q$, '0', 'original_path and original_bytes are absent');
select t.eq($q$select count(*) from public.photos where display_bytes is not null$q$, '0', 'existing rows start empty');
select t.ok(not has_column_privilege('authenticated', 'public.photos', 'display_bytes', 'update'), 'authenticated: display_bytes');
select t.ok(not has_column_privilege('anon', 'public.photos', 'display_bytes', 'update'), 'anon: display_bytes');
select t.seed_members();
select t.login('A', true);
select t.throws($q$update public.photos set display_bytes = 1 where id = t.id('p_pending')$q$, 'permission denied for table photos', 'co-approver: display_bytes');
select t.reset(); select t.login('O');
select t.throws($q$update public.photos set display_bytes = 1 where id = t.id('p_pending')$q$, 'permission denied for table photos', 'owner: display_bytes');
select t.throws($q$update public.photos set status = 'approved', display_bytes = 1 where id = t.id('p_pending')$q$, 'permission denied for table photos', 'a permitted column does not carry display_bytes along');
select t.reset(); select t.visitor();
select t.throws($q$update public.photos set display_bytes = 1 where id = t.id('p_pending')$q$, 'permission denied for table photos', 'visitor: display_bytes');


-- case: T1.1 submit_photo still creates a photo with the new columns empty
select t.reset(); select t.visitor();
select t.eq($q$select (public.submit_photo(t.id('E1'), t.id('E1')::text || '/new.jpg')).display_bytes is null$q$, 'true', 'photo created, display_bytes empty');

-- case: T3P.1 the originals bucket exists, is private, and has its own size limit and MIME types
select t.eq($q$select count(*) from storage.buckets where id = 'originals'$q$, '1', 'bucket exists');
select t.eq($q$select public::text from storage.buckets where id = 'originals'$q$, 'false', 'bucket is not public');
select t.eq($q$select file_size_limit::text from storage.buckets where id = 'originals'$q$, '26214400', '25 MB per object');
select t.ok((select allowed_mime_types is not null and 'image/jpeg' = any (allowed_mime_types)
  and not ('text/html' = any (allowed_mime_types)) from storage.buckets where id = 'originals'), 'image MIME types only');
select t.eq($q$select public::text from storage.buckets where id = 'photos'$q$, 'true', 'the photos bucket is untouched');
select t.eq($q$select file_size_limit::text from storage.buckets where id = 'photos'$q$, '8388608', 'and so is its limit');

-- case: T3P.2 the budget exists, is closed by default, and is a single row
select t.eq($q$select count(*) from public.originals_budget$q$, '1', 'one row');
select t.eq($q$select bytes::text from public.originals_budget$q$, '0', 'default 0 (closed), also after the second migration pass');
select t.eq($q$select column_default from information_schema.columns where table_schema='public'
  and table_name='originals_budget' and column_name='bytes'$q$, '0', 'the column default is 0 too');
select t.throws($q$update public.originals_budget set bytes = -1$q$, 'check', 'negative refused');
select t.throws($q$insert into public.originals_budget (bytes) values (5)$q$, 'duplicate|unique|check', 'a second row is refused');

-- case: T3P.2 neither anon nor authenticated can read or change the budget
select t.login('O');
select t.throws($q$update public.originals_budget set bytes = 999999999$q$, 'permission denied', 'owner: update');
select t.throws($q$insert into public.originals_budget (bytes) values (1)$q$, 'permission denied', 'owner: insert');
select t.throws($q$delete from public.originals_budget$q$, 'permission denied', 'owner: delete');
select t.throws($q$select * from public.originals_budget$q$, 'permission denied', 'owner: read');
select t.reset(); select t.login('A', true);
select t.throws($q$update public.originals_budget set bytes = 999999999$q$, 'permission denied', 'anonymous session: update');
select t.reset(); select t.visitor();
select t.throws($q$update public.originals_budget set bytes = 999999999$q$, 'permission denied', 'visitor: update');
select t.throws($q$select * from public.originals_budget$q$, 'permission denied', 'visitor: read');
select t.reset();
select t.eq($q$select bytes::text from public.originals_budget$q$, '0', 'unchanged');
select t.ok((select relrowsecurity from pg_class where oid = 'public.originals_budget'::regclass), 'RLS on, as a second lock');

-- case: T3P.3 control: with every condition met a guest can write an original
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'written');
select t.reset(); select t.login('A', true);
select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text);
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '2', 'an anonymous session can too');

-- case: T3P.3 refusal: the event does not exist
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.visitor();
select t.throws($q$select t.put('00000000-0000-0000-0000-0000000000ff/o.jpg')$q$, 'row-level security', 'no such event');
select t.throws($q$select t.put('not-a-uuid/o.jpg')$q$, 'row-level security', 'first segment is not an event id');
select t.throws($q$select t.put('o.jpg')$q$, 'row-level security', 'no folder at all');
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the event is fast
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.events set photo_quality = 'fast' where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'fast refuses');
select t.reset();
update public.events set photo_quality = 'archive' where id = t.id('E1');
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the event is sharp
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.events set photo_quality = 'sharp' where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'sharp refuses');
select t.reset();
update public.events set photo_quality = 'archive' where id = t.id('E1');
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the upload window has not opened
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.events set upload_starts_at = now() + interval '1 hour' where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'before the window');
select t.reset();
update public.events set upload_starts_at = now() - interval '1 hour' where id = t.id('E1');
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the upload window has closed
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.events set upload_ends_at = now() - interval '1 hour' where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'after the window');
select t.reset();
update public.events set upload_ends_at = now() + interval '1 hour' where id = t.id('E1');
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the event is paused
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.events set uploads_paused = true where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'paused');
select t.reset();
update public.events set uploads_paused = false where id = t.id('E1');
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the budget is closed (0), and that is the default
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.originals_budget set bytes = 0;
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'budget 0 refuses');
select t.reset();
update public.originals_budget set bytes = 1;
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);

-- case: T3P.3 refusal: the bytes already stored have reached the budget, and orphans count
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
update public.originals_budget set bytes = 1000;
-- Two objects with no photos row at all (orphans), in two events' folders.
select t.seed_object('originals', t.id('E1')::text || '/orphan1.jpg', 600);
select t.seed_object('originals', t.id('E2')::text || '/orphan2.jpg', 399);
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reset();
-- 600 + 399 + 100 = 1099 >= 1000 now: refused.
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text)$q$, 'row-level security', 'orphans and the last upload fill the budget');
select t.reset();
update public.originals_budget set bytes = 1100;
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text);

-- case: T3P.3 the budget boundary: below is accepted, exactly equal is refused
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
update public.originals_budget set bytes = 1000;
select t.seed_object('originals', t.id('E1')::text || '/orphan1.jpg', 999);
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reset();
-- 999 + 100 = 1099 >= 1000. Now make the stored total exactly equal to the budget.
delete from storage.objects where name = t.id('E1')::text || '/' || t.id('p_pending')::text;
update storage.objects set metadata = jsonb_build_object('size', 1000) where name = t.id('E1')::text || '/orphan1.jpg';
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'stored == budget refuses');

-- case: T3P.3 only the originals bucket counts toward the budget, and only its metadata size
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
update public.originals_budget set bytes = 1000;
select t.seed_object('photos', t.id('E1')::text || '/huge.jpg', 5000000000);
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reset();
select t.seed_object('originals', t.id('E1')::text || '/o9.jpg', 1000);
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text)$q$, 'row-level security', 'a real original does fill it');


-- case: T3P.3 the photos bucket's INSERT policy is not widened, and originals has its own
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects'
  and cmd='INSERT' and with_check ~ 'originals'$q$, '1', 'one originals INSERT policy');
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects'
  and cmd='INSERT' and with_check ~ 'photos'$q$, '1', 'one photos INSERT policy');
select t.ok((select with_check !~ 'originals' from pg_policies where schemaname='storage' and tablename='objects'
  and cmd='INSERT' and with_check ~ 'photos'), 'the photos policy does not mention originals');

-- case: T3P.3 the predicate is security definer with a pinned search_path, and callable by guests
select t.ok((select bool_and(prosecdef and proconfig is not null and proconfig::text ~ 'search_path')
  from pg_proc where proname in ('originals_upload_allowed', 'submit_photo_with_original')
  and pronamespace = 'public'::regnamespace), 'security definer with a search_path');
select t.eq($q$select count(*) from pg_proc where proname in ('originals_upload_allowed', 'submit_photo_with_original')
  and pronamespace = 'public'::regnamespace$q$, '2', 'both exist');
select t.eq($q$select count(*) from pg_proc where proname = 'attach_photo_original'$q$, '0', 'attach_photo_original is gone');
select t.ok(has_function_privilege('anon', 'public.originals_upload_allowed(text)', 'execute'), 'anon can evaluate the predicate');
select t.ok(has_function_privilege('authenticated', 'public.originals_upload_allowed(text)', 'execute'), 'authenticated can');
select t.ok(has_function_privilege('anon', 'public.submit_photo_with_original(uuid, text, text, integer, integer)', 'execute'), 'anon can submit');
select t.ok(has_function_privilege('authenticated', 'public.submit_photo_with_original(uuid, text, text, integer, integer)', 'execute'), 'authenticated can');


-- case: T3P.4 the owner, and only the owner, reads and deletes originals of their event
select t.seed_object('originals', t.id('E1')::text || '/o1.jpg', 10);
select t.seed_object('originals', t.id('E2')::text || '/o2.jpg', 10);
select t.login('O');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'owner reads their event''s original only');
select t.eq($q$with d as (delete from storage.objects where name = t.id('E2')::text || '/o2.jpg' returning 1) select count(*) from d$q$, '0', 'cannot delete another event''s');
select t.eq($q$with d as (delete from storage.objects where name = t.id('E1')::text || '/o1.jpg' returning 1) select count(*) from d$q$, '1', 'deletes their own');
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'the other event''s original remains');

-- case: T3P.4 a co-approver cannot read or delete an original, nor can other accounts or guests
select t.seed_members();
select t.seed_object('originals', t.id('E1')::text || '/o1.jpg', 10);
select t.login('A', true);
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '0', 'co-approver reads none');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'originals' returning 1) select count(*) from d$q$, '0', 'co-approver deletes none');
select t.reset(); select t.login('N');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '0', 'another account reads none');
select t.reset(); select t.login('X', true);
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '0', 'a non-member anonymous session reads none');
select t.reset(); select t.visitor();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '0', 'a visitor reads none');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'originals' returning 1) select count(*) from d$q$, '0', 'a visitor deletes none');
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'the original is still there');

-- case: T3P.4 the DELETE policy itself refuses a co-approver, even if SELECT would let them see the original
select t.seed_members();
select t.seed_object('originals', t.id('E1')::text || '/o1.jpg', 10);
create policy t_probe_select on storage.objects for select to authenticated using (true);
select t.login('A', true);
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'probe: the co-approver can now see it');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'originals' returning 1) select count(*) from d$q$, '0', 'but still cannot delete it');
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'still there');

-- case: T3P.4 the originals SELECT and DELETE policies are an identity match on the owner, never the moderation predicate
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects' and cmd='SELECT'$q$, '2', 'one SELECT policy per bucket');
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects' and cmd='DELETE'$q$, '2', 'one DELETE policy per bucket');
select t.eq($q$select count(*) from pg_policies where schemaname='storage' and tablename='objects'
  and cmd in ('SELECT','DELETE') and qual ~ 'originals'$q$, '2', 'one of each names originals');
select t.ok((select bool_and(qual !~ 'can_moderate_event' and qual !~ 'event_approvers' and qual ~ 'organizer_id = auth\.uid\(\)'
  and roles = '{authenticated}') from pg_policies where schemaname='storage' and tablename='objects'
  and cmd in ('SELECT','DELETE') and qual ~ 'originals'), 'owner identity match, authenticated only');

-- case: T3P.13 no function named attach_photo_original exists, in any signature
select t.eq($q$select count(*) from pg_proc where proname = 'attach_photo_original'$q$, '0', 'no such function, in any schema or signature');

-- case: T3P.13 photo_originals: one row per photo, one photo per name, a bucket-relative name
select t.reserve('p_pending');
select t.throws($q$select t.reserve('p_pending')$q$, 'unique|duplicate', 'a second row for the same photo refused');
select t.throws($q$select t.reserve('p_shown', (select original_path from public.photo_originals where photo_id = t.id('p_pending')))$q$,
  'unique|duplicate', 'a second photo for the same name refused');
select t.throws($q$select t.reserve('p_shown', 'originals/' || t.id('E1')::text || '/' || gen_random_uuid()::text)$q$,
  'check', 'a bucket-prefixed name refused');
select t.throws($q$select t.reserve('p_shown', t.id('E1')::text || '/' || gen_random_uuid()::text || '/' || gen_random_uuid()::text)$q$,
  'check', 'a name with a third segment refused');
select t.throws($q$select t.reserve('p_shown', t.id('E1')::text || '/o1.jpg')$q$, 'check', 'a name that is not {uuid}/{uuid} refused');
select t.reserve('p_shown');
select t.eq($q$select count(*) from public.photo_originals$q$, '2', 'the two valid reservations are there');

-- case: T3P.13 photo_originals: the owner reads their own event's rows; nobody else reads any; nobody writes
select t.reserve('p_pending');
select t.reserve('q_pending');
select t.seed_members();
select t.login('O');
select t.eq($q$select count(*) from public.photo_originals$q$, '1', 'the owner sees one row');
select t.eq($q$select photo_id::text from public.photo_originals$q$, t.id('p_pending')::text, 'E1''s, and not E2''s');
select t.throws($q$insert into public.photo_originals (photo_id, original_path)
  values (t.id('p_shown'), t.id('E1')::text || '/' || gen_random_uuid()::text)$q$, 'permission denied', 'owner: insert');
select t.throws($q$update public.photo_originals set original_path = t.id('E1')::text || '/' || gen_random_uuid()::text$q$, 'permission denied', 'owner: update');
select t.throws($q$delete from public.photo_originals$q$, 'permission denied', 'owner: delete');
select t.reset(); select t.login('O2');
select t.eq($q$select photo_id::text from public.photo_originals$q$, t.id('q_pending')::text, 'the other owner sees only theirs');
select t.reset(); select t.login('A', true);
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'a co-approver sees none');
select t.reset(); select t.login('N');
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'another account sees none');
select t.reset(); select t.login('X', true);
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'an anonymous session sees none');
select t.reset(); select t.visitor();
select t.throws($q$select count(*) from public.photo_originals$q$, 'permission denied', 'a visitor is denied');
select t.throws($q$insert into public.photo_originals (photo_id, original_path)
  values (t.id('p_shown'), t.id('E1')::text || '/' || gen_random_uuid()::text)$q$, 'permission denied', 'visitor: insert');
select t.reset();
select t.eq($q$select count(*) from public.photo_originals$q$, '2', 'nothing changed');
select t.ok((select relrowsecurity from pg_class where oid = 'public.photo_originals'::regclass), 'RLS is on');
select t.eq($q$select count(*) from pg_policies where schemaname='public' and tablename='photo_originals'$q$, '1', 'one policy, and no write policy');
select t.eq($q$select cmd from pg_policies where schemaname='public' and tablename='photo_originals'$q$, 'SELECT', 'a SELECT policy');
select t.eq($q$select count(*) from pg_publication_tables where pubname='supabase_realtime' and tablename='photo_originals'$q$, '0', 'not in supabase_realtime');

-- case: T3P.13 deleting a photo deletes its reservation
select t.reserve('p_pending');
select t.reserve('p_shown');
select t.login('O');
select t.eq($q$with d as (delete from public.photos where id = t.id('p_pending') returning 1) select count(*) from d$q$, '1', 'the owner deletes the photo');
select t.reset();
select t.eq($q$select count(*) from public.photo_originals where photo_id = t.id('p_pending')$q$, '0', 'its reservation went with it');
select t.eq($q$select count(*) from public.photo_originals where photo_id = t.id('p_shown')$q$, '1', 'another photo''s did not');

-- case: T3P.14 Archive and open: the submission returns a reserved name and the photo submit_photo would make
select t.open_originals();
select t.visitor();
select t.submit_original('E1') as n1 \gset
select t.reset();
select t.ok(:'n1' ~ ('^' || t.id('E1')::text || '/[0-9a-f-]{36}$'), 'a name in the event''s folder');
select t.eq(format($f$select count(*) from public.photo_originals where original_path = %L$f$, :'n1'), '1', 'exactly one reservation holds it');
select t.eq(format($f$select p.status || '|' || p.in_slideshow || '|' || (p.storage_path ~ '\.jpg$') || '|' || (p.id = any (array[t.id('p_pending'), t.id('p_shown'), t.id('p_hidden'), t.id('p_rejected')]))
  from public.photo_originals po join public.photos p on p.id = po.photo_id where po.original_path = %L$f$, :'n1'),
  'pending|false|true|false', 'for the new photo, which moderation holds as pending');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '5', 'one photo was made');
update public.events set moderation_enabled = false where id = t.id('E1');
select t.visitor();
select public.submit_photo_with_original(t.id('E1'), t.id('E1')::text || '/n2.jpg', '  Sam  ') as n2 \gset
select t.reset();
select t.eq(format($f$select p.status || '|' || p.in_slideshow || '|' || p.uploader_name
  from public.photo_originals po join public.photos p on p.id = po.photo_id where po.original_path = %L$f$, :'n2'),
  'approved|true|Sam', 'with moderation off: approved, in the slideshow, the uploader''s name trimmed');
select t.ok(:'n2' <> :'n1', 'a fresh name each time');
select t.eq($q$select count(*) from public.photo_originals$q$, '2', 'two reservations');

-- case: T3P.14 no name and no reservation when the event is Fast or Sharp, or the budget is closed or full, and the photo is accepted every time
select t.open_originals();
update public.events set photo_quality = 'fast' where id = t.id('E1');
select t.visitor();
select t.eq($q$select t.submit_original() is null$q$, 'true', 'fast: no name');
select t.reset();
update public.events set photo_quality = 'sharp' where id = t.id('E1');
select t.visitor();
select t.eq($q$select t.submit_original() is null$q$, 'true', 'sharp: no name');
select t.reset();
update public.events set photo_quality = 'archive' where id = t.id('E1');
update public.originals_budget set bytes = 0;
select t.visitor();
select t.eq($q$select t.submit_original() is null$q$, 'true', 'budget closed: no name');
select t.reset();
update public.originals_budget set bytes = 1000;
select t.seed_object('originals', t.id('E1')::text || '/orphan.jpg', 1000);
select t.visitor();
select t.eq($q$select t.submit_original() is null$q$, 'true', 'budget full: no name');
select t.reset();
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'no reservation was left behind');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '8', 'and every photo was accepted');
delete from storage.objects where name = t.id('E1')::text || '/orphan.jpg';
select t.visitor();
select t.eq($q$select t.submit_original() is not null$q$, 'true', 'control: open and under budget, a name');
select t.reset();
select t.eq($q$select count(*) from public.photo_originals$q$, '1', 'exactly that reservation');

-- case: T3P.14 refuses exactly as submit_photo does, and leaves nothing
select t.open_originals();
select t.visitor();
select t.throws($q$select public.submit_photo_with_original(gen_random_uuid(), 'x/y.jpg')$q$, '^event not found$', 'no such event');
select t.reset();
update public.events set upload_starts_at = now() + interval '1 hour' where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.submit_original()$q$, '^uploads have not opened yet for this event$', 'before the window');
select t.reset();
update public.events set upload_starts_at = null, upload_ends_at = now() - interval '1 hour' where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.submit_original()$q$, '^uploads are closed for this event$', 'after the window');
select t.reset();
update public.events set upload_ends_at = null, uploads_paused = true where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.submit_original()$q$, '^uploads are paused for this event$', 'paused');
select t.reset();
update public.events set uploads_paused = false, photo_limit = 4 where id = t.id('E1');
select t.visitor();
select t.throws($q$select t.submit_original()$q$, '^event photo limit reached$', 'at the photo limit');
select t.reset();
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '4', 'no new photo');
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'no reservation');
update public.events set photo_limit = 500 where id = t.id('E1');
select t.visitor();
select t.eq($q$select t.submit_original() is not null$q$, 'true', 'control: with everything open it works');

-- case: T3P.14 a failing reservation never fails the photo
select t.open_originals();
create function t.boom() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$;
create trigger t_boom before insert on public.photo_originals for each row execute function t.boom();
select t.visitor();
select t.eq($q$select t.submit_original() is null$q$, 'true', 'the call returns null');
select t.reset();
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '5', 'and the photo exists');
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'with no reservation');

-- case: T3P.14 one function per name; submit_photo's signature is unchanged
select t.eq($q$select count(*) from pg_proc where proname = 'submit_photo' and pronamespace = 'public'::regnamespace$q$, '1', 'one submit_photo');
select t.eq($q$select count(*) from pg_proc where proname = 'submit_photo_with_original' and pronamespace = 'public'::regnamespace$q$, '1', 'one submit_photo_with_original');
select t.eq($q$select count(*) from pg_proc where proname = 'originals_upload_allowed' and pronamespace = 'public'::regnamespace$q$, '1', 'one originals_upload_allowed');
select t.eq($q$select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'submit_photo' and pronamespace = 'public'::regnamespace$q$,
  'p_event_id uuid, p_storage_path text, p_uploader_name text, p_width integer, p_height integer', 'submit_photo''s arguments');
select t.eq($q$select pg_get_function_result(oid) from pg_proc where proname = 'submit_photo' and pronamespace = 'public'::regnamespace$q$, 'photos', 'still returns photos');
select t.ok((select prosecdef from pg_proc where proname = 'submit_photo_with_original' and pronamespace = 'public'::regnamespace), 'security definer');
select t.ok((select exists (select 1 from unnest(proconfig) c where c = 'search_path=""')
  from pg_proc where proname = 'submit_photo_with_original' and pronamespace = 'public'::regnamespace), 'search_path pinned to empty');
select t.eq($q$select pg_get_function_result(oid) from pg_proc where proname = 'submit_photo_with_original' and pronamespace = 'public'::regnamespace$q$, 'text', 'returns text');
select t.ok(has_function_privilege('anon', 'public.submit_photo_with_original(uuid, text, text, integer, integer)', 'execute'), 'anon may execute');
select t.ok(has_function_privilege('authenticated', 'public.submit_photo_with_original(uuid, text, text, integer, integer)', 'execute'), 'authenticated may execute');

-- case: T3P.15 a stranger cannot write an original for another guest's shown photo
select t.open_originals();
update public.events set moderation_enabled = false where id = t.id('E1');
select t.visitor();
select t.submit_original() as n \gset
select t.reset();
select po.photo_id as pid from public.photo_originals po where po.original_path = :'n' \gset
select t.login('B', true);
select t.eq(format($f$select count(*) from public.photos where id = %L$f$, :'pid'), '1', 'B can read A''s photos row');
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'but not photo_originals');
select t.throws($q$select t.put(t.id('E1')::text || '/x.jpg')$q$, 'row-level security', 'B''s upload to E1/x.jpg refused');
select t.throws($q$select t.put(t.id('E1')::text || '/' || gen_random_uuid()::text)$q$, 'row-level security', 'and to a well-formed name nobody reserved');
select t.reset(); select t.visitor();
select t.throws($q$select count(*) from public.photo_originals$q$, 'permission denied', 'a visitor cannot read photo_originals');
select t.throws($q$select t.put(t.id('E1')::text || '/x.jpg')$q$, 'row-level security', 'a visitor''s upload to E1/x.jpg refused');
select t.put(:'n');
select t.reset();
select t.eq(format($f$select count(*) from storage.objects where bucket_id = 'originals' and name = %L$f$, :'n'), '1', 'A''s upload to the name succeeded');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'and the bucket holds only A''s object');

-- case: T3P.15 a reservation admits one object, for 24 hours, in its own event's folder
select t.open_originals();
update public.events set photo_quality = 'archive' where id = t.id('E2');
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
select t.reserve('p_hidden', t.id('E1')::text || '/' || t.id('p_hidden')::text);
select t.reserve('p_rejected', t.id('E2')::text || '/' || t.id('p_rejected')::text);
select t.reserve('q_shown', t.id('E1')::text || '/' || t.id('q_shown')::text);
update public.photo_originals set reserved_at = now() - interval '24 hours 1 minute' where photo_id = t.id('p_shown');
update public.photo_originals set reserved_at = now() - interval '23 hours 59 minutes' where photo_id = t.id('p_hidden');
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'idx_objects_current_version|idx_objects_null_version|duplicate|unique', 'a second upload to the same name refused');
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text)$q$, 'row-level security', '24 hours and 1 minute old: refused');
select t.put(t.id('E1')::text || '/' || t.id('p_hidden')::text);
select t.throws($q$select t.put(t.id('E2')::text || '/' || t.id('p_rejected')::text)$q$, 'row-level security', 'E1''s photo, reserved in E2''s folder: refused');
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('q_shown')::text)$q$, 'row-level security', 'E2''s photo, reserved in E1''s folder: refused');
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '2', 'only the two admitted objects are stored');

-- case: T3P.15 once the photo is deleted, its name is refused
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
delete from public.photos where id = t.id('p_pending');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'the deleted photo''s name is refused');
select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text);

-- case: T3P.16 an object of unknown size counts as the bucket's file size limit, and as the whole budget when the bucket has none
select t.open_originals();
insert into storage.objects (bucket_id, name, metadata) values ('originals', t.id('E1')::text || '/nometa.jpg', null);
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
update public.originals_budget set bytes = 26214400;
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'the unknown object counts 26214400: budget 26214400 refuses');
select t.reset();
update public.originals_budget set bytes = 26214401;
select t.visitor();
select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.reset();
delete from storage.objects where name = t.id('E1')::text || '/' || t.id('p_pending')::text;
update storage.buckets set file_size_limit = null where id = 'originals';
update public.originals_budget set bytes = 999999999;
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text)$q$, 'row-level security', 'no bucket limit: it counts as the whole budget, and refuses');

-- case: T3P.7 with the budget closed an Archive upload is a photograph with no original, and nothing else changes
-- Fresh database state: the budget is the default 0. E1 is switched to archive.
update public.events set photo_quality = 'archive' where id = t.id('E1');
select t.eq($q$select bytes::text from public.originals_budget$q$, '0', 'closed');
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/o1.jpg')$q$, 'row-level security', 'the original is refused');
select t.eq($q$select (public.submit_photo(t.id('E1'), t.id('E1')::text || '/new.jpg', 'guest')).status$q$, 'pending', 'the photograph is accepted');
select t.eq($q$select public.submit_photo_with_original(t.id('E1'), t.id('E1')::text || '/new2.jpg') is null$q$, 'true', 'the submission returns no name');
select t.reset();
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '0', 'no original stored');
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '6', 'the photo rows exist');
select t.eq($q$select count(*) from public.photo_originals$q$, '0', 'and no reservation exists');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'photos'$q$, '3', 'the photos bucket is as it was');

-- case: T3P.8 the budget sum fails closed: functions owned by a role that does not bypass RLS refuse
-- The harness migrates as a superuser, so the sum always sees every object. Re-own both functions to a
-- plain role (no BYPASSRLS, not superuser) that has every ordinary privilege they need, and policies
-- where its rows are protected; the only thing it lacks is the RLS bypass on storage.objects.
create role t_nobypass nologin;
grant usage, create on schema public to t_nobypass;
grant usage on schema storage to t_nobypass;
grant select on public.events, public.photos, public.originals_budget, storage.objects, storage.buckets to t_nobypass;
grant select, insert, delete on public.photo_originals to t_nobypass;
grant execute on function storage.foldername(text) to t_nobypass;
grant execute on function public.originals_upload_allowed(text) to t_nobypass;
create policy t_nb_photos on public.photos for select to t_nobypass using (true);
create policy t_nb_budget on public.originals_budget for select to t_nobypass using (true);
create policy t_nb_events on public.events for select to t_nobypass using (true);
create policy t_nb_po on public.photo_originals to t_nobypass using (true) with check (true);
create policy t_nb_buckets on storage.buckets for select to t_nobypass using (true);
-- Partial visibility, as the design describes: the role sees o1 but not the orphan that fills the bucket.
create policy t_nb_objects on storage.objects for select to t_nobypass
  using (bucket_id = 'originals' and name like '%/o1.jpg');
select t.ok(not (select rolbypassrls or rolsuper from pg_catalog.pg_roles where rolname = 't_nobypass'), 'precondition: the role bypasses nothing');
-- The budget is open, and the bucket is genuinely over it: a correct sum refuses everything.
select t.open_originals();
update public.originals_budget set bytes = 1000;
select t.seed_object('originals', t.id('E1')::text || '/o1.jpg', 500);
select t.seed_object('originals', t.id('E1')::text || '/orphan.jpg', 2000000);
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
-- Control: owned by a bypassing role (the migration owner), the full bucket refuses the guest.
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text)$q$, 'row-level security', 'control: a full bucket refuses the upload');
select t.eq($q$select t.submit_original() is null$q$, 'true', 'control: and the submission returns no name');
select t.reset();
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '5', 'control: the photo was created');
alter function public.originals_upload_allowed(text) owner to t_nobypass;
alter function public.submit_photo_with_original(uuid, text, text, integer, integer) owner to t_nobypass;
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_shown')::text)$q$, 'row-level security', 'non-bypass owner: the upload to a seeded reservation is refused, not waved through on a sum of 500');
select t.eq($q$select t.submit_original() is null$q$, 'true', 'non-bypass owner: the submission returns no name');
select t.reset();
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '6', 'and the photo was still created');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '2', 'nothing was written');
select t.eq($q$select count(*) from public.photo_originals$q$, '1', 'and no reservation was left but the seeded one');
-- Restore ownership: the guard does not break a bypassing owner (superuser here).
alter function public.originals_upload_allowed(text) owner to postgres;
alter function public.submit_photo_with_original(uuid, text, text, integer, integer) owner to postgres;
update public.originals_budget set bytes = 100000000;
select t.visitor();
select t.submit_original() as n3 \gset
select t.put(:'n3');
select t.reset();
select t.eq(format($f$select count(*) from storage.objects where bucket_id = 'originals' and name = %L$f$, :'n3'), '1', 'restored: the guest submits and uploads');

-- case: T3P.25 a missing budget row refuses
delete from public.originals_budget;
select t.open_originals();
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.visitor();
select t.throws($q$select t.put(t.id('E1')::text || '/' || t.id('p_pending')::text)$q$, 'row-level security', 'no budget row: a fresh reservation''s upload is refused');
select t.eq($q$select t.submit_original() is null$q$, 'true', 'no budget row: the submission returns null');
select t.reset();
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '5', 'and the photo was accepted');

-- case: T3P.25 owner_objects_present: the owner learns which of their names exist
-- ob before oa: the heap order is the reverse of the sorted order, so the
-- "sorted" assertion below fails if the function's own order by goes.
select t.seed_object('originals', t.id('E1')::text || '/ob', 10);
select t.seed_object('originals', t.id('E1')::text || '/oa', 10);
select t.seed_object('photos', t.id('E1')::text || '/ph.jpg', 10);
select t.login('O');
select t.eq(format($f$select array_to_string(public.owner_objects_present('originals', array[%L, %L, %L, %L, %L]), ',')$f$,
  t.id('E1')::text || '/ob', t.id('E1')::text || '/absent1', t.id('E1')::text || '/ph.jpg', t.id('E1')::text || '/oa', t.id('E1')::text || '/absent2'),
  t.id('E1')::text || '/oa,' || t.id('E1')::text || '/ob', 'originals: exactly the present names, sorted');
select t.eq(format($f$select array_to_string(public.owner_objects_present('photos', array[%L, %L, %L, %L, %L]), ',')$f$,
  t.id('E1')::text || '/ob', t.id('E1')::text || '/absent1', t.id('E1')::text || '/ph.jpg', t.id('E1')::text || '/oa', t.id('E1')::text || '/absent2'),
  t.id('E1')::text || '/ph.jpg', 'photos: exactly the present name');
select t.eq($q$select public.owner_objects_present('originals', '{}')::text$q$, '{}', 'an empty array gives {}');
select t.eq(format($f$select public.owner_objects_present('originals', array[%L])::text$f$, t.id('E1')::text || '/absent1'), '{}', 'all absent gives {}');

-- case: T3P.25 owner_objects_present refuses everyone else
select t.seed_members();
select t.seed_object('originals', t.id('E1')::text || '/oa', 10);
select t.seed_object('originals', t.id('E2')::text || '/ox', 10);
select t.login('O');
select t.throws_state(format($f$select public.owner_objects_present('originals', array[%L, %L])$f$, t.id('E1')::text || '/oa', t.id('E2')::text || '/ox'),
  '42501', 'a name in another owner''s event raises 42501, though the rest are the caller''s');
select t.throws_state(format($f$select public.owner_objects_present('originals', array[%L, %L])$f$, t.id('E2')::text || '/ox', t.id('E1')::text || '/oa'),
  '42501', 'a foreign name first raises 42501 too: every name is checked, not only the last');
select t.throws_state($q$select public.owner_objects_present('originals', array['not-an-event/x'])$q$, '42501', 'a name whose folder is no event raises 42501');
select t.throws_state($q$select public.owner_objects_present('originals', array['no-folder'])$q$, '42501', 'a name with no folder raises 42501');
select t.reset(); select t.login('A', true);
select t.throws_state(format($f$select public.owner_objects_present('originals', array[%L])$f$, t.id('E1')::text || '/oa'), '42501', 'a co-approver raises 42501');
select t.reset(); select t.login('N');
select t.throws_state(format($f$select public.owner_objects_present('originals', array[%L])$f$, t.id('E1')::text || '/oa'), '42501', 'another account raises 42501');
select t.reset(); select t.visitor();
select t.throws(format($f$select public.owner_objects_present('originals', array[%L])$f$, t.id('E1')::text || '/oa'), 'permission denied', 'a visitor gets permission denied');
select t.reset(); select t.login('O');
select t.throws_state($q$select public.owner_objects_present('avatars', '{}')$q$, '22023', 'bucket avatars raises 22023');
select t.throws_state($q$select public.owner_objects_present(null, '{}')$q$, '22023', 'a null bucket raises 22023');
select t.throws_state(format($f$select public.owner_objects_present('originals', (select array_agg(%L || '/n' || g) from generate_series(1, 1001) g))$f$, t.id('E1')::text),
  '22023', '1,001 names raise 22023');
select t.eq(format($f$select cardinality(public.owner_objects_present('originals', (select array_agg(%L || '/n' || g) from generate_series(1, 1000) g)))$f$, t.id('E1')::text),
  '0', '1,000 names are allowed');

-- case: T3P.25 owner_objects_present never answers absent when it cannot see
create role t_nobypass nologin;
grant usage, create on schema public to t_nobypass;
grant usage on schema storage to t_nobypass;
grant usage on schema auth to t_nobypass;
grant select on public.events, storage.objects to t_nobypass;
grant execute on function storage.foldername(text) to t_nobypass;
grant execute on function public.owner_objects_present(text, text[]) to t_nobypass;
create policy t_nb_events on public.events for select to t_nobypass using (true);
create policy t_nb_objects on storage.objects for select to t_nobypass using (bucket_id = 'originals' and name like '%/oa');
select t.ok(not (select rolbypassrls or rolsuper from pg_catalog.pg_roles where rolname = 't_nobypass'), 'precondition: the role bypasses nothing');
select t.seed_object('originals', t.id('E1')::text || '/oa', 10);
select t.seed_object('originals', t.id('E1')::text || '/ob', 10);
select t.login('O');
select t.eq(format($f$select array_to_string(public.owner_objects_present('originals', array[%L, %L]), ',')$f$, t.id('E1')::text || '/oa', t.id('E1')::text || '/ob'),
  t.id('E1')::text || '/oa,' || t.id('E1')::text || '/ob', 'control: a bypassing owner sees both');
select t.reset();
alter function public.owner_objects_present(text, text[]) owner to t_nobypass;
select t.login('O');
select t.throws_state(format($f$select public.owner_objects_present('originals', array[%L, %L])$f$, t.id('E1')::text || '/oa', t.id('E1')::text || '/ob'),
  '42501', 'a non-bypass owner raises 42501 and does not return a partial array');

-- case: T3P.25 orphan_originals returns exactly the objects no reservation points at
-- A: reserved, photo exists. B: its photo is deleted. C: seeded with no reservation.
select t.reserve('p_shown', t.id('E1')::text || '/' || t.id('p_shown')::text);
select t.reserve('p_pending', t.id('E1')::text || '/' || t.id('p_pending')::text);
select t.seed_object('originals', t.id('E1')::text || '/' || t.id('p_shown')::text, 10);
select t.seed_object('originals', t.id('E1')::text || '/' || t.id('p_pending')::text, 10);
select t.seed_object('originals', t.id('E1')::text || '/c-orphan.jpg', 10);
select t.seed_object('originals', t.id('E2')::text || '/e2-orphan.jpg', 10);
select t.seed_object('photos', t.id('E1')::text || '/photos-orphan.jpg', 10);
delete from public.photos where id = t.id('p_pending');
select t.login('O');
select t.eq(format($f$select array_to_string(public.orphan_originals(%L), ',')$f$, t.id('E1')),
  t.id('E1')::text || '/' || t.id('p_pending')::text || ',' || t.id('E1')::text || '/c-orphan.jpg',
  'exactly B and C, sorted: not A, not E2''s orphan, not a photos object');
select t.reset();
insert into storage.objects (bucket_id, name, metadata)
  select 'originals', t.id('E1')::text || '/bulk' || lpad(g::text, 5, '0'), '{"size": 1}' from generate_series(1, 1001) g;
select t.login('O');
select t.eq(format($f$select cardinality(public.orphan_originals(%L))$f$, t.id('E1')), '1000', 'with more than 1,000 orphans, exactly 1,000 come back');
select t.reset();
delete from storage.objects where bucket_id = 'originals';
select t.login('O');
select t.eq(format($f$select public.orphan_originals(%L)::text$f$, t.id('E1')), '{}', 'no orphans gives {}');

-- case: T3P.25 orphan_originals refuses everyone but the owner
select t.seed_members();
select t.seed_object('originals', t.id('E1')::text || '/c-orphan.jpg', 10);
select t.login('A', true);
select t.throws_state(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), '42501', 'a co-approver raises 42501');
select t.reset(); select t.login('N');
select t.throws_state(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), '42501', 'another account raises 42501');
select t.reset(); select t.login('O2');
select t.throws_state(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), '42501', 'another event''s owner raises 42501');
select t.reset(); select t.login('O');
select t.throws_state($q$select public.orphan_originals('00000000-0000-0000-0000-0000000000ff')$q$, '42501', 'an event that does not exist raises 42501');
select t.reset(); select t.visitor();
select t.throws(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), 'permission denied', 'a visitor gets permission denied');

-- case: T3P.25 orphan_originals fails closed
create role t_nobypass nologin;
grant usage, create on schema public to t_nobypass;
grant usage on schema storage to t_nobypass;
grant usage on schema auth to t_nobypass;
grant select on public.events, public.photo_originals, storage.objects to t_nobypass;
grant execute on function public.orphan_originals(uuid) to t_nobypass;
create policy t_nb_events on public.events for select to t_nobypass using (true);
create policy t_nb_po on public.photo_originals for select to t_nobypass using (true);
create policy t_nb_objects on storage.objects for select to t_nobypass using (bucket_id = 'originals' and name like '%/c-orphan.jpg');
select t.ok(not (select rolbypassrls or rolsuper from pg_catalog.pg_roles where rolname = 't_nobypass'), 'precondition: the role bypasses nothing');
select t.seed_object('originals', t.id('E1')::text || '/c-orphan.jpg', 10);
select t.seed_object('originals', t.id('E1')::text || '/d-orphan.jpg', 10);
select t.login('O');
select t.eq(format($f$select cardinality(public.orphan_originals(%L))$f$, t.id('E1')), '2', 'control: a bypassing owner sees both orphans');
select t.reset();
alter function public.orphan_originals(uuid) owner to t_nobypass;
select t.login('O');
select t.throws_state(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), '42501', 'a non-bypass owner raises 42501 and does not return a partial array');

-- case: T3P.25 the two new functions: one each, security definer, search path pinned, execute for authenticated only
select t.eq($q$select count(*) from pg_proc where proname = 'owner_objects_present' and pronamespace = 'public'::regnamespace$q$, '1', 'one owner_objects_present');
select t.eq($q$select count(*) from pg_proc where proname = 'orphan_originals' and pronamespace = 'public'::regnamespace$q$, '1', 'one orphan_originals');
select t.ok((select bool_and(prosecdef and exists (select 1 from unnest(proconfig) c where c = 'search_path=""'))
  from pg_proc where proname in ('owner_objects_present', 'orphan_originals') and pronamespace = 'public'::regnamespace), 'security definer with search_path pinned to empty');
select t.eq($q$select count(*) from pg_proc where proname in ('owner_objects_present', 'orphan_originals') and pronamespace = 'public'::regnamespace$q$, '2', 'both exist');
select t.ok(not has_function_privilege('anon', 'public.owner_objects_present(text, text[])', 'execute'), 'anon cannot execute owner_objects_present');
select t.ok(has_function_privilege('authenticated', 'public.owner_objects_present(text, text[])', 'execute'), 'authenticated can');
select t.ok(not has_function_privilege('anon', 'public.orphan_originals(uuid)', 'execute'), 'anon cannot execute orphan_originals');
select t.ok(has_function_privilege('authenticated', 'public.orphan_originals(uuid)', 'execute'), 'authenticated can');

-- case: T3P.31 owner_objects_present reports a name whose rows are a noncurrent version and a delete marker
-- Hosted Storage versions objects (T3P.30). `kept`: a noncurrent row and a delete
-- marker; `noncurrent-only`: one noncurrent row. Each name still has a row, which
-- is what "the bytes may remain" means, so both are reported as present.
insert into storage.objects (bucket_id, name, version, archived_at, is_versioned, is_delete_marker, metadata) values
  ('originals', t.id('E1')::text || '/kept', 'v1', now(), true, false, '{"size": 10}'),
  ('originals', t.id('E1')::text || '/kept', 'v2', null, true, true, null),
  ('originals', t.id('E1')::text || '/noncurrent-only', 'v1', now(), true, false, '{"size": 10}');
select t.login('O');
-- Membership, not an exact list: a name with two rows is reported once per row.
select t.eq(format($f$select array_to_string(array(select distinct n from unnest(public.owner_objects_present('originals', array[%L, %L, %L])) n order by n), ',')$f$,
  t.id('E1')::text || '/kept', t.id('E1')::text || '/noncurrent-only', t.id('E1')::text || '/absent'),
  t.id('E1')::text || '/kept,' || t.id('E1')::text || '/noncurrent-only',
  'kept and noncurrent-only are in the answer; absent is not');

-- case: T3P.31 orphan_originals lists a name whose only rows are a noncurrent version and a delete marker
insert into storage.objects (bucket_id, name, version, archived_at, is_versioned, is_delete_marker, metadata) values
  ('originals', t.id('E1')::text || '/kept', 'v1', now(), true, false, '{"size": 10}'),
  ('originals', t.id('E1')::text || '/kept', 'v2', null, true, true, null);
select t.login('O');
select t.eq(format($f$select array_to_string(array(select distinct n from unnest(public.orphan_originals(%L)) n order by n), ',')$f$, t.id('E1')),
  t.id('E1')::text || '/kept',
  'with no reservation, kept is in the answer');

-- case: T6.2 the owner of E1 sends and receives on tv-now:E1, and does neither on tv-now:E2
select t.seed_members();
insert into realtime.messages (topic, extension, event) values
  ('tv-now:' || t.id('E1'), 'broadcast', 'showing');
select t.login('O');
select t.topic('tv-now:' || t.id('E1'));
select t.eq($q$select count(*) from realtime.messages$q$, '1', 'the owner receives on E1');
insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E1'), 'broadcast', 'showing');
select t.topic('tv-now:' || t.id('E2'));
select t.eq($q$select count(*) from realtime.messages$q$, '0', 'the owner receives nothing on E2');
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E2'), 'broadcast', 'showing')$q$,
  'row-level security', 'the owner cannot send on E2');

-- case: T6.2 a co-approver on E1 receives on tv-now:E1 and cannot send, and does neither on tv-now:E2
select t.seed_members();
insert into realtime.messages (topic, extension, event) values
  ('tv-now:' || t.id('E1'), 'broadcast', 'showing');
select t.login('A', true);
select t.topic('tv-now:' || t.id('E1'));
select t.eq($q$select count(*) from realtime.messages$q$, '1', 'the co-approver receives on E1');
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E1'), 'broadcast', 'showing')$q$,
  'row-level security', 'the co-approver cannot send on E1');
select t.topic('tv-now:' || t.id('E2'));
select t.eq($q$select count(*) from realtime.messages$q$, '0', 'the co-approver receives nothing on E2');
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E2'), 'broadcast', 'showing')$q$,
  'row-level security', 'the co-approver cannot send on E2');

-- case: T6.2 an anonymous session holding no place, an account with none, and the anon role do neither
select t.seed_members();
insert into realtime.messages (topic, extension, event) values
  ('tv-now:' || t.id('E1'), 'broadcast', 'showing');
select t.topic('tv-now:' || t.id('E1'));
select t.login('X', true);
select t.eq($q$select count(*) from realtime.messages$q$, '0', 'a session with no place receives nothing');
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E1'), 'broadcast', 'showing')$q$,
  'row-level security', 'a session with no place cannot send');
select t.reset();
select t.login('N');
select t.eq($q$select count(*) from realtime.messages$q$, '0', 'an account with no place receives nothing');
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E1'), 'broadcast', 'showing')$q$,
  'row-level security', 'an account with no place cannot send');
select t.reset();
select t.visitor();
select t.eq($q$select count(*) from realtime.messages$q$, '0', 'anon receives nothing');
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E1'), 'broadcast', 'showing')$q$,
  'row-level security', 'anon cannot send');

-- case: T6.2 the owner cannot send a presence message, and no policy lets a presence message be read
insert into realtime.messages (topic, extension, event) values
  ('tv-now:' || t.id('E1'), 'presence', 'sync');
select t.login('O');
select t.topic('tv-now:' || t.id('E1'));
select t.throws($q$insert into realtime.messages (topic, extension, event) values ('tv-now:' || t.id('E1'), 'presence', 'track')$q$,
  'row-level security', 'the owner cannot send presence');
select t.eq($q$select count(*) from realtime.messages$q$, '0', 'the owner is not shown presence messages');

-- case: T6.2 malformed topics and a missing event are refused without an error of the policy's own
insert into realtime.messages (topic, extension, event) values
  ('tv-now:' || t.id('E1'), 'broadcast', 'showing');
select t.login('O');
do $do$
declare x text;
begin
  foreach x in array array['tv-now:', 'tv-now:not-a-uuid', 'tv-now:' || t.id('E1') || 'x', 'other:' || t.id('E1'),
                           'tv-now:00000000-0000-0000-0000-0000000000ff', ''] loop
    perform t.topic(x);
    perform t.eq($q$select count(*) from realtime.messages$q$, '0', 'nothing is received on "' || x || '"');
    perform t.throws(format($q$insert into realtime.messages (topic, extension, event) values (%L, 'broadcast', 'showing')$q$, x),
      'row-level security', 'nothing is sent on "' || x || '"');
  end loop;
end $do$;

-- case: T6.2 both tv-now policies exist and are to authenticated only
select t.eq($q$select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname like 'tv-now: %'$q$,
  '2', 'two tv-now policies');
select t.eq($q$select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname like 'tv-now: %' and roles = '{authenticated}'$q$,
  '2', 'both are to authenticated');
select t.eq($q$select string_agg(cmd, ',' order by cmd) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname like 'tv-now: %'$q$,
  'INSERT,SELECT', 'one for select, one for insert');

-- case: Feature 013 T6.1: every request deleting all matching makes is refused to all but the owner
-- Phase B (delete all matching) adds no policy and no migration: the requests are the ones
-- deletePhotos has always made. This pins that none of them is open to a co-approver (A), a session
-- holding no place (X), another account (N) or a visitor, and that the owner's all work, so the
-- case cannot pass on fixtures that hold nothing (design §7b B1, §7h).
select t.seed_members();
select t.seed_object('originals', t.reserve('p_rejected'), 10);

-- A, X, N: each request is refused with no error of its own, and 0 rows.
do $do$
declare who text; anon boolean;
begin
  foreach who in array array['A', 'X', 'N'] loop
    anon := who <> 'N';
    perform t.login(who, anon);
    perform t.eq($q$with d as (delete from public.photos where id in (t.id('p_shown'), t.id('p_hidden'), t.id('p_rejected')) returning 1) select count(*) from d$q$,
      '0', who || ': a DELETE by ids deletes no photos row');
    perform t.eq($q$with d as (delete from public.photos where event_id = t.id('E1') returning 1) select count(*) from d$q$,
      '0', who || ': a DELETE by event deletes no photos row');
    perform t.eq($q$with d as (delete from storage.objects where bucket_id = 'photos' and name = t.id('E1')::text || '/p1.jpg' returning 1) select count(*) from d$q$,
      '0', who || ': a display copy is not deleted');
    perform t.eq($q$with d as (delete from storage.objects where bucket_id = 'originals' returning 1) select count(*) from d$q$,
      '0', who || ': an original is not deleted');
    perform t.eq($q$select count(*) from public.photo_originals$q$, '0', who || ': reads no reservation');
    perform t.throws_state(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), '42501', who || ': orphan_originals raises 42501');
    perform t.throws_state(format($f$select public.owner_objects_present('photos', array[%L])$f$, t.id('E1')::text || '/p1.jpg'), '42501',
      who || ': owner_objects_present raises 42501');
    perform t.reset();
  end loop;
end $do$;

-- A visitor: nothing reaches a row, and the reservations and the two functions are not even granted.
select t.visitor();
select t.eq($q$with d as (delete from public.photos where id in (t.id('p_shown'), t.id('p_hidden'), t.id('p_rejected')) returning 1) select count(*) from d$q$,
  '0', 'visitor: a DELETE by ids deletes no photos row');
select t.eq($q$with d as (delete from public.photos where event_id = t.id('E1') returning 1) select count(*) from d$q$,
  '0', 'visitor: a DELETE by event deletes no photos row');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'photos' and name = t.id('E1')::text || '/p1.jpg' returning 1) select count(*) from d$q$,
  '0', 'visitor: a display copy is not deleted');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'originals' returning 1) select count(*) from d$q$,
  '0', 'visitor: an original is not deleted');
select t.throws($q$select count(*) from public.photo_originals$q$, 'permission denied', 'visitor: photo_originals is permission denied');
select t.throws(format($f$select public.orphan_originals(%L)$f$, t.id('E1')), 'permission denied', 'visitor: orphan_originals is permission denied');
select t.throws(format($f$select public.owner_objects_present('photos', array[%L])$f$, t.id('E1')::text || '/p1.jpg'), 'permission denied',
  'visitor: owner_objects_present is permission denied');
select t.reset();

-- Nothing was lost.
select t.eq($q$select count(*) from public.photos where event_id = t.id('E1')$q$, '4', 'every photos row is still there');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'originals'$q$, '1', 'the original is still there');
select t.eq($q$select count(*) from storage.objects where bucket_id = 'photos' and name = t.id('E1')::text || '/p1.jpg'$q$, '1', 'the display copy is still there');
select t.eq($q$select count(*) from public.photo_originals$q$, '1', 'the reservation is still there');

-- The owner, in the order deletePhotos uses: every request works, so the refusals above are not an empty fixture.
select t.login('O');
select t.eq($q$select count(*) from public.photo_originals$q$, '1', 'owner: reads the reservation');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'originals' returning 1) select count(*) from d$q$, '1', 'owner: deletes the original');
select t.eq($q$with d as (delete from storage.objects where bucket_id = 'photos' and name = t.id('E1')::text || '/p1.jpg' returning 1) select count(*) from d$q$, '1', 'owner: deletes the display copy');
select t.eq($q$with d as (delete from public.photos where id in (t.id('p_shown'), t.id('p_hidden'), t.id('p_rejected')) returning 1) select count(*) from d$q$, '3', 'owner: deletes the three photos rows by id');
select public.orphan_originals(t.id('E1'));
select t.reset();
