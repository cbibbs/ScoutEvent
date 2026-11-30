-- Grants Supabase would have given the pre-existing tables (the
-- migration under test creates none of these).
grant select, insert, update, delete on public.events, public.photos
  to anon, authenticated;
grant select, insert, update, delete on storage.objects, storage.buckets
  to anon, authenticated;
grant select on auth.users to service_role;
