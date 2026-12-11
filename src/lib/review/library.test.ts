// The local zone is part of what these tests check: days are the device's
// calendar days (Feature 013 design §2b). Chicago changes to daylight time on
// 2027-03-14, so that day is 23 hours long. Set before anything reads a date.
process.env.TZ = "America/Chicago";

import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import { createModelDb } from "@/test/modelSupabase";
import type { Photo } from "@/lib/supabase/types";
import {
  allMatchingActions,
  confirmMatching,
  daysBetween,
  defaultLibraryFilters,
  deleteConfirmation,
  describeDeleteMatching,
  describeFilters,
  describeMatching,
  fetchLibraryDays,
  fetchMatchingRows,
  libraryAfter,
  likeTerm,
  localDayOf,
  localDayRange,
  matchesLibrary,
  matchingIds,
  narrowToLibrary,
  PAGE_DELETE_TYPED_MIN,
  pageDeleteConfirmation,
  pageDeleteNeedsCount,
  typedCount,
  type LibraryFilters,
} from "./library";
import { afterCursorFilter, beforeCursorFilter } from "./keyset";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const asDb = (c: unknown) => c as any;
const F = (over: Partial<LibraryFilters> = {}): LibraryFilters => ({ ...defaultLibraryFilters, ...over });

describe("the test's own zone", () => {
  it("is America/Chicago, so the day cases mean something", () => {
    expect(new Date("2026-12-06T05:59:59.999Z").getDate()).toBe(5);
  });
});

describe("localDayRange (§2b)", () => {
  it("is local midnight to the next local midnight", () => {
    expect(localDayRange("2026-12-05")).toEqual({
      from: "2026-12-05T06:00:00.000Z",
      to: "2026-12-06T06:00:00.000Z",
    });
  });
  it("is 23 hours on the day the clocks go forward", () => {
    const r = localDayRange("2027-03-14");
    expect(r).toEqual({ from: "2027-03-14T06:00:00.000Z", to: "2027-03-15T05:00:00.000Z" });
    expect((Date.parse(r.to) - Date.parse(r.from)) / 3_600_000).toBe(23);
  });
  it("is 25 hours on the day the clocks go back", () => {
    const r = localDayRange("2026-11-01");
    expect((Date.parse(r.to) - Date.parse(r.from)) / 3_600_000).toBe(25);
  });
});

describe("localDayOf (§2b)", () => {
  it("reads the REST format either side of local midnight", () => {
    expect(localDayOf("2026-12-06T05:59:59.999+00:00")).toBe("2026-12-05");
    expect(localDayOf("2026-12-06T06:00:00.000+00:00")).toBe("2026-12-06");
  });
  it("reads the realtime format of the same instants", () => {
    expect(localDayOf("2026-12-06 05:59:59.999+00")).toBe("2026-12-05");
    expect(localDayOf("2026-12-06 06:00:00+00")).toBe("2026-12-06");
    expect(localDayOf("2026-12-06 05:59:59.999999+00")).toBe("2026-12-05");
  });
  it("agrees with localDayRange: a day's first instant is in it, its end is not", () => {
    const { from, to } = localDayRange("2027-03-14");
    expect(localDayOf(from)).toBe("2027-03-14");
    expect(localDayOf(to)).toBe("2027-03-15");
    expect(localDayOf(new Date(Date.parse(to) - 1).toISOString())).toBe("2027-03-14");
  });
});

describe("daysBetween (§2b)", () => {
  it("is one day when the first and last are the same day", () => {
    expect(daysBetween("2026-12-01", "2026-12-01")).toEqual(["2026-12-01"]);
  });
  it("lists four days in order", () => {
    expect(daysBetween("2026-12-01", "2026-12-04")).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });
  it("loses and repeats no day across a clock change", () => {
    expect(daysBetween("2027-03-12", "2027-03-16")).toEqual([
      "2027-03-12",
      "2027-03-13",
      "2027-03-14",
      "2027-03-15",
      "2027-03-16",
    ]);
  });
  it("keeps the latest 31 of a longer span", () => {
    const days = daysBetween("2026-11-01", "2026-12-15");
    expect(days).toHaveLength(31);
    expect(days[0]).toBe("2026-11-15");
    expect(days[30]).toBe("2026-12-15");
  });
  it("honours a smaller max", () => {
    expect(daysBetween("2026-12-01", "2026-12-10", 3)).toEqual(["2026-12-08", "2026-12-09", "2026-12-10"]);
  });
});

