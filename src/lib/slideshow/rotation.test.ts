import { describe, expect, it } from "vitest";
import type { Photo } from "@/lib/supabase/types";
import {
  actionFromChange,
  comparePlayingOrder,
  currentPhoto,
  initRotation,
  rotationReducer,
  type Rotation,
  type RotationAction,
} from "./rotation";

// Feature 011 design §9a. Fixture rows are made-up ids and timestamps; there
// are no photographs. `ph(n)` is the photo uploaded n seconds after the base
// instant, with an id that sorts the same way, so the tests can say "between
// photo 10 and photo 20" by using 15.

const EVENT = "event-1";
const BASE = Date.parse("2026-12-01T10:00:00.000Z");

function ph(n: number, over: Partial<Photo> = {}): Photo {
  return {
    id: `p${String(n).padStart(5, "0")}`,
    event_id: EVENT,
    storage_path: `${EVENT}/p${n}.jpg`,
    uploader_name: `Guest ${n}`,
    status: "approved",
    in_slideshow: true,
    width: 100,
    height: 100,
    display_bytes: null,
    created_at: new Date(BASE + n * 1000).toISOString(),
    ...over,
  };
}

const id = (n: number) => ph(n).id;
const ids = (s: Rotation) => s.photos.map((p) => p.id);
const run = (s: Rotation, ...actions: RotationAction[]) => actions.reduce(rotationReducer, s);
const adv = (s: Rotation, times = 1) => {
  let r = s;
  for (let i = 0; i < times; i++) r = rotationReducer(r, { type: "advance" });
  return r;
};
const upsert = (photo: Photo): RotationAction => ({ type: "upsert", photo });
const remove = (n: number): RotationAction => ({ type: "remove", id: id(n) });
const refreshed = (...photos: Photo[]): RotationAction => ({ type: "refreshed", photos });
const START: RotationAction = { type: "refreshStarted" };
const membership = (idList: string[], rows: Photo[] = []): RotationAction => ({
  type: "membership",
  ids: idList,
  rows,
});
/** Rotation over photos 10, 20, ..., 10*count, showing the first. */
const ten = (count: number) => initRotation(Array.from({ length: count }, (_, i) => ph((i + 1) * 10)));
/** A rotation showing photo n (walked there by advancing). */
function showing(state: Rotation, n: number): Rotation {
  let s = state;
  for (let i = 0; i <= s.photos.length && s.currentId !== id(n); i++) s = adv(s, 1);
  if (s.currentId !== id(n)) throw new Error(`photo ${n} is not in this rotation`);
  // Settle: a walk that started fresh absorbed one advance; callers want plain.
  return { ...s, fresh: false };
}

describe("comparePlayingOrder (§2)", () => {
  const at = (created_at: string, idv = "a") => ({ id: idv, created_at });

  it("orders by instant, earlier first", () => {
    expect(comparePlayingOrder(at("2026-12-01T10:00:00Z"), at("2026-12-01T10:00:01Z"))).toBeLessThan(0);
    expect(comparePlayingOrder(at("2026-12-01T10:00:01Z"), at("2026-12-01T10:00:00Z"))).toBeGreaterThan(0);
  });

  it("treats REST-style and space-separated timestamps of one instant as equal", () => {
    expect(comparePlayingOrder(at("2026-12-01T10:00:00.123456+00:00"), at("2026-12-01 10:00:00.123456+00"))).toBe(0);
  });

  it("treats +00, +00:00 and Z as one offset", () => {
    const a = at("2026-12-01T10:00:00+00");
    const b = at("2026-12-01T10:00:00+00:00");
    const c = at("2026-12-01T10:00:00Z");
    expect(comparePlayingOrder(a, b)).toBe(0);
    expect(comparePlayingOrder(b, c)).toBe(0);
    expect(comparePlayingOrder(a, c)).toBe(0);
  });

  it("reads a non-zero offset as an offset, in either spelling", () => {
    const utc = at("2026-12-01T10:00:00Z");
    expect(comparePlayingOrder(at("2026-12-01T12:00:00+02:00"), utc)).toBe(0);
    expect(comparePlayingOrder(at("2026-12-01 12:00:00+02"), utc)).toBe(0);
    expect(comparePlayingOrder(at("2026-12-01T05:00:00-05"), utc)).toBe(0);
    // 12:00 at +02:00 is earlier than 11:00 UTC? No: it is 10:00 UTC, so earlier.
    expect(comparePlayingOrder(at("2026-12-01T12:00:00+02:00"), at("2026-12-01T11:00:00Z"))).toBeLessThan(0);
  });

  it("compares zero, three and six fractional digits as the same instant", () => {
    const whole = at("2026-12-01T10:00:00Z");
    expect(comparePlayingOrder(whole, at("2026-12-01T10:00:00.000Z"))).toBe(0);
    expect(comparePlayingOrder(whole, at("2026-12-01T10:00:00.000000+00"))).toBe(0);
    expect(comparePlayingOrder(at("2026-12-01T10:00:00.123Z"), at("2026-12-01T10:00:00.123456+00"))).toBe(0);
  });

  it("cuts the fraction to three digits before comparing", () => {
    expect(comparePlayingOrder(at("2026-12-01T10:00:00.123999Z"), at("2026-12-01T10:00:00.123Z"))).toBe(0);
    expect(comparePlayingOrder(at("2026-12-01T10:00:00.124Z"), at("2026-12-01T10:00:00.123999Z"))).toBeGreaterThan(0);
  });

  it("orders equal instants by id", () => {
    expect(comparePlayingOrder(at("2026-12-01T10:00:00Z", "a"), at("2026-12-01 10:00:00+00", "b"))).toBeLessThan(0);
    expect(comparePlayingOrder(at("2026-12-01 10:00:00+00", "b"), at("2026-12-01T10:00:00Z", "a"))).toBeGreaterThan(0);
    expect(comparePlayingOrder(at("2026-12-01T10:00:00Z", "a"), at("2026-12-01T10:00:00Z", "a"))).toBe(0);
  });

  it("sorts an unparseable value last, by id among its kind", () => {
    const good = at("2026-12-01T10:00:00Z", "z");
    expect(comparePlayingOrder(at("not a time", "a"), good)).toBeGreaterThan(0);
    expect(comparePlayingOrder(good, at("not a time", "a"))).toBeLessThan(0);
    expect(comparePlayingOrder(at("", "a"), at("garbage", "b"))).toBeLessThan(0);
    expect(comparePlayingOrder(at("garbage", "b"), at("", "a"))).toBeGreaterThan(0);
  });

  it("puts a photo with a surprise timestamp at the end of a rotation instead of breaking it", () => {
    const weird = ph(5, { created_at: "yesterday-ish" });
    const s = initRotation([weird, ph(20), ph(10)]);
    expect(ids(s)).toEqual([id(10), id(20), weird.id]);
  });
});

