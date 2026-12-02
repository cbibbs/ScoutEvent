# supabase/

Database migrations and email templates for the live Supabase project.
The cross-cutting rules live in `specs/PROJECT.md` under "Migrations and
deploy order"; this file is the short version for someone about to
change something in here.

## migrations/

Applied to production by Supabase's GitHub integration when changes
reach `main`. Nobody pastes these into the SQL Editor any more.

- **One new file per change**, named `YYYYMMDDHHMMSS_what_it_does.sql`.
  Never edit a migration that has already been applied; write a new one.
- **Keep every migration idempotent.** `create table if not exists`,
  `create index if not exists`, `drop policy if exists` before each
  `create policy`, `create or replace` for functions, `on conflict do
  nothing` for seed-style inserts. A partly applied batch must be safe to
  run again, and the deploy offers no rollback.
- **The code ships at the same moment, not after.** Vercel and Supabase
  start from the same push and neither waits for the other, so the
  application must work with its own migration not yet applied.
- **Check the migration actually ran, and don't use GitHub to do it.**
  A failed migration still leaves the new code deployed, because Vercel
  never hears about it. The only Supabase check on a commit is
  "Supabase Preview", which always says *skipped* on this plan and has
  nothing to do with production. The production deploy posts nothing to
  GitHub, so a success and a failure look identical there. Exercise
  what the migration enables, or read Branching → `main` in the
  Supabase dashboard. Branching → GitHub connection should say
  "Connected".

## templates/

`magic-link.html` is the branded sign-in email. It is not deployed by
anything: the Supabase dashboard only allows editing email templates once
a custom SMTP server is configured, and none is. It is kept for when one
is (see the custom SMTP open decision in `specs/CONSTITUTION.md`).

## Why there is no config.toml

The deploy's Configure step applies `supabase/config.toml` to the live
project's settings — auth, redirect URLs, email. A hand-written one could
silently overwrite settings that work today. If one is ever added,
generate it from the live project with the Supabase CLI; do not write it
from scratch.

## Numbering after 2026-12-01

`20261202000000_originals_lifetime_and_checks.sql` was numbered a day
ahead of when it was applied (2026-12-01). **Every later migration must
use a version greater than `20261202000000`.** The Supabase CLI refuses a
local migration that is older than one already applied, unless given
`--include-all`. What the GitHub integration does in that case is
unverified, and per `specs/PROJECT.md` a failure there shows nothing on
GitHub. (Feature 006 T3P.28.)
