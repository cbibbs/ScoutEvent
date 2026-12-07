-- Feature 012, "What's on the TV now": who may send and receive on the
-- private Broadcast channel `tv-now:<event id>` (design §4b; T6.3).
-- Policies only, on the provider's realtime.messages table. Nothing is
-- stored: a client's broadcast is never written to this table.
--
--   receive: the owner and co-approvers (can_moderate_event).
--   send:    the event's owner alone (US-57).
--
-- Both are `to authenticated`, so the anon role gets neither. Both admit
-- extension = 'broadcast' only: never widen the send policy to other
-- extensions, because a `persistence` write would store reports (T0.2, item 5).
-- `exists` with string equality never raises on a malformed topic, as a cast
-- of the topic's tail to uuid would.
--
-- Applied as `postgres`, which the provider's supautils policy_grants lets
-- manage policies on realtime.messages (T0.3). Every statement is idempotent.

drop policy if exists "tv-now: members receive" on realtime.messages;
create policy "tv-now: members receive" on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and exists (
      select 1 from public.events e
      where (select realtime.topic()) = 'tv-now:' || e.id::text
        and public.can_moderate_event(e.id)
    )
  );

drop policy if exists "tv-now: the owner sends" on realtime.messages;
create policy "tv-now: the owner sends" on realtime.messages
  for insert to authenticated
  with check (
    extension = 'broadcast'
    and exists (
      select 1 from public.events e
      where (select realtime.topic()) = 'tv-now:' || e.id::text
        and e.organizer_id = (select auth.uid())
    )
  );
