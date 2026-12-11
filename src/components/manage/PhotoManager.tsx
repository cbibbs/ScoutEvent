"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Photo } from "@/lib/supabase/types";
import {
  countMatching,
  decideMatching,
  decidePhoto,
  decidePhotos,
  describeBulk,
  readBackStatus,
  type DecideResult,
} from "@/lib/review/decidePhoto";
import {
  bulkPlan,
  planAction,
  selectionAfterBulk,
  type BulkAction,
  type PhotoAction,
} from "@/lib/review/actions";
import { DECISION_DWELL_MS, settled } from "@/lib/review/decisionRule";
import {
  afterCursorFilter,
  cursorOf,
  loadMorePending,
  mergeLoaded,
  type Cursor,
} from "@/lib/review/keyset";
import {
  allMatchingActions,
  confirmMatching,
  deleteConfirmation,
  describeDeleteMatching,
  describeFilters,
  pageDeleteConfirmation,
  pageDeleteNeedsCount,
  describeMatching,
  fetchLibraryDays,
  fetchMatchingRows,
  libraryAfter,
  matchingIds,
  narrowToLibrary,
  typedCount,
  type MatchingAction,
} from "@/lib/review/library";
import { offerAllMatching, selectShown } from "@/lib/review/selection";
import { elsewhereMessage } from "@/lib/review/session";
import { fetchSlideshowRecent } from "@/lib/review/slideshowRecent";
import {
  dropDecidedDuring,
  needsReviewView,
  shouldTopUp,
  type LoadOutcome,
} from "@/lib/review/topUp";
import {
  COUNT_REFRESH_DEBOUNCE_MS,
  LIBRARY_PAGE_SIZE,
  NEEDS_REVIEW_PAGE_SIZE,
  POLL_FALLBACK_MS,
  SLIDESHOW_PAGE_SIZE,
  SLIDESHOW_RECENT_COUNT,
} from "./constants";
import {
  deletePhotos,
  summarizeFailures,
  type DeleteFailure,
} from "./deletePhotos";
import { SelectionRow } from "./SelectionRow";
import {
  defaultLibraryFilters,
  matchesLibrary,
  matchesNeedsReview,
  matchesSlideshow,
  reconcileSection,
  removeIdsFromSection,
  type LibraryFilters,
  type SectionState,
} from "./sections";
import { phoneOrder } from "./phoneOrder";
import { LG_MIN_WIDTH, useMinWidth } from "./useMinWidth";
import { NowOnTv } from "./NowOnTv";
import { useNowOnTv } from "./useNowOnTv";
import {
  canAct,
  canRefresh,
  initTiles,
  liveCount,
  markBusy,
  reconcileDeleted,
  reconcileRows,
  replaceTiles,
  settle,
  tileOutcome,
  type Tile,
} from "./tvList";

type Client = ReturnType<typeof createClient>;

// Every Library read goes through `narrowToLibrary`, the one definition of the
// set (Feature 013 design §2a), and pages by keyset (§6): the first page, "Load
// more" and the reload after an action on all matching photos.
function libraryPage(
  supabase: Client,
  eventId: string,
  f: LibraryFilters,
  after: Cursor | null,
  withCount: boolean,
) {
  const asc = f.sort === "oldest";
  const base = supabase.from("photos");
  let q = narrowToLibrary(withCount ? base.select("*", { count: "exact" }) : base.select("*"), eventId, f);
  if (after) q = q.or(libraryAfter(after, f.sort));
  return q
    .order("created_at", { ascending: asc })
    .order("id", { ascending: asc })
    .limit(LIBRARY_PAGE_SIZE)
    .returns<Photo[]>();
}

// The slideshow section, in playing order, by keyset.
function slideshowPage(supabase: Client, eventId: string, after: Cursor | null, withCount: boolean) {
  const base = supabase.from("photos");
  let q = (withCount ? base.select("*", { count: "exact" }) : base.select("*"))
    .eq("event_id", eventId)
    .eq("status", "approved")
    .eq("in_slideshow", true);
  if (after) q = q.or(afterCursorFilter(after));
  return q
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(SLIDESHOW_PAGE_SIZE)
    .returns<Photo[]>();
}

type Grid = "nr" | "tv" | "lib";

/**
 * When the cards of a grid last shifted under a finger, recorded in a layout effect:
 * it runs in the commit that shows the shift, before the browser paints it, so no
 * click can see the new layout first (Feature 013 design §5, P6). A shift is a card
 * that left (any id held at the previous commit and not held now), or one that joined
 * among the cards held (Feature 011 T4.5): an append ("Load more") is neither. A
 * change of `epoch` counts too: the grid was replaced by a reload (P7).
 */
function useLeftAt(items: Photo[], epoch: number) {
  const leftAt = useRef<number | null>(null);
  const prev = useRef<{ ids: string[]; epoch: number } | null>(null);
  useLayoutEffect(() => {
    const ids = items.map((p) => p.id);
    const now = new Set(ids);
    const before = prev.current;
    if (
      before &&
      (before.epoch !== epoch ||
        before.ids.some((id) => !now.has(id)) ||
        // A grid that goes from none to some: cards landing in an empty section (T4.6).
        // Keep this clause: a page appended within 400 ms of a top-up clears `landedRef`
        // (T5R.2), and it is this record that still holds the top-up's cards (T5R.5 item 5).
        (before.ids.length === 0 && ids.length > 0) ||
        // Nothing left, so every earlier card is still held: a new one is among them
        // unless the earlier cards are the first of the new list, in the same order.
        before.ids.some((id, i) => ids[i] !== id))
    ) {
      leftAt.current = performance.now();
    }
    prev.current = { ids, epoch };
  }, [items, epoch]);
  return leftAt;
}

/** A photo is "shown" when its image has loaded (P4). Read from the element, in a handler. */
const imageShown = (el: HTMLImageElement | undefined) => !!el && el.complete && el.naturalWidth > 0;

const dayLabel = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
};

/**
 * What an empty Slideshow or Library section says (Feature 011 T4.6, T4.7): that its
 * first page is loading while photos are known to be in it, that the load failed (with
 * a way to try again), or that there is nothing yet.
 */
function EmptySection({
  waiting,
  failed,
  onRetry,
  nothing,
}: {
  waiting: boolean;
  failed: boolean;
  onRetry: () => void;
  nothing: string;
}) {
  if (failed) {
    return (
      <div className="flex items-center gap-3 text-sm text-ink-soft">
        <p>Couldn&apos;t load these photos. Check your connection.</p>
        <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
          Try again
        </button>
      </div>
    );
  }
  return <p className="text-sm text-ink-soft">{waiting ? "Loading the photos…" : nothing}</p>;
}

