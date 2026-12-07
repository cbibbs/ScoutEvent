import { describe, expect, it } from "vitest";
import { createModelDb } from "@/test/modelSupabase";
import { fetchPhotosByIds } from "./photosById";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asDb = (c: unknown) => c as any;
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  event_id: "e1",
  status: "approved",
  in_slideshow: true,
  created_at: "2026-11-30T10:00:00+00:00",
  ...over,
});

describe("fetchPhotosByIds (Feature 012 design §4e)", () => {
  it("returns only the ids asked for", async () => {
    const m = createModelDb([row("a"), row("b"), row("c")]);
    const r = await fetchPhotosByIds(asDb(m.db), "e1", ["a", "c"]);
    expect(r.ok && r.rows.map((x) => x.id).sort()).toEqual(["a", "c"]);
  });

  it("returns only this event's rows, even for an id that belongs to another event", async () => {
    const m = createModelDb([row("a"), row("x", { event_id: "e2" })]);
    const r = await fetchPhotosByIds(asDb(m.db), "e1", ["a", "x"]);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["a"]);
  });

  it("an id that does not exist is simply not returned", async () => {
    const m = createModelDb([row("a")]);
    const r = await fetchPhotosByIds(asDb(m.db), "e1", ["a", "zzz"]);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["a"]);
  });

  it("returns rows whatever their status: the row says whether it is off the TV", async () => {
    const m = createModelDb([row("a", { status: "rejected", in_slideshow: false })]);
    const r = await fetchPhotosByIds(asDb(m.db), "e1", ["a"]);
    expect(r.ok && r.rows.map((x) => x.id)).toEqual(["a"]);
  });

  it("asks for nothing, and makes no query", async () => {
    let queried = 0;
    const db = {
      from: () => {
        queried++;
        throw new Error("no query expected");
      },
    };
    const r = await fetchPhotosByIds(asDb(db), "e1", []);
    expect(r).toEqual({ ok: true, rows: [] });
    expect(queried).toBe(0);
  });

  it("reports a failed read as not ok", async () => {
    const db = {
      from: () => ({
        select: () => ({
          eq: () => ({ in: () => ({ returns: async () => ({ data: null, error: { message: "boom" } }) }) }),
        }),
      }),
    };
    expect(await fetchPhotosByIds(asDb(db), "e1", ["a"])).toEqual({ ok: false });
  });
});
