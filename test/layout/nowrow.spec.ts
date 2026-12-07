import type { Locator, Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { boxOf, isPhoneProject, openManage, setVisibility } from "./helpers";
import { FIXTURE_EVENT_ID, FIXTURE_TZ, fixturePhoto, fixtureUuid } from "../../src/test/layoutFixtures";

// Feature 012 T7.4 (design §7e, "The now row"): the phone's "On the TV now" row, driven by
// the realtime fake's broadcasts on the private channel `tv-now:<event id>`.
//
// Scenario `tvnow`: the `busy` event with UUID ids on the TV's photos (a report carries
// UUIDs only). 58 photos on the TV, numbered 1000-1057; the list holds the newest 18,
// 1040-1057, oldest first, so a photo below 1040 is outside it and has to be fetched by id.
// Time: `page.clock.install()`, left running; a row that needs 12 or 25 seconds
// fast-forwards it. Settle rules (1 s, ~300 ms) use real waits with margin.

test.use({ timezoneId: FIXTURE_TZ });

const TOPIC = `tv-now:${FIXTURE_EVENT_ID}`;
const phoneOnly = () => test.skip(!isPhoneProject(test.info().project.name));
const desktopOnly = () => test.skip(isPhoneProject(test.info().project.name));

const rowOf = (page: Page) => page.getByTestId("now-row");
const slotsOf = (page: Page) => rowOf(page).getByTestId("now-slot");
const labelOf = (page: Page) => page.getByTestId("now-label");
const listOf = (page: Page) => page.getByTestId("tv-list");
const tileOf = (page: Page, n: number) =>
  listOf(page).locator("button").filter({ has: page.locator(`img[src$="-${n}.svg"]`) });
const slotOf = (page: Page, n: number) =>
  slotsOf(page).filter({ has: page.locator(`img[src$="-${n}.svg"]`) });

const report = (net: Net, screen: string, nums: number[]) =>
  net.realtime.pushBroadcast(TOPIC, "showing", { v: 1, screen, ids: nums.map(fixtureUuid) });

const joinedNow = (net: Net) => net.realtime.joins.filter((j) => j.topic === TOPIC && !j.refused);

async function open(page: Page, net: Net, opts: { clock?: boolean; waitJoin?: boolean } = {}) {
  net.realtime.answer();
  if (opts.clock) await page.clock.install();
  await openManage(page, net, "tvnow", { waitHydrated: !opts.clock });
  if (opts.clock) await expect(rowOf(page)).toBeVisible();
  if (opts.waitJoin !== false) await expect.poll(() => joinedNow(net).length).toBe(1);
}

/** The photo number in each slot (null for an empty one), left to right. */
const shown = (page: Page) =>
  slotsOf(page).evaluateAll((els) =>
    els.map((e) => {
      const m = e.querySelector("img")?.getAttribute("src")?.match(/-(\d+)\.svg$/);
      return m ? Number(m[1]) : null;
    }),
  );
/** Which slot carries the "Now" badge, or -1. */
const nowSlot = (page: Page) =>
  slotsOf(page).evaluateAll((els) => els.findIndex((e) => e.querySelector('[data-testid="now-badge"]') !== null));

/** Page-relative boxes: the row, and the first six tiles. */
async function layoutBoxes(page: Page) {
  const rel = async (l: Locator) => {
    const b = await boxOf(l);
    const sy = await page.evaluate(() => window.scrollY);
    return { x: b.x, y: b.y + sy, width: b.width, height: b.height };
  };
  const tiles = listOf(page).locator("button");
  const boxes = [await rel(rowOf(page))];
  for (let i = 0; i < 6; i++) boxes.push(await rel(tiles.nth(i)));
  return boxes;
}

const tvPatches = (net: Net) => net.patches().filter((r) => /in_slideshow|status/.test(JSON.stringify(r.body ?? {})));

test.describe("the channel", () => {
  test("a phone joins tv-now:<event id> as a private channel; a desktop does not join it", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "tvnow");
    if (isPhoneProject(test.info().project.name)) {
      await expect.poll(() => joinedNow(net).length).toBe(1);
      expect(joinedNow(net)[0].private).toBe(true);
    } else {
      await expect.poll(() => net.realtime.joins.filter((j) => j.topic.startsWith("manage-photos-")).length).toBe(1);
      await page.waitForTimeout(700);
      expect(net.realtime.joins.filter((j) => j.topic === TOPIC)).toEqual([]);
      await expect(page.getByTestId("now-row")).toBeHidden();
    }
  });
});

