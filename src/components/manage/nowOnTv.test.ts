import { describe, expect, it } from "vitest";
import type { Photo } from "@/lib/supabase/types";
import {
  NOW_FIRST_WAIT_MS,
  NOW_SETTLE_MS,
  NOW_SLOTS,
  NOW_STALE_MS,
  initialNowState,
  nowReducer,
  nowView,
  rowsWanted,
  tapTarget,
  type NowAction,
  type NowState,
} from "./nowOnTv";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const photo = (n: number, over: Partial<Photo> = {}): Photo =>
  ({ id: u(n), event_id: "e1", status: "approved", in_slideshow: true, created_at: "2026-11-30T10:00:00+00:00", ...over }) as Photo;

const report = (screen: string, nums: number[], now: number): NowAction => ({
  type: "report",
  payload: { v: 1, screen, ids: nums.map(u) },
  now,
});
const run = (s: NowState, ...actions: NowAction[]) => actions.reduce(nowReducer, s);
/** A state whose row appeared at `at`. */
const shown = (at = 0) => run(initialNowState(), { type: "shown", now: at });
const slotIds = (s: NowState) => nowView(s).slots.map((x) => x.id);
const nums = (s: NowState) => slotIds(s).map((id) => (id === null ? null : Number(id.slice(-12))));

describe("constants (design §4e)", () => {
  it("are the design's", () => {
    expect(NOW_SLOTS).toBe(3);
    expect(NOW_FIRST_WAIT_MS).toBe(12_000);
    expect(NOW_STALE_MS).toBe(25_000);
    expect(NOW_SETTLE_MS).toBe(1_000);
  });
});

