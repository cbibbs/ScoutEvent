import type { Photo, PhotoStatus } from "@/lib/supabase/types";
import type { DecisionPatch } from "./decidePhoto";

// What each moderation action writes and which status it expects the photo to
// have (Feature 009 design §6). Pure, so the mapping can be tested: a wrong
// `expected` here makes every such write be refused.

export type PhotoAction =
  | "approve"
  | "reject"
  | "restore"
  | "addToSlideshow"
  | "removeFromSlideshow";

export function planAction(
  action: PhotoAction,
  photo: Pick<Photo, "status">,
): { expected: PhotoStatus; patch: DecisionPatch } {
  switch (action) {
    case "approve":
      return { expected: photo.status, patch: { status: "approved", in_slideshow: true } };
    case "reject":
      return { expected: photo.status, patch: { status: "rejected", in_slideshow: false } };
    case "restore":
      return { expected: photo.status, patch: { status: "approved" } };
    // Slideshow membership only means anything for an approved photo, so these
    // carry status = 'approved' as the precondition.
    case "addToSlideshow":
      return { expected: "approved", patch: { in_slideshow: true } };
    case "removeFromSlideshow":
      return { expected: "approved", patch: { in_slideshow: false } };
  }
}

export type BulkAction = "approve" | "reject" | "addToSlideshow" | "removeFromSlideshow";

/** Only selected rows whose loaded status matches are sent. */
export function bulkPlan(
  action: BulkAction,
  selected: ReadonlySet<string>,
  pool: Photo[],
): { ids: string[]; expected: PhotoStatus; patch: DecisionPatch; verb: string } {
  const verb = action === "approve" ? "approved" : action === "reject" ? "rejected" : "updated";
  const probe = pool.find((p) => selected.has(p.id));
  // approve/reject expect what the selection showed (pending, in Needs Review).
  const { expected, patch } = planAction(action, probe ?? { status: "pending" });
  const ids = pool.filter((p) => selected.has(p.id) && p.status === expected).map((p) => p.id);
  return { ids, expected, patch, verb };
}

/**
 * Selection after a bulk action. An error applied nothing, so keep the
 * selection and a retry is one click; otherwise the touched photos are
 * decided and no longer actionable.
 */
export function selectionAfterBulk(
  selected: Set<string>,
  result: "done" | "error",
): Set<string> {
  return result === "error" ? selected : new Set();
}