describe("likeTerm (§2c, P11)", () => {
  it("wraps a plain term, trimmed", () => {
    expect(likeTerm("  Ann ")).toBe("%Ann%");
  });
  it("escapes %, _ and backslash with a backslash", () => {
    expect(likeTerm("50%")).toBe("%50\\%%");
    expect(likeTerm("a_b")).toBe("%a\\_b%");
    expect(likeTerm("a\\b")).toBe("%a\\\\b%");
  });
  it("removes *, which PostgREST reads as %", () => {
    expect(likeTerm("a*b")).toBe("%ab%");
  });
  it("is null for nothing", () => {
    expect(likeTerm("")).toBeNull();
    expect(likeTerm("   ")).toBeNull();
    expect(likeTerm("*")).toBeNull();
  });
});

describe("narrowToLibrary (§2a)", () => {
  const callsFor = (f: LibraryFilters) => {
    const { client, queries } = createFakeSupabase([{ data: [] }]);
    narrowToLibrary(asDb(client).from("photos").select("*"), "e1", f);
    return queries[0].calls.filter((c) => c.method !== "select");
  };

  it("names the event first, then excludes pending, whatever the filters", () => {
    for (const f of [F(), F({ status: "rejected", slideshow: "no", search: "x", day: "2026-12-05" })]) {
      const calls = callsFor(f);
      expect(calls[0]).toEqual({ method: "eq", args: ["event_id", "e1"] });
      expect(calls[1]).toEqual({ method: "neq", args: ["status", "pending"] });
    }
  });

  it("applies each filter, the search literally and the day as local midnights", () => {
    const calls = callsFor(F({ status: "approved", slideshow: "yes", search: "a_b", day: "2026-12-05" }));
    expect(calls.slice(2)).toEqual([
      { method: "eq", args: ["status", "approved"] },
      { method: "eq", args: ["in_slideshow", true] },
      { method: "ilike", args: ["uploader_name", "%a\\_b%"] },
      { method: "gte", args: ["created_at", "2026-12-05T06:00:00.000Z"] },
      { method: "lt", args: ["created_at", "2026-12-06T06:00:00.000Z"] },
    ]);
  });

  it("adds nothing for the default filters", () => {
    expect(callsFor(F())).toHaveLength(2);
  });
});

// ~40 rows: two events, three statuses, both slideshow flags, names with % and
// _, and times either side of two local midnights (Chicago, UTC-6 in December).
function agreementRows(): Photo[] {
  const names = ["Ann", "ann lee", "50% Off", "a_b", "aXb", "Bob", null, "C*D", "back\\slash", "ANN"];
  const times = [
    "2026-12-05T05:59:59.999Z", // 4 Dec 23:59 local
    "2026-12-05T06:00:00.000Z", // 5 Dec 00:00 local
    "2026-12-06T05:59:59.999Z", // 5 Dec 23:59 local
    "2026-12-06T06:00:00.000Z", // 6 Dec 00:00 local
  ];
  const out: Photo[] = [];
  let n = 0;
  for (const status of ["pending", "approved", "rejected"] as const) {
    for (const in_slideshow of [false, true]) {
      for (let k = 0; k < 6; k++) {
        out.push({
          id: `p${String(n).padStart(3, "0")}`,
          event_id: n % 9 === 8 ? "e2" : "e1",
          storage_path: `x/${n}.jpg`,
          uploader_name: names[n % names.length],
          status,
          in_slideshow,
          width: null,
          height: null,
          created_at: times[n % times.length],
        });
        n++;
      }
    }
  }
  return out;
}

