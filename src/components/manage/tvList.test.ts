import { describe, expect, it } from "vitest";
import type { Photo } from "@/lib/supabase/types";
import {
  canAct,
  canRefresh,
  initTiles,
  liveCount,
  markBusy,
  reconcileDeleted,
  reconcileRows,
  replaceTiles,
  settle,
  tileOutcome,
} from "./tvList";
import type { DecideResult } from "@/lib/review/decidePhoto";

const photo = (id: string, over: Partial<Photo> = {}): Photo =>
  ({
    id,
    event_id: "e1",
    status: "approved",
    in_slideshow: true,
    created_at: "2026-11-30T10:00:00+00:00",
    ...over,
  }) as Photo;

const ids = (t: { photo: Photo }[]) => t.map((x) => x.photo.id);
const states = (t: { state: string }[]) => t.map((x) => x.state);
const three = () => initTiles([photo("c"), photo("b"), photo("a")]);

describe("initTiles", () => {
  it("keeps the order it is given (newest first) and starts every tile live", () => {
    const t = three();
    expect(ids(t)).toEqual(["c", "b", "a"]);
    expect(states(t)).toEqual(["live", "live", "live"]);
  });
});

describe("markBusy and settle", () => {
  it("a tile in flight is busy; the others are untouched", () => {
    expect(states(markBusy(three(), "b"))).toEqual(["live", "busy", "live"]);
  });
  it("a successful removal settles to off, in place", () => {
    const t = settle(markBusy(three(), "b"), "b", "off");
    expect(states(t)).toEqual(["live", "off", "live"]);
    expect(ids(t)).toEqual(["c", "b", "a"]);
  });
  it("a failed write settles back to live", () => {
    expect(states(settle(markBusy(three(), "b"), "b", "live"))).toEqual(["live", "live", "live"]);
  });
  it("an unknown id changes nothing", () => {
    const t = three();
    expect(markBusy(t, "zzz")).toEqual(t);
    expect(settle(t, "zzz", "off")).toEqual(t);
  });
});

describe("reconcileRows (realtime or this organizer's own write)", () => {
  it("a photo that stops matching the slideshow turns off in place", () => {
    const t = reconcileRows(three(), [photo("b", { in_slideshow: false })]);
    expect(states(t)).toEqual(["live", "off", "live"]);
    expect(ids(t)).toEqual(["c", "b", "a"]);
  });
  it("rejected elsewhere also turns it off", () => {
    const t = reconcileRows(three(), [photo("a", { status: "rejected", in_slideshow: false })]);
    expect(states(t)).toEqual(["live", "live", "off"]);
  });
  it("a row that still matches refreshes the photo and leaves the state alone", () => {
    const t = reconcileRows(markBusy(three(), "b"), [photo("b", { uploader_name: "Sam" })]);
    expect(t[1].photo.uploader_name).toBe("Sam");
    expect(t[1].state).toBe("busy");
  });
  it("never inserts: a photo that is not in the list does not appear", () => {
    const t = reconcileRows(three(), [photo("new")]);
    expect(ids(t)).toEqual(["c", "b", "a"]);
  });
  it("applying the same row twice gives the same list (the realtime echo)", () => {
    const row = photo("b", { in_slideshow: false });
    const once = reconcileRows(three(), [row]);
    const twice = reconcileRows(once, [row]);
    expect(twice).toEqual(once);
  });
  it("an off tile stays off if the photo is put back; only a refresh brings it back", () => {
    const off = reconcileRows(three(), [photo("b", { in_slideshow: false })]);
    expect(states(reconcileRows(off, [photo("b")]))).toEqual(["live", "off", "live"]);
  });
  it("a busy tile whose write is echoed as off becomes off, and settling again is harmless", () => {
    const t = reconcileRows(markBusy(three(), "b"), [photo("b", { in_slideshow: false })]);
    expect(t[1].state).toBe("off");
    expect(states(settle(t, "b", "off"))).toEqual(["live", "off", "live"]);
  });
});

