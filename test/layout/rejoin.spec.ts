import type { Locator, Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { isPhoneProject, openManage } from "./helpers";
import {
  FIXTURE_EVENT_ID,
  FIXTURE_TZ,
  curationPhotos,
} from "../../src/test/layoutFixtures";

// Feature 011 T4.5, item 2 (Feature 004 design §3, amended): a photo that joins a
// manage-page section is inserted in place when it sorts within the cards the
// section holds; beyond them only the count changes, and "Load more" reaches it.
// Desktop only: the phone has no slideshow cards.
//
// `bigqueue`: six photos on the TV (Guest 1000 ... 1005), all held by the slideshow
// section and the Library alike. `curation`: the Library holds 48 of its 280.

test.use({ timezoneId: FIXTURE_TZ });
test.beforeEach(() => test.skip(isPhoneProject(test.info().project.name)));

const PHOTOS_CHANNEL = `manage-photos-${FIXTURE_EVENT_ID}`;
const section = (page: Page, re: RegExp) => page.locator("section").filter({ hasText: re });
const tv = (page: Page) => section(page, /^In the slideshow · /);
const lib = (page: Page) => section(page, /^Library · /);
const joinedPhotos = (net: Net) => net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && !j.refused).length;
const guestNumbers = (sec: Locator) =>
  sec.locator("img:visible").evaluateAll((els) => els.map((e) => Number((e as HTMLImageElement).alt.replace("Guest ", ""))));
const card = (sec: Locator, n: number) =>
  sec.locator(".card").filter({ has: sec.page().getByAltText(`Guest ${n}`, { exact: true }) });
const dbRow = (net: Net, n: number) => net.scenario.db.find((p) => p.uploader_name === `Guest ${n}`)!;
const SIX = [1000, 1001, 1002, 1003, 1004, 1005];
const without = (n: number) => SIX.filter((x) => x !== n);

/** Marks the document, so a row can say the page was never reloaded. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
const kept = (page: Page) => page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept === true);

async function takeOff(page: Page, n: number) {
  await card(tv(page), n).getByRole("button", { name: "Remove from slideshow" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(without(n));
  await page.waitForTimeout(500); // the settle interval after a card leaves
}

test("remove a held slideshow photo, then add it back from the Library: it reappears in place, without a reload", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await mark(page);
  await takeOff(page, 1002);
  await card(lib(page), 1002).getByRole("button", { name: "Add back to slideshow" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  await expect(page.getByText("In the slideshow · 6")).toBeVisible();
  expect(await kept(page)).toBe(true);
});

test("the add-back arriving over realtime (another device) reappears in place too", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await takeOff(page, 1002);
  const row = dbRow(net, 1002);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  await expect(page.getByText("In the slideshow · 6")).toBeVisible();
});

test("a card inserted by an add-back ignores clicks for the settle interval, and no card shown before it moves", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await takeOff(page, 1002);
  const before = await card(tv(page), 1000).boundingBox();
  const patches = net.patches().length;
  await card(lib(page), 1002).getByRole("button", { name: "Add back to slideshow" }).click();
  await expect.poll(() => net.patches().length).toBe(patches + 1);
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  // The landing is a layout change under the finger: a click now does nothing.
  await card(tv(page), 1003).getByRole("button", { name: "Remove from slideshow" }).click();
  await page.waitForTimeout(100);
  expect(net.patches()).toHaveLength(patches + 1);
  expect(await card(tv(page), 1000).boundingBox()).toEqual(before); // cards before it stay put
  await page.waitForTimeout(500);
  await card(tv(page), 1003).getByRole("button", { name: "Remove from slideshow" }).click();
  await expect.poll(() => net.patches().length).toBe(patches + 2);
});

test("a restore beyond the held range changes only the count, and Load more reaches it", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await takeOff(page, 1005); // the last card: the section now ends at 1004
  await card(lib(page), 1005).getByRole("button", { name: "Add back to slideshow" }).click();
  await expect(tv(page).getByText("Showing 1–5 of 6 in slideshow")).toBeVisible();
  expect(await guestNumbers(tv(page))).toEqual(without(1005));
  await tv(page).getByRole("button", { name: "Load 16 more" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
});

// The Library's "Off the TV" view (the filter "In slideshow: No"), in reverse.
const { approved } = curationPhotos();
const onTv = approved.filter((p) => p.in_slideshow);
const newestFirst = (a: { created_at: string; id: string }, b: { created_at: string; id: string }) =>
  a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : -1;
const num = (p: { uploader_name: string | null }) => Number(p.uploader_name!.replace("Guest ", ""));

async function offTvView(page: Page, net: Net) {
  net.realtime.answer();
  await openManage(page, net, "curation");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await lib(page).locator("select").filter({ has: page.locator('option[value="no"]') }).selectOption("no");
  await expect(page.getByText(/^Library · \d+/)).toHaveText(/Library · /);
  await expect.poll(async () => (await guestNumbers(lib(page))).length).toBe(48);
}

test("the Off the TV view: a photo taken off the TV within the held range joins it in place", async ({ page, net }) => {
  await offTvView(page, net);
  const view = [...approved.filter((p) => !p.in_slideshow), ...curationPhotos().rejected].sort(newestFirst);
  const held = view.slice(0, 48);
  // A photo on the TV that sorts between the view's newest and oldest held cards.
  const pick = onTv
    .filter((p) => newestFirst(p, held[0]) > 0 && newestFirst(p, held[47]) < 0)
    .sort(newestFirst)[10];
  expect(pick, "the scenario has a TV photo inside the range").toBeTruthy();
  const row = dbRow(net, num(pick));
  row.in_slideshow = false;
  net.realtime.pushChange("UPDATE", { ...row });
  const expected = [...held, pick].sort(newestFirst).map(num);
  await expect.poll(() => guestNumbers(lib(page))).toEqual(expected);
});

test("the Off the TV view: a photo beyond the held range changes only the count, and Load more reaches it", async ({ page, net }) => {
  await offTvView(page, net);
  const oldest = onTv.sort(newestFirst)[onTv.length - 1]; // the oldest photo there is
  const before = await guestNumbers(lib(page));
  const row = dbRow(net, num(oldest));
  row.in_slideshow = false;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect(page.getByText(/Showing 1–48 of 134/)).toBeVisible();
  expect(await guestNumbers(lib(page))).toEqual(before);
  const more = lib(page).getByRole("button", { name: "Load 48 more" });
  for (let i = 0; i < 3 && (await more.count()) > 0; i++) {
    await more.click();
    await page.waitForTimeout(300);
  }
  const all = await guestNumbers(lib(page));
  expect(all).toHaveLength(134);
  expect(all[all.length - 1]).toBe(num(oldest));
});
