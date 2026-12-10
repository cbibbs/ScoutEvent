import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, type FakeResult, type Query } from "@/test/fakeSupabase";
import type { Photo } from "@/lib/supabase/types";
import {
  REASON_MATCH_NOT_CHECKED,
  REASON_NOT_ATTEMPTED,
  REASON_ORIGINAL_NOT_CHECKED,
  REASON_ORIGINAL_REFUSED,
  REASON_ORIGINAL_UNCONFIRMED,
  REASON_REFUSED,
  REASON_REFUSED_ORIGINAL_GONE,
  deletePhotos,
  type DeleteOptions,
} from "./deletePhotos";

const EV = "11111111-2222-3333-4444-555555555555";
const EV2 = "66666666-2222-3333-4444-555555555555";

function photo(i: number, event = EV): Photo {
  return {
    id: `p${i}`,
    event_id: event,
    storage_path: `${event}/p${i}.jpg`,
    uploader_name: null,
    status: "approved",
    in_slideshow: true,
    width: null,
    height: null,
    created_at: "2026-12-01T00:00:00Z",
  };
}
const orig = (i: number, event = EV) => `${event}/00000000-0000-0000-0000-${String(i).padStart(12, "0")}`;
const resv = (i: number, event = EV) => ({ photo_id: `p${i}`, original_path: orig(i, event) });
const names = (...xs: string[]) => xs.map((name) => ({ name }));

// One label per query, in order: "photos.delete", "storage:originals.remove",
// "rpc:orphan_originals", "photo_originals.select".
function label(q: Query): string {
  if (q.table.startsWith("rpc:")) return q.table;
  if (q.table.startsWith("storage:")) return `${q.table}.${q.calls[0].method}`;
  const m = q.calls.find((c) => ["select", "delete", "update"].includes(c.method) && c.method !== "select")?.method ?? "select";
  return `${q.table}.${m}`;
}

type Db = Parameters<typeof deletePhotos>[0];
async function run(photos: Photo[], results: FakeResult[]) {
  const { client, queries } = createFakeSupabase(results);
  const result = await deletePhotos(client as unknown as Db, photos);
  return { result, queries, order: queries.map(label) };
}

const argsOf = (queries: Query[], l: string, method: string) =>
  queries.filter((q) => label(q) === l).map((q) => q.calls.find((c) => c.method === method)?.args ?? q.calls[0].args);

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("deletePhotos: order", () => {
  it("originals, then display copies, then rows, then the sweep", async () => {
    const { result, order } = await run([photo(1)], [
      { data: [resv(1)] }, // photo_originals
      { data: names(orig(1)) }, // originals remove
      { data: names(`${EV}/p1.jpg`) }, // photos remove
      { data: [{ id: "p1" }] }, // photos delete
      { data: [] }, // orphan_originals
    ]);
    expect(order).toEqual([
      "photo_originals.select",
      "storage:originals.remove",
      "storage:photos.remove",
      "photos.delete",
      "rpc:orphan_originals",
    ]);
    expect([...result.deletedIds]).toEqual(["p1"]);
    expect(result.failures).toEqual([]);
  });
});

describe("deletePhotos: the reservation read", () => {
  it.each(["PGRST205", "42P01"])("%s: no originals call, and photos calls are today's", async (code) => {
    const { result, queries, order } = await run([photo(1)], [
      { error: { message: "no table", code } },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [] },
    ]);
    expect(order.filter((l) => l.startsWith("storage:originals"))).toEqual([]);
    expect(order).toEqual([
      "photo_originals.select",
      "storage:photos.remove",
      "photos.delete",
      "rpc:orphan_originals",
    ]);
    const del = queries.find((q) => q.table === "photos")!;
    expect(del.calls.map((c) => c.method)).toEqual(["delete", "in", "select"]);
    expect(del.calls[1].args).toEqual(["id", ["p1"]]);
    expect([...result.deletedIds]).toEqual(["p1"]);
  });

  it("any other error keeps the chunk, touches no storage or rows, and the rest is not attempted", async () => {
    const many = Array.from({ length: 60 }, (_, i) => photo(i));
    const { result, order } = await run(many, [
      { error: { message: "timeout", code: "57014" } },
      { data: [] }, // sweep
    ]);
    expect(order).toEqual(["photo_originals.select", "rpc:orphan_originals"]);
    expect(result.deletedIds.size).toBe(0);
    expect(result.failures).toHaveLength(60);
    expect(result.failures.filter((f) => f.reason === REASON_ORIGINAL_NOT_CHECKED)).toHaveLength(50);
    expect(result.failures.filter((f) => f.reason === REASON_NOT_ATTEMPTED)).toHaveLength(10);
    expect(result.failures.every((f) => !f.fileDeleted)).toBe(true);
  });

  it("an error with no code keeps the chunk too", async () => {
    const { result, order } = await run([photo(1)], [
      { error: { message: "Failed to fetch" } },
      { data: [] },
    ]);
    expect(order).toEqual(["photo_originals.select", "rpc:orphan_originals"]);
    expect(result.failures).toEqual([
      { id: "p1", reason: REASON_ORIGINAL_NOT_CHECKED, fileDeleted: false },
    ]);
  });
});

