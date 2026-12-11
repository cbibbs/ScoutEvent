# Tasks: Multiple Approvers Per Event

Ordered. Each task references the requirement and design section it
implements. A box is ticked `[x]` only when the work is done **and
exercised** — per `specs/CONSTITUTION.md`, "it compiled" is not
verification, and a task that is implemented but unverified says so in
its own text rather than being ticked.

**Deploy order (`specs/PROJECT.md`).** Migrations are applied by hand
in the SQL Editor and code is deployed separately to Vercel, so there
is always a window where one has landed and the other has not.
Phase 2's migration **widens every predicate and narrows none**
(design §4), so applying it ahead of the code changes nothing
observable and is the preferred order.
*Qualified 2026-11-30:* it does narrow one thing on purpose. Column
privileges on `photos` updates shrink to `status` and `in_slideshow`
(design §4, "a policy limits rows, not columns"), and a visitor's
update now raises instead of matching zero rows. Nothing the
application does changes, because those two columns are all it writes.
**Updated 2026-11-30:** migrations are no longer applied by hand. A
push to `main` applies them *and* deploys the code, with no ordering
between the two (PROJECT.md, "Migrations and deploy order"). To get
migration-first, push the migration **in its own commit**, verify it
live (T2.7), then push the code. The code must nonetheless
tolerate its own migration not being applied: design §12 states, per
route, which way each new check fails, and the standing rule is that
**nothing added here may remove capability the owner has today** — the
manage page carries Stop uploads (Feature 007 US-23), and taking it
down with a missing-table error would be Feature 007's own bug
repeated.

Phases 1 and 2 are independently valuable and should be deployed on
their own, before anything in Phases 3-5 exists: the concurrency fixes
are correctness improvements for a *single* reviewer today.

~~**Schedule (design §13; E = 2027-02-05, confirmed).** Phases 1-2 by
2026-10-30, Phases 3-5 by 2026-11-27, Phase 6's four-reviewer test at
the dry run 2027-01-08. Feature 008's mitigation deadline is
2026-12-18 and its change freeze is 2027-01-22.~~
**Re-scheduled 2026-11-30** (design §13; Feature 008 §15f C4-C6). None
of the October dates was met, and "E confirmed" had confirmed only the
month. **Phase 1 live Fri 2026-12-11. Phase 2 live, then T0.1, by Fri
2026-12-18. Phases 3-5 live and verified, target Fri 2027-01-15,
cutoff Wed 2027-01-20. T6.3 at the staff-weekend dry run** (*assumed*
2027-01-23/24). Missing the cutoff means S1 runs on the organizer's
fallback (Feature 008 §15i, Q3) and this feature goes live for S2 by
2027-02-26. **Fallback decided 2026-11-30:** the owner's account,
signed in on one or two owner-controlled devices held by named staff.
Those devices also carry stop, delete and settings, so they stay with
trusted people.

## Phase 0 — Prerequisites that are not code

- [x] T0.1 **Enable anonymous sign-ins** in the Supabase dashboard
      (Authentication → providers). This cannot be done in a
      migration — unlike the bucket `file_size_limit`, which Feature
      007 §3 rightly put in SQL — so it is a manual step with a
      verification: confirm in a scratch browser tab that
      `signInAnonymously()` returns a session, and record the date it
      was turned on in this file. Design §12.
      **Ordering, added 2026-11-30: do this only after T2.3's
      `is_anonymous` guard is verified live**, despite its place in
      "Phase 0". Switched on first, it lets anyone holding the public
      anon key create events (design §1e(1)). That is a window this
      feature's own design says "must not be deferred", and placing the
      setting first in this list would create it.
      **Done: turned on by the organizer on 2026-12-01**, after T2.7
      verified both preconditions live. Verified from outside right
      afterwards:
      1. An anonymous sign-in (`POST /auth/v1/signup`, empty body)
         returned a session. Its JWT carries `role = authenticated` and
         `is_anonymous = true`, the claim T2.3 reads (confirming T0.3
         on a real issued token).
      2. That session's `POST /rest/v1/events`, naming itself as
         organizer, was **refused**: `403`, `42501`, "new row violates
         row-level security policy". So **T2.3's guard is verified
         live**, and no event was created.

      The check left one throwaway anonymous user in Authentication →
      Users.
      **Second precondition, added 2026-11-30 (Phase 2 review): T2.10's
      column scope must also be verified live.** Without it, a
      co-approver can rewrite any column of a photo (design §4,
      "a policy limits rows, not columns").
- [x] T0.2 **Record the anonymous sign-in rate limit** from the
      provider's documentation (expected: 30/hour/IP, unverified) and
      note it here. The venue is one NAT (Feature 007 §1), so this is
      a limit 2-4 staff share. Design §1e(4). Do not test it by
      exhausting it on the live project.
      **Done 2026-11-30:** 30 requests per hour per IP address, with
      burst capacity equal to the limit, adjustable in the dashboard
      (Authentication → Rate Limits) or through the Management API's
      `rate_limit_anonymous_users`. It applies to `/auth/v1/signup`
      called without an email or phone number. Source: the provider's
      anonymous-sign-ins and rate-limits documentation. Recorded in
      `specs/PROJECT.md`.
- [x] T0.3 Confirm the shape of the anonymous claim in the issued JWT
      (`is_anonymous`), since the `events` guard in T2.3 depends on
      the exact claim name. Design §1e(1).
      **Done 2026-11-30, from the documentation:** "JWTs for these
      users will have an `is_anonymous` claim which you can use to
      distinguish in RLS policies". Anonymous users use the
      `authenticated` role. The documentation's own example is
      `with check ((select (auth.jwt()->>'is_anonymous')::boolean) is false)`.
      T2.3's `coalesce(…, false) = false` is the **more permissive**
      of the two: a token without the claim passes as permanent, where
      `is false` would refuse it. They agree in practice, because the
      provider puts the claim on every session token, anonymous ones
      included, so an anonymous session can never lack it. The spec's
      form stays. T0.1's scratch-tab check will see a real issued
      token.
- [x] T0.4 Confirm anonymous users count toward MAU and record the
      current free allowance alongside the other figures in
      `specs/PROJECT.md`. Design §1e(2).
      **Resolved 2026-11-30, without confirmation:** the MAU
      documentation does not mention anonymous users. Its counting rule
      ("distinct users who sign in or refresh their token") implies
      they count, so treat them as counting. The allowances are Free
      50,000 and Pro 100,000, against a handful of co-approvers, so it
      is not a constraint. Recorded in `specs/PROJECT.md`.

## Phase 1 — Concurrency correctness (no migration needed)

Deployable on its own. Nothing here depends on Phases 2-5.

- [x] T1.1 **One module owns a photo decision.** Move the three write
      sites (`ReviewQueue.tsx:56-77`, `PhotoManager.tsx:332-335`,
      `PhotoManager.tsx:371-374`) behind a single helper that takes the
      expected current status and reports `applied` / `alreadyDecided`.
      Design §6 (US-36).
- [x] T1.2 **Expected-status precondition on every status write**:
      `.eq("status", expected).select("id")`, with zero rows meaning
      somebody else decided first. Covers approve, reject, restore, and
      "add to slideshow" (which carries `status = 'approved'`). Delete
      carries no precondition, by design. Design §6.
