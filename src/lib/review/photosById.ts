import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo } from "@/lib/supabase/types";

// The phone's now row asks for the photos it has no row for (Feature 012 design §4e,
// §4j): this event's photos, by id, through the existing `photos` policy.

type Db = Pick<SupabaseClient<Database>, "from">;

export async function fetchPhotosByIds(
  supabase: Db,
  eventId: string,
  ids: string[],
): Promise<{ ok: true; rows: Photo[] } | { ok: false }> {
  void supabase;
  void eventId;
  void ids;
  throw new Error("not implemented");
}
