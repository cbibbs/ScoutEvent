import { describe, expect, it } from "vitest";
import {
  appendPage,
  applyToTally,
  arrivalsText,
  classifyChange,
  dropFromTally,
  emptyTally,
  tallyView,
  type TallyState,
  completionState,
  currentOf,
  dropDecided,
  elsewhereMessage,
  initQueue,
  isCurrentDisplaced,
  PREFETCH_AT,
  pageWanted,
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
    expect(completionState(s, 18)).toEqual({ phase: "complete", newSinceHorizon: 18 });
  });
  it("does not say done while skipped photos are still waiting (fix 2)", () => {
    let s = initQueue(ps(1, 2), 10);
    s = skipCurrent(s);
    s = skipCurrent(s);
    const c = completionState(s, null);
    expect(c).toEqual({ phase: "skippedRemain", skippedAvailable: 2, newSinceHorizon: null });
    const again = reviewSkipped(s);
    expect(ids(again.queue)).toEqual(["id-01", "id-02"]);
    expect(again.skipped).toEqual([]);
    expect(completionState(again, null).phase).toBe("reviewing");
  });
});

describe("failed fetches (fix 4)", () => {
  it("a failed first page leaves the queue loading, not complete", () => {
    const s = initQueue(null);
    expect(s.exhausted).toBe(false);
    expect(completionState(s, null)).toEqual({ phase: "loading" });
  });
  it("a failed page fetch is its own state, so the reviewer can retry", () => {
    const s = initQueue(ps(1, 10), 10);
    const empty = dropDecided(s, ids(ps(1, 10)));
    expect(completionState(empty, null, true)).toEqual({ phase: "fetchFailed" });
    expect(completionState(empty, null, false)).toEqual({ phase: "loading" });
  });
  it("a fetch failure does not hide photos already held", () => {
    expect(completionState(initQueue(ps(1, 2), 10), null, true)).toEqual({ phase: "reviewing" });
  });
});

describe("arrivalsText (US-37)", () => {
  it("always says something about new photos", () => {
    expect(arrivalsText(null)).toBe("Checking whether new photos have arrived…");
    expect(arrivalsText(0)).toBe("No new photos have arrived since you started.");
    expect(arrivalsText(1)).toBe(
      "1 new photo has arrived since you started.",
    );
    expect(arrivalsText(18)).toBe(
      "18 new photos have arrived since you started.",
    );
  });
});

describe("tally counts photos, not presses (fix 6)", () => {
  const act = (t: TallyState, kind: "approve" | "reject" | "skip", photoId: string, outcome: "applied" | "alreadyDecided" | "error" = "applied") =>
    applyToTally(t, { kind, photoId, outcome });
  it("a refused decision is not counted as this reviewer's", () => {
    const t = act(emptyTally(), "approve", "a", "alreadyDecided");
    expect(tallyView(t)).toEqual({ approved: 0, rejected: 0, skipped: 0 });
  });
  it("an error counts nothing", () => {
    expect(tallyView(act(emptyTally(), "reject", "a", "error"))).toEqual({ approved: 0, rejected: 0, skipped: 0 });
  });
  it("skipping the same photo twice is one skipped photo", () => {
    let t = act(emptyTally(), "skip", "a");
    t = act(t, "skip", "a");
    expect(tallyView(t).skipped).toBe(1);
  });
  it("a skipped photo later decided by this reviewer leaves the skipped count", () => {
    let t = emptyTally();
    for (const id of ["a", "b", "c"]) t = act(t, "skip", id);
    for (const id of ["a", "b", "c"]) t = act(t, "approve", id);
    expect(tallyView(t)).toEqual({ approved: 3, rejected: 0, skipped: 0 });
  });
  it("a skipped photo that turns out decided elsewhere also leaves the skipped count", () => {
    let t = act(emptyTally(), "skip", "a");
    t = act(t, "approve", "a", "alreadyDecided");
    expect(tallyView(t)).toEqual({ approved: 0, rejected: 0, skipped: 0 });
  });
});

describe("a skipped photo decided elsewhere leaves the tally (fix 6)", () => {
  it("dropFromTally removes dropped ids from the skipped count", () => {
    let t = emptyTally();
    for (const id of ["a", "b", "c"]) t = applyToTally(t, { kind: "skip", photoId: id, outcome: "applied" });
    t = dropFromTally(t, ["a"]);
    expect(tallyView(t).skipped).toBe(2);
  });
});