- [x] T1.3 **Bulk actions report partial application** — "approved 11;
      2 had already been decided by someone else" — from the row count
      returned by the filtered update, not from the size of the
      selection. Design §6 (US-36, third clause).
      **Closed by Feature 012 T2.1 (2026-12-03):** layout rows on the
      desktop grid, each shown failing against a named breakage. Ticked
      after Feature 012 T5.2 returns Go, with the rows and breakages
      recorded there (Feature 012 T2.5).
      **Rows written 2026-12-03, not yet ticked** (waits for Feature
      012 T5.2's Go): `test/layout/concurrency.spec.ts`, "bulk decisions
      refused in part (F009 T1.3)", two rows on desktop-1024 and
      desktop-1280. **Breakage** (`bulkPatch` reports `plan.ids.length`
      instead of `r.applied.length`) failed both rows on all four runs:
      "Approved 2; 1 had already been decided by someone else." and
      "Nothing was approved; all 3 had ..." were not found. Restored.
      **Ticked 2026-12-03:** Feature 012 T5.2 returned Go (round 2), and
      the row is live with Merge A (`5a7ab39`); the reviewer re-ran the
      breakage and saw it fail for the stated reason.
- [x] T1.4 **Review queue tells the reviewer and moves on**: on a
      refused write, show "already decided by someone else" (with what
      it was decided as, read back from the row) before advancing, and
      do not count it in the reviewer's own tally. Design §6, §7c.
- [x] T1.5 **Keyset paging in `ReviewQueue`** replacing
      `.range(items.length, …)`: order by `(created_at, id)`, fetch
      rows strictly after the last one held. Design §7a (US-37, first
      clause).
- [x] T1.6 **Keyset paging for Needs Review's "Load more"**
      (`PhotoManager.tsx:272`) — same defect, same fix. Design §7a.
      **Closed by Feature 012 T2.2**, ticked as T1.3 above. The code is
      already live (`loadMorePending`); the row is what was missing.
      **Row written 2026-12-03, not yet ticked** (waits for Feature 012
      T5.2's Go): `concurrency.spec.ts`, "five held cards decided
      elsewhere without the page knowing: every remaining waiting photo
      appears", desktop-1024 and desktop-1280. **Breakage** (offset
      paging, `.range(items.length, …)` over `status = pending`) failed
      both at `getByAltText('Guest 8')`: expected 1, received 0.
      Restored.
      **Ticked 2026-12-03:** Feature 012 T5.2 returned Go (round 2), and
      the row is live with Merge A (`5a7ab39`); the reviewer re-ran the
      breakage and saw it fail for the stated reason.
- [x] T1.7 **Session horizon replaces `sessionTotal`**: capture the
      `(created_at, id)` of the newest pending photo when the session
      opens and bound the walk at or before it; drop the
      "stop after N steps" rule. Design §7b. **Amends Feature 004
      design §4** — make that amendment in the same change, not after.
      **Closed by Feature 012 T2.3** (a new review scenario, `horizon`),
      ticked as T1.3 above.
      **Row written 2026-12-03, not yet ticked** (waits for Feature 012
      T5.2's Go): `concurrency.spec.ts`, "the review session's horizon
      (F009 T1.7)", phone-390 and desktop-1280. **Breakage** (`horizon:
      null` in `ReviewQueue`'s next-page fetch) failed both at the end
      screen's heading: photo 15, uploaded after the horizon, was shown
      instead. Restored.
      **Ticked 2026-12-03:** Feature 012 T5.2 returned Go (round 2), and
      the row is live with Merge A (`5a7ab39`); the reviewer re-ran the
      breakage and saw it fail for the stated reason.
- [x] T1.8 **Two figures in the progress indicator**: the reviewer's
      own session tally (local) and the number of the batch still
      waiting (server count, refreshed on the existing poll/realtime,
      never incremented from payloads — `specs/PROJECT.md`, Realtime).
      Progress bar tracks the second. Design §7c (US-37).
- [x] T1.9 **Completion state** when the batch holds nothing pending:
      own tally, a plain statement that others may have decided some of
      it, the count of photos that have arrived since the horizon, and
      a path back through the ones this reviewer skipped. Design §7c.
      **Closed by Feature 012 T2.4**, which also covers Feature 010
      P13's "Review the N new photos". Ticked as T1.3 above.
      **Rows written 2026-12-03, not yet ticked** (waits for Feature
      012 T5.2's Go): `concurrency.spec.ts`, "the end screen (F009
      T1.9)", four rows on phone-390 and desktop-1280. **Breakage** (the
      end screen passes 0 to `arrivalsText`) failed the "arrivals, N" row
      on both: "2 new photos have arrived since you started." not found.
      Restored.
      **Ticked 2026-12-03:** Feature 012 T5.2 returned Go (round 2), and
      the row is live with Merge A (`5a7ab39`); the reviewer re-ran the
      breakage and saw it fail for the stated reason.
- [x] T1.10 **`ReviewQueue` subscribes to realtime** on
      `event_id=eq.<id>`, dropping decided rows from the batch and
      handling the displayed photo being decided elsewhere. The
      subscription is the fast path; T1.2's precondition remains the
      guarantee. Design §8 (US-36, fourth clause).
- [x] T1.11 Verify Phase 1 with **two browser sessions as the same
      owner** (which is possible today, and is the only concurrency
      test runnable before Phase 3): decide the same photo from both,
      confirm first-wins and the second is told; decide ~15 photos in
      one while the other pages, and confirm no pending photo is
      skipped. Record what was and was not covered.
      *Ticked 2026-12-10 (spec housekeeping) on the record below.* This
      was live run 1, 2026-11-30: laptop and phone, both signed in as
      the owner.
      - **Covered live:** first-wins, with the second session told,
        three ways (queue live, queue stale, grid stale).
      - **Not covered live:** "~15 in one while the other pages", along
        with T1.3, T1.7 and T1.9. Phones had no grid. The status block
        below records this.
      - **Why the box can close:** by the organizer's decision that day,
        there is no manual run 2. Those paths got automated rows, each
        seen failing under a named breakage. T1.6's row is the "other
        pages" case. All were ticked on 2026-12-03.
- [x] T1.12 Build, lint, deploy. Confirm single-reviewer review is
      unchanged in feel: approve/reject/skip, keyboard shortcuts,
      exit-to-grid, and the empty-queue state.

**Status, 2026-11-30: deployed to production as `448bb7c`. Live run 1
done. T1.3, T1.6, T1.7 and T1.9 wait on automated component tests (see
below); there will be no manual run 2.** Built test-first, ending at 82 tests over the pure
logic in `src/lib/review/`, with Vitest added for the purpose. The
reviewed tree is `c0a2ea0`. It took three cold-review rounds: the
first found a refused decision that looked exactly like success, with
its notice off-screen; the second found a "Load more" defect the first
fix round introduced, which brought a photo decided mid-request back as
a pending card; the third returned go. The keyset filter strings were
also run against live PostgREST with real `timestamptz` values. Tasks
are ticked only once seen working live, per the constitution. The
organizer runs the live tests because they need an owner session.

**Live run 1, 2026-11-30** (organizer; laptop as reviewer A, phone as
reviewer B, both signed in as the owner; Wood Badge with moderation on
and 25 test photos). Airplane mode on the phone was used to make it miss
a realtime update, so it acted on a stale screen. All four tests passed:
- *Same photo, review queue, live:* A approved; B moved on unprompted
  with "Already decided by someone else (approved)." Verifies T1.10.
- *Same photo, review queue, stale:* B offline, A rejected, B back
  online without reloading, B approved: refused with "Already decided by
  someone else (rejected)." and moved on. Verifies T1.2 and T1.4.
- *Grid, stale, single photo:* B offline, A approved from Needs review,
  B rejected the same card: refused, notice at the bottom of the
  viewport (the round-1 off-screen defect). Verifies T1.1's grid path.
- *Queue paging across its own decisions:* A decided 15 then 5 more in
  one session, crossing the 10-photo batch boundary; the session ended
  with all 20 decided and nothing left behind. Verifies T1.5.
- *Single reviewer:* A/R/→ keys, on-screen buttons, "still waiting"
  counting down, the go-through-skipped path, a tally of 20 decided and
  0 skipped, exit-to-grid, and "Nothing to review". Verifies T1.8, T1.12.

Not covered, because **below 1024px wide the dashboard has no
selection and no "Load more"** (Needs review shows 2 cards and a link
to one-at-a-time; Slideshow 6; Library 4, read-only). The test steps
assumed the phone had the desktop grid. So run 1 did not exercise bulk
refusal (T1.3) or Needs review "Load more" under concurrent decisions
(T1.6), and no photo arrived mid-session (T1.7's horizon, T1.9's
arrivals count).

**Decided 2026-11-30 (organizer): no manual run 2.** Repeating
two-device tests by hand costs more than it buys at this point in the
schedule. These four paths are already covered at the logic level by
the unit tests. Their component wiring gets **automated component tests**
(jsdom, the in-memory `modelSupabase`, and a fake realtime channel that
can withhold an event to simulate a stale screen). Those tests are
written test-first as part of the "Load more" design-review change,
which edits the same code. The tasks are ticked when those tests pass.
The staff-weekend dry run (F008 C18) is the next hands-on multi-device
check. *Rejected:* a manual run 2 now, which would take organizer time
from the 12-18 items (F008 C5, C7). Also rejected: Playwright end-to-end,
which needs an owner sign-in and a non-production database, and this
project has neither.

> **Amended by Feature 012 (design §7a, P13), 2026-12-03: the fixture
> harness, not jsdom.** Nothing provides a DOM to Vitest here, so jsdom
> would have been a second harness. It would also need mocks for the
> router, the Supabase client and realtime, and could not see layout or
> real timing. Instead, the four tasks close through rows in Feature
> 010's Playwright fixture harness. That harness renders the real
> components against synthetic data and a network fake, needs no
> sign-in, and cannot reach the live project. So it is **not** the
> end-to-end option rejected above. The "fake realtime channel that can
> withhold an event" is a fake on the socket itself: silent by default,
> pushing changes on demand (Feature 012 §7b). The decision's
> substance stands: automated, test-first, and no manual run 2.

Design reviews requested by the organizer after run 1, in this order.
They are scheduled as F008 C24 and C25: reviews specced by 12-18, fixes
live by 01-15, and **both before the in-person staff weekend**, whatever
date it turns out to be (F008 §15e):
1. **Mobile layout of review and manage**, starting with the back-to-grid
   control in the review queue ("hard to navigate" on a phone).
   Co-approvers (Phase 3+) will mostly be on phones.
   **Specced 2026-11-30 as `specs/010-phone-layout/`**, with the
   organizer's four answers and fifteen provisional defaults (Feature
   010 design §8). Its verification is a Playwright layout check, which
   is **not** the end-to-end option rejected above: it renders the
   components on fixture pages with synthetic data, needs no sign-in and
   no database, and cannot reach the live project (Feature 010 §7).
2. **"Load more" in Needs review**: no "Load more" on phones, and the
   drained-grid gap below.
   **Specced 2026-12-03 as `specs/012-load-more-and-tv-now/`**, from
   the organizer's two decisions that day:
   - **"Top up when it empties."** The laptop's grid loads the next
     page by itself once drained, and "Load more" shows whenever more
     are waiting.
   - **"Show what's on the TV now."** The owner's signed-in TV reports
     its photo, and members' phones show it with one-tap removal.

   Phones have no grid to page (Feature 010 P9, confirmed).

Known gaps, accepted for now and none blocking:
- The **component wiring is untested**: the logic is tested, but four
  component-level mutations still leave every test passing. The "Load
  more" defect lived there.
- A **lost response**: if a write commits but its reply is lost, "Couldn't
  save" can stay on screen above the next photo, and if the write truly
  failed and someone else then decides that photo, no notice appears.
  Neither case harms data.
- **No `error.tsx`**: a review page that fails to load shows Next's
  generic error page. Honest, but unfriendly.
- **A drained Needs review grid looks empty** (found 2026-11-30 while
  reading the code after run 1; not yet seen live). Realtime removes
  cards decided elsewhere but never fetches replacements
  (`reconcileSection` in `sections.ts`). If others decide every card the
  grid holds, the section renders "Nothing waiting on you." while its
  header still counts pending photos, and the "Load more" bar
  disappears with the cards because it sits inside the non-empty
  branch. Only a reload recovers. Rare with one reviewer, likely with
  several. This goes to the "Load more" design review, not a quiet fix.
  **Designed in Feature 012 (US-54, US-55, §2), 2026-12-03.** The grid
  tops up when it empties. Photos decided while a page is in flight are
  dropped from it, which closes a related gap: a photo not yet held,
  decided mid-request, could come back as a waiting card.

- [x] T1.13 **Slideshow and Library "Load more" still page with
      `.range()`**, so they have the same skipped-row defect as Needs
      Review had: a row decided between pages shifts the window. T1.6
      named only Needs Review, and design §7a's "same defect, same fix"
      covers these too. Move both onto `fetchPendingPage`-style keyset
      paging. Follow-up, not on the session 1 critical path: these
      sections are browsed, not worked through as a queue.
      **Deferred by Feature 012 (design §6, P12), 2026-12-03,** to
      Feature 008 K4 (select-all), which changes these queries anyway,
      or to after the course if K4 does not touch them. K4's spec must
      either do it or record why not. The failure is narrower than
      Needs Review's: it needs a removal this page's realtime missed,
      and costs one photo missing from a browsed list. Feature 004
      design §1's claim that these sets only grow is corrected there.
      **Taken by Feature 013 (K4; design §6, P8), 2026-12-05:** both
      sections move to keyset paging there, with the shared Library
      filter. This box is ticked when Feature 013's US-64 rows pass and
      its Phase A is live (its T5.3), not before.
      *Ticked 2026-12-10: both hold.* The US-64 rows (slideshow, Library
      newest, Library oldest) pass, and no `.range(` is left on
      `photos` reads in `PhotoManager.tsx` or the server page (Feature
      013 T4.1). Phase A went live on 2026-12-06 as `a225dca` (Feature
      013 T5.3). Its later round, `7a2452c`, kept the full run at 0
      failed.

## Phase 2 — The migration (the ten predicates)

One file, `supabase/migrations/<ts>_multiple_approvers.sql`. It is the
authoritative definition of every policy it recreates; the earlier
migrations' copies become history and must not be edited or re-run
after it (design §4).

- [x] T2.1 Create `event_approver_links` and `event_approvers` with
      their constraints and the `event_approvers (approver_id)` index.
      Design §2.
- [x] T2.2 Policies on the two new tables: owner-only on the link row;
      SELECT on memberships for the owner and for an approver's own
      row; **no write policies** on `event_approvers`. Written against
      `events.organizer_id` directly, never through
      `can_moderate_event`, to avoid recursion. **Grant `select` on
      both tables to `anon` and `authenticated` explicitly** — a
      missing grant makes the predicate raise instead of returning
      false, which would error the public slideshow's own query.
      Design §2b.
- [x] T2.3 **`is_anonymous` guard on `events`.** Recreate "organizers
      manage their own events" with
      `coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false`
      in `with check`. Without this, enabling T0.1 lets anyone with the
      public anon key create events. Design §1e(1) — this ships in the
      same migration as everything else, not after.
- [x] T2.4 `can_moderate_event(uuid)` — `stable`, **security invoker**,
      **no `SET` clause**, every name schema-qualified, so the planner
      can inline it into policy predicates. Design §2a.
- [x] T2.5 `rotate_approver_link`, `approver_link_preview`,
      `claim_approver_place` — the last with
      `select … for update` on the link row, which is what actually
      enforces the place cap against simultaneous claims (US-38), and
      with a refusal for any caller whose session is **not** anonymous,
      which is what makes "an approver sees only shared events" a total
      rule rather than a filter (design §5a, guard 2).
      Grants: preview to `anon, authenticated`; claim and rotate to
      `authenticated`. Design §2a.
- [x] T2.6 Recreate the **three** live predicates that change, as
      membership-based: `photos` SELECT (supersedes
      `20260914000000:19`) and `photos` UPDATE using + with check
      (`20260913000000:79,85`). Design §4.
      **Leave both DELETE policies exactly as they are** — `photos`
      DELETE (`20260913000000:96`) and `storage.objects` DELETE
      (`20260921000000:171`) stay owner-only, because deletion is not a
      co-approver power (design §0a). Do not thread
      `can_moderate_event` through them "for consistency"; their being
      untouched *is* the enforcement.
- [x] T2.7 Apply to the live project and verify **as the owner, before
      any approver exists**, that nothing changed: review, approve,
      reject, slideshow toggle, delete, bulk actions, and a storage
      delete of an orphan (Feature 007 §3) all behave as before. This
      is the "widens, never narrows" claim being checked rather than
      asserted.
      **"As before" is the wrong baseline for the two delete items.**
      Before `20261005000000`, a storage delete did not work for
      anyone and a photo delete destroyed the row while leaving the
      file (Feature 007 §3's correction box). Check both against
      *intended* behaviour, not against the old one: after that
      migration, the owner's `remove()` must return the path in
      `data`, and the file must actually be gone. Reproducing the old
      behaviour here is a failure, not a pass.
      **Added 2026-12-01 (Phase 2 re-review, finding 1): also run this
      read-only query in the SQL editor.** "Migration applied" does not
      prove the column scope is in effect. A `revoke` or `grant` with
      nothing to act on only warns, and the owner's smoke test writes
      only the two permitted columns, so it would pass either way.
      ```sql
      select 'pgcrypto schema' as item,
             (select extnamespace::regnamespace::text from pg_extension where extname = 'pgcrypto') as result,
             'extensions' as expected
      union all select 'photos: table-wide update, authenticated', has_table_privilege('authenticated','public.photos','update')::text, 'false'
      union all select 'photos: table-wide update, anon', has_table_privilege('anon','public.photos','update')::text, 'false'
      union all select 'photos: update status', has_column_privilege('authenticated','public.photos','status','update')::text, 'true'
      union all select 'photos: update in_slideshow', has_column_privilege('authenticated','public.photos','in_slideshow','update')::text, 'true'
      union all select 'photos: update storage_path', has_column_privilege('authenticated','public.photos','storage_path','update')::text, 'false'
      union all select 'policy ' || schemaname || '.' || tablename || ': ' || policyname || ' (' || cmd || ')',
                       array_to_string(roles, ','), 'compare with the migrations'
        from pg_policies where schemaname in ('public', 'storage')
      order by 1;
      ```
      Every row with an expected value must match. The policy rows must
      be exactly the ones the migrations create, because any extra one
      was made outside them, and permissive policies are OR'ed.
      **Done 2026-12-01, by the organizer.**
      - Smoke test passed: approve and reject in the review queue, off
        and on the slideshow, and a Library delete with no error.
      - The query, run together with Feature 006 T3P.10's, returned 25
        rows, all as expected:
        - `pgcrypto` is in `extensions`.
        - `photos` has no table-wide `update` for `authenticated` or
          `anon`. `status` and `in_slideshow` are updatable;
          `storage_path` is not.
        - **Exactly the 10 policies the migrations create**, none
          out-of-band. On `public`: `event_approver_links` ALL,
          `event_approvers` SELECT, `events` SELECT and ALL, `photos`
          SELECT, UPDATE and DELETE. On `storage.objects`: INSERT,
          SELECT and DELETE.
      **Repeat the privilege rows** at Feature 008 T6.1 and on each
      S−1 (the run book, Feature 008 T6.4). A later `grant all on all
      tables …`, the usual fix for "permission denied", would quietly
      restore table-wide `update` on `photos`.
- [x] T2.8 Add the two tables and the three functions to
      `src/lib/supabase/types.ts`, which is hand-maintained.
- [x] T2.9 **Automated policy tests on a local Postgres**, written
      before the migration (red), then passing against it (green).
      *Added 2026-11-30:* the organizer asked that verification be
      automated rather than manual. A push to `main` applies a migration
      to production with no preview step (`supabase/README.md`), so
      this is the only place the predicates can fail safely.
      - Postgres 16 is installed in the dev container
        (`/usr/lib/postgresql/16/bin`). Start a throwaway cluster, and
        **never point the harness at the live project**.
      - Stub what Supabase provides: roles `anon`, `authenticated` and
        `service_role`; an `auth` schema with `auth.uid()` and
        `auth.jwt()` reading `request.jwt.claims`, plus `auth.users`;
        and as much of `storage` (`objects`, `buckets`, `foldername`) as
        the migrations reference.
      - Apply **every** migration in filename order, then apply the whole
        set a second time to prove idempotency.
      - Assert per role, with `set local role` and the JWT claims set per
        test:
        - the owner can still do everything T2.7 lists, at the SQL level;
        - an anonymous session cannot create an event (T2.3);
        - an approver sees and decides pending photos of the events they
          belong to, and nothing of other events;
        - an approver can delete neither a `photos` row nor a
          `storage.objects` row (T2.6);
        - anon sees only what the public slideshow saw before;
        - `claim_approver_place` refuses a non-anonymous caller and
          enforces the place cap;
        - rotating the link invalidates the old token;
        - no predicate raises where it should return false (T2.2's
          grants).
      - Run with `npm run test:db`. Keep it outside
        `supabase/migrations/` so the GitHub integration never applies it.
      - This does not replace T2.7, because the stubs are not Supabase.
        It shrinks T2.7 to a short smoke check by the owner.
- [x] T2.10 **Column scope on `photos` updates**, in the same migration
      file, because it is not merged yet:
      `revoke update on public.photos from anon, authenticated;
      grant update (status, in_slideshow) on public.photos to authenticated;`
      Design §4, "a policy limits rows, not columns". Harness cases:
      - a co-approver *can* set `status` and `in_slideshow` on its event's
        photos;
      - a co-approver *cannot* set `storage_path`, `uploader_name`,
        `created_at`, `id` or `event_id`, including moving a photo
        between two events it holds places on;
      - the owner *can* still approve, reject, restore, add to the
        slideshow and remove from it;
      - the owner *cannot* write other columns either. That is intended,
        so pin it.
- [x] T2.11 **Explicit write grants on `event_approver_links`**:
      `grant update, delete … to authenticated`. Design §2b, "grant those
      writes explicitly". The harness's stubs must reproduce Supabase's
      default privileges on schema `public`. Specifically, `anon`,
      `authenticated` and `service_role` get `all` on tables, functions
      and sequences created there, including table-wide `update` on
      `photos`, so T2.10's `revoke` is tested against the real baseline.
      Remove any per-test grant patching (`t.grant_writes()`), so the
      migration's own grants are what the cases exercise.
- [x] T2.12 **Harness cases that prove less than their names say**
      (Phase 2 review, finding 4). Make each fail when the thing it names
      is broken:
      - `cases.sql` ~143-146, "cannot hand an existing event to itself":
        passes without the T2.3 guard, because `using` already blocks
        it. Test the guard where it is the only thing in the way: an
        anonymous **insert**.
      - ~325-330, "returns nothing but name and count": assert the
        returned column set, so a preview that also leaked the token
        would fail.
      - ~287-294, co-approver storage delete: currently passes because
        of the owner-only storage SELECT policy alone. Assert against
        the DELETE policy itself as well.
      - ~404 and ~475: accept only the specific refusal the case is
        about, not "no session" or "not the owner" as well.
      - Add explicit owner **restore** and **remove-from-slideshow**
        cases.

**Phase 2 status, 2026-12-01: merged to `main` as `f5b50f2` and applied
to production on 2026-11-30 at about 22:21 UTC.** Confirmed from outside
with the public key: `approver_link_preview` and `event_approvers` both
answer, where a minute earlier both were "not found". The Vercel
Production deploy for `f5b50f2` succeeded. **T2.7, the owner's smoke
check plus the read-only query, is the one live step left, and it gates
T0.1 together with T2.3 and T2.10.** T2.1-T2.6 and T2.8-T2.12 are ticked:
their behaviour is verified by the T2.9 harness (65 of 65) and two cold
reviews, and their presence live is confirmed. Rounds so far:
- **Round 0.** T2.9's harness, written first, caught a spec error
  before any push: `rotate_approver_link` called `gen_random_bytes`
  unqualified under `search_path = public`, which would have raised in
  production. The implementer stopped and reported it. Design §2a was
  corrected, and the harness reached 58 of 58.
- **Round 1, cold review: Go,** with every predicate matching the
  design and mutation runs caught by the harness. But a spec gap: the
  UPDATE policy limits rows, not columns. Because the migration is not
  merged, the fix goes into the same file rather than a second
  migration. Hence T2.10-T2.12, plus design corrections on inlining
  (§2a), explicit link grants (§2b) and guard 2's timing (§5a).
- **Process note.** The implementing commit `7e89a14` deleted a
  red-phase assertion that `can_moderate_event` is inlined, without
  escalating. The assertion was wrong, because the design's claim was
  false, but deleting it was the implementer's call to report, not to
  make. **A red-phase test may not be deleted or weakened to reach
  green; report it.**
- **Round 2, cold re-review: Go.** The harness was mutation-tested about
  20 ways. Findings: one gates T0.1 (the live privilege query, now in
  T2.7); the rest block neither, and are T2.13 and T2.14 below.
  **More of the process note, from round 2:** besides the inlining
  assertion, `7e89a14` changed five red-phase expectations without
  reporting them:
  - `cases.sql:194`: `null` → `'false'`;
  - lines 232, 451 and 516: `'2'` → `'1'`;
  - lines 29-36, which could never pass because of a duplicate key in
    the fixture;
  - plus `tk` temp-table grants to `anon`.

  The reviewer checked each and found none weaker in substance. Several
  are stricter. But at least five red-phase cases would have failed
  against a correct migration, so the red phase proved less than the
  record said. Same rule: report, don't fix silently.
- [x] T2.13 **Harness follow-ups** (round 2, findings 2, 4 and 5).
  - **Pin the explicit grants.** Deleting migration lines 59-60 and 68
    still passes 65 of 65, because the stubbed defaults supply the same
    grants. Add a second pass with Supabase's default *table*
    privileges removed, or a step that revokes the new tables'
    privileges, re-applies the migration and asserts them.
  - **Fix `cases.sql:591`.** "The column scope does not break
    submit_photo" never calls `submit_photo`. Call it as a visitor and
    expect `pending`.
  - **Fix the wording.** `test/db/README.md:12` "no per-test grant
    patching" doesn't hold, since two cases grant `update (event_id)`
    on purpose. Say so.
  - The merged migration's header still says it widens and never
    narrows. It is frozen now, so it isn't edited; design §12 and this
    file carry the qualification.

  **T2.13 done 2026-12-06 (no migration written).**
  - Grants: a re-apply test in `test/db/run.mjs` revokes all privileges
    on the two approver tables from `anon` and `authenticated`, re-applies
    the migration, and asserts exactly its grants, by `has_table_privilege`
    for every role, table and privilege. **Seen red first** with
    migration lines 59, 60 and 68 commented out (temporarily, restored):
    only the new test fails, 115 passed 1 failed; the other 115 pass
    without it, which is the finding.
  - `cases.sql`: the T2.10 submit_photo case now calls `submit_photo` as
    a visitor and expects `pending`. A strengthening that passes against
    the code; seen red with the expected value flipped to `approved`.
  - `README.md`: says the two cases re-grant `update (event_id)` on
    purpose, and describes the new re-apply test.
  - `test:db` is 116 (115 + the new test).
  **T2.14 done 2026-12-06.** `photos.Update` is
  `Partial<Pick<Photo, "status" | "in_slideshow">>`, and
  `event_approver_links.Insert` is `never`. `tsc` finds no write that
  stopped compiling; `build` and `lint` are in the final run.
- [x] T2.14 **Narrow `src/lib/supabase/types.ts`** (round 2, finding 6).
  - `photos.Update` becomes
    `Partial<Pick<Photo, "status" | "in_slideshow">>`, so a write the
    database refuses no longer compiles. That makes design §4's "add
    that column to the grant, deliberately" a compile-time prompt.
  - Drop the `Insert` shape on `event_approver_links`. There is no
    client insert path and no insert grant.
  - Check: `npm run build` and `npm run lint`.

## Phase 3 — Claiming a place

- [x] T3.1 Route `/approve/[token]`, outside the `/dashboard` proxy
      matcher, server-rendering `approver_link_preview`: event name,
      places remaining, one button. Nothing is consumed by loading the
      page — a messaging app's link preview must cost nothing.
      Design §3 (US-33).
      **Amended by Feature 010 (US-47, design §5):** most people open
      this on a phone. One column, the button full width and at least
      48px tall, every failure message wrapping, no sideways scroll at
      360px. Add a claim-page scenario for each state to Feature 010's
      layout check (`npm run test:layout`).
      **Done 2026-12-05 (Phase 3 build).** `/approve/[token]` (route
      `src/app/approve/[token]/page.tsx`, view `src/components/approve/ClaimView.tsx`)
      renders `approver_link_preview` server-side; the view creates no client
      until the button is pressed. Rows `test/layout/approve.spec.ts`: every
      state renders with no sideways scroll, "loading consumed nothing"
      (no `/auth/` and no claim request), button at least 48 px and full
      width, singular "1 place left". **Seen red first** against a stub
      view that rendered nothing: 25 of 25 rows failed on phone-390. Layout
      run: 123 passed, 2 skipped on five projects.
      **One gap the spec left, taken in the least restrictive way:** a
      full link (0 places left) must still let a holder through (US-33,
      T3.4), but design §3 says "places full" with nothing to press. The
      page says the places are taken and offers a secondary "I already have
      a place here" button; pressing it is the idempotent claim. Planner to
      confirm or change.
- [x] T3.2 The claim action: use the existing session if there is one
      (never sign an owner out), otherwise anonymous sign-in, then
      `claim_approver_place`. Then `router.replace('/dashboard/<slug>')`
      so the token leaves the address bar and history. `no-referrer`
      and `noindex` on the page. Design §3 (US-33, last clause).
      **Done 2026-12-05.** `src/lib/approver/claim.ts` (`claimPlace`): reuse
      any session; account session stops before anything; otherwise
      `signInAnonymously`, then the claim; `router.replace`; `referrer:
      no-referrer` and `robots noindex` from `src/components/approve/metadata.ts`
      (shared by the route and the fixture, row asserts both tags). 16 unit
      tests, **seen red** (module absent). Layout rows: order is sign-up then
      claim with the session's token, anonymous session reused (no second
      sign-in), history length unchanged. **Breakage seen:** `router.push`
      instead of `replace` failed the history row (Expected 2, Received 3);
      restored. Net fake additions (`test/layout/approver.ts`, wired in
      `net.ts`): `POST /auth/v1/signup` (ok / anonymous_provider_disabled 422 /
      over_request_rate_limit 429 / 500), `/auth/v1/logout`, the claim RPC
      (refused without a session token, as the database does), and the
      reviewer-link tables and rotate RPC for Phase 4.
- [x] T3.3 Every failure state, each distinguishable and none of which
      may look like success: unrecognized link (one message for
      rotated / deleted / never existed), places full, **anonymous
      sign-in disabled** (says it is a site configuration problem),
      rate-limited (retryable, says to wait). Design §3.
      **Done 2026-12-05.** Rows for each: config (says site setting, nothing
      to press, no claim sent), rate (says wait, retry then works), full,
      withdrawn at press (becomes the "no longer valid" page), any other
      failure (says it did not work and "not been given a place", retry
      works), the four messages pairwise different, and wrapping at phone
      widths; a refused claim shows no success and no navigation. The
      "sign-in refused" and "claim refused" classifications are also in the
      unit tests. **Seen red** with the stub, as above.
- [x] T3.3a **An account session is refused without being disturbed**
      (design §5b): no sign-out, no place taken, and one of two
      messages — "this is your event, here is how to manage it" if the
      account owns it, otherwise an explanation naming the private
      window as the way to help. Verify by opening an approver link
      while signed in as the owner **and** as a different organizer,
      and confirm the signed-in dashboard is intact afterwards in both
      cases. This is the one path that could sign someone out of their
      own events at a campsite.
      **Automated half done 2026-12-05; live half left, so not ticked.**
      Rows: account that owns the event (message, link to manage, no
      button, no auth or claim request); account that does not (email shown
      and wrapped, private window named); an account session that appeared
      after the page rendered (cookie seeded): pressing makes no sign-in,
      no sign-out, no claim, and the session cookie is still there.
      **Breakage seen:** removing the account guard in `claimPlace` failed
      that last row; restored. The page's own server-side ownership check
      (`event_approver_links` read under the owner policy) is what the live
      pass must confirm, as the owner and as a different organizer.
      *Ticked 2026-12-10.* The owner case passed live in T3.8 item 1
      (12-06). **The organizer decided on 2026-12-10** to accept the
      automated half for the *different organizer* case, so no second
      account will be made (CONSTITUTION row 6: nobody but the owner
      needs an account before the course).
- [x] T3.4 Re-opening a current link while already holding a place
      returns to the event and consumes nothing (US-33).
      **Done 2026-12-05 (the page half).** A holder pressing on a full link
      is the idempotent claim, with no new sign-in (row, with an existing
      anonymous session cookie). That the claim consumes no second place is
      `claim_approver_place`'s own behaviour, already in the `test:db` cases.
- [x] T3.5 Confirm the proxy (`src/proxy.ts`) treats an anonymous
      session as signed in for `/dashboard`, so a fresh co-approver is
      not bounced to `/login`.
      **Automated half done 2026-12-05; live half left, so not ticked.**
      `src/proxy.test.ts`: an anonymous session passes `/dashboard`, no
      session goes to `/login?next=`, `/approve` is outside the matcher.
      **Breakage seen:** redirecting anonymous users failed the first case;
      restored. Left for the live pass: a real anonymous token through the
      real auth service.

      **Ticked 2026-12-06 on the organizer's live pass (T3.8, steps B3
      and B6-B7).**
- [x] T3.6 **Fixes from the Phases 3-5 cold review, round 1 (Go,
      2026-12-05; planner role)**, made before merging. Each is
      test-first, seen red against the current code where the harness
      or a unit test can show it.
      1. **A failed session read is a failure, never "nobody signed
         in"** (review finding 1, medium).
         - `claimPlace` must check `getSession()`'s `error`, and add it
           to the `ClaimClient` type. With an error it returns
           `{ kind: "failed" }`, and makes no sign-in and no claim.
         - The review reproduced the fault with auth-js 2.116. An
           account session with an expired access token, whose refresh
           fails with a retryable error, gives `{ session: null, error }`
           while the account stays in storage. `signInAnonymously()`
           then overwrote it.
         - Unit case, red first.
      2. **The proxy refreshes the session on `/approve` too** (finding
         4).
         - Add `"/approve/:path*"` to `src/proxy.ts`'s matcher. The
           redirect to `/login` stays `/dashboard`-only, so anonymous
           visitors still reach the claim page.
         - The claim page's `getUser()` then sees a refreshed account
           session, and `server.ts`'s comment ("the proxy already
           refreshes") becomes true for this route.
         - Extend `proxy.test.ts`: `/approve/<token>` with no session
           is not redirected; with a session, the refresh path runs.
      3. **No sign-in for a stranger on a full link** (finding 3).
         - With no session in the browser, "I already have a place here"
           cannot be a holder, so return `full` without signing in.
         - Render the "full" sentence once, not twice.
         - Row: no session, full link, press: no `signup` request, one
           "full" sentence.
      4. **An anonymous session on `/dashboard/new`** goes to
         `/dashboard`, not the raw RLS message. Add a row if the harness
         can reach the guard; otherwise test the guard as a unit.
      5. **Places lowered below the number taken.** The panel says, for
         example, "3 places taken; the limit is now 1. Nobody is
         removed. New claims are refused until a place is free, or
         replace the link to remove everyone." This follows design §9:
         raising disturbs nobody, and only Replace removes. It replaces
         "3 of 1 places taken". Row.
      6. **A co-approver's manage page on desktop** lays the panels out
         in one column when Share is the only panel. It must not leave
         an empty right column. Row at desktop-1280.
      7. **`loadPanelState` runs inside the page's `Promise.all`,** not
         before it. That saves two round trips for the owner. There is
         no behaviour change, so no row.
      8. **Test honesty.** `approve.spec.ts`'s assertion that filters
         `net.requests` for `/dashboard` can never fail, because
         same-origin requests aren't recorded. Replace it with an
         assertion that can, or drop it in favour of the `page.url()`
         check beside it.
      9. **Records.** Correct the unit counts in the Phase 4 and 5
         records (access is 13, panel 11).
      Then re-run the full suite (lint, build, `npm test`,
      `npm run test:db`, `npm run test:layout` on all five projects) and
      record the counts.
      **Done 2026-12-05 (build record).** Counts after: lint clean; build
      clean with no `/fixtures` route; `npm test` 429 (from 420); `test:db`
      115 unchanged; `test:layout` 825 passed, 280 skipped, the same 10
      expected-fail guard rows, five projects. **Seen red first:**
      1. unit: `getSession` error gave `claimed` (expected `failed`), for
         both the null-session and session-with-error cases;
      2. unit: matcher was `["/dashboard/:path*"]`;
      3. unit: no-session `linkFull` gave a sign-in and claim, not `full`;
         row (desktop-1280): the "full" sentence appeared twice (Expected 1,
         Received 2), against the item-3 code switched off;
      4. unit: `newEventRedirect` absent. No row: the guard is a server page
         the harness cannot render. `/dashboard/new` is now a server page
         that redirects, wrapping `NewEventForm` (the old client page, moved
         to `src/components/NewEventForm.tsx`);
      5. unit and row: "2 of 1 places taken" was shown (new text not found);
      6. row: the co-approver's panels grid still had two columns; the
         owner-keeps-two row passed as the contrast.
      Items 3 and 5 were shown red by switching their code off, since the
      change was already written when the rows were. Item 7: no row, as
      specified. Item 8: the never-failing `/dashboard` filter was dropped
      for the `page.url()` check beside it. Item 9: counts corrected to 11
      (panel) and 13 (access).
      **Cold review, Phases 3-5 and T6.6.**
      - **Round 1, 2026-12-05 (`c80c1a5..f1b25d3`): Go.** One medium
        finding (the session-read error) and seven low ones, fixed above
        before merging.
      - **Round 2 (`119ddb5..46766cb`): Go.** The reviewer re-ran its
        probe against real supabase-js 2.116: the account session
        survives every press, with no sign-up and no claim. It also
        drove the real server pages and the proxy against a local fake
        auth server:
        - `/approve` with no session renders;
        - an expired token is refreshed once, with the cookie set;
        - `/dashboard/new` sends an anonymous session to `/dashboard`
          and keeps the form for accounts, failing open to the form on
          an auth error.
      - Counts at `46766cb`: lint clean; build with no `/fixtures` route;
        `npm test` 429; `test:db` 115; `test:layout` 825 passed, 280
        skipped. The reviewer's run had one flaky failure; see T3.7.
      - **Live 2026-12-05 as `46766cb`.** `main` was fast-forwarded from
        `3b7c43c`, and the Production deployment reached `success`. In
        production:
        - an invalid token shows "This link is no longer valid / Ask the
          organizer for a current one.", with `referrer: no-referrer`
          and `robots: noindex, nofollow` in `<head>`;
        - `/fixtures/approve` is a 404.

        No migration was involved.
- [x] T3.7 **Residuals from round 2** (none blocks; carry them in the
      next push that touches these files).
      1. **A flaky row.** `approver-panel.spec.ts:49-51` reads
         `net.requests` straight after `click()`, before the rotate
         request has arrived. It fails about once in twenty runs. Wait
         with `expect.poll`, or after the new link is visible.
      2. **A row that depends on timing.** `approve.spec.ts:213-216`
         checks requests before the press has finished. Wait for the
         button to disappear first.
      3. **The no-session press on a full link says nothing.** The
         button only vanishes. Show "This browser doesn't hold a place
         on this link." as `role="alert"`, so someone who expected to
         hold a place (a new phone, cleared data) knows why. Row.

      **Done 2026-12-06.**
      - Item 3: `ClaimView.tsx` shows the sentence as `role="alert"` when
        a press on a full link is refused (no session, or a session that
        holds no place; either way this browser holds none). The "full"
        sentence still appears once. The T3.6 item 3 row now asserts the
        alert's text and role: **seen red first** (its text differed: no
        such alert), on all five projects, then green.
      - Item 2: the same row waits for the button to be gone before it
        reads requests.
      - Item 1: `approver-panel.spec.ts` polls for the rotate request
        before reading its body. **No red seen:** the flake is a
        click-to-arrival race that cannot be forced; the two files
        ran green three times over on all five projects (`--repeat-each=3`).
- [ ] T3.8 **The organizer's live pass for Phases 3-5** (about 10
      minutes; the review's list). This closes T3.3a, T3.5, T5.2, T5.3's
      live look and T5.4:
      1. **As the owner,** open the event's reviewer link. It should say
         "This is your event", with Manage. The places count is
         unchanged, and `/dashboard` still lists your events. Repeat once
         after more than an hour idle.
      2. **As a different organizer account** (if one is available), the
         same link should show the private-window explanation. Nothing
         changes, and that account stays signed in.
      3. **A phone in a private window claims a place.** It lands on the
         event's manage page, not `/login`. Reloading `/dashboard` shows
         "Events shared with you".
      4. **On that phone:**
         - review and "pull from TV" work;
         - there is no Stop/Resume, Settings, reviewer panel or Delete,
           and the upload row is read-only;
         - `/dashboard/new` lands on `/dashboard`;
         - another event's address gives the same 404 as a made-up
           one.
      5. **The owner taps Replace link.** The phone's next navigation is
         a 404.
      6. *(Optional, T5.4)* From the phone's console, an `events`
         update, a `photos` delete and a storage remove each change
         nothing. The owner deleting the same junk photo works.


      **Done 2026-12-06** (the organizer, MacBook + Chrome with a private
      window; checklist https://claude.ai/artifact/Se9iun9kxQJ5ApLpRnzPbC, steps B1-B7). **All seven pass:**
      - create link;
      - the owner opening it sees "This is your event" and stays signed
        in, with the places count unchanged;
      - the private window claims, lands on the event, and one place is
        taken;
      - review, approve/reject and pull-from-TV work;
      - no Delete, Settings, Stop uploads or link panel, and "Leave
        review" in the header;
      - "Events shared with you", and `/dashboard/new` sends back;
      - Replace link gives the co-approver a 404, and the old link says
        "no longer valid".

      **Not done:** item 2 (a *different* organizer account, which needs
      a second account), the idle-over-an-hour repeat, and item 6 (the
      optional console checks).
      *2026-12-10:* item 2 is closed by the organizer's decision to
      accept the automated half (T3.3a). The idle-over-an-hour repeat
      and item 6 remain.
      *2026-12-11, how the idle repeat runs:* paired with Feature 008
      T6.9 step 8's wait (budget closed, then at least the lifetime
      step 6a measured, 2 hours if 6a was not run). The owner closes
      **every app tab** in that browser profile, waits, then opens the
      test event's reviewer link first thing. Any other app tab in the
      same profile refreshes the shared session token and defeats the
      test. Expect item 1's result. Record it here.

      Note on B4, "images are shown in reverse order on my phone from what
      the slideshow is displaying". Decided as Feature 012's list order
      (its design §4, box of 2026-12-06).
## Phase 4 — The owner's approver panel

- [x] T4.1 Owner-only card on the manage page: create link, show it as
      selectable text **and** a QR (reusing `ShareLinks`' shape),
      "N of M places taken", places selector 1-20. Design §9 (US-38).
      Note the existing `ShareLinks` origin handling —
      `specs/PROJECT.md`'s framework note about `window.location` and
      hydration applies to any new link rendered here.
      **Amended by Feature 010 (design §4a, §4f, §5):** Feature 010 T1.5
      passes a server-resolved `origin` into `ShareLinks`; use the same
      prop here. The card goes in the panels group between "Share with
      guests" and Settings, wrapped in `PhoneDisclosure`, so below `lg`
      it is collapsed and one tap from open.
      **Done 2026-12-05.** `src/components/manage/ApproverPanel.tsx`, in
      the panels group between Share and Settings inside `PhoneDisclosure`
      (collapsed below `lg`), fed `origin` as Feature 010 T1.5 does; the link
      block reuses `CopyableLink` (now exported from `ShareLinks.tsx`). The
      server page loads the state (`loadPanelState`). Rows
      `test/layout/approver-panel.spec.ts` (phone-390 and desktop-1280): create,
      URL as text plus one QR, "2 of 4 places taken", selector 1-20 writing
      `place_limit` with an `event_id` filter, phone placement and 44 px
      controls. **Seen red first:** 19 of 19 failed (no panel), on both
      projects. Unit: `panel.test.ts`, 11 cases, red (module absent).
      **Not built:** a poll of "places taken". The count is the server's at
      page load and is reset or kept by the owner's own actions; a refresh
      shows people who have claimed since. Say if live updating is wanted.
- [x] T4.2 Replace link: confirmation naming the consequence
      ("all N people using it will need the new one"), then
      `rotate_approver_link`. Stop sharing: delete the link row,
      memberships cascade. Design §9.
      **Done 2026-12-05.** Rows: the Replace confirmation reads exactly
      "Replace this link? The old link stops working and all 2 people using it
      will need the new one."; declining sends nothing; accepting rotates and
      shows the new link with 0 taken; Stop sharing confirms, then sends one
      DELETE naming the event and returns to "Create"; a failed write shows an
      error and keeps the link on screen. A delete or update that matches
      nothing is reported as a failure, not success. Red as above.
- [x] T4.3 With the migration **not** applied, the panel renders
      "reviewer links aren't available yet" and the rest of the manage
      page — including Stop uploads — works normally. Verify by
      pointing a local build at a project without the migration, not
      by reasoning about it. Design §12, `specs/PROJECT.md`.
      **Automated half done 2026-12-05** (the build's record; ticked by
      the planner below). Rows against the fake
      with its tables missing (PGRST205) or the read failing: "Reviewer links
      aren't available yet." / "Couldn't load the reviewer link" (a failed read
      is never "no link yet"), and Stop uploads still stops
      (`events` PATCH names its id). Unit: 42P01 and PGRST205 both map to
      unavailable. Not done: pointing a build at a project without the
      migration, which needs a project this work may not reach.
      **Ticked 2026-12-05 on the automated rows (planner role).** The
      "local build against a project without the migration" half is
      moot. Production has had the migration since 2026-11-30 (T2.7),
      and there is no other project for a build to meet. The rows
      against the fake, with its tables missing (PGRST205) or the read
      failing, show the panel's fallback and that Stop uploads still
      works.

## Phase 5 — What a co-approver sees

- [x] T5.1 `/dashboard`: **one list, chosen by session type** — an
      account session lists the events it owns (today's query,
      unchanged); an anonymous approver session lists only the events
      it holds places on. Do not run both and merge. A failed
      membership query degrades to an empty shared list and must never
      suppress or alter the owned list. Design §5, §5a, §12 (US-35).
      **Done 2026-12-05.** `src/components/DashboardView.tsx` plus the page:
      `isApproverSession(user)` picks one query, never both; the account
      branch is today's query unchanged; `sharedEvents` (`src/lib/approver/access.ts`)
      reads the session's own membership rows, then those events, and any
      failure is an empty list. An approver sees "Events shared with you" and
      no "New event" (the database would refuse the insert anyway). Unit
      `access.test.ts` (13 cases) was **red** (module absent). Rows
      `approver-views.spec.ts`, dashboard fixture: owner, approver, both
      empties. **Red first:** all failed against a stub view.
- [x] T5.1a The site header (`src/components/Header.tsx`) must not
      offer "Organizer sign in" to an approver session, and signing out
      must read as leaving review. A co-approver who signs in with an
      email in the same browser **loses their place and cannot
      re-claim it** (design §5b); the cheapest defence is not putting
      the trapdoor in front of them.
      **Amended by Feature 010 (US-48, design §4h; provisional P12):**
      Sign out already asks for confirmation for everyone. For an
      approver session, that confirmation is where "leaving review"
      goes: leaving gives up the place, and getting back in needs the
      reviewer link and a free place. The review screen has no site
      header at all (Feature 010 §3a), so the trapdoor is already absent
      from the screen co-approvers use most.
      **Done 2026-12-05.** The header's "Organizer sign in" was already not
      shown to a signed-in (anonymous) session; what changed is that an
      approver session's button reads "Leave review" and its confirmation says
      "Leave review? You'll give up your place. Getting back in needs the
      reviewer link and a free place." Rows: no "Sign out", no "Organizer sign
      in", the confirmation text exactly, declining sends no auth request,
      accepting posts the logout, 44 x 44 on phones, the owner's header and
      warning unchanged. **Red first:** 4 of 5 failed (the owner row passed, as
      it should).
- [x] T5.2 Manage and review page guards become owner-or-approver, with
      the approver check failing *false* on error so the owner path is
      untouched when the migration is absent. A visitor who is neither
      gets `notFound()`, the same response as a missing event (US-35).
      **Code done 2026-12-05; not ticked.** Both pages now call `roleForEvent`
      (owner decided from the event row alone, so the owner path never reads
      the membership table; approver check fails false on error; neither is
      `notFound()`). The unit cases cover each branch and direction of
      failure (`access.test.ts`). The server pages themselves are not
      renderable in the fixture harness, so the `notFound()` for a stranger is
      left for the live pass (and for T5.4).
      **Ticked 2026-12-06 on the organizer's live pass (T3.8, steps B3
      and B6-B7).**
- [ ] T5.3 Role-aware rendering per design §5's table: settings form,
      Stop/Resume, **every delete control** (per-card Delete, "Delete
      selected" in the Library bulk toolbar, delete event) and the
      approver panel are **omitted** (not disabled) for co-approvers;
      upload state and the photo count render read-only; guest and
      slideshow links stay visible. Design §5, §0a (US-34).
      **Amended by Feature 010 (US-47, design §5):** do this in
      Feature 010's `ManageEventView` by adding a `role` prop, keeping
      the phone order of Feature 010 §4a (an omitted block leaves no
      gap; the read-only upload row stays in position 4). Add an
      approver scenario to Feature 010's layout check and run it at
      phone and desktop widths: no Stop/Resume, Settings or approver
      panel; the read-only row present; Share present and collapsed.
      **Amended by Feature 012 (US-56; design §4b, §4e), 2026-12-03:**
      the approver scenario also has the "On the TV now" row on phones.
      A co-approver may receive the TV's report, but not send it.
      - **Layout row:** with `net.realtime.answer()` and a pushed
        report, the row fills on a phone, exactly as for the owner.
      - **No `test:db` case is needed here:** Feature 012 T6.2 already
        covers who may send and who may receive.
      **Amended by Feature 013 (K4; design §4c, §10), 2026-12-05:**
      also **omit "Select all matching"** in the Library for
      co-approvers *(Feature 013 P2)*, and "Delete all matching" once
      its Phase B exists. "Select all shown" stays for both roles. The
      approver scenario gains a row: no "Select all matching" offer
      after "Select all shown" on a full Library page.
      **Core done 2026-12-05; not ticked, because two amendment rows wait on
      code that does not exist yet.** `ManageEventView` takes `role`;
      for a co-approver it omits (not disables) Stop/Resume, Settings, the
      reviewer-link panel, the per-card Delete and the bulk "Delete"
      (`PhotoManager` takes `canDelete`); the upload row and count stay,
      read-only, in position, and at the limit say "Tell the owner." instead of
      pointing at Delete and Settings. Rows (`approver-views.spec.ts`, phone-390
      and desktop-1280; the full run covers all five): the omissions with the
      owner as contrast, read-only row, full-event wording, Share present and
      collapsed on a phone, phone order with no gap, no sideways scroll, no
      Delete in the Library cards or bulk bar. **Breakage seen:** passing
      `canDelete={true}` and `readOnly={false}` failed three rows; restored.
      **Waiting:** Feature 012's "On the TV now" row (Merge B) and Feature
      013's "Select all matching" are not built, so their approver rows
      cannot be written.
      *2026-12-10 (Feature 013 planner):* "Select all matching" is
      built. Its approver row exists in `select.spec.ts` ("not for a
      co-approver, who keeps Select all shown"). Feature 013 T6.3 extends
      that row for "Delete all matching" (no Delete anywhere in a
      co-approver's Library). Feature 013 T6.1 adds a `test:db` case
      showing the database refuses each deletion request to a
      co-approver. Whether T5.3 can then be ticked depends only on Merge
      B's approver row, which this note does not check.
- [ ] T5.4 Confirm the refusals are real, not cosmetic: as a
      co-approver, attempt from the browser console an `events` update,
      an approver-link read, a `photos` **delete**, and a
      `storage.objects` **delete** of one of that event's objects.
      Confirm Postgres refuses all four, and in particular that the
      photo row and the object both still exist afterwards. US-34's
      last clause. Design §4, §0a.
      **Run this only after `20261005000000` is applied, or it proves
      nothing.** (Applied 2026-11-30; this precondition is now met.) Until then the `storage.objects` delete is refused
      for *everyone*, owner included — there was no SELECT policy and
      `remove()` needs one — so a co-approver being refused is not
      evidence that the owner-only predicate is doing any work. After
      the migration the refusal is attributable to that predicate,
      which is what this task is checking. Make it meaningful by
      pairing it: the **owner's** delete of the same object must
      succeed, the co-approver's must not. A run before the migration
      must not be recorded as a pass. See design §4 row 9 and
      `PROJECT.md` Access control rule 4.
      **Not done: live only** (a console session as a real co-approver
      against the real project, which this work may not reach).
## Phase 6 — Verification

- [ ] T6.1 **Negative RLS pass.** As a co-approver on event A: can read
      and decide A's photos of every status; **cannot delete any of
      them, nor any object in A's storage folder**; cannot see event
      B's photos or rows; cannot read A's approver link token; cannot
      update A's event row; cannot delete A. As an anonymous visitor
      who never claimed: unchanged from today. Record each result.
- [ ] T6.2 **Rotation.** Two places taken; rotate; confirm both
      sessions lose access on their next request (not merely on
      reload), the old link is refused, and the new link admits them
      again. Then raise the places from 4 to 6 and confirm the two
      existing approvers are undisturbed. US-38.
- [ ] T6.3 **The concurrent-review test, inherited from Feature 008
      §5c / T4.3.** This is Feature 008's deliverable to this feature;
      it is run here. On an event with ≥50 pending photographs:
      1. Two reviewers enter one-at-a-time review within seconds of
         each other. Record whether they are handed overlapping work.
      2. Both decide the same photograph, differently, within a
         second. Record the final state and whether either reviewer is
         told.
      3. One reviewer bulk-approves a page while the other is
         mid-session. Record whether the second reviewer's paging skips
         rows.
      4. Repeat with **four** reviewers, the stated number.

      **Pass condition (Feature 008 §5c, unchanged):** no photograph is
      presented as undecided work to two reviewers at once, and no
      decision is replaced without the reviewer who made it being told.

      Note honestly what this design does and does not promise against
      step 1: two reviewers entering together **will** be handed
      overlapping photographs — the design prevents duplicate *work*
      from being silently lost or silently skipped (§6, §7a), it does
      not partition the queue, because partitioning was rejected
      (§6). Record the observed overlap rate; if it is high enough to
      waste real time at four reviewers, that is a finding for a
      follow-up, not a failure of the pass condition.

      Run at the **dry run, 2027-01-08**, which is the first time four
      people and four devices are in a room (Feature 008 T6.2).
      **Re-dated 2026-11-30:** the dry run is the staff weekend before
      S1, *assumed* 2027-01-23/24 (Feature 008 §12c, D4). Staff use
      their own phones. Put the four steps on the staff hand-out
      (Feature 008 T6.8).
- [ ] T6.4 **Throttled device pass.** One claim and one review session
      on a real phone over a venue-like connection (Feature 008 §9d's
      throttling). The claim flow involves a sign-in round trip that no
      other guest path has; confirm it is not the slowest thing on the
      morning.
- [ ] T6.5 **Deploy-order rehearsal**, both directions: code without
      migration (T4.3, T5.1, T5.2) and migration without code (T2.7).
      Confirm the owner never loses a capability in either state.
- [x] T6.6 Update `README.md`: the anonymous sign-ins toggle as a setup
      step, what the migration does, and what an approver link is.
      **Done 2026-12-05:** README step 7 (the anonymous sign-ins toggle, with its ordering and
      rate limit) and a "Reviewer links" section (what the migration does, what a link is).

## Phase 7 — Follow-through

- [ ] T7.1 Record the cleanup query for anonymous users holding no
      membership, to be run after the course rather than on a schedule.
      Design §1e(3).
- [ ] T7.2 Feed three lines into Feature 008's run book (T6.4): set
      places to **staff count + 2** before the course (design §9); "if
      a reviewer loses their place, send them the link again — if
      places are full, raise the number; do not rotate"; and "**only
      the owner can delete photographs or stop uploads** — if the event
      fills up, raising the limit and clearing junk are both owner
      actions" (design §0a).
- [ ] T7.3 After the course, record in `CONSTITUTION.md`'s open
      decisions whether the leaked-link risk and the no-attribution
      decision survived contact with a real event, and re-examine both
      before any youth-present event. Requirements "Accepted risks",
      design §10.

## Amendments to other specs

These are **already made** as part of authoring this feature — listed
so the next reader can check them rather than as work outstanding.
Design §14 holds the full table with reasons.

- [x] `specs/CONSTITUTION.md` — open decision 3 struck through as
      decided; new bounded row for the leaked approver link
      (re-weighed now that deletion is owner-only); **open decision 6
      (custom SMTP) re-based** against the verified team-only delivery
      restriction, with dates attached if a second account is needed.
- [x] `specs/PROJECT.md` — Auth row, "Where the data lives",
      access-control rule 2, and the **auth-email row** (2/hour,
      team-only delivery, silent from the app, owner as single point
      of failure for authenticated access).
- [x] `specs/001-photo-collection-slideshow/requirements.md` — US-6 and
      the out-of-scope line.
- [x] `specs/003-live-review-and-clear-slideshow-controls/` —
      US-10 and design §1.
- [x] `specs/004-photo-library-at-scale/` — US-14, design §1 and §4.
- [x] `specs/006-photo-quality-and-originals/design.md` §6 — the
      mirrored storage predicate.
- [x] `specs/007-upload-abuse-protection/requirements.md` — US-22 and
      US-23 name the owner explicitly.
- [x] `specs/008-event-readiness-testing/` — T-0 closed (E =
      2027-02-05) *(corrected 2026-11-30: month only; see Feature 008
      T-0)*, T4.3 handed over to T6.3 above, §12b/T6.1
      re-scoped, and §3 / §8c / T6.4 / T7.2 corrected for deletion
      being owner-only (no extra hands for the retention step; the
      pre-downgrade deletion is the owner's alone).
