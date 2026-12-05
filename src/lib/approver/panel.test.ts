import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import {
  countTaken,
  loadPanelState,
  placesTakenText,
  replaceConfirmation,
  stopConfirmation,
} from "./panel";

// Feature 009 T4.1-T4.3: what the owner's panel loads, and says before it
// does something that affects everybody.

const missingTable = { message: "relation does not exist", code: "42P01" };
const missingInCache = { message: "Could not find the table", code: "PGRST205" };

describe("loadPanelState", () => {
  it("no link row: 'none'", async () => {
    const { client } = createFakeSupabase([{ data: null }]);
    expect(await loadPanelState(client as never, "e1")).toEqual({ status: "none" });
  });

  it("a link row: the token, the limit and the places taken", async () => {
    const { client, queries } = createFakeSupabase([
      { data: { token: "abc", place_limit: 4 } },
      { count: 2 },
    ]);
    expect(await loadPanelState(client as never, "e1")).toEqual({
      status: "link",
      token: "abc",
      placeLimit: 4,
      taken: 2,
    });
    expect(queries.map((q) => q.table)).toEqual(["event_approver_links", "event_approvers"]);
  });

  it("a count that failed is unknown (null), not zero", async () => {
    const { client } = createFakeSupabase([
      { data: { token: "abc", place_limit: 4 } },
      { count: null, error: { message: "boom" } },
    ]);
    const s = await loadPanelState(client as never, "e1");
    expect(s).toMatchObject({ status: "link", taken: null });
  });

  it("migration not applied (42P01 or PGRST205): 'unavailable', not a throw", async () => {
    for (const error of [missingTable, missingInCache]) {
      const { client } = createFakeSupabase([{ data: null, error }]);
      expect(await loadPanelState(client as never, "e1")).toEqual({ status: "unavailable" });
    }
  });

  it("any other failure is 'failed', which must not read as 'no link yet'", async () => {
    const { client } = createFakeSupabase([{ data: null, error: { message: "boom", code: "XX000" } }]);
    expect(await loadPanelState(client as never, "e1")).toEqual({ status: "failed" });
  });

  it("a rejected query is 'failed' too", async () => {
    const client = {
      from() {
        throw new Error("network");
      },
    };
    expect(await loadPanelState(client as never, "e1")).toEqual({ status: "failed" });
  });
});

describe("countTaken", () => {
  it("counts the event's membership rows without transferring them (head)", async () => {
    const { client, queries } = createFakeSupabase([{ count: 3 }]);
    expect(await countTaken(client as never, "e1")).toBe(3);
    expect(callsOf(queries[0], "select")).toEqual([["event_id", { count: "exact", head: true }]]);
    expect(callsOf(queries[0], "eq")).toEqual([["event_id", "e1"]]);
  });

  it("is null when the count fails", async () => {
    const { client } = createFakeSupabase([{ count: null, error: { message: "x" } }]);
    expect(await countTaken(client as never, "e1")).toBeNull();
  });
});

describe("the owner's wording", () => {
  it("places taken", () => {
    expect(placesTakenText(2, 4)).toBe("2 of 4 places taken");
    expect(placesTakenText(1, 1)).toBe("1 of 1 place taken");
    // T3.6 item 5: lowered below the number taken. Nobody is removed (design §9).
    expect(placesTakenText(3, 1)).toBe(
      "3 places taken; the limit is now 1. Nobody is removed. New claims are refused until a place is free, or replace the link to remove everyone.",
    );
    expect(placesTakenText(2, 1)).toContain("2 places taken; the limit is now 1.");
    expect(placesTakenText(null, 4)).toBe("Places taken: unknown (limit 4)");
  });

  it("replacing names the consequence, for everybody (US-38)", () => {
    expect(replaceConfirmation(2)).toBe(
      "Replace this link? The old link stops working and all 2 people using it will need the new one.",
    );
    expect(replaceConfirmation(1)).toContain("the 1 person using it will need the new one");
    expect(replaceConfirmation(0)).toContain("Nobody is using it yet");
    expect(replaceConfirmation(null)).toContain("everyone using it will need the new one");
  });

  it("stopping sharing names it too", () => {
    expect(stopConfirmation(2)).toBe(
      "Stop sharing? The link stops working and all 2 people using it lose access to this event.",
    );
    expect(stopConfirmation(0)).toContain("Nobody is using it yet");
  });
});
