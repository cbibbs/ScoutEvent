import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// The phone's "On the TV" list (Feature 010 design §4c): the photos in the
// slideshow, newest uploaded first. Desktop keeps playing order (oldest
// first); this is a separate, small window. `(created_at desc, id desc)`
// because a burst of uploads shares a timestamp.

type Db = Pick<SupabaseClient<Database>, "from">;

export async function fetchSlideshowRecent(
  supabase: Db,
  eventId: string,
  limit: number,
): Promise<{ ok: true; rows: Photo[] } | { ok: false }> {
  const { data, error } = await supabase
    .from("photos")
    .select("*")
    .eq("event_id", eventId)
    .eq("status", "approved")
    .eq("in_slideshow", true)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit)
    .returns<Photo[]>();
  if (error || !data) return { ok: false };
  return { ok: true, rows: data };
}
