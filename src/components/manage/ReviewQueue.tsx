"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Photo } from "@/lib/supabase/types";
import { planAction } from "@/lib/review/actions";
import {
  DECISION_DWELL_MS,
  decisionReady,
  photoLoadFor,
  type LoadRecord,
} from "@/lib/review/decisionRule";
import { decidePhoto, readBackStatus } from "@/lib/review/decidePhoto";
import { reviewKeyAction } from "@/lib/review/keys";
import { preloadTarget } from "@/lib/review/preload";
import {
  countPendingSince,
  countPendingThrough,
  fetchPendingPage,
  type Cursor,
} from "@/lib/review/keyset";
import {
  REVIEW_BATCH,
  appendPage,
  applyToTally,
  arrivalsText,
  classifyChange,
  completionState,
  currentOf,
  dropDecided,
  dropFromTally,
  elsewhereMessage,
  emptyTally,
  initQueue,
  pageWanted,
  progressFigures,
  reviewSkipped,
  skipCurrent,
  tallyText,
  tallyView,
} from "@/lib/review/session";
import { COUNT_REFRESH_DEBOUNCE_MS, POLL_FALLBACK_MS } from "./constants";

export function ReviewQueue({
  eventId,
  eventSlug,
  initialPhotos,
  horizon,
  batchTotal,
}: {
  eventId: string;
  eventSlug: string;
  /** null when the first fetch failed; the queue then fetches (and can retry) itself. */
  initialPhotos: Photo[] | null;
  /** Newest pending photo when the session opened; null if none were pending. */
  horizon: Cursor | null;
  /** Server count of pending photos at or before the horizon, at open. */
  batchTotal: number | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [q, setQ] = useState(() => initQueue(initialPhotos));
  const [busy, setBusy] = useState(false);
  const [tally, setTally] = useState(emptyTally);
  const counts = tallyView(tally);
  const [fetchFailed, setFetchFailed] = useState(false);
  // A background page read failed while photos were still held (Feature 015
  // §3): nothing is shown, and the next page's arrival clears it.
  const [backgroundFailed, setBackgroundFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Server counts (design §7c). Replaced wholesale on refresh, never incremented.
  const [remaining, setRemaining] = useState<number | null>(batchTotal);
  // If the count failed on the server, take the first successful one.
  const [total, setTotal] = useState<number | null>(batchTotal);
  const [newSince, setNewSince] = useState<number | null>(null);
  // Internal dedupe guard only — never read for rendering, so a ref (not
  // state) keeps this effect from needing a synchronous setState.
  const fetchingRef = useRef(false);
  // Photos this tab has written, so the realtime echo of our own decision is
  // not reported to us as "someone else decided it".
  const ownWritesRef = useRef(new Set<string>());
  const qRef = useRef(q);
  useEffect(() => {
    qRef.current = q;
  }, [q]);

  const current = currentOf(q);
  const currentId = current?.id;
  // Which <img> element has loaded or failed, and when (Feature 010 §3g). The
  // record belongs to one element, not to a photo id: a photo shown again
  // (skipped, then "Go through the N you skipped") is a new element, so its
  // 400 ms starts over. A record for any other element says nothing about the
  // one on screen, so it never needs resetting.
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadRec, setLoadRec] = useState<(LoadRecord & { el: HTMLImageElement }) | null>(null);
  const photoLoad = useMemo(
    () => photoLoadFor(loadRec && loadRec.el === imgEl ? loadRec : null, currentId),
    [loadRec, imgEl, currentId],
  );
  const markLoaded = useCallback((photoId: string, el: HTMLImageElement) => {
    // Read the clock here, not inside the updater, which must stay pure.
    const at = performance.now();
    // Idempotent: the ref callback below can run again for the same element.
    setLoadRec((r) =>
      r && r.el === el && r.load === "loaded" ? r : { photoId, el, load: "loaded", loadedAt: at },
    );
  }, []);
  const markFailed = useCallback((photoId: string, el: HTMLImageElement) => {
    setLoadRec((r) =>
      r && r.el === el && r.load === "failed" ? r : { photoId, el, load: "failed", loadedAt: null },
    );
  }, []);
  // The first photo's <img> is server-rendered and its load event can fire
  // before React hydrates, when no handler sees it: look at the element when
  // it mounts (design §3g, "one trap").
  const imgRef = useCallback(
    (el: HTMLImageElement | null) => {
      setImgEl(el);
      if (!el || !currentId || !el.complete) return;
      if (el.naturalWidth > 0) markLoaded(currentId, el);
      else markFailed(currentId, el);
    },
    [currentId, markLoaded, markFailed],
  );
  const completion = completionState(q, newSince, fetchFailed);

  const refreshCounts = useCallback(async () => {
    if (!horizon) return;
    const [through, since] = await Promise.all([
      countPendingThrough(supabase, eventId, horizon),
      countPendingSince(supabase, eventId, horizon),
    ]);
    if (through !== null) {
      setRemaining(through);
      setTotal((t) => t ?? through);
    }
    if (since !== null) setNewSince(since);
  }, [supabase, eventId, horizon]);

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // False once the screen has been left: a read that lands after that starts
  // no count read (Feature 015 T5.5).
  const alive = useRef(false);
  const scheduleCountRefresh = useCallback(() => {
    if (!alive.current) return;
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      void refreshCounts();
    }, COUNT_REFRESH_DEBOUNCE_MS);
  }, [refreshCounts]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, []);

  // Poll fallback for the counts, in case the socket drops (design §8).
  useEffect(() => {
    const id = setInterval(() => {
      void refreshCounts();
    }, POLL_FALLBACK_MS);
    return () => clearInterval(id);
  }, [refreshCounts]);

  // Realtime is the fast path for learning a photo was decided elsewhere;
  // the status precondition on every write is the guarantee (design §8, §6).
  useEffect(() => {
    const channel = supabase
      .channel(`review-photos-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "photos",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          const c = classifyChange(
            {
              eventType: payload.eventType,
              old: payload.old as { id?: string },
              new: payload.new as Partial<Photo>,
            },
            { currentId: currentOf(qRef.current)?.id, ownWrites: ownWritesRef.current },
          );
          const dropId = c.dropId;
          if (dropId) {
            setQ((s) => dropDecided(s, [dropId]));
            setTally((t) => dropFromTally(t, [dropId]));
            if (c.notify) setNotice(elsewhereMessage(c.status));
          }
          scheduleCountRefresh();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, supabase, scheduleCountRefresh]);

  // Page forward by keyset from the last row fetched, never past the horizon
  // (design §7a, §7b). The next page is read in the background once two or
  // fewer photos are left, and in the foreground when none are (Feature 015 §3).
  const wanted = pageWanted(q, { fetchFailed, backgroundFailed });
  const cursor = q.cursor;
  useEffect(() => {
    if (wanted === "none" || fetchingRef.current) return;
    fetchingRef.current = true;
    (async () => {
      const r = await fetchPendingPage(supabase, {
        eventId,
        after: cursor,
        horizon,
        limit: REVIEW_BATCH,
      });
      if (r.ok) {
        setFetchFailed(false);
        setBackgroundFailed(false);
        setQ((s) => appendPage(s, r.rows));
        // The walk may be ending: refresh what has arrived since, so the end
        // screen can always say (US-37).
        scheduleCountRefresh();
      } else if (qRef.current.queue.length === 0) {
        // The batch has run out: say so, as today.
        setFetchFailed(true);
      } else {
        // Photos are still held: stay silent, and try again when they run out.
        setBackgroundFailed(true);
      }
      fetchingRef.current = false;
    })();
  }, [wanted, cursor, horizon, eventId, supabase, scheduleCountRefresh]);

  function publicUrlFor(path: string): string {
    return supabase.storage.from("photos").getPublicUrl(path).data.publicUrl;
  }

  // Fetch the next photo's image ahead (Feature 015 §2). An image object that
  // is never put in the page, so the load record above cannot see it: the
  // decision rule's 400 ms starts when the photo's own <img> appears (§4).
  const preloadRef = useRef<HTMLImageElement | null>(null);
  const nextPhoto = preloadTarget(q, photoLoad.load);
  const nextPath = nextPhoto?.storage_path;
  useEffect(() => {
    if (!nextPath) return;
    const img = new Image();
    img.decoding = "async";
    img.src = supabase.storage.from("photos").getPublicUrl(nextPath).data.publicUrl;
    img.decode().catch(() => {});
    preloadRef.current = img; // kept so it is not collected mid-fetch
  }, [nextPath, supabase]);

  const decide = useCallback(
    async (kind: "approve" | "reject") => {
      if (!current || busy) return;
      // Only a photo that has loaded and been on screen briefly can be
      // decided, by button or by key. A tap before then is ignored without
      // any visual change (design §3g).
      if (!decisionReady(photoLoad, performance.now(), DECISION_DWELL_MS)) return;
      setBusy(true);
      setNotice(null);
      ownWritesRef.current.add(current.id);
      const plan = planAction(kind, current);
      const r = await decidePhoto(supabase, { photoId: current.id, ...plan });
      setBusy(false);
      if (r.outcome === "error") {
        // Stay on this photo: advancing would hide that nothing was saved.
        // (The id stays in ownWrites: if the write did commit and only the
        // response was lost, its realtime echo is still ours.)
        setNotice("Couldn't save that decision. Check your connection and try again.");
        return;
      }
      setQ((s) => dropDecided(s, [current.id]));
      // Refused decisions are not counted in this reviewer's own tally (design §6, §7c).
      setTally((t) =>
        applyToTally(t, { kind, photoId: current.id, outcome: r.outcome }),
      );
      if (r.outcome === "alreadyDecided") setNotice(elsewhereMessage(readBackStatus(r.current)));
      scheduleCountRefresh();
    },
    [current, busy, photoLoad, supabase, scheduleCountRefresh],
  );

  const approve = useCallback(() => decide("approve"), [decide]);
  const reject = useCallback(() => decide("reject"), [decide]);

  const skip = useCallback(() => {
    if (!current || busy) return;
    setNotice(null);
    setTally((t) => applyToTally(t, { kind: "skip", photoId: current.id, outcome: "applied" }));
    setQ((s) => skipCurrent(s));
    scheduleCountRefresh();
  }, [current, busy, scheduleCountRefresh]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!current) return;
      const action = reviewKeyAction(e);
      if (action === "reject") reject();
      else if (action === "approve") approve();
      else if (action === "skip") skip();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, approve, reject, skip]);

  const backToEvent = (
    <Link
      href={`/dashboard/${eventSlug}`}
      className="btn btn-secondary btn-lg min-h-12 w-full max-w-xs"
    >
      Back to event
    </Link>
  );

  if (!horizon) {
    return (
      <main className="focus-screen flex flex-col bg-ground">
        <div className="tartan-rule shrink-0" />
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto my-auto flex w-full max-w-md flex-col items-center gap-4 px-6 py-10 text-center">
            <h1 className="font-display text-2xl">Nothing to review</h1>
            <p className="text-sm text-ink-soft">
              There were no pending photos when you opened this.
            </p>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="btn btn-outline min-h-12 w-full max-w-xs"
            >
              Check again
            </button>
            {backToEvent}
          </div>
        </div>
      </main>
    );
  }

  const { pct: progressPct } = progressFigures({ batchTotal: total, remaining });
  const progressBar = (
    <div
      className="h-full rounded-full"
      style={{
        width: `${progressPct}%`,
        background: "linear-gradient(90deg, var(--color-accent), var(--color-primary))",
      }}
    />
  );
  const arrivals =
    (completion.phase === "complete" || completion.phase === "skippedRemain") &&
    completion.newSinceHorizon !== null &&
    completion.newSinceHorizon > 0
      ? completion.newSinceHorizon
      : 0;

  return (
    <main className="focus-screen flex flex-col overflow-hidden bg-ground">
      <div className="tartan-rule shrink-0" />

      {/* Top bar (design §3b, §3c). */}
      <header className="shrink-0 border-b border-border-soft bg-surface">
        <div className="flex items-center justify-between gap-3 px-3 py-2 lg:px-6 lg:py-4">
          <Link
            href={`/dashboard/${eventSlug}`}
            className="btn btn-outline min-h-11 shrink-0"
          >
            <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5 L8 12 L15 19" /></svg>
            Exit review
          </Link>
          {/* Phone: the two labelled figures, on two lines. */}
          <div className="flex min-w-0 flex-col items-end text-[12.5px] leading-snug text-ink-soft lg:hidden">
            <span className="font-semibold">
              {remaining === null ? "Counting…" : `${remaining} left in this batch`}
            </span>
            <span>{`You: ${counts.approved + counts.rejected} decided`}</span>
          </div>
          {/* Desktop: today's bar, its progress bar free to shrink. */}
          <div className="hidden min-w-0 items-center gap-3.5 lg:flex">
            <span className="text-[12.5px] text-ink-soft">{tallyText(counts)}</span>
            <div className="h-1.5 w-[220px] min-w-24 shrink overflow-hidden rounded-full bg-border-soft">
              {progressBar}
            </div>
            <span className="badge shrink-0 bg-warn-tint text-warn">
              {remaining === null ? "Counting…" : `${remaining} of this batch still waiting`}
            </span>
          </div>
        </div>
        <div className="h-1 w-full bg-border-soft lg:hidden">{progressBar}</div>
      </header>

      {completion.phase === "complete" || completion.phase === "skippedRemain" ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-xl flex-col items-center justify-center gap-5 px-4 py-6 text-center lg:gap-6 lg:py-14">
              {completion.phase === "complete" ? (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-success-tint lg:h-20 lg:w-20">
                  <svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--color-success)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 L9 17 L20 6" /></svg>
                </div>
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-warn-tint lg:h-20 lg:w-20">
                  <svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--color-warn)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6 V18" /><path d="M15 6 V18" /></svg>
                </div>
              )}
              <div>
                {completion.phase === "complete" ? (
                  <>
                    <h1 className="mb-2 font-display text-2xl">You&apos;re all caught up</h1>
                    <p className="text-sm text-ink-soft">
                      Nothing is left in the batch that was waiting when you started.
                      Other reviewers may have decided some of it.
                    </p>
                  </>
                ) : (
                  <>
                    <h1 className="mb-2 font-display text-2xl">
                      You&apos;ve been through the batch
                    </h1>
                    <p className="text-sm text-ink-soft">
                      {completion.skippedAvailable}{" "}
                      {completion.skippedAvailable === 1 ? "photo" : "photos"} you skipped
                      {" "}still {completion.skippedAvailable === 1 ? "needs" : "need"} a decision.
                      Other reviewers may have decided some of the rest.
                    </p>
                  </>
                )}
                <p className="mt-2 text-sm text-ink-soft">
                  {arrivalsText(completion.newSinceHorizon)}
                </p>
              </div>
              <div className="card flex w-full max-w-sm items-center justify-around gap-3 px-3 py-4 lg:w-auto lg:max-w-none lg:gap-7 lg:px-7 lg:py-5">
                <div className="flex flex-col items-center gap-1">
                  <span className="font-display text-[28px] text-success">{counts.approved}</span>
                  <span className="text-[12px] font-semibold tracking-wide text-ink-soft uppercase">Approved</span>
                </div>
                <div className="h-9 w-px bg-border" />
                <div className="flex flex-col items-center gap-1">
                  <span className="font-display text-[28px] text-danger">{counts.rejected}</span>
                  <span className="text-[12px] font-semibold tracking-wide text-ink-soft uppercase">Rejected</span>
                </div>
                <div className="h-9 w-px bg-border" />
                <div className="flex flex-col items-center gap-1">
                  <span className="font-display text-[28px] text-warn">{counts.skipped}</span>
                  <span className="text-[12px] font-semibold tracking-wide text-ink-soft uppercase">Skipped</span>
                </div>
              </div>
              {arrivals > 0 && (
                <button
                  type="button"
                  onClick={() => router.refresh()}
                  className="btn btn-primary btn-lg min-h-12 w-full max-w-xs"
                >
                  {arrivals === 1 ? "Review the 1 new photo" : `Review the ${arrivals} new photos`}
                </button>
              )}
              {completion.phase === "skippedRemain" && (
                <div className="flex w-full max-w-sm flex-col items-center gap-3">
                  <p className="text-[13px] text-ink-faint">
                    Skipped photos are still waiting in Needs Review — they weren&apos;t
                    approved or rejected.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setQ((s) => reviewSkipped(s));
                    }}
                    className="btn btn-outline min-h-12 w-full"
                  >
                    Go through the {completion.skippedAvailable} you skipped
                  </button>
                </div>
              )}
              {backToEvent}
            </div>
          </div>
        </div>
      ) : current ? (
        <>
          {/* The photo area takes everything between the top bar and the
              action bar; a notice shrinks it rather than moving the bar. */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
            <div className="flex min-h-0 flex-1 flex-col items-center px-2 pt-2 lg:px-6 lg:pt-6">
              <div className="relative flex min-h-0 w-full max-w-3xl flex-1 items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={current.id}
                  ref={imgRef}
                  src={publicUrlFor(current.storage_path)}
                  alt={current.uploader_name ?? "Pending photo"}
                  onLoad={(e) => markLoaded(current.id, e.currentTarget)}
                  onError={(e) => markFailed(current.id, e.currentTarget)}
                  className={`max-h-full max-w-full rounded-lg border border-border-soft object-contain lg:shadow-lg ${
                    photoLoad.load === "loaded" ? "" : "invisible"
                  }`}
                />
                {photoLoad.load === "loading" && (
                  <p className="absolute text-sm text-ink-soft">Loading photo…</p>
                )}
                {photoLoad.load === "failed" && (
                  <p className="absolute max-w-xs px-4 text-center text-sm text-ink-soft">
                    This photo didn&apos;t load. Skip it and someone can try again later.
                  </p>
                )}
              </div>
              {current.uploader_name && (
                <p className="w-full max-w-3xl shrink-0 truncate py-2 text-center text-sm">
                  <span className="font-semibold text-ink">{current.uploader_name}</span>
                </p>
              )}
            </div>
          </div>

          {/* Action bar (design §3d): Reject, Skip, Approve at every width. */}
          <div className="shrink-0 touch-manipulation border-t border-border-soft bg-surface px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6 lg:pb-8">
            <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto_1fr] items-center gap-2 lg:gap-4">
              <button
                onClick={reject}
                disabled={busy || photoLoad.load !== "loaded"}
                className="btn btn-outline btn-lg min-h-12 border-danger text-danger"
              >
                Reject
              </button>
              <button
                onClick={skip}
                disabled={busy}
                className="btn btn-ghost min-h-12 px-4"
              >
                <span className="lg:hidden">Skip</span>
                <span className="hidden lg:inline">Skip for now</span>
                <svg aria-hidden="true" className="hidden lg:block" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12 H19" /><path d="M13 6 L19 12 L13 18" /></svg>
              </button>
              <button
                onClick={approve}
                disabled={busy || photoLoad.load !== "loaded"}
                className="btn btn-secondary btn-lg min-h-12"
              >
                Approve
              </button>
            </div>
            <div className="mt-3 hidden items-center justify-center gap-[18px] text-[12.5px] text-ink-faint lg:pointer-fine:flex">
              <span className="flex items-center gap-1.5">
                <kbd className="flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-raised px-1 text-[11px] font-bold text-ink-soft">R</kbd> Reject
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-raised px-1 text-[11px] font-bold text-ink-soft">→</kbd> Skip
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-raised px-1 text-[11px] font-bold text-ink-soft">A</kbd> Approve
              </span>
            </div>
          </div>
        </>
      ) : completion.phase === "fetchFailed" ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-ink-soft">
            <p>Couldn&apos;t load more photos. Check your connection.</p>
            <button
              type="button"
              onClick={() => setFetchFailed(false)}
              className="btn btn-outline min-h-12"
            >
              Try again
            </button>
          </div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
          <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-ink-soft">
            Loading…
          </div>
        </div>
      )}
    </main>
  );
}

function NoticeBar({ notice, onDismiss }: { notice: string; onDismiss: () => void }) {
  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-2 border-b border-border-soft bg-warn-tint pl-3 text-[13px] font-semibold text-warn"
    >
      <p className="flex-1 py-2">{notice}</p>
      <button
        type="button"
        onClick={onDismiss}
        className="flex h-11 w-11 shrink-0 items-center justify-center text-lg leading-none"
        aria-label="Dismiss"
      >
        &times;
      </button>
    </div>
  );
}
