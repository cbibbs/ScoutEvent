import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { setVisibility } from "./helpers";
import { FIXTURE_EVENT_ID, slideshowScenario, tvPhoto } from "../../src/test/layoutFixtures";

// Feature 012 T8.2 (design §7e, "The TV"): the real `Slideshow` with `?report=1`, its
// reports read from the realtime fake's record of what the page sent, time driven by
// `page.clock`. As in slideshow.spec.ts, the clock is paused once the first image is up and
// the channels are joined; from there only `runFor` moves it. `hydrated` does not work on
// this page (it has no button), so a row waits on the image instead.
//
// Scenario `steady`: six photos (10 ... 60) and a 4 s display time, so the screen
// advances at 4, 8, ... s. `capped` holds one photo on screen for 100 s.

test.beforeEach(() => {
  test.skip(test.info().project.name !== "desktop-1280", "a TV is a desktop screen");
});

const TOPIC = `tv-now:${FIXTURE_EVENT_ID}`;
const sec = (s: number) => s * 1000;
const id = (n: number) => tvPhoto(n).id;

async function open(
  page: Page,
  net: Net,
  opts: { scenario?: "steady" | "capped"; report?: boolean; answer?: boolean; refuse?: boolean; channels?: number } = {},
): Promise<void> {
  const name = opts.scenario ?? "steady";
  const sc = slideshowScenario(name);
  net.scenario = { db: [...sc.db], event: sc.event as unknown as Record<string, unknown> };
  if (opts.answer !== false) net.realtime.answer();
  if (opts.refuse) net.realtime.refuse(TOPIC);
  await page.clock.install();
  await page.goto(`/fixtures/slideshow?s=${name}${opts.report ? "&report=1" : ""}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const img = document.querySelector("img");
    return !!img && Object.keys(img).some((k) => k.startsWith("__reactProps"));
  });
  if (opts.answer !== false) {
    // The photos channel, the event channel and, with the reporter on, `tv-now`: all joined
    // (or refused) before time stops.
    await expect.poll(() => net.realtime.joins.length).toBeGreaterThanOrEqual(opts.channels ?? 2);
  }
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 250);
}

const sent = (net: Net) => net.realtime.sent.filter((s) => s.topic === TOPIC);
const idsOf = (s: { payload: unknown }) => (s.payload as { ids: string[] }).ids;
const onScreen = (page: Page) => page.locator("img");
const expectShowing = (page: Page, n: number) => expect(onScreen(page)).toHaveAttribute("alt", `Guest ${n}`);

test("report on: joins tv-now privately, sends [first] on joining, then [next, first] after an advance, at most three distinct ids", async ({ page, net }) => {
  await open(page, net, { report: true, channels: 3 });
  const joins = net.realtime.joins.filter((j) => j.topic === TOPIC);
  expect(joins).toHaveLength(1);
  expect(joins[0]).toMatchObject({ private: true, refused: false });
  await expect.poll(() => sent(net).length).toBe(1);
  expect(idsOf(sent(net)[0])).toEqual([id(10)]);
  expect(sent(net)[0].private).toBe(true);
  expect(sent(net)[0].event).toBe("showing");
  expect(sent(net)[0].payload).toMatchObject({ v: 1 });

  await page.clock.runFor(sec(5)); // the tick at 4
  await expectShowing(page, 20);
  await expect.poll(() => sent(net).length).toBe(2);
  expect(idsOf(sent(net)[1])).toEqual([id(20), id(10)]);

  await page.clock.runFor(sec(8)); // ticks at 8 and 12
  await expectShowing(page, 40);
  await expect.poll(() => sent(net).length).toBe(4);
  expect(idsOf(sent(net)[3])).toEqual([id(40), id(30), id(20)]);
  for (const s of sent(net)) {
    expect(idsOf(s).length).toBeLessThanOrEqual(3);
    expect(new Set(idsOf(s)).size).toBe(idsOf(s).length);
  }
  // One screen id for the page's life.
  expect(new Set(sent(net).map((s) => (s.payload as { screen: string }).screen)).size).toBe(1);
});

test("one photo, nothing changing: a report within about 10 seconds", async ({ page, net }) => {
  await open(page, net, { scenario: "capped", report: true, channels: 3 });
  await expect.poll(() => sent(net).length).toBe(1);
  await page.clock.runFor(sec(8));
  await page.waitForTimeout(200);
  expect(sent(net)).toHaveLength(1);
  await page.clock.runFor(sec(4)); // 12 s after joining: the heartbeat is due by 10-11 s
  await expect.poll(() => sent(net).length).toBe(2);
  expect(idsOf(sent(net)[1])).toEqual(idsOf(sent(net)[0]));
});

test("report off (a guest's screen): never joins tv-now, sends nothing", async ({ page, net }) => {
  await open(page, net, { report: false, channels: 2 });
  await page.clock.runFor(sec(25));
  await page.waitForTimeout(300);
  expect(net.realtime.joins.filter((j) => j.topic === TOPIC)).toEqual([]);
  expect(net.realtime.sent).toEqual([]);
});

test("join refused: the slideshow keeps advancing and nothing is sent, over a socket or REST", async ({ page, net }) => {
  await open(page, net, { report: true, refuse: true, channels: 3 });
  expect(net.realtime.joins.filter((j) => j.topic === TOPIC && j.refused).length).toBeGreaterThanOrEqual(1);
  await expectShowing(page, 10);
  await page.clock.runFor(sec(13));
  await expectShowing(page, 40);
  await page.waitForTimeout(300);
  expect(sent(net)).toEqual([]);
  // A REST broadcast would be a request the fake does not recognise, which fails the test.
});

test("join never answered: the slideshow keeps advancing and nothing is sent", async ({ page, net }) => {
  await open(page, net, { report: true, answer: false });
  await expectShowing(page, 10);
  await page.clock.runFor(sec(13));
  await expectShowing(page, 40);
  await page.waitForTimeout(300);
  expect(net.realtime.sent).toEqual([]);
});

test("hidden: no report across 30 s; visible again: one report at once", async ({ page, net }) => {
  await open(page, net, { report: true, channels: 3 });
  await expect.poll(() => sent(net).length).toBe(1);
  await setVisibility(page, "hidden");
  await page.clock.runFor(sec(30)); // advances at 4 ... 28, and the heartbeat is due throughout
  await page.waitForTimeout(300);
  expect(sent(net)).toHaveLength(1);
  await setVisibility(page, "visible");
  await expect.poll(() => sent(net).length).toBe(2);
  // The report names the photo on screen now, with the history kept while hidden.
  const shown = await onScreen(page).getAttribute("alt");
  const last = sent(net)[1];
  expect(idsOf(last)).toHaveLength(3);
  expect(tvPhoto(Number(shown!.replace("Guest ", ""))).id).toBe(idsOf(last)[0]);
  await page.waitForTimeout(300);
  expect(sent(net)).toHaveLength(2);
});

test("an advance and a cut each report; a refresh that changes nothing does not", async ({ page, net }) => {
  await open(page, net, { report: true, channels: 3 });
  await expect.poll(() => sent(net).length).toBe(1);
  await page.clock.runFor(sec(5)); // the advance at 4: photo 20
  await expectShowing(page, 20);
  await expect.poll(() => sent(net).length).toBe(2);
  // A live removal of the photo on screen: the screen cuts to the next, 30.
  net.realtime.pushChange("UPDATE", { ...tvPhoto(20), in_slideshow: false });
  await expectShowing(page, 30);
  await expect.poll(() => sent(net).length).toBe(3);
  expect(idsOf(sent(net)[2])[0]).toBe(id(30));
  // The advances at 8 ... 28 report too; stop after the one at 28.
  await page.clock.runFor(sec(24)); // t = 29
  const before = sent(net).length;
  const reads = net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos").length;
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30 lands, and changes nothing
  await expect
    .poll(() => net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos").length)
    .toBeGreaterThan(reads);
  await page.waitForTimeout(400);
  expect(sent(net)).toHaveLength(before);
});

test("a new display time pushed over the events row: the screen advances at the new pace and the reports follow it", async ({ page, net }) => {
  await open(page, net, { report: true, channels: 3 });
  await page.clock.runFor(sec(5)); // the tick at 4
  await expectShowing(page, 20);
  const event = net.scenario.event as Record<string, unknown>;
  event.slideshow_interval_seconds = 10;
  net.realtime.pushChange("UPDATE", { ...event }, undefined, "events");
  await page.waitForTimeout(300);
  await page.clock.runFor(sec(8)); // t = 13: the old time would have ticked at 8 and 12
  await expectShowing(page, 20);
  await page.clock.runFor(sec(3)); // t = 16: 10 s after the change
  await expectShowing(page, 30);
  await expect.poll(() => idsOf(sent(net).at(-1)!)[0]).toBe(id(30));
  // Every report named the photo that was on screen: 10, 20, then 30, nothing out of order.
  const heads = sent(net).map((s) => idsOf(s)[0]);
  expect([...new Set(heads)]).toEqual([id(10), id(20), id(30)]);
});

// Feature 012 T9.2a item 3 (US-57): a failure to start the reporter must not take the slideshow down.
test("crypto.randomUUID throwing: the slideshow still shows and advances, and no tv-now join is made", async ({ page, net }) => {
  await page.addInitScript(() => {
    crypto.randomUUID = () => {
      throw new Error("fixture: randomUUID unavailable");
    };
  });
  await open(page, net, { report: true, channels: 2 });
  await expectShowing(page, 10);
  await page.clock.runFor(sec(5));
  await expectShowing(page, 20);
  await page.waitForTimeout(300);
  expect(net.realtime.joins.filter((j) => j.topic === TOPIC)).toEqual([]);
  expect(net.realtime.sent).toEqual([]);
});
