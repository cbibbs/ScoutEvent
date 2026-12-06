import { describe, expect, it } from "vitest";
import { createModelDb } from "@/test/modelSupabase";
import {
  fetchMembershipIds,
  fetchSlideshowAll,
  fetchSlideshowRows,
  MAX_ROWS_CHUNKS,
  MEMBERSHIP_PAGE,
  missingIds,
  ROWS_BY_ID_CHUNK,
} from "./membership";

// Feature 014 design §10a: membership.ts against the model database with a row
// cap, as the provider cuts a list.

const EVENT = "event-1";
const pid = (n: number) => `p${String(n).padStart(5, "0")}`;
const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: pid(n),
  event_id: EVENT,
  status: "approved",
  in_slideshow: true,
  created_at: "2026-12-01T10:00:00.000Z",
  ...over,
});
const members = (count: number) => Array.from({ length: count }, (_, i) => row(i));

type Call = [string, unknown[]];
type Result = { data: unknown; error: unknown; count: number | null };

/** The model, recording each photos query's calls; `rewrite` can alter an answer. */
function spy(
  model: ReturnType<typeof createModelDb>,
  rewrite: (r: Result, queryNo: number) => Result = (r) => r,
) {
  const queries: Call[][] = [];
  const db = {
    from(name: string) {
      const calls: Call[] = [];
      const no = queries.length;
      queries.push(calls);
      const target = model.db.from(name) as unknown as Record<string, (...a: unknown[]) => unknown>;
      const proxy: unknown = new Proxy(target, {
        get(t, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
              (t.then as (a: unknown, b: unknown) => Promise<unknown>)((r: Result) => {
                try {
                  return ok(rewrite(r, no));
                } catch (e) {
                  return bad ? bad(e) : undefined; // an awaiting caller sees a rejection
                }
              }, bad);
          }
          return (...args: unknown[]) => {
            calls.push([prop, args]);
            const out = t[prop](...args);
            return out === target ? proxy : out;
          };
        },
      });
      return proxy;
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { db: db as any, queries };
}
const callsOf = (q: Call[], m: string) => q.filter(([n]) => n === m).map(([, a]) => a);

describe("fetchMembershipIds (§2b)", () => {
  it("1,050 members under a cap of 1,000 come back complete in two reads, the second after the 1,000th id", async () => {
    const model = createModelDb(members(1050), { rowCap: 1000 });
    const { db, queries } = spy(model);
    const r = await fetchMembershipIds(db, EVENT);
    expect(r).toEqual({ ok: true, ids: members(1050).map((m) => m.id) });
    expect(queries).toHaveLength(2);
    expect(callsOf(queries[0], "gt")).toEqual([]);
    expect(callsOf(queries[1], "gt")).toEqual([["id", pid(999)]]);
  });

  it("under a cap of 300 they come back complete in four reads", async () => {
    const { db, queries } = spy(createModelDb(members(1050), { rowCap: 300 }));
    const r = await fetchMembershipIds(db, EVENT);
    expect(r.ok && r.ids).toHaveLength(1050);
    expect(queries).toHaveLength(4);
  });

  it("is one read up to the page size, with the three filters, a count, the order and the limit", async () => {
    const { db, queries } = spy(createModelDb(members(7)));
    const r = await fetchMembershipIds(db, EVENT);
    expect(r).toEqual({ ok: true, ids: members(7).map((m) => m.id) });
    expect(queries).toHaveLength(1);
    const q = queries[0];
    expect(callsOf(q, "select")).toEqual([["id", { count: "exact" }]]);
    expect(callsOf(q, "eq")).toEqual(
      expect.arrayContaining([["event_id", EVENT], ["status", "approved"], ["in_slideshow", true]]),
    );
    expect(callsOf(q, "order")).toEqual([["id"]]);
    expect(callsOf(q, "limit")).toEqual([[MEMBERSHIP_PAGE]]);
  });

  it("exactly one full page is one read: the count says nothing is left", async () => {
    const { db, queries } = spy(createModelDb(members(1000), { rowCap: 1000 }));
    const r = await fetchMembershipIds(db, EVENT);
    expect(r.ok && r.ids).toHaveLength(1000);
    expect(queries).toHaveLength(1);
  });

  it("only this event's photos, only approved and in the slideshow", async () => {
    const model = createModelDb([
      row(1),
      row(2, { event_id: "other" }),
      row(3, { status: "pending" }),
      row(4, { status: "rejected" }),
      row(5, { in_slideshow: false }),
      row(6),
    ]);
    const r = await fetchMembershipIds(spy(model).db, EVENT);
    expect(r).toEqual({ ok: true, ids: [pid(1), pid(6)] });
  });

  it("an empty slideshow is one read and no ids", async () => {
    const { db, queries } = spy(createModelDb([]));
    expect(await fetchMembershipIds(db, EVENT)).toEqual({ ok: true, ids: [] });
    expect(queries).toHaveLength(1);
  });

  it("a page whose count is missing fails the read", async () => {
    const { db } = spy(createModelDb(members(5)), (r) => ({ ...r, count: null }));
    expect(await fetchMembershipIds(db, EVENT)).toEqual({ ok: false });
  });

  it("a later page whose count is missing fails the whole read", async () => {
    const { db } = spy(createModelDb(members(700), { rowCap: 300 }), (r, n) =>
      n === 1 ? { ...r, count: null } : r,
    );
    expect(await fetchMembershipIds(db, EVENT)).toEqual({ ok: false });
  });

  // T5.2a item 4: §2b's stop rule to the letter.
  it("a count that is not a finite number fails the read (NaN from Content-Range …/*)", async () => {
    for (const bad of [NaN, Infinity, "5" as unknown as number]) {
      const { db, queries } = spy(createModelDb(members(5)), (r) => ({ ...r, count: bad }));
      expect(await fetchMembershipIds(db, EVENT)).toEqual({ ok: false });
      // Failed on the first page, not one page later by the empty-page rule.
      expect(queries, `${String(bad)}: one request`).toHaveLength(1);
      const all = spy(createModelDb(members(5)), (r) => ({ ...r, count: bad }));
      expect(await fetchSlideshowAll(all.db, EVENT)).toEqual({ ok: false });
      expect(all.queries, `${String(bad)}: one request (slideshow)`).toHaveLength(1);
    }
  });

  it("without the finite check a NaN count would disable the page bound: a stub that never empties is stopped at one request", async () => {
    for (const fetchIt of [fetchMembershipIds, fetchSlideshowAll] as const) {
      let calls = 0;
      let next = 0;
      const stub = {
        from() {
          calls++;
          const data = calls > 60 ? [] : [{ id: pid(next++) }, { id: pid(next++) }];
          const b: Record<string, unknown> = {};
          for (const m of ["select", "eq", "gt", "order", "limit", "abortSignal"]) b[m] = () => b;
          b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null, count: NaN }).then(ok);
          return b;
        },
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(await fetchIt(stub as any, EVENT)).toEqual({ ok: false });
      expect(calls).toBe(1);
    }
  });

  it("an empty page while the count says some are left fails the read", async () => {
    const { db } = spy(createModelDb(members(700), { rowCap: 300 }), (r, n) =>
      n === 1 ? { ...r, data: [] } : r,
    );
    expect(await fetchMembershipIds(db, EVENT)).toEqual({ ok: false });
    const all = spy(createModelDb(members(700), { rowCap: 300 }), (r, n) => (n === 1 ? { ...r, data: [] } : r));
    expect(await fetchSlideshowAll(all.db, EVENT)).toEqual({ ok: false });
  });

  it("a page whose last id does not advance fails the read", async () => {
    // Page 2 repeats page 1: its last id is the previous page's, so the walk would loop.
    for (const fetchIt of [fetchMembershipIds, fetchSlideshowAll] as const) {
      let first: unknown = null;
      const { db } = spy(createModelDb(members(700), { rowCap: 300 }), (r, n) => {
        if (n === 0) first = r.data;
        return n === 1 ? { ...r, data: first } : r;
      });
      expect(await fetchIt(db, EVENT)).toEqual({ ok: false });
    }
  });

  it("the walk runs at most ceil(count / page) + 1 pages, however the pages answer", async () => {
    // Every page: 2 fresh, advancing ids, with a count that never shrinks (a count of 5).
    for (const fetchIt of [fetchMembershipIds, fetchSlideshowAll] as const) {
      let calls = 0;
      let next = 0;
      const stub = {
        from() {
          calls++;
          // (Past 20 pages the stub ends the walk, so a walk with no bound fails an
          // assertion instead of running for ever.)
          const data = calls > 20 ? [] : [{ id: pid(next++) }, { id: pid(next++) }];
          const b: Record<string, unknown> = {};
          for (const m of ["select", "eq", "gt", "order", "limit", "abortSignal"]) b[m] = () => b;
          b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null, count: calls > 20 ? 0 : 5 }).then(ok);
          return b;
        },
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(await fetchIt(stub as any, EVENT)).toEqual({ ok: false });
      expect(calls).toBe(Math.ceil(5 / 2) + 1);
    }
  });

  it("a read error fails the read", async () => {
    const model = createModelDb(members(5), { failReads: true });
    expect(await fetchMembershipIds(spy(model).db, EVENT)).toEqual({ ok: false });
  });

  it("a read that throws (an aborted request) fails the read", async () => {
    const { db } = spy(createModelDb(members(5)), () => {
      throw new Error("aborted");
    });
    expect(await fetchMembershipIds(db, EVENT)).toEqual({ ok: false });
  });

  it("passes the signal to every request", async () => {
    const signal = new AbortController().signal;
    const { db, queries } = spy(createModelDb(members(700), { rowCap: 300 }));
    await fetchMembershipIds(db, EVENT, signal);
    expect(queries).toHaveLength(3);
    for (const q of queries) expect(callsOf(q, "abortSignal")).toEqual([[signal]]);
  });
});

