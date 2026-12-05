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

/** `rows === null` means the first fetch failed: stay loading and let the client fetch. */
export function initQueue(rows: Photo[] | null, pageSize: number = REVIEW_BATCH): QueueState {
  if (rows === null)
    return { queue: [], skipped: [], cursor: null, exhausted: false, gone: new Set() };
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
  | { phase: "fetchFailed" }
  | { phase: "reviewing" }
  /** The walk is over but this reviewer's skipped photos are still waiting: not "done". */
  | { phase: "skippedRemain"; skippedAvailable: number; newSinceHorizon: number | null }
  | { phase: "complete"; newSinceHorizon: number | null };

export function completionState(
  s: QueueState,
  newSinceHorizon: number | null,
  fetchFailed = false,
): Completion {
  if (s.queue.length > 0) return { phase: "reviewing" };
  if (!s.exhausted) return { phase: fetchFailed ? "fetchFailed" : "loading" };
  if (s.skipped.length > 0)
    return { phase: "skippedRemain", skippedAvailable: s.skipped.length, newSinceHorizon };
  return { phase: "complete", newSinceHorizon };
}

/** US-37: the screen always says whether photographs have arrived since the horizon. */
export function arrivalsText(n: number | null): string {
  if (n === null) return "Checking whether new photos have arrived…";
  if (n === 0) return "No new photos have arrived since you started.";
  return `${n} new ${n === 1 ? "photo has" : "photos have"} arrived since you started.`;
}

/** The progress bar tracks work remaining in the batch (shared), not the private tally. */
export function progressFigures(a: {
  batchTotal: number | null;
  remaining: number | null;
}): {
  remaining: number | null;
  pct: number;
} {
  // Unknown (a count failed): show it as unknown, never as 100%.
  if (a.batchTotal === null || a.remaining === null) return { remaining: a.remaining, pct: 0 };
  if (a.batchTotal <= 0) return { remaining: a.remaining, pct: 100 };
  const pct = ((a.batchTotal - a.remaining) / a.batchTotal) * 100;
  return { remaining: a.remaining, pct: Math.min(100, Math.max(0, pct)) };
}

export type Tally = { approved: number; rejected: number; skipped: number };

export function tallyText(t: Tally): string {
  return `You: ${t.approved + t.rejected} decided (${t.approved} approved · ${t.rejected} rejected · ${t.skipped} skipped)`;
}

// This reviewer's private tally. Counts photos, not button presses: a
// refused or failed decision counts nothing, and a skipped photo leaves the
// skipped count once it is no longer waiting on this reviewer.
export type TallyState = {
  approved: number;
  rejected: number;
  skippedIds: ReadonlySet<string>;
};
export const emptyTally = (): TallyState => ({
  approved: 0,
  rejected: 0,
  skippedIds: new Set(),
});
export function applyToTally(
  t: TallyState,
  ev: {
    kind: "approve" | "reject" | "skip";
    photoId: string;
    outcome: "applied" | "alreadyDecided" | "error";
  },
): TallyState {
  if (ev.outcome === "error") return t;
  const without = new Set(t.skippedIds);
  without.delete(ev.photoId);
  if (ev.kind === "skip") return { ...t, skippedIds: new Set(t.skippedIds).add(ev.photoId) };
  if (ev.outcome === "alreadyDecided") return { ...t, skippedIds: without };
  return {
    approved: t.approved + (ev.kind === "approve" ? 1 : 0),
    rejected: t.rejected + (ev.kind === "reject" ? 1 : 0),
    skippedIds: without,
  };
}
/** Photos dropped from the batch (decided elsewhere) leave the skipped count. */
export function dropFromTally(t: TallyState, ids: readonly string[]): TallyState {
  const skippedIds = new Set(t.skippedIds);
  for (const id of ids) skippedIds.delete(id);
  return { ...t, skippedIds };
}
export const tallyView = (t: TallyState): Tally => ({
  approved: t.approved,
  rejected: t.rejected,
  skipped: t.skippedIds.size,
});

/**
 * Classify a realtime `photos` change for the review queue: which photo (if
 * any) leaves the batch, and whether the reviewer should be told. The echo of
 * this tab's own write drops the photo silently.
 */
export function classifyChange(
  ev: { eventType: string; old?: { id?: string } | null; new?: Partial<Photo> | null },
  ctx: { currentId: string | undefined; ownWrites: ReadonlySet<string> },
): { dropId: string | null; status: PhotoStatus | "deleted" | null; notify: boolean } {
  let dropId: string | null = null;
  let status: PhotoStatus | "deleted" | null = null;
  if (ev.eventType === "DELETE") {
    dropId = ev.old?.id ?? null;
    status = "deleted";
  } else if (ev.new?.id && ev.new.status && ev.new.status !== "pending") {
    dropId = ev.new.id;
    status = ev.new.status;
  }
  if (!dropId) return { dropId: null, status: null, notify: false };
  return {
    dropId,
    status,
    notify: dropId === ctx.currentId && !ctx.ownWrites.has(dropId),
  };
}

/** Notice shown when a decision was refused, or a realtime event says so. */
export function elsewhereMessage(status: PhotoStatus | "deleted" | null): string {
  if (status === "deleted") return "That photo was deleted by someone else.";
  if (status === "approved" || status === "rejected")
    return `Already decided by someone else (${status}).`;
  return "Already decided by someone else.";
}

/** §3: fetch the next batch when this many or fewer photos are left. */
export const PREFETCH_AT = 2;

/** §3: whether the queue wants its next page now, and how. */
export function pageWanted(
  q: QueueState,
  opts: { fetchFailed: boolean; backgroundFailed: boolean },
): "none" | "background" | "foreground" {
  if (q.exhausted) return "none";
  const left = q.queue.length;
  if (left === 0) return opts.fetchFailed ? "none" : "foreground";
  if (left <= PREFETCH_AT && !opts.backgroundFailed) return "background";
  return "none";
}
