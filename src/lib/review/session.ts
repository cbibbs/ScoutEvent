import type { Photo, PhotoStatus } from "@/lib/supabase/types";
import { cursorOf, type Cursor } from "./keyset";

// Pure state for the one-at-a-time review session (Feature 009 design §7,
// §8). The component is thin wiring over this: it dispatches fetch results,
// realtime events and the reviewer's actions, and renders what comes back.

/** Rows fetched per keyset page. A page shorter than this means the walk is over. */
export const REVIEW_BATCH = 10;

export type QueueState = {
  /** Pending photos still to look at, oldest first. `queue[0]` is on screen. */
  queue: Photo[];
  /** Skipped by this reviewer; still pending, so still part of the batch. */
  skipped: Photo[];
  /** Last row *fetched* — the keyset position. Survives that row being dropped. */
  cursor: Cursor | null;
  /** The keyset walk returned a short page: nothing further at or before the horizon. */
  exhausted: boolean;
  /** Ids known decided (by anyone). Keeps an in-flight fetch from resurrecting them. */
  gone: ReadonlySet<string>;
};

export function initQueue(rows: Photo[], pageSize: number = REVIEW_BATCH): QueueState {
  return {
    queue: rows,
    skipped: [],
    cursor: rows.length > 0 ? cursorOf(rows[rows.length - 1]) : null,
    exhausted: rows.length < pageSize,
    gone: new Set(),
  };
}

export const currentOf = (s: QueueState): Photo | undefined => s.queue[0];

export function appendPage(
  s: QueueState,
  rows: Photo[],
  pageSize: number = REVIEW_BATCH,
): QueueState {
  const held = new Set([...s.queue, ...s.skipped].map((p) => p.id));
  const fresh = rows.filter((r) => !held.has(r.id) && !s.gone.has(r.id));
  return {
    ...s,
    queue: [...s.queue, ...fresh],
    cursor: rows.length > 0 ? cursorOf(rows[rows.length - 1]) : s.cursor,
    exhausted: rows.length < pageSize,
  };
}

export function skipCurrent(s: QueueState): QueueState {
  const [head, ...rest] = s.queue;
  if (!head) return s;
  return { ...s, queue: rest, skipped: [...s.skipped, head] };
}

/**
 * Remove photos decided by anyone (this reviewer's own write, or someone
 * else's, learned by realtime). Idempotent — the echo of our own write arrives
 * after we have already removed it.
 */
export function dropDecided(s: QueueState, ids: readonly string[]): QueueState {
  if (ids.length === 0) return s;
  const drop = new Set(ids);
  return {
    ...s,
    queue: s.queue.filter((p) => !drop.has(p.id)),
    skipped: s.skipped.filter((p) => !drop.has(p.id)),
    gone: new Set([...s.gone, ...ids]),
  };
}

export function isCurrentDisplaced(s: QueueState, ids: readonly string[]): boolean {
  const cur = currentOf(s);
  return !!cur && ids.includes(cur.id);
}

export function reviewSkipped(s: QueueState): QueueState {
  return { ...s, queue: s.skipped, skipped: [] };
}

export type Completion =
  | { phase: "loading" }
  | { phase: "reviewing" }
  | {
      phase: "complete";
      /** Photos this reviewer skipped that may still be pending. */
      skippedAvailable: number;
      /** Pending photos that arrived after the horizon; null if unknown. */
      newSinceHorizon: number | null;
    };

export function completionState(s: QueueState, newSinceHorizon: number | null): Completion {
  if (s.queue.length > 0) return { phase: "reviewing" };
  if (!s.exhausted) return { phase: "loading" };
  return { phase: "complete", skippedAvailable: s.skipped.length, newSinceHorizon };
}

/** The progress bar tracks work remaining in the batch (shared), not the private tally. */
export function progressFigures(a: { batchTotal: number; remaining: number }): {
  remaining: number;
  pct: number;
} {
  if (a.batchTotal <= 0) return { remaining: a.remaining, pct: 100 };
  const pct = ((a.batchTotal - a.remaining) / a.batchTotal) * 100;
  return { remaining: a.remaining, pct: Math.min(100, Math.max(0, pct)) };
}

export type Tally = { approved: number; rejected: number; skipped: number };

export function tallyText(t: Tally): string {
  return `You: ${t.approved + t.rejected} decided (${t.approved} approved · ${t.rejected} rejected · ${t.skipped} skipped)`;
}

/** Notice shown when a decision was refused, or a realtime event says so. */
export function elsewhereMessage(status: PhotoStatus | "deleted" | null): string {
  if (status === "deleted") return "That photo was deleted by someone else.";
  if (status === "approved" || status === "rejected")
    return `Already decided by someone else (${status}).`;
  return "Already decided by someone else.";
}
