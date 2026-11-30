import { describe, expect, it } from "vitest";
import {
  appendPage,
  completionState,
  currentOf,
  dropDecided,
  elsewhereMessage,
  initQueue,
  isCurrentDisplaced,
  progressFigures,
  reviewSkipped,
  skipCurrent,
  tallyText,
} from "./session";
import type { Photo } from "@/lib/supabase/types";

const p = (n: number): Photo =>
  ({
    id: `id-${String(n).padStart(2, "0")}`,
    created_at: `2026-11-30T10:00:${String(n).padStart(2, "0")}+00:00`,
    status: "pending",
  }) as Photo;
const ps = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => p(from + i));
const ids = (xs: Photo[]) => xs.map((x) => x.id);

describe("progressFigures (T1.8)", () => {
  it("bar tracks the shared remaining count, not the private tally", () => {
    expect(progressFigures({ batchTotal: 200, remaining: 150 }).pct).toBe(25);
    expect(progressFigures({ batchTotal: 200, remaining: 0 }).pct).toBe(100);
  });
  it("is clamped and safe for an empty batch", () => {
    expect(progressFigures({ batchTotal: 0, remaining: 0 }).pct).toBe(100);
    expect(progressFigures({ batchTotal: 10, remaining: 12 }).pct).toBe(0);
  });
  it("tallyText labels the reviewer's own work", () => {
    expect(tallyText({ approved: 9, rejected: 3, skipped: 2 })).toBe(
      "You: 12 decided (9 approved · 3 rejected · 2 skipped)",
    );
  });
});

describe("queue state", () => {
  it("walks oldest-first and skip moves the current photo aside", () => {
    let s = initQueue(ps(1, 3), 10);
    expect(currentOf(s)?.id).toBe("id-01");
    s = skipCurrent(s);
    expect(currentOf(s)?.id).toBe("id-02");
    expect(ids(s.skipped)).toEqual(["id-01"]);
  });

  it("is exhausted when a page comes back short", () => {
    expect(initQueue(ps(1, 3), 10).exhausted).toBe(true);
    expect(initQueue(ps(1, 10), 10).exhausted).toBe(false);
  });

  it("the keyset cursor is the last row fetched, even after it is dropped", () => {
    let s = initQueue(ps(1, 10), 10);
    s = dropDecided(s, ["id-10"]);
    expect(s.cursor?.id).toBe("id-10");
  });

  it("appendPage adds rows, advances the cursor, ignores rows already decided elsewhere", () => {
    let s = initQueue(ps(1, 10), 10);
    s = dropDecided(s, ["id-12"]); // decided while the next fetch was in flight
    s = appendPage(s, ps(11, 14), 10);
    expect(ids(s.queue)).not.toContain("id-12");
    expect(s.queue.length).toBe(13);
    expect(s.cursor?.id).toBe("id-14");
    expect(s.exhausted).toBe(true);
  });

  it("appendPage never duplicates a row already held", () => {
    let s = initQueue(ps(1, 10), 10);
    s = appendPage(s, ps(10, 12), 10);
    expect(ids(s.queue).filter((i) => i === "id-10")).toHaveLength(1);
  });
});

describe("dropDecided (T1.10)", () => {
  it("removes decided rows from the batch, ahead and skipped", () => {
    let s = initQueue(ps(1, 5), 10);
    s = skipCurrent(s); // id-01 skipped
    s = dropDecided(s, ["id-01", "id-03"]);
    expect(ids(s.queue)).toEqual(["id-02", "id-04", "id-05"]);
    expect(s.skipped).toEqual([]);
  });

  it("detects the displayed photo being decided elsewhere", () => {
    const s = initQueue(ps(1, 5), 10);
    expect(isCurrentDisplaced(s, ["id-01"])).toBe(true);
    expect(isCurrentDisplaced(s, ["id-04"])).toBe(false);
  });

  it("the next photo becomes current when the displayed one is dropped", () => {
    const s = dropDecided(initQueue(ps(1, 5), 10), ["id-01"]);
    expect(currentOf(s)?.id).toBe("id-02");
  });

  it("is idempotent: the echo of our own decision changes nothing further", () => {
    const once = dropDecided(initQueue(ps(1, 5), 10), ["id-01"]);
    const twice = dropDecided(once, ["id-01"]);
    expect(ids(twice.queue)).toEqual(ids(once.queue));
  });
});

describe("completionState (T1.9)", () => {
  it("is loading while more may be fetched", () => {
    const s = dropDecided(initQueue(ps(1, 10), 10), ids(ps(1, 10)));
    expect(completionState(s, 0)).toEqual({ phase: "loading" });
  });
  it("is reviewing while a photo is current", () => {
    expect(completionState(initQueue(ps(1, 2), 10), 0)).toEqual({ phase: "reviewing" });
  });
  it("is complete when the walk returns nothing further, whoever decided them", () => {
    const s = dropDecided(initQueue(ps(1, 3), 10), ids(ps(1, 3)));
    expect(completionState(s, 18)).toEqual({
      phase: "complete",
      skippedAvailable: 0,
      newSinceHorizon: 18,
    });
  });
  it("offers the skipped ones instead of saying done", () => {
    let s = initQueue(ps(1, 2), 10);
    s = skipCurrent(s);
    s = skipCurrent(s);
    const c = completionState(s, null);
    expect(c).toEqual({ phase: "complete", skippedAvailable: 2, newSinceHorizon: null });
    const again = reviewSkipped(s);
    expect(ids(again.queue)).toEqual(["id-01", "id-02"]);
    expect(again.skipped).toEqual([]);
    expect(completionState(again, null).phase).toBe("reviewing");
  });
});

describe("notices (T1.4, T1.10)", () => {
  it("says what the photo was decided as, read back from the row", () => {
    expect(elsewhereMessage("approved")).toBe("Already decided by someone else (approved).");
    expect(elsewhereMessage("rejected")).toBe("Already decided by someone else (rejected).");
  });
  it("copes with a row that is gone or not readable", () => {
    expect(elsewhereMessage("deleted")).toBe("That photo was deleted by someone else.");
    expect(elsewhereMessage(null)).toBe("Already decided by someone else.");
  });
});
