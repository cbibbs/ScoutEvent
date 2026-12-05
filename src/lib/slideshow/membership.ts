import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// What a slideshow refresh reads (Feature 014 design §2, §3, §7). I/O only; the
// rotation's rules are rotation.ts's.

type Db = Pick<SupabaseClient<Database>, "from">;

export const MEMBERSHIP_PAGE = 1000;
export const ROWS_BY_ID_CHUNK = 50;

type Failed = { ok: false };

/**
 * Every member, paged by id with a count on every page (design §2b). `columns`
 * is "id" or "*". A page that holds all its own count (which includes the `id >`
 * condition, so it counts what is left), or an empty one, ends the walk; a page
 * with no count fails it. The length of a page is never trusted, so a row cap
 * below MEMBERSHIP_PAGE means more pages, not a missed photo.
 */
async function pagedMembers<T extends { id: string }>(
  supabase: Db,
  eventId: string,
  columns: string,
  signal?: AbortSignal,
): Promise<{ ok: true; rows: T[] } | Failed> {
  const all: T[] = [];
  let last: string | null = null;
  try {
    for (;;) {
      let q = supabase
        .from("photos")
        .select(columns, { count: "exact" })
        .eq("event_id", eventId)
        .eq("status", "approved")
        .eq("in_slideshow", true);
      if (last !== null) q = q.gt("id", last);
      q = q.order("id").limit(MEMBERSHIP_PAGE);
      if (signal) q = q.abortSignal(signal);
      const { data, error, count } = (await q) as unknown as {
        data: T[] | null;
        error: unknown;
        count: number | null;
      };
      if (error || !data || typeof count !== "number") return { ok: false };
      all.push(...data);
      if (data.length === 0 || data.length >= count) return { ok: true, rows: all };
      last = data[data.length - 1].id;
    }
  } catch {
    return { ok: false };
  }
}

/** Every id approved and in the slideshow, paged by id with a count per page (§2b). */
export async function fetchMembershipIds(
  supabase: Db,
  eventId: string,
  signal?: AbortSignal,
): Promise<{ ok: true; ids: string[] } | Failed> {
  const r = await pagedMembers<{ id: string }>(supabase, eventId, "id", signal);
  return r.ok ? { ok: true, ids: r.rows.map((p) => p.id) } : r;
}

/** Full rows for these ids that are still approved and in the slideshow, 50 a request (§2c). */
export async function fetchSlideshowRows(
  supabase: Db,
  eventId: string,
  ids: string[],
  signal?: AbortSignal,
): Promise<{ ok: true; rows: Photo[] } | Failed> {
  const rows: Photo[] = [];
  try {
    for (let i = 0; i < ids.length; i += ROWS_BY_ID_CHUNK) {
      let q = supabase
        .from("photos")
        .select("*")
        .eq("event_id", eventId)
        .eq("status", "approved")
        .eq("in_slideshow", true)
        .in("id", ids.slice(i, i + ROWS_BY_ID_CHUNK));
      if (signal) q = q.abortSignal(signal);
      const { data, error } = (await q) as unknown as { data: Photo[] | null; error: unknown };
      if (error || !data) return { ok: false };
      rows.push(...data);
    }
  } catch {
    return { ok: false };
  }
  return { ok: true, rows };
}

/** Every member's full row, paged as §2b (§2a step 3, §3). */
export function fetchSlideshowAll(
  supabase: Db,
  eventId: string,
  signal?: AbortSignal,
): Promise<{ ok: true; rows: Photo[] } | Failed> {
  return pagedMembers<Photo>(supabase, eventId, "*", signal);
}

/** Listed ids the screen does not hold, in the order listed (each once). */
export function missingIds(held: ReadonlySet<string>, ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (held.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}