describe("waiting, and the first report fills the row in playing order (P5, P15)", () => {
  it("starts waiting, with three empty slots", () => {
    const v = nowView(shown());
    expect(v.status).toBe("waiting");
    expect(v.slots).toHaveLength(3);
    expect(v.slots.every((x) => x.kind === "empty" && x.id === null)).toBe(true);
    expect(v.nowIndex).toBeNull();
    expect(v.others).toBe(0);
  });

  it("a first report [n, b1, b2] fills [b2, b1, n], with Now on the right", () => {
    const s = run(shown(), report("s1", [3, 2, 1], 100));
    expect(nums(s)).toEqual([1, 2, 3]);
    expect(nowView(s).status).toBe("showing");
    expect(nowView(s).nowIndex).toBe(2);
  });

  it("[n] alone fills the left slot", () => {
    const s = run(shown(), report("s1", [3], 100));
    expect(nums(s)).toEqual([3, null, null]);
    expect(nowView(s).nowIndex).toBe(0);
  });

  it("[n, b1] fills the left two, oldest first", () => {
    const s = run(shown(), report("s1", [3, 2], 100));
    expect(nums(s)).toEqual([2, 3, null]);
    expect(nowView(s).nowIndex).toBe(1);
  });

  it("then [n2, n] puts n2 in the second slot, and the Now index moves right", () => {
    const s = run(shown(), report("s1", [3], 100), report("s1", [4, 3], 5_100));
    expect(nums(s)).toEqual([3, 4, null]);
    expect(nowView(s).nowIndex).toBe(1);
  });

  it("with three full, the next new id takes the oldest's slot: the index wraps from 2 to 0", () => {
    let s = run(shown(), report("s1", [3, 2, 1], 100));
    expect(nowView(s).nowIndex).toBe(2);
    s = run(s, report("s1", [4, 3, 2], 5_100));
    expect(nums(s)).toEqual([4, 2, 3]);
    expect(nowView(s).nowIndex).toBe(0);
    s = run(s, report("s1", [5, 4, 3], 10_100));
    expect(nums(s)).toEqual([4, 5, 3]);
    expect(nowView(s).nowIndex).toBe(1);
  });

  it("the photos that stay keep their slot and their `since`; the new one's `since` is its arrival", () => {
    const a = run(shown(), report("s1", [3, 2, 1], 100));
    const b = run(a, report("s1", [4, 3, 2], 5_100));
    const va = nowView(a).slots;
    const vb = nowView(b).slots;
    expect(vb[1].since).toBe(va[1].since);
    expect(vb[2].since).toBe(va[2].since);
    expect(vb[0].since).toBe(5_100);
    // The very same slot objects, so nothing about them is rebuilt.
    expect(b.slots[1]).toBe(a.slots[1]);
    expect(b.slots[2]).toBe(a.slots[2]);
  });

  it("two new ids at once (a missed report) take the free slots oldest first, starting right of the newest photo kept", () => {
    let s = run(shown(), report("s1", [3, 2, 1], 100)); // [1,2,3], Now at 2
    s = run(s, report("s1", [5, 4, 3], 15_100)); // 3 kept (slot 2); free: 0, 1; wraps to 0 then 1
    expect(nums(s)).toEqual([4, 5, 3]);
    expect(nowView(s).nowIndex).toBe(1);
  });

  it("a report sharing nothing with the slots is a fill from empty", () => {
    let s = run(shown(), report("s1", [3, 2, 1], 100));
    s = run(s, report("s1", [9, 8, 7], 20_100));
    expect(nums(s)).toEqual([7, 8, 9]);
    expect(nowView(s).nowIndex).toBe(2);
    expect(nowView(s).slots.every((x) => x.since === 20_100)).toBe(true);
  });

  it("[] says nothing is on the TV and empties the slots", () => {
    let s = run(shown(), report("s1", [3, 2, 1], 100));
    s = run(s, report("s1", [], 5_100));
    expect(nowView(s).status).toBe("nothing");
    expect(nums(s)).toEqual([null, null, null]);
    expect(nowView(s).nowIndex).toBeNull();
    // and the next photo fills from empty
    s = run(s, report("s1", [4], 10_100));
    expect(nowView(s).status).toBe("showing");
    expect(nums(s)).toEqual([4, null, null]);
  });

  it("a new photo in a slot starts with no row, not missing, not off", () => {
    const s = run(shown(), report("s1", [3], 100));
    expect(s.slots[0]).toMatchObject({ id: u(3), row: null, missing: false, off: false });
  });
});

describe("not reporting: the first wait and the stale bound (P7)", () => {
  it("no report: waiting at 11,999 ms, not reporting at 12,000", () => {
    const s = shown(1_000);
    expect(nowView(run(s, { type: "tick", now: 1_000 + NOW_FIRST_WAIT_MS - 1 })).status).toBe("waiting");
    expect(nowView(run(s, { type: "tick", now: 1_000 + NOW_FIRST_WAIT_MS })).status).toBe("notReporting");
  });

  it("a followed screen silent for 24,999 ms still shows; at 25,000 the slots clear and the TV isn't reporting", () => {
    const s = run(shown(0), report("s1", [3, 2, 1], 1_000));
    const before = run(s, { type: "tick", now: 1_000 + NOW_STALE_MS - 1 });
    expect(nowView(before).status).toBe("showing");
    expect(nums(before)).toEqual([1, 2, 3]);
    const after = run(s, { type: "tick", now: 1_000 + NOW_STALE_MS });
    expect(nowView(after).status).toBe("notReporting");
    expect(nums(after)).toEqual([null, null, null]);
    expect(nowView(after).nowIndex).toBeNull();
  });

  it("a heartbeat (the same report again) keeps the screen fresh, and keeps the slots as they were", () => {
    const a = run(shown(0), report("s1", [3, 2, 1], 1_000));
    const b = run(a, report("s1", [3, 2, 1], 11_000), report("s1", [3, 2, 1], 21_000));
    expect(nowView(run(b, { type: "tick", now: 40_000 })).status).toBe("showing");
    expect(nowView(run(b, { type: "tick", now: 46_000 })).status).toBe("notReporting");
    expect(b.slots).toEqual(a.slots);
  });

  it("recovers after stale: the next report fills from empty", () => {
    let s = run(shown(0), report("s1", [3, 2, 1], 1_000), { type: "tick", now: 40_000 });
    expect(nowView(s).status).toBe("notReporting");
    s = run(s, report("s1", [4, 3, 2], 41_000));
    expect(nowView(s).status).toBe("showing");
    expect(nums(s)).toEqual([2, 3, 4]);
    expect(nowView(s).nowIndex).toBe(2);
  });

  it("recovers after the first wait ran out", () => {
    let s = run(shown(0), { type: "tick", now: 13_000 });
    expect(nowView(s).status).toBe("notReporting");
    s = run(s, report("s1", [3], 14_000));
    expect(nowView(s).status).toBe("showing");
  });

  it("a nothing-on-the-TV screen that goes silent is not reporting either", () => {
    const s = run(shown(0), report("s1", [], 1_000), { type: "tick", now: 1_000 + NOW_STALE_MS });
    expect(nowView(s).status).toBe("notReporting");
  });

  it("joinFailed shows not reporting at once, and a later report recovers", () => {
    let s = run(shown(0), { type: "joinFailed", now: 100 });
    expect(nowView(s).status).toBe("notReporting");
    s = run(s, report("s1", [3], 5_000));
    expect(nowView(s).status).toBe("showing");
  });
});

