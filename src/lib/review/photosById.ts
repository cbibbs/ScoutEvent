import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// The phone's now row asks for the photos it has no row for (Feature 012 design §4e,
// §4j): this event's photos, by id, through the existing `photos` policy. Whatever
// their status: the row itself says whether the photo is off the TV. No request for
// no ids.

type Db = Pick<SupabaseClient<Database>, "from">;

export async function fetchPhotosByIds(
  supabase: Db,
  eventId: string,
  ids: string[],
): Promise<{ ok: true; rows: Photo[] } | { ok: false }> {
  if (ids.length === 0) return { ok: true, rows: [] };
  const { data, error } = await supabase
    .from("photos")
    .select("*")
    .eq("event_id", eventId)
    .in("id", ids)
    .returns<Photo[]>();
  if (error || !data) return { ok: false };
  return { ok: true, rows: data };
}
