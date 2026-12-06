import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import { createModelDb } from "@/test/modelSupabase";
import { countMatching, decideMatching, decidePhoto, decidePhotos, describeBulk, readBackStatus } from "./decidePhoto";
import { defaultLibraryFilters, type LibraryFilters } from "./library";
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
  display_bytes: null,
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
    expect(r).toEqual({ outcome: "alreadyDecided", current: { state: "row", photo: now } });
    expect(queries[1].calls.map((c) => c.method)).toContain("maybeSingle");
    expect(callsOf(queries[1], "eq")).toContainEqual(["id", "p1"]);
  });

  it("reports a confirmed-absent row as gone", async () => {
    const { client } = createFakeSupabase([{ data: [] }, { data: null }]);
    const r = await decidePhoto(asDb(client), {
      photoId: "p1", expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "alreadyDecided", current: { state: "gone" } });
  });

  it("a failed read-back is unknown, never reported as gone", async () => {
    const { client } = createFakeSupabase([{ data: [] }, { error: { message: "net" } }]);
    const r = await decidePhoto(asDb(client), {
      photoId: "p1", expected: "pending", patch: { status: "approved" },
    });
    expect(r).toEqual({ outcome: "alreadyDecided", current: { state: "unknown" } });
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
    expect(r).toEqual({
      outcome: "ok",
      applied: [],
      alreadyDecided: 0,
      refused: { state: "read", rows: [], goneIds: [] },
    });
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

describe("bulk refusals are read back (fix 7)", () => {
  it("fetches the refused rows so the UI can show what they are now", async () => {
    const cur = photo({ id: "p2", status: "approved" });
    const { client, queries } = createFakeSupabase([
      { data: [photo({ id: "p1" })] },
      { data: [cur] },
    ]);
    const r = await decidePhotos(asDb(client), {
      ids: ["p1", "p2", "p3"], expected: "pending", patch: { status: "approved" },
    });
    expect(callsOf(queries[1], "in")[0]).toEqual(["id", ["p2", "p3"]]);
    expect(r).toMatchObject({
      outcome: "ok",
      alreadyDecided: 2,
      refused: { state: "read", rows: [cur], goneIds: ["p3"] },
    });
  });
  it("a failed bulk read-back is unknown, not gone", async () => {
    const { client } = createFakeSupabase([{ data: [] }, { error: { message: "x" } }]);
    const r = await decidePhotos(asDb(client), {
      ids: ["p1"], expected: "pending", patch: { status: "approved" },
    });
    expect(r).toMatchObject({ alreadyDecided: 1, refused: { state: "unknown" } });
  });
});

describe("readBackStatus", () => {
  it("maps read-back states to what the notice should name", () => {
    expect(readBackStatus({ state: "row", photo: photo({ status: "rejected" }) })).toBe("rejected");
    expect(readBackStatus({ state: "gone" })).toBe("deleted");
    expect(readBackStatus({ state: "unknown" })).toBeNull();
  });
});

describe("against a model database (first decision wins)", () => {
  const seed = () => [
    { id: "x", event_id: "e1", status: "pending", in_slideshow: false, created_at: "t1" },
  ];
  it("two reviewers deciding the same photo: exactly one applies, and the loser is told what it became", async () => {
    const m = createModelDb(seed());
    const a = await decidePhoto(asDb(m.db), {
      photoId: "x", expected: "pending", patch: { status: "approved", in_slideshow: true },
    });
    const b = await decidePhoto(asDb(m.db), {
      photoId: "x", expected: "pending", patch: { status: "rejected", in_slideshow: false },
    });
    expect(a.outcome).toBe("applied");
    expect(b.outcome).toBe("alreadyDecided");
    if (b.outcome === "alreadyDecided" && b.current.state === "row")
      expect(b.current.photo.status).toBe("approved");
    expect(m.table[0].status).toBe("approved");
  });
  it("bulk counts only what the database wrote", async () => {
    const rows = ["a", "b", "c", "d"].map((id) => ({ ...seed()[0], id }));
    const m = createModelDb(rows);
    await decidePhoto(asDb(m.db), { photoId: "b", expected: "pending", patch: { status: "rejected" } });
    const r = await decidePhotos(asDb(m.db), {
      ids: ["a", "b", "c", "d"], expected: "pending", patch: { status: "approved" },
    });
    expect(r).toMatchObject({ outcome: "ok", alreadyDecided: 1 });
    if (r.outcome === "ok") expect(r.applied.map((p) => p.id).sort()).toEqual(["a", "c", "d"]);
  });
});

// Feature 013 design §4d (P1, P9): one filtered update, the event first, the
// expected status in its filter, the count from the server.
describe("decideMatching", () => {
  const row = (id: string, over: Partial<Photo> = {}) => photo({ id, ...over });
  const F = (over: Partial<LibraryFilters> = {}): LibraryFilters => ({ ...defaultLibraryFilters, ...over });
  const table = () => [
    row("a1", { event_id: "e1" }), // approved, on the TV
    row("a2", { event_id: "e1" }),
    row("a3", { event_id: "e1", in_slideshow: false }), // approved, off the TV
    row("r1", { event_id: "e1", status: "rejected", in_slideshow: false }),
    row("p1", { event_id: "e1", status: "pending", in_slideshow: false }),
    row("o1", { event_id: "e2" }), // another event, same state
    row("o2", { event_id: "e2" }),
  ];

  it("sends one update: the event first, the Library's filters, then the expected status", async () => {
    const { client, queries } = createFakeSupabase([{ data: null, count: 2 }]);
    await decideMatching(asDb(client), {
      eventId: "e1",
      filters: F({ status: "approved", slideshow: "yes" }),
      action: "removeFromSlideshow",
    });
    expect(queries).toHaveLength(1);
    const calls = queries[0].calls;
    expect(calls[0]).toEqual({ method: "update", args: [{ in_slideshow: false }, { count: "exact" }] });
    expect(calls[1]).toEqual({ method: "eq", args: ["event_id", "e1"] });
    expect(callsOf(queries[0], "eq")).toContainEqual(["status", "approved"]);
    expect(callsOf(queries[0], "eq")).toContainEqual(["in_slideshow", true]);
    // No `.select()`: the count is the server's, not the rows returned.
    expect(callsOf(queries[0], "select")).toHaveLength(0);
    expect(callsOf(queries[0], "in")).toHaveLength(0);
  });

  it("Reject writes the rejection and carries status = approved, not in_slideshow", async () => {
    const { client, queries } = createFakeSupabase([{ data: null, count: 1 }]);
    await decideMatching(asDb(client), { eventId: "e1", filters: F(), action: "reject" });
    expect(callsOf(queries[0], "update")[0]).toEqual([{ status: "rejected", in_slideshow: false }, { count: "exact" }]);
    expect(callsOf(queries[0], "eq")).toContainEqual(["status", "approved"]);
    expect(callsOf(queries[0], "eq")).not.toContainEqual(["in_slideshow", true]);
  });

  it("changes only this event's rows, and only those on the TV, for Remove", async () => {
    const m = createModelDb(table());
    const r = await decideMatching(asDb(m.db), { eventId: "e1", filters: F(), action: "removeFromSlideshow" });
    expect(r).toEqual({ outcome: "ok", changed: 2 });
    const by = Object.fromEntries(m.table.map((x) => [x.id, x]));
    expect(by.a1.in_slideshow).toBe(false);
    expect(by.a2.in_slideshow).toBe(false);
    expect(by.a1.status).toBe("approved");
    // Untouched: another event's rows, the rejected, the pending.
    expect(by.o1.in_slideshow).toBe(true);
    expect(by.o2.in_slideshow).toBe(true);
    expect(by.r1.status).toBe("rejected");
    expect(by.p1.status).toBe("pending");
  });

  it("Reject changes only this event's approved rows, and never touches a pending one", async () => {
    const m = createModelDb(table());
    const r = await decideMatching(asDb(m.db), { eventId: "e1", filters: F(), action: "reject" });
    expect(r).toEqual({ outcome: "ok", changed: 3 }); // a1, a2, a3
    const by = Object.fromEntries(m.table.map((x) => [x.id, x]));
    for (const id of ["a1", "a2", "a3"]) {
      expect(by[id].status).toBe("rejected");
      expect(by[id].in_slideshow).toBe(false);
    }
    expect(by.p1.status).toBe("pending");
    expect(by.o1.status).toBe("approved");
    expect(by.o2.status).toBe("approved");
  });

  it("honours the filters: a name and a day narrow the set", async () => {
    const rows = [
      row("a1", { event_id: "e1", uploader_name: "Ann", created_at: "2026-12-05T10:00:00.000Z" }),
      row("a2", { event_id: "e1", uploader_name: "Bob", created_at: "2026-12-05T10:00:00.000Z" }),
      row("a3", { event_id: "e1", uploader_name: "Ann", created_at: "2026-12-07T10:00:00.000Z" }),
    ];
    const m = createModelDb(rows);
    const r = await decideMatching(asDb(m.db), {
      eventId: "e1",
      filters: F({ search: "ann", day: "2026-12-05" }),
      action: "reject",
    });
    expect(r).toEqual({ outcome: "ok", changed: 1 });
    expect(m.table.filter((x) => x.status === "rejected").map((x) => x.id)).toEqual(["a1"]);
  });

  it("does not change a photo someone else already rejected (the precondition is in the filter)", async () => {
    const m = createModelDb(table());
    const rejected = m.table.find((x) => x.id === "a1")!;
    rejected.status = "rejected";
    rejected.in_slideshow = false;
    const r = await decideMatching(asDb(m.db), { eventId: "e1", filters: F(), action: "removeFromSlideshow" });
    expect(r).toEqual({ outcome: "ok", changed: 1 }); // a2 only
    expect(m.table.find((x) => x.id === "a1")!.status).toBe("rejected");
  });

  it("reports the server's count, and null when it sends none", async () => {
    const { client } = createFakeSupabase([{ data: null, count: null }]);
    expect(await decideMatching(asDb(client), { eventId: "e1", filters: F(), action: "reject" })).toEqual({
      outcome: "ok",
      changed: null,
    });
  });

  it("reports an error with its message", async () => {
    const { client } = createFakeSupabase([{ error: { message: "boom" } }]);
    expect(await decideMatching(asDb(client), { eventId: "e1", filters: F(), action: "reject" })).toEqual({
      outcome: "error",
      message: "boom",
    });
  });
});

// Feature 013 §4e (amended): the confirmation counts the rows the action applies to.
describe("countMatching", () => {
  const F = (over: Partial<LibraryFilters> = {}): LibraryFilters => ({ ...defaultLibraryFilters, ...over });
  const rows = () => [
    photo({ id: "a1", event_id: "e1" }), // approved, on the TV
    photo({ id: "a2", event_id: "e1" }),
    photo({ id: "a3", event_id: "e1", in_slideshow: false }), // approved, off
    photo({ id: "r1", event_id: "e1", status: "rejected", in_slideshow: false }),
    photo({ id: "r2", event_id: "e1", status: "rejected", in_slideshow: false }),
    photo({ id: "p1", event_id: "e1", status: "pending", in_slideshow: false }),
    photo({ id: "o1", event_id: "e2" }),
  ];
  it("Reject counts only the approved matching rows, not the already rejected", async () => {
    const m = createModelDb(rows());
    expect(await countMatching(asDb(m.db), { eventId: "e1", filters: F(), action: "reject" })).toBe(3);
  });
  it("Remove counts only matching rows in the slideshow", async () => {
    const m = createModelDb(rows());
    expect(await countMatching(asDb(m.db), { eventId: "e1", filters: F(), action: "removeFromSlideshow" })).toBe(2);
  });
  it("is one head read, the event first, with the write's filters", async () => {
    const { client, queries } = createFakeSupabase([{ data: null, count: 5 }]);
    expect(await countMatching(asDb(client), { eventId: "e1", filters: F({ slideshow: "yes" }), action: "removeFromSlideshow" })).toBe(5);
    expect(queries).toHaveLength(1);
    const c = queries[0].calls;
    expect(c[0].method).toBe("select");
    expect(c[0].args[1]).toEqual({ count: "exact", head: true });
    expect(c[1]).toEqual({ method: "eq", args: ["event_id", "e1"] });
    expect(callsOf(queries[0], "eq")).toContainEqual(["status", "approved"]);
    expect(callsOf(queries[0], "eq")).toContainEqual(["in_slideshow", true]);
  });
  it("is null when the read fails or sends no count", async () => {
    expect(await countMatching(asDb(createFakeSupabase([{ error: { message: "x" } }]).client), { eventId: "e1", filters: F(), action: "reject" })).toBeNull();
    expect(await countMatching(asDb(createFakeSupabase([{ data: null, count: null }]).client), { eventId: "e1", filters: F(), action: "reject" })).toBeNull();
  });
});
