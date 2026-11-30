import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Photo, PhotoStatus } from "@/lib/supabase/types";

// The one module that writes a photo's moderation status (Feature 009
// design §6). Every write carries `.eq("status", expected)`: Postgres checks
// it inside the UPDATE under the row lock, so two simultaneous decisions
// cannot both succeed. Zero returned rows means somebody else decided first.
//
// Delete is deliberately NOT here and carries no precondition (see
// deletePhotos.ts, design §6).

type Db = Pick<SupabaseClient<Database>, "from">;

export type DecisionPatch = Partial<Pick<Photo, "status" | "in_slideshow">>;

export type DecideResult =
  | { outcome: "applied"; photo: Photo }
  /** `current` is the row as it stands now, or null if it is gone/unreadable. */
  | { outcome: "alreadyDecided"; current: Photo | null }
  | { outcome: "error"; message: string };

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
  const { data: current } = await supabase
    .from("photos")
    .select("*")
    .eq("id", args.photoId)
    .maybeSingle<Photo>();
  return { outcome: "alreadyDecided", current: current ?? null };
}

export type BulkDecideResult =
  | { outcome: "ok"; applied: Photo[]; alreadyDecided: number }
  | { outcome: "error"; message: string };

export async function decidePhotos(
  supabase: Db,
  args: { ids: string[]; expected: PhotoStatus; patch: DecisionPatch },
): Promise<BulkDecideResult> {
  if (args.ids.length === 0) return { outcome: "ok", applied: [], alreadyDecided: 0 };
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
  return { outcome: "ok", applied, alreadyDecided: args.ids.length - applied.length };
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