describe("fetchSlideshowAll (§3)", () => {
  it("pages the same way, with full rows", async () => {
    const { db, queries } = spy(createModelDb(members(1050), { rowCap: 1000 }));
    const r = await fetchSlideshowAll(db, EVENT);
    expect(r.ok && r.rows.map((p) => p.id)).toEqual(members(1050).map((m) => m.id));
    expect(queries).toHaveLength(2);
    expect(callsOf(queries[0], "select")).toEqual([["*", { count: "exact" }]]);
    expect(callsOf(queries[1], "gt")).toEqual([["id", pid(999)]]);
  });

  it("only this event's approved, in-slideshow photos, in playing order's id key", async () => {
    const model = createModelDb([row(2), row(1, { status: "pending" }), row(3, { event_id: "x" }), row(4)]);
    const r = await fetchSlideshowAll(spy(model).db, EVENT);
    expect(r.ok && r.rows.map((p) => p.id)).toEqual([pid(2), pid(4)]);
  });

  it("a missing count fails the read; the signal is on every request", async () => {
    const bad = spy(createModelDb(members(3)), (r) => ({ ...r, count: null }));
    expect(await fetchSlideshowAll(bad.db, EVENT)).toEqual({ ok: false });
    const signal = new AbortController().signal;
    const good = spy(createModelDb(members(700), { rowCap: 300 }));
    await fetchSlideshowAll(good.db, EVENT, signal);
    for (const q of good.queries) expect(callsOf(q, "abortSignal")).toEqual([[signal]]);
  });
});

