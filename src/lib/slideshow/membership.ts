import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// What a slideshow refresh reads (Feature 014 design §2, §3, §7). I/O only; the
// rotation's rules are rotation.ts's.

type Db = Pick<SupabaseClient<Database>, "from">;

export const MEMBERSHIP_PAGE = 1000;
export const ROWS_BY_ID_CHUNK = 50;
/** At most this many chunks a refresh, read in parallel; the rest join at later refreshes (design §2c, T5.2a). */
export const MAX_ROWS_CHUNKS = 2;

type Failed = { ok: false };

/**
 * Every member, paged by id with a count on every page (design §2b). `columns`
 * is "id" or "*". A page that holds all its own count (which includes the `id >`
 * condition, so it counts what is left), ends the walk; an empty page ends it only
 * when that count is 0, and fails it otherwise; a page with no finite count fails it. The length of a page is never trusted, so a row cap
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
  // The walk's bound: ceil(count / the size a page actually came back at) + 1, from the
  // first page, so a service cap below MEMBERSHIP_PAGE means more pages, not a failure.
  let maxPages = Infinity;
  try {
    for (let page = 1; ; page++) {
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
      if (error || !data || typeof count !== "number" || !Number.isFinite(count)) return { ok: false };
      if (data.length === 0) {
        // The count says what is left after `last`: an empty page ends the walk only if none is.
        return count === 0 ? { ok: true, rows: all } : { ok: false };
      }
      const newLast = data[data.length - 1].id;
      if (last !== null && !(newLast > last)) return { ok: false }; // the id did not advance
      if (page === 1) maxPages = Math.ceil(count / data.length) + 1;
      all.push(...data);
      if (data.length >= count) return { ok: true, rows: all };
      if (page >= maxPages) return { ok: false };
      last = newLast;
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

/** Full rows for the first 100 of these ids that are still approved and in the slideshow, 2 requests of 50 in parallel (§2c, T5.2a). */
export async function fetchSlideshowRows(
  supabase: Db,
  eventId: string,
  ids: string[],
  signal?: AbortSignal,
): Promise<{ ok: true; rows: Photo[] } | Failed> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length && chunks.length < MAX_ROWS_CHUNKS; i += ROWS_BY_ID_CHUNK) {
    chunks.push(ids.slice(i, i + ROWS_BY_ID_CHUNK));
  }
  try {
    const answers = await Promise.all(
      chunks.map(async (chunk) => {
        let q = supabase
          .from("photos")
          .select("*")
          .eq("event_id", eventId)
          .eq("status", "approved")
          .eq("in_slideshow", true)
          .in("id", chunk);
        if (signal) q = q.abortSignal(signal);
        return (await q) as unknown as { data: Photo[] | null; error: unknown };
      }),
    );
    const rows: Photo[] = [];
    for (const { data, error } of answers) {
      if (error || !data) return { ok: false };
      rows.push(...data);
    }
    return { ok: true, rows };
  } catch {
    return { ok: false };
  }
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
