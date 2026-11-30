import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import {
  afterCursorFilter,
  atOrBeforeCursorFilter,
  countPendingSince,
  countPendingThrough,
  cursorOf,
  fetchPendingPage,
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

describe("a shrinking result set never skips a pending row", () => {
  // Simulates the .range() bug: 30 pending, 10 decided by someone else between
  // pages. Keyset paging by the last row held must still return rows 11-20.
  it("keyset picks up exactly after the last held row", () => {
    const all = Array.from({ length: 30 }, (_, i) => row(`id-${String(i).padStart(2, "0")}`, "t"));
    const page1 = all.slice(0, 10);
    // others decide the first 10; they leave the pending set
    const pendingNow = all.slice(10);
    const last = cursorOf(page1[page1.length - 1]);
    const keyset = pendingNow.filter(
      (p) => p.created_at > last.created_at || (p.created_at === last.created_at && p.id > last.id),
    );
    expect(keyset.slice(0, 10).map((p) => p.id)).toEqual(all.slice(10, 20).map((p) => p.id));
    // the old offset approach would have returned rows 20-29, skipping 10-19
    const offset = pendingNow.slice(10, 20);
    expect(offset.map((p) => p.id)).not.toEqual(all.slice(10, 20).map((p) => p.id));
  });
});

describe("horizon and counts", () => {
  it("newestPendingCursor asks for the newest pending row", async () => {
    const { client, queries } = createFakeSupabase([
      { data: [row("z", "t9")] },
    ]);
    const c = await newestPendingCursor(asDb(client), "e1");
    expect(c).toEqual({ created_at: "t9", id: "z" });
    expect(callsOf(queries[0], "order")).toEqual([
      ["created_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
    expect(callsOf(queries[0], "limit")).toEqual([[1]]);
  });
  it("newestPendingCursor is null when nothing is pending", async () => {
    const { client } = createFakeSupabase([{ data: [] }]);
    expect(await newestPendingCursor(asDb(client), "e1")).toBeNull();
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
