# Policy tests (`npm run test:db`)

Runs every file in `supabase/migrations/` twice (idempotency) on a throwaway
local Postgres 16, then asserts the access rules per role. It never connects
to a remote database and removes its cluster, including when a run fails.

- `stubs.sql`: stand-ins for what Supabase provides (roles, `auth`, `storage`,
  `pgcrypto` in an `extensions` schema). Not Supabase: T2.7 stays a live check.
  Supabase's default privileges on `public` are reproduced (`all` for `anon`,
  `authenticated`, `service_role` on new tables, functions and sequences), so
  the cases exercise the migration's own grants and revokes against the real
  baseline. No per-test grant patching.
- `helpers.sql`, `fixtures.sql`: the `t` schema (`t.login`, `t.visitor`,
  `t.eq`, `t.throws`...) and two events with photos of every status.
- `cases.sql`: one case per `-- case:` line, each in its own transaction that
  rolls back. A failure prints the case name and the assertion that failed.
- `run.mjs`: the runner, plus one real two-session test for the place cap.

Needs `/usr/lib/postgresql/16/bin` (override with `PG_BIN`) and, when run as
root, a `postgres` OS user (override with `TESTDB_OS_USER`). Port 54329
(`TESTDB_PORT`).
