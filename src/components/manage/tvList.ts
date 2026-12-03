import type { Photo } from "@/lib/supabase/types";
import type { DecideResult } from "@/lib/review/decidePhoto";
import { DECISION_DWELL_MS } from "@/lib/review/decisionRule";
import { matchesSlideshow } from "./sections";

// State of the phone's "On the TV" list (Feature 010 design §4c). Pure.
//
// The rule that shapes everything: nothing moves under a finger. A tile whose
// photo leaves the slideshow turns `off` where it stands and is never removed
// until a refresh replaces the whole list, and nothing is ever inserted.
// Every reconcile is idempotent, because the organizer's own write arrives
// twice (applied, then echoed over realtime; PROJECT.md, Realtime).

export type TileState = "live" | "busy" | "off";
export type Tile = { photo: Photo; state: TileState };

export const initTiles = (photos: Photo[]): Tile[] =>
  photos.map((photo) => ({ photo, state: "live" }));

/** A refresh replaces the whole window wholesale. */
export const replaceTiles = initTiles;

const mapTile = (tiles: Tile[], id: string, f: (t: Tile) => Tile): Tile[] =>
  tiles.some((t) => t.photo.id === id)
    ? tiles.map((t) => (t.photo.id === id ? f(t) : t))
    : tiles;

export const markBusy = (tiles: Tile[], id: string): Tile[] =>
  mapTile(tiles, id, (t) => (t.state === "live" ? { ...t, state: "busy" } : t));

/** A write finished: the tile is off the TV, or the write failed and it is live again. */
export const settle = (tiles: Tile[], id: string, to: "off" | "live"): Tile[] =>
  mapTile(tiles, id, (t) => (t.state === "off" ? t : { ...t, state: to }));

/**
 * Rows from realtime or from a write. A tile whose photo no longer matches the
 * slideshow turns off in place; a row that still matches refreshes the photo
 * and leaves the state alone. A photo not in the list is ignored (no inserts),
 * and an off tile stays off even if the photo is put back: only a refresh
 * brings it back, so a label never flips under a finger.
 */
export function reconcileRows(tiles: Tile[], rows: Photo[]): Tile[] {
  let out = tiles;
  for (const row of rows) {
    out = mapTile(out, row.id, (t) => {
      if (t.state === "off") return t;
      return matchesSlideshow(row) ? { ...t, photo: row } : { photo: row, state: "off" };
    });
  }
  return out;
}

export function reconcileDeleted(tiles: Tile[], ids: Set<string>): Tile[] {
  if (!tiles.some((t) => ids.has(t.photo.id) && t.state !== "off")) return tiles;
  return tiles.map((t) => (ids.has(t.photo.id) ? { ...t, state: "off" } : t));
}

/**
 * May this tile act now? Live, no refresh under way, and, when a refresh has
 * replaced the list, not within DECISION_DWELL_MS of it (Feature 012 design §5,
 * P11): a tile that has just appeared under a finger must not take the tap
 * aimed at the one it replaced. `msSinceReplace` is null when the list has
 * never been replaced (the first load), which acts at once.
 */
export const canAct = (
  tiles: Tile[],
  id: string,
  refreshing: boolean,
  msSinceReplace: number | null = null,
): boolean =>
  !refreshing &&
  (msSinceReplace === null || msSinceReplace >= DECISION_DWELL_MS) &&
  tiles.some((t) => t.photo.id === id && t.state === "live");

/** A refresh waits for any write in flight. */
export const canRefresh = (tiles: Tile[]): boolean => !tiles.some((t) => t.state === "busy");

export const liveCount = (tiles: Tile[]): number =>
  tiles.filter((t) => t.state !== "off").length;

/**
 * What a finished "take off the TV" write does to its tile. Off when it was
 * applied or the read-back shows the photo is no longer in the slideshow; live
 * again when the write failed or nothing can be said (the notice tells the
 * organizer either way).
 */
export function tileOutcome(r: DecideResult): "off" | "live" {
  if (r.outcome === "applied") return "off";
  if (r.outcome === "error") return "live";
  const c = r.current;
  if (c.state === "gone") return "off";
  if (c.state === "row") return matchesSlideshow(c.photo) ? "live" : "off";
  return "live";
}