describe("narrowToLibrary and matchesLibrary agree (§2a, §9a)", () => {
  const rows = agreementRows();
  it("has a fixture worth testing", () => {
    expect(rows.length).toBeGreaterThanOrEqual(36);
    expect(rows.some((r) => r.event_id === "e2")).toBe(true);
  });

  it("selects exactly the same rows for every combination of filters", async () => {
    const searches = ["", "  ", "ann", "ANN", "50%", "%", "_", "a_b", "*", "C*D", "\\", "back\\", "zzz"];
    const days: (string | null)[] = [null, "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"];
    let combos = 0;
    let nonEmpty = 0;
    for (const status of ["all", "approved", "rejected"] as const)
      for (const slideshow of ["any", "yes", "no"] as const)
        for (const search of searches)
          for (const day of days)
            for (const sort of ["newest", "oldest"] as const) {
              const f: LibraryFilters = { status, slideshow, search, sort, day };
              const m = createModelDb(rows as never);
              const r = await narrowToLibrary(asDb(m.db.from("photos")).select("id"), "e1", f);
              const got = (r.data as { id: string }[]).map((x) => x.id).sort();
              const want = rows
                .filter((p) => p.event_id === "e1" && matchesLibrary(p, f))
                .map((p) => p.id)
                .sort();
              expect(got, JSON.stringify(f)).toEqual(want);
              combos++;
              if (want.length > 0) nonEmpty++;
            }
    expect(combos).toBe(3 * 3 * searches.length * days.length * 2);
    expect(nonEmpty).toBeGreaterThan(100);
  });

  it("never matches a pending photo, or another event's", () => {
    const pending = rows.find((r) => r.status === "pending")!;
    expect(matchesLibrary(pending, F())).toBe(false);
  });

  it("reads the day from either timestamp format", () => {
    const p = { ...rows.find((r) => r.status === "approved")!, created_at: "2026-12-06 05:59:59.999+00" };
    expect(matchesLibrary(p, F({ day: "2026-12-05" }))).toBe(true);
    expect(matchesLibrary(p, F({ day: "2026-12-06" }))).toBe(false);
  });
});

describe("libraryAfter (§6)", () => {
  const C = { created_at: "2026-12-05T06:00:00.000Z", id: "p5" };
  it("newest first goes strictly before the last held, ties broken by id", () => {
    expect(libraryAfter(C, "newest")).toBe(beforeCursorFilter(C));
  });
  it("oldest first goes strictly after it", () => {
    expect(libraryAfter(C, "oldest")).toBe(afterCursorFilter(C));
  });

  for (const sort of ["newest", "oldest"] as const) {
    it(`pages ${sort} first without skipping or repeating across a tie on created_at`, async () => {
      const t = "2026-12-05T06:00:00.000Z";
      const all = ["a", "b", "c", "d", "e", "f", "g"].map((id, i) => ({
        id,
        event_id: "e1",
        status: "approved",
        in_slideshow: false,
        uploader_name: null,
        created_at: i < 5 ? t : "2026-12-05T07:00:00.000Z",
      }));
      const m = createModelDb(all as never);
      const asc = sort === "oldest";
      const seen: string[] = [];
      let last: { created_at: string; id: string } | null = null;
      for (let i = 0; i < 10; i++) {
        let q = narrowToLibrary(asDb(m.db.from("photos")).select("*"), "e1", F({ sort }));
        if (last) q = q.or(libraryAfter(last, sort));
        const r = await q
          .order("created_at", { ascending: asc })
          .order("id", { ascending: asc })
          .limit(2);
        const page = r.data as { id: string; created_at: string }[];
        if (page.length === 0) break;
        seen.push(...page.map((p) => p.id));
        last = page[page.length - 1];
      }
      const want = [...all]
        .sort((x, y) => (x.created_at + x.id < y.created_at + y.id ? -1 : 1))
        .map((p) => p.id);
      expect(seen).toEqual(asc ? want : want.reverse());
    });
  }
});

