import type { Photo } from "@/lib/supabase/types";
import type { LoadState } from "./decisionRule";
import type { QueueState } from "./session";

/** §2a: the photo to fetch ahead, or null. `queue[1]` once the current photo has loaded or failed. */
export function preloadTarget(q: QueueState, current: LoadState): Photo | null {
  if (current === "loading") return null;
  return q.queue[1] ?? null;
}
