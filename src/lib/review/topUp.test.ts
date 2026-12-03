import { describe, expect, it } from "vitest";
import type { Photo } from "@/lib/supabase/types";
import {
  dropDecidedDuring,
  needsReviewView,
  shouldTopUp,
  type LoadOutcome,
  type NeedsReviewInput,
} from "./topUp";

// Feature 012 design §2a (when it fires), §2c (what the grid shows), §2b (rows
// decided during a load), §2f (the interface).

const photo = (id: string): Photo =>
  ({ id, event_id: "e1", status: "pending", in_slideshow: false, created_at: "2026-12-01T10:00:00+00:00" }) as Photo;

const input = (over: Partial<NeedsReviewInput> = {}): NeedsReviewInput => ({
  held: 0,
  count: 5,
  gen: 3,
  last: null,
  loading: false,
  ...over,
});

const fire = (over: Partial<NeedsReviewInput & { desktop: boolean; inFlight: boolean }> = {}) =>
  shouldTopUp({ ...input(), desktop: true, inFlight: false, ...over });

describe("shouldTopUp (§2a)", () => {
  it("fires when all five conditions hold: desktop, nothing held, photos waiting, nothing in flight, no outcome at this generation", () => {
    expect(fire()).toBe(true);
  });

  it("is checked over every combination of the five conditions: only the all-true one fires", () => {
    // Each condition is true or false; "photos waiting" is true as count 5 and
    // false as count 0; "no outcome at this generation" is true as null and
    // false as a failure at this generation.
    for (let bits = 0; bits < 32; bits++) {
      const desktop = !!(bits & 1);
      const empty = !!(bits & 2);
      const waiting = !!(bits & 4);
      const idle = !!(bits & 8);
      const fresh = !!(bits & 16);
      const got = shouldTopUp({
        held: empty ? 0 : 4,
        count: waiting ? 5 : 0,
        gen: 3,
        last: fresh ? null : { outcome: "failed", gen: 3 },
        loading: false,
        desktop,
        inFlight: !idle,
      });
      expect(got, `bits ${bits.toString(2).padStart(5, "0")}`).toBe(desktop && empty && waiting && idle && fresh);
    }
  });

  it("does not top up in the phone layout, which has no grid", () => {
    expect(fire({ desktop: false })).toBe(false);
  });

  it("does not top up while the grid holds any card", () => {
    expect(fire({ held: 1 })).toBe(false);
    expect(fire({ held: 8 })).toBe(false);
  });

  it("does not top up when the server says nothing is waiting", () => {
    expect(fire({ count: 0 })).toBe(false);
  });

  it("tries when the count is not known yet: the first page answers what the count could not", () => {
    expect(fire({ count: null })).toBe(true);
  });

  it("does not start a second load while one is in flight, whichever trigger started it", () => {
    expect(fire({ inFlight: true })).toBe(false);
  });

  it("does not top up again at a generation where a load came back failed", () => {
    expect(fire({ gen: 3, last: { outcome: "failed", gen: 3 } })).toBe(false);
  });

  it("does not top up again at a generation where a load came back empty", () => {
    expect(fire({ gen: 3, last: { outcome: "empty", gen: 3 } })).toBe(false);
  });

  it("tries again once a newer count has arrived since the failure or the empty page", () => {
    expect(fire({ gen: 4, last: { outcome: "failed", gen: 3 } })).toBe(true);
    expect(fire({ gen: 4, last: { outcome: "empty", gen: 3 } })).toBe(true);
  });

  it("fires with an unknown count and a failure from an older generation", () => {
    expect(fire({ count: null, gen: 7, last: { outcome: "failed", gen: 6 } })).toBe(true);
  });
});

