import type { Locator, Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { isPhoneProject, openManage } from "./helpers";
import { FIXTURE_EVENT_ID, FIXTURE_TZ } from "../../src/test/layoutFixtures";

// Feature 011 T4.6 item 1: a Slideshow or Library section that holds no cards while
// its count is above 0 loads its first page by itself (Feature 012 §2's top-up,
// extended). Desktop only. `bigqueue`: six photos on the TV (Guest 1000 ... 1005), all
// held by the slideshow section and the Library alike.

test.use({ timezoneId: FIXTURE_TZ });
test.beforeEach(() => test.skip(isPhoneProject(test.info().project.name)));

const PHOTOS_CHANNEL = `manage-photos-${FIXTURE_EVENT_ID}`;
const section = (page: Page, re: RegExp) => page.locator("section").filter({ hasText: re });
const tv = (page: Page) => section(page, /^On the TV · /);
const lib = (page: Page) => section(page, /^Library · /);
const joinedPhotos = (net: Net) => net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && !j.refused).length;
const guestNumbers = (sec: Locator) =>
  sec.locator("img:visible").evaluateAll((els) => els.map((e) => Number((e as HTMLImageElement).alt.replace("Guest ", ""))));
const card = (sec: Locator, n: number) =>
  sec.locator(".card").filter({ has: sec.page().getByAltText(`Guest ${n}`, { exact: true }) });
const dbRow = (net: Net, n: number) => net.scenario.db.find((p) => p.uploader_name === `Guest ${n}`)!;
const SIX = [1000, 1001, 1002, 1003, 1004, 1005];
const slideshowListReads = (net: Net) =>
  net.requests.filter(
    (r) =>
      r.method === "GET" &&
      r.path === "/rest/v1/photos" &&
      r.query.includes("in_slideshow=eq.true") &&
      r.query.includes("status=eq.approved") &&
      /[?&]limit=16(&|$)/.test(r.query),
  );

/** Takes every photo off the TV by the person's own clicks, one card at a time. */
async function emptyTv(page: Page) {
  for (const n of SIX) {
    await card(tv(page), n).getByRole("button", { name: "Take off TV" }).click();
    await expect(card(tv(page), n)).toHaveCount(0);
    await page.waitForTimeout(500); // the settle interval after a card leaves
  }
  await expect(tv(page).getByText("Nothing is live yet.")).toBeVisible();
  await expect(page.getByText("On the TV · 0", { exact: true }).filter({ visible: true })).toBeVisible();
}

test("every photo taken off the TV, then one put back by the person's own action: the section shows it without a reload", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  await emptyTv(page);
  await card(lib(page), 1002).getByRole("button", { name: "Put back on TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1002]);
  await expect(page.getByText("On the TV · 1", { exact: true }).filter({ visible: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
});

test("the same over realtime, from another device", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1003]);
});

test("the cards a top-up lands ignore clicks for 400 ms, and take them after", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  // A click the moment the card is in the page, from a mutation observer: a poll
  // can notice it hundreds of milliseconds late.
  await page.evaluate(() => {
    const w = window as unknown as { __clicked?: boolean };
    new MutationObserver((_, obs) => {
      const sec = [...document.querySelectorAll("section")].find((e) => /^On the TV · /.test(e.textContent ?? ""));
      const img = [...(sec?.querySelectorAll("img") ?? [])].find((i) => i.alt === "Guest 1003");
      const btn = img?.closest(".card")?.querySelector("button:not(.pick)") as HTMLElement | null;
      if (!btn) return;
      obs.disconnect();
      btn.click();
      w.__clicked = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  const patches = net.patches().length;
  await expect.poll(() => page.evaluate(() => (window as unknown as { __clicked?: boolean }).__clicked === true)).toBe(true);
  await page.waitForTimeout(100);
  expect(net.patches()).toHaveLength(patches);
  await page.waitForTimeout(500);
  await card(tv(page), 1003).getByRole("button", { name: "Take off TV" }).click();
  await expect.poll(() => net.patches().length).toBe(patches + 1);
});

test("a top-up that fails is recorded for that count and not repeated until a new count arrives", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  net.failListReads(true);
  const before = slideshowListReads(net).length;
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => slideshowListReads(net).length).toBe(before + 1);
  await page.waitForTimeout(1500);
  const settled = slideshowListReads(net).length;
  await page.waitForTimeout(1500);
  expect(slideshowListReads(net)).toHaveLength(settled);
  expect(await guestNumbers(tv(page))).toEqual([]);
});

test("the Library emptied by its filters, then a photo joining: it shows without a reload", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await lib(page).locator("select").filter({ has: page.locator('option[value="rejected"]') }).selectOption("rejected");
  await expect.poll(() => guestNumbers(lib(page))).toEqual([]);
  await expect(page.getByText("Library · 0", { exact: true })).toBeVisible();
  const row = dbRow(net, 1002);
  row.status = "rejected";
  row.in_slideshow = false;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => guestNumbers(lib(page))).toEqual([1002]);
  await expect(page.getByText("Library · 1", { exact: true })).toBeVisible();
});

