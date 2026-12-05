import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { setVisibility } from "./helpers";
import { slideshowScenario, tvPhoto } from "../../src/test/layoutFixtures";

// Feature 014 T3.1 (design §10c): the slideshow's refresh carries membership by
// id, details only for what is new, pages past the service's 1,000-row cap,
// pauses while the screen is hidden and catches up when it returns. The same
// fixture page and clock discipline as slideshow.spec.ts: the "steady" scenario
// has six photos and a 4 s display time, ticks at 4, 8, ... and the 30 s refresh
// between two of them; the clock is paused after hydration and only `runFor`
// moves it. Realtime is silent, as a signed-out screen's is.

test.beforeEach(() => {
  test.skip(
    !["desktop-1280", "phone-390"].includes(test.info().project.name),
    "the TV and a guest's phone",
  );
});

const guest = (n: number) => `Guest ${n}`;
const sec = (s: number) => s * 1000;
const onScreen = (page: Page) => page.locator("img");
const expectShowing = (page: Page, n: number) =>
  expect(onScreen(page)).toHaveAttribute("alt", guest(n));

async function open(page: Page, net: Net, scenario: "steady" | "empty" | "capped" = "steady") {
  const sc = slideshowScenario(scenario);
  net.scenario = { db: [...sc.db], event: sc.event as unknown as Record<string, unknown> };
  await page.clock.install();
  await page.goto(`/fixtures/slideshow?s=${scenario}`, { waitUntil: "domcontentloaded" });
  // Hydrated: the page's root element carries React's props.
  await page.waitForFunction(() => {
    const el = document.querySelector("div.fixed");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 250);
  await page.waitForTimeout(300); // a request already fired reaches the fake
  expect(photoReads(net), "a photo read has already happened: the clock was paused too late").toHaveLength(0);
}

const photoReads = (net: Net) =>
  net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos");
const params = (r: { query: string }) => new URLSearchParams(r.query);
const idReads = (net: Net) => photoReads(net).filter((r) => params(r).get("select") === "id");
// Reads of every member's full row (the page-load shape), not the by-id reads of new photos.
const fullReads = (net: Net) =>
  photoReads(net).filter((r) => params(r).get("select") === "*" && !params(r).has("id"));
const rowsByIdReads = (net: Net) => photoReads(net).filter((r) => (params(r).get("id") ?? "").startsWith("in."));
const idsNamed = (r: { query: string }) =>
  (params(r).get("id") ?? "").replace(/^in\.\(/, "").replace(/\)$/, "").split(",");
const eventReads = (net: Net) =>
  net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/events");
const countReads = (net: Net) =>
  net.requests.filter((r) => r.path === "/rest/v1/rpc/event_photo_count");

/** Waits until the refresh's event and count reads have been made, then lets the answers render. */
async function refreshLanded(page: Page, net: Net, refreshes: number) {
  await expect.poll(() => countReads(net).length).toBeGreaterThanOrEqual(refreshes);
  await expect.poll(() => eventReads(net).length).toBeGreaterThanOrEqual(refreshes);
  await page.waitForTimeout(300);
}

test("a refresh with nothing changed reads the ids and nothing more", async ({ page, net }) => {
  await open(page, net);
  await page.clock.runFor(sec(31)); // the refresh at 30
  await refreshLanded(page, net, 1);
  expect(idReads(net)).toHaveLength(1);
  expect(fullReads(net)).toHaveLength(0);
  expect(rowsByIdReads(net)).toHaveLength(0);
  expect(photoReads(net)).toHaveLength(1);
  // The count and the event row are still read alongside (the join QR's state).
  expect(eventReads(net)).toHaveLength(1);
  expect(countReads(net)).toHaveLength(1);
  await expectShowing(page, 20); // seven advances so far: the refresh moved nothing
});

test("a photo added: the ids, then one rows read naming it, and it comes up at its place", async ({ page, net }) => {
  await open(page, net);
  await page.clock.runFor(sec(29));
  await expectShowing(page, 20);
  net.scenario.db = [...net.scenario.db, tvPhoto(70)];
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30
  await refreshLanded(page, net, 1);
  expect(idReads(net)).toHaveLength(1);
  expect(rowsByIdReads(net)).toHaveLength(1);
  expect(idsNamed(rowsByIdReads(net)[0])).toEqual([tvPhoto(70).id]);
  expect(fullReads(net)).toHaveLength(0);
  expect(photoReads(net).indexOf(rowsByIdReads(net)[0])).toBeGreaterThan(photoReads(net).indexOf(idReads(net)[0]));
  await expectShowing(page, 20); // nothing on screen moved
  await page.clock.runFor(sec(18)); // t = 49: ticks at 32, 36, 40, 44, 48
  await expectShowing(page, 70);
});

test("the photo on screen taken out: the refresh, by ids alone, cuts to its successor", async ({ page, net }) => {
  await open(page, net);
  await page.clock.runFor(sec(29));
  await expectShowing(page, 20);
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(20).id);
  await page.clock.runFor(sec(2));
  await refreshLanded(page, net, 1);
  expect(fullReads(net)).toHaveLength(0);
  await expectShowing(page, 30);
  await page.clock.runFor(sec(2)); // the tick at 32 is absorbed: a full display time
  await expectShowing(page, 30);
  await page.clock.runFor(sec(4));
  await expectShowing(page, 40);
});

