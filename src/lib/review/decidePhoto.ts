import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo, PhotoStatus } from "@/lib/supabase/types";
import { planAction } from "./actions";
import { narrowToLibrary, type LibraryFilters } from "./library";

// The one module that writes a photo's moderation status (Feature 009
// design §6). Every write carries `.eq("status", expected)`: Postgres checks
// it inside the UPDATE under the row lock, so two simultaneous decisions
// cannot both succeed. Zero returned rows means somebody else decided first.
//
// Delete is deliberately NOT here and carries no precondition (see
// deletePhotos.ts, design §6).

type Db = Pick<SupabaseClient<Database>, "from">;

export type DecisionPatch = Partial<Pick<Photo, "status" | "in_slideshow">>;

/**
 * What a refused write found when it looked again. "gone" is a confirmed
 * absence; "unknown" means the read itself failed — the two must never be
 * conflated, or a network blip reads as "deleted".
 */
export type ReadBack =
  | { state: "row"; photo: Photo }
  | { state: "gone" }
  | { state: "unknown" };

export type DecideResult =
  | { outcome: "applied"; photo: Photo }
  | { outcome: "alreadyDecided"; current: ReadBack }
  | { outcome: "error"; message: string };

/** What a refusal notice should name: a status, "deleted", or null if unknown. */
export function readBackStatus(r: ReadBack): PhotoStatus | "deleted" | null {
  if (r.state === "row") return r.photo.status;
  return r.state === "gone" ? "deleted" : null;
}

export async function decidePhoto(
  supabase: Db,
  args: { photoId: string; expected: PhotoStatus; patch: DecisionPatch },
): Promise<DecideResult> {
  const { data, error } = await supabase
    .from("photos")
    .update(args.patch)
    .eq("id", args.photoId)
    .eq("status", args.expected)
    .select()
    .returns<Photo[]>();
  if (error) return { outcome: "error", message: error.message };
  if (data && data.length > 0) return { outcome: "applied", photo: data[0] };

  // Refused: read the row back so the caller can say what it was decided as.
  const { data: current, error: readError } = await supabase
    .from("photos")
    .select("*")
    .eq("id", args.photoId)
    .maybeSingle<Photo>();
  if (readError) return { outcome: "alreadyDecided", current: { state: "unknown" } };
  return {
    outcome: "alreadyDecided",
    current: current ? { state: "row", photo: current } : { state: "gone" },
  };
}

export type BulkDecideResult =
  | {
      outcome: "ok";
      applied: Photo[];
      alreadyDecided: number;
      /** The refused rows as they stand now; ids with no row are in goneIds. */
      refused:
        | { state: "read"; rows: Photo[]; goneIds: string[] }
        | { state: "unknown" };
    }
  | { outcome: "error"; message: string };

export async function decidePhotos(
  supabase: Db,
  args: { ids: string[]; expected: PhotoStatus; patch: DecisionPatch },
): Promise<BulkDecideResult> {
  if (args.ids.length === 0)
    return {
      outcome: "ok",
      applied: [],
      alreadyDecided: 0,
      refused: { state: "read", rows: [], goneIds: [] },
    };
  const { data, error } = await supabase
    .from("photos")
    .update(args.patch)
    .in("id", args.ids)
    .eq("status", args.expected)
    .select()
    .returns<Photo[]>();
  if (error) return { outcome: "error", message: error.message };
  const applied = data ?? [];
  // Counted from what the server says it wrote, never from the selection size.
  const wrote = new Set(applied.map((p) => p.id));
  const refusedIds = args.ids.filter((id) => !wrote.has(id));
  if (refusedIds.length === 0)
    return {
      outcome: "ok",
      applied,
      alreadyDecided: 0,
      refused: { state: "read", rows: [], goneIds: [] },
    };
  // Read the refused rows back, as the single-photo path does, so the caller
  // can show what they became rather than leave stale cards on screen.
  const { data: rows, error: readError } = await supabase
    .from("photos")
    .select("*")
    .in("id", refusedIds)
    .returns<Photo[]>();
  const base = { outcome: "ok" as const, applied, alreadyDecided: refusedIds.length };
  if (readError || !rows) return { ...base, refused: { state: "unknown" } };
  const found = new Set(rows.map((p) => p.id));
  return {
    ...base,
    refused: {
      state: "read",
      rows,
      goneIds: refusedIds.filter((id) => !found.has(id)),
    },
  };
}

/** Sentence for a bulk outcome; null when nothing was selected. */
export function describeBulk(
  verb: string,
  applied: number,
  alreadyDecided: number,
): string | null {
  const cap = verb.charAt(0).toUpperCase() + verb.slice(1);
  if (applied === 0 && alreadyDecided === 0) return null;
  if (alreadyDecided === 0) return `${cap} ${applied}.`;
  if (applied === 0)
    return `Nothing was ${verb}; all ${alreadyDecided} had already been decided by someone else.`;
  return `${cap} ${applied}; ${alreadyDecided} had already been decided by someone else.`;
}

/**
 * Remove from slideshow or Reject for every photo of this event that the
 * Library's filters select, in one filtered update (Feature 013 design §4d).
 * Never approves, restores or adds (P1).
 */
export async function decideMatching(
  supabase: Db,
  args: { eventId: string; filters: LibraryFilters; action: "removeFromSlideshow" | "reject" },
): Promise<{ outcome: "ok"; changed: number | null } | { outcome: "error"; message: string }> {
  const { patch } = planAction(args.action, { status: "approved" });
  // The event first, then the Library's filters, then the expected status: the
  // precondition is part of the filter, so a photo someone else has already
  // changed is simply not matched (Feature 009 §6). No `.select()`: the count
  // is the server's, and no response is capped.
  let q = narrowToLibrary(
    supabase.from("photos").update(patch, { count: "exact" }),
    args.eventId,
    args.filters,
  ).eq("status", "approved");
  if (args.action === "removeFromSlideshow") q = q.eq("in_slideshow", true);
  const { error, count } = await q;
  if (error) return { outcome: "error", message: error.message };
  return { outcome: "ok", changed: typeof count === "number" ? count : null };
}

/**
 * How many photos the action would change right now: the Library's filters plus
 * the write's own expected-status precondition, in one HEAD read (Feature 013
 * design §4e, amended). null when the read fails.
 */
export async function countMatching(
  supabase: Db,
  args: { eventId: string; filters: LibraryFilters; action: "removeFromSlideshow" | "reject" },
): Promise<number | null> {
  let q = narrowToLibrary(
    supabase.from("photos").select("id", { count: "exact", head: true }),
    args.eventId,
    args.filters,
  ).eq("status", "approved");
  if (args.action === "removeFromSlideshow") q = q.eq("in_slideshow", true);
  const { count, error } = await q;
  return error || typeof count !== "number" ? null : count;
}