describe("needsReviewView (§2c)", () => {
  describe("the grid holds cards", () => {
    it("with more waiting than held: the grid, and a bar 'Showing 1–H of N' with Load more", () => {
      expect(needsReviewView(input({ held: 8, count: 14 }))).toEqual({
        body: "grid",
        bar: { held: 8, count: 14, loading: false, failed: false },
      });
    });

    it("with as many waiting as held: the grid and no bar", () => {
      expect(needsReviewView(input({ held: 8, count: 8 }))).toEqual({ body: "grid", bar: null });
    });

    it("with fewer waiting than held (the count is a hint that lags): the grid and no bar", () => {
      expect(needsReviewView(input({ held: 8, count: 5 }))).toEqual({ body: "grid", bar: null });
    });

    it("with the count unknown: the grid and no bar, as today", () => {
      expect(needsReviewView(input({ held: 8, count: null }))).toEqual({ body: "grid", bar: null });
    });

    it("the bar is loading while a load the person asked for is in flight", () => {
      expect(needsReviewView(input({ held: 8, count: 14, loading: true }))).toEqual({
        body: "grid",
        bar: { held: 8, count: 14, loading: true, failed: false },
      });
    });

    it("the bar is failed after a failed load, while nothing is loading", () => {
      expect(needsReviewView(input({ held: 8, count: 14, last: { outcome: "failed", gen: 3 } }))).toEqual({
        body: "grid",
        bar: { held: 8, count: 14, loading: false, failed: true },
      });
    });

    it("loading wins over a recorded failure: the retry is in flight", () => {
      expect(
        needsReviewView(input({ held: 8, count: 14, loading: true, last: { outcome: "failed", gen: 3 } })),
      ).toEqual({ body: "grid", bar: { held: 8, count: 14, loading: true, failed: false } });
    });

    it("an empty outcome is not a failure of the bar", () => {
      expect(needsReviewView(input({ held: 8, count: 14, last: { outcome: "empty", gen: 3 } }))).toEqual({
        body: "grid",
        bar: { held: 8, count: 14, loading: false, failed: false },
      });
    });
  });

  describe("the grid holds nothing", () => {
    it("with nothing waiting (known): 'Nothing waiting on you.' and no bar", () => {
      expect(needsReviewView(input({ count: 0 }))).toEqual({ body: "nothing" });
    });

    it("with photos waiting and no outcome yet: loading, with N waiting", () => {
      expect(needsReviewView(input({ count: 5 }))).toEqual({ body: "loading", waiting: 5 });
    });

    it("with photos waiting and a failure at this generation: failed, with Try again", () => {
      expect(needsReviewView(input({ count: 5, last: { outcome: "failed", gen: 3 } }))).toEqual({
        body: "failed",
        waiting: 5,
      });
    });

    it("with photos waiting and an empty page at this generation: checking, with Load more", () => {
      expect(needsReviewView(input({ count: 5, last: { outcome: "empty", gen: 3 } }))).toEqual({
        body: "checking",
        waiting: 5,
      });
    });

    it("an outcome from an older generation says nothing about this one: loading", () => {
      expect(needsReviewView(input({ count: 5, gen: 4, last: { outcome: "failed", gen: 3 } }))).toEqual({
        body: "loading",
        waiting: 5,
      });
      expect(needsReviewView(input({ count: 5, gen: 4, last: { outcome: "empty", gen: 3 } }))).toEqual({
        body: "loading",
        waiting: 5,
      });
    });

    it("the unknown count: 'Photos may be waiting' (waiting is null), in every state, never 'nothing'", () => {
      expect(needsReviewView(input({ count: null }))).toEqual({ body: "loading", waiting: null });
      expect(needsReviewView(input({ count: null, last: { outcome: "failed", gen: 3 } }))).toEqual({
        body: "failed",
        waiting: null,
      });
      expect(needsReviewView(input({ count: null, last: { outcome: "empty", gen: 3 } }))).toEqual({
        body: "checking",
        waiting: null,
      });
    });

    it("a load the person asked for takes precedence over a recorded outcome: loading, whatever was recorded", () => {
      const outcomes: LoadOutcome[] = [null, { outcome: "failed", gen: 3 }, { outcome: "empty", gen: 3 }];
      for (const last of outcomes) {
        expect(needsReviewView(input({ count: 5, loading: true, last })), JSON.stringify(last)).toEqual({
          body: "loading",
          waiting: 5,
        });
      }
    });

    it("loading takes precedence for an unknown count too", () => {
      expect(needsReviewView(input({ count: null, loading: true, last: { outcome: "failed", gen: 3 } }))).toEqual({
        body: "loading",
        waiting: null,
      });
    });

    it("never says 'nothing' unless the count is known to be 0, over every state of the rest", () => {
      for (const count of [null, 1, 5, 14]) {
        for (const loading of [false, true]) {
          for (const last of [null, { outcome: "failed", gen: 3 }, { outcome: "empty", gen: 3 }] as LoadOutcome[]) {
            for (const gen of [3, 4]) {
              const v = needsReviewView(input({ count, loading, last, gen }));
              expect(v.body, JSON.stringify({ count, loading, last, gen })).not.toBe("nothing");
            }
          }
        }
      }
    });
  });
});

describe("dropDecidedDuring (§2b)", () => {
  it("nothing to drop: every row, in order", () => {
    const rows = [photo("a"), photo("b"), photo("c")];
    expect(dropDecidedDuring(rows, new Set()).map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(dropDecidedDuring(rows, new Set(["z"])).map((p) => p.id)).toEqual(["a", "b", "c"]);
  });

  it("some dropped: the rest, in order", () => {
    const rows = [photo("a"), photo("b"), photo("c"), photo("d")];
    expect(dropDecidedDuring(rows, new Set(["b", "d", "not-in-the-page"])).map((p) => p.id)).toEqual(["a", "c"]);
  });

  it("all dropped: nothing", () => {
    const rows = [photo("a"), photo("b")];
    expect(dropDecidedDuring(rows, new Set(["a", "b"]))).toEqual([]);
  });

  it("an empty page stays empty", () => {
    expect(dropDecidedDuring([], new Set(["a"]))).toEqual([]);
  });

  it("does not change the rows it is given", () => {
    const rows = [photo("a"), photo("b")];
    dropDecidedDuring(rows, new Set(["a"]));
    expect(rows.map((p) => p.id)).toEqual(["a", "b"]);
  });
});