describe("deletePhotos: no reservation rows", () => {
  it("makes no originals call", async () => {
    const { order, result } = await run([photo(1), photo(2)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`, `${EV}/p2.jpg`) },
      { data: [{ id: "p1" }, { id: "p2" }] },
      { data: [] },
    ]);
    expect(order.some((l) => l.startsWith("storage:originals"))).toBe(false);
    expect(order.some((l) => l === "rpc:owner_objects_present")).toBe(false);
    expect(result.deletedIds.size).toBe(2);
  });
});

describe("deletePhotos: originals", () => {
  it("names remove() reported count as gone, without asking owner_objects_present", async () => {
    const { order, result } = await run([photo(1)], [
      { data: [resv(1)] },
      { data: names(orig(1)) },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [] },
    ]);
    expect(order).not.toContain("rpc:owner_objects_present");
    expect(result.deletedIds.has("p1")).toBe(true);
  });

  it("unreported names go to owner_objects_present; absent means the photo goes on", async () => {
    const { order, queries, result } = await run([photo(1)], [
      { data: [resv(1)] },
      { data: [] }, // remove reported nothing
      { data: [] }, // owner_objects_present: absent
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [] },
    ]);
    expect(order).toEqual([
      "photo_originals.select",
      "storage:originals.remove",
      "rpc:owner_objects_present",
      "storage:photos.remove",
      "photos.delete",
      "rpc:orphan_originals",
    ]);
    expect(argsOf(queries, "rpc:owner_objects_present", "rpc")).toEqual([
      [{ p_bucket: "originals", p_names: [orig(1)] }],
    ]);
    expect(result.deletedIds.has("p1")).toBe(true);
  });

  it("present keeps the photo with the refused reason and stops the run after the chunk", async () => {
    const many = Array.from({ length: 60 }, (_, i) => photo(i));
    const { result, order } = await run(many, [
      { data: [resv(0)] },
      { data: [] },
      { data: [orig(0)] }, // still present
      { data: names(...many.slice(1, 50).map((p) => p.storage_path)) },
      { data: many.slice(1, 50).map((p) => ({ id: p.id })) },
      { data: [] },
    ]);
    expect(result.failures.find((f) => f.id === "p0")).toEqual({
      id: "p0",
      reason: REASON_ORIGINAL_REFUSED,
      fileDeleted: false,
    });
    // The other 49 in the chunk still finished; the next chunk never started.
    expect(result.deletedIds.size).toBe(49);
    expect(result.failures.filter((f) => f.reason === REASON_NOT_ATTEMPTED)).toHaveLength(10);
    expect(order.filter((l) => l === "photo_originals.select")).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
  });

  // T3.11: the function returns at most 1,000 names an ask, so a second answer can
  // hold names the first never reached.
  it("names in the second answer that the first lacked are removed in another round, and counted", async () => {
    const [a, b, c, d] = [orig(91), orig(92), orig(93), orig(94)];
    const { order, queries, result } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [a, b] }, // first ask
      { data: names(a, b) }, // remove
      { data: [c, d] }, // second ask: new names
      { data: names(c, d) }, // remove again
      { data: [] }, // third ask
    ]);
    expect(argsOf(queries, "storage:originals.remove", "remove")).toEqual([[[a, b]], [[c, d]]]);
    expect(order.filter((l) => l === "rpc:orphan_originals")).toHaveLength(3);
    expect(result.sweep).toMatchObject({ found: 4, remaining: 0, errors: 0 });
  });

  it("new names that survive the last round are counted as remaining, with a count-only warning, after at most 5 rounds", async () => {
    const wave = (n: number) => [orig(100 + n * 2), orig(101 + n * 2)];
    const script: FakeResult[] = [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: wave(0) }, // first ask
    ];
    for (let n = 0; n < 5; n++) {
      script.push({ data: names(...wave(n)) }); // remove
      script.push({ data: wave(n + 1) }); // the next ask: two more new names
    }
    // Nothing is scripted past this: a sixth round would find the fake's default answer.
    const { order, result } = await run([photo(1)], script);
    expect(order.filter((l) => l === "storage:originals.remove")).toHaveLength(5);
    expect(order.filter((l) => l === "rpc:orphan_originals")).toHaveLength(6);
    expect(result.sweep).toMatchObject({ found: 12, remaining: 2, errors: 0 });
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/00000000-0000-0000-0000-0000000001/);
  });

  it("a failed removal ends the rounds: no second removal against a failing Storage, and what is left is counted", async () => {
    const [a, b, c] = [orig(91), orig(92), orig(93)];
    const { order, result } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [a, b] },
      { error: { message: "boom" } }, // the removal fails
      { data: [a, b, c] }, // the next ask holds a new name, which would start another round
    ]);
    expect(order.filter((l) => l === "storage:originals.remove")).toHaveLength(1);
    expect(order.filter((l) => l === "rpc:orphan_originals")).toHaveLength(2);
    expect(result.sweep).toMatchObject({ found: 3, remaining: 3, errors: 1 });
  });

  it("a name that survives its own removal is still counted when later rounds find more", async () => {
    const [a, b, c] = [orig(91), orig(92), orig(93)];
    const { result } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [a, b] },
      { data: names(a) }, // b is not deleted
      { data: [b, c] }, // b survives; c is new
      { data: names(c) },
      { data: [b] },
    ]);
    expect(result.sweep).toMatchObject({ found: 3, remaining: 1, errors: 0 });
  });

  it.each([
    ["PGRST202", { message: "no function", code: "PGRST202" }],
    ["42501", { message: "denied", code: "42501" }],
    ["a transport error", { message: "Failed to fetch" }],
  ])("%s keeps the photo with the did-not-confirm reason and stops after the chunk", async (_l, error) => {
    const many = Array.from({ length: 60 }, (_, i) => photo(i));
    const { result, order } = await run(many, [
      { data: [resv(0)] },
      { data: [] },
      { error },
      { data: names(...many.slice(1, 50).map((p) => p.storage_path)) },
      { data: many.slice(1, 50).map((p) => ({ id: p.id })) },
      { data: [] },
    ]);
    expect(result.failures.find((f) => f.id === "p0")).toEqual({
      id: "p0",
      reason: REASON_ORIGINAL_UNCONFIRMED,
      fileDeleted: false,
    });
    expect(result.deletedIds.has("p0")).toBe(false);
    expect(result.failures.filter((f) => f.reason === REASON_NOT_ATTEMPTED)).toHaveLength(10);
    expect(order.filter((l) => l === "photo_originals.select")).toHaveLength(1);
  });

  it("a remove() error keeps the whole chunk and stops", async () => {
    const many = Array.from({ length: 60 }, (_, i) => photo(i));
    const { result, order } = await run(many, [
      { data: [resv(0)] },
      { error: { message: "gateway timeout", status: 504 } },
      { data: [] },
    ]);
    expect(order).toEqual([
      "photo_originals.select",
      "storage:originals.remove",
      "rpc:orphan_originals",
    ]);
    expect(result.deletedIds.size).toBe(0);
    expect(result.failures).toHaveLength(60);
    expect(result.failures[0].reason).toContain("gateway timeout");
    expect(result.failures.filter((f) => f.reason === REASON_NOT_ATTEMPTED)).toHaveLength(10);
  });
});

describe("deletePhotos: a kept photo is never touched later", () => {
  it("appears in neither the display-copy remove() nor the row delete", async () => {
    const { queries } = await run([photo(1), photo(2)], [
      { data: [resv(1), resv(2)] },
      { data: names(orig(2)) }, // only p2's original reported
      { data: [orig(1)] }, // p1's is still there
      { data: names(`${EV}/p2.jpg`) },
      { data: [{ id: "p2" }] },
      { data: [] },
    ]);
    const photosRemove = argsOf(queries, "storage:photos.remove", "remove");
    expect(photosRemove).toEqual([[[`${EV}/p2.jpg`]]]);
    const del = argsOf(queries, "photos.delete", "in");
    expect(del).toEqual([["id", ["p2"]]]);
  });

  it("a chunk whose originals are all kept makes no display-copy or row call", async () => {
    const { order } = await run([photo(1)], [
      { data: [resv(1)] },
      { data: [] },
      { data: [orig(1)] },
      { data: [] },
    ]);
    expect(order).toEqual([
      "photo_originals.select",
      "storage:originals.remove",
      "rpc:owner_objects_present",
      "rpc:orphan_originals",
    ]);
  });
});

describe("deletePhotos: a display copy Storage refuses to delete (T3.12)", () => {
  // The public endpoint still answers for the file: Storage said nothing and kept it.
  const stillThere = () => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true })));

  it("when the full-size original is already gone, says so, and says the photo is still shown", async () => {
    stillThere();
    const { result } = await run([photo(1)], [
      { data: [resv(1)] },
      { data: names(orig(1)) }, // the original is deleted
      { data: [] }, // the display copy: remove() reports nothing
      { data: [] }, // sweep
    ]);
    expect(result.failures).toEqual([{ id: "p1", reason: REASON_REFUSED_ORIGINAL_GONE, fileDeleted: false }]);
    expect(REASON_REFUSED_ORIGINAL_GONE).toBe(
      "This photo was not deleted. Its full-size original was deleted, but Storage refused to " +
        "delete the photo itself, so it is still here and still shown. Try deleting it again.",
    );
    expect(REASON_REFUSED_ORIGINAL_GONE).not.toContain("Nothing was lost");
  });

  it("an original that never finished uploading was not deleted by this run: today's text, not a claim of deletion", async () => {
    stillThere();
    const { result } = await run([photo(1)], [
      { data: [resv(1)] },
      { data: [] }, // remove() reports nothing: there was nothing to delete
      { data: [] }, // owner_objects_present: absent, an upload that never finished
      { data: [] }, // the display copy: remove() reports nothing
      { data: [] }, // sweep
    ]);
    expect(result.failures).toEqual([{ id: "p1", reason: REASON_REFUSED, fileDeleted: false }]);
  });

  it("a photo that never had an original keeps today's text", async () => {
    stillThere();
    const { result } = await run([photo(1)], [
      { data: [] }, // no reservations
      { data: [] }, // the display copy: remove() reports nothing
      { data: [] }, // sweep
    ]);
    expect(result.failures).toEqual([{ id: "p1", reason: REASON_REFUSED, fileDeleted: false }]);
  });

  it("in one chunk, each photo gets the reason that is true of it", async () => {
    stillThere();
    const { result } = await run([photo(1), photo(2)], [
      { data: [resv(1)] }, // only p1 has an original
      { data: names(orig(1)) },
      { data: [] },
      { data: [] },
    ]);
    expect(result.failures).toEqual([
      { id: "p1", reason: REASON_REFUSED_ORIGINAL_GONE, fileDeleted: false },
      { id: "p2", reason: REASON_REFUSED, fileDeleted: false },
    ]);
  });
});

describe("deletePhotos: the sweep", () => {
  it("runs once per distinct event, after everything else", async () => {
    const photos = [photo(1, EV), photo(2, EV2), photo(3, EV)];
    const { order } = await run(photos, [
      { data: [] },
      { data: names(...photos.map((p) => p.storage_path)) },
      { data: photos.map((p) => ({ id: p.id })) },
      { data: [] },
      { data: [] },
    ]);
    expect(order.slice(-2)).toEqual(["rpc:orphan_originals", "rpc:orphan_originals"]);
    expect(order.filter((l) => l === "rpc:orphan_originals")).toHaveLength(2);
  });

  it("asks with each event's id", async () => {
    const { queries } = await run([photo(1, EV), photo(2, EV2)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`, `${EV2}/p2.jpg`) },
      { data: [{ id: "p1" }, { id: "p2" }] },
      { data: [] },
      { data: [] },
    ]);
    expect(argsOf(queries, "rpc:orphan_originals", "rpc")).toEqual([
      [{ p_event_id: EV }],
      [{ p_event_id: EV2 }],
    ]);
  });

  it("runs even when the run stopped early", async () => {
    const many = Array.from({ length: 60 }, (_, i) => photo(i));
    const { order } = await run(many, [{ error: { message: "x", code: "57014" } }, { data: [] }]);
    expect(order.at(-1)).toBe("rpc:orphan_originals");
  });

  it("removes what orphan_originals returns, then asks again", async () => {
    const o1 = orig(91);
    const o2 = orig(92);
    const { order, queries, result } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [o1, o2] }, // first ask
      { data: names(o1, o2) }, // remove
      { data: [] }, // second ask
    ]);
    expect(order.slice(-3)).toEqual([
      "rpc:orphan_originals",
      "storage:originals.remove",
      "rpc:orphan_originals",
    ]);
    expect(argsOf(queries, "storage:originals.remove", "remove")).toEqual([[[o1, o2]]]);
    expect(result.sweep).toMatchObject({ found: 2, remaining: 0, errors: 0 });
  });

  it("removes in chunks of 50", async () => {
    const orphans = Array.from({ length: 120 }, (_, i) => orig(i + 100));
    const { queries } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: orphans },
      { data: [] },
      { data: [] },
      { data: [] },
      { data: [] },
    ]);
    const sizes = argsOf(queries, "storage:originals.remove", "remove").map((a) => (a[0] as string[]).length);
    expect(sizes).toEqual([50, 50, 20]);
  });

  it("names returned both times are counted as remaining, and warned about without naming them", async () => {
    const o1 = orig(91);
    const o2 = orig(92);
    const { result } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [o1, o2] },
      { data: names(o1) },
      { data: [o2] },
    ]);
    expect(result.sweep).toMatchObject({ found: 2, remaining: 1 });
    expect(warn).toHaveBeenCalled();
    // A reserved name is a write credential: never logged.
    expect(JSON.stringify(warn.mock.calls)).not.toContain(o2);
  });

  it.each([
    ["PGRST202", { message: "no function", code: "PGRST202" }],
    ["42501", { message: "denied", code: "42501" }],
    ["no code", { message: "Failed to fetch" }],
  ])("an error (%s) never changes deletedIds or failures", async (_l, error) => {
    const clean = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [] },
    ]);
    const withError = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { error },
    ]);
    expect([...withError.result.deletedIds]).toEqual([...clean.result.deletedIds]);
    expect(withError.result.failures).toEqual(clean.result.failures);
    expect(withError.result.sweep).toMatchObject({ errors: 1 });
  });

  it("an error removing orphans, or on the second ask, changes neither", async () => {
    const o1 = orig(91);
    const a = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [o1] },
      { error: { message: "boom" } },
      { data: [o1] },
    ]);
    expect([...a.result.deletedIds]).toEqual(["p1"]);
    expect(a.result.failures).toEqual([]);
    const b = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [o1] },
      { data: names(o1) },
      { error: { message: "boom", code: "PGRST202" } },
    ]);
    expect([...b.result.deletedIds]).toEqual(["p1"]);
    expect(b.result.failures).toEqual([]);
  });

  it("an answer that is not an array of strings is not trusted and removes nothing", async () => {
    const { order, result } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: { not: "an array" } },
    ]);
    expect(order.filter((l) => l === "storage:originals.remove")).toEqual([]);
    expect(result.sweep).toMatchObject({ errors: 1 });
  });

  it("with no photographs there is nothing to sweep", async () => {
    const { order, result } = await run([], []);
    expect(order).toEqual([]);
    expect(result.sweep).toBeUndefined();
  });
});

