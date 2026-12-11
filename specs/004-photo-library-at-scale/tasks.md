# Tasks: Photo Library At Scale

Each task is checked off `[x]` only once actually implemented (and,
where applicable, verified) — per `specs/CONSTITUTION.md`.

## Phase 1 — Paginated queries (US-12, US-15)

- [x] T1.1 Needs Review: paginated query (oldest-first, `range`,
      `count: "exact"`), "Load more" footer with accurate
      "Showing X of Y" (design §1).
- [x] T1.2 Slideshow: paginated query (`status=approved`,
      `in_slideshow=true`, oldest-first to match TV playback order),
      same "Load more" pattern (design §1).
- [x] T1.3 Library: paginated query with status filter, in-slideshow
      filter, uploader-name search, sort, same "Load more" pattern
      (design §1).
- [x] T1.4 Revise the realtime handler and 30s poll fallback per design
      §3 — patch/remove already-loaded rows live across all three
      sections, don't auto-append new inserts or cross-section matches
      into a loaded page (bump counts only), poll only refreshes counts.

## Phase 2 — Search, filter, sort UI (US-13)

- [x] T2.1 Library toolbar: search input, status filter, in-slideshow
      filter, sort control — each change resets to page 1.
- [x] T2.2 Lazy-load grid images (`loading="lazy"`) per design §5's
      free mitigation.

## Phase 3 — Bulk actions (US-13, US-15)

- [x] T3.1 Selection state (per section) + checkbox affordance on each
      card — visible by default in Needs Review and Slideshow, behind a
      "Select" toggle in Library (design §2).
- [x] T3.2 Bulk action bar: Approve/Reject selected (Needs Review);
      Remove from slideshow selected (Slideshow); Add/Remove-from-slideshow
      selected, Delete selected (Library) — single batched request per
      action (design §2).

## Phase 4 — Review one at a time (US-14)

- [x] T4.1 Focused single-photo review view: Approve/Reject/Skip,
      auto-advance, "N of TOTAL" progress pinned to a session snapshot
      (not live), completion state at session end, exit to grid at any
      point (design §4).

## Phase 5b — Mobile breakpoint (US-16)

- [x] T5b.1 Phone-width layout for Manage Event (same component, one
      breakpoint) — dismissible "bigger screen" banner; Needs Review with
      inline Approve/Reject plus a prominent "Review one at a time"
      entry; Slideshow with per-photo remove; Library as a read-only
      recent-photos summary with no search/filter/bulk UI (design §6).
      **Superseded in part by Feature 010** (design §6's amendment
      box): the phone order, Needs Review's inline cards, the
      slideshow's order and the banner are re-specified there and built
      by Feature 010's tasks. This box stays ticked for what it built.

## Phase 5 — Verify

- [x] T5.1 Build/lint clean.
- [ ] T5.2 Live end-to-end check against the real Supabase project with
      a meaningfully sized synthetic photo set (dozens at minimum,
      enough to exercise pagination and "Load more" — hundreds if
      practical), covering: paginated load, search/filter/sort, a bulk
      action, and one-at-a-time review. Guest-facing screens (landing,
      guest upload, slideshow) verified live in-browser against
      production data; the organizer screens (Manage Event, Review one
      at a time) still need an authenticated in-browser pass — no login
      session was available in the sandbox that implemented this.
      *Re-scoped 2026-12-11:* paging, filters, bulk actions and
      co-approver review have since been shown live by later checks.
      What is left (name search, sort, the owner's one-at-a-time review)
      is Feature 008 T1.6, as amended.
- [ ] T5.3 Redeploy to production.
      *Stale, noted 2026-12-10:* since 2026-11-30 every push to `main`
      deploys (`PROJECT.md`, "Migrations and deploy order"), and this
      feature's code has been in every Production deploy since then.
      There is no separate step left. T5.2's live check is scheduled as
      Feature 008 T1.6 (K1).

## Deferred (see design §5 — not part of this feature)

- [ ] Real thumbnail generation and `photos.thumbnail_path`.
