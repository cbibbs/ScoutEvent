# Tasks: "Load More" Design Review: Top-Up, and What's on the TV Now

Ordered. Each task names the requirement and design section it
implements and says how it is verified. A box is ticked `[x]` only when
the work is done **and exercised**, per `specs/CONSTITUTION.md`. A task
that is built but unverified says so in its own text instead.

**Schedule (design §9; Feature 008 §15f, C25).** Specced 2026-12-03 (due
12-18). The organizer's answers (T0.1) are due before Phase 3 starts,
and by Fri 12-11 at the latest. The fix is live by **Fri 2027-01-15**,
and in any case **before the staff weekend**, whatever Q8 decides. It
ships as two merges, each with its own cold review:

- **Merge A, top-up and tests:** Phases 0-5. It depends on nothing in
  flight, so it can start whenever a lane frees, in December if one
  does.
- **Merge B, what's on the TV now:** Phases 6-9.
  - Phases 6-7 can start any time after T0.2 and T0.3.
  - Phase 8 follows Feature 011's T2.2. If Feature 011 is not merged by
    **Mon 2027-01-11**, build Phase 8 on today's `Slideshow.tsx`
    instead (design §4i).
  - Most likely built 01-04 to 01-15. *(History, noted 2026-12-10:
    Merge B was built in December and went live on 2026-12-07 as
    `bfd7042`. The live app code is now `cbe18a2`. T9.4 is still
    open.)*

  **Re-planned 2026-12-07** (design §4i's and §9's boxes):
  - **Phase 5R comes first and ships on its own**: Feature 011 T4.8,
    this feature's T5.4b, and the list in playing order (design §4k).
    It has its own cold review and push, as the T5.4 follow-up batch
    did. It needs nothing from the channel.
  - **Then Phases 6-9, in order, as one merge.** T0.2-T0.4 are done.
    Feature 011 has been live since 12-05, so Phase 8 waits for nothing,
    and the 01-11 fallback no longer applies.
  - **Recommended dates:** Phase 5R live by Fri 12-11; Phases 6-9 and
    T9.4 by Fri 12-18. The deadline is unchanged: Fri 2027-01-15, and
    before the staff weekend.
  - **About 2 lane-days for all of it** (design §9's box), against 3.0
    under A2.

**How verification works here** (design §7):

- **Test-first throughout.** Pure modules get Vitest unit tests
  (`npm test`), written first and seen failing on "not implemented".
- **Screens** get rows in the Playwright fixture harness
  (`npm run test:layout`, Feature 010 §7). They are written first and
  seen failing against today's code.
- **Behaviour that already exists** (Feature 009's four paths) cannot
  fail first. Its rows are seen failing against a **named, deliberate
  breakage** instead, which is then restored (§7c).
- **Policies** get `npm run test:db` cases against a local stub of the
  provider's `realtime` schema (§7f).
- **The provider's own enforcement** is checked once on the live
  project (T9.4, P14).
- **A row or case that cannot pass is a spec problem.** Stop and come
  back to the planner. Never loosen an assertion to fit the code. The
  one existing assertion this feature changes is signed off in design
  §5 (T4.2).

**Before writing code**, read:

- the relevant guide in `node_modules/next/dist/docs/` (`AGENTS.md`);
- `PROJECT.md`: "Framework specifics" (the React Compiler rules),
  "Realtime", "Organizer screens on phones" and "Automated checks".

**Files shared with recent work.** Feature 010 T5.5-T5.6a last changed
`PhotoManager.tsx`, `test/layout/net.ts` and
`test/layout/manage.spec.ts`. Keep T5.6a's rule in the fake: an
`events` PATCH without an `id` filter is a 400. Keep every existing row
green. `Slideshow.tsx` is Feature 011's until its T2.2 (design §4i).

*Updated 2026-12-07 (design §4l).* Since then:
- `PhotoManager.tsx` has gained Feature 011 T4.5-T4.7 (in-range inserts,
  the Slideshow and Library top-ups, leaving cards leave the
  selection) and Feature 013 (select-all, `cardReady`, pages of 48).
- `Slideshow.tsx` is Feature 011's rotation, with Feature 014's refresh
  runner, the live interval and the event-update counter. Leave them
  all as they are (design §4c's "Never affects the slideshow").
- The fake also has the 1,000-row cap and the `photos` event lock (a
  `photos` PATCH with neither an `id` nor an `event_id` filter is a
  400), the image log, `holdListReads(pattern)` and `pushChange(…,
  table)`. Keep all of them.
- The Feature 012 rows that use the `busy`, `drained`, `unknowncount`,
  `tvempty` and `tvfail` scenarios run at a page of 8 (`pageSize`), so
  they read "Load 8 more". Production reads "Load 48 more".

**Provisional defaults.** Tasks that implement one name it (P1-P14,
design §8). Other specs cite them as "Feature 012 Pn". If T0.1
overturns one, change the spec before the code:

- P1 and P4 block Merge A: settle them before T3.1.
- P5, P6 and P7 block Phase 7: settle them before T7.1.
- P14 decides what T9.4 is.
- *Added 2026-12-07:* P15 (the list in playing order), P16 (a hidden
  TV does not report) and P17 (an off slot stays off) are the
  planner's calls, recorded in design §8. None needs an answer.

## Phase 0 — Before code

- [x] T0.1 **Put design §8's seven questions to the organizer**: the
      "Confirm" rows P1, P4, P5, P6, P7 and P14, plus §9's cost
      (question 7). Record each answer, with the date, in §8's Status
      column, and the cost answer in §9. Then leave each
      requirements.md criterion that names a default in brackets as
      decided, or rewrite it. If an answer overturns a default:
      - **P1** (before T3.1): only a drained grid tops up.
        - §2a gains a sixth condition: the grid has held a card since
          the page loaded, or its first page failed.
        - US-54's third criterion is rewritten.
        - §2c gains a row for an empty grid that has never held a card
          while photos wait: the body says "New photos are waiting.",
          and the bar reads "N waiting" with **Load 8 more**.
        - T3.3's arrivals row then expects no list read until the
          click.
      - **P4** (before T3.3): put the organizer's wording into §2c and
        US-54's fourth criterion. The rows assert it.
      - **P5** (before T7.1): one "Now" slot, which is §9's cut 2.
        `NOW_SLOTS` becomes 1, and the TV's report keeps its shape.
        Rewrite US-56's first and fifth criteria, §4e's slot rule and
        §4f's sketch. The replace-the-oldest cases leave §7d and §7e.
      - **P6** (before T7.1): a snapshot.
        - Rewrite US-56's third and sixth criteria.
        - §4e's reducer keeps following reports, but the row shows the
          followed screen's report only as taken at page load, Refresh
          and return to view.
        - §4g's settle rule is dropped, and its rows with it.
      - **P7** (before T7.1): keep the last photos, greyed, with "last
        reported N s ago". Rewrite US-56's P7 criterion, §4d's
        not-reporting bullet and §4f's states. The planner decides
        whether a greyed slot takes a tap.
      - **P14** (before T9.4): T9.4 shrinks to deploying. §7g's steps
        1-4 then run at the dry run, before staff use the row (§9,
        "Never cut"), and T9.5's message says so.
      - **Question 7, the smallest form:** apply §9's cuts 1 and 2. That
        drops the TV-side layout rows in T8.2 (keep the unit tests and
        the live check) and makes P5's alternative the design, as
        above.

      Not code.

      **Answered 2026-12-03: every default stands.** The organizer chose
      the recommended option for all seven: P1 (arrivals into an empty
      grid load by themselves), P4 (wording as written), P5 (three
      slots), P6 (live, with the one-second rule), P7 (empty the row
      and say so), P14 (the five-minute check in Feature 011's
      sitting), and question 7 (as designed, about three days). No
      branch above applies. Recorded in design §8 and §9 and in
      requirements.md.
- [x] T0.2 **Provider documentation for the private channel** (design
      §4b items 1-5). Merge B only, and required before any Phase 6
      code.
      1. Read the provider's Realtime Authorization and Broadcast
         documentation.
      2. Against each of §4b's items 1-5, record the page, the sentence
         relied on and the date, in §4b itself.
      3. From the installed libraries (`@supabase/realtime-js` 2.116.0
         and `@supabase/supabase-js`), record two more things in §4b:
         - how the browser client puts the signed-in user's access
           token on a private channel's join (`setAuth`, `accessToken`);
         - whether a join with presence switched off needs presence
           read access ("Broadcast only").

      **Stop condition** (§4b): if item 1, 3 or 4 is false, Phase 6
      onward stops. Return to the planner, who tells the organizer.
      Not code.

      **Done 2026-12-03 (planner role): the stop condition is not met.**
      Recorded in §4b's "T0.2 record".
      - Items 1, 2 and 5 hold on the documentation.
      - Item 3 holds on the Realtime server's source; the documentation
        is silent for client broadcasts.
      - Item 4 holds on the source. The documentation's "To enforce
        private channels you need to disable the 'Allow public access'
        setting" means forcing every channel to be private. The
        setting stays **on** for the guests' public channels.
      - Broadcast-only needs no presence policy.
      - The browser client sends the user's token on join and on every
        refresh. Call `await supabase.realtime.setAuth()` before
        subscribing.
      - §7g step 4 gained (c): a public listener of the same name hears
        nothing.
- [x] T0.3 **Live, read-only: what the migration will meet** (design
      §4b item 6, §7f).
      - The organizer runs the query below in the SQL editor. It reads
        catalogue rows and nothing else.
      - Also read **Realtime → Settings → "Allow public access"** in
        the dashboard. Expected: on (§4b item 4).
      - Record the results here. T6.1 copies rows 1-3 and 5 into the
        stub.

      ```sql
      select '1 column ' || lpad(a.attnum::text, 2, '0') || ' ' || a.attname as item,
             format_type(a.atttypid, a.atttypmod)
               || case when a.attnotnull then ' not null' else '' end
               || coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), '') as result,
             '(record)' as expected
        from pg_attribute a
        left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = 'realtime.messages'::regclass and a.attnum > 0 and not a.attisdropped
      union all
      select '2 rls on, and relkind', c.relrowsecurity::text || ', ' || c.relkind::text, 'true, r or p'
        from pg_class c where c.oid = 'realtime.messages'::regclass
      union all
      select '3 grant to ' || g.grantee, string_agg(g.privilege_type, ',' order by g.privilege_type), '(record)'
        from information_schema.role_table_grants g
       where g.table_schema = 'realtime' and g.table_name = 'messages'
         and g.grantee in ('anon', 'authenticated', 'service_role', 'postgres')
       group by g.grantee
      union all
      select '4 existing policy ' || p.policyname, p.cmd || ' to ' || array_to_string(p.roles, ','), '(none expected)'
        from pg_policies p where p.schemaname = 'realtime' and p.tablename = 'messages'
      union all
      select '5 realtime.topic()',
             coalesce((select pg_get_functiondef(f.oid) from pg_proc f
                        where f.pronamespace = 'realtime'::regnamespace and f.proname = 'topic'), 'MISSING'),
             '(record verbatim)'
      union all
      select '6 may ' || r.rolname || ' create policies on it',
             pg_has_role(r.oid, c.relowner, 'member')::text || ' (owner ' || pg_get_userbyid(c.relowner) || ')',
             'true for the role in row 7'
        from pg_class c cross join pg_roles r
       where c.oid = 'realtime.messages'::regclass and r.rolname in ('postgres', 'supabase_admin')
      union all
      select '7 Feature 009 was applied as', pg_get_userbyid(p.proowner), 'postgres'
        from pg_proc p where p.oid = 'public.can_moderate_event(uuid)'::regprocedure
      union all
      select '8 storage.objects index ' || i.indexname, i.indexdef, '(record: Feature 006 T3.10)'
        from pg_indexes i where i.schemaname = 'storage' and i.tablename = 'objects'
      order by 1;
      ```

      **Query run by the organizer 2026-12-07 (30 rows; screenshot covered
      the column rows from 09 down to row 7):**
      - **Row 1:** `realtime.messages` columns 09 `binary_payload bytea`,
        10 `skip_broadcast boolean not null default false`, 11
        `expires_at timestamp`. Columns 01-08 are not yet read.
      - **Row 2:** RLS on, relkind **p** (partitioned).
      - **Row 3:** `anon`, `authenticated` and `service_role` have
        INSERT, SELECT, UPDATE; `postgres` has all.
      - **Row 4:** none, so there are no existing policies.
      - **Row 5:** `realtime.topic()` exists. Its full text is not yet
        read.
      - **Row 6: `postgres` false**, `supabase_admin` true; the owner is
        `supabase_realtime_admin`.
      - **Row 7:** `postgres`.
      - **Row 8:** not yet read.

      **Row 6 meets §4b item 6's stop condition on its face.** Migrations
      apply as `postgres`, which neither owns nor is a member of the
      owner. Before stopping, though, the planner is checking Supabase's
      `supautils` `policy_grants`. It lets the privileged role manage
      policies on listed tables it doesn't own. Evidence: Feature 006's
      migration created policies on `storage.objects`, owned by
      `supabase_storage_admin`, as `postgres`, and they are live.
      **Resolved 2026-12-07: the stop condition is not met.** The
      follow-up query (organizer, exported as JSON):
      - `realtime.messages`: owner `supabase_realtime_admin`, `postgres`
        not a member, 0 policies.
      - `storage.objects`: owner `supabase_storage_admin`, `postgres` not a
        member, **6 policies**, which our migrations created as
        `postgres`.
      - `supautils.policy_grants` = `{"postgres": [...,
        "realtime.messages", "realtime.subscription", ...,
        "storage.objects", ...]}`.

      So the migration may create §4b's policies on `realtime.messages`
      exactly as Feature 006 did on `storage.objects`. **§4b item 6
      holds; record it there.**

      **Full export, 2026-12-07 (CSV, organizer). T6.1's stub copies rows
      1-3 and 5 exactly as below:**
      - **Row 1, `realtime.messages`:**
        01 `topic text not null`; 02 `extension text not null`;
        03 `payload jsonb`; 04 `event text`;
        05 `private boolean default false`;
        06 `updated_at timestamp without time zone not null default
        timezone('utc'::text, clock_timestamp())`;
        07 `inserted_at` (the same type and default);
        08 `id uuid not null default gen_random_uuid()`;
        09 `binary_payload bytea`;
        10 `skip_broadcast boolean not null default false`;
        11 `expires_at timestamp without time zone`.
      - **Row 2:** RLS on, relkind `p`.
      - **Row 3:** `anon`, `authenticated` and `service_role` have INSERT,
        SELECT, UPDATE; `postgres` has all.
      - **Row 4:** none.
      - **Row 5:** `realtime.topic()` is `LANGUAGE sql STABLE`, body
        `select nullif(current_setting('realtime.topic', true), '')::text;`.
      - **Rows 6-7:** as above. Item 6 holds by `policy_grants`.
      - **Row 8:** recorded under Feature 006 T3P.30, not this
        feature's.

      **Dashboard read, 2026-12-05, organizer:** Realtime → Settings →
      **"Allow public access to channels" is on**, as §4b item 4
      expects. It stays on. The query above is still to run.

      What each answer means:
      - **Row 4 shows a policy:** record it. The new policies must not
        widen it, so tell the planner before T6.3.
      - **Row 5 `MISSING`:** §4b item 1 is false, so the stop condition
        above applies.
      - **Row 6 `false` for row 7's role** (§4b item 6): Phase 6 stops
        and returns to the planner.
      - **Rows 8** (added 2026-12-03) are not this feature's. They
        answer Feature 006 T3.10's open question in the same visit to
        the SQL editor: record them there too. If none is a unique
        index on `(bucket_id, name)`, that goes to the planner before
        the originals budget opens.
- [x] T0.4 **Record the Phase 0 outcome here** before Phase 3 (Merge A)
      or Phase 6 (Merge B) starts. Say which defaults stand and which
      branches of T0.1 were applied. Say whether T0.2 and T0.3 cleared
      the stop conditions. Not code.

      **Merge A, 2026-12-03: cleared.** Every default stands and no
      branch of T0.1 was applied, so Phases 1-5 build against the spec
      as written. T0.2 and T0.3 gate Merge B only; this box is ticked
      once they are recorded.

      **Merge B, 2026-12-07: cleared.**
      - T0.2's stop condition is not met: items 1, 3 and 4 hold by
        source.
      - T0.3's item 6 holds by `supautils.policy_grants`. Row 4 shows no
        existing policy, and row 5 is present.
      - **Before Phase 7, the planner amends §4 and US-56 for the
        organizer's list-order decision** (design §4, box of
        2026-12-06).
        *Done 2026-12-07* (planner role): design §4k and §4l, the
        corrections in §4c-§4j and §7, US-56 and US-57, and the
        amendments listed in design §10. No question for the
        organizer.
## Phase 1 — The realtime fake (US-59; design §7b)

- [x] T1.1 **Joins and Postgres Changes.**
      - **Read the wire format from the installed library, not from
        memory**:
        - `node_modules/@supabase/realtime-js/dist/main/lib/serializer.js`;
        - the `phoenix/` adapters;
        - `RealtimeChannel.js`'s join reply and Postgres Changes
          handling (`_updatePostgresBindings`, the payload's `ids`,
          `columns` and records);
        - any message the client waits for after a Postgres Changes
          join (`DEFAULT_POSTGRES_CHANGES_WAIT_TIMEOUT` in
          `lib/constants.js`).
      - **Write `test/layout/realtime.ts`**, reached as `net.realtime`.
        Its header names the library version it was read from (2.116.0).
      - **Silent by default**, exactly as today. `answer()` switches
        on, before the page opens, the following behaviour:
        - it answers `phx_join` (echoing each requested Postgres
          Changes binding with an id), heartbeats and `phx_leave`;
        - it records every join, with its topic and whether it is
          private;
        - `refuse(topic)` answers that topic's joins with an error;
        - `pushChange(type, record, old?)` sends a `photos` change to
          every joined channel whose bindings match.
      - The API takes the channel name the app uses (e.g. `tv-now:<id>`).
        The fake adds the client's `realtime:` prefix itself.

      **Verify:**
      - a new `test/layout/realtime.spec.ts` row: with `answer()`, on
        desktop-1280 `busy`, a pushed UPDATE turning a held Needs review
        card `approved` removes that card;
      - a row: a refused join is recorded as refused;
      - the **whole** `npm run test:layout` suite passes with no
        existing row changed (silence by default).

      Record the counts here.

      **Done 2026-12-03.** Files: `test/layout/realtime.ts` (the fake; header
      names realtime-js 2.116.0 and the frames read from it),
      `test/layout/net.ts` (`net.realtime`, attached in the existing
      websocket route; silent unless `answer()`), `test/layout/realtime.spec.ts`.
      Wire format read from `serializer.js`, `RealtimeChannel.js`
      (`subscribe`, `_updatePostgresBindings`, `_updateFilterMessage`,
      `_updateFilterTransform`) and `phoenix/channelAdapter.js`; no
      post-join message is awaited for Postgres Changes except the bindings
      in the join reply (`DEFAULT_POSTGRES_CHANGES_WAIT_TIMEOUT` applies
      only with `postgres_changes_options.wait`, which the app does not set).
      **Red first:** with the fake a skeleton whose methods threw "not
      implemented", the six rows that need it failed ("Error: not
      implemented"), and three passed (silent-baseline rows). A spec
      referencing a missing `net.realtime` fails the build's type check, so
      the skeleton had to exist first. **Counts:** `npm run test:layout`
      before Phase 1 (this branch's baseline): 452 passed, 118 skipped (570).
      After T1.1 and T1.2: **489 passed, 126 skipped (615)**, no existing
      row changed. One flake was fixed on the way (a click before
      hydration in the probe page's rows: they now wait for `hydrated`).
- [x] T1.2 **Broadcasts both ways, and the REST trap.**
      - A fixture-only page, `src/app/fixtures/realtime/page.fixture.tsx`.
        It joins the channel named by `?topic=`, privately if
        `?private=1`, and shows the last broadcast payload it received.
        It has two buttons:
        - "Send", enabled only once the channel is `SUBSCRIBED`;
        - "Send unguarded", always enabled.
      - The fake gains `pushBroadcast(topic, event, payload)`. It also
        records every broadcast the page sends, decoding the binary
        user-broadcast frames realtime-js uses.

      **Verify, as rows:**
      - a pushed broadcast is shown on the page;
      - "Send" decodes to its payload, and its join was private;
      - "Send unguarded" pressed before the join is answered sends a
        request to `/realtime/v1/api/broadcast`. The fake does not
        recognise it, so the row asserts the violation with
        `net.expectViolations()`. This is the trap §1e item 4 describes
        and §4c forbids.
      - A normal `npm run build` lists no `/fixtures/realtime` route.

      **Done 2026-12-03.** Files: `src/app/fixtures/realtime/page.fixture.tsx`
      and `RealtimeProbe.tsx` (the client component, an ordinary file that
      no normal route imports), `test/layout/realtime.spec.ts` (five rows:
      pushed broadcast shown; "Send" decodes to `{n:1,text:"héllo"}` with a
      private join; a public join recorded as not private; "Send" disabled
      until the join is answered; "Send unguarded" with the join never
      answered makes a request to `/realtime/v1/api/broadcast`, recorded
      by `net.expectViolations()`). Normal `npm run build`: the route list
      holds no `/fixtures/...` entry. Lint clean.

## Phase 2 — Feature 009's four paths, closed by tests (US-59; design §7c, §7e)

Each row is written against today's code and passes. Then the
implementer makes the named breakage in the working tree, runs the row,
records the failure (the row's name and the assertion that failed), and
restores the code. `git diff -- src` must be empty afterwards. **A row
that survives its breakage is not accepted.** The rows go in
`test/layout/concurrency.spec.ts`.

- [x] T2.1 **Bulk decisions refused in part** (Feature 009 T1.3,
      US-36). On desktop-1024 and desktop-1280, scenario `busy`:
      1. Select three cards.
      2. Make one of them `approved` in `net.scenario.db`. The page is
         not told.
      3. Press "Approve selected".
      4. Expect:
         - the PATCH carries the expected status (`status=eq.pending`)
           and the three ids;
         - the notice reads "Approved 2; 1 had already been decided by
           someone else.";
         - the three cards leave the grid;
         - no bulk bar remains.

      A second row decides all three elsewhere and expects "Nothing was
      approved; all 3 had already been decided by someone else."
      **Breakage:** in `bulkPatch`, report the selection size
      (`plan.ids.length`) instead of `r.applied.length`.

      **Done 2026-12-03.** Rows in `test/layout/concurrency.spec.ts`
      ("bulk decisions refused in part (F009 T1.3)"), desktop-1024 and
      desktop-1280. **Breakage seen failing:** `describeBulk(plan.verb,
      plan.ids.length, r.alreadyDecided)`. Both rows failed on all four
      runs, on `expect(getByRole('alert').filter({ hasText: ... })).toBeVisible()`:
      "Approved 2; 1 had already been decided by someone else." and
      "Nothing was approved; all 3 had already been decided by someone
      else." were not found (the notice read "Approved 3; ..."). Restored.
- [x] T2.2 **"Load more" skips nothing** (Feature 009 T1.6, US-37). On
      desktop, `busy` (8 of 14 held):
      1. Make five held cards `approved` in the db, without telling the
         page.
      2. Press "Load 8 more".
      3. Expect every remaining waiting photo, the six not yet held, to
         appear, and none skipped.

      **Breakage:** read the next page by offset
      (`.range(needsReview.items.length, …)` over `status = pending`)
      instead of `loadMorePending`.

      **Done 2026-12-03.** Row: "five held cards decided elsewhere
      without the page knowing: every remaining waiting photo appears",
      desktop-1024 and desktop-1280. It checks Guest 8-13 are each shown
      and that 14 cards are held (the five stale ones stay: the page was
      not told). **Breakage seen failing:** `.range(items.length,
      items.length + 7)` over `status = pending`, ordered `(created_at,
      id)`. Both projects failed at `getByAltText('Guest 8')`: expected 1,
      received 0 (offset 8 over the nine photos still pending skips the
      first five of the six). Restored.
- [x] T2.3 **The session's horizon** (Feature 009 T1.7, US-37).
      - **New review scenario `horizon`** in `src/test/layoutFixtures.ts`:
        - 15 photos waiting up to the horizon, with the first ten given
          as `initialPhotos`;
        - one more photo uploaded after the horizon, in the db only.
      - **Row** (phone-390 and desktop-1280): right after the page
        opens, before its second page loads, make two of photos 11-15
        `approved` in the db. Then decide the photos in turn. Expect:
        - every remaining photo up to the horizon is shown, and the two
          decided ones are passed over;
        - the photo after the horizon never appears;
        - the session ends on the end screen.

      **Breakage:** pass `horizon: null` in `ReviewQueue`'s next-page
      fetch.

      **Done 2026-12-03.** New scenario `horizon` in
      `src/test/layoutFixtures.ts` (16 photos in the db; 0-14 waiting at
      the horizon, the first ten given; 15 after it). Row in
      `concurrency.spec.ts` ("the review session's horizon (F009 T1.7)"),
      phone-390 and desktop-1280. Photos 11 and 13 (ids `p00011`,
      `p00013`) are approved in the db right after the page opens; the
      row decides, in order, 0-9, 10, 12, 14 and expects the end screen
      and "1 new photo has arrived since you started." **Breakage seen
      failing:** `horizon: null` in the `fetchPendingPage` call. Both
      projects failed at `getByRole('heading', { name: "You're all caught
      up" })` not found: after photo 14 the queue showed photo 15. Restored.
- [x] T2.4 **The end screen** (Feature 009 T1.9, US-37). Rows on the
      review fixture, at phone-390 and desktop-1280:
      - the reviewer's own tally;
      - "Other reviewers may have decided some of it.";
      - the arrivals sentence, for 0 (`single`) and for N (`end`);
      - "Review the N new photos" shown only when photos have arrived;
      - photos skipped are offered ("Go through the N you skipped"),
        shown again, decided, and the session then ends.

      **Breakage:** make the end screen pass 0 to `arrivalsText`
      whatever the count.

      **Done 2026-12-03.** Four rows in `concurrency.spec.ts` ("the end
      screen (F009 T1.9)"), phone-390 and desktop-1280: own tally plus
      "Other reviewers may have decided some of it."; arrivals for 0
      (`single`, no "Review the N new photos"); arrivals for N (`end`:
      "2 new photos have arrived since you started." and "Review the 2 new
      photos"); skipped photos offered ("Go through the 2 you skipped"),
      shown again in order, decided, then "You're all caught up" with the
      tally 1 / 1 / 0 and two PATCHes. **Breakage seen failing:**
      `arrivalsText(0)` in the end screen. The N row failed on both
      projects at `getByText('2 new photos have arrived since you
      started.')` not found; the other six rows still passed (the button
      uses its own count, so the sentence is the thing the row guards).
      Restored.
- [x] T2.5 **Record in Feature 009's tasks**, under T1.3, T1.6, T1.7 and
      T1.9, the row names, each breakage and its recorded failure. Tick
      those four Feature 009 tasks only after T5.2 returns Go, and say
      so there.

      **Done 2026-12-03:** the records are in Feature 009's tasks.md
      under each of the four, which stay unticked, each saying so. After
      each breakage `git diff -- src` held only `layoutFixtures.ts` (the
      new `horizon` scenario).

## Phase 3 — Top-up and "Load more" (US-54, US-55; design §2, §3)

- [x] T3.1 **Skeleton and the whole test file.**
      - `src/lib/review/topUp.ts` exports design §2f's types and
        functions, every body throwing "not implemented".
      - `src/lib/review/topUp.test.ts` has every case in §7d's first
        bullet:
        - `shouldTopUp` over every combination of §2a's five conditions,
          with `desktop` and `inFlight`;
        - `needsReviewView` for every row of §2c, the unknown-count
          wording, the bar's `loading` and `failed` flags, and an empty
          grid's `loading` taking precedence over a recorded outcome;
        - `dropDecidedDuring`: nothing to drop; some dropped, in order;
          all dropped.

      **Verify:**
      - `npm test` runs, and every new case fails on "not implemented",
        not on a type or import error;
      - every existing test passes.

      Record both counts.
      **Done 2026-12-03.** `src/lib/review/topUp.ts` (skeleton) and
      `src/lib/review/topUp.test.ts` (33 cases: `shouldTopUp`, including
      all 32 combinations of §2a's five conditions in one loop;
      `needsReviewView`, every row of §2c, the unknown count, the bar's
      flags, loading over a recorded outcome, and "never says nothing
      unless the count is known to be 0"; `dropDecidedDuring`'s three
      cases plus two). **Counts:** `npm test` with the skeleton: 33 failed
      (every one "not implemented"), 270 passed (the existing 270), 19
      files.
- [x] T3.2 **Implement `topUp.ts`** (§2a-§2c, §2f, P4's wording).
      **Verify:** `npm test` all green and `npm run lint` clean.
      **Done 2026-12-03.** `npm test`: 303 passed (19 files); lint clean.
      Choices where §2 is silent: `bar.failed` for a held grid is a
      recorded `failed` outcome at any generation (the person's own click
      failed; only a load that brings rows clears it), while an empty
      grid's body needs the outcome at the current generation.
- [x] T3.3 **Layout rows, written red** (§7e, "Top-up and 'Load more'").
      - Put them in `test/layout/topup.spec.ts`, on desktop-1024 and
        desktop-1280.
      - Add the phone and landscape row: the `drained` scenario makes
        **no** list read, and Feature 010's T5.5 item 1 rows still
        pass.
      - Use the existing `holdListReads`, `failListReads` and
        `page.clock`, and `net.realtime` from Phase 1.
      - Run them against today's code and **record which fail**.
        - Expected to fail: every top-up row and the failed-"Load more"
          row.
        - Expected to pass already: the phone row, which is a
          non-regression baseline.
      **Done 2026-12-03.** `test/layout/topup.spec.ts`: 15 rows on
      desktop-1024 and desktop-1280 and one on the phone projects (the
      non-regression baseline). **Red against today's code**, run at
      desktop-1280 and phone-390: all 15 desktop rows failed and the phone
      row passed, as expected. The failures were the right ones: no
      "Loading the next photos…" row, cards that never appear
      ("Guest 13" not found), no "Couldn't load more. Try again.", no list
      read where one was expected (`Expected: 1, Received: 0`). The
      1024 project shares the rows and was not run red separately.
      **Two additions to the harness, not in the spec's list:**
      `Net.holdCountReads()` (holds only the HEAD count reads, a few
      lines in `test/layout/net.ts`), which the "Checking what's
      waiting…" row needs, since a page that comes back empty and the
      count it then asks for can otherwise not be told apart; and rows use
      `net.realtime.pushChange` without changing the db for the P2 row and
      the decided-during row, to model a read taken before the decision.
      **Process note:** after the red run, two rows (decided-during, P3)
      lost their first assertion, on the "Loading the next photos…"
      wording, because §T3.4's verify list says those rows pass at T3.4,
      before T3.5 writes the wording. The wording stays asserted by the
      other rows. No assertion about behaviour was loosened.
- [x] T3.4 **One loader, and the top-up's effect** (§2a, §2b, §2e). In
      `PhotoManager`:
      - **`useMinWidth(1024)`**, a new file
        `src/components/manage/useMinWidth.ts`:
        `useSyncExternalStore` over `matchMedia("(min-width: 1024px)")`,
        with a server snapshot of `false`.
      - **One function loads a Needs review page for both triggers.**
        - A ref marks a load in flight. A second start returns at once.
        - The person's click sets `loading` in state in its handler.
          The top-up sets no state before its first `await`.
        - With nothing held, it reads the first page (`loadMorePending`
          with `[]`). With cards held, it reads after the last one.
      - **The decided-during set.** Open a set of ids when a load
        starts.
        - `reconcileAfterPatch` adds every row that is no longer
          pending. `reconcileAfterDelete` adds every deleted id. Both
          do so whether the row is held or not.
        - When the response lands, close the set, drop the rows it
          names (`dropDecidedDuring`), then `mergeLoaded`.
      - **Outcomes** (§2b):
        - a failure records `{ failed, gen }`;
        - zero rows from the server records `{ empty, gen }` and calls
          `refreshCounts()` at once;
        - rows that were all dropped record nothing;
        - any rows clear the outcome.

        Record outcomes with the generation current **when the response
        lands**. Keep it in a ref beside the state, written in
        `refreshCounts` when a pending count arrives.
      - **The effect.** A `useEffect` starts the top-up when
        `shouldTopUp` holds. It reads the in-flight ref, never sets
        state synchronously, and depends only on stable callbacks
        (`PROJECT.md`, framework specifics).

      **Verify:**
      - lint and build pass;
      - T3.3's rows about **loading** now pass:
        - the grid refills when drained by others, by this person's own
          decisions, and by a bulk action;
        - arrivals into an empty grid (P1);
        - a photo decided during the load is not shown;
        - exactly one list read.

        Rows about what an empty grid **says** pass only after T3.5;
      - every existing row is still green, including the desktop
        `drained`, `unknowncount`, `tvempty` and `tvfail` scenarios,
        which now top up.
      **Done 2026-12-03.** `src/components/manage/useMinWidth.ts` and
      `PhotoManager.tsx`. Staged check: after this task and before T3.5's
      markup, the loading rows passed (drained by this person, by a bulk
      action, by others over realtime, arrivals into an empty grid, the P2
      row, exactly one list read) and the rows about wording still failed,
      as the task says. Notes on the build:
      - The effect has **no dependency array**, on purpose (a comment says
        so): §2a says "after every render", and the condition mixes state
        with the in-flight ref, which must be read inside the effect.
      - **A defect found by the repeat runs, and fixed.** With the flag
        released as soon as the response landed, 2 of ~130 runs made a
        second list read: a passive effect left over from an earlier
        render (grid still empty in its closure) ran between the flag's
        release and the commit showing the loaded cards. The flag is now
        released by an effect keyed on a `loadEpoch` state that the
        loader bumps when it has applied its outcome, so it is released in
        the commit that shows the outcome. 10 repeats of `topup.spec.ts`
        afterwards: 330 passed, none flaky.
      - A load that lands rows into a grid that was **empty when it
        started** by the top-up clears the selection and starts the settle
        interval (T3.6); the person's click is not treated as a top-up, as
        the task is written (see the report: the spec does not say what a
        click on "Try again" into an empty grid is).
- [x] T3.5 **What the section shows** (§2c, §3). Render the desktop block
      from `needsReviewView`.
      - **The bar moves out of the non-empty branch.** It shows
        whenever more photos are waiting than are held, including with
        none held.
      - A failed click shows "Couldn't load more. Try again." in the
        bar.
      - The heading, the "Review one at a time" chip and the phone
        block (and its 52 px reserve) are unchanged.

      **Verify:**
      - T3.3's rows now pass for:
        - the loading, failed and checking states;
        - "Try again", and the retry at the next poll;
        - "Drained: … never says 'Nothing waiting on you.'";
        - an unknown count with nothing held;
        - a failed "Load more" keeping the selection;
      - "Nothing waiting on you." never shows on an empty grid while
        photos wait or the count is unknown;
      - every existing row is still green.
      **Done 2026-12-03.** The desktop block renders from
      `needsReviewView`; the phone block and its 52 px reserve are
      untouched. The loading, failed, checking, unknown-count and
      failed-"Load more" rows now pass at 1024 and 1280. The bar, for a
      held grid, shows "Couldn't load more. Try again." in place of
      "Showing 1–H of N pending" while its button stays "Load 8 more".
- [x] T3.6 **Selection and the settle interval** (§2d; P2, P3).
      - When a top-up lands, clear the raw selection set in the same
        update.
      - Record the landed ids, and `performance.now()` read in the
        load's continuation, in a ref.
      - The cards' Approve and Reject handlers return without acting on
        a landed card for `DECISION_DWELL_MS`, with no visual change.
      - Selection boxes and the bulk bar are not gated. A page loaded
        by "Load more" is not gated.

      **Verify:**
      - T3.3's rows pass: unselected cards after a top-up, no bulk bar,
        and Approve ignored at about 100 ms but taken at about 500 ms,
        with exactly one PATCH;
      - the whole `test:layout` suite is green.
      **Done 2026-12-03.** The three behaviours were each broken on
      purpose and the matching row seen failing, then restored (the rows
      were red before only because there was no top-up at all):
      - no dwell gate (`cardReady` always true): the P3 row failed with
        "nothing is decided 100 ms into a topped-up card's life", one PATCH
        received;
      - selection not cleared on landing: the P2 row failed, `.pick.on`
        expected 0, received 2;
      - no `dropDecidedDuring`: the decided-during row failed (Guest 2
        was shown).
      Full `npm run test:layout` after T3.6: 538 passed, 197 skipped
      (735 rows), no existing row changed.
- [x] T3.7 **The three cases settled after the build** (design §2f's
      "Settled 2026-12-03, after Merge A's build" box). Test-first: for
      each, a row (or a unit case, where it lives in `topUp.ts`) seen
      failing against the current code, then the change.
      1. **A person's click that fills an empty grid** (from "failed"
         via **Try again**, and from "checking" via **Load 8 more**)
         clears the raw selection, and its cards ignore Approve and
         Reject for 400 ms. Rows: the P2 and P3 assertions, reached by
         a click rather than the automatic top-up. Appending to a held
         grid still keeps the selection (the existing row stays green).
      2. **Rows landing with the count unknown** trigger one count
         read. Row: in `unknowncount`, after the top-up lands, the
         heading shows the fake's count without waiting for a poll.
      3. **A completed load clears `failed`.**
         - Unit cases in `topUp.test.ts` if the rule lives there.
         - Rows: (a) a held grid's failed **Load 8 more**, then a retry
           that brings no rows, no longer shows "Couldn't load more";
           (b) that empty retry triggers one count read.
         - The existing rows for an all-dropped top-up stay green.
      Then re-run T5.1 in full and update its counts.

      **Done 2026-12-03.** Seven rows in `topup.spec.ts` ("T3.7: ...",
      desktop-1024 and 1280), each run red at desktop-1280 first:
      - Try again from "failed", P2: `.pick.on` expected 0, received 2.
      - Try again from "failed", P3: one PATCH received 100 ms into the
        card's life.
      - Load 8 more from "checking", P3: same, one PATCH at 100 ms.
      - unknowncount heading: "Needs review · 14" never appeared (no
        count read until a poll).
      - A retry whose rows were all decided during it: "Couldn't load
        more. Try again." still shown (expected 0, received 1). This row
        first passed vacuously, because the message is hidden while a load
        runs; it now waits for the button to return before judging.
      - **Two rows passed already** and stay as guards: a held grid's
        failed Load 8 more then an empty retry clears the message, and
        that retry makes one count read. The old code recorded `empty` for
        any zero-row load, which replaced `failed` and refreshed counts;
        the change keeps both effects while recording `empty` only for a
        first page.
      Change in `PhotoManager.tsx`: the first-page test is
      `held.length === 0` (the `topUp` parameter is gone);
      `pendingCountKnownRef` lets the loader ask for one count when rows
      land with the count unknown; every error-free load clears `failed`.
      10 re-runs not repeated; the whole suite ran clean.

- [x] T3.8 **Merge A's cold review, round 1 (Go, 2026-12-03)** fixed
      before merging (design §2e's and §2f's boxes "from Merge A's cold
      review"). Test-first where the harness can show it.
      1. **The desktop gate is Tailwind's `lg`.**
         - `useMinWidth` queries `(min-width: 64rem)`, from one exported
           constant.
         - A unit test reads `--breakpoint-lg` from
           `node_modules/tailwindcss/theme.css`, and any override in
           `src/app/globals.css`, and asserts the constant matches.
         - If Chromium's default font size can be set from the
           harness, e.g. CDP `Page.setFontSizes`, add a row: at 12 px
           and a 900 px window, a drained grid tops up. Otherwise say
           so in the record.
      2. **P2 and P3 are judged at landing.** Row (desktop): `busy`, a
         held **Load 8 more**, realtime decides all held cards, release.
         - Approve 100 ms after the cards land sends nothing.
         - The raw selection is cleared.
         - Seen red against the current code first.
      3. **Row honesty.** In `topup.spec.ts`, the row "a click, the
         poll and the top-up together: exactly one list read" force-
         clicks a disabled button, so its "click" checks nothing.
         Rename it to what it shows, and assert the button is disabled
         while the load is in flight. The loader's own guard stays.
      4. **A throw is a failed load** (`try`/`finally` in the loader,
         per §2f's box). If the harness cannot make the loader throw,
         say so in the record.
      5. **No release on mount** (§2f's box). No row needed; it is
         development-only.
      6. **Comment drift.** `src/lib/review/topUp.ts`'s header still
         says "A load that brings rows clears it"; T3.7 item 3
         superseded that for `failed`.
      Then re-run T5.1 in full and update its counts.

      **Done 2026-12-03.**
      1. `useMinWidth(minWidth)` takes a CSS length; `LG_MIN_WIDTH =
         "64rem"` is exported from `useMinWidth.ts` and `PhotoManager`
         passes it. Unit test `useMinWidth.test.ts` (2 cases) reads
         `--breakpoint-lg` from the installed theme and any override in
         `globals.css`; red first ("1024px" against "64rem"). **The
         harness can set the font:** CDP `Page.setFontSizes` works, and
         the row ("a 12 px default font and a 900 px window") first
         asserts `matchMedia("(min-width: 64rem)")` is true and the 1024px
         query false, then that a drained grid fills. Red first: 0 cards
         where 5 were expected. (desktop-1280 only.)
      2. Row "a Load 8 more that realtime empties the grid under lands as a
         top-up": red first (one PATCH 100 ms after landing). The loader
         judges the landing by `heldCountRef`, the grid's size at the last
         commit; the read's start point is still decided at start.
         **Not observable:** that the *raw selection* is cleared. The
         read starts after the last held card, so no previously selected
         id can come back, and the derived selection is empty either way.
         The clear is in the same branch as the settle interval, which the
         row does show.
      3. The row is renamed ("while the top-up's read is held the button
         is disabled and the poll starts no second read: exactly one list
         read") and asserts the button is disabled instead of force-
         clicking it.
      4. `try`/`catch`/`finally` in the loader: a throw records `failed` at
         the current generation; the decided-during set closes, `loadingMore`
         clears and the epoch bumps in `finally`. **No row:** supabase-js
         turns every network failure into an `error` result (postgrest-js
         catches the fetch), so the harness cannot make the loader throw.
      5. The release effect compares the epoch with the last one it
         released (`releasedEpochRef`) and does nothing on mount. No row.
      6. `topUp.ts`'s `LoadOutcome` comment now describes T3.7's rule.
      **T5.1 re-run:** lint clean; build clean, no `/fixtures` route;
      `npm test` 308 passed (20 files); `test:db` 115; `test:layout` **572
      passed, 233 skipped, 0 failed, 0 flaky** (805 rows): phone-360 123 /
      38, phone-390 128 / 33, landscape 123 / 38, desktop-1024 94 / 67,
      desktop-1280 104 / 57.

## Phase 4 — Feature 010's three follow-ups (US-58; design §5)

Each row is written first and seen failing against today's code.

- [x] T4.1 **Tiles ignore taps for 400 ms after a refresh replaces the
      list** (Feature 010 T5.5 item 2; P11).
      - `canAct(tiles, id, refreshing, msSinceReplace)` returns false
        below `DECISION_DWELL_MS`.
      - `PhotoManager` keeps a ref of when the list was last replaced,
        read with `performance.now()` in `refreshTv`'s continuation
        when the fetch succeeded. The first load is not a replace.
      - `takeOffTv` passes the time elapsed since then.

      **Verify:**
      - `tvList.test.ts`: 399 ms refused, 400 ms allowed, and never
        replaced allowed;
      - a phone row: after a refresh lands, a tap at about 100 ms sends
        no PATCH, and a tap at about 500 ms sends one.
      **Done 2026-12-03.** Files: `tvList.ts` (`canAct`'s fourth
      parameter, null for a list never replaced), `tvList.test.ts` (3 new
      cases), `PhotoManager.tsx` (`tvReplacedAtRef`, written in
      `refreshTv`'s continuation when the fetch succeeded; read by
      `msSinceTvReplace`, a `useCallback`, because lint (React Compiler
      purity) rejects `performance.now()` in `takeOffTv` itself),
      `manage.spec.ts` (two phone rows, run at phone-360/390/landscape).
      **Red first:** the unit case at 399 ms failed ("expected true to be
      false"); the phone row failed at "nothing is taken off the TV 100 ms
      after a refresh" with one PATCH received (the signature had to
      exist, ignoring its new parameter, for the build's type check to let
      the rows run). The first-load row passes before and after, as a
      baseline.
- [x] T4.2 **The empty list follows the count** (Feature 010 T5.5 item
      4).
      - When the list is empty and did not fail, show "Nothing is on
        the TV yet." only when the count is 0. Otherwise show "Tap
        Refresh to see them."
      - **The existing row changes, as design §5 signs off.** "A list
        that loaded empty says 'Nothing is on the TV yet.'" moves from
        `tvempty` to `empty`.
      - `tvempty` gets a new row expecting "Tap Refresh to see them."

      **Verify:** both rows pass on phone and landscape. The new
      `tvempty` row was red first.
      **Done 2026-12-03.** `PhotoManager.tsx` reads the section's count
      (`slideshow.count`). The existing row moved to `empty` with its
      assertions unchanged, as design §5 signs off; the new `tvempty` row
      (which also presses Refresh and sees the message go) was red first:
      "Tap Refresh to see them." not found, on phone-390 and landscape.
      Both rows pass on phone-360/390/landscape.
- [x] T4.3 **The signed-out header's sign-in link is 44 px** (Feature
      010 T5.5 item 3).
      - The header fixture gains a signed-out variant
        (`/fixtures/header?s=signedout` renders
        `<HeaderView signedIn={false} />`).
      - "Organizer sign in" gets `max-lg:inline-flex max-lg:min-h-11
        max-lg:items-center max-lg:px-3`, as "Dashboard" has.

      **Verify:** a row in `header.spec.ts`, red first: the link is at
      least 44 × 44 on phone and landscape.
      **Done 2026-12-03.** The header fixture reads `?s=signedout`; the
      link got the classes of "Dashboard". Row in `header.spec.ts`, red
      first (height 20, expected >= 44, at phone-390 and landscape), green
      after.

## Phase 5 — Merge A: verify, review, ship

- [x] T5.1 **Everything green:** `npm run lint`, `npm run build` (no
      `/fixtures` route), `npm test`, `npm run test:db`, and
      `npm run test:layout` on all five projects. Record the counts, and
      every breakage recorded in Phase 2.

      **Done 2026-12-03, at the Merge A tip (before T5.2's review).**
      **Re-run after T3.7, 2026-12-03:** the counts below are superseded by
      306 unit (unchanged), 115 db, and `test:layout` **569 passed, 226
      skipped, 0 failed, 0 flaky** (795 rows): phone-360 123 / 36,
      phone-390 128 / 31, landscape 123 / 36, desktop-1024 93 / 66,
      desktop-1280 102 / 57. Lint clean; build clean, no `/fixtures`
      route. First run:
      - `npm run lint`: clean.
      - `npm run build`: succeeds, and its route list holds no
        `/fixtures` route (nor `/fixtures/realtime`).
      - `npm test`: **306 passed**, 19 files (270 at the start of the
        branch, plus 33 for `topUp.ts` and 3 for `canAct`).
      - `npm run test:db`: **115 passed**, 0 failed (unchanged; Merge A
        touches no migration or policy).
      - `npm run test:layout`: **555 passed, 205 skipped, 0 failed, 0
        flaky** (760 rows), twice in a row. By project, passed / skipped:
        phone-360 123 / 29, phone-390 128 / 24, landscape 123 / 29,
        desktop-1024 86 / 66, desktop-1280 95 / 57. The branch started at
        452 passed, 118 skipped (570). Rows added: realtime 9 x 5
        projects, concurrency 8 rows (40), topup 16 rows (80), US-58 and
        T5.6b 6 rows across projects.
      - Every existing row is unchanged, except the one signed off in
        design §5 (moved from `tvempty` to `empty`, same assertion), and
        the Save-width assertion dropped by Feature 010 T5.6b item 4.
      - **Phase 2's breakages**, each seen failing and restored (the
        records are under T2.1-T2.4 and in Feature 009's tasks):
        1. `bulkPatch` reporting `plan.ids.length`: both T2.1 rows failed
           (notice read "Approved 3; ...").
        2. Offset paging in `loadMoreNeedsReview`: the T2.2 row failed at
           `Guest 8` (expected 1, received 0).
        3. `horizon: null` in `ReviewQueue`'s next-page fetch: the T2.3
           row failed at the end screen's heading (photo 15 was shown).
        4. `arrivalsText(0)` on the end screen: the "arrivals, N" row
           failed ("2 new photos have arrived since you started." not
           found).
      - **Phase 3's own breakages** (T3.6), and T5.6b item 2's, are
        recorded under their tasks.
- [x] T5.2 **Cold review** by the `reviewer` agent of Merge A's diff,
      against US-54, US-55, US-58 and US-59's first two bullets and
      design §2, §3, §5 and §7a-§7e. Brief it with the spec and the
      diff, **not** the implementer's account (`CLAUDE.md`). Ask it to
      re-run the Phase 2 breakages itself. Record each round's findings
      and fixes here.
      **Round 1, 2026-12-03 (`377859f..07229ab`): Go.** Four low findings,
      fixed before merging as T3.8:
      - the desktop gate used `px` where Tailwind's `lg` is `rem`;
      - "landing in an empty grid" was judged at the load's start;
      - one row force-clicked a disabled button;
      - nothing released the flag on a throw.

      It also raised a development-only StrictMode double read. Every
      Phase 2 breakage, plus T3.6's and T3.7's, was re-run by the
      reviewer and failed as recorded.

      **Round 2, 2026-12-03 (`07229ab..5a7ab39`): Go.** Each fix was
      re-run against a breakage. The StrictMode double read was confirmed
      gone under `next dev` (2 list reads before, 1 after). Residuals,
      none blocking, are in T5.4.
      Counts at `5a7ab39`:
      - lint clean;
      - build with no `/fixtures` route;
      - `npm test` 308;
      - `test:db` 115;
      - `test:layout` 572 passed, 233 skipped, 0 failed (805 rows).
- [x] T5.3 **Deploy Merge A.**
      - Push to `main`, confirm a Production deployment reached a
        terminal state, and confirm the live site serves it (`PROJECT.md`,
        deploy order). There is no migration.
      - No owner check: Merge A is verified by its rows (US-59), as the
        organizer asked.
      - Record the live commit here. Feature 009's four boxes were
        already ticked at T2.5, after T5.2's Go, because the code they
        cover was live before this feature.
      **Live 2026-12-03 as `5a7ab39`.** `main` was fast-forwarded from
      `377859f`. The Production deployment reached `success`, the site
      answers 200, and `/fixtures/realtime` is a 404 in production. No
      migration was involved.
- [x] T5.4 **Residuals from T5.2 round 2** (none blocks). Carry them in
      Merge B, which touches `PhotoManager.tsx` again.
      1. **A few-millisecond window in "judged at landing".**
         `heldCountRef` is written in a passive effect. A realtime
         removal committed in the same tick as the response is invisible
         to it, so cards can land without the 400 ms settle (1 run in
         30, forced). Decide the settle gate in the release effect
         instead: it runs in the commit that shows the merged page, and
         at that point "every held card is from this landing" means the
         page landed in an empty grid. That needs a ref write only.
         Add a row if the harness can force the tick.
      2. **Informational, not new:** postgrest-js sets no timeout on
         reads, so a request that never settles keeps "Loading…" until
         the browser gives up. This is true of every read in the app;
         planner to decide whether any read needs an abort.
         *Decided 2026-12-05 for one read (Feature 014 §5, P4):* the
         slideshow's refresh, because a hung one stops a signed-out
         screen learning of removals. It is abandoned after 25 s. The
         event page's reads are left as they are.
      3. **Nit:** `useMinWidth.ts`'s doc comment still says "`px` CSS
         pixels"; the parameter is a CSS length.

      **Done 2026-12-06** (items 1 and 3; item 2 is for the planner).
      - Item 1: `PhotoManager.tsx`'s continuation now only records the
        landed rows in `landingRef`; the release effect (now also keyed on
        `needsReview.items`, still guarded by the epoch) sets `landedRef`
        when every held card is from the landing, in the commit that shows
        the merged page. The "arrive unselected" clearing stays in the
        continuation, where it is state. **No new row, and no red seen:**
        the harness cannot force a realtime removal into the same tick as
        the response (the fake's socket and the route's fulfil are
        separate tasks), so the window stays the 1-in-30 the reviewer
        measured. The existing "judged at landing" row and every top-up
        and manage row stay green (224 passed on the two files).
      - Item 2, recorded for the planner and left alone: Features 011 and
        014 have since added a 25 s abandon to the slideshow refresh, but
        the review queue's reads and the manage page's reads still have
        none.
      - Item 3: the comment now says `minWidth` is a CSS length.

- [x] T5.4a **T5.4 item 1 regressed P3; fix before merging** (cold
      review of the follow-up batch, 2026-12-06: **No-go** on this one
      item; planner role).
      - **The regression.** Moving the settle gate into the release
        effect, a passive effect, made it start late on every top-up
        landing. In React 19.2, after a non-urgent commit the Scheduler
        yields to the browser before running passive effects. A click
        dispatched in between passes `cardReady`.
      - **Proof.** The reviewer's probes decided a card 10 times in 10
        at `3177433`, and 0 in 10 at `a6146d9`: a click in the microtask
        right after the landing commit, and a real mouse click arriving
        while the landing task runs.
      - **Decided:**
        1. Keep the release-effect promotion, which closes the round-2
           window.
        2. **Also restore the continuation's synchronous write:** `if
           (landsInEmptyGrid) { setNeedsReviewSelected(new Set());
           landedRef.current = landingRef.current; }`. The gate is then
           in force from the landing's first frame.
        3. Fix the comment that says P2 and P3 are both decided in the
           release effect. Only P3's promotion is; P2 still keys on
           `heldCountRef`.
      - **Row:** turn the reviewer's Probe B into a row in
        `topup.spec.ts`: a real mouse click arriving while the landing
        task runs, stretched to 150 ms, inside the gate. The probe is at
        `/tmp/claude-0/-home-user-ScoutEvent/93770dd9-db96-5949-95cf-7fbb1688f290/scratchpad/probe-f012-settle-gate.spec.ts`
        if it still exists; otherwise rebuild it from this description.
        It must be **red at `3177433`'s `PhotoManager.tsx` and green
        with the fix**, on both desktop projects.

      **Done 2026-12-06.** The continuation writes `landedRef` again,
      synchronously, under `landsInEmptyGrid`, and the release effect
      still promotes; the comments say which does what. Row: "T5.4a: a
      real click arriving while the landing task runs" in `topup.spec.ts`
      (the reviewer's Probe B: a CDP mouse press queued during a 150 ms
      busy landing task; then a click after the gate must go through).
      **Seen red at `3177433`'s `PhotoManager.tsx`** (the unchanged code
      before this fix): 1 PATCH instead of 0, on desktop-1024 and
      desktop-1280. Green with the fix; `topup.spec.ts` and
      `manage.spec.ts` 226 passed.
      **Review of the follow-up batch, 2026-12-06.**
      - Round 1 (`a6146d9..b72c439`): **No-go** on T5.4 item 1, which
        T5.4a fixes; Go on everything else.
      - Round 2 (`854887e..2c33e8e`): **Go.** Probes A and B gated 0 of
        10 at the tip and decided 6 of 6 at `3177433`. The new row went
        red 6 of 6 there and green 10 of 10 at the tip.
      - Counts: `npm test` 561; `test:db` 116; `test:layout` 898
        passed, 322 skipped, 0 failed (quiet machine).
      - **Live 2026-12-06 as `2c33e8e`.** `main` was fast-forwarded from
        `294b945`, and the deployment reached `success`. No migration.
- [x] T5.4b **Residuals from round 2** (none blocks; carry them in Merge
      B, which touches `PhotoManager.tsx`).
      1. **T5.4a's row asserts only that no PATCH went out.** A later
         layout shift could move the click off the card, and the row
         would pass vacuously. Record the click's target in a capturing
         listener and assert it was Approve, as the reviewer's probe did.
      2. **Optional, planner's call (recommended): close the rare race
         completely.** Write the gate for every landing in the
         continuation, and have the release effect clear it when the
         page was appended to a held grid. Today, a realtime removal
         that empties a held grid in the same tick as a "Load 8 more"
         response still gets the gate only after the commit. That is no
         worse than before T5.4.
      3. **A stale comment** at `PhotoManager.tsx` ~155-157 ("only
         then"): the continuation now writes `landedRef` first.

      *Carried into Phase 5R as T5R.2, 2026-12-07.* Item 2 is decided
      there: yes. Tick this box when T5R.2 is.
      *Ticked 2026-12-07 with T5R.4: T5R.2 shipped in `d28a6a3`.*

## Phase 5R — Merge B, part 1: carried residuals and the list's order (ships on its own)

*Added 2026-12-07 (design §4k, §4l, §9's box).* Built first, reviewed
and pushed on its own, as the T5.4 follow-up batch was. It needs nothing
from the private channel, and the Library fixes and the list's order
should not wait on Phases 6-9's migration or live check. It touches
`PhotoManager.tsx` first, so the now row is then built on top of it
rather than beside it. Numbered 5R so that Phases 6-9, which other specs
cite, keep their numbers.

Test-first throughout. A row for behaviour that already exists is seen
failing against its named breakage, then the code is restored, as in
Phase 2.

- [x] T5R.1 **Feature 011 T4.8's residuals** (its tasks.md T4.8, items
      1-6).
      1. **The Show row's 400 ms check can't fail** (`rejoin.spec.ts`,
         the "1 new · Show" row, ~193-196). Wait about 300 ms after the
         click before reading `net.patches()`, as the older rows do.
         **Breakage:** Show's reload no longer starts the Library's
         settle (`showNewLibrary` without `setLibraryEpoch`, round 2's
         mutation H). The row must go red with it and green without.
      2. **A fresh arrival offers no Load more that cannot reach it.**
         While the Library's `fresh` is non-empty:
         - the bar's "of N" leaves the fresh rows out;
         - **Load 48 more** shows only when something lies past the last
           card (`items.length + fresh.length < count`).

         **Row, red first:** a newest-first Library that holds every
         older photo, then one fresh arrival over realtime. No Load more
         button is rendered, and "1 new · Show" brings the photo in.
      3. *Accepted, nothing to build:* a deleted fresh arrival may leave
         a stale "N new" line, because filtered subscriptions probably
         receive no deletions. Show clears it.
      4. **Show drops ticks it no longer holds.** `showNewLibrary` keeps
         in the raw Library selection only ids its reload holds, as
         Feature 011 T4.7 item 3 does for a leaving card. **Row, red
         first,** on `curation` (more than one page):
         1. Load more.
         2. Tick a card on the second page.
         3. Push one fresh arrival, then press Show.
         4. Load more again until that card is back.

         Expect it unticked, with no bulk bar.
      5. *Done in this spec pass:* design §2a's note and §2g's row now
         cite Feature 004 §3's corrected box. Feature 012 §2d's note on
         selection boxes is in place.
      6. **The organizer's R2 flow, as a row.** Scenario `bigqueue`: six
         on the TV, so the Slideshow section holds them all.
         1. Take off TV on the top-left card.
         2. In the Library, set "On the TV" to No.
         3. Tap Put back on TV on that photo.

         Expect:
         - the card is back top-left;
         - **no Load more button is rendered at any point** (asserted
           after each step);
         - the heading's count at the end equals the count at the
           start.

         **Breakage:** `reconcileSection` treating a row that sorts
         before the first held card as beyond the range (the pre-T4.7
         rule). The row must fail with it.

      **Verify:** `rejoin.spec.ts` and `topup-sections.spec.ts` green on
      both desktop projects, and the whole suite green. Record each
      breakage and its failure.

      *Record, 2026-12-07 (implementer). Box left unticked: item 1's named
      breakage cannot be satisfied; see below.*
      - **Item 1: STOPPED, spec problem.** The row now waits 300 ms after
        the click. It stays **green** with `showNewLibrary` minus
        `setLibraryEpoch` (mutation H as named): `useLeftAt` also records a
        shift whenever an earlier card is no longer at its index, and a
        fresh arrival is always inserted at index 0, so the settle starts
        without the epoch. The wait does make the row able to fail: with
        `useLeftAt` never recording a shift, it goes red (`PATCH ...
        id=eq.p01005` sent, expected none). Needs the planner: either
        drop "mutation H" for that stronger breakage, or say how the epoch
        alone can be seen (no row can, while the index clause exists).
      - **Item 2:** row "Library newest first, holding every older photo:
        a fresh arrival offers no Load more" red first on a rendered Load
        48 more (`rejoin.spec.ts`, "Library · 7" had landed); green with the
        bar's two changes.
      - **Item 4:** row "Show drops a tick on a card the reload no longer
        holds" (curation) red first on `.pick.on` count 1, expected 0;
        green with `showNewLibrary` dropping ticks it doesn't hold.
      - **Item 6:** row "take the top-left card off the TV, set the
        Library to No, put it back" green on today's code (existing
        behaviour); red with `reconcileSection` skipping a row that sorts
        before the first held card (pre-T4.7 rule; my mutation also turned
        six other rejoin rows red).
      **Planner, 2026-12-07, on item 1.** The 400 ms gate after Show comes
      from `useLeftAt`'s shift record (a fresh arrival lands at index 0),
      so the epoch bump in `showNewLibrary` is redundant for gating. It
      stays as harmless reload bookkeeping. **The breakage to name is the
      reviewer's original mutation H:** `cardReady` returning `true` for
      the Library grid (`if (grid === "lib") return true;`). The row,
      with its 300 ms wait, must go red under that. If it does, tick item
      1 and T5R.1.
      **New, item 7 (for Phase 9's verification): a pre-existing flaky
      row.** "arrivals into an empty grid load by themselves (P1)" in
      `topup.spec.ts` flakes at 4 workers with `--repeat-each=10`, and
      it predates Phase 5R. Find the race and make the row deterministic
      (wait on the state it depends on, not on time), without loosening
      it. It must pass 20 of 20 at 4 workers.

      *Record, 2026-12-07 (implementer), item 1 and item 7.*
      - **Item 1: done.** Under mutation H as the planner named it
        (`if (grid === "lib") return true;` at the top of `cardReady`,
        before the `settled` check; placed after it the mutation changes
        nothing), the Show row with its 300 ms wait goes **red** on both
        desktop projects: `PATCH ?id=eq.p01005` was sent, expected none.
        Restored; the tree is clean.
      - **Item 7: done.** The race: the 30 s poll is a `setInterval`
        registered by a passive effect, and `openManage` only waits for
        hydration. A `page.clock.fastForward(31_000)` that lands before
        that effect has run moves the clock past a timer that does not
        exist yet, so the poll never fires and Guest 1 never appears
        (the row failed on `guest(page, 1)` not found, about 1 in 40 at
        4 workers). The row now waits, before the fast-forward, until
        the Library's first read (`limit=48`) has been sent: that effect
        follows the poll's in the same commit, so the interval is in
        place. Nothing was loosened. `--repeat-each=20 --workers=4`, both
        desktop projects: 40 of 40, twice (80 of 80); the whole
        `topup.spec.ts` at `--repeat-each=10 --workers=4`: 510 passed, 0
        failed (it failed once to thrice before). The hypothesis fits the
        failure and the cure but I did not force the failure on demand.
- [x] T5R.2 **This feature's T5.4b residuals.**
      1. **T5.4a's row checks where its click landed.** Record the
         press's target in a capturing listener and assert it was the
         landed card's Approve. **Seen failing:** aim the press 200 px
         below the button, then restore.
      2. **Close the rare race completely** (planner's call: yes).
         - The continuation writes `landedRef` for **every** landing,
           whether into an empty grid or appended.
         - The release effect clears it when the page was appended to a
           held grid, that is, when some held card is not from this
           landing.

         **Row, red first:** an appended card (Load 8 more onto `busy`)
         takes Approve about 100 ms after it lands. It is red with the
         first half alone, because the gate then covers appended cards
         too, and green once the release effect clears it. The
         same-tick race itself cannot be forced in the harness (T5.4's
         record), so no row targets it. P3's rows and T5.4a's row stay
         green.
      3. **The stale comment** above `landingRef` (`PhotoManager.tsx`
         ~348-351, "and only then does `landedRef` hold them"). The
         continuation writes it first.

      **Verify:** `topup.spec.ts` green ten times in a row (as T3.4),
      and the whole suite green.

      *Record, 2026-12-07 (implementer).*
      - **Item 1:** the T5.4a row records the first `mousedown` target
        in a capturing listener and asserts it is the landed card's
        Approve. Seen failing with the press aimed 200 px below (the
        assertion "the press landed on the landed card's Approve" got
        false), then restored.
      - **Item 2:** row "a Load 8 more appended to a held grid is not
        gated" (Approve on Guest 8 at 100 ms sends the patch). Green on
        old code; **red with the first half alone** (continuation writes
        `landedRef` for every landing: no patch sent); green with the
        release effect clearing it. P3's rows and T5.4a's stay green.
      - **Item 3:** the comment above `landingRef` now says the
        continuation writes first.
      - **Ten in a row:** `topup.spec.ts`, both desktop projects,
        `--repeat-each=10 --workers=2`: 510 passed, 30 skipped, 0
        failed. At 4 workers "arrivals into an empty grid load by
        themselves (P1)" (a `page.clock` row) failed once or thrice in
        ten, **also on the code before this task** (the T5R.1 commit):
        a pre-existing load flake, not touched.
- [x] T5R.3 **The list in playing order** (design §4k; US-56's list
      criterion; Feature 010 US-46 as amended; P15).
      1. **Red first.**
         - Change the three `slideshowRecent.test.ts` assertions design
           §4k signs off, and add the window case (design §7d's box).
         - Change the `manage.spec.ts` row as §4k signs off, and add the
           caption: "In the order the TV plays them."
         - Run them against today's code. All of them fail.
      2. `fetchSlideshowRecent` keeps its query and returns the rows
         reversed.
      3. `src/test/layoutFixtures.ts`: every scenario's `tvRecent` is
         the newest 18 (or all, for `bigqueue`) in playing order.
      4. The caption reads "In the order the TV plays them. Tap a photo
         to take it off the TV." The footer is unchanged.
      5. Comments that say "newest first" about this list say playing
         order:
         - `slideshowRecent.ts`'s header;
         - `PhotoManager.tsx`, the `tvRecent` prop's doc and the comment
           above `tiles`;
         - the server page's comment at its `Promise.all`.

      **Verify:** the new cases and row pass. Every other manage row
      passes unchanged: the tile rows pick tiles by position or role,
      never by photo.

      *Record, 2026-12-07 (implementer).* Red first: `slideshowRecent`
      the three signed-off assertions and the new window case, 4 failed
      of 7 (`npx vitest run`); the manage row on `phone-390` and
      `landscape` failed on `-1057.svg` where `-1040.svg` was expected.
      Now `npm test` 664 pass; every other manage row passes unchanged
      on the three phone projects, with no assertion edited. The
      fixtures' `tvRecent` comes from one helper (`tvRecentOf`) for all
      scenarios; `refreshTv` and `tvList.ts` needed no change, as the
      refresh reads through `fetchSlideshowRecent`.
- [x] T5R.5 **Cold review of Phase 5R, round 1 (2026-12-07): Go, but
      finding 1 is a regression the spec introduced. Fix before merging**
      (planner role).
      1. **Replace T5R.1 item 2's bar rule.**
         - **The fault:** `items.length + fresh.length < count` assumes
           `count` includes fresh rows, but a fresh arrival is never added
           to `count`, which catches up only when the debounced count read
           lands. So on **every** fresh arrival, a real Load more is hidden
           (or "of 280" reads "of 279") for about 800 ms. If a fresh
           arrival is deleted elsewhere, which filtered subscriptions
           probably don't report, it stays hidden until Show.
         - **The rule now:**
           - the bar uses the server's `count` alone, with no fresh
             subtraction;
           - "1 new · Show" explains the difference;
           - **a Load more that returns no rows records the section as
             exhausted at the current count generation**, and the bar
             hides Load more until the generation changes. This is the
             same "empty outcome by generation" idea as §2b.
         - **The cost:** in the rare case where only fresh rows are unheld,
           one Load more click returns nothing and the button then hides.
           That is better than ever hiding rows that really exist.
         - Rows, red first:
           - the reviewer's RV5/RV6: a fresh arrival with an older photo
             still past the last card. Load more stays visible, and "of N"
             never drops, before or after the count read;
           - RV7: a fresh arrival deleted elsewhere, with one older photo
             past the last card. Load more stays;
           - only fresh rows unheld: Load more is clicked once, returns
             nothing, then hides, and comes back at the next count read (T5R.6 item 4).
         - Update item 2's existing row to the new rule; that is signed
           off here.
      2. **A flaky helper.** `offTvView` (`rejoin.spec.ts` ~102-109) waits
         for 48 cards, which the unfiltered view already has, so `before`
         can be read from the wrong list. Wait for the filtered count text
         (e.g. "Showing 1–48 of 133") before reading. It must pass 40 of
         40 at 4 workers.
      3. **Pin production's list order, not the fixture's.**
         `manage.spec.ts:108` stays green with `.reverse()` removed from
         `slideshowRecent.ts`, because `layoutFixtures.ts` builds
         `tvRecent` itself. Add a row that presses **Refresh**, so the
         order comes from the real `fetchSlideshowRecent` path, and
         asserts playing order. It must go red with `.reverse()` removed.
      4. **Nits:**
         - `layoutFixtures.ts:222`'s `tvRecent` comment;
         - `tvList.test.ts:32`'s "(newest first)" title;
         - `cases.sql:1069`'s regex naming `bucketid_objname`.
      5. **Informational, recorded:** a page appended within 400 ms of a
         top-up overwrites and clears `landedRef`, and the top-up's cards
         stay gated by `useLeftAt`'s none-to-some record. Keep that clause.
         Item 7's deflake relies on effect declaration order (the poll
         before the Library read); keep that order and say so in a
         comment.
      Then re-run the full suite on a quiet machine, and re-run item 2's
      flaky helper 40 of 40.

      *Record, 2026-12-07 (implementer).*
      - **Item 1.** Three rows written first, all red on today's code:
        RV5/RV6 (bigqueue plus one older photo past the last card, count
        reads held) failed on "Load 48 more" not visible after the
        arrival; RV7 (the arrival removed from the db silently) failed on
        "Showing 1–6 of 7" not found; "only fresh rows unheld" failed on
        the same text. Green with: the bar on `count` alone, and
        `libraryExhaustedGen`, set to the current generation when a
        Library Load more returns no rows, cleared on a filter change or
        Show, and compared with `gen` in the bar. Item 2's old row
        ("holding every older photo ... offers no Load more") is replaced
        by the third row, which expects Load more once, nothing, hidden,
        back at the next generation (a second arrival), and Show bringing
        both in. That replacement is the signed-off update.
      - **Item 2.** `offTvView` now waits for "Showing 1–48 of <off-TV
        count>". Before: 1 failure in 80 (the "beyond the held range"
        row, desktop-1024). After: 80 of 80 (both Off-the-TV rows, 20
        repeats, 2 desktop projects, 4 workers: 40 of 40 per row).
      - **Item 3.** Row "Refresh brings the newest 18 in playing order,
        from the real read" (`tvempty`, Refresh, tiles 1040-1057 in
        order). Red with `.reverse()` removed (phone-390 and landscape,
        17 lines of difference), green restored.
      - **Item 4.** Fixture comment, `tvList.test.ts` title and the
        `cases.sql` regex (now `idx_objects_current_version|
        idx_objects_null_version|duplicate|unique`; `duplicate|unique`
        unchanged). **Item 5:** comments only, at `useLeftAt`'s clause and
        the poll effect, and in the P1 row.
      - **Full run after T5R.5:** lint and build clean (no `/fixtures`
        route); `npm test` 664; `test:db` 118; `test:layout` all five
        projects **1103 passed, 572 skipped, 0 failed** (was 1096 / 564:
        +2 net desktop rows ×2 projects, +1 phone row ×3; +8 skipped).
- [x] T5R.4 **Verify, review, push.**
      - **Everything green:** lint, build (no `/fixtures` route),
        `npm test`, `npm run test:db` (unchanged), and `npm run
        test:layout` on all five projects. Record the counts.
      - **Cold review** by the `reviewer` agent of the diff, against:
        - Feature 011 T4.8;
        - this feature's T5.4b;
        - design §4k;
        - US-56's list criterion.

        Brief it with those and the diff, never an account of the build
        (`CLAUDE.md`). Ask it to re-run each named breakage. Record each
        round here.
      - **Push** to `main`. Confirm a Production deployment reached
        `success`, and that the live site serves it. There is no
        migration.
      - **Ask the organizer** to reload the event page on their phone,
        then look at the On the TV list. It reads in the TV's order,
        with the newest at the bottom. Record what they say. This is
        not a gate. If they want the newest at the top after all, that
        goes back to the planner (design §4k).
      - Then tick Feature 011 T4.8 and this feature's T5.4b, saying so
        in each.

      *Verification record, 2026-12-07 (implementer), at `T5R.3` plus
      Feature 006 T3P.31. The box stays unticked: the cold review, the
      push, the organizer's look and the ticks of Feature 011 T4.8 and
      T5.4b are outstanding (T5R.1 is ticked now, item 1 closed).*
      Lint and build clean (no `/fixtures` route); `npm test` 664 (663
      + the window case); `test:db` 118 (116 + T3P.31's two);
      `test:layout` all five projects **1096 passed, 564 skipped, 0
      failed** (was 1088 and 552: +8 desktop rows, +12 skipped on
      phones). Re-run after item 7's change to `topup.spec.ts`: the same
      counts, and lint, build, 664 and 118 unchanged. The `guard.spec.ts` rows that print a cross are the
      expected-fail ones.

      *Record, 2026-12-07 (planner role).*
      - **Cold review, round 1** (to `68e9b95`): Go, but with a
        regression the spec introduced; fixed as T5R.5.
      - **Round 2** (`68e9b95..d28a6a3`, against T5R.5): **Go.**
        - All three round-1 findings are fixed. RV5, RV6 and RV7 pass at
          the tip, and all three new rows fail with the round-1 bar rule
          restored.
        - The Refresh row goes red with `.reverse()` removed.
        - `offTvView`'s two rows passed 80 of 80.
        - Its residuals are T5R.6.
        - The reviewer's own run, on a quiet machine: lint and build
          clean (no `/fixtures` route); `npm test` 664; `test:db` 118;
          Playwright 1103 passed, 572 skipped, 0 failed.
      - **Pushed** `d28a6a3` to `main`. Production deployment
        `8347541448` reached `success`. The live site returns 200, and
        `/fixtures/manage` returns 404. No migration.
      - **The organizer's look** is asked as step P1 of the live
        checklist (P2 is R4 again, on a phone). Record the answer here.
        *Outstanding, not a gate.*
      - Feature 011 T4.8 and T5.4b are ticked.
- [x] T5R.6 **Round-2 residuals (planner role, 2026-12-07).** None
      blocks. Build them as the **first commit of Merge B** (its own
      commit, before Phase 6's migration), reviewed with Merge B.
      1. **Pin the exhaustion for real.**
         - **The fault:** the row "only fresh rows unheld…"
           (`rejoin.spec.ts` ~261) checks for no Load more while the
           empty read is still in flight, when the button reads
           "Loading…". So it passed 7 of 20 runs with the exhaustion
           removed.
         - **The fix:** wait until the read has landed before checking;
           for example, until the Library's bar shows no "Showing "
           text.
         - **The check:** with `setLibraryExhaustedGen` disabled it must
           fail 20 of 20, on both desktop projects at 4 workers. With it
           in place it must pass 20 of 20.
      2. **Take the generation when the read starts, not when it lands.**
         - **The rule:** record the exhaustion against the generation
           current when the Load more was **sent**, as `topUpLibrary`'s
           `atGen` does.
         - **Why:** say a row joins past the last card after the server
           has run the query, and that row's count read lands before the
           slow response. Today the empty result is recorded against the
           newer generation, and it hides a reachable row for up to 30 s.
         - **The cost** runs the other way: at most one extra empty
           click. That is the direction T5R.5 chose.
         - **Row first, red on `d28a6a3`:** hold a Load more; let a
           count read land meanwhile; release the read with no rows. Load
           more is still offered afterwards.
      3. **Pin the two clears**, one row each. Each must go red when its
         clear is removed:
         - a filter or sort change clears the exhaustion;
         - Show clears it.

         The reviewer reproduced both (its RV12 and RV13). The build
         brief carries those rows as evidence of the behaviour; write the
         repo's own rows in its usual style. Also have `reloadFirstPages` clear it,
         for consistency (a nit).
      4. **Recorded, no code: T5R.5 understated its cost.**
         - **What happens:** the generation moves on **every** count
           read, the 30 s poll included, not only when the count
           changes. So while only fresh rows are unheld, Load more comes
           back at each count read, at the latest every 30 s. Each time,
           one click returns nothing, until Show.
         - **Accepted:** it errs toward showing, as T5R.5 chose.
         - **The rejected alternative:** recording the count's value
           instead would keep the button hidden. But a removal and a join
           landing in one read would then hide a reachable row until the
           count next changed.
         - **Wording:** T5R.5's "comes back when the count changes" now
           reads "comes back at the next count read".

      *Verification record, 2026-12-07 (implementer).* Ticked: every
      item built and exercised.
      - **Item 1.** The row now waits for the bar to be gone ("Showing "
        text count 0), and for the Library's mount read to have landed
        (`libraryReadLanded`: that read's late count had undone the
        arrival, a flake of about 1 in 200 seen while building). With
        `setLibraryExhaustedGen` disabled: **40 of 40 failed** (20
        repeats, both desktop projects, 4 workers). In place: **160 of
        160 passed** over two runs of the four rows below.
      - **Item 2.** Row "an empty Load more is recorded against the
        count generation it was sent in…": **red on `d28a6a3`** (Load
        more hidden after the held read returned empty); green with
        `atGen` taken in `loadMoreLibrary` before the read.
      - **Item 3.** Two rows, "a sort change clears the exhaustion" and
        "Show clears the exhaustion", both green on `d28a6a3`. Removing
        the filter effect's clear failed the sort row, 2 of 2. Removing
        `showNewLibrary`'s failed the Show row, 2 of 2. `reloadFirstPages`
        now clears it too, **not pinned by a row** (a nit, as specced;
        its callers are the select-all actions).
      - **Item 4.** T5R.5's line now reads "at the next count read".

## Phase 6 — Who may send and who may receive (US-57; design §4b, §7f)

Merge B. Starts only after T0.2 and T0.3 cleared their stop conditions.

- [x] T6.1 **The `realtime` stub.** `test/db/stubs.sql` gains a
      `realtime` schema mirroring T0.3 exactly:
      - `realtime.messages` with row 1's columns and row 3's grants,
        and row-level security on;
      - `realtime.topic()` as row 5 defines it.

      It says it is a stub, as the rest of the file does.
      **Verify:** `npm run test:db` passes exactly as before (115 or
      the current count). Record it.
      *Updated 2026-12-07:* T0.3's export is complete. Copy rows 1-3 and
      5 exactly as recorded there: eleven columns, RLS on, the grants,
      and `realtime.topic()` as `language sql stable`. The live table is
      partitioned (`relkind p`); the stub need not be. The current count
      is 116, or 118 if Feature 006 T3P.31 has landed first.
- [x] T6.2 **The cases, written red** (§7f), in `test/db/cases.sql` or a
      new file `run.mjs` picks up. Each case sets `realtime.topic` as
      the provider does. The cases:
      - the owner of A sends and receives on `tv-now:<A>`, and neither
        on `tv-now:<B>`;
      - a co-approver on A receives and cannot send, and does neither
        on B;
      - an anonymous session holding no place, and `anon`, do neither;
      - the owner cannot send a `presence` message;
      - malformed topics and a missing event are refused without an
        error;
      - both policies are `to authenticated`.

      **Verify:** run before the migration exists, and record which
      fail. Expected: every "can" case fails, because there is no
      policy.
- [x] T6.3 **The migration** `supabase/migrations/<ts>_tv_now_showing.sql`:
      design §4b's two policies, each preceded by `drop policy if
      exists`. Push it in its own commit within Merge B.
      **Verify:** `npm run test:db` all green, including `run.mjs`'s
      second application of every migration.
      *Numbering, 2026-12-07* (`supabase/README.md`, "Numbering after
      2026-12-01"):
      - `<ts>` must sort after `20261202000000`, today's latest. Use the
        build date, e.g. `20261208000000`.
      - Look in `supabase/migrations/` again just before pushing. If
        another migration has landed meanwhile, renumber this one after
        it. The CLI refuses a migration older than one already applied,
        and what the GitHub integration does then is unverified.
      - Feature 006 T3P.31 adds no migration (Feature 006 T3P.30's
        decision), so nothing else is queued.
      - The migration is in its own commit, with no code. *Reworded
        2026-12-07 (T9.2a):* it need not be the first commit. One push
        deploys the tip, so the order of commits within it changes
        nothing, and T5R.6's commit comes before it on purpose. T9.4
        still confirms the migration by its effect before the phone half
        is judged.

      *Record, 2026-12-07 (implementer), T6.1-T6.3.*
      - **T6.1.** `realtime.messages` (eleven columns, RLS on, the
        grants of T0.3 row 3, not partitioned) and `realtime.topic()`
        (`language sql stable`) are in `test/db/stubs.sql`, marked as a
        stub. A helper `t.topic()` sets the setting. With the stub
        alone, `npm run test:db` read **118 passed, 0 failed**, as
        before.
      - **T6.2.** Six cases (`T6.2 ...` in `cases.sql`), run before the
        migration existed: **124 run, 3 failed**, the three "can" cases
        (owner sends/receives on its own topic, co-approver receives,
        and the policy-existence case). The "cannot" cases, the presence
        case and the malformed-topic case passed already, because row
        level security refuses everything when no policy exists; that
        is expected, not a weak case. Committed red on its own.
      - **T6.3.** `supabase/migrations/20261208000000_tv_now_showing.sql`
        (latest before it: `20261202000000`; checked again just before
        committing). `npm run test:db`: **124 passed, 0 failed**, with
        every migration applied twice. In its own commit. Not pushed to
        `main`, and not applied anywhere live.

## Phase 7 — The phone: what's on the TV now (US-56; design §4d-§4g, §4j)

- [x] T7.1 **Skeletons and the whole test files.** These three modules
      export §4j's interfaces and §4e's constants, with every body
      throwing "not implemented":
      - `src/lib/slideshow/nowShowing.ts`;
      - `src/components/manage/nowOnTv.ts`;
      - `src/lib/review/photosById.ts`.

      Their test files hold every case in §7d's `nowShowing`, `nowOnTv`
      and `photosById` bullets. The ids are made-up UUIDs, and there
      are no photographs.
      **Verify:** every new case fails on "not implemented", and every
      existing test passes. Record both counts.
      *Amended 2026-12-07:* `nowOnTv.ts` exports the box at the end of
      design §4j (`Slot`, `NowAction` with `rows`, `gone` and
      `missing`, and `rowsWanted`). Its tests include §7d's 2026-12-07
      box: the fill order, rows and the latch.
- [x] T7.2 **Implement `nowShowing.ts` and `photosById.ts`.**
      `fetchPhotosByIds` reads this event's photos only, through the
      existing `photos` policy, and makes no request for no ids.
      **Verify:** their cases pass, and lint is clean.
- [x] T7.3 **Implement `nowOnTv.ts`** (§4d, §4e, §4g; P5-P8):
      - **the reducer:** `shown`, `report`, `tick` and `joinFailed`.
        Slots keep their photo, and a new one replaces the oldest. A
        tick that changes nothing returns the same object;
      - `nowView`;
      - `tapTarget`, with the pointerdown record's `since`.

      **Verify:** every `nowOnTv` case passes, including the identity
      checks (`toBe`, not `toEqual`).
      *Amended 2026-12-07 (design §4e's boxes, P15, P17):*
      - `report` fills from empty oldest first, from the left. New ids
        take the free slots oldest first, starting right of the newest
        photo kept and wrapping, so "Now" moves right and wraps.
      - `rows`, `gone` and `missing` follow §4j's box. `off` is never
        cleared except by a new photo in the slot.
      - `rowsWanted` lists slot ids with no row that are not missing.
- [x] T7.4 **The now row's layout rows, written red** (§7e, "The now
      row"), in `test/layout/nowrow.spec.ts`.
      - They use `net.realtime.answer()` and
        `pushBroadcast("tv-now:<fixture event id>", "showing", …)`.
      - Include a photo outside the newest 18 (a TV photo numbered
        below 1040).

      Run them against today's code and record which fail. Expected:
      all of them.
      *Amended 2026-12-07:* include design §7e's 2026-12-07 rows for the
      now row: the fill order, the latch after a put-back, and empty
      slots holding no image and no button.
- [x] T7.5 **`NowOnTv.tsx`: the channel, the state and the row** (§4d-§4f,
      §4j).
      *Superseded in part 2026-12-07* (design §4j's box). Where the two
      differ, this note wins:
      - **No `knownRows` and no `ensureRows`.** A new hook,
        `src/components/manage/useNowOnTv.ts`, owns:
        - the private channel, with `await supabase.realtime.setAuth()`
          before subscribing;
        - the reducer, the one-second tick and the visibility listener;
        - the row cache and the fetch by id, only while visible.
      - **`PhotoManager`** calls `useNowOnTv({ supabase, eventId,
        enabled: !desktop, seed })`. `desktop` is today's
        `useMinWidth(LG_MIN_WIDTH)` (`64rem`, T3.8), not `1024`. `seed`
        is `tvRecent` plus the slideshow section's first page. It then:
        - calls `now.patch(rows)` in `reconcileAfterPatch`, beside
          `updateTiles`, and after `refreshTv`, `loadMoreSlideshow` and
          `topUpSlideshow` apply their rows;
        - calls `now.gone(ids)` in `reconcileAfterDelete`;
        - adds both to those callbacks' dependency arrays. They are
          stable, so the realtime channel is not re-subscribed.
      - **`NowOnTv`** takes `view`, `busyIds`, `takeOff` and
        `publicUrlFor`. `takeOff` is `(p) => void updateOne(p,
        "removeFromSlideshow")`.
      - **`PhotoManager`'s side.**
        - It keeps a `knownRows` map in state. The map is filled from
          the TV tiles and the desktop slideshow list, and patched by
          the existing realtime handler and by every write's result.
        - It passes `knownRows`, `ensureRows`, `busyIds`, `takeOff` and
          `publicUrlFor` to `NowOnTv`.
        - `ensureRows` fetches missing ids with `fetchPhotosByIds`, only
          while the page is visible.
      - **`NowOnTv`.**
        - It runs only when `useMinWidth(1024)` is false.
        - It joins `nowTopic(eventId)` as a **private** channel and
          dispatches `report` for each valid payload (`parseReport`).
        - It dispatches `joinFailed` on a channel error, but not on a
          timeout.
        - It dispatches `shown` when the row first appears and on
          `visibilitychange` to visible.
        - It ticks once a second. `now` is `performance.now()`, read in
          callbacks.
      - **The row.**
        - The label line is one line, truncated, `aria-live="polite"`,
          and fixed in height.
        - Three square slots sit in the tiles' own `grid-cols-3`, with
          the "Now" badge, "Off the TV" and "Not available".
        - Accessible names follow §4f.

      **Verify:** T7.4's rows pass for:
      - the private join, and desktop not joining;
      - the fill, the oldest slot replaced, and the other two images
        unchanged;
      - the row's and the first six tiles' boxes identical across
        waiting, showing, a new report, not reporting, and nothing on
        the TV;
      - off and not available;
      - not reporting after 12 s and after 25 s;
      - two screens;
      - 44 × 44 slots.
- [x] T7.6 **The tap** (§4g; P6).
      - On `pointerdown`, record the slot, its photo id, its `since`
        and the time.
      - On `click`, act on `tapTarget(...)`'s id. Only if that row is
        still approved and in the slideshow, and not busy, call
        `takeOff` (the existing guarded `removeFromSlideshow`).
        *Amended 2026-12-07:* the `pointerdown` record also holds the
        slot's row, so the click can act on the recorded photo after its
        slot has changed. Skip the write if that photo sits in a slot
        marked off, or its id is busy. The guarded write's expected
        status refuses one someone else has taken off.
      - A keyboard activation uses the slot and the click time.
      - The slot shows busy while its write is in flight, then "Off the
        TV", or live again with the existing notice if the write
        failed.

      **Verify:** T7.4's rows pass for:
      - a tap 1 s after a slot filled sends one guarded PATCH, and both
        that slot and the same photo's tile read "Off the TV";
      - a tap about 300 ms after a slot changed sends nothing.

      The whole `test:layout` suite is green.

*Verification record, 2026-12-07 (implementer), Phase 7 (T7.1-T7.6).*
- **T7.1.** The three skeletons throw "not implemented"; their test
  files hold every §7d case (71 new cases, plus `nowShowing.test.ts`'s
  and `nowOnTv.test.ts`'s constants cases). `npm test`: **69 failed,
  666 passed**. Every failure reads "not implemented". The 666 are the
  664 before plus the two constants cases. Committed red.
- **T7.2.** `nowShowing.ts` and `photosById.ts`: their cases pass. Lint
  clean.
- **T7.3.** `nowOnTv.ts`: all 45 cases pass, including the `toBe`
  identity checks. `npm test` **735 passed, 0 failed**. Lint clean.
- **T7.4.** `test/layout/nowrow.spec.ts`, 13 rows (10 on the phone
  projects, 1 channel row on all, 1 desktop row), written before any
  UI. Against the code as it was: **36 failed** (every phone row, on
  three phone projects), and the two desktop rows passed as baselines
  (no join, no row), on both desktop projects. The new scenario
  `tvnow` is `busy` with UUID ids on the TV's photos (see "Spec gaps"
  below).
- **T7.5-T7.6.** `useNowOnTv.ts`, `NowOnTv.tsx`, and the wiring in
  `PhotoManager.tsx` (`patchNow` in `reconcileAfterPatch`, `refreshTv`,
  `loadMoreSlideshow` and `topUpSlideshow`; `goneNow` in
  `reconcileAfterDelete`; both in the callbacks' dependency arrays;
  `data-testid="tv-list"` on the list's grid). T7.4's rows: **40
  passed, 25 skipped** (the skips are the phone rows on the two desktop
  projects, and the desktop rows on the phones). Mutation: with
  `NOW_SETTLE_MS = 0` the "about 300 ms" row fails; restored. The whole
  `test:layout` suite: **1154 passed, 606 skipped, 0 failed**, the
  `guard.spec.ts` crosses being the expected-fail rows. Lint clean.
- **Not seen in a browser by a person.** The rows drive a real
  browser against fixtures; nobody has looked at the row on a phone.
  That is T9.4's job.
- **Spec gaps found, resolved without a design change:**
  1. `parseReport` accepts UUIDs only (§4j), but every fixture photo's
     id is `p01040` style. T7.4 says to use the existing scenarios.
     Added the `tvnow` scenario (the `busy` scenario with UUID ids on
     its TV photos) and `fixtureUuid()`, rather than loosen the parser
     or renumber every fixture.
  2. §7d wants "the same report twice returning the same state
     object", but a heartbeat is the same report again and must move
     the screen's last-heard time, or the screen would go stale at 25
     s. The reducer returns the same object only for the same report at
     the same `now`; a later repeat keeps every slot object and the
     `slots` array unchanged (tested with `toBe`).
  3. The reducer's, state's and action creators' names beyond §4j's box
     (`nowReducer`, `initialNowState`) are the implementer's.

## Phase 8 — The TV: the reporter (US-57; design §4c, §4i)

Starts after Feature 011's T2.2, or on Mon 2027-01-11 on today's
component if Feature 011 is not merged by then (§4i).
*Updated 2026-12-07:* Feature 011 has been live since 12-05, so this
phase waits for nothing. It builds on today's `Slideshow.tsx`: the
rotation, Feature 014's refresh runner, the live interval and the
event-update counter. Leave all of them alone (design §4c).

- [x] T8.1 **The slideshow fixture, and the fake's count route.**
      - If Feature 011's T5.1 has not created
        `src/app/fixtures/slideshow/page.fixture.tsx` yet, create it
        here, as Feature 011 T5.1 describes, with a `?report=1` switch.
        If it exists, add the switch.
      - The fake answers `POST /rest/v1/rpc/event_photo_count` from the
        scenario's rows.

      **Verify:** the fixture renders the first photo at desktop-1280.
      A normal build lists no `/fixtures` route. Every existing row
      stays green.
      *Updated 2026-12-07:* the fixture page and the route both exist
      (Feature 011 T5.1). This task is the `?report=1` switch only,
      which passes `report` straight to `Slideshow`. **Verify:** Feature
      011's six rows in `slideshow.spec.ts` and Feature 014's in
      `slideshow-refresh.spec.ts` stay green.
- [x] T8.2 **The TV's rows, written red** (§7e, "The TV"), in
      `test/layout/tv.spec.ts`, driven by `page.clock`. Run them against
      today's code and record which fail. Expected: every row with
      `report` on. The `report`-off and join-refused rows pass already,
      as baselines.
      *Amended 2026-12-07:* add design §7e's 2026-12-07 TV rows: hidden
      then visible (P16); an advance, a cut and a refresh that changes
      nothing; a new display time pushed over the `events` row. Pause
      the clock once the image is up and the channels are joined, as
      Feature 011 T5.1's rows do; `hydrated` does not work on this page.
- [x] T8.3 **The reporter in `Slideshow.tsx`** (§4c, §4j).
      - **The prop.** `report: boolean`, false by default.
      - **The channel.** When `report` is true, one effect opens
        `nowTopic(eventId)` privately and makes the `screen` id with
        `crypto.randomUUID()` inside that effect.
      - **When it sends.**
        - Only while the channel is `SUBSCRIBED`.
        - The current report at once on every (re)join.
        - Whenever the id on screen changes, keeping history with
          `pushShown`.
        - From a second timer, whenever `heartbeatDue` says so.
      - **Failures.** Every send is wrapped, and a failure is ignored.
      - **Untouched:** the rotation, the interval, the poll, the event
        channel and the QR.

      **Verify:**
      - T8.2's rows pass;
      - lint (React Compiler rules) and build pass;
      - in the diff, the existing interval effect and channels are
        unchanged, and no `send` runs outside the `SUBSCRIBED` check.

      Record each.
      *Amended 2026-12-07* (design §4c, §4j's box):
      - **The id on screen** is `rotation.currentId`.
      - **One `send` helper** does nothing unless the channel is joined
        **and** the page is visible (P16). A `visibilitychange` listener
        of the reporter's own sends at once on return to visible.
      - **`await supabase.realtime.setAuth()`** runs before
        `subscribe()`.
      - **No existing effect changes**, including its dependency array.
        Adding `rotation` to the advance effect is Feature 011 T5.1 row
        6's breakage. The refresh runner's own visibility listener
        stays as it is.
      - **Verify also:** Feature 011's and Feature 014's slideshow rows
        stay green.
- [x] T8.4 **The slideshow page's owner check** (§4c; P9).
      - `src/app/e/[slug]/slideshow/page.tsx` calls `getUser()` and
        passes `report={user?.id === event.organizer_id}`.
      - An error counts as false.
      - A guest's request, which has no session, makes no extra network
        call.
      - *Added 2026-12-07:* the call joins the page's existing
        `Promise.all` with `fetchSlideshowAll` and `event_photo_count`
        (Feature 014 §3), so it adds no round trip.

      **Verify:** lint and build. The fixture cannot reach this, because
      it reads a real session on the server. The cold reviewer checks it
      (T9.2), and T9.4 step 1 exercises it.

*Verification record, 2026-12-07 (implementer), Phase 8 (T8.1-T8.4).*
- **T8.1.** `?report=1` on the slideshow fixture page passes `report` to
  `Slideshow` (the page and the fake's count route already existed).
  The normal build lists no `/fixtures` route (0 matches). Feature
  011's six rows and Feature 014's in the slideshow specs stayed green
  (whole suite below).
- **T8.2.** `test/layout/tv.spec.ts`, 8 rows on `desktop-1280`, written
  first, against a `Slideshow` that had the `report` prop but did
  nothing with it. **6 failed, 2 passed.** The two passes are the
  baselines: `report` off, and a join that is never answered. The "join
  refused" row also failed, because it asserts the refused join was
  made, which only a reporter makes; it cannot tell a refusal from no
  reporter otherwise.
- **T8.3.** The reporter is four new effects and a `sendReport`
  callback in `Slideshow.tsx`, plus the `report` prop (default false).
  The channel is private, `await supabase.realtime.setAuth()` runs
  before `subscribe()`, and `screen` comes from `crypto.randomUUID()`
  inside the effect. All 8 rows pass. Mutation: with the joined and
  visible checks removed from `sendReport`, 3 rows fail ("join
  refused", "never answered", "hidden"); restored. Lint clean, build
  clean. In the diff, the only existing line removed from
  `Slideshow.tsx` is the `react` import line, which gained
  `useCallback`; no existing effect, dependency array or channel
  changed, and the only `channel.send` is inside `sendReport`, behind
  the joined and visible checks. Feature 011's and 014's slideshow rows
  stayed green.
  - The heartbeat timer checks once a second (§4c does not give a
    granularity), so a report comes between 10 and 11 seconds after the
    last. The row asserts none at 8 s and one by 12 s.
- **T8.4.** `src/app/e/[slug]/slideshow/page.tsx`: `getUser()` is in the
  existing `Promise.all`; an error counts as false; `report={user?.id
  === event.organizer_id}`. Lint and build clean. **Not exercised**:
  the fixture cannot reach it. For T9.2 and T9.4 step 1.

*Record, 2026-12-07 (implementer), T9.1 and T9.3.*
- **T9.1, everything green, on a quiet machine:**
  - `npm run lint`: clean.
  - `npm run build`: clean; no `/fixtures` route.
  - `npm test`: **735 passed** (36 files), 0 failed. Was 664.
  - `npm run test:db`: **124 passed**, 0 failed. Was 118; six new
    `T6.2` cases. Every migration applies twice.
  - `npx playwright test --trace off` (all five projects):
    **1162 passed, 638 skipped, 0 failed**. The `guard.spec.ts` rows
    that print a cross are the expected-fail ones. Was 1103 and 572.
- **T9.3.** `test/live/tv-now-negative.mjs`. It does §7g step 4's (a)
  and (b), and also (c) (added 2026-12-03): it keeps the public channel
  open for `--listen` seconds (default 30) and counts what it hears,
  which reads no data. It takes the URL, the key, the event id and a
  photo id on the command line; the header says it touches production
  on purpose. **It has never been run against anything.** Checked with
  `node --check`, and its usage message with no arguments (exit 2,
  before any connection).

## Phase 9 — Merge B: verify, review, ship, the live check

- [x] T9.1 **Everything green**, as T5.1, with the new `test:db` cases.
      Record the counts.
- [x] T9.1a **Planner rulings on the build's open questions
      (2026-12-07).** None changes the design.
      1. **Fixture ids and `parseReport`.** The parser stays UUID-only
         (§4j). A `tvnow` scenario with UUID ids on its TV photos, plus
         `fixtureUuid()`, is the right way to drive the rows. Loosening
         the parser or renumbering every fixture would be wrong.
      2. **"The same report twice returns the same state object"**
         (§7d) is amended there: this holds only at the same `now`. A
         heartbeat is the same report at a later `now`. It must refresh
         last-heard and keep the same `slots` array and slot objects.
      3. **Names.** `nowReducer` and `initialNowState` stand. §4j did not
         name them.
      4. **Heartbeat granularity.** A one-second check, so 10-11 s, is
         amended into §4c. The row's "none at 8 s, one by 12 s" is the
         right test of it.
      5. **The negative-check script's step (c).** It is required by
         design §7g step 4 (c). T9.3 is amended to say so.
- [x] T9.2 **Cold review** of Merge B's diff against US-56, US-57 and
      US-59's last two bullets, and design §4 and §7f-§7g, briefed as
      T5.2. Ask it specifically to check three things:
      - the policies against §4b;
      - that no send can fall back to REST;
      - the owner check.

      The step-4 script (T9.3) is part of the diff. Record each round
      here.
      *Added 2026-12-07.* Also ask it to check:
      - that `setAuth()` runs before `subscribe()` on the phone and on
        the TV, which the fake cannot see;
      - P16, that a hidden TV sends nothing;
      - P17, that a slot never turns from off to live;
      - that no existing `Slideshow.tsx` effect, dependency array or
        channel changed.
      *Round 1, 2026-12-07, at `c37a802`: **Go, with one condition**:
      finding 1 fixed before T9.4 step 4, and cheapest before the push.*
      - **The policies (item 1):** they match §4b. Six mutations each
        turned the expected §7f case red.
      - **REST fallback (item 2):** none. With the joined check removed,
        two rows went red, and the fake recorded the REST broadcast.
      - **The owner check (item 3), `setAuth()` before `subscribe()`
        (item 4):** correct, by reading.
      - **P16 and P17 (items 5 and 6):** pinned by mutation.
      - **`Slideshow.tsx` (item 7):** no existing effect changed.
      - **The migration (item 8):** sound.
      - **The script (item 9):** within scope, but see finding 1.
      - **The counts** match T9.1.
      - **Flakes:** `nowrow` and `tv` passed 384 of 384.
      - **The findings** are T9.2a.
- [x] T9.2a **Round-1 findings (planner role, 2026-12-07).** Build them,
      then send the delta to the same reviewer for a round 2. Push to
      `main` only after a Go.
      1. **The negative-check script must not pass without reaching the
         provider** (`test/live/tv-now-negative.mjs`).
         - **The fault:**
           - Today any join status other than `SUBSCRIBED` counts as
             "refused", including `TIMED_OUT`, `CLOSED` and the script's
             own `NO_ANSWER`.
           - (c) is skipped silently when the public join fails, and
             the script still exits 0 and prints "as required".
           - So a machine whose network does not carry the realtime
             WebSocket would "pass" the one check the now row's safety
             rests on.
         - **The rule now:**
           - **Join the public channel first.** If it does not reach
             `SUBSCRIBED` within the timeout, print **INCONCLUSIVE**,
             with the status, and exit with a code other than 0 or 1.
             Nothing else runs.
           - **(a)** passes only on `CHANNEL_ERROR`. Print the server's
             reason. Any other non-`SUBSCRIBED` outcome is INCONCLUSIVE.
             `SUBSCRIBED` is a FAIL: exit 1.
           - **(c)** must run its whole listening window. Print how long
             it listened. A report received is a FAIL; a window cut
             short is INCONCLUSIVE.
           - **(b)** is sent only once (a) and (c) have passed, and the
             script then reminds the operator to check the phone.
           - **The last line** is exactly one of `RESULT: PASS (a) (c);
             now check (b) on the phone`, `RESULT: FAIL …` or
             `RESULT: INCONCLUSIVE …`. Exit 0 only for PASS.
         - **Tests first:** the script cannot reach the provider in
           tests, so factor its decision into a pure function
           (statuses and listen outcome in, verdict and exit code out).
           Unit-test that function with every status, written red
           first. The script must still never run automatically.
      2. **Rows for what no test pins.** Each must go red under the
         named mutation, recorded:
         - **(a) The tap acts on the photo recorded at pointerdown**
           (§4g). Change the slot between pointerdown and click.
           Mutation: `NowOnTv.tsx`'s `down ? down.row : s.row` to
           `s.row`. Also cover the `row.id !== id` guard: removing it
           must go red too.
         - **(b) A refused join shows "The TV isn't reporting" at once**
           (§4d, T7.5). Use the fake's `refuse(topic)`. Mutation: the
           `CHANNEL_ERROR` → `joinFailed` dispatch removed in
           `useNowOnTv.ts`.
         - **(c) Coming back into view forgets the screens and shows
           "Waiting for the TV…"** (US-56, §4d). Mutation: the `shown`
           dispatch removed from the hook's `visibilitychange` listener.
         - **(d) Fetch by id only while visible** (§4f), if the fake can
           count the by-id reads. If it can't, say so; don't extend the
           fake for it.
      3. **A reporter failure must not unmount the slideshow** (US-57).
         - **The fault:** `crypto.randomUUID()` in `Slideshow.tsx`'s
           reporter effect sits outside any `try`.
         - **The fix:** if it throws, the reporter does nothing (no
           channel, no reports), and the slideshow runs on.
         - **The row:** stub `crypto.randomUUID` to throw
           (`addInitScript`). The slideshow still shows and advances, and
           no `tv-now` join is made. It must be red before the fix.
      4. **Spec only (done here):** T6.3's commit-order line is reworded,
         and T9.4 gains the reload order.
      *Build record, 2026-12-07 (implementer), items 1-3. Item 4 was
      spec only. Ticked: everything below was run.*
      1. **Script verdict.** The decision is `negativeVerdict()` in
         `test/live/negativeVerdict.mjs` (exit codes: PASS 0, FAIL 1,
         INCONCLUSIVE 3; usage stays 2), unit-tested in
         `src/test/negativeVerdict.test.ts`. Red first: **14 failed, 1
         passed** against a throwing skeleton; then 15 of 15. The
         script joins the public channel first, then (a) (only
         `CHANNEL_ERROR` is a refusal, with the server's reason
         printed), then (c) for its whole window (the time listened is
         printed), and sends (b) only if both passed. Its last line is
         `RESULT: PASS (a) (c); now check (b) on the phone`, or
         `RESULT: FAIL ...` or `RESULT: INCONCLUSIVE ...`. Checked with
         `node --check` only; **never run**, and it never touches the
         live project.
      2. **Rows** (`nowrow.spec.ts`), each red under its mutation, on
         phone-390:
         - (a) tap acts on the pointerdown photo: `down ? down.row :
           s.row` to `s.row` goes red; with the `row.id !== id` guard
           also removed it goes red too (it patches the wrong photo).
           The guard removed on its own is **not** red: with the right
           row it can never fire, so it is only pinned together with
           the mutation.
         - (b) refused join: the `CHANNEL_ERROR` dispatch removed goes
           red.
         - (c) back in view: the `shown` dispatch removed goes red.
         - (d) by-id fetch only while visible: the fake records the
           by-id reads, so it can count them. Removing the visibility
           check goes red.
         All four are green on the real code.
      3. **randomUUID.** The row in `tv.spec.ts` (stubs
         `crypto.randomUUID` to throw) was **red before the fix** (the
         slideshow unmounted); the call is now in a `try` and the
         reporter does nothing if it throws. Green. No other line of
         `Slideshow.tsx` changed.
      - **Counts, quiet machine:** lint clean; build clean, no
        `/fixtures` route; `npm test` **750 passed** (37 files);
        `test:db` **124 passed**; Playwright **1175 passed, 650
        skipped, 0 failed** (the `guard.spec.ts` crosses are the
        expected-fail rows).
      *Round 2, 2026-12-07, delta `2412bcd..bfd7042`: **Go.***
      - All four new now-row rows and the new TV row went red under
        their mutations. The `row.id !== id` guard is pinned as a second
        line of defence, the only way it can matter.
      - **`Slideshow.tsx`:** the only change is the `try`.
      - **Flakes:** the five new rows passed 260 of 260, and `nowrow`
        plus `tv` 488 of 488.
      - **The counts** match T9.2a's record.
      - **The script** still has narrow paths to a meaningless PASS.
        They don't change what the push deploys; they are T9.2b, and
        must be closed before T9.4 step 4.
      - **Pushed** `bfd7042` to `main` on 2026-12-07. Design §9's box
        allows this: the now row must not stay live past the dry run's
        start without step 4 passing.
- [x] T9.2b **The negative-check script, round 2 (planner role,
      2026-12-07).** `test/live/` only, so no app code changes. Put the
      argument checks in the pure module beside `negativeVerdict()`, so
      they can be unit-tested, and write every case red first. Send the
      delta to the same reviewer for a round 3. T9.4 step 4 waits for
      its Go.
      1. **`--event` and `--photo` must be UUIDs;** anything else is a
         usage error (exit 2).
         - **Why:** the app's URLs show only the slug. Passing the slug
           would join a topic no TV uses, and the result would be a
           PASS that tested nothing.
         - T9.4 gives the organizer one read-only query that returns
           both ids.
      2. **(a)'s `CHANNEL_ERROR` counts as a refusal only if the public
         channel has stayed `SUBSCRIBED`** with no other status since it
         joined.
         - **Why:** realtime-js raises `CHANNEL_ERROR` itself when the
           socket drops, and a drop errors every channel.
         - Otherwise the result is INCONCLUSIVE. Print the reason either
           way.
         - Don't match the provider's wording, which can change.
      3. **Record every status of the public channel from its join to
         the end.**
         - Any status other than `SUBSCRIBED` during (c) makes the
           result INCONCLUSIVE.
         - **(b) is sent only while the channel is still joined,** so
           realtime-js can never fall back to REST. If it isn't joined,
           send nothing and report INCONCLUSIVE.
      4. **`--listen` below 30 is a usage error.** A shorter window
         can't cover the TV's heartbeat (10-11 s) with any margin.
      5. **Any thrown error** (a malformed `--url`, for example) is
         caught. The script prints `RESULT: INCONCLUSIVE (error: …)` and
         exits 3, never 1.

      **Verify:** the unit cases for every new path go red first, then
      green. `node --check` passes. The script is never run. The full
      `npm test` and lint are green.

      *Build record, 2026-12-07 (implementer).* Ticked: all verified.
      - **Red first:** the new cases against throwing `parseArgs` and
        `errorVerdict` skeletons and the round-1 verdict: **15 failed,
        16 passed** of 31. Green after: **31 of 31**.
      - **Items 1 and 4:** `parseArgs()` in
        `test/live/negativeVerdict.mjs` (slug, empty, short or
        suffixed ids refused; `--listen` under 30 or not a number
        refused; missing, dangling or stray arguments refused; exit 2).
      - **Items 2 and 3:** `negativeVerdict()` now takes `pubA` (the
        public channel's statuses from its join until (a) answered) and
        `pub` (every status through (c)). (a)'s `CHANNEL_ERROR` counts
        only if `pubA` is all `SUBSCRIBED`; any other status in `pub`
        makes it INCONCLUSIVE (a FAIL still outranks). The script
        records each status in the subscribe callback and recomputes
        the verdict just before (b), which is sent only on PASS, so
        never on a channel that is not joined. No provider wording is
        matched.
      - **Item 5:** `errorVerdict()`; the script's body is in a
        `try`, and any throw prints `RESULT: INCONCLUSIVE (error: …)`
        and exits 3.
      - `node --check` passes; lint clean; `npm test` **766 passed**
        (37 files; was 750). The script was **never run** and nothing
        touched the live project. No app code changed.
      *Round 3, 2026-12-07, delta `03b811a..536a559`: **No-go** for
      T9.4 step 4. It fails safe: no path prints a false PASS. But no
      path can pass at all.*
      - **The cause, a planning error (T9.2a item 1, carried into
        T9.2b):**
        - The script joins the public channel first, then calls
          `supabase.channel(topic, { config: { private: true } })` on
          the same client.
        - realtime-js 2.116's `channel()` returns the channel already
          open under that topic and ignores the options. So the
          private join is never sent, and (a) always ends
          `NO_ANSWER`.
        - `removeChannel` then removes the public channel, so (c)
          listens to nothing.
      - **Evidence:** the reviewer's loopback probe. The stand-in server
        received only the public join. The pure-verdict unit cases could
        not see this, because they never exercise the wiring.
      - **Also found:** an exception thrown from a library callback, or
        a promise rejection nobody handles, exits 1 (FAIL's code).
      - The verdict logic itself is sound, and its mutations went red.
      - **The fixes are T9.2c.**
- [x] T9.2c **The negative-check script, round 3 (planner role,
      2026-12-07).** `test/live/` and a new unit test only; no app code.
      Supersedes T9.2b item 2's "the public channel stayed
      `SUBSCRIBED`" as the test of a real refusal. Send the delta to
      the same reviewer for a round 4. T9.4 step 4 waits for its Go.
      1. **Two clients.**
         - Make the public channel on one client (P), and run (a) on a
           second client (A) made with its own `createClient`, so it
           has its own socket.
         - Order: P's public join, which must reach `SUBSCRIBED`; then
           (a) on A; then A's channel removed and A disconnected; then
           (c) and (b) on P.
         - **Self-check:** if A's channel object is P's channel, or A
           holds more than one channel, the result is INCONCLUSIVE.
      2. **What counts as a refusal.** A `CHANNEL_ERROR` on (a) counts
         only if all three hold:
         - **(i)** A's socket is still connected *at that moment*.
           Check `isConnected()`, or its 2.116 equivalent, inside the
           subscribe callback itself, not after an `await`.
         - **(ii)** No close or error of A's socket was seen during the
           wait. Use whatever public hook realtime-js 2.116 offers, and
           name it in the record. If none is public, (i) stands alone;
           say so.
         - **(iii)** P's public channel stayed `SUBSCRIBED` throughout
           (network sanity).

         Otherwise the result is INCONCLUSIVE. Print the reason either
         way. Don't match the provider's wording.
      3. **Process-level errors.** `uncaughtException` and
         `unhandledRejection` both print `RESULT: INCONCLUSIVE (error:
         …)` and exit 3, through `errorVerdict`.
      4. **A wiring test against a loopback stand-in.** This is the test
         the pure cases could not be.
         - **Where:** `src/test/negativeWiring.test.ts`, so Vitest picks
           it up. It runs the real script as a child process against a
           minimal Realtime stand-in on `127.0.0.1`: a WebSocket on
           `node:http`, as the reviewer's probe did. Add no dependency;
           if one seems needed, stop and report.
         - **What the stand-in records:** each join's topic, its
           `private` flag and which socket it came on; every broadcast;
           and every HTTP request, so a REST broadcast would show.
         - **The cases,** each written red first. At `536a559`, at least
           case 1 must fail.
           1. Private refused, public admitted, nothing broadcast:
              **PASS**, exit 0. The stand-in saw one private join and
              one public join, on **different sockets**. It saw (b)'s
              broadcast over the WebSocket, and no HTTP broadcast
              request.
           2. The private join admitted: **FAIL**, exit 1, and (b) not
              sent.
           3. A broadcast pushed on the public channel during (c):
              **FAIL**, and (b) not sent.
           4. A's socket closed by the stand-in while the private join
              is pending: **INCONCLUSIVE**, exit 3, and (b) not sent.
           5. The public join refused: **INCONCLUSIVE**; no private join
              was made.
           6. P's socket closed during (c): **INCONCLUSIVE**, (b) not
              sent, and no HTTP broadcast request.
         - **Loopback only.** To keep the test fast, `--listen` may go
           below 30 (down to 1) only when `--url`'s host is `127.0.0.1`
           or `localhost`. For any other host, `--url` must be `https:`
           and the floor stays 30. Add unit cases for both.
      5. **Ids:** `--event` equal to `--photo` is a usage error (exit 2),
         a cheap guard against swapping them.
      6. **The rule on running the script is amended:** it runs
         automatically **only** against the loopback stand-in, in this
         test. It is never run against anything else except by hand in
         T9.4.

      **Verify:**
      - the new unit and wiring cases go red first, then green;
      - with the two-client change reverted, case 1 goes red;
      - with check (i) or (ii) removed, case 4 goes red;
      - `node --check`, lint and `npm test` are green;
      - the full `npm test` time stays reasonable (say how long the
        wiring file takes).

      *Build record, 2026-12-07 (implementer).* Ticked: all verified.
      - **Red first:** the new unit and wiring cases against
        `536a559`'s script and verdict: **13 failed** (7 unit, all 6
        wiring). The wiring cases fail there at the usage check
        (`--listen 1` on a loopback URL was not allowed), so the
        two-client revert below is the real evidence for case 1.
        Green after: 47 of 47 in the two files.
      - **Two clients:** P is the public channel on its own client; A
        is a second `createClient` with its own socket, joined after
        P is `SUBSCRIBED`, then its channel removed and `disconnect()`
        called, then (c) and (b) on P. Self-check: `priv !== pub` and
        `A.getChannels().length === 1`.
      - **(i)** is `A.realtime.isConnected()` read inside the subscribe
        callback itself. It is feasible: realtime-js raises the
        channels' `CHANNEL_ERROR` from the socket's close handler
        before it reports the socket closed, so `isConnected()` is
        already false there.
      - **(ii)** uses the client's public `stateChangeCallbacks` getter
        (`realtime.stateChangeCallbacks.close` and `.error`, `[ref,
        fn]` pairs the socket calls on close and error). realtime-js
        2.116 has no `onClose` on `RealtimeClient` itself, only on its
        internal socket adapter, so this getter is the public hook.
      - **(iii)** is the existing `pubA` check.
      - **Process-level handlers:** `uncaughtException` and
        `unhandledRejection` go through `errorVerdict` (exit 3).
      - **Loopback and ids:** `parseArgs` allows `--listen` down to 1
        and `http:` only for `127.0.0.1` or `localhost`; any other
        host needs `https:` and the floor of 30; `--event` equal to
        `--photo` is exit 2. Unit cases for each.
      - **Wiring test** `src/test/negativeWiring.test.ts`: the six
        cases, against a stand-in on `node:http`, no dependency; it
        records joins (topic, private, socket), broadcasts and HTTP
        requests. The script runs only against it.
      - **Named reverts:**
        - Two-client change reverted (`A = P`): **case 1 red** (cases
          2 and 3 red too; they time out because the private join is
          never sent).
        - Check (i) alone removed: case 4 stays green, because (ii)
          still catches the closed socket. (ii) alone removed: the
          same, (i) catches it. **Both** removed: **case 4 red.** Each
          is pinned on its own by a unit case that goes red when that
          check alone is removed.
      - `node --check`, lint clean; `npm test` **782 passed** (38
        files; was 766). The wiring file takes **about 7 s** (six
        child processes, ~1.4 s each); the whole `npm test` 7.2 s.
        The script was never run against anything but the stand-in; no
        app code changed.
      *Round 4, 2026-12-07, delta `ff416b9..0b88434`: **Go.** T9.4 step
      4 may run with the script at `0b88434`.*
      - **(a) reaches the provider on its own socket.** Wiring case 1
        sees a private join and a public join on different sockets.
        Sharing one client turns cases 1-3 red.
      - **A dropped socket cannot pass for a refusal, in any order of
        events.** phoenix errors the channels and runs the close
        callbacks in one task, after the socket already reads closed.
        A heartbeat timeout cannot happen inside (a)'s 15 s.
        - (i) and (ii) each have their own unit case.
        - In the script they are pinned together, which is the most
          any stand-in can pin.
      - **The loopback shortcut cannot apply to a non-loopback host.**
        The script checks the same WHATWG host that supabase-js
        connects to. `localhost.evil.com`, `127.0.0.1.nip.io` and a
        userinfo trick are all refused.
      - **Robustness:** the wiring file passed 40 of 40 runs.
      - **Counts:** lint clean, `npm test` 782 passed.
      - **Residuals** are T9.2d. None blocks.
- [x] T9.2d **Round-4 residuals (planner role, 2026-12-07).** Test and
      comments only.
      1. **Pin the process-level handlers.** Add a seventh wiring case:
         the stand-in sends a frame that isn't JSON on the public
         socket. The script must end `RESULT: INCONCLUSIVE (error: …)`
         and exit 3. It must go red with the handlers removed.
      2. **Header nits in `tv-now-negative.mjs`:**
         - the `--listen` floor is 30, or 1 on loopback only;
         - list the real order (P's public join, (a) on a second
           client A, then (c), then (b));
         - mention the second client.
      3. **Recorded, no code:** step 4 carries weight only after step 1
         has passed in the same sitting, with the TV running and the
         event's own id. T9.4's order already does this.

      *Build record, 2026-12-07 (implementer).* Ticked: verified.
      - **Item 1.** Case 7 in `negativeWiring.test.ts`: the stand-in
        writes a non-JSON text frame on the public socket 300 ms after
        the private join. **Red** with both `process.on` handlers
        removed: 6 passed, 1 failed (the script died with Node's own
        crash output, exit 1, not a RESULT line). **Green** with them
        restored: 7 of 7.
      - **Item 2.** The header now states the `--listen` floor (30, or
        1 on `127.0.0.1` and `localhost` only, with https required
        elsewhere), the real order (P's public join, (a) on a second
        client A, then (c), then (b)) and why A is a second client.
      - `node --check` passes; lint clean; `npm test` **783 passed**
        (38 files). The script ran only against the stand-in. No app
        code changed.
- [x] T9.2e **The Production build fails on a test file's types
      (planner role, 2026-12-07).**
      - **What happened:** pushing `749ed7b` to `main` (round 4's Go)
        failed on Vercel: deployment `8358556499`, `failure`. Production
        kept serving `bfd7042`, and no migration was involved.
      - **The cause:** `next build` type-checks every `**/*.ts` in
        `tsconfig.json`, tests under `src/test/` included.
        `src/test/negativeVerdict.test.ts:139` (`!r.ok && r.error`),
        from `536a559` (T9.2b), fails TS2339. `parseArgs` in the `.mjs`
        infers `ok: boolean`, so the union does not narrow. Vitest does
        not type-check, so `npm test` stayed green.
      - **A process gap:** from T9.2b onwards, the build and the reviews
        skipped `npm run build` because "no app code changed". The
        planner's briefs said so. **The rule from now on:** any change
        under `src/` runs `npm run build`, tests included.
      - **The fix:**
        - make line 139 type-check without weakening the assertion;
        - or give `parseArgs` a JSDoc return type with literal `ok`, so
          the union narrows.

        Then:
        - run `npm run build` (no `/fixtures` route), lint and `npm
          test`;
        - run `npx tsc --noEmit -p .` if it is quicker to confirm;
        - push to `main` only after a review, and confirm Production
          reaches `success`.

      *Build record, 2026-12-07 (implementer). Box left unticked: the
      review and the Production push are the planner's.*
      - **Before:** `npm run build` at `83592e0`: "Running
        TypeScript ..." then `src/test/negativeVerdict.test.ts(139,23):
        error TS2339: Property 'error' does not exist on type '{ ok:
        boolean; error: any; } | { ok: boolean; value: ... }'`, "Failed
        to type check". `npx tsc --noEmit` reports the same single
        error.
      - **The fix, the root cause:** JSDoc types in
        `test/live/negativeVerdict.mjs`: `parseArgs` returns
        `ParsedArgs` (`{ ok: true, value } | { ok: false, error }`),
        and `negativeVerdict`, `errorVerdict` and the internal
        `result` return `Verdict` (the same pattern, with `verdict`
        a literal union). No assertion changed.
      - **Checked for siblings:** `npx tsc --noEmit` is now clean over
        the whole project, which covers all of `src/test/` and both
        `test/live` modules the tests import.
      - **After:** `npm run build`: compiled, "Finished TypeScript",
        no `/fixtures` route. Lint clean; `node --check` passes;
        `npm test` **783 passed** (38 files). No app code changed; the
        script was not run.
      *Round 5, 2026-12-07 (T9.2d and T9.2e, `749ed7b..cbe18a2`):
      **Go**.*
      - **The build passes its TypeScript step.** At `749ed7b`,
        `npx tsc` reproduces the TS2339.
      - **No assertion changed.** The JSDoc types are true of the
        runtime values; `checkJs` is off, so they are trusted
        declarations, not casts.
      - **Case 7 pins the `uncaughtException` handler.** No stand-in
        can make a library promise reject unhandled, so
        `unhandledRejection` has no case. That is minor.
      - **Pushed** `cbe18a2` to `main`. Production deployment
        `8359296237` reached `success`: the site returns 200 and
        `/fixtures/manage` returns 404. No migration.
      - **The process fix:** `.claude/agents/implementer.md` and
        `reviewer.md` now say to run the build whenever any `.ts`
        changes, even if a brief omits it.
- [x] T9.3 **The negative-check script** for §7g step 4, added to the
      diff before T9.2: `test/live/tv-now-negative.mjs`.
      - It runs only by hand, with the site's public Supabase URL, its
        public key and an event id given on the command line.
      - It does three things, from a machine where nobody is signed in:
        (a) a private join of `tv-now:<id>`, which must be refused;
        (b) a public join of the same name that sends one `showing`
        report naming a photo id the caller passes; and (c) a public
        join that only listens, for 30 s by default, as design §7g
        step 4 (c) has required since 2026-12-03. *(c) added to this
        task 2026-12-07; the task had omitted it.*
      - It reads nothing else and writes nothing else.
      - Its header says it touches production on purpose (§7g). Nothing
        runs it automatically.
- [x] T9.4 **Deploy, then the owner's five-minute check** (P14; design
      §7g).
      - Push to `main`. Confirm a Production deployment reached a
        terminal state.
      - Confirm the migration applied **by its effect**. The organizer
        runs `select policyname, cmd, roles from pg_policies where
        schemaname = 'realtime' and tablename = 'messages';` and
        expects the two `tv-now` policies.
      - Then run §7g's steps 1-4, **in the same sitting as Feature
        011's T4.3**, on an event with at least 25 photos in the
        slideshow, at 5 seconds a photo. The TV is opened with "Open TV
        view" in the owner's signed-in browser, and the owner's phone
        is on the event page. Step 4 uses T9.3's script.

      Record the devices, the browsers and each step's result.
      - **If step 4 fails, the now row is unsafe.** Revert Merge B's
        phone half, tell the organizer, and return to the planner.
      - Any other failure goes back to the spec, not to a quiet fix.

      Then tick Feature 008's C25.
      Target: live by **2027-01-15**, before the staff weekend.
      *Amended 2026-12-07* (design §7g's box):
      - **Its own sitting, about ten minutes.** Feature 011's T4.3 ran
        alone on 12-06, so "in the same sitting" no longer applies.
      - **Reload every tab first**, the TV's and the phone's: **the TV
        first, then the phone.** A phone left open keeps following the
        old screen's last report for up to 25 s ("1 of 2 screens"), as
        P8 designs. The phone's reload forgets the old screen.
        *(T9.2a, 2026-12-07.)*
      - Steps 1-4 as above, plus step 1's additions: the row fills from
        the left with "Now" on the right, then "Now" moves right and
        wraps; the list reads in the TV's order.
      - **Step 5:** put the TV's browser on another tab for 30 seconds.
        The phone says the TV isn't reporting. Back on the TV's tab, the
        row returns within a few seconds.
      - **The migration, confirmed by its effect, 2026-12-07** (the
        organizer's CSV, checklist T1): `realtime.messages` has exactly
        two policies, `tv-now: members receive` (SELECT,
        `{authenticated}`) and `tv-now: the owner sends` (INSERT,
        `{authenticated}`). Deployed with `bfd7042`.
      - **The live check, 2026-12-10, about 17:28-17:41 UTC: all
        passed. T9.4 is ticked.**
        - **Where:** the organizer's MacBook with Chrome (the TV,
          signed in, opened with Open TV view) and their phone, on
          Manage. The event was "Live Review Test 2" (`337e2d6d…`). Live
          app code `cbe18a2`. Reloaded TV first, then phone.
        - **The steps:**
          - **T1:** the migration, confirmed by its effect (above).
          - **T2:** the now row appears and shows "Now" with the photos
            before it (§7g step 1).
          - **T3:** "Now" moves right and wraps, matching the TV.
          - **T4:** tapping "Now" takes it off the TV at once; the slot
            reads "Off the TV" (step 2, below).
          - **T5:** closing the TV's tab: "The TV isn't reporting"
            within about 25 s (step 3).
          - **T6:** reopening with Open TV view brings the row back.
          - **T7:** the TV's tab hidden for 30 s: "isn't reporting",
            then recovery on return (step 5, P16).
          - **T8:** step 4, the negative check (below).
        - **Step 4,** run by Claude from the build container at
          17:39:30-17:40:07 UTC. The script was
          `test/live/tv-now-negative.mjs` at `2792672`, the same code as
          the round-4 and round-5 Go. The public URL and the anon key
          came from the site's JS bundle (role `anon` checked).
          - The public join was `SUBSCRIBED`.
          - **(a)** The private join, on its own client, gave
            `CHANNEL_ERROR` "Unauthorized: You do not have permissions
            to read from this Channel topic". The socket was connected,
            no close was seen, and it was a separate channel.
          - **(c)** It listened 30,009 ms and received 0 reports; the
            public channel stayed `SUBSCRIBED`.
          - **(b)** It sent one report naming `32cc7599…` at about
            17:40:06. The organizer watched the phone: **nothing
            changed**.
          - `RESULT: PASS (a) (c)`, exit 0.
        - **The container's network carried the realtime socket.**
          §7g's open question is answered: yes.
      - **Checklist T4 (step 2), 2026-12-10: pass** (organizer). They
        tapped the slot marked "Now", and it left the TV at once. They
        put it back from the laptop. The phone's Library reads "Open
        on a computer for the full library", as designed: Feature 010
        US-46 accepts that a photo taken off from a phone can be put
        back only from a computer. The step had bundled the clean-up
        into its action; the checklist skill now keeps clean-up on its
        own line.
      - **Who runs step 4's script, decided 2026-12-07:** the
        organizer chose "Claude runs it", from the build container,
        against the live site. This is a deliberate, one-off exception
        to "agents never connect to the live Supabase project", and
        covers this script's step 4 run only. If the container's network
        cannot carry the realtime socket, the script reports
        INCONCLUSIVE, and the run moves to the organizer's laptop.
      - Step 4's script runs while the organizer watches the phone. It
        waits for T9.2b's round-3 Go. It takes the event's **id**, not
        its slug, and a photo's id. One read-only query gives both:
        `select e.id as event_id, p.id as photo_id from events e join
        photos p on p.event_id = e.id where e.slug = '<slug>' and
        p.status = 'approved' and p.in_slideshow order by p.created_at
        desc limit 1;` *(T9.2b, 2026-12-07.)*
      - Recommended by Fri 12-18 (design §9's box).
- [x] T9.5 **Hand to the dry run** (Feature 008 §12c, D4 and D6; T6.8).
      Message the coordinator with three requests:
      - open the TV with "Open TV view" from the owner's signed-in
        browser;
      - have approvers note whether the phone's "On the TV now" row
        showed the photo someone pointed at, and any "The TV isn't
        reporting";
      - note whether the laptop's Needs review ever showed "Nothing
        waiting on you." while photos were waiting.
      *Done 2026-12-11:* folded into the draft run book (008 runbook.md §4-§7) and staff hand-out (T6.8); the hand-off message is no longer a separate step.

      If T0.1 declined P14, the message also says that §7g's steps 1-4
      run there before staff use the row. A message, not code.
      *Added 2026-12-07:* two more requests:
      - keep the TV's tab the one showing in its window, never a
        background tab or minimised, because a hidden TV does not
        report (P16);
      - have approvers say whether finding a newly approved photo at
        the **bottom** of the list cost them time (design §4k). If it
        did, the order is one line to reverse, and that goes to the
        planner.

## Records

- [x] **Amendments, made while writing this feature** (design §10),
      listed so they can be checked rather than as work outstanding:
      - Feature 004: requirements US-12, US-15 and US-16; design §1, §3
        and §6.
      - Feature 008: design §4, §5b, §12c (D4, D6 and "if something is
        not ready"), §15e, §15f and §15g; tasks T6.4 and the build-items
        list.
      - Feature 009: design §8; tasks Phase 1 notes, T1.3, T1.6, T1.7,
        T1.9, T1.13 and T5.3.
      - Feature 010: requirements US-46 and "Out of scope"; design §4b,
        §4c, §5, §6, §9 and §11; tasks T5.5 and "Handed on".
      - Feature 011: requirements "Out of scope"; design §8b, §9c and
        §13; tasks schedule, T4.3 and T5.1.
      - `specs/PROJECT.md`: Stack, Access control, Realtime, Organizer
        screens on phones, and Automated checks.
- [x] **Corrections to this feature's own draft**, made 2026-12-03 when
      this file was written, and marked in place:
      - design §2b, §2c and §2f: the bar's loading and failed states had
        no source, a successful load did not clear the outcome, and an
        all-dropped page was undefined;
      - §4b gained item 6, and the live reads moved to T0.3;
      - §4d now defines `shown`, `joinFailed` and why there is no poll;
      - §4g and §4j: the pointerdown record carries `since`;
      - §8 P14's alternative, and §9's "never cut", no longer require a
        check before the deploy it checks;
      - §9 puts Merge B's cost to the organizer at T0.1 (§8 question 7),
        and no longer dates Feature 009 Phases 1-2 "live by 12-01";
      - §4h and the constitution note rest on the Free plan's verified
        2 million messages, not an unverified Pro figure;
      - requirements US-56's waiting criterion covers a return to view,
        and its cross-reference is §4d.
- [x] **Amendments and corrections, 2026-12-07** (planner role; spec
      only, no code). The organizer's list-order decision, and Merge B
      reconciled with everything shipped since 12-03:
      - **In this feature:**
        - requirements: decision 3; US-56 (row fill order, the list's
          order, the off latch); US-57 (a hidden TV);
        - design: §4k (new: the list, P15) and §4l (new: what changed);
          corrections in §1, §2a, §2g, §4c, §4d, §4e, §4f, §4g, §4i,
          §4j, §7d, §7e, §7g, §8 (P15-P17), §9 (re-estimate) and §10;
        - tasks: the schedule, the shared files, Phase 5R (new), T5.4b,
          and Phases 6-9.
      - **Elsewhere**, each dated in place (design §10's 12-07 table):
        Feature 004 US-15; Feature 008 design §12c, §15e and §15g, and
        tasks C25; Feature 009 design §5's note; Feature 010 US-46,
        design §4c, §6 and §8; Feature 011 design §8b and §9c, and tasks
        T4.8; `PROJECT.md`, Realtime.

## Handed on, not done here

- **Cards closing up in the grid** when a photo in the middle is decided
  elsewhere (design §11). Raise it with the organizer after the dry
  run.
- **Keyset paging for Slideshow and Library** (Feature 009 T1.13; P12).
  Feature 008 K4's spec must either move those sections to keyset
  paging or record why not (design §6).
- **Faster removal on signed-out screens** (Feature 011 §13), and a
  **record of what was on the TV** (ruled out, US-57).
- **Capacity.** At 1.4 lane-weeks, C25 puts the January plan 1.7-1.9
  lane-weeks over (Feature 008 §15g, amended). It is for the 01-08
  checkpoint, with this feature's question: if the build is behind, is
  the now row worth more than select-all (K4)?
  *Withdrawn 2026-12-07* (design §9's box). Merge A took about 1.5
  lane-days against 4.0, and Merge B is re-estimated at about 2. K4's
  Phase A, K5 and K6 are live, so the row displaces nothing in January.