describe("deletePhotos: the whole flow", () => {
  it("a photo whose original never arrived is deleted", async () => {
    const { result, order } = await run([photo(1)], [
      { data: [resv(1)] },
      { data: [] }, // remove(): nothing there to report
      { data: [] }, // owner_objects_present: absent
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [] },
    ]);
    expect([...result.deletedIds]).toEqual(["p1"]);
    expect(result.failures).toEqual([]);
    expect(order).toContain("rpc:owner_objects_present");
  });

  it("with zero originals and zero reservations, deletion is as before plus one sweep call", async () => {
    const { result, order } = await run([photo(1)], [
      { data: [] },
      { data: names(`${EV}/p1.jpg`) },
      { data: [{ id: "p1" }] },
      { data: [] },
    ]);
    expect(order).toEqual([
      "photo_originals.select",
      "storage:photos.remove",
      "photos.delete",
      "rpc:orphan_originals",
    ]);
    expect(result.deletedIds.has("p1")).toBe(true);
  });
});

// ---- Feature 013 Phase B, design §7b B3 and B9, §7d ----------------------------

async function runWith(photos: Photo[], results: FakeResult[], opts?: DeleteOptions) {
  const { client, queries } = createFakeSupabase(results);
  const result = await deletePhotos(client as unknown as Db, photos, opts);
  return { result, queries, order: queries.map(label) };
}

