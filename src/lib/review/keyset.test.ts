import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import { createModelDb } from "@/test/modelSupabase";
import {
  afterCursorFilter,
  atOrBeforeCursorFilter,
  beforeCursorFilter,
  countPendingAll,
  countPendingSince,
  countPendingThrough,
  cursorOf,
  fetchPendingPage,
  loadMorePending,
  mergeLoaded,
  newestPendingCursor,
} from "./keyset";
import type { Photo } from "@/lib/supabase/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asDb = (c: unknown) => c as any;
const C = { created_at: "2026-11-30T10:00:00.123456+00:00", id: "id-5" };
const row = (id: string, created_at: string) =>
  ({ id, created_at, status: "pending" }) as Photo;

describe("filters", () => {
  it("afterCursorFilter is strictly after, ties broken by id", () => {
    expect(afterCursorFilter(C)).toBe(
      `created_at.gt.${C.created_at},and(created_at.eq.${C.created_at},id.gt.${C.id})`,
    );
  });
  it("atOrBeforeCursorFilter includes the cursor row itself", () => {
    expect(atOrBeforeCursorFilter(C)).toBe(
      `created_at.lt.${C.created_at},and(created_at.eq.${C.created_at},id.lte.${C.id})`,
    );
  });
  it("beforeCursorFilter is strictly before, ties broken by id (Feature 013 §6)", () => {
    expect(beforeCursorFilter(C)).toBe(
      `created_at.lt.${C.created_at},and(created_at.eq.${C.created_at},id.lt.${C.id})`,
    );
  });
  it("beforeCursorFilter and afterCursorFilter leave exactly the cursor row between them", async () => {
    const t = "2026-12-05T06:00:00.000Z";
    const rows = ["a", "b", "c", "d", "e"].map((id) => ({ id, created_at: t, status: "approved" }));
    const m = createModelDb([...rows, { id: "z", created_at: "2026-12-05T05:00:00.000Z" }, { id: "y", created_at: "2026-12-05T07:00:00.000Z" }]);
    const ids = async (f: string) =>
      ((await asDb(m.db).from("photos").select("id").or(f)).data as { id: string }[]).map((r) => r.id).sort();
    const cur = { created_at: t, id: "c" };
    expect(await ids(beforeCursorFilter(cur))).toEqual(["a", "b", "z"]);
    expect(await ids(afterCursorFilter(cur))).toEqual(["d", "e", "y"]);
  });
  it("cursorOf takes the (created_at, id) pair", () => {
    expect(cursorOf(row("a", "t"))).toEqual({ created_at: "t", id: "a" });
  });
});

describe("fetchPendingPage", () => {
  it("pages by keyset: no range(), ordered (created_at, id), after the last held row", async () => {
    const { client, queries } = createFakeSupabase([{ data: [] }]);
    await fetchPendingPage(asDb(client), { eventId: "e1", after: C, limit: 10 });
    const q = queries[0];
    expect(callsOf(q, "range")).toHaveLength(0);
    expect(callsOf(q, "eq")).toContainEqual(["event_id", "e1"]);
    expect(callsOf(q, "eq")).toContainEqual(["status", "pending"]);
    expect(callsOf(q, "or")).toEqual([[afterCursorFilter(C)]]);
    expect(callsOf(q, "order")).toEqual([
      ["created_at", { ascending: true }],
      ["id", { ascending: true }],
    ]);
    expect(callsOf(q, "limit")).toEqual([[10]]);
  });

  it("bounds the walk at the horizon, in addition to the cursor", async () => {
    const H = { created_at: "2026-11-30T11:00:00+00:00", id: "id-9" };
    const { client, queries } = createFakeSupabase([{ data: [] }]);
    await fetchPendingPage(asDb(client), { eventId: "e1", after: C, horizon: H, limit: 10 });
    expect(callsOf(queries[0], "or")).toEqual([
      [afterCursorFilter(C)],
      [atOrBeforeCursorFilter(H)],
    ]);
  });

  it("starts from the beginning with no cursor and no horizon", async () => {
    const { client, queries } = createFakeSupabase([{ data: [] }]);
    await fetchPendingPage(asDb(client), { eventId: "e1", limit: 8 });
    expect(callsOf(queries[0], "or")).toHaveLength(0);
  });

  it("returns rows, and [] on error", async () => {
    const rows = [row("a", "t1")];
    const ok = createFakeSupabase([{ data: rows }]);
    expect(await fetchPendingPage(asDb(ok.client), { eventId: "e1", limit: 1 })).toEqual({
      ok: true,
      rows,
    });
    const bad = createFakeSupabase([{ error: { message: "x" } }]);
    expect(await fetchPendingPage(asDb(bad.client), { eventId: "e1", limit: 1 })).toEqual({
      ok: false,
    });
  });
});

