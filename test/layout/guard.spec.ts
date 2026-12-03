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