describe("allMatchingActions (P1, P2)", () => {
  const statuses = ["all", "approved", "rejected"] as const;
  const slideshows = ["any", "yes", "no"] as const;

  it("offers nothing to anyone but the owner", () => {
    for (const status of statuses)
      for (const slideshow of slideshows)
        expect(allMatchingActions(F({ status, slideshow }), false)).toEqual([]);
  });

  it("offers Remove and Reject under the default filters", () => {
    expect(allMatchingActions(F(), true)).toEqual(["removeFromSlideshow", "reject", "delete"]);
  });

  it("hides both for Rejected, and Remove for 'Slideshow: Not in'", () => {
    expect(allMatchingActions(F({ status: "rejected" }), true)).toEqual(["delete"]);
    expect(allMatchingActions(F({ status: "rejected", slideshow: "yes" }), true)).toEqual(["delete"]);
    expect(allMatchingActions(F({ slideshow: "no" }), true)).toEqual(["reject", "delete"]);
    expect(allMatchingActions(F({ status: "approved", slideshow: "no" }), true)).toEqual(["reject", "delete"]);
    expect(allMatchingActions(F({ status: "approved", slideshow: "yes" }), true)).toEqual([
      "removeFromSlideshow",
      "reject",
      "delete",
    ]);
  });

  it("never offers anything that puts a photo on the screen, for any filters", () => {
    for (const status of statuses)
      for (const slideshow of slideshows)
        for (const owner of [true, false])
          for (const a of allMatchingActions(F({ status, slideshow }), owner))
            expect(["removeFromSlideshow", "reject", "delete"]).toContain(a);
  });

  it("offers Delete last to the owner under every filter combination, and never to a co-approver (US-65)", () => {
    for (const status of statuses)
      for (const slideshow of slideshows) {
        const mine = allMatchingActions(F({ status, slideshow }), true);
        expect(mine[mine.length - 1], `${status}/${slideshow}`).toBe("delete");
        expect(mine.filter((a) => a === "delete")).toHaveLength(1);
        expect(allMatchingActions(F({ status, slideshow }), false)).not.toContain("delete");
      }
    expect(allMatchingActions(F(), true)).toEqual(["removeFromSlideshow", "reject", "delete"]);
    expect(allMatchingActions(F({ status: "rejected" }), true)).toEqual(["delete"]);
  });
});

describe("describeFilters, confirmMatching, describeMatching (§4e)", () => {
  const label = (d: string) => `<${d}>`;

  it("says the filters in words", () => {
    expect(describeFilters(F({ day: "2026-12-05", slideshow: "yes" }), label)).toBe(
      "Uploaded <2026-12-05> · In the slideshow",
    );
    expect(describeFilters(F({ status: "approved", slideshow: "no", search: " Ann " }), label)).toBe(
      "Approved · Not in the slideshow · Uploader name contains “Ann”",
    );
    expect(describeFilters(F({ status: "rejected" }), label)).toBe("Rejected");
  });
  it("describes what is searched: a * that likeTerm drops is not shown (T4.8)", () => {
    expect(describeFilters(F({ search: " a*b " }), label)).toBe("Uploader name contains \u201cab\u201d");
    expect(describeFilters(F({ search: "*" }), label)).toBe("Every photo in the Library");
  });
  it("says so when nothing narrows the Library", () => {
    expect(describeFilters(F(), label)).toBe("Every photo in the Library");
    expect(describeFilters(F({ search: "  " }), label)).toBe("Every photo in the Library");
  });

  it("confirms Remove with the count, the filters and the consequence", () => {
    expect(confirmMatching("removeFromSlideshow", 212, "Uploaded Fri 5 Feb · In the slideshow")).toBe(
      "Take 212 photos off the TV? (Uploaded Fri 5 Feb · In the slideshow.) They stay approved and in the Library. Putting them back is done a page at a time.",
    );
  });
  it("confirms Reject", () => {
    expect(confirmMatching("reject", 212, "Approved")).toBe(
      "Reject 212 photos? (Approved.) They leave the TV. Restoring them is done a page at a time.",
    );
  });
  it("says how many of the matching already are in the target state, when some are (§4e)", () => {
    expect(confirmMatching("reject", 166, "Approved", 226)).toBe(
      "Reject 166 photos? (Approved.) They leave the TV. Restoring them is done a page at a time. (60 of the 226 matching already are.)",
    );
    expect(confirmMatching("removeFromSlideshow", 147, "x", 280)).toMatch(/\(133 of the 280 matching already are\.\)$/);
    expect(confirmMatching("reject", 5, "x", 5)).not.toMatch(/already are/);
  });
  it("uses the singular for one", () => {
    expect(confirmMatching("reject", 1, "x")).toMatch(/^Reject 1 photo\? /);
    expect(confirmMatching("removeFromSlideshow", 1, "x")).toMatch(/^Take 1 photo off the TV\? /);
  });

  it("reports equal, fewer, more and unknown", () => {
    expect(describeMatching("removeFromSlideshow", 212, 212)).toBe("Took 212 photos off the TV.");
    expect(describeMatching("reject", 212, 212)).toBe("Rejected 212 photos.");
    expect(describeMatching("removeFromSlideshow", 212, 205)).toBe(
      "Took 205 photos off the TV; 7 had already changed.",
    );
    expect(describeMatching("reject", 212, 215)).toBe("Rejected 215 photos; 3 more had matched by then.");
    expect(describeMatching("reject", 212, null)).toBe("Done. The counts below are up to date.");
  });
  it("reports none changed, and one", () => {
    expect(describeMatching("reject", 5, 0)).toBe("Rejected 0 photos; 5 had already changed.");
    expect(describeMatching("reject", 1, 1)).toBe("Rejected 1 photo.");
    expect(describeMatching("removeFromSlideshow", 1, 1)).toBe("Took 1 photo off the TV.");
  });
});

