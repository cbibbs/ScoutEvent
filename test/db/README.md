# Policy tests (`npm run test:db`)

Runs every file in `supabase/migrations/` twice (idempotency) on a throwaway
local Postgres 16, then asserts the access rules per role. It never connects
to a remote database and removes its cluster, including when a run fails.

- `stubs.sql`: stand-ins for what Supabase provides (roles, `auth`, `storage`,
  `pgcrypto` in an `extensions` schema, and Storage's versioning schema: the
  `versioning_status` column, the version columns on `storage.objects` and its
  unique indexes per *current* version, as hosted Storage has them since T3P.30).
  Not Supabase: T2.7 stays a live check. `realtime.messages` and `realtime.topic()`
  are stubbed as the live project's catalogue reads (Feature 012 T0.3, T6.1), so the
  `tv-now` policies can be exercised; whether the provider enforces them is a live check (T9.4).
  Supabase's default privileges on `public` are reproduced (`all` for `anon`,
  `authenticated`, `service_role` on new tables, functions and sequences), so
  the cases exercise the migration's own grants and revokes against the real
  baseline. Two cases (T2.6, T2.7) re-grant `update (event_id)` on
  `photos` inside their rolled-back transaction, on purpose, so that the row-level
  `WITH CHECK` is what they test; the column grant itself is pinned by the T2.10
  cases. No other per-test grant patching.
- The Feature 009 tables' explicit grants are pinned by a re-apply test in
  `run.mjs` (below), because the stubbed defaults would otherwise supply them.
- `helpers.sql`, `fixtures.sql`: the `t` schema (`t.login`, `t.visitor`,
  `t.eq`, `t.throws`..., and for Feature 006 `t.open_originals`, `t.put`,
  `t.seed_object`, `t.reserve`, `t.submit_original`) and two events with photos of every status.
- `cases.sql`: one case per `-- case:` line, each in its own transaction that
  rolls back. A failure prints the case name and the assertion that failed.
- `run.mjs`: the runner, plus tests that cannot run inside one rolled-back
  transaction:
  - one real two-session test for the place cap (Feature 009);
  - one re-apply test for Feature 009's migration: it revokes every privilege
    on the two approver tables from `anon` and `authenticated`, re-applies the
    file, and asserts exactly the grants it states (not the defaults);
  - three re-apply tests for Feature 006's migration. Re-applying it keeps
    an originals budget an operator has opened, it refuses to apply,
    without flipping the flag back, while the `originals` bucket is
    public, and it resets the bucket's size limit and MIME list (never
    `public`).

Needs `/usr/lib/postgresql/16/bin` (override with `PG_BIN`) and, when run as
root, a `postgres` OS user (override with `TESTDB_OS_USER`). Port 54329
(`TESTDB_PORT`).