const many = (n: number) => Array.from({ length: n }, (_, i) => photo(i));
/** The answers of one chunk of `ps` where nothing has an original and everything is deleted. */
const chunkOk = (ps: Photo[]): FakeResult[] => [
  { data: [] }, // photo_originals
  { data: names(...ps.map((p) => p.storage_path)) }, // photos remove
  { data: ps.map((p) => ({ id: p.id })) }, // photos delete
];
const allOk = (ps: Photo[]): FakeResult[] => {
  const out: FakeResult[] = [];
  for (let i = 0; i < ps.length; i += 50) out.push(...chunkOk(ps.slice(i, i + 50)));
  out.push({ data: [] }); // sweep
  return out;
};

describe("deletePhotos: onProgress (§7b B9)", () => {
  it("is called after each chunk's row delete, with the handled count and the total, in order", async () => {
    const ps = many(120);
    const { client, queries } = createFakeSupabase(allOk(ps));
    const calls: { done: number; total: number; seen: string[] }[] = [];
    await deletePhotos(client as unknown as Db, ps, {
      onProgress: (done, total) => calls.push({ done, total, seen: queries.map(label) }),
    });
    expect(calls.map((c) => [c.done, c.total])).toEqual([[50, 120], [100, 120], [120, 120]]);
    calls.forEach((c, i) => {
      // Each call comes after that chunk's own photos DELETE in the call log.
      expect(c.seen.filter((l) => l === "photos.delete")).toHaveLength(i + 1);
      expect(c.seen[c.seen.length - 1]).toBe("photos.delete");
    });
  });

  it("is not called when a Storage error ends the run in chunk 1", async () => {
    const onProgress = vi.fn();
    await runWith(many(120), [
      { data: [] },
      { error: { message: "gateway timeout", status: 504 } },
      { data: [] },
    ], { onProgress });
    expect(onProgress).not.toHaveBeenCalled();
  });

  it("is called exactly once, (50, 120), when chunk 1 ends on a refusal", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true })));
    const ps = many(120);
    const onProgress = vi.fn();
    await runWith(ps, [
      { data: [] },
      { data: names(...ps.slice(1, 50).map((p) => p.storage_path)) }, // p0 is not reported, and is still there
      { data: ps.slice(1, 50).map((p) => ({ id: p.id })) },
      { data: [] },
    ], { onProgress });
    expect(onProgress.mock.calls).toEqual([[50, 120]]);
  });
});