describe("fetchSlideshowRows (§2c)", () => {
  it("makes no request when nothing is missing", async () => {
    const { db, queries } = spy(createModelDb(members(3)));
    expect(await fetchSlideshowRows(db, EVENT, [])).toEqual({ ok: true, rows: [] });
    expect(queries).toHaveLength(0);
  });

  // Amended 2026-12-05 (T5.2a item 2, design §2d's box): at most 2 chunks a refresh, in
  // parallel; the rest join at later refreshes. This replaces "120 ids as 50, 50 and 20".
  it("reads 120 ids as the first two chunks of 50 only", async () => {
    const { db, queries } = spy(createModelDb(members(120)));
    const r = await fetchSlideshowRows(db, EVENT, members(120).map((m) => m.id));
    expect(r.ok && r.rows.map((p) => p.id)).toEqual(members(100).map((m) => m.id));
    expect(queries.map((q) => (callsOf(q, "in")[0][1] as string[]).length)).toEqual([
      ROWS_BY_ID_CHUNK,
      ROWS_BY_ID_CHUNK,
    ]);
  });

  it("300 missing ids make 2 requests, not 6, and both are sent before either answers", () => {
    const { db, queries } = spy(createModelDb(members(300)));
    void fetchSlideshowRows(db, EVENT, members(300).map((m) => m.id));
    expect(queries).toHaveLength(MAX_ROWS_CHUNKS); // synchronously: in parallel, not one after another
    expect(MAX_ROWS_CHUNKS).toBe(2);
  });

  it("a failed chunk among the two fails the read", async () => {
    const { db } = spy(createModelDb(members(300)), (r, n) => (n === 1 ? { ...r, data: null, error: { message: "x" } } : r));
    expect(await fetchSlideshowRows(db, EVENT, members(300).map((m) => m.id))).toEqual({ ok: false });
  });

  it("returns only rows still approved and in the slideshow, this event's, with all three filters on every read", async () => {
    const model = createModelDb([
      row(1),
      row(2, { status: "rejected" }),
      row(3, { in_slideshow: false }),
      row(4, { event_id: "other" }),
    ]);
    const { db, queries } = spy(model);
    const r = await fetchSlideshowRows(db, EVENT, [pid(1), pid(2), pid(3), pid(4), "gone"]);
    expect(r.ok && r.rows.map((p) => p.id)).toEqual([pid(1)]);
    expect(callsOf(queries[0], "select")).toEqual([["*"]]);
    expect(callsOf(queries[0], "eq")).toEqual(
      expect.arrayContaining([["event_id", EVENT], ["status", "approved"], ["in_slideshow", true]]),
    );
  });

  it("a failed chunk fails the read; the signal is on every request", async () => {
    const signal = new AbortController().signal;
    const ok = spy(createModelDb(members(120)));
    await fetchSlideshowRows(ok.db, EVENT, members(120).map((m) => m.id), signal);
    for (const q of ok.queries) expect(callsOf(q, "abortSignal")).toEqual([[signal]]);
    const bad = spy(createModelDb(members(120), { failReads: true }));
    expect(await fetchSlideshowRows(bad.db, EVENT, [pid(1)])).toEqual({ ok: false });
  });
});

describe("missingIds", () => {
  it("lists the ids not held, in the order listed", () => {
    expect(missingIds(new Set(["a", "c"]), ["d", "a", "b", "c", "e"])).toEqual(["d", "b", "e"]);
  });
  it("is empty when everything is held, and lists everything when nothing is", () => {
    expect(missingIds(new Set(["a"]), ["a"])).toEqual([]);
    expect(missingIds(new Set(), ["x", "y"])).toEqual(["x", "y"]);
  });
  it("lists a repeated id once", () => {
    expect(missingIds(new Set(), ["x", "y", "x"])).toEqual(["x", "y"]);
  });
});
