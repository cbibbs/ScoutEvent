import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";

// The owner's reviewer-link panel: what it loads and what it says
// (Feature 009 design §9, §12).

type Db = Pick<SupabaseClient<Database>, "from">;

export type PanelState =
  // The migration is not applied: "reviewer links aren't available yet".
  | { status: "unavailable" }
  // The lookup failed for another reason. Never shown as "no link yet".
  | { status: "failed" }
  | { status: "none" }
  // `taken` is null when the count could not be read: unknown, not zero.
  | { status: "link"; token: string; placeLimit: number; taken: number | null };

// 42P01 is Postgres's own; PGRST205 is what PostgREST answers for a table
// missing from its schema cache (both seen across this project's history).
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);

/** Places taken on an event's link. null when the count fails. */
export async function countTaken(supabase: Db, eventId: string): Promise<number | null> {
  const { count, error } = await supabase
    .from("event_approvers")
    .select("event_id", { count: "exact", head: true })
    .eq("event_id", eventId);
  if (error || typeof count !== "number") return null;
  return count;
}

export async function loadPanelState(supabase: Db, eventId: string): Promise<PanelState> {
  try {
    const { data, error } = await supabase
      .from("event_approver_links")
      .select("token, place_limit")
      .eq("event_id", eventId)
      .maybeSingle<{ token: string; place_limit: number }>();
    if (error) {
      return MISSING_TABLE.has(error.code) ? { status: "unavailable" } : { status: "failed" };
    }
    if (!data) return { status: "none" };
    return {
      status: "link",
      token: data.token,
      placeLimit: data.place_limit,
      taken: await countTaken(supabase, eventId),
    };
  } catch {
    return { status: "failed" };
  }
}

export function placesTakenText(taken: number | null, limit: number): string {
  if (taken === null) return `Places taken: unknown (limit ${limit})`;
  // Lowered below the number taken: raising disturbs nobody and only Replace
  // removes people (design §9), so say what the number now means.
  if (taken > limit) {
    return `${taken} places taken; the limit is now ${limit}. Nobody is removed. New claims are refused until a place is free, or replace the link to remove everyone.`;
  }
  return `${taken} of ${limit} ${limit === 1 ? "place" : "places"} taken`;
}

// The consequence is the requirement (US-38): a rushed owner must not be able
// to misread this as per-person.
function who(taken: number | null): string {
  if (taken === null) return "everyone using it";
  if (taken === 1) return "the 1 person using it";
  return `all ${taken} people using it`;
}

export function replaceConfirmation(taken: number | null): string {
  if (taken === 0) return "Replace this link? The old link stops working. Nobody is using it yet.";
  return `Replace this link? The old link stops working and ${who(taken)} will need the new one.`;
}

export function stopConfirmation(taken: number | null): string {
  if (taken === 0) return "Stop sharing? The link stops working. Nobody is using it yet.";
  return `Stop sharing? The link stops working and ${who(taken)} lose${taken === 1 ? "s" : ""} access to this event.`;
}