describe("initRotation and currentPhoto (§8a)", () => {
  it("keeps only approved, in-slideshow rows, drops duplicate ids, and sorts", () => {
    const s = initRotation([
      ph(30),
      ph(10),
      ph(20, { status: "pending" }),
      ph(40, { status: "rejected" }),
      ph(50, { in_slideshow: false }),
      ph(10),
      ph(5),
    ]);
    expect(ids(s)).toEqual([id(5), id(10), id(30)]);
  });

  it("starts on the first photo, not fresh, nothing pending", () => {
    const s = initRotation([ph(20), ph(10)]);
    expect(s.currentId).toBe(id(10));
    expect(s.fresh).toBe(false);
    expect(s.pending).toBeNull();
    expect(currentPhoto(s)?.id).toBe(id(10));
  });

  it("is empty with no current photo when given nothing showable", () => {
    const s = initRotation([ph(10, { status: "pending" })]);
    expect(s.photos).toEqual([]);
    expect(s.currentId).toBeNull();
    expect(currentPhoto(s)).toBeUndefined();
  });
});

describe("advance (US-50)", () => {
  it("walks in playing order and wraps to the first after the last", () => {
    let s = ten(3);
    const seen = [s.currentId];
    for (let i = 0; i < 6; i++) {
      s = adv(s);
      seen.push(s.currentId);
    }
    expect(seen).toEqual([10, 20, 30, 10, 20, 30, 10].map(id));
  });

  it("returns the same state object when there is one photo", () => {
    const s = ten(1);
    expect(adv(s)).toBe(s);
  });

  it("returns the same state object when there are none", () => {
    const s = initRotation([]);
    expect(adv(s)).toBe(s);
  });

  it("absorbs one advance after a first photo joins an empty screen, then moves on", () => {
    const empty = initRotation([]);
    const joined = run(empty, upsert(ph(10)), upsert(ph(20)));
    // The first photo became current with fresh set; the second joined behind it.
    expect(joined.currentId).toBe(id(10));
    expect(joined.fresh).toBe(true);
    const first = adv(joined);
    expect(first.currentId).toBe(id(10));
    expect(first.fresh).toBe(false);
    expect(adv(first).currentId).toBe(id(20));
  });

  it("clears fresh and stays, even with one photo", () => {
    const s = run(initRotation([]), upsert(ph(10)));
    expect(s.fresh).toBe(true);
    const after = adv(s);
    expect(after.currentId).toBe(id(10));
    expect(after.fresh).toBe(false);
    expect(adv(after)).toBe(after);
  });

  it("passes over a successor that left, using the collection as it then stands", () => {
    const s = run(ten(4), remove(20));
    expect(adv(s).currentId).toBe(id(30));
  });
});

describe("a photo joins (US-52, P1)", () => {
  const walk = (s: Rotation, count: number) => {
    const seen: (string | null)[] = [];
    let r = s;
    for (let i = 0; i < count; i++) {
      r = adv(r);
      seen.push(r.currentId);
    }
    return seen;
  };

  it("an upsert behind the current photo leaves it on screen; the new photo comes next pass", () => {
    const s = showing(ten(3), 20);
    const joined = rotationReducer(s, upsert(ph(15)));
    expect(joined.currentId).toBe(id(20));
    expect(joined.fresh).toBe(false);
    expect(ids(joined)).toEqual([10, 15, 20, 30].map(id));
    expect(walk(joined, 4)).toEqual([30, 10, 15, 20].map(id));
  });

  it("an upsert ahead of the current photo leaves it on screen; the walk reaches it at its place", () => {
    const s = showing(ten(3), 10);
    const joined = rotationReducer(s, upsert(ph(15)));
    expect(joined.currentId).toBe(id(10));
    expect(walk(joined, 3)).toEqual([15, 20, 30].map(id));
  });

  it("an upsert at the end (the usual new approval) leaves the current photo and comes up last in the pass", () => {
    const s = showing(ten(3), 20);
    const joined = rotationReducer(s, upsert(ph(99)));
    expect(joined.currentId).toBe(id(20));
    expect(walk(joined, 3)).toEqual([30, 99, 10].map(id));
  });

  it("a refreshed that adds photos behind, ahead and at the end does the same", () => {
    const s = showing(ten(3), 20);
    const after = rotationReducer(s, refreshed(ph(10), ph(15), ph(20), ph(25), ph(30), ph(99)));
    expect(after.currentId).toBe(id(20));
    expect(after.fresh).toBe(false);
    expect(walk(after, 6)).toEqual([25, 30, 99, 10, 15, 20].map(id));
  });

  it("joining an empty screen shows the photo at once with the next advance absorbed", () => {
    const s = rotationReducer(initRotation([]), upsert(ph(10)));
    expect(currentPhoto(s)?.id).toBe(id(10));
    expect(s.fresh).toBe(true);
  });

  it("a refresh that brings several to an empty screen shows the first in playing order, fresh", () => {
    const s = rotationReducer(initRotation([]), refreshed(ph(30), ph(10), ph(20)));
    expect(s.currentId).toBe(id(10));
    expect(s.fresh).toBe(true);
    expect(adv(s).currentId).toBe(id(10));
    expect(adv(adv(s)).currentId).toBe(id(20));
  });

  it("an upsert is idempotent: the same row again changes nothing visible", () => {
    const s = run(showing(ten(3), 20), upsert(ph(25)));
    const again = rotationReducer(s, upsert(ph(25)));
    expect(again.photos).toEqual(s.photos);
    expect(again.currentId).toBe(s.currentId);
  });

  it("shows no photo twice in a pass while photos keep joining", () => {
    // Photos join at every step: newest-last approvals and old ones put back.
    let s = ten(6);
    let nextNew = 100;
    let prev = s.currentId!;
    const seenThisPass = new Set<string>([prev]);
    let passes = 0;
    for (let step = 0; step < 60; step++) {
      const joinN = step % 3 === 0 ? nextNew++ : step % 3 === 1 ? 5 + (step % 5) * 10 + 1 : null;
      if (joinN !== null) s = rotationReducer(s, upsert(ph(joinN)));
      s = adv(s);
      const sorted = ids(s);
      const successor = sorted[(sorted.indexOf(prev) + 1) % sorted.length];
      // The photo shown is always the one after the previous in the collection as it stood,
      // and a joined photo is not pushed ahead of it.
      expect(s.currentId).toBe(successor);
      const wrapped = sorted.indexOf(s.currentId!) <= sorted.indexOf(prev);
      if (wrapped) {
        seenThisPass.clear();
        passes++;
      }
      expect(seenThisPass.has(s.currentId!)).toBe(false);
      seenThisPass.add(s.currentId!);
      prev = s.currentId!;
    }
    expect(passes).toBeGreaterThan(1);
  });
});

