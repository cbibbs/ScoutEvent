import type { Photo } from "@/lib/supabase/types";
import { parseReport } from "@/lib/slideshow/nowShowing";
import { matchesSlideshow } from "./sections";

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

const emptySlot = (): Slot => ({ id: null, since: 0, row: null, missing: false, off: false });
const EMPTY_SLOTS: Slot[] = Array.from({ length: NOW_SLOTS }, emptySlot);

export function initialNowState(): NowState {
  return {
    status: "waiting",
    waitingSince: null,
    screens: [],
    followed: null,
    slots: EMPTY_SLOTS,
    nowIndex: null,
    others: 0,
  };
}

type Screen = NowState["screens"][number];
const fresh = (sc: Screen, now: number) => now - sc.lastSeen < NOW_STALE_MS;

/** The screen heard from longest among those not stale (P8). */
function pickFollowed(screens: Screen[], now: number): Screen | null {
  let best: Screen | null = null;
  for (const sc of screens) if (fresh(sc, now) && (best === null || sc.firstSeen < best.firstSeen)) best = sc;
  return best;
}

/**
 * Where a report's ids go (§4e, as corrected 2026-12-07). `ids` is newest first. From
 * empty they fill oldest first from the left. Otherwise a photo already in a slot stays
 * there, and each new id takes a free slot, oldest first, starting right of the newest
 * photo kept and wrapping. Returns `slots` itself when nothing is new.
 */
function place(slots: Slot[], ids: string[], now: number, fromEmpty: boolean): { slots: Slot[]; nowIndex: number | null } {
  if (ids.length === 0) return { slots: EMPTY_SLOTS, nowIndex: null };
  const inSlots = (id: string) => slots.findIndex((x) => x.id === id);
  if (fromEmpty || slots.every((x) => x.id === null) || ids.every((id) => inSlots(id) < 0)) {
    const out = [...EMPTY_SLOTS];
    [...ids].reverse().forEach((id, i) => {
      out[i] = { id, since: now, row: null, missing: false, off: false };
    });
    return { slots: out, nowIndex: ids.length - 1 };
  }
  const added = ids.filter((id) => inSlots(id) < 0).reverse(); // oldest first
  let out = slots;
  if (added.length > 0) {
    out = [...slots];
    const newestKept = ids.find((id) => inSlots(id) >= 0)!;
    const start = (inSlots(newestKept) + 1) % NOW_SLOTS;
    const free: number[] = [];
    for (let k = 0; k < NOW_SLOTS; k++) {
      const i = (start + k) % NOW_SLOTS;
      if (slots[i].id === null || !ids.includes(slots[i].id!)) free.push(i);
    }
    added.forEach((id, n) => {
      out[free[n]] = { id, since: now, row: null, missing: false, off: false };
    });
  }
  return { slots: out, nowIndex: out.findIndex((x) => x.id === ids[0]) };
}

/** Bring a state's status, followed screen and slots up to date with `screens` at `now`. */
function settle(state: NowState, screens: Screen[], now: number): NowState {
  const target = pickFollowed(screens, now);
  let next: NowState;
  if (target === null) {
    const waiting =
      state.status === "waiting" &&
      screens.length === 0 &&
      !(state.waitingSince !== null && now - state.waitingSince >= NOW_FIRST_WAIT_MS);
    next = { ...state, screens, status: waiting ? "waiting" : "notReporting", followed: null, slots: EMPTY_SLOTS, nowIndex: null, others: 0 };
  } else {
    const placed = place(state.slots, target.ids, now, state.followed !== target.id);
    next = {
      ...state,
      screens,
      status: target.ids.length === 0 ? "nothing" : "showing",
      followed: target.id,
      slots: placed.slots,
      nowIndex: placed.nowIndex,
      others: screens.filter((sc) => sc !== target && fresh(sc, now)).length,
    };
  }
  const same =
    next.status === state.status &&
    next.screens === state.screens &&
    next.followed === state.followed &&
    next.slots === state.slots &&
    next.nowIndex === state.nowIndex &&
    next.others === state.others;
  return same ? state : next;
}

export function nowReducer(state: NowState, action: NowAction): NowState {
  switch (action.type) {
    case "shown":
      return { ...initialNowState(), waitingSince: action.now };
    case "joinFailed":
      return { ...state, status: "notReporting", screens: [], followed: null, slots: EMPTY_SLOTS, nowIndex: null, others: 0 };
    case "tick":
      if (state.status === "waiting" && state.waitingSince === null && state.screens.length === 0) return state;
      return settle(state, state.screens, action.now);
    case "report": {
      const r = parseReport(action.payload);
      if (!r) return state;
      const known = state.screens.find((sc) => sc.id === r.screen);
      let screens = state.screens;
      if (!known) {
        screens = [...screens, { id: r.screen, firstSeen: action.now, lastSeen: action.now, ids: r.ids }];
      } else if (known.lastSeen !== action.now || known.ids.length !== r.ids.length || known.ids.some((id, i) => id !== r.ids[i])) {
        screens = screens.map((sc) => (sc === known ? { ...sc, lastSeen: action.now, ids: r.ids } : sc));
      }
      return settle(state, screens, action.now);
    }
    case "rows": {
      const byId = new Map(action.rows.map((r) => [r.id, r]));
      let changed = false;
      const slots = state.slots.map((sl) => {
        const row = sl.id === null ? undefined : byId.get(sl.id);
        if (!row) return sl;
        const off = sl.off || !matchesSlideshow(row);
        if (sl.row === row && sl.off === off && !sl.missing) return sl;
        changed = true;
        return { ...sl, row, missing: false, off };
      });
      return changed ? { ...state, slots } : state;
    }
    case "gone": {
      const ids = new Set(action.ids);
      let changed = false;
      const slots = state.slots.map((sl) => {
        if (sl.id === null || !ids.has(sl.id) || sl.off) return sl;
        changed = true;
        return { ...sl, off: true };
      });
      return changed ? { ...state, slots } : state;
    }
    case "missing": {
      const ids = new Set(action.ids);
      let changed = false;
      const slots = state.slots.map((sl) => {
        if (sl.id === null || !ids.has(sl.id) || sl.row !== null || sl.missing) return sl;
        changed = true;
        return { ...sl, missing: true };
      });
      return changed ? { ...state, slots } : state;
    }
  }
}

/** Slot ids that have no row yet and are not missing: what to look up or fetch. */
export function rowsWanted(state: NowState): string[] {
  const out: string[] = [];
  for (const sl of state.slots) if (sl.id !== null && sl.row === null && !sl.missing) out.push(sl.id);
  return out;
}

export function nowView(state: NowState): NowView {
  return {
    status: state.status,
    slots: state.slots.map((sl) => ({
      kind: sl.id === null ? "empty" : sl.off ? "off" : sl.missing ? "missing" : sl.row === null ? "loading" : "live",
      id: sl.id,
      since: sl.since,
      row: sl.row,
    })),
    nowIndex: state.nowIndex,
    others: state.others,
  };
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
  if (down) return down.id !== null && down.at - down.since >= NOW_SETTLE_MS ? down.id : null;
  return slot.id !== null && now - slot.since >= NOW_SETTLE_MS ? slot.id : null;
}
