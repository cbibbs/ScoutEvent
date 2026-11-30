"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { Photo } from "@/lib/supabase/types";
import { planAction } from "@/lib/review/actions";
import { decidePhoto, readBackStatus } from "@/lib/review/decidePhoto";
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
  const [q, setQ] = useState(() => initQueue(initialPhotos));
  const [busy, setBusy] = useState(false);
  const [tally, setTally] = useState(emptyTally);
  const counts = tallyView(tally);
  const [fetchFailed, setFetchFailed] = useState(false);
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
  const scheduleCountRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      void refreshCounts();
    }, COUNT_REFRESH_DEBOUNCE_MS);
  }, [refreshCounts]);

  useEffect(() => {
    return () => {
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
  // (design §7a, §7b).
  const loading = completion.phase === "loading";
  const cursor = q.cursor;
  useEffect(() => {
    if (!loading || fetchingRef.current) return;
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
        setQ((s) => appendPage(s, r.rows));
        // The walk may be ending: refresh what has arrived since, so the end
        // screen can always say (US-37).
        scheduleCountRefresh();
      } else {
        setFetchFailed(true);
      }
      fetchingRef.current = false;
    })();
  }, [loading, cursor, horizon, eventId, supabase, scheduleCountRefresh]);

  function publicUrlFor(path: string): string {
    return supabase.storage.from("photos").getPublicUrl(path).data.publicUrl;
  }

  const decide = useCallback(
    async (kind: "approve" | "reject") => {
      if (!current || busy) return;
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
    [current, busy, supabase, scheduleCountRefresh],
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
      if (e.key === "r" || e.key === "R") reject();
      else if (e.key === "a" || e.key === "A") approve();
      else if (e.key === "ArrowRight") skip();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, approve, reject, skip]);

  if (!horizon) {
    return (
      <div className="min-h-screen bg-ground">
        <div className="tartan-rule" />
        <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center">
          <h1 className="font-display text-2xl">Nothing to review</h1>
          <p className="text-sm text-ink-soft">
            There were no pending photos when you opened this.
          </p>
          <Link href={`/dashboard/${eventSlug}`} className="btn btn-outline">
            Back to grid
          </Link>
        </div>
      </div>
    );
  }

  const { pct: progressPct } = progressFigures({ batchTotal: total, remaining });

  return (
    <div className="flex min-h-screen flex-col bg-ground">
      <div className="tartan-rule" />

      <div className="flex items-center justify-between border-b border-border-soft bg-surface px-6 py-4">
        <Link
          href={`/dashboard/${eventSlug}`}
          className="flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5 L8 12 L15 19" /></svg>
          Exit to grid
        </Link>
        <div className="flex items-center gap-3.5">
          <span className="text-[12.5px] text-ink-soft">{tallyText(counts)}</span>
          <div className="h-1.5 w-[220px] overflow-hidden rounded-full bg-border-soft">
            <div
              className="h-full rounded-full"
              style={{
                width: `${progressPct}%`,
                background:
                  "linear-gradient(90deg, var(--color-accent), var(--color-primary))",
              }}
            />
          </div>
          <span className="badge bg-warn-tint text-warn">
            {remaining === null ? "Counting…" : `${remaining} of this batch still waiting`}
          </span>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-start gap-3 border-b border-border-soft bg-warn-tint px-6 py-2.5 text-[13px] font-semibold text-warn"
        >
          <p className="flex-1">{notice}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 px-1 text-lg leading-none"
            aria-label="Dismiss"
          >
            &times;
          </button>
        </div>
      )}

      {completion.phase === "complete" || completion.phase === "skippedRemain" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-14 text-center">
          {completion.phase === "complete" ? (
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-success-tint">
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="var(--color-success)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12 L9 17 L20 6" /></svg>
            </div>
          ) : (
            <div className="flex h-20 w-20 items-center justify-center rounded-full bg-warn-tint">
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="var(--color-warn)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6 V18" /><path d="M15 6 V18" /></svg>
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
          <div className="card flex items-center gap-7 px-7 py-5">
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
          {completion.phase === "skippedRemain" && (
            <div className="flex max-w-sm flex-col items-center gap-3">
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
                className="btn btn-outline"
              >
                Go through the {completion.skippedAvailable} you skipped
              </button>
            </div>
          )}
          <Link href={`/dashboard/${eventSlug}`} className="btn btn-secondary btn-lg">
            Back to grid
          </Link>
        </div>
      ) : current ? (
        <>
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-6">
            <div className="flex max-h-[65vh] w-full max-w-3xl items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={publicUrlFor(current.storage_path)}
                alt={current.uploader_name ?? "Pending photo"}
                className="max-h-[65vh] rounded-lg border border-border-soft object-contain shadow-lg"
              />
            </div>
            {current.uploader_name && (
              <p className="text-sm text-ink-soft">
                <span className="font-semibold text-ink">{current.uploader_name}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-3 px-6 pb-8">
            <div className="flex items-center gap-4">
              <button
                onClick={skip}
                disabled={busy}
                className="btn btn-ghost"
              >
                Skip for now
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12 H19" /><path d="M13 6 L19 12 L13 18" /></svg>
              </button>
              <button
                onClick={reject}
                disabled={busy}
                className="btn btn-outline btn-lg min-w-[168px] border-danger text-danger"
              >
                Reject
              </button>
              <button
                onClick={approve}
                disabled={busy}
                className="btn btn-secondary btn-lg min-w-[200px]"
              >
                Approve
              </button>
            </div>
            <div className="flex items-center gap-[18px] text-[12.5px] text-ink-faint">
              <span className="flex items-center gap-1.5">
                <kbd className="flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-raised px-1 text-[11px] font-bold text-ink-soft">R</kbd> Reject
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-raised px-1 text-[11px] font-bold text-ink-soft">A</kbd> Approve
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="flex h-5 min-w-5 items-center justify-center rounded border border-border bg-surface-raised px-1 text-[11px] font-bold text-ink-soft">→</kbd> Skip
              </span>
            </div>
          </div>
        </>
      ) : completion.phase === "fetchFailed" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-ink-soft">
          <p>Couldn&apos;t load more photos. Check your connection.</p>
          <button type="button" onClick={() => setFetchFailed(false)} className="btn btn-outline">
            Try again
          </button>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-sm text-ink-soft">
          Loading…
        </div>
      )}
    </div>
  );
}
