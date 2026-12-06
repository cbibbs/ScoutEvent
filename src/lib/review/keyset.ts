import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// Keyset paging over pending photos (Feature 009 design §7a). Offsets are
// positions in a result set that shrinks from the front as other reviewers
// decide photos, so `.range(items.length, …)` steps over still-pending rows.
// Paging by the last row held cannot. `(created_at, id)` because a burst of
// uploads shares a timestamp.
//
// Two `.or()` calls on one query are ANDed by PostgREST (supabase-js appends
// them as separate `or=` params), which is how cursor + horizon combine.

type Db = Pick<SupabaseClient<Database>, "from">;

export type Cursor = { created_at: string; id: string };

export const cursorOf = (p: Pick<Photo, "created_at" | "id">): Cursor => ({
  created_at: p.created_at,
  id: p.id,
});

/** Rows strictly after the cursor in (created_at, id) order. */
export function afterCursorFilter(c: Cursor): string {
  return `created_at.gt.${c.created_at},and(created_at.eq.${c.created_at},id.gt.${c.id})`;
}

/** Rows at or before the cursor — the complement of afterCursorFilter. */
export function atOrBeforeCursorFilter(c: Cursor): string {
  return `created_at.lt.${c.created_at},and(created_at.eq.${c.created_at},id.lte.${c.id})`;
}

/** Rows strictly before the cursor in (created_at, id) order (Feature 013 §6). */
export function beforeCursorFilter(c: Cursor): string {
  return `created_at.lt.${c.created_at},and(created_at.eq.${c.created_at},id.lt.${c.id})`;
}

export async function fetchPendingPage(
  supabase: Db,
  args: { eventId: string; after?: Cursor | null; horizon?: Cursor | null; limit: number },
): Promise<{ ok: true; rows: Photo[] } | { ok: false }> {
  let q = supabase
    .from("photos")
    .select("*")
    .eq("event_id", args.eventId)
    .eq("status", "pending");
  if (args.after) q = q.or(afterCursorFilter(args.after));
  if (args.horizon) q = q.or(atOrBeforeCursorFilter(args.horizon));
  const { data, error } = await q
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(args.limit)
    .returns<Photo[]>();
  if (error || !data) return { ok: false };
  return { ok: true, rows: data };
}

/**
 * The session horizon: the newest pending photo right now. `cursor` is null
 * when nothing is pending; a failed lookup is `{ ok: false }`, never "nothing".
 */
export async function newestPendingCursor(
  supabase: Db,
  eventId: string,
): Promise<{ ok: true; cursor: Cursor | null } | { ok: false }> {
  const { data, error } = await supabase
    .from("photos")
    .select("*")
    .eq("event_id", eventId)
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .returns<Photo[]>();
  if (error || !data) return { ok: false };
  return { ok: true, cursor: data.length > 0 ? cursorOf(data[0]) : null };
}

/**
 * Next page of pending photos after the last one held. Returns ONLY the newly
 * fetched rows: the caller appends them to its *current* state with
 * mergeLoaded, so a held row removed while the request was in flight cannot
 * come back with its old status.
 */
export async function loadMorePending(
  supabase: Db,
  eventId: string,
  held: Photo[],
  limit: number,
): Promise<{ ok: true; rows: Photo[] } | { ok: false }> {
  const last = held[held.length - 1];
  const r = await fetchPendingPage(supabase, {
    eventId,
    after: last ? cursorOf(last) : null,
    limit,
  });
  if (!r.ok) return { ok: false };
  const have = new Set(held.map((p) => p.id));
  return { ok: true, rows: r.rows.filter((p) => !have.has(p.id)) };
}

/** Append fetched rows to the current list, skipping any already held. */
export function mergeLoaded(current: Photo[], fetched: Photo[]): Photo[] {
  const have = new Set(current.map((p) => p.id));
  return [...current, ...fetched.filter((p) => !have.has(p.id))];
}

async function countPending(
  supabase: Db,
  eventId: string,
  filter?: string,
): Promise<number | null> {
  let q = supabase
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .eq("status", "pending");
  if (filter) q = q.or(filter);
  const { count, error } = await q;
  return error || typeof count !== "number" ? null : count;
}

/** Server count of pending photos at or before the horizon (the batch). */
export const countPendingThrough = (supabase: Db, eventId: string, horizon: Cursor) =>
  countPending(supabase, eventId, atOrBeforeCursorFilter(horizon));

/** Server count of pending photos that arrived after the horizon. */
export const countPendingSince = (supabase: Db, eventId: string, horizon: Cursor) =>
  countPending(supabase, eventId, afterCursorFilter(horizon));

/** Server count of every pending photo for the event. */
export const countPendingAll = (supabase: Db, eventId: string) =>
  countPending(supabase, eventId);
