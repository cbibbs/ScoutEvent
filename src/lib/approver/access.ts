import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Event } from "@/lib/supabase/types";

// Who a session is and what it may open (Feature 009 design §5, §12).
//
// Direction of failure, stated once because the migration may not be applied
// when the code is (specs/PROJECT.md, "Migrations and deploy order"): every
// check that reads the membership tables fails FALSE. A missing table or a
// failed query means "holds no place" and "no shared events", and can never
// take anything from the owner, whose paths do not read those tables at all.

type Db = Pick<SupabaseClient<Database>, "from">;

export type Role = "owner" | "approver";

type SessionUser = { id: string; is_anonymous?: boolean };

/** An approver session is an anonymous one (design §5a). Anything else is an account. */
export function isApproverSession(user: { id?: string; is_anonymous?: boolean } | null | undefined): boolean {
  return user?.is_anonymous === true;
}

/** Where /dashboard/new sends a session that cannot create events, or null. */
export function newEventRedirect(user: { id?: string; is_anonymous?: boolean } | null | undefined): string | null {
  return isApproverSession(user) ? "/dashboard" : null;
}

/** Does this user hold a place on the event? Reads only the caller's own row. */
export async function holdsPlace(supabase: Db, eventId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("event_approvers")
    .select("event_id")
    .eq("event_id", eventId)
    .eq("approver_id", userId)
    .maybeSingle();
  if (error) return false;
  return !!data;
}

/**
 * The role this session has on this event, or null (the page then answers
 * `notFound()`, the same as for an event that does not exist, US-35). The
 * owner is decided from the event row alone, so the owner path is untouched
 * whether or not the membership table exists.
 */
export async function roleForEvent(
  supabase: Db,
  event: Pick<Event, "id" | "organizer_id">,
  user: SessionUser | null,
): Promise<Role | null> {
  if (!user) return null;
  if (event.organizer_id === user.id) return "owner";
  return (await holdsPlace(supabase, event.id, user.id)) ? "approver" : null;
}

/**
 * The events an approver session holds places on (design §5): its own
 * membership rows, then those events. A failure at either step is an empty
 * list, so it can only ever shorten this list, never reach the owned one.
 */
export async function sharedEvents(supabase: Db): Promise<Event[]> {
  const { data: places, error } = await supabase.from("event_approvers").select("event_id");
  if (error || !places || places.length === 0) return [];
  const { data: events, error: eventsError } = await supabase
    .from("events")
    .select("*")
    .in(
      "id",
      places.map((p) => p.event_id),
    )
    .order("created_at", { ascending: false })
    .returns<Event[]>();
  if (eventsError || !events) return [];
  return events;
}