describe("another photo leaves (US-50)", () => {
  it("remove of another photo (behind or ahead) leaves the current on screen and fresh untouched", () => {
    const s = showing(ten(5), 30);
    for (const n of [10, 50]) {
      const after = rotationReducer(s, remove(n));
      expect(after.currentId).toBe(id(30));
      expect(after.fresh).toBe(false);
      expect(ids(after)).not.toContain(id(n));
    }
    const fresh = { ...s, fresh: true };
    expect(rotationReducer(fresh, remove(10)).fresh).toBe(true);
    expect(rotationReducer(fresh, remove(50)).fresh).toBe(true);
  });

  it("a refreshed without another photo leaves the current on screen and fresh untouched", () => {
    const s = showing(ten(5), 30);
    const after = rotationReducer(s, refreshed(ph(10), ph(30), ph(40), ph(50)));
    expect(after.currentId).toBe(id(30));
    expect(after.fresh).toBe(false);
    expect(ids(after)).toEqual([10, 30, 40, 50].map(id));
    const fresh = rotationReducer({ ...s, fresh: true }, refreshed(ph(10), ph(30), ph(40), ph(50)));
    expect(fresh.fresh).toBe(true);
  });

  it("the next advance passes over a successor that left", () => {
    const s = showing(ten(4), 10);
    expect(adv(run(s, remove(20))).currentId).toBe(id(30));
    expect(adv(rotationReducer(s, refreshed(ph(10), ph(30), ph(40)))).currentId).toBe(id(30));
  });

  it("removing an id that is not there, with no refresh pending, returns the same state object", () => {
    const s = ten(3);
    expect(rotationReducer(s, remove(77))).toBe(s);
  });
});

describe("the photo on screen leaves (US-51)", () => {
  const four = () => ten(4);

  it.each([
    ["first", 10, 20],
    ["middle", 20, 30],
    ["last", 40, 10],
  ])("by remove, when it was the %s: cuts to the photo after its place, fresh", (_name, gone, next) => {
    const s = showing(four(), gone);
    const after = rotationReducer(s, remove(gone));
    expect(after.currentId).toBe(id(next));
    expect(after.fresh).toBe(true);
    expect(ids(after)).not.toContain(id(gone));
  });

  it.each([
    ["first", 10, 20],
    ["middle", 20, 30],
    ["last", 40, 10],
  ])("by refreshed, when it was the %s: cuts to the photo after its place, fresh", (_name, gone, next) => {
    const s = showing(four(), gone);
    const rest = [10, 20, 30, 40].filter((n) => n !== gone).map((n) => ph(n));
    const after = rotationReducer(s, { type: "refreshed", photos: rest });
    expect(after.currentId).toBe(id(next));
    expect(after.fresh).toBe(true);
  });

  it("a refresh that removes the current and adds a photo just after its place cuts to the new one", () => {
    const s = showing(four(), 20);
    const after = rotationReducer(s, refreshed(ph(10), ph(25), ph(30), ph(40)));
    expect(after.currentId).toBe(id(25));
    expect(after.fresh).toBe(true);
  });

  it("the cut photo gets a full display time: the next advance is absorbed, the one after moves on", () => {
    const s = rotationReducer(showing(four(), 20), remove(20));
    expect(s.currentId).toBe(id(30));
    const absorbed = adv(s);
    expect(absorbed.currentId).toBe(id(30));
    expect(absorbed.fresh).toBe(false);
    expect(adv(absorbed).currentId).toBe(id(40));
  });

  it("the only photo leaving empties the screen: no current, no photos, nothing fresh", () => {
    for (const action of [remove(10), refreshed()]) {
      const after = rotationReducer(ten(1), action);
      expect(after.photos).toEqual([]);
      expect(after.currentId).toBeNull();
      expect(after.fresh).toBe(false);
      expect(currentPhoto(after)).toBeUndefined();
    }
  });
});

