import { describe, expect, it } from "vitest";
import { createModelDb } from "./modelSupabase";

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