describe("production paging against a model database (T1.5, fix 3)", () => {
  const mk = (n: number, ts: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => ({
      id: `id-${String(i).padStart(2, "0")}`,
      event_id: "e1",
      status: "pending",
      in_slideshow: false,
      created_at: ts(i),
    }));

  it("never skips a still-pending row while others decide photos between pages", async () => {
    const m = createModelDb(mk(30, (i) => `2026-11-30T10:00:${String(i).padStart(2, "0")}+00:00`));
    const seen: string[] = [];
    let after: ReturnType<typeof cursorOf> | null = null;
    for (;;) {
      const r = await fetchPendingPage(asDb(m.db), { eventId: "e1", after, limit: 10 });
      if (!r.ok) throw new Error("fetch failed");
      seen.push(...r.rows.map((x) => x.id));
      if (r.rows.length < 10) break;
      after = cursorOf(r.rows[r.rows.length - 1]);
      // Between pages, other reviewers decide the first 10 rows of the filter.
      for (const row of m.table.filter((x) => x.status === "pending").slice(0, 10))
        row.status = "approved";
    }
    const stillPending = m.table.filter((x) => x.status === "pending").map((x) => x.id);
    // Every row that was still pending when the walk passed it was returned.
    expect(seen).toEqual(expect.arrayContaining(stillPending));
    expect(new Set(seen).size).toBe(seen.length); // and none twice
  });

  it("pages through rows sharing one timestamp without losing any (id tie-break)", async () => {
    // storage order deliberately not id order
    const rows = mk(7, () => "2026-11-30T10:00:00+00:00").reverse();
    const m = createModelDb(rows);
    const seen: string[] = [];
    let after: ReturnType<typeof cursorOf> | null = null;
    for (;;) {
      const r = await fetchPendingPage(asDb(m.db), { eventId: "e1", after, limit: 3 });
      if (!r.ok) throw new Error("fetch failed");
      seen.push(...r.rows.map((x) => x.id));
      if (r.rows.length < 3) break;
      after = cursorOf(r.rows[r.rows.length - 1]);
    }
    expect(seen).toEqual(rows.map((r) => r.id).sort());
  });

  it("the horizon excludes later arrivals and includes the horizon row itself", async () => {
    const m = createModelDb(mk(5, (i) => `2026-11-30T10:00:0${i}+00:00`));
    const horizon = { created_at: "2026-11-30T10:00:03+00:00", id: "id-03" };
    const r = await fetchPendingPage(asDb(m.db), { eventId: "e1", horizon, limit: 50 });
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["id-00", "id-01", "id-02", "id-03"]);
    expect(await countPendingThrough(asDb(m.db), "e1", horizon)).toBe(4);
    expect(await countPendingSince(asDb(m.db), "e1", horizon)).toBe(1);
  });

  it("loadMorePending returns only the newly fetched rows", async () => {
    const m = createModelDb(mk(10, (i) => `2026-11-30T10:00:0${i}+00:00`));
    const first = await fetchPendingPage(asDb(m.db), { eventId: "e1", limit: 4 });
    if (!first.ok) throw new Error("x");
    const more = await loadMorePending(asDb(m.db), "e1", first.rows, 4);
    expect(more.ok && more.rows.map((x) => x.id)).toEqual(["id-04", "id-05", "id-06", "id-07"]);
  });

  it("a held row removed while the request was in flight does not come back (N1)", async () => {
    const m = createModelDb(mk(20, (i) => `2026-11-30T10:00:${String(i).padStart(2, "0")}+00:00`));
    const first = await fetchPendingPage(asDb(m.db), { eventId: "e1", limit: 8 });
    if (!first.ok) throw new Error("x");
    let held = first.rows;
    const pending = loadMorePending(asDb(m.db), "e1", held, 8);
    // approved while the request is in flight
    m.table.find((r) => r.id === "id-02")!.status = "approved";
    held = held.filter((p) => p.id !== "id-02"); // realtime removes it locally
    const more = await pending;
    if (!more.ok) throw new Error("x");
    held = mergeLoaded(held, more.rows);
    const idsHeld = held.map((p) => p.id);
    expect(idsHeld).not.toContain("id-02");
    expect(idsHeld).toEqual(
      ["id-00", "id-01", "id-03", "id-04", "id-05", "id-06", "id-07", "id-08", "id-09", "id-10", "id-11", "id-12", "id-13", "id-14", "id-15"],
    );
  });

  it("a later load more continues past the real last row, even if the last request added nothing", async () => {
    const m = createModelDb(mk(8, (i) => `2026-11-30T10:00:0${i}+00:00`));
    const first = await fetchPendingPage(asDb(m.db), { eventId: "e1", limit: 8 });
    if (!first.ok) throw new Error("x");
    let held = first.rows.filter((p) => p.id !== "id-03");
    const empty = await loadMorePending(asDb(m.db), "e1", first.rows, 8);
    if (!empty.ok) throw new Error("x");
    held = mergeLoaded(held, empty.rows);
    expect(held.map((p) => p.id)).not.toContain("id-03");
    // new uploads arrive; the next page must still find them
    m.table.push({ id: "id-20", event_id: "e1", status: "pending", in_slideshow: false, created_at: "2026-11-30T11:00:00+00:00" });
    const next = await loadMorePending(asDb(m.db), "e1", held, 8);
    expect(next.ok && next.rows.map((p) => p.id)).toEqual(["id-20"]);
  });
  it("loadMorePending leaves the held list alone on failure", async () => {
    const m = createModelDb(mk(3, (i) => `2026-11-30T10:00:0${i}+00:00`), { failReads: true });
    const more = await loadMorePending(asDb(m.db), "e1", [], 4);
    expect(more.ok).toBe(false);
  });

  it("countPendingAll counts every pending row for the event", async () => {
    const m = createModelDb(mk(6, (i) => `2026-11-30T10:00:0${i}+00:00`));
    expect(await countPendingAll(asDb(m.db), "e1")).toBe(6);
  });
});