describe("reconcileDeleted", () => {
  it("a deleted photo turns off in place, and doing it twice is harmless", () => {
    const once = reconcileDeleted(three(), new Set(["c"]));
    expect(states(once)).toEqual(["off", "live", "live"]);
    expect(ids(once)).toEqual(["c", "b", "a"]);
    expect(reconcileDeleted(once, new Set(["c"]))).toEqual(once);
  });
});

describe("replaceTiles (refresh)", () => {
  it("replaces the whole list, all live, in the order given", () => {
    const before = reconcileRows(three(), [photo("b", { in_slideshow: false })]);
    const after = replaceTiles([photo("d"), photo("c")]);
    expect(ids(after)).toEqual(["d", "c"]);
    expect(states(after)).toEqual(["live", "live"]);
    expect(ids(before)).toEqual(["c", "b", "a"]);
  });
});

describe("canAct and canRefresh", () => {
  it("only a live tile acts, and never during a refresh", () => {
    const t = reconcileRows(markBusy(three(), "b"), []);
    expect(canAct(t, "c", false)).toBe(true);
    expect(canAct(t, "b", false)).toBe(false); // busy
    expect(canAct(t, "c", true)).toBe(false); // refreshing
    expect(canAct(t, "zzz", false)).toBe(false);
    expect(canAct(settle(t, "b", "off"), "b", false)).toBe(false); // off
  });
  // Feature 012 T4.1 (US-58; Feature 010 T5.5 item 2): a tile ignores taps for
  // DECISION_DWELL_MS after a refresh has replaced the list.
  it("a tile ignores a tap for 400 ms after a refresh replaced the list", () => {
    const t = three();
    expect(canAct(t, "c", false, 0)).toBe(false);
    expect(canAct(t, "c", false, 399)).toBe(false);
    expect(canAct(t, "c", false, 400)).toBe(true);
    expect(canAct(t, "c", false, 5000)).toBe(true);
  });
  it("a list that was never replaced (the first load) acts at once", () => {
    expect(canAct(three(), "c", false, null)).toBe(true);
  });
  it("the settle interval does not make an off, busy or unknown tile act, or a tile act during a refresh", () => {
    const t = markBusy(three(), "b");
    expect(canAct(t, "b", false, 5000)).toBe(false);
    expect(canAct(t, "c", true, 5000)).toBe(false);
    expect(canAct(t, "zzz", false, 5000)).toBe(false);
  });
  it("a refresh waits for a busy tile", () => {
    expect(canRefresh(three())).toBe(true);
    expect(canRefresh(markBusy(three(), "a"))).toBe(false);
    expect(canRefresh(settle(markBusy(three(), "a"), "a", "off"))).toBe(true);
  });
});

describe("liveCount", () => {
  it("counts the tiles that are still on the TV", () => {
    expect(liveCount(three())).toBe(3);
    expect(liveCount(markBusy(three(), "a"))).toBe(3);
    expect(liveCount(settle(three(), "a", "off"))).toBe(2);
  });
});

describe("tileOutcome (what a finished write does to its tile)", () => {
  const applied: DecideResult = { outcome: "applied", photo: photo("a", { in_slideshow: false }) };
  const refused = (current: Extract<DecideResult, { outcome: "alreadyDecided" }>["current"]): DecideResult => ({
    outcome: "alreadyDecided",
    current,
  });
  it("applied: the tile is off the TV", () => {
    expect(tileOutcome(applied)).toBe("off");
  });
  it("refused, and the read-back shows the photo is no longer in the slideshow: off", () => {
    expect(tileOutcome(refused({ state: "row", photo: photo("a", { status: "rejected", in_slideshow: false }) }))).toBe("off");
    expect(tileOutcome(refused({ state: "row", photo: photo("a", { in_slideshow: false }) }))).toBe("off");
  });
  it("refused because the row is gone: off", () => {
    expect(tileOutcome(refused({ state: "gone" }))).toBe("off");
  });
  it("refused but the read-back says it is still on the TV, or the read-back failed: live again", () => {
    expect(tileOutcome(refused({ state: "row", photo: photo("a") }))).toBe("live");
    expect(tileOutcome(refused({ state: "unknown" }))).toBe("live");
  });
  it("a failed write: live again", () => {
    expect(tileOutcome({ outcome: "error", message: "offline" })).toBe("live");
  });
});