test.describe("the row", () => {
  test.beforeEach(phoneOnly);

  test("a report fills the slots, 'Now' on the photo on screen, including a photo outside the newest 18", async ({ page, net }) => {
    await open(page, net);
    await expect(labelOf(page)).toHaveText("Waiting for the TV…");
    report(net, "s1", [1057, 1020, 1010]); // 1020 and 1010 are not in the list
    await expect.poll(() => shown(page)).toEqual([1010, 1020, 1057]);
    expect(await nowSlot(page)).toBe(2);
    await expect(labelOf(page)).toHaveText("On the TV now");
    // The two outside the list were fetched by id, for this event only.
    expect(net.requests.some((r) => r.method === "GET" && r.path === "/rest/v1/photos" && /id=in\./.test(r.query) && r.query.includes(fixtureUuid(1020)))).toBe(true);
    await expect(slotOf(page, 1020).getByRole("button", { name: /^Take off the TV, shown just before, photo from Guest 1020/ })).toBeVisible();
    await expect(slotOf(page, 1057).getByRole("button", { name: /^Take off the TV, on the TV now, photo from Guest 1057/ })).toBeVisible();
  });

  test("a first report [n, b1, b2] shows b2, b1, n; the next puts its new photo in the left slot and moves 'Now' there; the other two images stay", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    expect(await nowSlot(page)).toBe(2);
    const imgs = await slotsOf(page).evaluateAll((els) => els.map((e) => e.querySelector("img")?.outerHTML));
    await page.waitForTimeout(100);
    report(net, "s1", [1030, 1057, 1056]);
    await expect.poll(() => shown(page)).toEqual([1030, 1056, 1057]);
    expect(await nowSlot(page)).toBe(0);
    const after = await slotsOf(page).evaluateAll((els) => els.map((e) => e.querySelector("img")?.outerHTML));
    expect(after[1]).toBe(imgs[1]);
    expect(after[2]).toBe(imgs[2]);
  });

  test("while waiting and not reporting, the row has no slot image and no slot button", async ({ page, net }) => {
    await open(page, net, { clock: true });
    await expect(labelOf(page)).toHaveText("Waiting for the TV…");
    await expect(rowOf(page).locator("img")).toHaveCount(0);
    await expect(rowOf(page).locator("button")).toHaveCount(0);
    await page.clock.fastForward(13_000);
    await expect(labelOf(page)).toHaveText("The TV isn't reporting. Use the list below.");
    await expect(rowOf(page).locator("img")).toHaveCount(0);
    await expect(rowOf(page).locator("button")).toHaveCount(0);
  });

  test("the row's box and the first six tiles' boxes are identical while waiting, showing, after a new report, with nothing on the TV, and not reporting", async ({ page, net }) => {
    await open(page, net, { clock: true });
    await expect(labelOf(page)).toHaveText("Waiting for the TV…");
    await expect(listOf(page).locator("button").first()).toBeVisible();
    const waiting = await layoutBoxes(page);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    expect(await layoutBoxes(page)).toEqual(waiting);
    report(net, "s1", [1030, 1057, 1056]);
    await expect.poll(() => shown(page)).toEqual([1030, 1056, 1057]);
    expect(await layoutBoxes(page)).toEqual(waiting);
    report(net, "s1", []);
    await expect(labelOf(page)).toHaveText("Nothing is on the TV.");
    expect(await layoutBoxes(page)).toEqual(waiting);
    report(net, "s1", [1057]);
    await expect.poll(() => shown(page)).toEqual([1057, null, null]);
    await page.clock.fastForward(26_000);
    await expect(labelOf(page)).toHaveText("The TV isn't reporting. Use the list below.");
    expect(await layoutBoxes(page)).toEqual(waiting);
  });

  test("a tap one second after a slot filled sends one guarded write; the slot and the same photo's tile read 'Off the TV'", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await page.waitForTimeout(1_150);
    await slotOf(page, 1057).getByRole("button", { name: /^Take off the TV/ }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    const patch = net.patches()[0];
    expect(patch.query).toContain(`id=eq.${fixtureUuid(1057)}`);
    expect(patch.query).toContain("status=eq.approved");
    expect(patch.body).toMatchObject({ in_slideshow: false });
    await expect(slotOf(page, 1057).getByRole("button", { name: /^Off the TV/ })).toBeVisible();
    await expect(tileOf(page, 1057)).toHaveAccessibleName("Off the TV");
    expect(net.patches()).toHaveLength(1);
  });

  test("a tap about 300 ms after a slot changed does nothing", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await page.waitForTimeout(1_150);
    report(net, "s1", [1030, 1057, 1056]); // 1030 takes the left slot
    await expect.poll(() => shown(page)).toEqual([1030, 1056, 1057]);
    await page.waitForTimeout(300);
    await slotOf(page, 1030).getByRole("button").click();
    await page.waitForTimeout(500);
    expect(net.patches()).toEqual([]);
    // Held past the settle time, the same slot does take the tap.
    await page.waitForTimeout(800);
    await slotOf(page, 1030).getByRole("button").click();
    await expect.poll(() => net.patches().length).toBe(1);
  });

  test("a photo taken off from its slot and put back over realtime stays 'Off the TV' and takes no tap; its tile is off too", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await page.waitForTimeout(1_150);
    await slotOf(page, 1057).getByRole("button", { name: /^Take off the TV/ }).click();
    await expect(slotOf(page, 1057).getByRole("button", { name: /^Off the TV/ })).toBeVisible();
    await expect.poll(() => net.patches().length).toBe(1);
    // Put back by someone else, over the photos channel.
    const row = net.scenario.db.find((p) => p.id === fixtureUuid(1057))!;
    row.in_slideshow = true;
    net.realtime.pushChange("UPDATE", { ...row });
    await page.waitForTimeout(500);
    await expect(slotOf(page, 1057).getByRole("button", { name: /^Off the TV/ })).toBeDisabled();
    await slotOf(page, 1057).getByRole("button", { name: /^Off the TV/ }).click({ force: true });
    await page.waitForTimeout(300);
    expect(net.patches()).toHaveLength(1);
    await expect(tileOf(page, 1057)).toHaveAccessibleName("Off the TV");
    await expect(tileOf(page, 1057)).toBeDisabled();
  });

  test("a reported photo already off the slideshow reads 'Off the TV' and cannot be tapped; an unknown id reads 'Not available'", async ({ page, net }) => {
    await open(page, net);
    net.scenario.db.push(fixturePhoto(3000, { id: fixtureUuid(3000), status: "approved", in_slideshow: false }));
    report(net, "s1", [1057, 3000, 9999]); // 9999 is in no table
    await expect.poll(() => slotsOf(page).filter({ hasText: "Not available" }).count()).toBe(1);
    const off = slotsOf(page).filter({ has: page.locator('img[src$="-3000.svg"]') });
    await expect(off.getByRole("button", { name: /^Off the TV/ })).toBeDisabled();
    await expect(off).toContainText("Off the TV");
    const missing = slotsOf(page).filter({ hasText: "Not available" });
    await expect(missing.locator("button")).toHaveCount(0);
    await expect(missing.locator("img")).toHaveCount(0);
    await page.waitForTimeout(1_150);
    await off.getByRole("button").click({ force: true });
    expect(net.patches()).toEqual([]);
  });

  test("no report within 12 s, and none for 25 s after the last: 'The TV isn't reporting. Use the list below.' and empty slots", async ({ page, net }) => {
    await open(page, net, { clock: true });
    await page.clock.fastForward(5_000);
    await expect(labelOf(page)).toHaveText("Waiting for the TV…");
    await page.clock.fastForward(8_000);
    await expect(labelOf(page)).toHaveText("The TV isn't reporting. Use the list below.");
    // A report brings it back; then silence for 25 s.
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await page.clock.fastForward(20_000);
    await expect(labelOf(page)).toHaveText("On the TV now");
    await page.clock.fastForward(6_000);
    await expect(labelOf(page)).toHaveText("The TV isn't reporting. Use the list below.");
    await expect.poll(() => shown(page)).toEqual([null, null, null]);
    expect(await nowSlot(page)).toBe(-1);
  });

  test("a report from a second screen: the row stays on the first and says '1 of 2 screens'", async ({ page, net }) => {
    await open(page, net);
    report(net, "first", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await page.waitForTimeout(100);
    report(net, "second", [1030, 1029, 1028]);
    await expect(labelOf(page)).toHaveText("On the TV now · 1 of 2 screens");
    expect(await shown(page)).toEqual([1055, 1056, 1057]);
  });

  // Feature 012 T9.2a item 2: what no earlier row pinned.
  test("a tap acts on the photo that was under the finger when it came down, even after its slot changed", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await page.waitForTimeout(1_150);
    const left = slotsOf(page).nth(0);
    await left.hover();
    await page.mouse.down();
    report(net, "s1", [1050, 1057, 1056]); // 1050 (already known: no loading step) takes the left slot while the finger is down
    await expect.poll(() => shown(page)).toEqual([1050, 1056, 1057]);
    await page.mouse.up();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].query).toContain(`id=eq.${fixtureUuid(1055)}`);
    await page.waitForTimeout(300);
    expect(net.patches()).toHaveLength(1);
  });

  test("a refused join shows 'The TV isn't reporting' at once, not after the 12 s wait", async ({ page, net }) => {
    net.realtime.refuse(TOPIC);
    await open(page, net, { waitJoin: false });
    await expect(labelOf(page)).toHaveText("The TV isn't reporting. Use the list below.");
    expect(net.realtime.joins.some((j) => j.topic === TOPIC && j.refused)).toBe(true);
  });

  test("coming back into view forgets the screens and waits for the TV again", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    await setVisibility(page, "hidden");
    await setVisibility(page, "visible");
    await expect(labelOf(page)).toHaveText("Waiting for the TV…");
    expect(await shown(page)).toEqual([null, null, null]);
    expect(await nowSlot(page)).toBe(-1);
  });

  test("photos are fetched by id only while the page is visible", async ({ page, net }) => {
    await open(page, net);
    const byId = () => net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos" && /id=in\./.test(r.query) && r.query.includes(fixtureUuid(1020))).length;
    await setVisibility(page, "hidden");
    report(net, "s1", [1020, 1019, 1018]); // none of them in the list
    await page.waitForTimeout(800);
    expect(byId()).toBe(0);
  });

  test("the slots and their tap targets are at least 44 x 44", async ({ page, net }) => {
    await open(page, net);
    report(net, "s1", [1057, 1056, 1055]);
    await expect.poll(() => shown(page)).toEqual([1055, 1056, 1057]);
    const slots = slotsOf(page);
    for (let i = 0; i < 3; i++) {
      const b = await boxOf(slots.nth(i));
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      const t = await boxOf(slots.nth(i).getByRole("button"));
      expect(t.width).toBeGreaterThanOrEqual(44);
      expect(t.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("the row, on a desktop", () => {
  test("a report changes nothing: there is no row", async ({ page, net }) => {
    desktopOnly();
    net.realtime.answer();
    await openManage(page, net, "tvnow");
    report(net, "s1", [1057, 1056, 1055]);
    await page.waitForTimeout(500);
    await expect(page.getByTestId("now-row")).toBeHidden();
    expect(tvPatches(net)).toEqual([]);
  });
});
