import { describe, expect, it } from "vitest";
import { bulkPlan, planAction, selectionAfterBulk } from "./actions";
import type { Photo } from "@/lib/supabase/types";

const ph = (id: string, status: Photo["status"], in_slideshow = false) =>
  ({ id, status, in_slideshow }) as Photo;

describe("planAction: what status each write expects", () => {
  it("approve and reject expect the status the card showed", () => {
    expect(planAction("approve", ph("a", "pending"))).toEqual({
      expected: "pending",
      patch: { status: "approved", in_slideshow: true },
    });
    expect(planAction("reject", ph("a", "pending")).expected).toBe("pending");
    expect(planAction("reject", ph("a", "approved")).expected).toBe("approved");
  });
  it("restore expects 'rejected', or every restore would be refused", () => {
    expect(planAction("restore", ph("a", "rejected"))).toEqual({
      expected: "rejected",
      patch: { status: "approved" },
    });
  });
  it("slideshow toggles carry status 'approved' and touch only in_slideshow", () => {
    expect(planAction("addToSlideshow", ph("a", "approved"))).toEqual({
      expected: "approved",
      patch: { in_slideshow: true },
    });
    expect(planAction("removeFromSlideshow", ph("a", "approved", true))).toEqual({
      expected: "approved",
      patch: { in_slideshow: false },
    });
  });
});

describe("bulkPlan", () => {
  const pool = [ph("a", "approved"), ph("b", "rejected"), ph("c", "approved"), ph("d", "approved")];
  it("sends only selected rows whose loaded status matches", () => {
    const p = bulkPlan("addToSlideshow", new Set(["a", "b", "c"]), pool);
    expect(p).toMatchObject({ ids: ["a", "c"], expected: "approved", patch: { in_slideshow: true } });
  });
  it("needs-review bulk expects pending", () => {
    const nr = [ph("a", "pending"), ph("b", "pending")];
    expect(bulkPlan("approve", new Set(["a", "b"]), nr)).toMatchObject({
      ids: ["a", "b"],
      expected: "pending",
      verb: "approved",
      patch: { status: "approved", in_slideshow: true },
    });
    expect(bulkPlan("reject", new Set(["a"]), nr)).toMatchObject({ verb: "rejected", ids: ["a"] });
  });
  it("is empty for an empty selection", () => {
    expect(bulkPlan("approve", new Set(), pool).ids).toEqual([]);
  });
});

describe("selectionAfterBulk", () => {
  const sel = new Set(["a", "b"]);
  it("keeps the selection when the action errored, so a retry is one click", () => {
    expect(selectionAfterBulk(sel, "error")).toBe(sel);
  });
  it("clears it after success or partial refusal", () => {
    expect(selectionAfterBulk(sel, "done").size).toBe(0);
  });
});