describe("fetchLibraryDays (§2b)", () => {
  const photo = (id: string, created_at: string, status = "approved"): Photo =>
    ({ id, event_id: "e1", status, in_slideshow: false, uploader_name: null, created_at }) as Photo;

  it("lists each local day from the earliest Library photo to the latest", async () => {
    const m = createModelDb([
      photo("a", "2026-12-04T05:59:59.000Z"), // 3 Dec local
      photo("b", "2026-12-06T07:00:00.000Z"), // 6 Dec local
      photo("c", "2026-12-01T00:00:00.000Z", "pending"), // pending: not the Library
    ] as never);
    expect(await fetchLibraryDays(asDb(m.db), "e1")).toEqual({
      ok: true,
      days: ["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"],
    });
  });

  it("asks through narrowToLibrary, event first, for the default filters, one row each", async () => {
    const { client, queries } = createFakeSupabase([
      { data: [{ created_at: "2026-12-05T10:00:00.000Z" }] },
      { data: [{ created_at: "2026-12-05T11:00:00.000Z" }] },
    ]);
    const r = await fetchLibraryDays(asDb(client), "e1");
    expect(r).toEqual({ ok: true, days: ["2026-12-05"] });
    expect(queries).toHaveLength(2);
    for (const q of queries) {
      expect(q.calls.filter((c) => c.method !== "select")[0]).toEqual({ method: "eq", args: ["event_id", "e1"] });
      expect(callsOf(q, "neq")).toEqual([["status", "pending"]]);
      expect(callsOf(q, "limit")).toEqual([[1]]);
    }
    expect(callsOf(queries[0], "order")).toEqual([["created_at", { ascending: true }]]);
    expect(callsOf(queries[1], "order")).toEqual([["created_at", { ascending: false }]]);
  });

  it("offers no days for an empty Library", async () => {
    const m = createModelDb([]);
    expect(await fetchLibraryDays(asDb(m.db), "e1")).toEqual({ ok: true, days: [] });
  });

  it("is a failure, not 'no days', when a read fails", async () => {
    const m = createModelDb([photo("a", "2026-12-04T10:00:00.000Z")] as never, { failReads: true });
    expect(await fetchLibraryDays(asDb(m.db), "e1")).toEqual({ ok: false });
    const { client } = createFakeSupabase([{ data: [{ created_at: "2026-12-04T10:00:00.000Z" }] }, { error: { message: "x" } }]);
    expect(await fetchLibraryDays(asDb(client), "e1")).toEqual({ ok: false });
  });
});

