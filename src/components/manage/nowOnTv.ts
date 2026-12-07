import type { Photo } from "@/lib/supabase/types";

// The phone's "On the TV now" row: a pure reducer (Feature 012 design §4d, §4e, §4g,
// and the box at the end of §4j). `now` is performance.now(), read in the caller's
// callbacks and never in render.

export const NOW_SLOTS = 3;
export const NOW_FIRST_WAIT_MS = 12_000;
export const NOW_STALE_MS = 25_000;
export const NOW_SETTLE_MS = 1_000;

export type Slot = {
  id: string | null; // the photo in this slot; null when empty
  since: number; // when that photo arrived here (performance.now())
  row: Photo | null; // its row, once known
  missing: boolean; // asked for by id and not returned: "Not available"
  off: boolean; // latched (P17): cleared only when another photo takes the slot
};

export type NowAction =
  | { type: "shown"; now: number }
  | { type: "report"; payload: unknown; now: number }
  | { type: "tick"; now: number }
  | { type: "joinFailed"; now: number }
  | { type: "rows"; rows: Photo[] }
  | { type: "gone"; ids: string[] }
  | { type: "missing"; ids: string[] };

export type NowStatus = "waiting" | "notReporting" | "nothing" | "showing";

export type NowState = {
  status: NowStatus;
  waitingSince: number | null;
  screens: { id: string; firstSeen: number; lastSeen: number; ids: string[] }[];
  followed: string | null;
  slots: Slot[];
  nowIndex: number | null;
  others: number;
};

export type SlotKind = "empty" | "loading" | "live" | "off" | "missing";
export type NowView = {
  status: NowStatus;
  slots: { kind: SlotKind; id: string | null; since: number; row: Photo | null }[];
  nowIndex: number | null;
  others: number;
};

export function initialNowState(): NowState {
  throw new Error("not implemented");
}

export function nowReducer(state: NowState, action: NowAction): NowState {
  void state;
  void action;
  throw new Error("not implemented");
}

/** Slot ids that have no row yet and are not missing: what to look up or fetch. */
export function rowsWanted(state: NowState): string[] {
  void state;
  throw new Error("not implemented");
}

export function nowView(state: NowState): NowView {
  void state;
  throw new Error("not implemented");
}

/**
 * §4g: the id a tap acts on, or null. `slot` is the slot as it is now. `down` is the
 * pointerdown record (that slot's photo, when it arrived there, and when the finger came
 * down), absent for a keyboard activation.
 * With `down`: down.id, if down.at - down.since >= NOW_SETTLE_MS.
 * Without: slot.id, if now - slot.since >= NOW_SETTLE_MS.
 */
export function tapTarget(
  slot: { id: string | null; since: number },
  down: { id: string | null; since: number; at: number } | null,
  now: number,
): string | null {
  void slot;
  void down;
  void now;
  throw new Error("not implemented");
}