describe("bulk removal (US-51)", () => {
  it("the current and the next 299 leaving in one refresh, or by 300 removes, end on the same first survivor", () => {
    const all = Array.from({ length: 400 }, (_, i) => ph((i + 1) * 10));
    const start = initRotation(all);
    expect(start.currentId).toBe(id(10));
    const survivors = all.slice(300);

    const byRefresh = rotationReducer(start, { type: "refreshed", photos: survivors });
    let byRemoves = start;
    for (const p of all.slice(0, 300)) byRemoves = rotationReducer(byRemoves, { type: "remove", id: p.id });

    expect(byRefresh.currentId).toBe(all[300].id);
    expect(byRemoves.currentId).toBe(all[300].id);
    expect(byRefresh.fresh).toBe(true);
    expect(byRemoves.fresh).toBe(true);
    expect(ids(byRefresh)).toEqual(ids(byRemoves));
  });

  it("removes in the opposite order end on the same photo too", () => {
    const all = Array.from({ length: 400 }, (_, i) => ph((i + 1) * 10));
    let s = initRotation(all);
    for (const p of all.slice(0, 300).reverse()) s = rotationReducer(s, { type: "remove", id: p.id });
    expect(s.currentId).toBe(all[300].id);
  });
});

describe("refresh and update in place (US-50)", () => {
  it("the same membership in another order changes nothing", () => {
    const s = showing(ten(5), 30);
    const after = rotationReducer(s, refreshed(ph(50), ph(20), ph(40), ph(10), ph(30)));
    expect(after.currentId).toBe(id(30));
    expect(ids(after)).toEqual(ids(s));
    expect(after.fresh).toBe(false);
  });

  it("an identical refresh changes nothing", () => {
    const s = showing(ten(5), 30);
    const after = rotationReducer(s, { type: "refreshed", photos: s.photos });
    expect(after).toEqual(s);
  });

  it("an upsert of the current row with a changed column keeps it current and in place", () => {
    const s = showing(ten(3), 20);
    const updated = ph(20, { uploader_name: "Renamed" });
    const after = rotationReducer(s, upsert(updated));
    expect(after.currentId).toBe(id(20));
    expect(ids(after)).toEqual(ids(s));
    expect(currentPhoto(after)?.uploader_name).toBe("Renamed");
    expect(after.fresh).toBe(false);
  });

  it("collapses duplicate ids in an answer", () => {
    const after = rotationReducer(ten(2), refreshed(ph(10), ph(20), ph(20), ph(10)));
    expect(ids(after)).toEqual([id(10), id(20)]);
  });

  it("drops rows that are not approved or not in the slideshow", () => {
    const after = rotationReducer(
      showing(ten(2), 10),
      refreshed(ph(10), ph(20, { status: "rejected" }), ph(30, { in_slideshow: false }), ph(40, { status: "pending" })),
    );
    expect(ids(after)).toEqual([id(10)]);
  });

  it("a refresh that leaves the current in place takes the refreshed row's columns", () => {
    const s = showing(ten(2), 10);
    const after = rotationReducer(s, refreshed(ph(10, { uploader_name: "From refresh" }), ph(20)));
    expect(currentPhoto(after)?.uploader_name).toBe("From refresh");
    expect(after.currentId).toBe(id(10));
  });
});

describe("a removed photo never comes back by itself (US-51, §4c)", () => {
  it("refreshStarted, remove(x), refreshed containing x: x stays out", () => {
    const s = showing(ten(3), 20);
    const after = run(s, START, remove(20), refreshed(ph(10), ph(20), ph(30)));
    expect(ids(after)).toEqual([10, 30].map(id));
    expect(after.currentId).toBe(id(30));
    expect(after.pending).toBeNull();
  });

  it("the same for a photo that was not on screen", () => {
    const s = showing(ten(3), 10);
    const after = run(s, START, remove(30), refreshed(ph(10), ph(20), ph(30)));
    expect(ids(after)).toEqual([10, 20].map(id));
    expect(after.currentId).toBe(id(10));
  });

  it("removing an id that was not present, while a refresh is pending, still keeps it out", () => {
    const after = run(ten(2), START, remove(77), refreshed(ph(10), ph(20), ph(77)));
    expect(ids(after)).toEqual([10, 20].map(id));
  });

  it("refreshStarted, upsert(x), refreshed lacking x: x stays", () => {
    const after = run(showing(ten(2), 10), START, upsert(ph(99)), refreshed(ph(10), ph(20)));
    expect(ids(after)).toEqual([10, 20, 99].map(id));
    expect(after.currentId).toBe(id(10));
  });

  it("an added photo keeps the screen's own row over the refresh's older one", () => {
    const after = run(
      ten(2),
      START,
      upsert(ph(20, { uploader_name: "Live" })),
      refreshed(ph(10), ph(20, { uploader_name: "Stale" })),
    );
    expect(after.photos.find((p) => p.id === id(20))?.uploader_name).toBe("Live");
  });

  it("removed then put back during one refresh: x stays", () => {
    const after = run(showing(ten(3), 10), START, remove(20), upsert(ph(20)), refreshed(ph(10), ph(30)));
    expect(ids(after)).toEqual([10, 20, 30].map(id));
  });

  it("added then removed during one refresh: x stays out", () => {
    const after = run(showing(ten(2), 10), START, upsert(ph(99)), remove(99), refreshed(ph(10), ph(20), ph(99)));
    expect(ids(after)).toEqual([10, 20].map(id));
  });

  it("refreshStarted replaces sets left by a refresh that never answered", () => {
    // The first request never answered; x was removed during it. A second request
    // made afterwards reads the database after the removal, so it may bring x back.
    const after = run(ten(3), START, remove(30), START, refreshed(ph(10), ph(20), ph(30)));
    expect(ids(after)).toEqual([10, 20, 30].map(id));
    const restarted = run(ten(3), START, remove(30), START);
    expect(restarted.pending).toEqual({ added: new Set(), removed: new Set() });
  });

  it("with nothing pending, a refresh is applied as it is", () => {
    const after = run(ten(3), remove(30), refreshed(ph(10), ph(20), ph(30)));
    expect(ids(after)).toEqual([10, 20, 30].map(id));
    expect(after.pending).toBeNull();
  });

  it("a refreshed clears pending", () => {
    const after = run(ten(2), START, refreshed(ph(10), ph(20)));
    expect(after.pending).toBeNull();
  });

  it("a second answer after the first (no new request) is applied as it is", () => {
    const after = run(ten(3), START, remove(30), refreshed(ph(10), ph(20)), refreshed(ph(10), ph(20), ph(30)));
    expect(ids(after)).toEqual([10, 20, 30].map(id));
  });
});

