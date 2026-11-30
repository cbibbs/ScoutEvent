-- storage tables are created by the stubs, not by a migration, so they
-- get their grants by hand. The public tables need nothing here: the
-- default privileges in stubs.sql already covered them when created.
grant select, insert, update, delete on storage.objects, storage.buckets
  to anon, authenticated;
grant select on auth.users to service_role;