test("1,050 photos, the one on screen sorting after the 1,000th by id: it stays, and the ids come in two reads", async ({
  page,
  net,
}) => {
  await open(page, net, "capped"); // a 100 s display time: the first photo is up at 30 s
  await expectShowing(page, 10);
  await page.clock.runFor(sec(31)); // the refresh at 30
  await refreshLanded(page, net, 1);
  expect(photoReads(net)).toHaveLength(2);
  expect(idReads(net)).toHaveLength(2);
  expect(params(idReads(net)[0]).get("id")).toBeNull();
  expect(params(idReads(net)[1]).get("id") ?? "").toMatch(/^gt\./);
  expect(fullReads(net)).toHaveLength(0);
  expect(rowsByIdReads(net)).toHaveLength(0); // everything was held already
  await expectShowing(page, 10); // by id it sorts after the 1,000th, and it is still the photo on screen
  await page.clock.runFor(sec(70)); // t = 101: the tick at 100 moves on, to the next in playing order
  await expectShowing(page, 20);
});

test("the rows read failing: a removal in the same refresh still cuts, and the new photo comes up after the next refresh", async ({
  page,
  net,
}) => {
  await open(page, net);
  await page.clock.runFor(sec(29));
  await expectShowing(page, 20);
  net.failRowsByIdReads();
  net.scenario.db = [...net.scenario.db.filter((p) => p.id !== tvPhoto(20).id), tvPhoto(70)];
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30
  await refreshLanded(page, net, 1);
  expect(rowsByIdReads(net)).toHaveLength(1);
  await expectShowing(page, 30); // the removal applied

  // Photo 70 is not in the walk for the rest of this pass, until the refresh at 60 adds it.
  for (let i = 0; i < 7; i++) {
    await page.clock.runFor(sec(4)); // t = 35 ... 59
    await expect(onScreen(page)).not.toHaveAttribute("alt", guest(70));
  }
  net.failRowsByIdReads(false);
  await page.clock.runFor(sec(2)); // t = 61: the refresh at 60
  await expect.poll(() => rowsByIdReads(net).length).toBe(2);
  await refreshLanded(page, net, 2);
  let seen = false;
  for (let i = 0; i < 8 && !seen; i++) {
    await page.clock.runFor(sec(4));
    seen = (await onScreen(page).getAttribute("alt")) === guest(70);
  }
  expect(seen, "photo 70 came up after the next refresh").toBe(true);
});