// Feature 011 T4.7 item 5: an empty section says what it is doing.
test("while the top-up loads, the empty section says so, and shows the card when it lands", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  const release = net.holdListReads(/in_slideshow=eq\.true/);
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect(tv(page).getByText("Loading the photos…")).toBeVisible();
  await expect(tv(page).getByText("Nothing is live yet.")).toHaveCount(0);
  release();
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1003]);
});

test("after a failure it says so, with Try again, which reloads", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  net.failListReads(true);
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect(tv(page).getByText("Couldn't load these photos. Check your connection.")).toBeVisible();
  await expect(page.getByText("On the TV · 1", { exact: true }).filter({ visible: true })).toBeVisible();
  net.failListReads(false);
  await tv(page).getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1003]);
});

// Feature 011 T4.7 item 6: the test gaps.
test("a failed top-up is tried again at the next count generation", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  net.failListReads(true);
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect(tv(page).getByText("Couldn't load these photos. Check your connection.")).toBeVisible();
  net.failListReads(false);
  // Any change schedules a count refresh, which is a new generation.
  net.realtime.pushChange("UPDATE", { ...dbRow(net, 1004) });
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1003]);
});

test("a Library read whose filters changed meanwhile is dropped", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  const filter = (v: string) =>
    lib(page).locator("select").filter({ has: page.locator('option[value="rejected"]') }).selectOption(v);
  await filter("rejected");
  await expect.poll(() => guestNumbers(lib(page))).toEqual([]);
  // The top-up under "rejected" is held; the filter then changes, and its own read lands first.
  const release = net.holdListReads(/status=eq\.rejected/);
  const row = dbRow(net, 1002);
  row.status = "rejected";
  row.in_slideshow = false;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => net.requests.filter((r) => r.query.includes("status=eq.rejected") && r.query.includes("limit=48")).length).toBeGreaterThan(1);
  await filter("approved");
  await expect.poll(() => guestNumbers(lib(page))).toEqual([1000, 1001, 1003, 1004, 1005].reverse());
  release();
  await page.waitForTimeout(500);
  expect(await guestNumbers(lib(page))).toEqual([1000, 1001, 1003, 1004, 1005].reverse());
});

test("a top-up that comes back empty says nothing is live, and is not tried again", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await emptyTv(page);
  const release = net.holdListReads(/in_slideshow=eq\.true/);
  const row = dbRow(net, 1003);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect(tv(page).getByText("Loading the photos…")).toBeVisible();
  row.in_slideshow = false; // the photo leaves before the list is read
  const reads = slideshowListReads(net).length;
  // The count asked for after an empty answer is held, so the section is seen at the
  // count generation the empty answer belongs to: still counted, still empty.
  const releaseCounts = net.holdCountReads();
  release();
  await expect(tv(page).getByText("Nothing is live yet.")).toBeVisible();
  await expect(page.getByText("On the TV · 1", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(slideshowListReads(net)).toHaveLength(reads);
  releaseCounts();
  await expect(page.getByText("On the TV · 0", { exact: true }).filter({ visible: true })).toBeVisible();
});
