import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import { createModelDb } from "@/test/modelSupabase";
import { fetchSlideshowRecent } from "./slideshowRecent";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asDb = (c: unknown) => c as any;

const row = (id: string, created_at: string, over: Record<string, unknown> = {}) => ({
  id,
  event_id: "e1",
  status: "approved",
  in_slideshow: true,
  created_at,
  ...over,
});

describe("fetchSlideshowRecent (Feature 010 T3.3)", () => {
  it("returns them in playing order, the oldest of the window first", async () => {
    const m = createModelDb([
      row("a", "2026-11-30T10:00:01+00:00"),
      row("c", "2026-11-30T10:00:03+00:00"),
      row("b", "2026-11-30T10:00:02+00:00"),
    ]);
    const r = await fetchSlideshowRecent(asDb(m.db), "e1", 10);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("breaks ties on created_at by id, ascending", async () => {
    const t = "2026-11-30T10:00:00+00:00";
    const m = createModelDb([row("p1", t), row("p3", t), row("p2", t)]);
    const r = await fetchSlideshowRecent(asDb(m.db), "e1", 10);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["p1", "p2", "p3"]);
  });

  it("includes only approved photos that are in the slideshow, of this event", async () => {
    const m = createModelDb([
      row("live", "2026-11-30T10:00:01+00:00"),
      row("pending", "2026-11-30T10:00:02+00:00", { status: "pending", in_slideshow: false }),
      row("rejected", "2026-11-30T10:00:03+00:00", { status: "rejected", in_slideshow: false }),
      row("off", "2026-11-30T10:00:04+00:00", { in_slideshow: false }),
      row("other", "2026-11-30T10:00:05+00:00", { event_id: "e2" }),
    ]);
    const r = await fetchSlideshowRecent(asDb(m.db), "e1", 10);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["live"]);
  });

  it("returns at most `limit` rows, the newest ones, in playing order", async () => {
    const m = createModelDb(
      Array.from({ length: 30 }, (_, i) =>
        row(`id-${String(i).padStart(2, "0")}`, `2026-11-30T10:00:${String(i).padStart(2, "0")}+00:00`),
      ),
    );
    const r = await fetchSlideshowRecent(asDb(m.db), "e1", 18);
    expect(r.ok && r.rows).toHaveLength(18);
    expect(r.ok && r.rows[0].id).toBe("id-12");
    expect(r.ok && r.rows[17].id).toBe("id-29");
  });

  it("the window is still the newest `limit`: 30 rows, limit 18, ids 12-29 ascending", async () => {
    const m = createModelDb(
      Array.from({ length: 30 }, (_, i) =>
        row(`id-${String(i).padStart(2, "0")}`, `2026-11-30T10:00:${String(i).padStart(2, "0")}+00:00`),
      ),
    );
    const r = await fetchSlideshowRecent(asDb(m.db), "e1", 18);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(
      Array.from({ length: 18 }, (_, i) => `id-${String(12 + i).padStart(2, "0")}`),
    );
  });

  it("reports a failed read as not ok, never as an empty list", async () => {
    const m = createModelDb([row("a", "2026-11-30T10:00:01+00:00")], { failReads: true });
    expect(await fetchSlideshowRecent(asDb(m.db), "e1", 10)).toEqual({ ok: false });
  });

  it("sends the query it should: no offset, newest first, a limit", async () => {
    const { client, queries } = createFakeSupabase([{ data: [] }]);
    await fetchSlideshowRecent(asDb(client), "e1", 18);
    const q = queries[0];
    expect(callsOf(q, "range")).toHaveLength(0);
    expect(callsOf(q, "eq")).toEqual(
      expect.arrayContaining([["event_id", "e1"], ["status", "approved"], ["in_slideshow", true]]),
    );
    expect(callsOf(q, "order")).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
    expect(callsOf(q, "limit")).toEqual([[18]]);
  });
});