describe("horizon and counts", () => {
  it("newestPendingCursor asks for the newest pending row", async () => {
    const { client, queries } = createFakeSupabase([
      { data: [row("z", "t9")] },
    ]);
    const c = await newestPendingCursor(asDb(client), "e1");
    expect(c).toEqual({ ok: true, cursor: { created_at: "t9", id: "z" } });
    expect(callsOf(queries[0], "order")).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
    expect(callsOf(queries[0], "limit")).toEqual([[1]]);
  });
  it("newestPendingCursor is null when nothing is pending", async () => {
    const { client } = createFakeSupabase([{ data: [] }]);
    expect(await newestPendingCursor(asDb(client), "e1")).toEqual({ ok: true, cursor: null });
  });
  it("a failed lookup is an error, not 'nothing pending' (fix 4c)", async () => {
    const { client } = createFakeSupabase([{ error: { message: "x" } }]);
    expect(await newestPendingCursor(asDb(client), "e1")).toEqual({ ok: false });
  });

  it("countPendingThrough is a head count of pending at or before the horizon", async () => {
    const { client, queries } = createFakeSupabase([{ count: 143 }]);
    expect(await countPendingThrough(asDb(client), "e1", C)).toBe(143);
    const q = queries[0];
    expect(callsOf(q, "select")[0]).toEqual(["id", { count: "exact", head: true }]);
    expect(callsOf(q, "eq")).toContainEqual(["status", "pending"]);
    expect(callsOf(q, "or")).toEqual([[atOrBeforeCursorFilter(C)]]);
  });
  it("countPendingSince counts pending strictly after the horizon", async () => {
    const { client, queries } = createFakeSupabase([{ count: 18 }]);
    expect(await countPendingSince(asDb(client), "e1", C)).toBe(18);
    expect(callsOf(queries[0], "or")).toEqual([[afterCursorFilter(C)]]);
  });
  it("a failed count is null, never 0", async () => {
    const { client } = createFakeSupabase([{ error: { message: "x" }, count: null }]);
    expect(await countPendingThrough(asDb(client), "e1", C)).toBeNull();
  });
});
