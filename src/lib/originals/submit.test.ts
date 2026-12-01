import { describe, expect, it } from "vitest";
import { createFakeSupabase } from "@/test/fakeSupabase";
import { submitPhoto } from "./submit";

const EVENT = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-2222-3333-4444-555555555555";
const UUID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const args = {
  p_event_id: EVENT,
  p_storage_path: `${EVENT}/x.jpg`,
  p_uploader_name: "Alex",
  p_width: 800,
  p_height: 600,
};
const fnsOf = (queries: { table: string }[]) => queries.map((q) => q.table);

describe("submitPhoto", () => {
  it("not Archive calls only submit_photo", async () => {
    const { client, queries } = createFakeSupabase([{ data: { id: "p" } }]);
    const r = await submitPhoto(client, args, false);
    expect(fnsOf(queries)).toEqual(["rpc:submit_photo"]);
    expect(queries[0].calls[0].args).toEqual([args]);
    expect(r).toEqual({ error: null, name: null });
  });

  it("not Archive returns submit_photo's error unchanged", async () => {
    const error = { message: "uploads are closed for this event" };
    const { client } = createFakeSupabase([{ error }]);
    expect(await submitPhoto(client, args, false)).toEqual({ error, name: null });
  });

  it("Archive success returns the name", async () => {
    const name = `${EVENT}/${UUID}`;
    const { client, queries } = createFakeSupabase([{ data: name }]);
    const r = await submitPhoto(client, args, true);
    expect(fnsOf(queries)).toEqual(["rpc:submit_photo_with_original"]);
    expect(queries[0].calls[0].args).toEqual([args]);
    expect(r).toEqual({ error: null, name });
  });

  it.each([
    ["wrong shape", "not-a-name"],
    ["wrong shape (suffix)", `${EVENT}/${UUID}.jpg`],
    ["wrong shape (nested)", `${EVENT}/a/${UUID}`],
    ["another event's folder", `${OTHER}/${UUID}`],
    ["null", null],
    ["a number", 5],
  ])("a name of %s returns no name, and the photo is still accepted", async (_l, data) => {
    const { client, queries } = createFakeSupabase([{ data }]);
    const r = await submitPhoto(client, args, true);
    expect(r).toEqual({ error: null, name: null });
    expect(queries).toHaveLength(1);
  });

  it("PGRST202 calls submit_photo exactly once, with identical arguments", async () => {
    const { client, queries } = createFakeSupabase([
      { error: { message: "Could not find the function", code: "PGRST202" } },
      { data: { id: "p" } },
    ]);
    const r = await submitPhoto(client, args, true);
    expect(fnsOf(queries)).toEqual([
      "rpc:submit_photo_with_original",
      "rpc:submit_photo",
    ]);
    expect(queries[1].calls[0].args).toEqual(queries[0].calls[0].args);
    expect(queries[1].calls[0].args).toEqual([args]);
    expect(r).toEqual({ error: null, name: null });
  });

  it("PGRST202 then a submit_photo error returns that error, with no third call", async () => {
    const error = { message: "event photo limit reached" };
    const { client, queries } = createFakeSupabase([
      { error: { message: "nf", code: "PGRST202" } },
      { error },
    ]);
    expect(await submitPhoto(client, args, true)).toEqual({ error, name: null });
    expect(queries).toHaveLength(2);
  });

  it.each([
    ["the event is full", { message: "event photo limit reached", code: "P0001" }],
    ["closed", { message: "uploads are closed for this event" }],
    ["PGRST203", { message: "ambiguous", code: "PGRST203" }],
    ["a network error", { message: "Failed to fetch", name: "TypeError" }],
  ])("%s makes no second call, and returns the error unchanged", async (_l, error) => {
    const { client, queries } = createFakeSupabase([{ error }, { data: { id: "p" } }]);
    const r = await submitPhoto(client, args, true);
    expect(queries).toHaveLength(1);
    expect(r).toEqual({ error, name: null });
    expect(r.error).toBe(error);
  });
});