// Feature 014 design §2d, §10a: a refresh's answer by id.
describe("membership (Feature 014 §2d)", () => {
  /** The snapshot §2d builds, written out here independently of the reducer. */
  function snapshotOf(state: Rotation, idList: string[], rows: Photo[]): Photo[] {
    const out: Photo[] = [];
    for (const wanted of new Set(idList)) {
      const own = state.photos.find((p) => p.id === wanted);
      const fetched = rows.find((p) => p.id === wanted && p.status === "approved" && p.in_slideshow);
      const row = own ?? fetched;
      if (row) out.push(row);
    }
    return out;
  }

  // Every `refreshed` case above, restated as a start, the actions before the answer, and
  // the answer (T5.2a item 5). For each, `membership` is exactly `refreshed` of its snapshot.
  const bulk = Array.from({ length: 400 }, (_, i) => ph((i + 1) * 10));
  const answers: { name: string; start: () => Rotation; pre?: RotationAction[]; answer: Photo[] }[] = [
    // "refresh and update in place"
    { name: "the same membership in another order", start: () => showing(ten(5), 30), answer: [ph(50), ph(20), ph(40), ph(10), ph(30)] },
    { name: "an identical refresh", start: () => showing(ten(5), 30), answer: ten(5).photos },
    { name: "a refresh that leaves the current in place takes the row's columns", start: () => showing(ten(2), 10), answer: [ph(10, { uploader_name: "From refresh" }), ph(20)] },
    { name: "duplicate ids", start: () => ten(2), answer: [ph(10), ph(20), ph(20), ph(10)] },
    {
      name: "rows that are not approved or not in the slideshow",
      start: () => showing(ten(2), 10),
      answer: [ph(10), ph(20, { status: "rejected" }), ph(30, { in_slideshow: false }), ph(40, { status: "pending" })],
    },
    // "bulk removal": the current and the next 299 leave in one refresh
    { name: "bulk: the current and the next 299 leaving", start: () => initRotation(bulk), answer: bulk.slice(300) },
    // "a removed photo never comes back by itself", each as the pre-actions and the answer
    { name: "removed during the request, listed by the answer", start: () => showing(ten(3), 20), pre: [START, remove(20)], answer: [ph(10), ph(20), ph(30)] },
    { name: "a photo not on screen removed during the request, listed", start: () => showing(ten(3), 10), pre: [START, remove(30)], answer: [ph(10), ph(20), ph(30)] },
    { name: "an id that was not present removed during the request, listed", start: () => ten(2), pre: [START, remove(77)], answer: [ph(10), ph(20), ph(77)] },
    { name: "upserted during the request, not listed", start: () => showing(ten(2), 10), pre: [START, upsert(ph(99))], answer: [ph(10), ph(20)] },
    {
      name: "the screen's own upserted row over the answer's older one",
      start: () => ten(2),
      pre: [START, upsert(ph(20, { uploader_name: "Live" }))],
      answer: [ph(10), ph(20, { uploader_name: "Stale" })],
    },
    { name: "removed then put back during the request", start: () => showing(ten(3), 10), pre: [START, remove(20), upsert(ph(20))], answer: [ph(10), ph(30)] },
    { name: "added then removed during the request, listed", start: () => showing(ten(2), 10), pre: [START, upsert(ph(99)), remove(99)], answer: [ph(10), ph(20), ph(99)] },
    { name: "two refreshStarteds before one answer", start: () => ten(3), pre: [START, remove(30), START], answer: [ph(10), ph(20), ph(30)] },
    { name: "with nothing pending, a refresh is applied as it is", start: () => ten(3), pre: [remove(30)], answer: [ph(10), ph(20), ph(30)] },
    { name: "a second answer after the first, no new request", start: () => ten(3), pre: [START, remove(30), refreshed(ph(10), ph(20))], answer: [ph(10), ph(20), ph(30)] },
    // beyond the existing cases: the answer changes the screen's membership
    { name: "the photo on screen leaving", start: () => showing(ten(3), 20), answer: [ph(10), ph(30)] },
    { name: "a new photo joining", start: () => showing(ten(3), 20), answer: [ph(10), ph(15), ph(20), ph(30)] },
    { name: "an emptied answer", start: () => showing(ten(3), 20), answer: [] },
    { name: "an answer into an empty screen", start: () => initRotation([]), answer: [ph(10), ph(20)] },
  ];
  for (const { name, start, pre = [], answer } of answers) {
    it(`equals refreshed of its snapshot: ${name}`, () => {
      const idList = answer.map((p) => p.id);
      // As the case is, and with the same pre-actions on a screen that is also mid-request.
      for (const before of [run(start(), ...pre), run(start(), START, upsert(ph(99)), remove(10), ...pre)]) {
        expect(rotationReducer(before, membership(idList, answer))).toEqual(
          rotationReducer(before, refreshed(...snapshotOf(before, idList, answer))),
        );
      }
    });
  }

  it("with the screen's own rows equal to the answer's, it is refreshed of the answer", () => {
    const s = showing(ten(4), 30);
    const answer = [ph(10), ph(20), ph(30), ph(35), ph(45)];
    const idList = answer.map((p) => p.id);
    expect(rotationReducer(s, membership(idList, answer))).toEqual(
      rotationReducer(s, refreshed(...answer.filter((p) => p.id !== id(40)))),
    );
  });

  it("the screen's own row wins over a fetched one", () => {
    const s = showing(ten(2), 10);
    const after = rotationReducer(s, membership([id(10), id(20)], [ph(10, { uploader_name: "Fetched" }), ph(20, { uploader_name: "Fetched" })]));
    expect(after.photos.map((p) => p.uploader_name)).toEqual(["Guest 10", "Guest 20"]);
  });

  it("a listed id with no row is not added", () => {
    const after = rotationReducer(showing(ten(2), 10), membership([id(10), id(20), id(77)]));
    expect(ids(after)).toEqual([10, 20].map(id));
  });

  it("a fetched row that is not approved and in the slideshow is not added", () => {
    const after = rotationReducer(
      showing(ten(1), 10),
      membership([id(10), id(20), id(30)], [ph(20, { status: "rejected" }), ph(30, { in_slideshow: false })]),
    );
    expect(ids(after)).toEqual([id(10)]);
  });

  it("a row that is not listed is ignored", () => {
    const after = rotationReducer(showing(ten(2), 10), membership([id(10), id(20)], [ph(15), ph(99)]));
    expect(ids(after)).toEqual([10, 20].map(id));
  });

  it("a listed new photo joins at its place, and the photo on screen does not move", () => {
    const s = showing(ten(3), 20);
    const after = rotationReducer(s, membership([10, 20, 25, 30].map(id), [ph(25)]));
    expect(ids(after)).toEqual([10, 20, 25, 30].map(id));
    expect(after.currentId).toBe(id(20));
    expect(after.fresh).toBe(false);
  });

  it("ids only: the photo on screen leaving cuts to its successor, which then gets a full display time", () => {
    const s = showing(ten(4), 20);
    const after = rotationReducer(s, membership([10, 30, 40].map(id)));
    expect(ids(after)).toEqual([10, 30, 40].map(id));
    expect(after.currentId).toBe(id(30));
    expect(after.fresh).toBe(true);
    expect(adv(after).currentId).toBe(id(30)); // the next advance is absorbed
  });

  it("ids only: the last photo on screen leaving wraps to the first", () => {
    const after = rotationReducer(showing(ten(3), 30), membership([10, 20].map(id)));
    expect(after.currentId).toBe(id(10));
  });

  it("with a refresh pending, a live remove(x) then a membership listing x keeps x out", () => {
    const s = showing(ten(3), 10);
    const after = run(s, START, remove(30), membership([10, 20, 30].map(id), [ph(30)]));
    expect(ids(after)).toEqual([10, 20].map(id));
    expect(after.pending).toBeNull();
    const gone = run(showing(ten(3), 10), START, remove(77), membership([10, 20, 77].map(id), [ph(77)]));
    expect(ids(gone)).toEqual([10, 20].map(id));
  });

  it("with a refresh pending, a live upsert(x) then a membership without x keeps x", () => {
    const after = run(showing(ten(2), 10), START, upsert(ph(99)), membership([10, 20].map(id)));
    expect(ids(after)).toEqual([10, 20, 99].map(id));
    expect(after.currentId).toBe(id(10));
  });

  it("a first photo arriving by upsert on an empty screen survives the membership", () => {
    const after = run(initRotation([]), START, upsert(ph(10)), membership([]));
    expect(ids(after)).toEqual([id(10)]);
    expect(after.currentId).toBe(id(10));
  });

  it("with nothing pending, a membership is applied as it is", () => {
    const after = run(ten(3), remove(30), membership([10, 20, 30].map(id), [ph(30)]));
    expect(ids(after)).toEqual([10, 20, 30].map(id));
    expect(after.pending).toBeNull();
  });
});