describe("several screens (P8)", () => {
  it("follows the screen heard from first, and counts the others", () => {
    const s = run(shown(0), report("s1", [3, 2, 1], 1_000), report("s2", [9, 8, 7], 2_000));
    expect(nums(s)).toEqual([1, 2, 3]);
    expect(nowView(s).others).toBe(1);
  });

  it("another screen's report does not move the row", () => {
    const a = run(shown(0), report("s1", [3, 2, 1], 1_000));
    const b = run(a, report("s2", [9, 8, 7], 2_000), report("s2", [10, 9, 8], 7_000));
    expect(b.slots).toEqual(a.slots);
  });

  it("switches to the next longest when the followed one goes stale, filling from empty", () => {
    let s = run(shown(0), report("s1", [3, 2, 1], 1_000), report("s2", [9, 8, 7], 2_000));
    s = run(s, report("s2", [10, 9, 8], 20_000), { type: "tick", now: 1_000 + NOW_STALE_MS });
    expect(nowView(s).status).toBe("showing");
    expect(nums(s)).toEqual([8, 9, 10]);
    expect(nowView(s).others).toBe(0);
  });

  it("when the others go stale they are not counted", () => {
    let s = run(shown(0), report("s1", [3], 1_000), report("s2", [9], 2_000));
    expect(nowView(s).others).toBe(1);
    s = run(s, report("s1", [3], 20_000), { type: "tick", now: 2_000 + NOW_STALE_MS });
    expect(nowView(s).others).toBe(0);
    expect(nowView(s).status).toBe("showing");
  });

  it("a reloaded TV is a new screen: the old one stays followed while it is fresh", () => {
    const s = run(shown(0), report("old", [3], 1_000), report("new", [3], 2_000));
    expect(nowView(s).others).toBe(1);
  });
});

