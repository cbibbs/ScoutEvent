import type { Photo } from "@/lib/supabase/types";
import { comparePlayingOrder } from "@/lib/slideshow/rotation";

// The Library's filters, their default and their client-side mirror live in
// one place, with the server-side definition they must agree with (Feature
// 013 design §2a). Re-exported so existing imports keep working.
export {
  defaultLibraryFilters,
  matchesLibrary,
  type LibraryFilters,
} from "@/lib/review/library";

export type SectionState = {
  items: Photo[];
  count: number;
  /**
   * A newest-first section only: ids of rows that joined sorting before the first
   * held card, which are not inserted but counted by the "N new · Show" line
   * (Feature 011 T4.7). Dropped by any reload, which builds a new state.
   */
  fresh?: string[];
};

export function matchesNeedsReview(p: Photo): boolean {
  return p.status === "pending";
}

export function matchesSlideshow(p: Photo): boolean {
  return p.status === "approved" && p.in_slideshow;
}

// Patch, remove or insert already-loaded rows live (design.md §3 of
// specs/004-photo-library-at-scale, amended by Feature 011 T4.5 and T4.7).
// Used for realtime INSERT/UPDATE payloads and for this organizer's own
// optimistic updates.
//
// A section's held cards are always the start of its sorted set, and "Load
// more" reads only after the last one. So a row that newly matches the section
// and sorts at or before the last held card is inserted in place, or it could
// never be reached: that covers a row between the cards and one before the
// first. The one exception is a newest-first section: a row before its first
// card is a fresh arrival at the top, which is not inserted (co-approvers'
// decisions would shift the grid constantly) but listed in `fresh`, for the
// "N new · Show" line. A row after the last held card, and any row of an empty
// section, which holds no range, changes nothing here: "Load more" reaches it,
// and the authoritative count query (refreshCounts in PhotoManager) brings the
// count up.
//
// Every branch must be safe to run twice for the same row: the organizer's
// own write is applied once optimistically and then again when Supabase
// echoes that same UPDATE back over the realtime channel. A row inserted the
// first time is held the second, so only the first adds to the count. A row
// after the range does not touch the count here, for the same reason: it
// would be counted twice.
//
// `order` is the section's: the slideshow and Needs review run oldest first,
// the Library either way. Keys are compared as instants (Feature 011 §2),
// which is as fine as the server's microseconds are not: two photos within the
// same millisecond are told apart by id.
export function reconcileSection(
  prev: SectionState,
  updatedRows: Photo[],
  matches: (p: Photo) => boolean,
  order: "asc" | "desc" = "asc",
): SectionState {
  let items = prev.items;
  let count = prev.count;
  let fresh = prev.fresh;
  const sign = order === "asc" ? 1 : -1;

  for (const row of updatedRows) {
    const idx = items.findIndex((p) => p.id === row.id);
    const isMatch = matches(row);

    if (idx < 0) {
      if (fresh?.includes(row.id) && !isMatch) {
        fresh = fresh.filter((id) => id !== row.id);
        continue;
      }
      if (!isMatch || items.length === 0) continue;
      const first = items[0];
      const last = items[items.length - 1];
      if (sign * comparePlayingOrder(row, last) > 0) continue;
      if (sign * comparePlayingOrder(row, first) < 0 && order === "desc") {
        if (!fresh?.includes(row.id)) fresh = [...(fresh ?? []), row.id];
        continue;
      }
      let at = items.findIndex((p) => sign * comparePlayingOrder(row, p) < 0);
      if (at < 0) at = items.length;
      items = [...items.slice(0, at), row, ...items.slice(at)];
      count += 1;
      continue;
    }

    if (isMatch) {
      items = items.map((p) => (p.id === row.id ? row : p));
    } else {
      items = items.filter((p) => p.id !== row.id);
      count = Math.max(0, count - 1);
    }
  }

  const next: SectionState = { items, count };
  if (fresh && fresh.length > 0) next.fresh = fresh;
  return next;
}

export function removeIdsFromSection(
  prev: SectionState,
  ids: Set<string>,
): SectionState {
  const items = prev.items.filter((p) => !ids.has(p.id));
  const removed = prev.items.length - items.length;
  const next: SectionState = { items, count: Math.max(0, prev.count - removed) };
  const fresh = prev.fresh?.filter((id) => !ids.has(id));
  if (fresh && fresh.length > 0) next.fresh = fresh;
  return next;
}
