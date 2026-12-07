import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// The phone's "On the TV" list (Feature 010 design §4c; Feature 012 §4k, P15):
// the newest `limit` photos in the slideshow, in the order the TV plays them,
// the oldest of them first. The window is read newest first, `(created_at desc,
// id desc)` because a burst of uploads shares a timestamp, and the rows are
// reversed.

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
  return { ok: true, rows: [...data].reverse() };
}