describe("shown and malformed reports", () => {
  it("shown forgets every screen and empties the slots, then waits again", () => {
    let s = run(shown(0), report("s1", [3, 2, 1], 1_000), report("s2", [9], 2_000));
    s = run(s, { type: "shown", now: 50_000 });
    const v = nowView(s);
    expect(v.status).toBe("waiting");
    expect(v.others).toBe(0);
    expect(nums(s)).toEqual([null, null, null]);
    // timed from that moment
    expect(nowView(run(s, { type: "tick", now: 50_000 + NOW_FIRST_WAIT_MS - 1 })).status).toBe("waiting");
    expect(nowView(run(s, { type: "tick", now: 50_000 + NOW_FIRST_WAIT_MS })).status).toBe("notReporting");
    // and the first report fills from the left
    expect(nums(run(s, report("s1", [4, 3, 2], 51_000)))).toEqual([2, 3, 4]);
  });

  it("a malformed report is ignored: the very same state back", () => {
    const s = run(shown(0), report("s1", [3], 1_000));
    for (const payload of [null, {}, { v: 2, screen: "s1", ids: [] }, { v: 1, screen: "s1", ids: ["x"] }, "text"]) {
      expect(nowReducer(s, { type: "report", payload, now: 2_000 })).toBe(s);
    }
  });
});

describe("identity: nothing changed means the same object (§4e)", () => {
  it("a tick that changes nothing returns the same state", () => {
    const s = run(shown(0), report("s1", [3, 2, 1], 1_000));
    expect(nowReducer(s, { type: "tick", now: 2_000 })).toBe(s);
    const w = shown(0);
    expect(nowReducer(w, { type: "tick", now: 5_000 })).toBe(w);
    const n = run(w, { type: "tick", now: 13_000 });
    expect(nowReducer(n, { type: "tick", now: 14_000 })).toBe(n);
  });

  it("a tick before the row has appeared changes nothing", () => {
    const s = initialNowState();
    expect(nowReducer(s, { type: "tick", now: 100_000 })).toBe(s);
  });

  it("the same report twice at the same moment returns the same state object", () => {
    const s = run(shown(0), report("s1", [3, 2, 1], 1_000));
    expect(nowReducer(s, report("s1", [3, 2, 1], 1_000))).toBe(s);
  });

  it("the same report again later keeps every slot object (only the screen's last-heard time moves)", () => {
    const s = run(shown(0), report("s1", [3, 2, 1], 1_000));
    const t = nowReducer(s, report("s1", [3, 2, 1], 11_000));
    expect(t.slots).toBe(s.slots);
  });
});