export function PhotoManager({
  eventId,
  eventSlug,
  needsReview: initialNeedsReview,
  slideshow: initialSlideshow,
  library: initialLibrary,
  tvRecent,
  tvRecentOk = true,
  needsReviewCountKnown = true,
  canDelete = true,
  owner = true,
  pageSize = NEEDS_REVIEW_PAGE_SIZE,
}: {
  /**
   * Needs review's page size. Production never passes it; the layout fixtures do,
   * so Feature 012's and 009's rows can keep their 8-card scenarios (Feature 013
   * T4.7).
   */
  pageSize?: number;
  /**
   * "Select all matching" is the event's owner's alone (Feature 013 P2). The
   * database does not enforce it: it guards honest slips. Co-approvers keep
   * "Select all shown".
   */
  owner?: boolean;
  /**
   * Deleting is the owner's alone (Feature 009 §0a). False omits every delete
   * control. The database refuses a co-approver's delete whatever this says.
   */
  canDelete?: boolean;
  eventId: string;
  eventSlug: string;
  needsReview: SectionState;
  slideshow: SectionState;
  library: SectionState;
  /** The newest photos in the slideshow, in playing order (phone "On the TV"). */
  tvRecent: Photo[];
  /** False when the server's "On the TV" fetch failed (it then passes []). */
  tvRecentOk?: boolean;
  /** False when the server's pending count failed (it then passes 0). */
  needsReviewCountKnown?: boolean;
}) {
  const supabase = useMemo(() => createClient(), []);

  const [needsReview, setNeedsReview] = useState(initialNeedsReview);
  const [slideshow, setSlideshow] = useState(initialSlideshow);
  const [library, setLibrary] = useState(initialLibrary);

  const [filters, setFilters] = useState<LibraryFilters>(defaultLibraryFilters);
  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const [searchInput, setSearchInput] = useState("");

  const [needsReviewSelectedRaw, setNeedsReviewSelected] = useState<
    Set<string>
  >(new Set());
  const [slideshowSelectedRaw, setSlideshowSelected] = useState<Set<string>>(
    new Set(),
  );
  const [librarySelectMode, setLibrarySelectMode] = useState(false);
  const [librarySelectedRaw, setLibrarySelected] = useState<Set<string>>(
    new Set(),
  );

  // "Select all matching" (Feature 013 §4): the filters it was chosen under. It
  // ends the moment they change, because it is derived from them, not cleared by
  // an effect. Unticking a card ends it too: a filtered write cannot name an
  // exception.
  const [allMatching, setAllMatching] = useState<{ filters: LibraryFilters } | null>(null);
  // The same value in a ref, written in the same handler by `setAllMatchingNow`, the
  // only way all matching starts or ends. An action in flight compares it after its
  // first await, which closes the search's 350 ms gap before `filters` changes
  // (Feature 013 T4.10, design §7b B11).
  const allMatchingRef = useRef<{ filters: LibraryFilters } | null>(null);
  const setAllMatchingNow = (v: { filters: LibraryFilters } | null) => {
    allMatchingRef.current = v;
    setAllMatching(v);
  };
  const allMatchingActive = allMatching !== null && allMatching.filters === filters;
  const [matchingBusy, setMatchingBusy] = useState(false);
  // A deletion of all matching photos is running: how far, of how many (§7b B7, B9).
  // It locks every Library control and arms the leave-page prompt.
  const [deleteRun, setDeleteRun] = useState<{ done: number; total: number } | null>(null);
  const deleteRunning = deleteRun !== null;
  useEffect(() => {
    if (!deleteRunning) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [deleteRunning]);
  // Every filter change clears the Library's selection, the page's and "all
  // matching", in the same update: until the re-read lands the grid still holds
  // the old cards, and a selection left over would offer page-level actions (Put back
  // on TV, Delete) in the places "all matching" had Take off TV and Reject
  // (Feature 013 T4.8).
  const changeFilters = (change: Partial<LibraryFilters>) => {
    setFilters((f) => ({ ...f, ...change }));
    setLibrarySelected(new Set());
    setAllMatchingNow(null);
  };
  // "Select all shown" can leave cards out; the note belongs to the selection it
  // was made with, so any later change to the selection drops it (P4).
  const [needsReviewNote, setNeedsReviewNote] = useState<{ sel: Set<string>; n: number } | null>(null);
  const [slideshowNote, setSlideshowNote] = useState<{ sel: Set<string>; n: number } | null>(null);
  const [libraryNote, setLibraryNote] = useState<{ sel: Set<string>; n: number } | null>(null);
  // Each grid's card images by photo id, for "Select all shown" to ask which have
  // loaded. Written by ref callbacks, read in click handlers.
  const needsReviewImgs = useRef(new Map<string, HTMLImageElement>());
  const slideshowImgs = useRef(new Map<string, HTMLImageElement>());
  const libraryImgs = useRef(new Map<string, HTMLImageElement>());
  const needsReviewImgRef = (id: string) => (el: HTMLImageElement | null) => {
    if (el) needsReviewImgs.current.set(id, el);
    else needsReviewImgs.current.delete(id);
  };
  const slideshowImgRef = (id: string) => (el: HTMLImageElement | null) => {
    if (el) slideshowImgs.current.set(id, el);
    else slideshowImgs.current.delete(id);
  };
  const libraryImgRef = (id: string) => (el: HTMLImageElement | null) => {
    if (el) libraryImgs.current.set(id, el);
    else libraryImgs.current.delete(id);
  };
  // The days the Library offers (Feature 013 §2b), read after mount and again when
  // the control receives focus. Empty until then: the server renders "Any day" only.
  const [days, setDays] = useState<string[]>([]);
  // Bumped when a reload replaces a section's cards (P7).
  const [slideshowEpoch, setSlideshowEpoch] = useState(0);
  const [libraryEpoch, setLibraryEpoch] = useState(0);
  // The count generation at which a Library "Load more" returned no rows (Feature 012
  // T5R.5): the bar hides Load more until the generation changes. The bar uses the
  // server's count alone, and a fresh arrival lies outside what Load more can reach.
  const [libraryExhaustedGen, setLibraryExhaustedGen] = useState<number | null>(null);

  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  // Outcome of the last delete that did not fully succeed. Persistent (not
  // an alert()) so a partial bulk failure stays readable and actionable.
  const [deleteNotice, setDeleteNotice] = useState<{
    summary: string;
    reasons: { reason: string; count: number }[];
  } | null>(null);
  // Outcome of a decision that was refused or only partly applied because
  // someone else got there first (Feature 009 design §6).
  const [decisionNotice, setDecisionNotice] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState<Set<string>>(new Set());

  // Needs review top-up (Feature 012 design §2). One loader serves the person's
  // click and the top-up. A ref marks a load in flight; the ids decided while it
  // runs are collected in `decidedDuringRef` (null when no load is running);
  // how the last load ended is `lastLoad`, recorded with the count generation
  // it happened at. `genRef` mirrors `gen` for the load's continuation, which
  // must read the generation current when the response lands.
  const desktop = useMinWidth(LG_MIN_WIDTH);
  // The phone's "On the TV now" row (Feature 012 §4d-§4g): its channel, state and rows.
  // `patch` and `gone` are stable, so the realtime channel below is not re-subscribed.
  const { view: nowTvView, patch: patchNow, gone: goneNow } = useNowOnTv({
    supabase,
    eventId,
    enabled: !desktop,
    seed: [...tvRecent, ...initialSlideshow.items],
  });
  const [lastLoad, setLastLoad] = useState<LoadOutcome>(null);
  const [gen, setGen] = useState(0);
  const genRef = useRef(0);
  const loadInFlightRef = useRef(false);
  // Bumped when a load's outcome has been applied to state. The in-flight flag is
  // released by an effect keyed on it, in the commit that shows the outcome, so
  // that a passive effect left over from an earlier render can never see "no load
  // in flight" together with the grid as it was before the load landed.
  const [loadEpoch, setLoadEpoch] = useState(0);
  const decidedDuringRef = useRef<Set<string> | null>(null);
  // The cards the last top-up put on screen, and when (performance.now()):
  // they ignore Approve and Reject for DECISION_DWELL_MS (P3).
  const landedRef = useRef<{ ids: ReadonlySet<string>; at: number } | null>(null);
  // A load's rows, waiting for the commit that shows them. The continuation
  // writes `landedRef` from it first, for every landing; the release effect then
  // decides whether they landed in an empty grid, and clears `landedRef` if not.
  const landingRef = useRef<{ ids: ReadonlySet<string>; at: number } | null>(null);

  // The phone's "On the TV" list (Feature 010 §4c). Its own state, in
  // playing order (Feature 012 §4k), because a tile is never moved or removed under a
  // finger: see tvList.ts.
  const [tiles, setTiles] = useState(() => initTiles(tvRecent));
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  // Whether the list itself could not be fetched, which is what the empty
  // list's message depends on; a list that loaded empty is not a failure.
  const [tvLoadFailed, setTvLoadFailed] = useState(!tvRecentOk);
  // Until a count has come back from the poll, an unknown pending count is
  // not "nothing waiting" (US-45).
  const [pendingCountKnown, setPendingCountKnown] = useState(needsReviewCountKnown);
  // The same fact for the Needs review loader's continuation (T3.7).
  const pendingCountKnownRef = useRef(needsReviewCountKnown);
  // The tiles as the handlers see them: written only from the handlers below
  // (never during render) so canAct and canRefresh judge the list as it is
  // now, not as of the last render.
  const tilesRef = useRef(tiles);
  const refreshingRef = useRef(false);
  const refreshQueuedRef = useRef(false);
  // When a refresh last replaced the list (performance.now()), null until one
  // has: the first load is not a replace. Tiles ignore taps for
  // DECISION_DWELL_MS after it (Feature 012 design §5, P11).
  const tvReplacedAtRef = useRef<number | null>(null);

  function publicUrlFor(path: string): string {
    return supabase.storage.from("photos").getPublicUrl(path).data.publicUrl;
  }

  // Selection sets may hold ids of photos that scrolled out of a loaded
  // page (an action, realtime update, or pagination). Rather than syncing
  // that away with an effect, derive the *visible* selection at render
  // time and use these everywhere instead of the raw sets.
  const needsReviewSelected = useMemo(() => {
    const ids = new Set(needsReview.items.map((p) => p.id));
    return new Set([...needsReviewSelectedRaw].filter((id) => ids.has(id)));
  }, [needsReviewSelectedRaw, needsReview.items]);
  const slideshowSelected = useMemo(() => {
    const ids = new Set(slideshow.items.map((p) => p.id));
    return new Set([...slideshowSelectedRaw].filter((id) => ids.has(id)));
  }, [slideshowSelectedRaw, slideshow.items]);
  const librarySelected = useMemo(() => {
    const ids = new Set(library.items.map((p) => p.id));
    return new Set([...librarySelectedRaw].filter((id) => ids.has(id)));
  }, [librarySelectedRaw, library.items]);

  // When a card last left each grid (P6). `cardReady` reads them in handlers.
  const needsReviewLeftAt = useLeftAt(needsReview.items, 0);
  const slideshowLeftAt = useLeftAt(slideshow.items, slideshowEpoch);
  const libraryLeftAt = useLeftAt(library.items, libraryEpoch);

  // Section counts come from the server, not from local arithmetic: a
  // change reaches us twice (our own optimistic update, then the realtime
  // echo of the same row), so incrementing per payload double-counts.
  const refreshCounts = useCallback(async () => {
    const f = filtersRef.current;
    const libQuery = narrowToLibrary(
      supabase.from("photos").select("id", { count: "exact", head: true }),
      eventId,
      f,
    );

    const [nr, sl, lib] = await Promise.all([
      supabase
        .from("photos")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .eq("status", "pending"),
      supabase
        .from("photos")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .eq("status", "approved")
        .eq("in_slideshow", true),
      libQuery,
    ]);

    const nrCount = nr.count;
    const slCount = sl.count;
    const libCount = lib.count;
    if (typeof nrCount === "number") {
      setNeedsReview((prev) => ({ ...prev, count: nrCount }));
      setPendingCountKnown(true);
      pendingCountKnownRef.current = true;
      // A new generation: a load that failed or came back empty may be tried
      // again (design §2a, item 5).
      genRef.current += 1;
      setGen(genRef.current);
    }
    if (typeof slCount === "number")
      setSlideshow((prev) => ({ ...prev, count: slCount }));
    if (typeof libCount === "number")
      setLibrary((prev) => ({ ...prev, count: libCount }));
  }, [eventId, supabase]);

  const countRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleCountRefresh = useCallback(() => {
    if (countRefreshTimer.current) clearTimeout(countRefreshTimer.current);
    countRefreshTimer.current = setTimeout(() => {
      void refreshCounts();
    }, COUNT_REFRESH_DEBOUNCE_MS);
  }, [refreshCounts]);

  useEffect(() => {
    return () => {
      if (countRefreshTimer.current) clearTimeout(countRefreshTimer.current);
    };
  }, []);

  // Stable identities so the realtime subscription below can depend on
  // them without tearing down and re-subscribing the channel on every
  // render. Everything they close over is stable too (state setters, a
  // ref, and a memoized callback).
  const updateTiles = useCallback((f: (prev: Tile[]) => Tile[]) => {
    tilesRef.current = f(tilesRef.current);
    setTiles(tilesRef.current);
  }, []);

  const reconcileAfterPatch = useCallback(
    (rows: Photo[]) => {
      // A row that is no longer pending, held or not, is not to be shown by a
      // Needs review load that is in flight (design §2b).
      const decided = decidedDuringRef.current;
      if (decided) for (const row of rows) if (!matchesNeedsReview(row)) decided.add(row.id);
      // A card that leaves a section leaves its selection, so it cannot come back
      // ticked (Feature 012 §2d, P2, for every grid; Feature 011 T4.7). The set is
      // replaced only when something leaves.
      const dropLeavers = (matches: (p: Photo) => boolean) => (cur: Set<string>) => {
        if (cur.size === 0) return cur;
        let next: Set<string> | null = null;
        for (const row of rows) {
          if (cur.has(row.id) && !matches(row)) (next ??= new Set(cur)).delete(row.id);
        }
        return next ?? cur;
      };
      setNeedsReviewSelected(dropLeavers(matchesNeedsReview));
      setSlideshowSelected(dropLeavers(matchesSlideshow));
      setLibrarySelected(dropLeavers((p) => matchesLibrary(p, filtersRef.current)));
      setNeedsReview((prev) => reconcileSection(prev, rows, matchesNeedsReview));
      setSlideshow((prev) => reconcileSection(prev, rows, matchesSlideshow));
      setLibrary((prev) =>
        reconcileSection(
          prev,
          rows,
          (p) => matchesLibrary(p, filtersRef.current),
          filtersRef.current.sort === "oldest" ? "asc" : "desc",
        ),
      );
      updateTiles((prev) => reconcileRows(prev, rows));
      patchNow(rows);
      scheduleCountRefresh();
    },
    [scheduleCountRefresh, updateTiles, patchNow],
  );

  const reconcileAfterDelete = useCallback(
    (ids: Set<string>) => {
      const decided = decidedDuringRef.current;
      if (decided) for (const id of ids) decided.add(id);
      const dropIds = (cur: Set<string>) => {
        if (![...ids].some((id) => cur.has(id))) return cur;
        const next = new Set(cur);
        for (const id of ids) next.delete(id);
        return next;
      };
      setNeedsReviewSelected(dropIds);
      setSlideshowSelected(dropIds);
      setLibrarySelected(dropIds);
      setNeedsReview((prev) => removeIdsFromSection(prev, ids));
      setSlideshow((prev) => removeIdsFromSection(prev, ids));
      setLibrary((prev) => removeIdsFromSection(prev, ids));
      updateTiles((prev) => reconcileDeleted(prev, ids));
      goneNow(ids);
      scheduleCountRefresh();
    },
    [scheduleCountRefresh, updateTiles, goneNow],
  );

  // Realtime: patch, remove or insert already-loaded rows live across all three
  // sections. A row joining a section is inserted when it sorts at or before the
  // last card held, else only the count changes; a newest-first Library lists a
  // fresh arrival at its top instead (design.md §3 of
  // specs/004-photo-library-at-scale, amended by Feature 011 T4.7).
  useEffect(() => {
    const channel = supabase
      .channel(`manage-photos-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "photos",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const deletedId = (payload.old as Partial<Photo>)?.id;
            if (deletedId) reconcileAfterDelete(new Set([deletedId]));
            return;
          }
          const row = payload.new as Photo;
          reconcileAfterPatch([row]);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, supabase, reconcileAfterPatch, reconcileAfterDelete]);

  // Poll fallback: the same count-only queries on a timer, so a dropped
  // realtime connection still self-heals the counts without re-pulling
  // every row. Declared before the Library's first-read effect below, on purpose:
  // `topup.spec.ts`'s P1 row waits for that read to know this interval exists, which
  // holds only while this effect runs first in the commit (Feature 012 T5R.5 item 5).
  useEffect(() => {
    const id = setInterval(() => {
      void refreshCounts();
    }, POLL_FALLBACK_MS);
    return () => clearInterval(id);
  }, [refreshCounts]);

  // Debounced search commit.
  useEffect(() => {
    const t = setTimeout(() => {
      if (filtersRef.current.search === searchInput) return;
      setFilters((prev) => ({ ...prev, search: searchInput }));
      // The name search already cleared the selection as it was typed; this covers
      // anything selected in the 350 ms since.
      setLibrarySelected(new Set());
      setAllMatchingNow(null);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Refetch Library from page 1 whenever a filter changes.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, count } = await libraryPage(supabase, eventId, filters, null, true);
      if (!cancelled) {
        setLibrary({ items: data ?? [], count: count ?? 0 });
        setLibraryExhaustedGen(null);
        setLibrarySelected(new Set());
      }
    })();
    return () => {
      cancelled = true;
    };

  }, [eventId, filters, supabase]);

  // How many cards the grid holds as of the last commit, for a load's
  // continuation to judge what it lands in.
  const heldCountRef = useRef(initialNeedsReview.items.length);
  useEffect(() => {
    heldCountRef.current = needsReview.items.length;
  }, [needsReview.items.length]);

  // The one Needs review loader (design §2b). `held` is what the grid holds: with
  // nothing held it reads the first page, otherwise the page after the last
  // card. A second start while one is in flight returns at once. It sets no
  // state before its first await, so the top-up effect may call it.
  const loadNeedsReviewPage = useCallback(
    async (held: Photo[]) => {
      if (loadInFlightRef.current) return;
      loadInFlightRef.current = true;
      const decided = new Set<string>();
      decidedDuringRef.current = decided;
      try {
        // Keyset, not offset: rows other reviewers decide leave this filter, and
        // an offset would step over still-pending rows (Feature 009 design §7a).
        const r = await loadMorePending(supabase, eventId, held, pageSize);
        decidedDuringRef.current = null;
        const at = performance.now();
        const atGen = genRef.current;
        // Where the read started is decided when it starts: with nothing held it
        // is the first page. Whether the page is a top-up landing is judged now,
        // when it lands: the grid may have been emptied while the request was in
        // flight (design §2f, amended 2026-12-03).
        const firstPage = held.length === 0;
        const landsInEmptyGrid = heldCountRef.current === 0;
        // A load that completes without error clears a recorded failure.
        const clearFailed = (prev: LoadOutcome): LoadOutcome => (prev?.outcome === "failed" ? null : prev);
        if (!r.ok) {
          setLastLoad({ outcome: "failed", gen: atGen });
        } else if (r.rows.length === 0) {
          // Nothing waiting as of this read, so the count is stale: ask again now.
          // Only a first page that comes back with nothing is recorded as empty.
          if (firstPage) setLastLoad({ outcome: "empty", gen: atGen });
          else setLastLoad(clearFailed);
          void refreshCounts();
        } else {
          const rows = dropDecidedDuring(r.rows, decided);
          // Rows that were all decided during the load record nothing, so a
          // top-up reads again at once (each repeat needs a fresh decision).
          if (rows.length > 0) {
            // Append only the new rows to the *current* state: realtime may have
            // removed held rows while the request was in flight.
            setNeedsReview((prev) => ({ ...prev, items: mergeLoaded(prev.items, rows) }));
            setLastLoad(null);
            landingRef.current = { ids: new Set(rows.map((p) => p.id)), at };
            // The gate is written here, synchronously, for every landing, so it is
            // in force from the first frame: a passive effect runs after the
            // browser has had a turn, and a click in between would pass. Whether
            // it stays is decided by the release effect below, in the commit that
            // shows the page: only a landing in an empty grid is gated (P3).
            landedRef.current = landingRef.current;
            if (landsInEmptyGrid) {
              // Cards landing in an empty grid arrive unselected (P2).
              setNeedsReviewSelected(new Set());
            }
            // With the count unknown the heading would read "· 0" beside cards.
            if (!pendingCountKnownRef.current) void refreshCounts();
          } else {
            setLastLoad(clearFailed);
          }
        }
      } catch {
        // Whatever throws is a failed load: nothing can leave the grid on a
        // disabled "Loading…".
        setLastLoad({ outcome: "failed", gen: genRef.current });
      } finally {
        decidedDuringRef.current = null;
        setLoadingMore((prev) => {
          if (!prev.has("needsReview")) return prev;
          const next = new Set(prev);
          next.delete("needsReview");
          return next;
        });
        // The end of a load is a render the top-up effect can start the next one
        // from, and the commit in which the in-flight flag is released.
        setLoadEpoch((n) => n + 1);
      }
    },
    [eventId, supabase, refreshCounts, pageSize],
  );

  // The person's click. Its loading state is set here, in the handler.
  function loadMoreNeedsReview() {
    if (loadInFlightRef.current) return;
    setLoadingMore((prev) => new Set(prev).add("needsReview"));
    void loadNeedsReviewPage(needsReview.items);
  }

  // Releases the in-flight flag, only on a change of the outcome counter: on
  // mount (and under React's development double-mount) it must not release the
  // flag of a load still in flight.
  const releasedEpochRef = useRef(0);
  //
  // It also promotes the settle gate (P3): this runs in the commit that shows the
  // merged page, so a card removed in the same tick as the response is already
  // gone from `items`. "Every card held is from this landing" means the page
  // landed in an empty grid, whatever the passive effects had caught up to; any
  // other page was appended, and the gate is cleared. The continuation writes the
  // gate synchronously for every landing (it cannot wait for this effect); P2's clearing of the selection keys on `heldCountRef`.
  useEffect(() => {
    if (releasedEpochRef.current === loadEpoch) return;
    releasedEpochRef.current = loadEpoch;
    loadInFlightRef.current = false;
    const landing = landingRef.current;
    landingRef.current = null;
    if (landing) {
      // Some held card not from this landing: the page was appended to a held
      // grid, which shifts nothing under a finger, so the gate the continuation
      // wrote is cleared (Feature 012 T5R.2 item 2).
      landedRef.current = needsReview.items.every((p) => landing.ids.has(p.id)) ? landing : null;
    }
  }, [loadEpoch, needsReview.items]);

  // Top-up (design §2a): after every render, start a load when the grid is
  // empty on the desktop layout and photos are waiting or the count is not
  // known, nothing is in flight, and no load has failed or come back empty at
  // this count generation. No dependency array on purpose: the condition mixes
  // state with the in-flight ref, which must be read here, not in render.
  useEffect(() => {
    if (
      !shouldTopUp({
        desktop,
        held: needsReview.items.length,
        count: pendingCountKnown ? needsReview.count : null,
        gen,
        last: lastLoad,
        loading: loadingMore.has("needsReview"),
        inFlight: loadInFlightRef.current,
      })
    ) {
      return;
    }
    void loadNeedsReviewPage([]);
  });

  // Top-up of the Slideshow and Library sections (Feature 011 T4.6): a section that
  // holds no cards while its count is above 0 loads its first page, by Feature 012's
  // rule (§2a) and its guard. An emptied section holds no range, so nothing can be
  // inserted into it, and it renders no "Load more": without this a photo joining it
  // would be invisible until a reload. A failed or empty load is recorded with the
  // count generation, and not repeated within it. The landed cards ignore clicks for
  // DECISION_DWELL_MS (`useLeftAt` takes a grid going from none to some as a shift).
  // The in-flight flags are released in an effect keyed on an epoch, in the commit
  // that shows the outcome, as the Needs review loader does.
  const [tvLast, setTvLast] = useState<LoadOutcome>(null);
  const [libLast, setLibLast] = useState<LoadOutcome>(null);
  const tvInFlightRef = useRef(false);
  const libInFlightRef = useRef(false);
  const [tvTopEpoch, setTvTopEpoch] = useState(0);
  const [libTopEpoch, setLibTopEpoch] = useState(0);
  const tvReleasedRef = useRef(0);
  const libReleasedRef = useRef(0);
  useEffect(() => {
    if (tvReleasedRef.current === tvTopEpoch) return;
    tvReleasedRef.current = tvTopEpoch;
    tvInFlightRef.current = false;
  }, [tvTopEpoch]);
  useEffect(() => {
    if (libReleasedRef.current === libTopEpoch) return;
    libReleasedRef.current = libTopEpoch;
    libInFlightRef.current = false;
  }, [libTopEpoch]);

  const topUpSlideshow = useCallback(async () => {
    if (tvInFlightRef.current) return;
    tvInFlightRef.current = true;
    const atGen = genRef.current;
    try {
      const { data, count, error } = await slideshowPage(supabase, eventId, null, true);
      if (error || !data) {
        setTvLast({ outcome: "failed", gen: atGen });
      } else if (data.length === 0) {
        setTvLast({ outcome: "empty", gen: atGen });
        void refreshCounts();
      } else {
        setSlideshow((prev) => ({
          items: mergeLoaded(prev.items, data),
          count: typeof count === "number" ? count : prev.count,
        }));
        patchNow(data);
        setTvLast(null);
      }
    } catch {
      setTvLast({ outcome: "failed", gen: genRef.current });
    } finally {
      setTvTopEpoch((n) => n + 1);
    }
  }, [eventId, supabase, refreshCounts, patchNow]);

  const topUpLibrary = useCallback(async () => {
    if (libInFlightRef.current) return;
    libInFlightRef.current = true;
    const atGen = genRef.current;
    const f = filtersRef.current;
    try {
      const { data, count, error } = await libraryPage(supabase, eventId, f, null, true);
      // Rows read under filters that have since changed belong to a list that is gone.
      if (filtersRef.current !== f) return;
      if (error || !data) {
        setLibLast({ outcome: "failed", gen: atGen });
      } else if (data.length === 0) {
        setLibLast({ outcome: "empty", gen: atGen });
        void refreshCounts();
      } else {
        setLibrary((prev) => ({
          items: mergeLoaded(prev.items, data),
          count: typeof count === "number" ? count : prev.count,
        }));
        setLibLast(null);
      }
    } catch {
      setLibLast({ outcome: "failed", gen: genRef.current });
    } finally {
      setLibTopEpoch((n) => n + 1);
    }
  }, [eventId, supabase, refreshCounts]);

  // After every render, like Needs review's: the condition mixes state with the
  // in-flight refs, which must be read here, not in render.
  useEffect(() => {
    const common = { desktop, gen, loading: false } as const;
    if (
      shouldTopUp({
        ...common,
        held: slideshow.items.length,
        count: slideshow.count,
        last: tvLast,
        inFlight: tvInFlightRef.current,
      })
    ) {
      void topUpSlideshow();
    }
    if (
      shouldTopUp({
        ...common,
        held: library.items.length,
        count: library.count,
        last: libLast,
        inFlight: libInFlightRef.current,
      })
    ) {
      void topUpLibrary();
    }
  });

  // A card ignores clicks on its buttons and selection box for a short interval
  // after a card left its grid, whatever the reason (P6), and, in Needs review,
  // after it landed in an emptied grid (Feature 012 design §2d, P3). Neither shows.
  // Called from handlers only.
  const cardReady = useCallback(
    (grid: Grid, id: string): boolean => {
      const leftAt = { nr: needsReviewLeftAt, tv: slideshowLeftAt, lib: libraryLeftAt }[grid];
      if (!settled(leftAt.current, performance.now())) return false;
      if (grid !== "nr") return true;
      const landed = landedRef.current;
      if (!landed || !landed.ids.has(id)) return true;
      return performance.now() - landed.at >= DECISION_DWELL_MS;
    },
    [needsReviewLeftAt, slideshowLeftAt, libraryLeftAt],
  );

  // The days the Library offers: on mount, and again when the control receives
  // focus, so a new day appears the next time the list is opened (US-62).
  const fetchDays = useCallback(async () => {
    const r = await fetchLibraryDays(supabase, eventId);
    if (r.ok) setDays(r.days);
  }, [eventId, supabase]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await fetchLibraryDays(supabase, eventId);
      if (!cancelled && r.ok) setDays(r.days);
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId, supabase]);

  async function loadMoreSlideshow() {
    setLoadingMore((prev) => new Set(prev).add("slideshow"));
    // Keyset, not offset: photos that left the section meanwhile cannot make this
    // step over one that belongs there (Feature 013 §6, P8).
    const last = slideshow.items[slideshow.items.length - 1];
    const { data } = await slideshowPage(supabase, eventId, last ? cursorOf(last) : null, false);
    if (data) {
      setSlideshow((prev) => ({ ...prev, items: mergeLoaded(prev.items, data) }));
      patchNow(data);
    }
    setLoadingMore((prev) => {
      const next = new Set(prev);
      next.delete("slideshow");
      return next;
    });
  }

  // "N new · Show" (Feature 011 T4.7): the newest-first Library's first page again,
  // replacing what it held, so the arrivals listed in `fresh` appear at the top. The
  // epoch makes the new cards ignore clicks briefly (P7).
  async function showNewLibrary() {
    const f = filtersRef.current;
    const { data, count } = await libraryPage(supabase, eventId, f, null, true);
    if (data && filtersRef.current === f) {
      setLibrary((prev) => ({ items: data, count: typeof count === "number" ? count : prev.count }));
      setLibraryExhaustedGen(null);
      // Ticks of cards the reload no longer holds go, so they cannot come back
      // ticked when Load more reaches them (Feature 012 T5R.1; Feature 011 T4.7 item 3).
      const held = new Set(data.map((p) => p.id));
      setLibrarySelected((cur) => {
        let next: Set<string> | null = null;
        for (const id of cur) if (!held.has(id)) (next ??= new Set(cur)).delete(id);
        return next ?? cur;
      });
      setLibraryEpoch((n) => n + 1);
    }
  }

  async function loadMoreLibrary() {
    setLoadingMore((prev) => new Set(prev).add("library"));
    const f = filters;
    // The generation the read was sent in, as topUpLibrary's atGen: a count read that
    // lands before the response must not take an empty result with it (T5R.6).
    const atGen = genRef.current;
    const last = library.items[library.items.length - 1];
    const { data } = await libraryPage(supabase, eventId, f, last ? cursorOf(last) : null, false);
    // Rows read under filters that have since changed belong to a list that is gone.
    if (data && filtersRef.current === f) {
      setLibrary((prev) => ({ ...prev, items: mergeLoaded(prev.items, data) }));
      // Nothing came back: what the count says lies past the last card is not there to
      // load (a fresh arrival, or a row since deleted). Offer nothing more at this count.
      if (data.length === 0) setLibraryExhaustedGen(atGen);
    }
    setLoadingMore((prev) => {
      const next = new Set(prev);
      next.delete("library");
      return next;
    });
  }

  // Every status write goes through decidePhoto, which carries the
  // expected-status precondition (design §6). `expected` is the status the
  // card on screen showed.
  async function updateOne(photo: Photo, action: PhotoAction): Promise<DecideResult> {
    setDecisionNotice(null);
    setBusyIds((prev) => new Set(prev).add(photo.id));
    const r = await decidePhoto(supabase, { photoId: photo.id, ...planAction(action, photo) });
    setBusyIds((prev) => {
      const next = new Set(prev);
      next.delete(photo.id);
      return next;
    });
    if (r.outcome === "applied") {
      reconcileAfterPatch([r.photo]);
    } else if (r.outcome === "alreadyDecided") {
      // Show what it is now, and say so. Remove the card only when the row is
      // confirmed gone: a failed read-back must not make a photo vanish.
      if (r.current.state === "row") reconcileAfterPatch([r.current.photo]);
      else if (r.current.state === "gone") reconcileAfterDelete(new Set([photo.id]));
      setDecisionNotice(elsewhereMessage(readBackStatus(r.current)));
    } else {
      setDecisionNotice("Couldn't save that change. Check your connection and try again.");
    }
    return r;
  }

  const approve = (p: Photo) => updateOne(p, "approve");
  const reject = (p: Photo) => updateOne(p, "reject");
  const restore = (p: Photo) => updateOne(p, "restore");
  const removeFromSlideshow = (p: Photo) => updateOne(p, "removeFromSlideshow");
  const addToSlideshow = (p: Photo) => updateOne(p, "addToSlideshow");

  // Refresh the phone's "On the TV" window: replaces the whole list. Waits
  // for any tile whose write is in flight (it runs when the last one lands),
  // and every tile is inert while it runs. Stable identity: the visibility
  // listener below depends on it.
  const refreshTv = useCallback(async () => {
    if (refreshingRef.current) return;
    if (!canRefresh(tilesRef.current)) {
      refreshQueuedRef.current = true;
      return;
    }
    refreshingRef.current = true;
    setRefreshing(true);
    setRefreshFailed(false);
    const r = await fetchSlideshowRecent(supabase, eventId, SLIDESHOW_RECENT_COUNT);
    if (r.ok) {
      tvReplacedAtRef.current = performance.now();
      updateTiles(() => replaceTiles(r.rows));
      patchNow(r.rows);
      setTvLoadFailed(false);
    } else {
      setRefreshFailed(true);
      setTvLoadFailed(true);
    }
    refreshingRef.current = false;
    setRefreshing(false);
  }, [eventId, supabase, updateTiles, patchNow]);

  // The phone was unlocked or the browser brought back: catch up.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshTv();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshTv]);

  // Milliseconds since a refresh replaced the list, or null if none has. The
  // clock is read here, from a handler, never in render.
  const msSinceTvReplace = useCallback((): number | null => {
    const at = tvReplacedAtRef.current;
    return at === null ? null : performance.now() - at;
  }, []);

  // One tap, no confirmation (Feature 010 decision 3), through the same
  // guarded write as everywhere else (expected status "approved").
  async function takeOffTv(photo: Photo) {
    if (!canAct(tilesRef.current, photo.id, refreshingRef.current, msSinceTvReplace())) return;
    updateTiles((prev) => markBusy(prev, photo.id));
    const r = await updateOne(photo, "removeFromSlideshow");
    updateTiles((prev) => settle(prev, photo.id, tileOutcome(r)));
    if (refreshQueuedRef.current && canRefresh(tilesRef.current)) {
      refreshQueuedRef.current = false;
      void refreshTv();
    }
  }

  // Shared by single and bulk delete. Storage first, then the row, and the
  // row only for photos whose file is confirmed gone — see deletePhotos.
  async function runDelete(
    photos: Photo[],
    describe: (deleted: number, failures: DeleteFailure[]) => string,
  ) {
    setDeleteNotice(null);
    setBusyIds((prev) => new Set([...prev, ...photos.map((p) => p.id)]));
    try {
      const { deletedIds, failures } = await deletePhotos(supabase, photos);
      if (deletedIds.size > 0) reconcileAfterDelete(deletedIds);
      if (failures.length > 0) {
        setDeleteNotice({
          summary: describe(deletedIds.size, failures),
          reasons: summarizeFailures(failures),
        });
      }
    } catch (e) {
      setDeleteNotice({
        summary: "Delete stopped unexpectedly. Refresh the page to see what was removed.",
        reasons: [{ reason: e instanceof Error ? e.message : String(e), count: 1 }],
      });
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        for (const p of photos) next.delete(p.id);
        return next;
      });
    }
  }

  async function deleteOne(photo: Photo) {
    if (!confirm("Delete this photo permanently?")) return;
    // The headline must match what actually happened: when only the record
    // failed, the file *was* deleted and "could not be deleted" would
    // contradict the reason shown beneath it.
    await runDelete([photo], (_deleted, failures) =>
      failures.some((f) => f.fileDeleted)
        ? "This photo's file was deleted, but its record could not be removed."
        : "This photo was not deleted.",
    );
  }

  // Only loaded rows whose status matches what the action expects are sent
  // (bulkPlan), so a mixed Library selection does not report its rejected rows
  // as "decided by someone else".
  async function bulkPatch(
    action: BulkAction,
    ids: Set<string>,
    pool: Photo[],
  ): Promise<"done" | "error"> {
    const plan = bulkPlan(action, ids, pool);
    if (plan.ids.length === 0) return "done";
    setDecisionNotice(null);
    const r = await decidePhotos(supabase, plan);
    if (r.outcome === "error") {
      setDecisionNotice("Couldn't save those changes. Check your connection and try again.");
      return "error";
    }
    if (r.applied.length > 0) reconcileAfterPatch(r.applied);
    if (r.alreadyDecided > 0) {
      // Show what the refused rows are now; drop only rows confirmed gone.
      if (r.refused.state === "read") {
        if (r.refused.rows.length > 0) reconcileAfterPatch(r.refused.rows);
        if (r.refused.goneIds.length > 0)
          reconcileAfterDelete(new Set(r.refused.goneIds));
      }
      scheduleCountRefresh();
      // Reported from the server's row count, not the selection size.
      setDecisionNotice(describeBulk(plan.verb, r.applied.length, r.alreadyDecided));
    }
    return "done";
  }

  async function bulkDelete(ids: Set<string>, items: Photo[]) {
    const photos = items.filter((p) => ids.has(p.id));
    const n = photos.length;
    if (n === 0) return;
    if (!pageDeleteNeedsCount(n)) {
      if (!confirm(`Delete ${n} photo(s) permanently?`)) return;
    } else {
      // A large page-level Delete asks for the count, as all-matching does (§15e, P15).
      const onTv = photos.filter((p) => p.status === "approved" && p.in_slideshow).length;
      const typed = window.prompt(pageDeleteConfirmation(n, onTv));
      if (typed === null) return;
      if (!typedCount(typed, n)) {
        setDecisionNotice("Nothing was deleted: the number typed didn't match.");
        return;
      }
    }
    setDecisionNotice(null);
    await runDelete(
      photos,
      (deleted) =>
        `Deleted ${deleted} of ${photos.length} photos. ${photos.length - deleted} could not be deleted and are still selected — fix the cause below, then press Delete again.`,
    );
  }

  // "Select all shown" (Feature 013 §3, P4): every card in the grid whose image has
  // loaded, read from the elements now. Cards still loading, failed, or not yet
  // fetched by lazy loading are left out, and the row says how many.
  function selectAllShownNeedsReview() {
    const { ids, notShown } = selectShown(
      needsReview.items.map((p) => p.id),
      (id) => imageShown(needsReviewImgs.current.get(id)),
    );
    setNeedsReviewSelected(ids);
    setNeedsReviewNote({ sel: ids, n: notShown });
  }
  function selectAllShownSlideshow() {
    const { ids, notShown } = selectShown(
      slideshow.items.map((p) => p.id),
      (id) => imageShown(slideshowImgs.current.get(id)),
    );
    setSlideshowSelected(ids);
    setSlideshowNote({ sel: ids, n: notShown });
  }
  function selectAllShownLibrary() {
    const { ids, notShown } = selectShown(
      library.items.map((p) => p.id),
      (id) => imageShown(libraryImgs.current.get(id)),
    );
    setLibrarySelected(ids);
    setLibraryNote({ sel: ids, n: notShown });
    setAllMatchingNow(null);
  }

  // The Library and the slideshow section again from their first page, replacing
  // what they held: an action on all matching photos has changed both wholesale,
  // and a reload is cheaper and more honest than reconciling hundreds of echoes
  // (Feature 013 §4e, P7). The epochs make the new cards ignore clicks briefly.
  const reloadFirstPages = useCallback(async () => {
    const f = filtersRef.current;
    const [lib, sl] = await Promise.all([
      libraryPage(supabase, eventId, f, null, true),
      slideshowPage(supabase, eventId, null, true),
    ]);
    if (lib.data && filtersRef.current === f) {
      const items = lib.data;
      setLibrary((prev) => ({ items, count: typeof lib.count === "number" ? lib.count : prev.count }));
      setLibraryExhaustedGen(null);
      setLibraryEpoch((n) => n + 1);
    }
    if (sl.data) {
      const items = sl.data;
      setSlideshow((prev) => ({ items, count: typeof sl.count === "number" ? sl.count : prev.count }));
      setSlideshowEpoch((n) => n + 1);
    }
  }, [eventId, supabase]);

  // Take off TV or Reject for every photo the Library's filters select
  // (Feature 013 §4). Confirmed first, naming the count and the filters; one
  // filtered write carrying its expected status; the server's count reported.
  async function bulkAllMatching(action: "removeFromSlideshow" | "reject") {
    if (!allMatchingActive || matchingBusy) return;
    const matching = library.count;
    const f = filters;
    const sel = allMatchingRef.current;
    setDecisionNotice(null);
    setMatchingBusy(true);
    try {
      // The count is the action's: the filters plus the write's own expected-status
      // precondition, in one HEAD read now (design §4e, amended).
      const confirmed = await countMatching(supabase, { eventId, filters: f, action });
      // The filters changed while the count was being read: the controls on screen no
      // longer say what this action would act on. Stop, quietly (T4.9).
      // Or all matching has ended since the click: a keystroke in the search ends it at
      // once, though `filters` changes only at the 350 ms commit (T4.10).
      if (filtersRef.current !== f || allMatchingRef.current !== sel) return;
      if (confirmed === null) {
        setDecisionNotice("Couldn't count those photos. Check your connection and try again.");
        return;
      }
      if (confirmed === 0) {
        setDecisionNotice("None of the matching photos is in a state this applies to.");
        return;
      }
      if (!confirm(confirmMatching(action, confirmed, describeFilters(f, dayLabel), matching))) return;
      const r = await decideMatching(supabase, { eventId, filters: f, action });
      if (r.outcome === "error") {
        // Nothing is known to have changed: keep the selection, so a retry is one click.
        setDecisionNotice("Couldn't save those changes. Check your connection and try again.");
        return;
      }
      setDecisionNotice(describeMatching(action, confirmed, r.changed));
      setLibrarySelected(new Set());
      setAllMatchingNow(null);
      await reloadFirstPages();
      void refreshCounts();
    } finally {
      setMatchingBusy(false);
    }
  }

  // Delete every photo the Library's filters select (Feature 013 §7c). Read first,
  // then the owner types the count back; `deletePhotos` removes originals, display
  // copies and rows chunk by chunk, leaving alone what stopped matching since.
  async function deleteAllMatching() {
    if (!allMatchingActive || matchingBusy || deleteRun || !(owner && canDelete)) return;
    const f = filters;
    const sel = allMatchingRef.current;
    setDecisionNotice(null);
    setDeleteNotice(null);
    setMatchingBusy(true);
    // Set once the owner has confirmed and the run starts: from then on the selection
    // ends however this function ends, a throw in the reload included (B8).
    let started = false;
    try {
      const read = await fetchMatchingRows(supabase, eventId, f);
      // The selection or the filters changed while it was read: stop, quietly (B11).
      if (filtersRef.current !== f || allMatchingRef.current !== sel) return;
      if (!read.ok) {
        setDecisionNotice("Couldn't read those photos. Check your connection and try again. Nothing was deleted.");
        return;
      }
      const rows = read.rows;
      if (rows.length === 0) {
        setDecisionNotice("None of the matching photos is left to delete.");
        return;
      }
      const onTv = rows.filter((p) => p.status === "approved" && p.in_slideshow).length;
      const typed = window.prompt(deleteConfirmation(rows.length, describeFilters(f, dayLabel), onTv));
      if (typed === null) return;
      if (!typedCount(typed, rows.length)) {
        setDecisionNotice("Nothing was deleted: the number typed didn't match.");
        return;
      }
      started = true;
      setDeleteRun({ done: 0, total: rows.length });
      let result: Awaited<ReturnType<typeof deletePhotos>> | null = null;
      try {
        result = await deletePhotos(supabase, rows, {
          onProgress: (done, total) => setDeleteRun({ done, total }),
          stillMatching: (ids) => matchingIds(supabase, eventId, f, ids),
        });
      } catch (e) {
        setDeleteNotice({
          summary: "Delete stopped unexpectedly. Refresh the page to see what was removed.",
          reasons: [{ reason: e instanceof Error ? e.message : String(e), count: 1 }],
        });
      }
      await reloadFirstPages();
      if (result) {
        if (result.deletedIds.size > 0) reconcileAfterDelete(result.deletedIds);
        const summary = describeDeleteMatching({
          confirmed: rows.length,
          deleted: result.deletedIds.size,
          skipped: result.skippedIds?.size ?? 0,
          failed: result.failures.length,
        });
        if (result.failures.length > 0) {
          setDeleteNotice({ summary, reasons: summarizeFailures(result.failures) });
        } else {
          setDecisionNotice(summary);
        }
      }
      void refreshCounts();
    } finally {
      // The selection always ends after a run, whatever happened (B8). A run that never
      // started (cancelled, mistyped, unreadable) keeps it, so a retry is one click.
      if (started) {
        setLibrarySelected(new Set());
        setAllMatchingNow(null);
      }
      setDeleteRun(null);
      setMatchingBusy(false);
    }
  }

  // What the Needs review section shows (design §2c). The count is "not known"
  // until a server count has come back, whatever the placeholder holds.
  const view = needsReviewView({
    held: needsReview.items.length,
    count: pendingCountKnown ? needsReview.count : null,
    gen,
    last: lastLoad,
    loading: loadingMore.has("needsReview"),
  });

  return (
    // Below lg the sections are flex items of the page column (so they can be
    // ordered among the page's own blocks); at lg and up, today's column.
    <div className="max-lg:contents lg:flex lg:flex-col lg:gap-10">
      {decisionNotice && (
        // Fixed to the viewport: a refusal can arrive while the reviewer is
        // scrolled far from the top, and the card it concerns may have just
        // vanished, so it must not be possible to miss.
        <div
          role="alert"
          className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-lg items-start gap-3 rounded-md border border-warn bg-warn-tint p-3 text-[13.5px] font-semibold text-warn shadow-lg"
        >
          <p className="flex-1">{decisionNotice}</p>
          <button
            type="button"
            onClick={() => setDecisionNotice(null)}
            className="shrink-0 px-1 text-lg leading-none max-lg:min-h-11 max-lg:min-w-11"
            aria-label="Dismiss"
          >
            &times;
          </button>
        </div>
      )}
      {/* ---------------- Needs review ---------------- */}
      <section className={phoneOrder.needsReview}>
        <div className="mb-3.5 flex items-center justify-between">
          <div className="section-label text-warn">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7 V13 L16 15" /></svg>
            Needs review · {needsReview.count}
          </div>
          {/* Plain wrapper: .select-chip sets display itself and would beat
              `hidden`, which is why this chip showed on phones. */}
          <div className="max-lg:hidden">
            <Link
              href={`/dashboard/${eventSlug}/review`}
              className="select-chip inline-flex"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 12 L11 15 L16 9" /></svg>
              Review one at a time
            </Link>
          </div>
        </div>

        {view.body === "nothing" ? (
          // Below lg this block keeps the 52 px of the Review button, so the
          // tiles below never move when the count crosses zero (T5.5).
          <p className="text-sm text-ink-soft max-lg:flex max-lg:min-h-[52px] max-lg:items-center">Nothing waiting on you.</p>
        ) : (
          <>
            {/* Below lg: the live count and one button, driven by the server
                count rather than by loaded cards, so draining the loaded
                page never loses the way into review (design §4b, P9). */}
            <div className="min-h-[52px] lg:hidden">
              {needsReview.count > 0 || !pendingCountKnown ? (
                <Link
                  href={`/dashboard/${eventSlug}/review`}
                  className="btn btn-secondary btn-lg min-h-[52px] w-full"
                >
                  {needsReview.count > 0 ? `Review ${needsReview.count} waiting` : "Review waiting photos"}
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12 H19" /><path d="M13 6 L19 12 L13 18" /></svg>
                </Link>
              ) : (
                <p className="flex min-h-[52px] items-center text-sm text-ink-soft">Nothing waiting on you.</p>
              )}
            </div>

            {/* Desktop: the grid, or what is happening instead of one (design
                §2c). The bar below follows the same table and shows whenever
                more photos are waiting than the grid holds, including none. */}
            <div className="hidden lg:block">
              {view.body === "grid" ? (
                <>
              <SelectionRow
                name="Needs review"
                label="Needs review selection"
                selected={needsReviewSelected.size}
                notShown={needsReviewNote && needsReviewNote.sel === needsReviewSelectedRaw ? needsReviewNote.n : 0}
                onSelectAll={selectAllShownNeedsReview}
                onClear={() => setNeedsReviewSelected(new Set())}
              >
                <button
                  className="btn btn-secondary btn-sm shrink-0"
                  onClick={async () => {
                    const result = await bulkPatch("approve", needsReviewSelected, needsReview.items);
                    setNeedsReviewSelected((cur) => selectionAfterBulk(cur, result));
                  }}
                >
                  Approve selected
                </button>
                <button
                  className="btn btn-sm shrink-0 border border-white/35 bg-transparent text-white"
                  onClick={async () => {
                    const result = await bulkPatch("reject", needsReviewSelected, needsReview.items);
                    setNeedsReviewSelected((cur) => selectionAfterBulk(cur, result));
                  }}
                >
                  Reject selected
                </button>
              </SelectionRow>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                {needsReview.items.map((photo) => (
                  <div key={photo.id} className="card flex flex-col overflow-hidden">
                    <div className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        ref={needsReviewImgRef(photo.id)}
                        src={publicUrlFor(photo.storage_path)}
                        alt={photo.uploader_name ?? "Uploaded photo"}
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!cardReady("nr", photo.id)) return;
                          setNeedsReviewSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(photo.id)) next.delete(photo.id);
                            else next.add(photo.id);
                            return next;
                          });
                        }}
                        className={`pick absolute top-2 left-2 ${needsReviewSelected.has(photo.id) ? "on" : ""}`}
                        aria-label="Select photo"
                      >
                        {needsReviewSelected.has(photo.id) && (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 L9 17 L20 6" /></svg>
                        )}
                      </button>
                    </div>
                    <div className="flex flex-col gap-2.5 p-3">
                      {photo.uploader_name && (
                        <span className="truncate text-xs text-ink-soft">
                          {photo.uploader_name}
                        </span>
                      )}
                      <div className="flex gap-2">
                        <button
                          disabled={busyIds.has(photo.id)}
                          onClick={() => {
                            if (cardReady("nr", photo.id)) void approve(photo);
                          }}
                          className="btn btn-secondary btn-sm flex-1"
                        >
                          Approve
                        </button>
                        <button
                          disabled={busyIds.has(photo.id)}
                          onClick={() => {
                            if (cardReady("nr", photo.id)) void reject(photo);
                          }}
                          className="btn btn-outline btn-sm flex-1"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {view.bar && (
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-border-soft pt-4 text-[13px] text-ink-soft">
                  {view.bar.failed ? (
                    <span className="font-semibold text-warn">Couldn&apos;t load more. Try again.</span>
                  ) : (
                    <span>
                      Showing 1–{view.bar.held} of {view.bar.count} pending
                    </span>
                  )}
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={view.bar.loading}
                    onClick={loadMoreNeedsReview}
                  >
                    {view.bar.loading ? "Loading…" : `Load ${pageSize} more`}
                  </button>
                </div>
              )}
                </>
              ) : (
                <>
                  <p className="text-sm text-ink-soft">
                    {view.body === "loading"
                      ? "Loading the next photos…"
                      : view.body === "failed"
                        ? "Couldn't load the next photos. Check your connection."
                        : "Checking what's waiting…"}
                  </p>
                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-border-soft pt-4 text-[13px] text-ink-soft">
                    <span>{view.waiting === null ? "Photos may be waiting" : `${view.waiting} waiting`}</span>
                    <button
                      className="btn btn-outline btn-sm"
                      disabled={view.body === "loading"}
                      onClick={loadMoreNeedsReview}
                    >
                      {view.body === "loading"
                        ? "Loading…"
                        : view.body === "failed"
                          ? "Try again"
                          : `Load ${pageSize} more`}
                    </button>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </section>

      {/* ---------------- Slideshow (phone: On the TV) ---------------- */}
      <section className={phoneOrder.tv}>
        <div className="mb-1 flex items-center justify-between gap-3">
          {/* Two labels, one for each layout. Each is display: none at the other
              width, so only one is in the accessibility tree: classes like .section-label set
              display themselves, so visibility sits on plain wrappers. */}
          <div>
            <div className="hidden lg:block">
              <div className="section-label text-secondary-dark">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21 H16" /><path d="M12 17 V21" /></svg>
                On the TV · {slideshow.count}
              </div>
            </div>
            <div className="lg:hidden">
              <div className="section-label text-secondary-dark">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="12" rx="2" /><path d="M8 21 H16" /><path d="M12 17 V21" /></svg>
                On the TV · {slideshow.count}
              </div>
            </div>
          </div>
          <div className="max-lg:hidden">
            <Link
              href={`/e/${eventSlug}/slideshow`}
              target="_blank"
              className="chip no-underline"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4 L19 12 L6 20 Z" /></svg>
              Open TV view
            </Link>
          </div>
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => void refreshTv()}
              disabled={refreshing}
              className="btn btn-ghost min-h-11 min-w-11 px-3"
            >
              Refresh
            </button>
          </div>
        </div>

        {/* Phone */}
        <div className="lg:hidden">
          <NowOnTv view={nowTvView} busyIds={busyIds} takeOff={(p) => void updateOne(p, "removeFromSlideshow")} publicUrlFor={publicUrlFor} />
          <p className="mb-3.5 text-[12.5px] text-ink-faint">
            In the order the TV plays them. Tap a photo to take it off the TV.
          </p>
          {/* Always present, one line high: a message appearing or changing
              here must never move the tiles below it (US-46). Truncated on
              screen; the whole text is in the page for screen readers. */}
          <p
            role="status"
            aria-live="polite"
            className={`mb-2 h-5 truncate text-[12.5px] leading-5 ${
              refreshFailed && !refreshing ? "font-semibold text-warn" : "text-ink-soft"
            }`}
          >
            {refreshing
              ? "Refreshing…"
              : refreshFailed
                ? "Couldn't refresh. Check your connection and try again."
                : ""}
          </p>
          {tiles.length === 0 ? (
            <p className="text-sm text-ink-soft">
              {tvLoadFailed
                ? "Couldn't load the list. Tap Refresh to try again."
                : slideshow.count === 0
                  ? "Nothing is on the TV yet."
                  : "Tap Refresh to see them."}
            </p>
          ) : (
            <>
              <div
                data-testid="tv-list"
                className={`grid grid-cols-3 gap-2 ${refreshing ? "opacity-60" : ""}`}
                aria-busy={refreshing}
              >
                {tiles.map(({ photo, state }) => (
                  // One element per tile whatever its state, so a tile marked
                  // off keeps its image and nothing reloads or moves.
                  <button
                    key={photo.id}
                    type="button"
                    disabled={refreshing || state !== "live"}
                    onClick={() => void takeOffTv(photo)}
                    aria-label={
                      state === "off"
                        ? "Off the TV"
                        : `Take off the TV${photo.uploader_name ? `, photo from ${photo.uploader_name}` : ""}`
                    }
                    className={`relative block aspect-square w-full overflow-hidden rounded-sm ${state === "busy" ? "opacity-60" : ""}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={publicUrlFor(photo.storage_path)}
                      alt=""
                      loading="lazy"
                      className={`h-full w-full object-cover ${state === "off" ? "opacity-50 grayscale" : ""}`}
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-1 text-center text-[11px] font-bold text-white">
                      {state === "off" ? "Off the TV" : "Take off TV"}
                    </span>
                  </button>
                ))}
              </div>
              {liveCount(tiles) < slideshow.count && (
                <p className="mt-2.5 text-xs text-ink-faint">
                  Showing the newest {liveCount(tiles)} of {slideshow.count}. To find an
                  older one, open this page on a computer.
                </p>
              )}
            </>
          )}
        </div>

        {/* Desktop: playing order, oldest first */}
        <div className="hidden lg:block">
          <p className="mb-3.5 text-[12.5px] text-ink-faint">
            Ordered the same way it plays on the TV — oldest approved photo first.
          </p>
          {slideshow.items.length === 0 ? (
            <EmptySection
              waiting={desktop && slideshow.count > 0 && !(tvLast?.outcome === "empty" && tvLast.gen === gen)}
              failed={tvLast?.outcome === "failed" && tvLast.gen === gen}
              onRetry={() => setTvLast(null)}
              nothing="Nothing is live yet."
            />
          ) : (
            <>
            {/* Desktop */}
            <div className="hidden lg:block">
              <SelectionRow
                name="On the TV"
                label="Slideshow selection"
                selected={slideshowSelected.size}
                notShown={slideshowNote && slideshowNote.sel === slideshowSelectedRaw ? slideshowNote.n : 0}
                onSelectAll={selectAllShownSlideshow}
                onClear={() => setSlideshowSelected(new Set())}
              >
                <button
                  className="btn btn-primary btn-sm shrink-0"
                  onClick={async () => {
                    const result = await bulkPatch("removeFromSlideshow", slideshowSelected, slideshow.items);
                    setSlideshowSelected((cur) => selectionAfterBulk(cur, result));
                  }}
                >
                  Take off TV
                </button>
              </SelectionRow>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                {slideshow.items.map((photo) => (
                  <div key={photo.id} className="card flex flex-col overflow-hidden">
                    <div className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        ref={slideshowImgRef(photo.id)}
                        src={publicUrlFor(photo.storage_path)}
                        alt={photo.uploader_name ?? "Uploaded photo"}
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!cardReady("tv", photo.id)) return;
                          setSlideshowSelected((prev) => {
                            const next = new Set(prev);
                            if (next.has(photo.id)) next.delete(photo.id);
                            else next.add(photo.id);
                            return next;
                          });
                        }}
                        className={`pick absolute top-2 left-2 ${slideshowSelected.has(photo.id) ? "on" : ""}`}
                        aria-label="Select photo"
                      >
                        {slideshowSelected.has(photo.id) && (
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 L9 17 L20 6" /></svg>
                        )}
                      </button>
                    </div>
                    <div className="flex flex-col gap-2 p-3">
                      {photo.uploader_name && (
                        <span className="truncate text-xs text-ink-soft">
                          {photo.uploader_name}
                        </span>
                      )}
                      <button
                        disabled={busyIds.has(photo.id)}
                        onClick={() => {
                          if (cardReady("tv", photo.id)) void removeFromSlideshow(photo);
                        }}
                        className="btn btn-primary btn-sm w-full"
                      >
                        Take off TV
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {slideshow.items.length < slideshow.count && (
                <div className="mt-4 flex items-center justify-between border-t border-border-soft pt-4 text-[13px] text-ink-soft">
                  <span>
                    Showing 1–{slideshow.items.length} of {slideshow.count} on the TV
                  </span>
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={loadingMore.has("slideshow")}
                    onClick={loadMoreSlideshow}
                  >
                    {loadingMore.has("slideshow") ? "Loading…" : `Load ${SLIDESHOW_PAGE_SIZE} more`}
                  </button>
                </div>
              )}
            </div>
            </>
          )}
        </div>
      </section>

      {/* ---------------- Library ---------------- */}
      <section className={phoneOrder.library}>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="section-label">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 15 L8 10 L12 14 L16 10 L21 15" /><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" /></svg>
            Library · {library.count}
          </div>

          <div className="hidden flex-wrap items-center gap-2.5 lg:flex">
            <div className="relative">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--color-ink-faint)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"><circle cx="11" cy="11" r="7" /><path d="M21 21 L16.5 16.5" /></svg>
              <input
                className="input w-[220px] py-2 pl-8 text-[13.5px]"
                disabled={deleteRunning}
                placeholder="Search by name…"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  // On each keystroke, not at the debounce's commit.
                  setLibrarySelected(new Set());
                  setAllMatchingNow(null);
                }}
              />
            </div>
            <select
              className="select-chip appearance-none"
              aria-label="Uploaded"
              disabled={deleteRunning}
              value={filters.day ?? ""}
              onFocus={() => void fetchDays()}
              onChange={(e) => changeFilters({ day: e.target.value || null })}
            >
              <option value="">Uploaded: Any day</option>
              {(filters.day && !days.includes(filters.day) ? [...days, filters.day].sort() : days).map((d) => (
                <option key={d} value={d}>
                  Uploaded: {dayLabel(d)}
                </option>
              ))}
            </select>
            <select
              className="select-chip appearance-none"
              disabled={deleteRunning}
              value={filters.status}
              onChange={(e) =>
                changeFilters({ status: e.target.value as LibraryFilters["status"] })
              }
            >
              <option value="all">Status: All</option>
              <option value="approved">Status: Approved</option>
              <option value="rejected">Status: Rejected</option>
            </select>
            <select
              className="select-chip appearance-none"
              aria-label="Slideshow"
              disabled={deleteRunning}
              value={filters.slideshow}
              onChange={(e) =>
                changeFilters({ slideshow: e.target.value as LibraryFilters["slideshow"] })
              }
            >
              <option value="any">Slideshow: Any</option>
              <option value="yes">Slideshow: In</option>
              <option value="no">Slideshow: Not in</option>
            </select>
            <select
              className="select-chip appearance-none"
              disabled={deleteRunning}
              value={filters.sort}
              onChange={(e) =>
                changeFilters({ sort: e.target.value as LibraryFilters["sort"] })
              }
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
            <button
              type="button"
              disabled={deleteRunning}
              onClick={() => {
                setLibrarySelectMode((v) => !v);
                setLibrarySelected(new Set());
                setAllMatchingNow(null);
              }}
              className={`select-chip ${librarySelectMode ? "bg-ink text-white" : ""}`}
            >
              {!librarySelectMode && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 12 L11 15 L16 9" /></svg>
              )}
              {librarySelectMode ? "Cancel selection" : "Select"}
            </button>
            <p className="w-full text-right text-xs text-ink-faint">
              Days are in this device&apos;s local time.
            </p>
          </div>
        </div>

        {deleteNotice && (
          <div
            role="alert"
            className="mb-4 rounded-md border border-danger bg-white p-3 text-[13px] text-ink"
          >
            <div className="flex items-start gap-3">
              <p className="flex-1 font-semibold text-danger">
                {deleteNotice.summary}
              </p>
              <button
                type="button"
                onClick={() => setDeleteNotice(null)}
                className="shrink-0 px-1 text-lg leading-none text-ink-faint"
                aria-label="Dismiss"
              >
                &times;
              </button>
            </div>
            <ul className="mt-2 list-disc pl-5">
              {deleteNotice.reasons.map((r) => (
                <li key={r.reason}>
                  {r.count > 1 ? `${r.count} photos: ` : ""}
                  {r.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {library.items.length === 0 ? (
          <EmptySection
            waiting={desktop && library.count > 0 && !(libLast?.outcome === "empty" && libLast.gen === gen)}
            failed={libLast?.outcome === "failed" && libLast.gen === gen}
            onRetry={() => setLibLast(null)}
            nothing="Approved and rejected photos will show up here."
          />
        ) : (
          <>
            {/* Desktop */}
            <div className="hidden lg:block">
              {librarySelectMode && (
                <SelectionRow
                  name="Library"
                  label="Library selection"
                  selected={librarySelected.size}
                  notShown={libraryNote && libraryNote.sel === librarySelectedRaw ? libraryNote.n : 0}
                  onSelectAll={selectAllShownLibrary}
                  onClear={() => {
                    setLibrarySelected(new Set());
                    setAllMatchingNow(null);
                  }}
                  busy={matchingBusy}
                  progress={deleteRun}
                  offer={
                    !allMatchingActive &&
                    offerAllMatching({
                      owner,
                      selected: librarySelected.size,
                      // "Shown" is a photo whose image has loaded (US-63): after "Select
                      // all shown" that is what it selected, the rest are the note's.
                      shown:
                        libraryNote && libraryNote.sel === librarySelectedRaw
                          ? library.items.length - libraryNote.n
                          : library.items.length,
                      count: library.count,
                    })
                      ? { count: library.count, onClick: () => setAllMatchingNow({ filters }) }
                      : null
                  }
                  allMatching={
                    allMatchingActive
                      ? {
                          count: library.count,
                          note: "To put photos on the TV, select them on the page.",
                          actions: allMatchingActions(filters, owner)
                            .filter((a) => a !== "delete" || (owner && canDelete))
                            .map((a: MatchingAction) =>
                              a === "removeFromSlideshow"
                                ? {
                                    label: "Take off TV",
                                    tone: "primary" as const,
                                    onClick: () => void bulkAllMatching("removeFromSlideshow"),
                                  }
                                : a === "reject"
                                  ? {
                                      label: "Reject",
                                      tone: "plain" as const,
                                      onClick: () => void bulkAllMatching("reject"),
                                    }
                                  : {
                                      label: "Delete",
                                      tone: "danger" as const,
                                      onClick: () => void deleteAllMatching(),
                                    },
                            ),
                        }
                      : null
                  }
                >
                  <button
                    className="btn btn-primary btn-sm shrink-0"
                    onClick={async () => {
                      const result = await bulkPatch("removeFromSlideshow", librarySelected, library.items);
                      setLibrarySelected((cur) => selectionAfterBulk(cur, result));
                    }}
                  >
                    Take off TV
                  </button>
                  <button
                    className="btn btn-sm shrink-0 border border-white/35 bg-transparent text-white"
                    onClick={async () => {
                      const result = await bulkPatch("addToSlideshow", librarySelected, library.items);
                      setLibrarySelected((cur) => selectionAfterBulk(cur, result));
                    }}
                  >
                    Put back on TV
                  </button>
                  {canDelete && (
                    <button
                      className="btn btn-sm shrink-0 bg-danger text-white"
                      disabled={[...librarySelected].some((id) => busyIds.has(id))}
                      onClick={() => bulkDelete(librarySelected, library.items)}
                    >
                      {[...librarySelected].some((id) => busyIds.has(id))
                        ? "Deleting…"
                        : "Delete"}
                    </button>
                  )}
                </SelectionRow>
              )}

              {/* Feature 011 T4.7: a newest-first Library does not insert a fresh arrival at
                  its top (decisions elsewhere would shift the grid constantly); this line
                  counts them. Its height is reserved whether or not it has anything to
                  say, so it never pushes the grid. */}
              {filters.sort === "newest" && (
                <div className="mb-3 flex h-8 items-center">
                  {(library.fresh?.length ?? 0) > 0 && (
                    <button type="button" className="btn btn-outline btn-sm" disabled={deleteRunning} onClick={() => void showNewLibrary()}>
                      {library.fresh!.length} new · Show
                    </button>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                {library.items.map((photo) => (
                  <div
                    key={photo.id}
                    className={`card flex flex-col overflow-hidden ${photo.status === "rejected" ? "opacity-70" : ""}`}
                  >
                    <div className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        ref={libraryImgRef(photo.id)}
                        src={publicUrlFor(photo.storage_path)}
                        alt={photo.uploader_name ?? "Uploaded photo"}
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                      />
                      {librarySelectMode && (
                        <button
                          type="button"
                          disabled={deleteRunning}
                          onClick={() => {
                            if (!cardReady("lib", photo.id)) return;
                            // Unticking a card ends "all matching": a filtered write
                            // cannot express an exception.
                            setAllMatchingNow(null);
                            setLibrarySelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(photo.id)) next.delete(photo.id);
                              else next.add(photo.id);
                              return next;
                            });
                          }}
                          className={`pick absolute top-2 left-2 ${librarySelected.has(photo.id) ? "on" : ""}`}
                          aria-label="Select photo"
                        >
                          {librarySelected.has(photo.id) && (
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 L9 17 L20 6" /></svg>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="flex flex-col gap-2 p-3">
                      <span className={`badge ${photo.status === "approved" ? "badge-approved" : "badge-rejected"}`}>
                        {photo.status}
                      </span>
                      {photo.uploader_name && (
                        <span className="truncate text-xs text-ink-soft">
                          {photo.uploader_name}
                        </span>
                      )}
                      {photo.status === "approved" ? (
                        <>
                          <button
                            disabled={busyIds.has(photo.id) || deleteRunning}
                            onClick={() => {
                              if (!cardReady("lib", photo.id)) return;
                              void (photo.in_slideshow ? removeFromSlideshow(photo) : addToSlideshow(photo));
                            }}
                            className={`btn btn-sm w-full ${photo.in_slideshow ? "btn-primary" : "btn-outline"}`}
                          >
                            {photo.in_slideshow ? "Take off TV" : "Put back on TV"}
                          </button>
                          <div className="flex gap-2">
                            <button
                              disabled={busyIds.has(photo.id) || deleteRunning}
                              onClick={() => {
                                if (cardReady("lib", photo.id)) void reject(photo);
                              }}
                              className="btn btn-outline btn-sm flex-1"
                            >
                              Reject
                            </button>
                            {canDelete && (
                              <button
                                disabled={busyIds.has(photo.id) || deleteRunning}
                                onClick={() => {
                                  if (cardReady("lib", photo.id)) void deleteOne(photo);
                                }}
                                className="btn btn-danger-outline btn-sm flex-1"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          <button
                            disabled={busyIds.has(photo.id) || deleteRunning}
                            onClick={() => {
                              if (cardReady("lib", photo.id)) void restore(photo);
                            }}
                            className="btn btn-secondary btn-sm w-full"
                          >
                            Restore
                          </button>
                          {canDelete && (
                            <button
                              disabled={busyIds.has(photo.id) || deleteRunning}
                              onClick={() => {
                                if (cardReady("lib", photo.id)) void deleteOne(photo);
                              }}
                              className="btn btn-danger-outline btn-sm w-full"
                            >
                              Delete
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* The server's count alone: "N new · Show" explains the difference a fresh
                  arrival makes. Load more is hidden for a count generation once it has
                  returned nothing (Feature 012 T5R.5). */}
              {library.items.length < library.count && libraryExhaustedGen !== gen && (
                <div className="mt-4 flex items-center justify-between border-t border-border-soft pt-4 text-[13px] text-ink-soft">
                  <span>
                    Showing 1–{library.items.length} of {library.count}
                  </span>
                  <button
                    className="btn btn-outline btn-sm"
                    disabled={loadingMore.has("library") || deleteRunning}
                    onClick={loadMoreLibrary}
                  >
                    {loadingMore.has("library") ? "Loading…" : `Load ${LIBRARY_PAGE_SIZE} more`}
                  </button>
                </div>
              )}
            </div>

            {/* Mobile: read-only preview, nudge to desktop */}
            <div className="lg:hidden">
              <div className="mb-3 grid grid-cols-4 gap-1.5">
                {library.items.slice(0, 4).map((photo) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={photo.id}
                    src={publicUrlFor(photo.storage_path)}
                    alt=""
                    loading="lazy"
                    className={`aspect-square w-full rounded-sm object-cover ${photo.status === "rejected" ? "opacity-60 grayscale" : ""}`}
                  />
                ))}
              </div>
              <div className="card flex flex-col gap-1 p-3.5">
                <span className="text-[13px] font-semibold">
                  Open on a computer for the full library
                </span>
                <span className="text-xs text-ink-soft">
                  Search by name, filter by status or what&apos;s on the TV, sort, and bulk actions.
                </span>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
