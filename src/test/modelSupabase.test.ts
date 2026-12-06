import { describe, expect, it } from "vitest";
import { createModelDb, ilikeToRegExp } from "./modelSupabase";

// The model's Feature 014 additions (T1.1): `gt`, a row cap that truncates a
// read's rows but not its count, and `abortSignal` as a no-op.

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${String(i).padStart(4, "0")}`, k: "a" }));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const q = (m: ReturnType<typeof createModelDb>) => m.db.from("photos") as any;

describe("modelSupabase additions", () => {
  it("gt keeps rows strictly after the value", async () => {
    const m = createModelDb(rows(5));
    const r = await q(m).select("id").gt("id", "p0002").order("id");
    expect(r.data.map((x: { id: string }) => x.id)).toEqual(["p0003", "p0004"]);
  });

  it("a row cap truncates the rows but not the count, and limit cannot lift it", async () => {
    const m = createModelDb(rows(10), { rowCap: 4 });
    const r = await q(m).select("id", { count: "exact" }).order("id");
    expect(r.data).toHaveLength(4);
    expect(r.count).toBe(10);
    const l = await q(m).select("id", { count: "exact" }).order("id").limit(100);
    expect(l.data).toHaveLength(4);
    const small = await q(m).select("id").order("id").limit(2);
    expect(small.data).toHaveLength(2);
  });

  it("without a cap everything comes back", async () => {
    const m = createModelDb(rows(1200));
    const r = await q(m).select("id").order("id");
    expect(r.data).toHaveLength(1200);
  });

  it("abortSignal is accepted and changes nothing", async () => {
    const m = createModelDb(rows(3));
    const r = await q(m).select("id").abortSignal(new AbortController().signal).order("id");
    expect(r.data).toHaveLength(3);
  });
});

// Feature 013 T1.2 (design §9a): top-level gte, lt; ilike with Postgres's
// escapes; update(..., { count }) returning the changed rows' count.
describe("modelSupabase: Feature 013 additions", () => {
  const dated = [
    { id: "a", t: "2026-12-05T05:00:00.000Z", name: "Ann" },
    { id: "b", t: "2026-12-05T06:00:00.000Z", name: "50% off" },
    { id: "c", t: "2026-12-05T07:00:00.000Z", name: "a_b" },
    { id: "d", t: "2026-12-06T06:00:00.000Z", name: "aXb" },
    { id: "e", t: "2026-12-06T07:00:00.000Z", name: null },
  ];
  const ids = (r: { data: { id: string }[] }) => r.data.map((x) => x.id);

  it("gte keeps rows at or after the value, lt keeps rows strictly before", async () => {
    const m = createModelDb(dated);
    const r = await q(m).select("id").gte("t", "2026-12-05T06:00:00.000Z").lt("t", "2026-12-06T06:00:00.000Z").order("id");
    expect(ids(r)).toEqual(["b", "c"]);
  });

  it("ilike is case-insensitive, with % and _ as wildcards", async () => {
    const m = createModelDb(dated);
    expect(ids(await q(m).select("id").ilike("name", "%ANN%").order("id"))).toEqual(["a"]);
    expect(ids(await q(m).select("id").ilike("name", "a_b").order("id"))).toEqual(["c", "d"]);
  });

  it("a backslash makes % and _ and the backslash itself literal", async () => {
    const m = createModelDb([...dated, { id: "f", t: "x", name: "a\\b" }]);
    expect(ids(await q(m).select("id").ilike("name", "%50\\%%").order("id"))).toEqual(["b"]);
    expect(ids(await q(m).select("id").ilike("name", "a\\_b").order("id"))).toEqual(["c"]);
    expect(ids(await q(m).select("id").ilike("name", "%\\\\%").order("id"))).toEqual(["f"]);
  });

  it("a null never matches an ilike", async () => {
    const m = createModelDb(dated);
    expect(ids(await q(m).select("id").ilike("name", "%").order("id"))).toEqual(["a", "b", "c", "d"]);
  });

  it("treats * as % the way PostgREST does", async () => {
    const m = createModelDb(dated);
    expect(ids(await q(m).select("id").ilike("name", "a*b").order("id"))).toEqual(["c", "d"]);
  });

  it("ilikeToRegExp escapes regex characters in the pattern", () => {
    expect(ilikeToRegExp("a.c").test("abc")).toBe(false);
    expect(ilikeToRegExp("a.c").test("a.c")).toBe(true);
  });

  it("update with { count } returns the number of rows it changed, and none of them as data", async () => {
    const m = createModelDb(dated);
    const r = await q(m).update({ k: 1 }, { count: "exact" }).gte("t", "2026-12-06T00:00:00.000Z");
    expect(r.count).toBe(2);
    expect(r.data).toBeNull();
    expect(m.table.filter((x) => x.k === 1).map((x) => x.id)).toEqual(["d", "e"]);
  });

  it("update without { count } reports no count", async () => {
    const m = createModelDb(dated);
    const r = await q(m).update({ k: 1 }).eq("id", "a");
    expect(r.count).toBeNull();
  });

  it("update counts zero when nothing matches, and the cap does not touch it", async () => {
    const m = createModelDb(rows(5), { rowCap: 2 });
    const none = await q(m).update({ k: "z" }, { count: "exact" }).eq("id", "nope");
    expect(none.count).toBe(0);
    const all = await q(m).update({ k: "z" }, { count: "exact" }).eq("k", "a");
    expect(all.count).toBe(5);
  });
});
