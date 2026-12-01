import { describe, expect, it } from "vitest";
import { createFakeSupabase } from "@/test/fakeSupabase";
import { objectsPresent } from "./objectsPresent";

const names = (n: number) => Array.from({ length: n }, (_, i) => `ev/${i}`);

describe("objectsPresent", () => {
  it("an empty list makes no call", async () => {
    const { client, queries } = createFakeSupabase();
    const r = await objectsPresent(client, "originals", []);
    expect(queries).toEqual([]);
    expect(r).toEqual({ status: "known", present: new Set() });
  });

  it("returns the present names, and ignores names that were not asked about", async () => {
    const { client, queries } = createFakeSupabase([
      { data: ["ev/a", "ev/zzz"] },
    ]);
    const r = await objectsPresent(client, "originals", ["ev/a", "ev/b"]);
    expect(queries.map((q) => q.table)).toEqual(["rpc:owner_objects_present"]);
    expect(queries[0].calls[0].args).toEqual([
      { p_bucket: "originals", p_names: ["ev/a", "ev/b"] },
    ]);
    expect(r).toEqual({ status: "known", present: new Set(["ev/a"]) });
  });

  it("an empty array answer means every name is absent", async () => {
    const { client } = createFakeSupabase([{ data: [] }]);
    expect(await objectsPresent(client, "originals", ["ev/a"])).toEqual({
      status: "known",
      present: new Set(),
    });
  });

  it("error 42501 is denied", async () => {
    const { client } = createFakeSupabase([
      { error: { message: "not the owner", code: "42501" } },
    ]);
    expect(await objectsPresent(client, "originals", ["ev/a"])).toEqual({
      status: "denied",
    });
  });

  it.each([
    ["PGRST202", { message: "no function", code: "PGRST202" }],
    ["another code", { message: "boom", code: "XX000" }],
    ["no code", { message: "Failed to fetch" }],
  ])("%s is unknown", async (_l, error) => {
    const { client } = createFakeSupabase([{ error }]);
    expect(await objectsPresent(client, "originals", ["ev/a"])).toEqual({
      status: "unknown",
    });
  });

  it("a thrown transport failure is unknown", async () => {
    const client = {
      rpc: () => Promise.reject(new TypeError("network down")),
    };
    expect(await objectsPresent(client, "originals", ["ev/a"])).toEqual({
      status: "unknown",
    });
  });

  it.each([
    ["null", null],
    ["an object", { a: 1 }],
    ["a string", "ev/a"],
    ["an array with a non-string", ["ev/a", 5]],
  ])("data that is %s is unknown", async (_l, data) => {
    const { client } = createFakeSupabase([{ data }]);
    expect(await objectsPresent(client, "originals", ["ev/a"])).toEqual({
      status: "unknown",
    });
  });

  it("more than 100 names are sent in chunks of 100 and the answers merged", async () => {
    const all = names(250);
    const { client, queries } = createFakeSupabase([
      { data: ["ev/0"] },
      { data: ["ev/150"] },
      { data: ["ev/249"] },
    ]);
    const r = await objectsPresent(client, "originals", all);
    const sent = queries.map(
      (q) => (q.calls[0].args[0] as { p_names: string[] }).p_names.length,
    );
    expect(sent).toEqual([100, 100, 50]);
    expect(r).toEqual({
      status: "known",
      present: new Set(["ev/0", "ev/150", "ev/249"]),
    });
  });

  it("any one chunk failing makes the whole answer unknown, never a partial set", async () => {
    const { client } = createFakeSupabase([
      { data: ["ev/0"] },
      { error: { message: "boom", code: "XX000" } },
      { data: [] },
    ]);
    expect(await objectsPresent(client, "originals", names(250))).toEqual({
      status: "unknown",
    });
  });
});