describe("rows, the latch and what is wanted (§4e, P17)", () => {
  const filled = () => run(shown(0), report("s1", [3, 2, 1], 1_000)); // slots 1, 2, 3

  it("rowsWanted lists the slots with no row that are not missing", () => {
    const s = filled();
    expect(rowsWanted(s).sort()).toEqual([u(1), u(2), u(3)]);
    const t = run(s, { type: "rows", rows: [photo(2)] }, { type: "missing", ids: [u(3)] });
    expect(rowsWanted(t)).toEqual([u(1)]);
    expect(rowsWanted(shown())).toEqual([]);
  });

  it("rows sets a slot's row, and ignores ids in no slot (the same object back)", () => {
    const s = filled();
    const t = run(s, { type: "rows", rows: [photo(2)] });
    expect(t.slots[1].row).toEqual(photo(2));
    expect(nowView(t).slots[1].kind).toBe("live");
    expect(nowView(t).slots[0].kind).toBe("loading");
    expect(nowReducer(s, { type: "rows", rows: [photo(99)] })).toBe(s);
    expect(nowReducer(s, { type: "rows", rows: [] })).toBe(s);
  });

  it("a row that is no longer approved and in the slideshow sets off", () => {
    const s = filled();
    const a = run(s, { type: "rows", rows: [photo(2, { in_slideshow: false })] });
    expect(a.slots[1].off).toBe(true);
    expect(nowView(a).slots[1].kind).toBe("off");
    const b = run(s, { type: "rows", rows: [photo(2, { status: "rejected", in_slideshow: false })] });
    expect(nowView(b).slots[1].kind).toBe("off");
  });

  it("off stays set when a later row shows the photo back (P17)", () => {
    let s = run(filled(), { type: "rows", rows: [photo(2, { in_slideshow: false })] });
    s = run(s, { type: "rows", rows: [photo(2)] });
    expect(s.slots[1].off).toBe(true);
    expect(nowView(s).slots[1].kind).toBe("off");
  });

  it("gone sets off", () => {
    const s = run(filled(), { type: "rows", rows: [photo(1), photo(2), photo(3)] }, { type: "gone", ids: [u(1)] });
    expect(nowView(s).slots[0].kind).toBe("off");
    expect(nowView(s).slots[1].kind).toBe("live");
  });

  it("gone for an id in no slot, or already off, returns the same state", () => {
    const s = run(filled(), { type: "gone", ids: [u(1)] });
    expect(nowReducer(s, { type: "gone", ids: [u(1)] })).toBe(s);
    expect(nowReducer(s, { type: "gone", ids: [u(99)] })).toBe(s);
  });

  it("missing marks only slots without a row", () => {
    const s = run(filled(), { type: "rows", rows: [photo(2)] }, { type: "missing", ids: [u(1), u(2)] });
    expect(nowView(s).slots[0].kind).toBe("missing");
    expect(nowView(s).slots[1].kind).toBe("live");
    expect(nowReducer(s, { type: "missing", ids: [u(2)] })).toBe(s);
  });

  it("a row arriving for a missing slot clears missing", () => {
    const s = run(filled(), { type: "missing", ids: [u(1)] }, { type: "rows", rows: [photo(1)] });
    expect(nowView(s).slots[0].kind).toBe("live");
  });

  it("a new photo in the slot clears off, row and missing (and a kept slot keeps them)", () => {
    let s = run(filled(), { type: "rows", rows: [photo(1), photo(2), photo(3, { in_slideshow: false })] });
    expect(nowView(s).slots[2].kind).toBe("off");
    s = run(s, report("s1", [4, 3, 2], 6_000)); // 4 takes slot 0 (photo 1's)
    expect(s.slots[0]).toMatchObject({ id: u(4), row: null, missing: false, off: false });
    expect(s.slots[2].off).toBe(true); // 3 stays in its slot, still off
  });

  it("rows and the latch survive a heartbeat", () => {
    let s = run(filled(), { type: "rows", rows: [photo(3, { in_slideshow: false })] });
    s = run(s, report("s1", [3, 2, 1], 11_000));
    expect(nowView(s).slots[2].kind).toBe("off");
  });

  it("a slot's row refreshed by a matching row keeps the slot live and updates the photo", () => {
    const s = run(filled(), { type: "rows", rows: [photo(2, { uploader_name: "Ann" })] });
    expect(s.slots[1].row?.uploader_name).toBe("Ann");
    expect(nowView(s).slots[1].kind).toBe("live");
  });
});

describe("tapTarget (§4g)", () => {
  const slot = { id: "a", since: 0 };

  it("with a pointerdown record: acts when the photo had been there 1,000 ms, not 999", () => {
    expect(tapTarget(slot, { id: "a", since: 0, at: 999 }, 5_000)).toBeNull();
    expect(tapTarget(slot, { id: "a", since: 0, at: 1_000 }, 5_000)).toBe("a");
  });

  it("with a record whose photo has since left the slot: still the recorded photo, judged by the record's since", () => {
    const now = { id: "b", since: 4_900 };
    expect(tapTarget(now, { id: "a", since: 0, at: 3_000 }, 5_000)).toBe("a");
    expect(tapTarget(now, { id: "a", since: 2_500, at: 3_000 }, 5_000)).toBeNull();
  });

  it("without a record (a keyboard): the slot's photo, judged by the click time", () => {
    expect(tapTarget(slot, null, 999)).toBeNull();
    expect(tapTarget(slot, null, 1_000)).toBe("a");
  });

  it("an empty slot or a record of an empty slot is never a target", () => {
    expect(tapTarget({ id: null, since: 0 }, null, 9_000)).toBeNull();
    expect(tapTarget(slot, { id: null, since: 0, at: 9_000 }, 9_000)).toBeNull();
  });
});
