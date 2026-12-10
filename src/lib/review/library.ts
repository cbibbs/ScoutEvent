import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";
import { instantOf } from "@/lib/instant";
import { afterCursorFilter, beforeCursorFilter, type Cursor } from "./keyset";

// The Library's set, defined once (Feature 013 design §2, §8). Every Library
// read and the all-matching write go through `narrowToLibrary`; its client-side
// mirror is `matchesLibrary`, and a test makes them agree row by row.

type Db = Pick<SupabaseClient<Database>, "from">;

export type LibraryFilters = {
  status: "all" | "approved" | "rejected";
  slideshow: "any" | "yes" | "no";
  search: string;
  sort: "newest" | "oldest";
  /** A local calendar day, "YYYY-MM-DD", or null for any day (P5). */
  day: string | null;
};

export const defaultLibraryFilters: LibraryFilters = {
  status: "all",
  slideshow: "any",
  search: "",
  sort: "newest",
  day: null,
};

// ---- Days (§2b) -----------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0");

function dayParts(day: string): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y, m, d];
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** [from, to): local midnight to the next local midnight, as ISO instants. */
export function localDayRange(day: string): { from: string; to: string } {
  const [y, m, d] = dayParts(day);
  // Local `Date` arithmetic, so a clock change gives a 23- or 25-hour day.
  return {
    from: new Date(y, m - 1, d).toISOString(),
    to: new Date(y, m - 1, d + 1).toISOString(),
  };
}

/** The local calendar day of an instant, parsed as Feature 011 §2 does. "" if it does not parse. */
export function localDayOf(instant: string): string {
  const t = instantOf(instant);
  return t === null ? "" : dayKey(new Date(t));
}

/** Each local day from first to last, in order, at most `max` (the latest ones). */
export function daysBetween(first: string, last: string, max = 31): string[] {
  const [y1, m1, d1] = dayParts(first);
  const [y2, m2, d2] = dayParts(last);
  const days: string[] = [];
  // Dates built from (y, m, d + i) in local time, never by adding 24 hours.
  const end = new Date(y2, m2 - 1, d2);
  for (let i = 0; ; i++) {
    const d = new Date(y1, m1 - 1, d1 + i);
    if (d > end) break;
    days.push(dayKey(d));
  }
  return days.length > max ? days.slice(days.length - max) : days;
}

// ---- Search (§2c) ---------------------------------------------------------

/** What the search is compared with: trimmed, and without `*`, which PostgREST reads as `%`. */
function searchWords(search: string): string {
  return search.trim().replace(/\*/g, "");
}

/** A literal ILIKE pattern for the search, or null for none (§2c). */
export function likeTerm(search: string): string | null {
  const s = searchWords(search);
  if (!s) return null;
  return `%${s.replace(/[\\%_]/g, "\\$&")}%`;
}

// ---- The set (§2a) --------------------------------------------------------

type Chain = {
  eq(column: string, value: unknown): Chain;
  neq(column: string, value: unknown): Chain;
  ilike(column: string, pattern: string): Chain;
  gte(column: string, value: unknown): Chain;
  lt(column: string, value: unknown): Chain;
};

/** The only definition of the Library's set for one event (§2a). Event first. */
export function narrowToLibrary<Q>(q: Q, eventId: string, f: LibraryFilters): Q {
  // `Q` is supabase-js's filter builder, whose methods are generic over the
  // table's columns; it is narrowed here through the few it needs, by name.
  let r = (q as unknown as Chain).eq("event_id", eventId).neq("status", "pending");
  if (f.status !== "all") r = r.eq("status", f.status);
  if (f.slideshow !== "any") r = r.eq("in_slideshow", f.slideshow === "yes");
  const like = likeTerm(f.search);
  if (like) r = r.ilike("uploader_name", like);
  if (f.day) {
    const { from, to } = localDayRange(f.day);
    r = r.gte("created_at", from).lt("created_at", to);
  }
  return r as unknown as Q;
}

/** Its client-side mirror, for live updates. */
export function matchesLibrary(p: Photo, f: LibraryFilters): boolean {
  if (p.status === "pending") return false;
  if (f.status !== "all" && p.status !== f.status) return false;
  if (f.slideshow !== "any" && p.in_slideshow !== (f.slideshow === "yes")) return false;
  const words = searchWords(f.search).toLowerCase();
  if (words && !(p.uploader_name ?? "").toLowerCase().includes(words)) return false;
  if (f.day && localDayOf(p.created_at) !== f.day) return false;
  return true;
}

/** Keyset condition for "Load more" in the Library's sort (§6). */
export function libraryAfter(last: Cursor, sort: LibraryFilters["sort"]): string {
  return sort === "newest" ? beforeCursorFilter(last) : afterCursorFilter(last);
}

// ---- All matching (§4) ----------------------------------------------------

export type MatchingAction = "removeFromSlideshow" | "reject" | "delete";

/**
 * What "all matching" may offer under these filters (P1, P2). Only actions that
 * take photos off the screen; never Approve, Restore or Add. Delete is Phase B
 * and is not offered yet.
 */
