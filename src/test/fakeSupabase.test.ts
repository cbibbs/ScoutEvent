import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "./fakeSupabase";

describe("fake: rpc and storage share one log and one result queue", () => {
  it("records rpc as a query on rpc:{fn}", async () => {
    const { client, queries } = createFakeSupabase([{ data: "abc" }]);
    const res = await client.rpc("submit_photo_with_original", { p_event_id: "e" });
    expect(res).toEqual({ data: "abc", error: null, count: null });
    expect(queries).toHaveLength(1);
    expect(queries[0].table).toBe("rpc:submit_photo_with_original");
    expect(callsOf(queries[0], "rpc")).toEqual([[{ p_event_id: "e" }]]);
  });

  it("records each storage method on storage:{bucket}", async () => {
    const { client, queries } = createFakeSupabase([
      { data: [{ name: "a" }] },
      { data: { path: "x" } },
      { data: [] },
      { data: { signedUrl: "u" } },
    ]);
    const b = client.storage.from("originals");
    const f = new Blob(["x"]);
    expect((await b.remove(["a"])).data).toEqual([{ name: "a" }]);
    expect((await b.upload("x", f, { upsert: false })).data).toEqual({ path: "x" });
    expect((await b.list("e", { limit: 10 })).data).toEqual([]);
    expect((await b.createSignedUrl("x", 60)).data).toEqual({ signedUrl: "u" });
    expect(queries.map((q) => q.table)).toEqual(Array(4).fill("storage:originals"));
    expect(queries.map((q) => q.calls[0].method)).toEqual([
      "remove", "upload", "list", "createSignedUrl",
    ]);
    expect(queries[1].calls[0].args).toEqual(["x", f, { upsert: false }]);
  });

  it("keeps table, rpc and storage calls in one order, one queue", async () => {
    const { client, queries } = createFakeSupabase([
      { data: 1 },
      { data: 2 },
      { data: 3 },
    ]);
    const a = await (client.from("photos") as unknown as { select(c: string): PromiseLike<{ data: unknown }> }).select("id");
    const b = await client.storage.from("photos").remove(["p"]);
    const c = await client.rpc("orphan_originals", {});
    expect([a.data, b.data, c.data]).toEqual([1, 2, 3]);
    expect(queries.map((q) => q.table)).toEqual([
      "photos", "storage:photos", "rpc:orphan_originals",
    ]);
  });

  it("carries code, status, statusCode and name on an error", async () => {
    const err = {
      message: "m", code: "PGRST202", status: 404, statusCode: "404", name: "StorageApiError",
    };
    const { client } = createFakeSupabase([{ error: err }, { error: err }]);
    expect((await client.rpc("f", {})).error).toEqual(err);
    expect((await client.storage.from("b").upload("x", new Blob([]))).error).toEqual(err);
  });

  it("answers an empty queue with null data and error", async () => {
    const { client } = createFakeSupabase();
    expect(await client.rpc("f", {})).toEqual({ data: null, error: null, count: null });
  });
});