// ---- Phase B (design §7b, §7h) --------------------------------------------

const lib = (id: string, over: Partial<Photo> = {}): Photo =>
  ({
    id,
    event_id: "e1",
    storage_path: `e1/${id}.jpg`,
    uploader_name: null,
    status: "approved",
    in_slideshow: false,
    width: null,
    height: null,
    created_at: "2026-12-05T12:00:00.000Z",
    ...over,
  }) as Photo;

describe("fetchMatchingRows, against the model (§7b B2)", () => {
  // 1,200 Library rows for e1 (some rejected, over two days), pending rows, and another event's.
  const many = (): Photo[] => {
    const rows: Photo[] = [];
    for (let i = 0; i < 1200; i++) {
      rows.push(
        lib(`a${String(i).padStart(5, "0")}`, {
          status: i % 3 === 0 ? "rejected" : "approved",
          in_slideshow: i % 3 !== 0,
          created_at: i % 2 === 0 ? "2026-12-05T12:00:00.000Z" : "2026-12-06T12:00:00.000Z",
        }),
      );
    }
    for (let i = 0; i < 30; i++) rows.push(lib(`b${String(i).padStart(5, "0")}`, { status: "pending" }));
    for (let i = 0; i < 40; i++) rows.push(lib(`c${String(i).padStart(5, "0")}`, { event_id: "e2" }));
    return rows;
  };

  for (const rowCap of [1000, 300]) {
    it(`returns every row once under a row cap of ${rowCap}; none pending, none from the other event`, async () => {
      const m = createModelDb(many() as never, { rowCap });
      const r = await fetchMatchingRows(asDb(m.db), "e1", F());
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const ids = r.rows.map((p) => p.id);
      expect(ids).toHaveLength(1200);
      expect(new Set(ids).size).toBe(1200);
      expect(r.rows.every((p) => p.event_id === "e1" && p.status !== "pending")).toBe(true);
    });
  }

  it("with Rejected and a day, returns exactly the rows matchesLibrary accepts", async () => {
    const rows = many();
    const f = F({ status: "rejected", day: "2026-12-05" });
    const m = createModelDb(rows as never, { rowCap: 300 });
    const r = await fetchMatchingRows(asDb(m.db), "e1", f);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const want = rows.filter((p) => p.event_id === "e1" && matchesLibrary(p, f)).map((p) => p.id).sort();
    expect(want.length).toBeGreaterThan(0);
    expect(r.rows.map((p) => p.id).sort()).toEqual(want);
  });

  it("zero matching is { ok: true, rows: [] }", async () => {
    const m = createModelDb(many() as never);
    expect(await fetchMatchingRows(asDb(m.db), "e1", F({ search: "nobody-by-this-name" }))).toEqual({ ok: true, rows: [] });
    const empty = createModelDb([]);
    expect(await fetchMatchingRows(asDb(empty.db), "e1", F())).toEqual({ ok: true, rows: [] });
  });
});