export function allMatchingActions(f: LibraryFilters, owner: boolean): MatchingAction[] {
  if (!owner) return [];
  const out: MatchingAction[] = [];
  if (f.status !== "rejected" && f.slideshow !== "no") out.push("removeFromSlideshow");
  if (f.status !== "rejected") out.push("reject");
  return out;
}

/** The filters in words, for the confirmation (§4e). */
export function describeFilters(f: LibraryFilters, dayLabel: (day: string) => string): string {
  const parts: string[] = [];
  if (f.day) parts.push(`Uploaded ${dayLabel(f.day)}`);
  if (f.status === "approved") parts.push("Approved");
  if (f.status === "rejected") parts.push("Rejected");
  if (f.slideshow === "yes") parts.push("On the TV");
  if (f.slideshow === "no") parts.push("Off the TV");
  // What is searched: trimmed, without the `*` likeTerm drops.
  const words = searchWords(f.search);
  if (words) parts.push(`Name contains “${words}”`);
  return parts.length > 0 ? parts.join(" · ") : "Every photo in the Library";
}

const photos = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** The confirmation sentence (§4e, §7). */
export function confirmMatching(
  a: MatchingAction,
  count: number,
  filters: string,
  /** How many photos match the filters, when more than `count` (§4e, amended). */
  matching?: number,
): string {
  const already = matching !== undefined && matching > count ? ` (${matching - count} of the ${matching} matching already are.)` : "";
  switch (a) {
    case "removeFromSlideshow":
      return `Take ${photos(count)} off the TV? (${filters}.) They stay approved and in the Library. Putting them back is done a page at a time.${already}`;
    case "reject":
      return `Reject ${photos(count)}? (${filters}.) They leave the TV. Restoring them is done a page at a time.${already}`;
    case "delete":
      return `Permanently delete ${photos(count)} (${filters})? Their original files are deleted too. This cannot be undone.${already}`;
  }
}

/** The result sentence (§4e). `changed` is null when the server sent no count. */
export function describeMatching(
  a: MatchingAction,
  confirmed: number,
  changed: number | null,
): string {
  if (changed === null) return "Done. The counts below are up to date.";
  const base =
    a === "removeFromSlideshow"
      ? `Took ${photos(changed)} off the TV`
      : a === "reject"
        ? `Rejected ${photos(changed)}`
        : `Deleted ${photos(changed)}`;
  if (changed < confirmed) return `${base}; ${confirmed - changed} had already changed.`;
  if (changed > confirmed) return `${base}; ${changed - confirmed} more had matched by then.`;
  return `${base}.`;
}

// ---- The days the Library offers (§2b) -----------------------------------

/** The earliest and latest Library photo, as local days (§2b). */
export async function fetchLibraryDays(
  supabase: Db,
  eventId: string,
): Promise<{ ok: true; days: string[] } | { ok: false }> {
  const edge = async (ascending: boolean) => {
    const { data, error } = await narrowToLibrary(
      supabase.from("photos").select("created_at"),
      eventId,
      defaultLibraryFilters,
    )
      .order("created_at", { ascending })
      .limit(1)
      .returns<Pick<Photo, "created_at">[]>();
    if (error || !data) return null;
    return data;
  };
  const [first, last] = await Promise.all([edge(true), edge(false)]);
  if (!first || !last) return { ok: false };
  if (first.length === 0 || last.length === 0) return { ok: true, days: [] };
  const a = localDayOf(first[0].created_at);
  const b = localDayOf(last[0].created_at);
  if (!a || !b) return { ok: false };
  return { ok: true, days: daysBetween(a, b) };
}

// ---- Delete all matching: Phase B (§7) ------------------------------------

export const MATCHING_PAGE = 500;

/** Every matching row, paged by id with a count per page (§7b B2). */
export async function fetchMatchingRows(
  supabase: Db,
  eventId: string,
  f: LibraryFilters,
): Promise<{ ok: true; rows: Photo[] } | { ok: false }> {
  void [supabase, eventId, f];
  throw new Error("not implemented");
}

/** Which of these ids still match, event first; null when the read fails (§7b B3). */
export async function matchingIds(
  supabase: Db,
  eventId: string,
  f: LibraryFilters,
  ids: string[],
): Promise<Set<string> | null> {
  void [supabase, eventId, f, ids];
  throw new Error("not implemented");
}

/** The prompt (§7b B4, B5). */
export function deleteConfirmation(count: number, filters: string, onTv: number): string {
  void [count, filters, onTv];
  throw new Error("not implemented");
}

/** Whether the typed answer is the count; spaces and commas ignored (§7b B4). */
export function typedCount(typed: string | null, count: number): boolean {
  void [typed, count];
  throw new Error("not implemented");
}

/** The result sentence (§7e). */
export function describeDeleteMatching(a: {
  confirmed: number;
  deleted: number;
  skipped: number;
  failed: number;
}): string {
  void [a];
  throw new Error("not implemented");
}
