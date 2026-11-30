import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import { decidePhoto, decidePhotos, describeBulk } from "./decidePhoto";
import type { Photo } from "@/lib/supabase/types";

const photo = (over: Partial<Photo> = {}): Photo => ({
  id: "p1",
  event_id: "e1",
  storage_path: "e1/p1.jpg",
  uploader_name: null,
  status: "approved",
  in_slideshow: true,
  width: null,
  height: null,
  created_at: "2026-11-30T10:00:00+00:00",
  ...over,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asDb = (c: unknown) => c as any;

describe("decidePhoto", () => {
  it("applies the expected-status precondition inside the UPDATE", async () => {
    const { client, queries } = createFakeSupabase([{ data: [photo()] }]);
    await decidePhoto(asDb(client), {
      photoId: "p1",
      expected: "pending",
      patch: { status: "approved", in_slideshow: true },
    });
    const q = queries[0];
    expect(q.table).toBe("photos");
    expect(callsOf(q, "update")[0]).toEqual([{ status: "approved", in_slideshow: true }]);
    expect(callsOf(q, "eq")).toContainEqual(["id", "p1"]);
    expect(callsOf(q, "eq")).toContainEqual(["status", "pending"]);
    // must ask for the written rows back, or zero-rows can't be detected
    expect(callsOf(q, "select").length).toBe(1);
  });

  it("maps one returned row to applied", async () => {
    const row = photo();
    const { client } = createFakeSupabase([{ data: [row] }]);
    const r = await decidePhoto(asDb(client), {
      photoId: "p1", expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "applied", photo: row });
  });

  it("maps zero returned rows to alreadyDecided and reads back the row", async () => {
    const now = photo({ status: "rejected", in_slideshow: false });
    const { client, queries } = createFakeSupabase([{ data: [] }, { data: now }]);
    const r = await decidePhoto(asDb(client), {
      photoId: "p1", expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "alreadyDecided", current: now });
    expect(queries[1].calls.map((c) => c.method)).toContain("maybeSingle");
    expect(callsOf(queries[1], "eq")).toContainEqual(["id", "p1"]);
  });

  it("reports alreadyDecided with current=null when the row is gone", async () => {
    const { client } = createFakeSupabase([{ data: [] }, { data: null }]);
    const r = await decidePhoto(asDb(client), {
      photoId: "p1", expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "alreadyDecided", current: null });
  });

  it("never reports a database error as success or as alreadyDecided", async () => {
    const { client } = createFakeSupabase([{ data: null, error: { message: "boom" } }]);
    const r = await decidePhoto(asDb(client), {
      photoId: "p1", expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "error", message: "boom" });
  });
});

describe("decidePhotos (bulk)", () => {
  it("applies the status precondition alongside the id list", async () => {
    const { client, queries } = createFakeSupabase([{ data: [photo(), photo({ id: "p2" })] }]);
    await decidePhotos(asDb(client), {
      ids: ["p1", "p2", "p3"], expected: "pending", patch: { status: "approved", in_slideshow: true },
    });
    const q = queries[0];
    expect(callsOf(q, "in")[0]).toEqual(["id", ["p1", "p2", "p3"]]);
    expect(callsOf(q, "eq")).toContainEqual(["status", "pending"]);
  });

  it("counts partial application from returned rows, not selection size", async () => {
    const { client } = createFakeSupabase([{ data: [photo(), photo({ id: "p2" })] }]);
    const r = await decidePhotos(asDb(client), {
      ids: ["p1", "p2", "p3", "p4", "p5"], expected: "pending", patch: { status: "approved" },
    });
    expect(r.outcome).toBe("ok");
    if (r.outcome === "ok") {
      expect(r.applied).toHaveLength(2);
      expect(r.alreadyDecided).toBe(3);
    }
  });

  it("does not query for an empty selection", async () => {
    const { client, queries } = createFakeSupabase([]);
    const r = await decidePhotos(asDb(client), {
      ids: [], expected: "pending", patch: { status: "approved" },
    });
    expect(queries).toHaveLength(0);
    expect(r).toEqual({ outcome: "ok", applied: [], alreadyDecided: 0 });
  });

  it("surfaces errors", async () => {
    const { client } = createFakeSupabase([{ error: { message: "nope" } }]);
    const r = await decidePhotos(asDb(client), {
      ids: ["p1"], expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "error", message: "nope" });
  });
});

describe("describeBulk", () => {
  it("states a clean success plainly", () => {
    expect(describeBulk("approved", 11, 0)).toBe("Approved 11.");
  });
  it("reports partial application", () => {
    expect(describeBulk("approved", 11, 2)).toBe(
      "Approved 11; 2 had already been decided by someone else.",
    );
  });
  it("reports total refusal", () => {
    expect(describeBulk("rejected", 0, 3)).toBe(
      "Nothing was rejected; all 3 had already been decided by someone else.",
    );
  });
  it("returns null when nothing was selected", () => {
    expect(describeBulk("approved", 0, 0)).toBeNull();
  });
});