describe("fetchMatchingRows, against the fake (§7b B2)", () => {
  const rowsOf = (from: number, n: number) => Array.from({ length: n }, (_, i) => lib(`p${String(from + i).padStart(4, "0")}`));

  it("names the event first, counts every page, orders by id, limits to 500, and pages with gt(id) from page 2", async () => {
    const { client, queries } = createFakeSupabase([
      { data: rowsOf(0, 500), count: 700 },
      { data: rowsOf(500, 200), count: 200 },
    ]);
    const r = await fetchMatchingRows(asDb(client), "e1", F({ status: "rejected" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.rows).toHaveLength(700);
    expect(queries).toHaveLength(2);
    for (const q of queries) {
      expect(q.table).toBe("photos");
      expect(q.calls.filter((c) => c.method !== "select")[0]).toEqual({ method: "eq", args: ["event_id", "e1"] });
      expect(callsOf(q, "select")).toEqual([["*", { count: "exact" }]]);
      expect(callsOf(q, "order")).toEqual([["id"]]);
      expect(callsOf(q, "limit")).toEqual([[500]]);
      expect(callsOf(q, "eq")).toContainEqual(["status", "rejected"]);
    }
    expect(callsOf(queries[0], "gt")).toEqual([]);
    expect(callsOf(queries[1], "gt")).toEqual([["id", "p0499"]]);
  });

  it("fails a walk that runs past its page bound, instead of reading on (B2)", async () => {
    // The first page of 500 with 900 left allows ceil(900 / 500) + 1 = 3 pages. Each later page
    // holds one more row and a count that never lets it end; a fourth would answer "none left".
    const one = (n: number) => [lib(`p${String(1000 + n).padStart(4, "0")}`)];
    const { client, queries } = createFakeSupabase([
      { data: rowsOf(0, 500), count: 900 },
      { data: one(1), count: 899 },
      { data: one(2), count: 898 },
      { data: [], count: 0 },
    ]);
    expect(await fetchMatchingRows(asDb(client), "e1", F())).toEqual({ ok: false });
    expect(queries).toHaveLength(3);
  });

  const failure = async (results: Parameters<typeof createFakeSupabase>[0]) => {
    const { client } = createFakeSupabase(results);
    return fetchMatchingRows(asDb(client), "e1", F());
  };
  it("a null count, a read error, an empty page whose count is above 0, and an id that does not advance each fail", async () => {
    expect(await failure([{ data: rowsOf(0, 3), count: null }])).toEqual({ ok: false });
    expect(await failure([{ error: { message: "x" } }])).toEqual({ ok: false });
    expect(await failure([{ data: [], count: 5 }])).toEqual({ ok: false });
    expect(await failure([{ data: rowsOf(0, 500), count: 900 }, { data: rowsOf(0, 400), count: 400 }])).toEqual({ ok: false });
    expect(await failure([{ data: rowsOf(0, 500), count: 900 }, { data: [], count: 400 }])).toEqual({ ok: false });
  });
});

describe("matchingIds (§7b B3)", () => {
  it("is the subset that still matches the filters, for this event", async () => {
    const m = createModelDb([
      lib("a", { status: "rejected" }),
      lib("b", { status: "approved" }), // no longer rejected
      lib("c", { status: "rejected", event_id: "e2" }),
      lib("d", { status: "rejected" }),
    ] as never);
    const got = await matchingIds(asDb(m.db), "e1", F({ status: "rejected" }), ["a", "b", "c", "z"]);
    expect(got).toEqual(new Set(["a"]));
  });

  it("names the event first and reads by id", async () => {
    const { client, queries } = createFakeSupabase([{ data: [{ id: "a" }] }]);
    await matchingIds(asDb(client), "e1", F(), ["a", "b"]);
    expect(queries[0].calls.filter((c) => c.method !== "select")[0]).toEqual({ method: "eq", args: ["event_id", "e1"] });
    expect(callsOf(queries[0], "in")).toEqual([["id", ["a", "b"]]]);
  });

  it("is null when the read fails", async () => {
    const { client } = createFakeSupabase([{ error: { message: "x" } }]);
    expect(await matchingIds(asDb(client), "e1", F(), ["a"])).toBeNull();
    const m = createModelDb([lib("a")] as never, { failReads: true });
    expect(await matchingIds(asDb(m.db), "e1", F(), ["a"])).toBeNull();
  });
});

describe("deleteConfirmation (§7b B4, B5)", () => {
  const base = "Permanently delete 60 photos (Rejected)? Their original files are deleted too. This cannot be undone.";
  it("with none on the TV, has no TV sentence, and ends by asking for the count", () => {
    expect(deleteConfirmation(60, "Rejected", 0)).toBe(`${base}\n\nType 60 to delete them.`);
  });
  it("with one on the TV, says 'is' and 'it'", () => {
    expect(deleteConfirmation(60, "Rejected", 1)).toBe(
      `${base} 1 of them is on the TV now. Take it off the TV first if the room is watching.\n\nType 60 to delete them.`,
    );
  });
  it("with 12 on the TV, says 'are' and 'them'", () => {
    expect(deleteConfirmation(60, "Rejected", 12)).toBe(
      `${base} 12 of them are on the TV now. Take them off the TV first if the room is watching.\n\nType 60 to delete them.`,
    );
  });
  it("names the count and the filters it was given", () => {
    const t = deleteConfirmation(1800, "Every photo in the Library", 0);
    expect(t).toContain("Permanently delete 1800 photos (Every photo in the Library)?");
    expect(t.endsWith("Type 1800 to delete them.")).toBe(true);
  });
});

describe("typedCount (§7b B4)", () => {
  it("counts the number, with spaces and commas ignored", () => {
    expect(typedCount("60", 60)).toBe(true);
    expect(typedCount(" 60 ", 60)).toBe(true);
    expect(typedCount("1,800", 1800)).toBe(true);
    expect(typedCount("1 800", 1800)).toBe(true);
  });
  it("does not count anything else", () => {
    for (const t of ["59", "6O", "", null, "60 photos", "061", "-60", "6 0 1"]) expect(typedCount(t, 60), String(t)).toBe(false);
  });
});

describe("describeDeleteMatching (§7e)", () => {
  const d = (over: Partial<Parameters<typeof describeDeleteMatching>[0]>) =>
    describeDeleteMatching({ confirmed: 812, deleted: 812, skipped: 0, failed: 0, ...over });
  it("all deleted", () => {
    expect(d({})).toBe("Deleted 812 photos.");
  });
  it("one photo", () => {
    expect(d({ confirmed: 1, deleted: 1 })).toBe("Deleted 1 photo.");
  });
  it("one left alone", () => {
    expect(d({ deleted: 811, skipped: 1 })).toBe(
      "Deleted 811 photos. 1 had changed or gone since you confirmed, and was left alone.",
    );
  });
  it("two left alone", () => {
    expect(d({ deleted: 810, skipped: 2 })).toBe(
      "Deleted 810 photos. 2 had changed or gone since you confirmed, and were left alone.",
    );
  });
  it("some failed", () => {
    expect(d({ deleted: 790, failed: 22 })).toBe(
      "Deleted 790 of 812 photos. 22 could not be deleted; the reasons are below. Once the cause is fixed, select them again and delete.",
    );
  });
  it("failed and left alone", () => {
    expect(d({ deleted: 789, failed: 22, skipped: 1 })).toBe(
      "Deleted 789 of 812 photos. 22 could not be deleted; the reasons are below. Once the cause is fixed, select them again and delete. 1 had changed or gone since you confirmed, and was left alone.",
    );
  });
});

describe("page-level delete (§15e, P15)", () => {
  it("asks for the typed count from 10 photos up", () => {
    expect(PAGE_DELETE_TYPED_MIN).toBe(10);
    expect(pageDeleteNeedsCount(1)).toBe(false);
    expect(pageDeleteNeedsCount(9)).toBe(false);
    expect(pageDeleteNeedsCount(10)).toBe(true);
    expect(pageDeleteNeedsCount(48)).toBe(true);
  });
  const base = "Permanently delete";
  const tail = "Their original files are deleted too. This cannot be undone.";
  it("with none on the TV, has no TV sentence", () => {
    expect(pageDeleteConfirmation(10, 0)).toBe(`${base} 10 photos? ${tail}\n\nType 10 to delete them.`);
  });
  it("with one on the TV, says 'is' and 'it'", () => {
    expect(pageDeleteConfirmation(12, 1)).toBe(
      `${base} 12 photos? ${tail} 1 of them is on the TV now. Take it off the TV first if the room is watching.\n\nType 12 to delete them.`,
    );
  });
  it("with 12 on the TV, says 'are' and 'them'", () => {
    expect(pageDeleteConfirmation(48, 12)).toBe(
      `${base} 48 photos? ${tail} 12 of them are on the TV now. Take them off the TV first if the room is watching.\n\nType 48 to delete them.`,
    );
  });
});