describe("actionFromChange (§7, §8a)", () => {
  const approved = ph(10);

  it("INSERT of an approved, in-slideshow row is an upsert", () => {
    expect(actionFromChange({ eventType: "INSERT", new: approved }, EVENT)).toEqual({ type: "upsert", photo: approved });
  });

  it("INSERT of a pending upload is a remove (it is not in the slideshow)", () => {
    const pending = ph(10, { status: "pending" });
    expect(actionFromChange({ eventType: "INSERT", new: pending }, EVENT)).toEqual({ type: "remove", id: pending.id });
  });

  it("UPDATE to rejected is a remove", () => {
    const row = ph(10, { status: "rejected" });
    expect(actionFromChange({ eventType: "UPDATE", new: row }, EVENT)).toEqual({ type: "remove", id: row.id });
  });

  it("UPDATE to out of the slideshow is a remove", () => {
    const row = ph(10, { in_slideshow: false });
    expect(actionFromChange({ eventType: "UPDATE", new: row }, EVENT)).toEqual({ type: "remove", id: row.id });
  });

  it("UPDATE to approved and in the slideshow is an upsert", () => {
    expect(actionFromChange({ eventType: "UPDATE", new: approved, old: { id: approved.id } }, EVENT)).toEqual({
      type: "upsert",
      photo: approved,
    });
  });

  it("DELETE with an id is a remove, DELETE without one is ignored", () => {
    expect(actionFromChange({ eventType: "DELETE", old: { id: "gone" } }, EVENT)).toEqual({ type: "remove", id: "gone" });
    expect(actionFromChange({ eventType: "DELETE", old: {} }, EVENT)).toBeNull();
    expect(actionFromChange({ eventType: "DELETE" }, EVENT)).toBeNull();
  });

  it("INSERT or UPDATE without a new id is ignored", () => {
    expect(actionFromChange({ eventType: "INSERT" }, EVENT)).toBeNull();
    expect(actionFromChange({ eventType: "UPDATE", new: { status: "approved", event_id: EVENT } }, EVENT)).toBeNull();
  });

  it("another event's row is ignored", () => {
    const other = ph(10, { event_id: "event-2" });
    expect(actionFromChange({ eventType: "INSERT", new: other }, EVENT)).toBeNull();
    expect(actionFromChange({ eventType: "UPDATE", new: other }, EVENT)).toBeNull();
  });
});