// Amended 2026-12-05 (T5.2a item 2): at most two chunks of 50 a refresh, in parallel; the rest
// join at later refreshes. This replaces "rows read 50, 50 and 20 at once".
test("120 photos added at once: the first refresh reads 50 and 50 ids, and the other 20 follow at the next refresh", async ({
  page,
  net,
}) => {
  await open(page, net);
  const added = Array.from({ length: 120 }, (_, i) => tvPhoto(100 + i));
  net.scenario.db = [...net.scenario.db, ...added];
  await page.clock.runFor(sec(31)); // the refresh at 30
  await refreshLanded(page, net, 1);
  await expect.poll(() => rowsByIdReads(net).length).toBe(2);
  expect(rowsByIdReads(net).map((r) => idsNamed(r).length)).toEqual([50, 50]);
  await page.clock.runFor(sec(30)); // the refresh at 60
  await refreshLanded(page, net, 2);
  await expect.poll(() => rowsByIdReads(net).length).toBe(3);
  expect(rowsByIdReads(net).map((r) => idsNamed(r).length)).toEqual([50, 50, 20]);
  expect(new Set(rowsByIdReads(net).flatMap(idsNamed))).toEqual(new Set(added.map((p) => p.id)));
});

test("300 approved while hidden, then back: the ids and two by-id reads, the removal at once, the rest over the next refreshes", async ({
  page,
  net,
}) => {
  await open(page, net);
  await setVisibility(page, "hidden");
  await page.clock.runFor(sec(5)); // t = 5: photo 20 is up
  await expectShowing(page, 20);
  const added = Array.from({ length: 300 }, (_, i) => tvPhoto(100 + i));
  net.scenario.db = [...net.scenario.db.filter((p) => p.id !== tvPhoto(20).id), ...added];
  await setVisibility(page, "visible");
  await refreshLanded(page, net, 1);
  await expect.poll(() => rowsByIdReads(net).length).toBe(2);
  await page.waitForTimeout(300);
  expect(idReads(net)).toHaveLength(1);
  expect(rowsByIdReads(net).map((r) => idsNamed(r).length)).toEqual([50, 50]);
  await expectShowing(page, 30); // the removal applied at once, whatever was left to fetch
  await page.clock.runFor(sec(30)); // t = 35: the refresh at 30
  await refreshLanded(page, net, 2);
  await expect.poll(() => rowsByIdReads(net).length).toBe(4);
  await page.clock.runFor(sec(30)); // t = 65: the refresh at 60
  await refreshLanded(page, net, 3);
  await expect.poll(() => rowsByIdReads(net).length).toBe(6);
  expect(rowsByIdReads(net).map((r) => idsNamed(r).length)).toEqual([50, 50, 50, 50, 50, 50]);
  expect(new Set(rowsByIdReads(net).flatMap(idsNamed))).toEqual(new Set(added.map((p) => p.id)));
});

test("going out of view abandons the refresh in flight: on return a fresh one starts at once and applies a removal made meanwhile", async ({
  page,
  net,
}) => {
  await open(page, net);
  net.hangNextPhotoReads(); // the refresh at 30: its photos read is never answered
  await page.clock.runFor(sec(31));
  await expect.poll(() => photoReads(net).length).toBe(1);
  await expectShowing(page, 20);
  await setVisibility(page, "hidden");
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(20).id);
  await setVisibility(page, "visible"); // no time passes
  await expect.poll(() => photoReads(net).length).toBe(2); // not swallowed by the guard
  expect(params(photoReads(net)[1]).get("select")).toBe("id");
  await refreshLanded(page, net, 1);
  await expectShowing(page, 30);
});