describe("progress with an unknown total", () => {
  it("is unknown, not 100%, when the batch total could not be read", () => {
    expect(progressFigures({ batchTotal: null, remaining: null })).toEqual({ remaining: null, pct: 0 });
    expect(progressFigures({ batchTotal: 10, remaining: null })).toEqual({ remaining: null, pct: 0 });
  });
});

describe("classifyChange (T1.10; own echo vs someone else)", () => {
  const own = new Set(["mine"]);
  it("the echo of this tab's own write is dropped silently", () => {
    expect(
      classifyChange({ eventType: "UPDATE", new: { id: "mine", status: "approved" } }, { currentId: "mine", ownWrites: own }),
    ).toEqual({ dropId: "mine", status: "approved", notify: false });
  });
  it("someone else deciding the displayed photo notifies", () => {
    expect(
      classifyChange({ eventType: "UPDATE", new: { id: "x", status: "rejected" } }, { currentId: "x", ownWrites: own }),
    ).toEqual({ dropId: "x", status: "rejected", notify: true });
  });
  it("someone else deciding a photo further down drops it without a notice", () => {
    expect(
      classifyChange({ eventType: "UPDATE", new: { id: "y", status: "approved" } }, { currentId: "x", ownWrites: own }),
    ).toEqual({ dropId: "y", status: "approved", notify: false });
  });
  it("a delete drops and notifies if it was on screen", () => {
    expect(
      classifyChange({ eventType: "DELETE", old: { id: "x" } }, { currentId: "x", ownWrites: own }),
    ).toEqual({ dropId: "x", status: "deleted", notify: true });
  });
  it("inserts and still-pending updates change nothing", () => {
    expect(classifyChange({ eventType: "INSERT", new: { id: "n", status: "pending" } }, { currentId: "x", ownWrites: own }).dropId).toBeNull();
    expect(classifyChange({ eventType: "UPDATE", new: { id: "x", status: "pending" } }, { currentId: "x", ownWrites: own }).dropId).toBeNull();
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

describe("pageWanted (Feature 015 §3, P3)", () => {
  it("fetches ahead when two or fewer are left", () => {
    expect(PREFETCH_AT).toBe(2);
  });

  const queueOf = (n: number, exhausted: boolean) => ({
    ...initQueue(ps(1, Math.max(n, 1)), 10),
    queue: n === 0 ? [] : ps(1, n),
    exhausted,
  });
  const failures = [
    { fetchFailed: false, backgroundFailed: false },
    { fetchFailed: false, backgroundFailed: true },
    { fetchFailed: true, backgroundFailed: false },
    { fetchFailed: true, backgroundFailed: true },
  ];
  for (const len of [0, 1, 2, 3]) {
    for (const exhausted of [false, true]) {
      for (const f of failures) {
        const want = (() => {
          if (exhausted) return "none";
          if (len === 0) return f.fetchFailed ? "none" : "foreground";
          if (len <= 2) return f.backgroundFailed ? "none" : "background";
          return "none";
        })();
        it(`len ${len}, exhausted ${exhausted}, fetchFailed ${f.fetchFailed}, backgroundFailed ${f.backgroundFailed}: ${want}`, () => {
          expect(pageWanted(queueOf(len, exhausted), f)).toBe(want);
        });
      }
    }
  }

  it("a background failure does not stop the foreground try when the queue runs out", () => {
    expect(
      pageWanted(queueOf(0, false), { fetchFailed: false, backgroundFailed: true }),
    ).toBe("foreground");
  });
});

describe("appendPage while photos are still held (Feature 015 §6a)", () => {
  it("keeps the held order and skips rows already held, skipped or gone", () => {
    let s = initQueue(ps(1, 10), 10);
    s = skipCurrent(s); // id-01 skipped
    s = dropDecided(s, ["id-11"]); // decided elsewhere before the page lands
    const next = appendPage(s, [p(1), p(5), ...ps(11, 14)], 10);
    expect(ids(next.queue)).toEqual([
      ...ids(ps(2, 10)),
      "id-12",
      "id-13",
      "id-14",
    ]);
    expect(ids(next.skipped)).toEqual(["id-01"]);
    expect(next.cursor).toEqual(initQueue([p(1), p(5), ...ps(11, 14)], 10).cursor);
  });
});