describe("deletePhotos: stillMatching (§7b B3)", () => {
  it("is called with each chunk's ids, before that chunk's reservation read", async () => {
    const ps = many(120);
    const { client, queries } = createFakeSupabase(allOk(ps));
    const asked: { ids: string[]; before: number }[] = [];
    await deletePhotos(client as unknown as Db, ps, {
      stillMatching: async (ids) => {
        asked.push({ ids, before: queries.length });
        return new Set(ids);
      },
    });
    expect(asked.map((a) => a.ids.length)).toEqual([50, 50, 20]);
    expect(asked[0].ids).toEqual(ps.slice(0, 50).map((p) => p.id));
    // Nothing of a chunk has been requested when it is asked: 0, then one chunk's three requests, then six.
    expect(asked.map((a) => a.before)).toEqual([0, 3, 6]);
  });

  it("leaves ids out entirely: no Storage call, no row delete, no failure, and they are in skippedIds", async () => {
    const ps = many(60);
    const left = new Set(["p3", "p55"]);
    const keep = ps.filter((p) => !left.has(p.id));
    const { result, queries } = await runWith(
      ps,
      [...chunkOk(keep.slice(0, 49)), ...chunkOk(keep.slice(49)), { data: [] }],
      { stillMatching: async (ids) => new Set(ids.filter((id) => !left.has(id))) },
    );
    expect(result.skippedIds).toEqual(left);
    expect(result.failures).toEqual([]);
    expect(result.deletedIds.size).toBe(58);
    const text = JSON.stringify(queries);
    for (const id of left) {
      expect(text).not.toContain(`"${id}"`);
      expect(text).not.toContain(`/${id}.jpg`);
    }
  });

  it("an empty set makes no request for that chunk, and the next chunk still runs", async () => {
    const ps = many(60);
    const onProgress = vi.fn();
    const { result, order } = await runWith(ps, [...chunkOk(ps.slice(50)), { data: [] }], {
      onProgress,
      stillMatching: async (ids) => (ids[0] === "p0" ? new Set<string>() : new Set(ids)),
    });
    expect(order).toEqual(["photo_originals.select", "storage:photos.remove", "photos.delete", "rpc:orphan_originals"]);
    expect(result.skippedIds?.size).toBe(50);
    expect(result.deletedIds.size).toBe(10);
    // The emptied chunk still counts as handled (§7b B9).
    expect(onProgress.mock.calls).toEqual([[50, 60], [60, 60]]);
  });

  it("null keeps the chunk and the rest, makes no Storage or row call for them, and the sweep still runs", async () => {
    const ps = many(120);
    const { result, order } = await runWith(ps, [...chunkOk(ps.slice(0, 50)), { data: [] }], {
      stillMatching: async (ids) => (ids[0] === "p50" ? null : new Set(ids)),
    });
    expect(order).toEqual([
      "photo_originals.select",
      "storage:photos.remove",
      "photos.delete",
      "rpc:orphan_originals",
    ]);
    expect(result.deletedIds.size).toBe(50);
    expect(result.failures).toHaveLength(70);
    expect(result.failures.every((f) => f.reason === REASON_MATCH_NOT_CHECKED && !f.fileDeleted)).toBe(true);
    expect(REASON_MATCH_NOT_CHECKED).toBe(
      "Could not check that this photo still matches your filters, so it was kept. " +
        "Nothing was lost or changed. Try again.",
    );
  });

  it("accounts for every photo in exactly one of deletedIds, failures and skippedIds", async () => {
    const ps = many(120);
    const left = new Set(["p7", "p60", "p61"]);
    const keep = ps.filter((p) => !left.has(p.id));
    const { result } = await runWith(
      ps,
      [...chunkOk(keep.slice(0, 49)), ...chunkOk(keep.slice(49, 97)), ...chunkOk(keep.slice(97)), { data: [] }],
      { stillMatching: async (ids) => new Set(ids.filter((id) => !left.has(id))) },
    );
    expect(result.skippedIds).toEqual(left);
    const all = [...result.deletedIds, ...result.failures.map((f) => f.id), ...(result.skippedIds ?? [])];
    expect(all).toHaveLength(120);
    expect(new Set(all)).toEqual(new Set(ps.map((p) => p.id)));
  });
});

describe("deletePhotos: no options (§7d)", () => {
  it("returns no skippedIds key, as before", async () => {
    const ps = many(2);
    const { result } = await runWith(ps, allOk(ps));
    expect("skippedIds" in result).toBe(false);
    expect(result.deletedIds.size).toBe(2);
  });
  it("an options object with only onProgress adds no skippedIds either", async () => {
    const ps = many(2);
    const { result } = await runWith(ps, allOk(ps), { onProgress: () => {} });
    expect("skippedIds" in result).toBe(false);
  });
});