test("an abandoned refresh applies nothing, even a photos answer that arrived: the photo stays until the next refresh", async ({
  page,
  net,
}) => {
  await open(page, net);
  await page.clock.runFor(sec(29));
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(30).id); // photo 30 is taken off the TV
  const release = net.holdEventReads(); // the refresh's event read is never answered in time
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30; its ids read answers, without photo 30
  await expect.poll(() => photoReads(net).length).toBe(1);
  await page.waitForTimeout(300);
  await page.clock.runFor(sec(26)); // t = 57: abandoned at 55; photo 30 came up at 56
  await expectShowing(page, 30); // nothing from the abandoned refresh was applied
  release();
  await page.clock.runFor(sec(3)); // t = 60: the refresh at 60, answered in full
  await expect.poll(() => photoReads(net).length).toBe(2);
  await refreshLanded(page, net, 1);
  for (let i = 0; i < 7; i++) {
    await page.clock.runFor(sec(4));
    await expect(onScreen(page)).not.toHaveAttribute("alt", guest(30));
  }
});

test("hidden for 90 s: no photos, events or count request; shown again, a refresh at once", async ({ page, net }) => {
  await open(page, net);
  await setVisibility(page, "hidden");
  await page.clock.runFor(sec(90)); // the refreshes at 30, 60 and 90 are skipped
  await page.waitForTimeout(300);
  expect(photoReads(net)).toHaveLength(0);
  expect(eventReads(net)).toHaveLength(0);
  expect(countReads(net)).toHaveLength(0);

  await setVisibility(page, "visible"); // no time passes
  await refreshLanded(page, net, 1);
  expect(idReads(net)).toHaveLength(1);
  expect(photoReads(net)).toHaveLength(1);
  // It is the one refresh: the interval's next one is 30 s on.
  await page.clock.runFor(sec(31));
  await refreshLanded(page, net, 2);
  expect(countReads(net)).toHaveLength(2);
});

test("a photo removed while hidden, on screen at return: cut within that refresh", async ({ page, net }) => {
  await open(page, net);
  await setVisibility(page, "hidden");
  await page.clock.runFor(sec(29));
  await expectShowing(page, 20);
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(20).id);
  await page.waitForTimeout(300);
  expect(photoReads(net)).toHaveLength(0);
  await expectShowing(page, 20); // a hidden screen learns nothing
  await setVisibility(page, "visible"); // no time passes: no tick can have moved the screen
  await refreshLanded(page, net, 1);
  await expectShowing(page, 30);
});

test("a refresh held past 25 s is abandoned: the answer is not applied, and the next one is sent on time and applied", async ({
  page,
  net,
}) => {
  await open(page, net);
  const release = net.holdPhotoReads();
  await page.clock.runFor(sec(31)); // the refresh at 30
  await expect.poll(() => photoReads(net).length).toBe(1);
  expect(params(photoReads(net)[0]).get("select")).toBe("id");
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(40).id);
  await page.clock.runFor(sec(26)); // t = 57: abandoned at 55
  release();
  await page.waitForTimeout(300);
  expect(photoReads(net)).toHaveLength(1);
  await page.clock.runFor(sec(4)); // t = 61: the refresh at 60
  await expect.poll(() => photoReads(net).length).toBe(2);
  expect(params(photoReads(net)[1]).get("select")).toBe("id");
  await refreshLanded(page, net, 1);
  for (let i = 0; i < 7; i++) {
    await page.clock.runFor(sec(4));
    await expect(onScreen(page)).not.toHaveAttribute("alt", guest(40));
  }
});

test("a screen opened empty: its refresh reads full rows, paged, and the photos come up", async ({ page, net }) => {
  await open(page, net, "empty");
  await expect(page.getByText("Waiting for the first photo…")).toBeVisible();
  await page.clock.runFor(sec(31)); // the refresh at 30
  await refreshLanded(page, net, 1);
  expect(photoReads(net)).toHaveLength(1);
  expect(fullReads(net)).toHaveLength(1);
  expect(params(fullReads(net)[0]).get("limit")).toBe("1000");
  expect(idReads(net)).toHaveLength(0);
  await expectShowing(page, 10);
});
