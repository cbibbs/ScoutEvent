import { lookup } from "node:dns/promises";
import { test, expect, FIXTURE_SUPABASE_HOST } from "./net";
import { reviewScenario } from "../../src/test/layoutFixtures";

// Feature 010 T1.2: the network fake answers the queries the components make,
// and the guard (lock 3) and the .invalid host (lock 2) refuse everything else.

const API = `http://${FIXTURE_SUPABASE_HOST}/rest/v1/photos`;
const HEADERS = { apikey: "fixture-anon-key-not-a-real-key" };

async function call(
  page: import("@playwright/test").Page,
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
) {
  return page.evaluate(
    async ({ url, init }) => {
      try {
        const r = await fetch(url, init);
        return {
          ok: true as const,
          status: r.status,
          range: r.headers.get("content-range"),
          text: await r.text(),
        };
      } catch (e) {
        return { ok: false as const, error: String(e) };
      }
    },
    { url, init },
  );
}

test.describe("network fake", () => {
  test.beforeEach(async ({ page, net }) => {
    const s = reviewScenario("deciding");
    net.scenario = { db: s.db };
    await page.goto("/fixtures/smoke");
  });

  test("answers a keyset page query, a count query and a guarded PATCH", async ({ page, net }) => {
    const E = "00000000-0000-4000-8000-0000000000e1";
    const after = reviewScenario("deciding").db[2];
    const q = new URLSearchParams();
    q.set("select", "*");
    q.set("event_id", `eq.${E}`);
    q.set("status", "eq.pending");
    q.append("or", `(created_at.gt.${after.created_at},and(created_at.eq.${after.created_at},id.gt.${after.id}))`);
    q.set("order", "created_at.asc,id.asc");
    q.set("limit", "3");
    const page1 = await call(page, `${API}?${q}`, { headers: HEADERS });
    expect(page1.ok && page1.status).toBe(200);
    if (!page1.ok) return;
    expect(JSON.parse(page1.text).map((p: { id: string }) => p.id)).toEqual(["p00003", "p00004", "p00005"]);

    const horizon = reviewScenario("deciding").db[1099];
    const c = new URLSearchParams();
    c.set("select", "id");
    c.set("event_id", `eq.${E}`);
    c.set("status", "eq.pending");
    c.append("or", `(created_at.lt.${horizon.created_at},and(created_at.eq.${horizon.created_at},id.lte.${horizon.id}))`);
    const count = await call(page, `${API}?${c}`, {
      method: "HEAD",
      headers: { ...HEADERS, prefer: "count=exact" },
    });
    expect(count.ok && count.range?.split("/")[1]).toBe("1100");

    // Refused: the expected-status precondition does not match.
    const refused = await call(page, `${API}?id=eq.p00000&status=eq.approved`, {
      method: "PATCH",
      headers: { ...HEADERS, "content-type": "application/json", prefer: "return=representation" },
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(refused.ok && JSON.parse(refused.text)).toEqual([]);
    expect(net.scenario.db[0].status).toBe("pending");

    const applied = await call(page, `${API}?id=eq.p00000&status=eq.pending`, {
      method: "PATCH",
      headers: { ...HEADERS, "content-type": "application/json", prefer: "return=representation" },
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(applied.ok && JSON.parse(applied.text)).toHaveLength(1);
    expect(net.scenario.db[0].status).toBe("rejected");
    expect(net.patches()).toHaveLength(2);
  });

  // Feature 013 T2.1-T2.3 (design §9b): the fake evaluates the Library's filters,
  // answers a counted update, and locks a photos update to an event or an id.
  const E = "00000000-0000-4000-8000-0000000000e1";
  const JSON_HEADERS = { ...HEADERS, "content-type": "application/json" };
  const count = async (page: import("@playwright/test").Page, params: URLSearchParams) => {
    const r = await call(page, `${API}?${params}`, {
      method: "HEAD",
      headers: { ...HEADERS, prefer: "count=exact" },
    });
    return r.ok ? Number(r.range?.split("/")[1]) : NaN;
  };

  test("a photos update with neither an id nor an event_id filter is refused with 400 (T2.2)", async ({ page, net }) => {
    const r = await call(page, `${API}?status=eq.pending`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(r.ok && r.status).toBe(400);
    expect(net.scenario.db.every((p) => p.status === "pending")).toBe(true);
    // Not even a filter on other columns, or on event_id by another operator, lets it through.
    const r2 = await call(page, `${API}?event_id=neq.${E}`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(r2.ok && r2.status).toBe(400);
    expect(net.scenario.db.every((p) => p.status === "pending")).toBe(true);
  });

  test("a photos update that names its event applies, and answers a count (T2.1)", async ({ page, net }) => {
    // Photos n = 10..19 are one minute apart; the day filter is gte/lt on created_at.
    const from = net.scenario.db[10].created_at;
    const to = net.scenario.db[20].created_at;
    const q = new URLSearchParams();
    q.set("event_id", `eq.${E}`);
    q.set("status", "eq.pending");
    q.append("created_at", `gte.${from}`);
    q.append("created_at", `lt.${to}`);
    const r = await call(page, `${API}?${q}`, {
      method: "PATCH",
      headers: { ...JSON_HEADERS, prefer: "count=exact" },
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(r.ok && r.status).toBe(204);
    expect(r.ok && r.range).toBe("*/10");
    expect(net.scenario.db.filter((p) => p.status === "rejected").map((p) => p.id)).toEqual(
      net.scenario.db.slice(10, 20).map((p) => p.id),
    );
    // Applied again, the precondition now matches nothing: a count of zero.
    const again = await call(page, `${API}?${q}`, {
      method: "PATCH",
      headers: { ...JSON_HEADERS, prefer: "count=exact" },
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(again.ok && again.range).toBe("*/0");
  });

  test("a photos update without Prefer: count answers no range", async ({ page }) => {
    const r = await call(page, `${API}?event_id=eq.${E}&id=eq.p00001`, {
      method: "PATCH",
      headers: JSON_HEADERS,
      body: JSON.stringify({ status: "rejected" }),
    });
    expect(r.ok && r.status).toBe(204);
    expect(r.ok && r.range).toBeNull();
  });

  test("ilike is case-insensitive, and a backslash makes % and _ literal (T2.1)", async ({ page }) => {
    const ilike = (pattern: string) => {
      const q = new URLSearchParams();
      q.set("event_id", `eq.${E}`);
      q.set("uploader_name", `ilike.${pattern}`);
      return count(page, q);
    };
    expect(await ilike("guest 10%")).toBe(111); // 10, 100-109, 1000-1099
    expect(await ilike("Guest 1_")).toBe(10); // 10-19
    expect(await ilike("Guest 10\\%")).toBe(0);
    expect(await ilike("Guest 1\\_")).toBe(0);
  });

  test("created_at gte and lt are evaluated at top level (T2.1)", async ({ page, net }) => {
    const q = new URLSearchParams();
    q.set("event_id", `eq.${E}`);
    q.append("created_at", `gte.${net.scenario.db[100].created_at}`);
    q.append("created_at", `lt.${net.scenario.db[110].created_at}`);
    expect(await count(page, q)).toBe(10);
  });

  test("holdImages and failImages can name the images they affect (T2.3)", async ({ page, net }) => {
    const base = `http://${FIXTURE_SUPABASE_HOST}/storage/v1/object/public/photos/${E}`;
    const asked = (name: string) =>
      page.evaluate(
        async (url) => {
          const race = await Promise.race([
            fetch(url).then((r) => r.status),
            new Promise<string>((res) => setTimeout(() => res("held"), 400)),
          ]);
          return race;
        },
        `${base}/${name}`,
      );
    const release = net.holdImages(/landscape-1\.svg$/);
    net.failImages(true, /portrait-3\.svg$/);
    expect(await asked("landscape-1.svg")).toBe("held");
    expect(await asked("wide-2.svg")).toBe(200);
    expect(await asked("portrait-3.svg")).toBe(404);
    release();
    net.failImages(false);
    expect(await asked("portrait-3.svg")).toBe(200);
    // Both calls with no pattern behave as before.
    const releaseAll = net.holdImages();
    expect(await asked("wide-2.svg")).toBe("held");
    releaseAll();
    net.failImages();
    expect(await asked("wide-2.svg")).toBe(404);
  });

  // Feature 013 T6.3 (design §7h): the fake's routes for deleting all matching.
  const REST = `http://${FIXTURE_SUPABASE_HOST}/rest/v1`;
  const STORAGE = `http://${FIXTURE_SUPABASE_HOST}/storage/v1/object`;
  const json = { ...HEADERS, "content-type": "application/json" };
  const removeFrom = (page: import("@playwright/test").Page, bucket: string, prefixes: string[]) =>
    call(page, `${STORAGE}/${bucket}`, { method: "DELETE", headers: json, body: JSON.stringify({ prefixes }) });
  const names = (r: Awaited<ReturnType<typeof call>>) =>
    r.ok ? (JSON.parse(r.text) as { name: string }[]).map((o) => o.name) : null;
  const deleteByIds = (page: import("@playwright/test").Page, ids: string) =>
    call(page, `${REST}/photos?id=in.(${ids})&select=id`, {
      method: "DELETE",
      headers: { ...json, prefer: "return=representation" },
    });

  test("the delete lock: a photos DELETE with no id filter is 400 and removes nothing", async ({ page, net }) => {
    const before = net.scenario.db.length;
    const noId = await call(page, `${REST}/photos?event_id=eq.00000000-0000-4000-8000-0000000000e1`, {
      method: "DELETE",
      headers: { ...json, prefer: "return=representation" },
    });
    expect(noId.ok && noId.status).toBe(400);
    const bare = await call(page, `${REST}/photos`, { method: "DELETE", headers: json });
    expect(bare.ok && bare.status).toBe(400);
    expect(net.scenario.db).toHaveLength(before);
  });

  test("a photos DELETE by ids removes those rows and answers their ids", async ({ page, net }) => {
    const before = net.scenario.db.length;
    const r = await deleteByIds(page, "p00001,p00002,nope");
    expect(r.ok && r.status).toBe(200);
    if (!r.ok) return;
    expect(JSON.parse(r.text)).toEqual([{ id: "p00001" }, { id: "p00002" }]);
    expect(net.scenario.db).toHaveLength(before - 2);
    expect(net.scenario.db.some((p) => p.id === "p00001")).toBe(false);
  });

  test("holdPhotoDeletes holds the next DELETE only, and can be armed again", async ({ page, net }) => {
    const asked = (ids: string) =>
      page.evaluate(
        async ({ url, headers }) =>
          Promise.race([
            fetch(url, { method: "DELETE", headers }).then((r) => r.status),
            new Promise<string>((res) => setTimeout(() => res("held"), 400)),
          ]),
        { url: `${REST}/photos?id=in.(${ids})&select=id`, headers: { ...json, prefer: "return=representation" } },
      );
    const release = net.holdPhotoDeletes();
    expect(await asked("p00001")).toBe("held");
    expect(await asked("p00002")).toBe(200); // the hold was one-shot
    release();
    const again = net.holdPhotoDeletes();
    expect(await asked("p00003")).toBe("held");
    again();
  });

  test("Storage remove answers the names still present and marks them removed; originals follow scenario.originals", async ({ page, net }) => {
    net.scenario.originals = [{ photo_id: "p00001", original_path: "ev/orig-1" }];
    const reservation = await call(page, `${REST}/photo_originals?select=photo_id,original_path&photo_id=in.(p00001,p00002)`, {
      headers: HEADERS,
    });
    expect(reservation.ok && JSON.parse(reservation.text)).toEqual([{ photo_id: "p00001", original_path: "ev/orig-1" }]);
    expect(names(await removeFrom(page, "photos", ["ev/a.svg", "ev/b.svg"]))).toEqual(["ev/a.svg", "ev/b.svg"]);
    expect(names(await removeFrom(page, "photos", ["ev/a.svg", "ev/c.svg"]))).toEqual(["ev/c.svg"]); // a is gone
    expect(names(await removeFrom(page, "originals", ["ev/orig-1", "ev/not-reserved"]))).toEqual(["ev/orig-1"]);
    expect(names(await removeFrom(page, "originals", ["ev/orig-1"]))).toEqual([]);
    const bodies = net.requests.filter((q) => q.method === "DELETE" && q.path.includes("/storage/")).map((q) => q.body);
    expect(bodies[0]).toEqual({ prefixes: ["ev/a.svg", "ev/b.svg"] });
  });

  test("with no originals in the scenario the reservation read is empty", async ({ page }) => {
    const r = await call(page, `${REST}/photo_originals?select=photo_id,original_path&photo_id=in.(p00001)`, { headers: HEADERS });
    expect(r.ok && JSON.parse(r.text)).toEqual([]);
  });

  test("failStorageRemove answers a Storage remove with 500, and failStorageRemove(false) ends it", async ({ page, net }) => {
    net.failStorageRemove();
    const r = await removeFrom(page, "photos", ["ev/a.svg"]);
    expect(r.ok && r.status).toBe(500);
    net.failStorageRemove(false);
    expect(names(await removeFrom(page, "photos", ["ev/a.svg"]))).toEqual(["ev/a.svg"]);
  });

  test("the orphan sweep answers an empty list", async ({ page }) => {
    const r = await call(page, `${REST}/rpc/orphan_originals`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ p_event_id: "00000000-0000-4000-8000-0000000000e1" }),
    });
    expect(r.ok && r.status).toBe(200);
    expect(r.ok && JSON.parse(r.text)).toEqual([]);
  });

  // T5.6a item 5: the events update is checked for its id filter, like the
  // photos update is.
  test("an events update with no id filter is refused with 400", async ({ page, net }) => {
    net.scenario = { db: [], event: { id: "e1", name: "Before" } };
    const r = await call(page, `http://${FIXTURE_SUPABASE_HOST}/rest/v1/events`, {
      method: "PATCH",
      headers: { ...HEADERS, "content-type": "application/json" },
      body: JSON.stringify({ name: "After" }),
    });
    expect(r.ok && r.status).toBe(400);
    expect(net.scenario.event?.name).toBe("Before");
  });

  test("an events update for another id changes nothing; for the event's id it applies", async ({ page, net }) => {
    net.scenario = { db: [], event: { id: "e1", name: "Before" } };
    const patch = (id: string) =>
      call(page, `http://${FIXTURE_SUPABASE_HOST}/rest/v1/events?id=eq.${id}`, {
        method: "PATCH",
        headers: { ...HEADERS, "content-type": "application/json" },
        body: JSON.stringify({ name: "After" }),
      });
    const wrong = await patch("other");
    expect(wrong.ok && wrong.status).toBe(204);
    expect(net.scenario.event?.name).toBe("Before");
    const right = await patch("e1");
    expect(right.ok && right.status).toBe(204);
    expect(net.scenario.event?.name).toBe("After");
  });

  // Lock 3, proven with a deliberate request that fails.
  test("lock 3: a request to any other host is aborted and recorded as a failure", async ({ page, net }) => {
    const r = await call(page, "https://example.com/");
    expect(r.ok).toBe(false);
    const v = net.expectViolations();
    expect(v).toHaveLength(1);
    expect(v[0]).toContain("host other than the fixture server");
    expect(v[0]).toContain("https://example.com/");
  });

  // Lock 2, proven the same way: the fixture host answers only what the fake
  // knows; an unknown query gets 501 and fails the test.
  test("lock 2: an unrecognised request to the fixture host gets 501 and is recorded", async ({ page, net }) => {
    const r = await call(page, `http://${FIXTURE_SUPABASE_HOST}/rest/v1/profiles?select=*`, { headers: HEADERS });
    expect(r.ok && r.status).toBe(501);
    const v = net.expectViolations();
    expect(v).toHaveLength(1);
    expect(v[0]).toContain("does not recognise");
  });

  test("lock 2: the fixture host is .invalid and never resolves", async () => {
    expect(FIXTURE_SUPABASE_HOST.endsWith(".invalid")).toBe(true);
    await expect(lookup(FIXTURE_SUPABASE_HOST)).rejects.toThrow();
  });

  test("lock 3: a websocket to any other host is refused", async ({ page, net }) => {
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const ws = new WebSocket("wss://example.com/socket");
          ws.onclose = () => resolve();
          ws.onerror = () => resolve();
        }),
    );
    const v = net.expectViolations();
    expect(v.join()).toContain("websocket to wss://example.com/socket");
  });
});

// The guard really fails a test: this one makes the forbidden request and does
// NOT declare it expected, so Playwright must report it as failing (test.fail
// turns that failure into a pass).
test.describe("the guard fails a test that makes a forbidden request", () => {
  test.fail();
  test("request to another host, not declared", async ({ page }) => {
    await page.goto("/fixtures/smoke");
    await call(page, "https://example.com/");
  });
  test("unrecognised fixture-host query, not declared", async ({ page }) => {
    await page.goto("/fixtures/smoke");
    await call(page, `http://${FIXTURE_SUPABASE_HOST}/rest/v1/unknown`);
  });
});