// A seeded pseudo-random run (US-53, second criterion). Mulberry32, so a
// failure reproduces from the seed.
describe("the property: only advance, or the current photo leaving, changes the current photo (US-53)", () => {
  const SEED = 20261201;
  const ACTIONS = 2500;
  const POOL = 30;
  // The small-pool variant (T4.2a): five ids, two on screen at the start, so the
  // run keeps passing through the empty state.
  const SMALL_SEED = 20261205;
  const SMALL_POOL = 5;
  const SMALL_ACTIONS = 6000;
  // Feature 014 T2.1: the same runs with a refresh's answer sometimes arriving by
  // id (`membership`). The two runs above keep share 0, so their streams are as before.
  const MEMBERSHIP_SEED = 20261206;
  const MEMBERSHIP_SMALL_SEED = 20261207;

  function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  type Stats = {
    counts: Record<string, number>;
    /** Times an action took the screen from showing a photo to empty. */
    emptied: number;
    emptiedByRemove: number;
    emptiedByRefresh: number;
    /** Times an action took the screen from empty to showing a photo. */
    filled: number;
    filledByUpsert: number;
    filledByRefresh: number;
    emptiedByMembership: number;
    filledByMembership: number;
  };

  /**
   * One seeded run. `emptyAnswer` is the chance that a refresh's whole answer is
   * empty: with a pool of 30 an empty answer by chance is vanishingly unlikely,
   * so the big run sets it to 0 and only the small-pool variant forces it.
   */
  function runProperty(
    seed: number,
    actions: number,
    pool: number,
    initial: number,
    emptyAnswer: number,
    membershipShare = 0,
  ): Stats {
    const rand = mulberry32(seed);
    const pick = (n: number) => Math.floor(rand() * n);
    // Each id has one fixed place in playing order; its other columns vary by version.
    const row = (n: number, version = 0, over: Partial<Photo> = {}) =>
      ph(n, { uploader_name: `v${version}`, ...over });

    const step = Math.max(1, Math.floor(pool / initial));
    let state = initRotation(Array.from({ length: initial }, (_, i) => row(i * step + 1)));
    let seq = 0;
    let version = 0;
    let lastStart = -1;
    let outstanding = false;
    // id -> the sequence number of its latest live removal not yet superseded.
    const removedLive = new Map<string, number>();
    // §4c race 2 (Feature 011 T4.2b): ids upserted live since the last refreshStarted,
    // and not removed since, survive that request's answer.
    const upsertedSince = new Set<string>();
    const counts: Record<string, number> = {};
    const used = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
    const stats: Stats = { counts, emptied: 0, emptiedByRemove: 0, emptiedByRefresh: 0, filled: 0, filledByUpsert: 0, filledByRefresh: 0, emptiedByMembership: 0, filledByMembership: 0 };

    for (let i = 0; i < actions; i++) {
      seq++;
      const before = state;
      const n = pick(pool) + 1;
      const r = rand();
      let action: RotationAction;
      if (r < 0.3) action = { type: "advance" };
      else if (r < 0.5) action = upsert(row(n, ++version));
      else if (r < 0.7) action = { type: "remove", id: id(n) };
      else if (r < 0.8) action = { type: "refreshStarted" };
      else if (outstanding) {
        const photos: Photo[] = [];
        for (let m = 1; m <= pool; m++) {
          if (rand() < 0.5) {
            const q = rand();
            photos.push(row(m, ++version, q < 0.1 ? { status: "pending" } : q < 0.2 ? { in_slideshow: false } : {}));
          }
        }
        // Sometimes the whole answer is empty (see `emptyAnswer`), and sometimes a duplicate rides along.
        if (rand() < emptyAnswer) photos.length = 0;
        else if (photos.length > 0 && rand() < 0.1) photos.push(photos[0]);
        if (membershipShare > 0 && rand() < membershipShare) {
          // The answer by id: the ids of `photos`, with full rows for a random part of
          // them (held or not), and sometimes a row for an id that is not listed.
          const listed = photos.map((q) => q.id);
          const rows = photos.filter(() => rand() < 0.6);
          if (rand() < 0.3) rows.push(row(pick(pool) + 1, ++version));
          action = { type: "membership", ids: listed, rows };
        } else action = { type: "refreshed", photos };
      } else action = { type: "advance" };
      used(action.type);

      // The model of §9a's third check.
      const held = new Map(before.photos.map((q) => [q.id, q]));
      // What the answer can bring: a refreshed row, or a fetched row for a listed id.
      let brought: Photo[] = [];
      let listedIds: Set<string> | null = null;
      if (action.type === "refreshed") {
        brought = action.photos;
        listedIds = new Set(action.photos.map((q) => q.id));
      } else if (action.type === "membership") {
        listedIds = new Set(action.ids);
        brought = action.rows.filter((q) => listedIds!.has(q.id));
      }
      if (action.type === "remove") {
        removedLive.set(action.id, seq);
        upsertedSince.delete(action.id);
      } else if (action.type === "upsert") {
        removedLive.delete(action.photo.id);
        if (outstanding) upsertedSince.add(action.photo.id);
      } else if (action.type === "refreshStarted") {
        lastStart = seq;
        outstanding = true;
        upsertedSince.clear();
      } else if (action.type === "refreshed" || action.type === "membership") {
        outstanding = false;
        for (const p of brought) {
          const removedAt = removedLive.get(p.id);
          if (removedAt !== undefined && removedAt < lastStart && p.status === "approved" && p.in_slideshow) {
            removedLive.delete(p.id);
          }
        }
      }

      state = rotationReducer(state, action);

      const wasEmpty = before.photos.length === 0;
      const isEmpty = state.photos.length === 0;
      if (!wasEmpty && isEmpty) {
        stats.emptied++;
        if (action.type === "remove") stats.emptiedByRemove++;
        if (action.type === "refreshed") stats.emptiedByRefresh++;
        if (action.type === "membership") stats.emptiedByMembership++;
      }
      if (wasEmpty && !isEmpty) {
        stats.filled++;
        if (action.type === "upsert") stats.filledByUpsert++;
        if (action.type === "refreshed") stats.filledByRefresh++;
        if (action.type === "membership") stats.filledByMembership++;
      }

      // Invariants (§8a).
      const got = ids(state);
      expect(new Set(got).size, `unique ids after #${i} ${action.type}`).toBe(got.length);
      for (let k = 1; k < state.photos.length; k++) {
        expect(comparePlayingOrder(state.photos[k - 1], state.photos[k]), `order after #${i}`).toBeLessThan(0);
      }
      if (state.photos.length === 0) expect(state.currentId, `empty after #${i}`).toBeNull();
      else expect(got, `current is a member after #${i}`).toContain(state.currentId);
      for (const p of state.photos) {
        expect(p.status === "approved" && p.in_slideshow, `showable after #${i}`).toBe(true);
      }

      // No action but advance changes the current photo while it is still present.
      if (action.type !== "advance" && before.currentId !== null && got.includes(before.currentId)) {
        expect(state.currentId, `#${i} ${action.type} moved the screen`).toBe(before.currentId);
      }

      // §4c race 2: an id upserted live since the request was made survives its answer.
      if (action.type === "refreshed" || action.type === "membership") {
        for (const upId of upsertedSince) {
          expect(got, `#${i} ${action.type} lost ${upId}, upserted since the request`).toContain(upId);
        }
        upsertedSince.clear();
      }

      // A membership: a held photo it lists stays held, with the screen's own row; nothing
      // appears that it did not list, unless a live upsert put it there since the request.
      if (action.type === "membership") {
        const listed = listedIds!;
        for (const [heldId, heldRow] of held) {
          if (listed.has(heldId)) {
            expect(state.photos.find((q) => q.id === heldId), `#${i} membership dropped listed ${heldId}`).toBe(heldRow);
          }
        }
        for (const gotId of got) {
          expect(
            listed.has(gotId) || held.has(gotId),
            `#${i} membership added ${gotId}, which it did not list`,
          ).toBe(true);
        }
      }

      // A live-removed id is not back until it is upserted or a later request brings it.
      for (const goneId of removedLive.keys()) {
        expect(got, `#${i} ${action.type} resurrected ${goneId}`).not.toContain(goneId);
      }
    }

    return stats;
  }

  it(`holds over ${ACTIONS} actions (seed ${SEED})`, () => {
    const { counts } = runProperty(SEED, ACTIONS, POOL, 10, 0);
    // The run exercised every kind of action.
    for (const k of ["advance", "upsert", "remove", "refreshStarted", "refreshed"]) {
      expect(counts[k] ?? 0, `${k} was exercised`).toBeGreaterThan(50);
    }
  });

  it(`holds over ${ACTIONS} actions when answers arrive by id (seed ${MEMBERSHIP_SEED})`, () => {
    const { counts } = runProperty(MEMBERSHIP_SEED, ACTIONS, POOL, 10, 0, 0.5);
    for (const k of ["advance", "upsert", "remove", "refreshStarted", "refreshed", "membership"]) {
      expect(counts[k] ?? 0, `${k} was exercised`).toBeGreaterThan(50);
    }
  });

  it(`holds over ${SMALL_ACTIONS} actions on a small pool that keeps emptying, answers by id included (seed ${MEMBERSHIP_SMALL_SEED})`, () => {
    const st = runProperty(MEMBERSHIP_SMALL_SEED, SMALL_ACTIONS, SMALL_POOL, 2, 0.15, 0.5);
    for (const k of ["advance", "upsert", "remove", "refreshStarted", "refreshed", "membership"]) {
      expect(st.counts[k] ?? 0, `${k} was exercised`).toBeGreaterThan(50);
    }
    expect(st.emptiedByMembership, "a membership emptying the screen").toBeGreaterThanOrEqual(3);
    expect(st.filledByMembership, "a first photo arriving by a membership").toBeGreaterThanOrEqual(3);
    expect(st.filledByUpsert, "a first photo arriving by upsert").toBeGreaterThanOrEqual(3);
  });

  it(`holds over ${SMALL_ACTIONS} actions on a small pool that keeps emptying (seed ${SMALL_SEED})`, () => {
    const st = runProperty(SMALL_SEED, SMALL_ACTIONS, SMALL_POOL, 2, 0.15);
    for (const k of ["advance", "upsert", "remove", "refreshStarted", "refreshed"]) {
      expect(st.counts[k] ?? 0, `${k} was exercised`).toBeGreaterThan(50);
    }
    // It passes through the empty state again and again, by each route (US-51, US-52).
    expect(st.emptied, "times the screen emptied").toBeGreaterThanOrEqual(10);
    expect(st.emptiedByRemove, "the last photo leaving by a live remove").toBeGreaterThanOrEqual(3);
    expect(st.emptiedByRefresh, "a refresh emptying the screen").toBeGreaterThanOrEqual(3);
    expect(st.filled, "times a first photo arrived").toBeGreaterThanOrEqual(10);
    expect(st.filledByUpsert, "a first photo arriving by upsert").toBeGreaterThanOrEqual(3);
    expect(st.filledByRefresh, "a first photo arriving by a refresh").toBeGreaterThanOrEqual(3);
  });
});
