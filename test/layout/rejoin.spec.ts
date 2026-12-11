import type { Locator, Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { isPhoneProject, openManage } from "./helpers";
import {
  FIXTURE_EVENT_ID,
  FIXTURE_TZ,
  curationPhotos,
  fixturePhoto,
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
const tv = (page: Page) => section(page, /^On the TV · /);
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
  await card(tv(page), n).getByRole("button", { name: "Take off TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(without(n));
  await page.waitForTimeout(500); // the settle interval after a card leaves
}

test("remove a held slideshow photo, then add it back from the Library: it reappears in place, without a reload", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await mark(page);
  await takeOff(page, 1002);
  await card(lib(page), 1002).getByRole("button", { name: "Put back on TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  await expect(page.getByText("On the TV · 6").filter({ visible: true })).toBeVisible();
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
  await expect(page.getByText("On the TV · 6").filter({ visible: true })).toBeVisible();
});

test("a card inserted by an add-back ignores clicks for the settle interval, and no card shown before it moves", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await takeOff(page, 1002);
  const before = await card(tv(page), 1000).boundingBox();
  const patches = net.patches().length;
  await card(lib(page), 1002).getByRole("button", { name: "Put back on TV" }).click();
  await expect.poll(() => net.patches().length).toBe(patches + 1);
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  // The landing is a layout change under the finger: a click now does nothing.
  await card(tv(page), 1003).getByRole("button", { name: "Take off TV" }).click();
  await page.waitForTimeout(100);
  expect(net.patches()).toHaveLength(patches + 1);
  expect(await card(tv(page), 1000).boundingBox()).toEqual(before); // cards before it stay put
  await page.waitForTimeout(500);
  await card(tv(page), 1003).getByRole("button", { name: "Take off TV" }).click();
  await expect.poll(() => net.patches().length).toBe(patches + 2);
});

test("a restore beyond the held range changes only the count, and Load more reaches it", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await takeOff(page, 1005); // the last card: the section now ends at 1004
  await card(lib(page), 1005).getByRole("button", { name: "Put back on TV" }).click();
  await expect(tv(page).getByText("Showing 1–5 of 6 on the TV")).toBeVisible();
  expect(await guestNumbers(tv(page))).toEqual(without(1005));
  await tv(page).getByRole("button", { name: "Load 16 more" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
});

// The Library's "Off the TV" view (the filter "Slideshow: Not in"), in reverse.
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
  // The unfiltered view also holds 48 cards, so counting them proves nothing. The bar's
  // text carries the filtered count: wait for it before reading what the view holds
  // (Feature 012 T5R.5 item 2).
  const offTv = approved.filter((p) => !p.in_slideshow).length + curationPhotos().rejected.length;
  await expect(lib(page).getByText(`Showing 1–48 of ${offTv}`)).toBeVisible();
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

// Feature 011 T4.7 item 1: held cards are the start of the set, so a photo that sorts
// before the first one must be placed, or "Load more" can never reach it.
test("the top-left photo taken off and put back reappears top-left, by the person's own action", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await takeOff(page, 1000);
  await card(lib(page), 1000).getByRole("button", { name: "Put back on TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
});

test("the top-left photo put back over realtime reappears top-left", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await takeOff(page, 1000);
  const row = dbRow(net, 1000);
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
});

test("an older photo put back while every held card is newer appears first", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  await takeOff(page, 1000);
  await card(tv(page), 1001).getByRole("button", { name: "Take off TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1002, 1003, 1004, 1005]);
  await page.waitForTimeout(500);
  await card(lib(page), 1000).getByRole("button", { name: "Put back on TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual([1000, 1002, 1003, 1004, 1005]);
});

test("Library newest first: a newer arrival shows '1 new · Show' with the grid unmoved, and Show brings it in", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  const before = await guestNumbers(lib(page));
  const box = await card(lib(page), 1005).boundingBox();
  const arrival = fixturePhoto(2000, { status: "approved", in_slideshow: false });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  const show = lib(page).getByRole("button", { name: "1 new · Show" });
  await expect(show).toBeVisible();
  expect(await guestNumbers(lib(page))).toEqual(before);
  expect(await card(lib(page), 1005).boundingBox()).toEqual(box);
  await page.waitForTimeout(500); // a reload's cards ignore clicks briefly; the line itself is not a card
  await show.click();
  await expect.poll(() => guestNumbers(lib(page))).toEqual([2000, ...before]);
  await expect(lib(page).getByRole("button", { name: /new · Show/ })).toHaveCount(0);
  // The reloaded cards ignore clicks for 400 ms.
  const patches = net.patches().length;
  await card(lib(page), 1005).getByRole("button", { name: "Take off TV" }).evaluate((el) => (el as HTMLElement).click());
  // Wait for a patch the click would have sent, as the older rows do (Feature 012
  // T5R.1 item 1): read in the same tick, this check could not fail.
  await page.waitForTimeout(300);
  expect(net.patches()).toHaveLength(patches);
});

// Feature 011 T4.8 item 2 (Feature 012 T5R.1, as replaced by T5R.5 item 1): the bar uses
// the server's count alone. "1 new · Show" explains the difference. A Load more that
// returns no rows records the section as exhausted at the current count generation, and
// the bar hides it until the generation changes.
const loadMore = (page: Page) => lib(page).getByRole("button", { name: /^Load \d+ more$/ });
const heads = (net: Net) => net.requests.filter((r) => r.method === "HEAD" && r.path === "/rest/v1/photos").length;

/** bigqueue with one older photo the Library does not hold (so 7 count, 6 held), and the count read in. */
async function olderPastTheLastCard(page: Page, net: Net) {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  const older = fixturePhoto(999, { status: "approved", in_slideshow: false });
  net.scenario.db.push(older);
  net.realtime.pushChange("INSERT", { ...older }); // beyond the held range: only the count changes
  await expect(page.getByText("Library · 7", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(lib(page).getByText("Showing 1–6 of 7")).toBeVisible();
  await expect(loadMore(page)).toBeVisible();
}

test("a fresh arrival with an older photo still past the last card: Load more stays and 'of N' is the server's, before and after the count read", async ({ page, net }) => {
  await olderPastTheLastCard(page, net);
  const releaseCounts = net.holdCountReads();
  const arrival = fixturePhoto(2000, { status: "approved", in_slideshow: false });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  await expect(lib(page).getByRole("button", { name: "1 new · Show" })).toBeVisible();
  // The count read is held: the count is still 7 and the arrival is not in it.
  await expect(loadMore(page)).toBeVisible();
  await expect(lib(page).getByText("Showing 1–6 of 7")).toBeVisible();
  releaseCounts();
  await expect(page.getByText("Library · 8", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(loadMore(page)).toBeVisible();
  await expect(lib(page).getByText("Showing 1–6 of 8")).toBeVisible();
});

test("a fresh arrival deleted elsewhere, with an older photo past the last card: Load more stays", async ({ page, net }) => {
  await olderPastTheLastCard(page, net);
  const arrival = fixturePhoto(2000, { status: "approved", in_slideshow: false });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  await expect(lib(page).getByRole("button", { name: "1 new · Show" })).toBeVisible();
  await expect(page.getByText("Library · 8", { exact: true }).filter({ visible: true })).toBeVisible();
  // Deleted elsewhere: the filtered subscription reports nothing. Any later change brings a
  // count read, which now says 7.
  net.scenario.db = net.scenario.db.filter((p) => p.id !== arrival.id);
  const reads = heads(net);
  net.realtime.pushChange("UPDATE", { ...dbRow(net, 1002) });
  await expect.poll(() => heads(net)).toBeGreaterThan(reads);
  await expect(page.getByText("Library · 7", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(lib(page).getByRole("button", { name: "1 new · Show" })).toBeVisible(); // the stale line stays
  await expect(loadMore(page)).toBeVisible();
  await expect(lib(page).getByText("Showing 1–6 of 7")).toBeVisible();
});

test("only fresh rows unheld: one Load more returns nothing and then hides, and it comes back when the count changes", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await libraryReadLanded(page, net);
  const before = await guestNumbers(lib(page));
  const arrival = fixturePhoto(2000, { status: "approved", in_slideshow: false });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  await expect(lib(page).getByRole("button", { name: "1 new · Show" })).toBeVisible();
  await expect(page.getByText("Library · 7", { exact: true }).filter({ visible: true })).toBeVisible();
  // The bar cannot know the one unheld row is the fresh one: it offers Load more once.
  await expect(lib(page).getByText("Showing 1–6 of 7")).toBeVisible();
  const reads = net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos" && /[?&]limit=48(&|$)/.test(r.query)).length;
  await loadMore(page).click();
  await expect
    .poll(() => net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos" && /[?&]limit=48(&|$)/.test(r.query)).length)
    .toBeGreaterThan(reads);
  // Wait until the empty read has landed (the bar is gone), not merely started: while it is
  // in flight the button reads "Loading…" and is not a Load more either (Feature 012 T5R.6).
  await expect(lib(page).getByText(/^Showing /)).toHaveCount(0);
  await expect(loadMore(page)).toHaveCount(0);
  await expect(lib(page).getByRole("button", { name: "1 new · Show" })).toBeVisible();
  expect(await guestNumbers(lib(page))).toEqual(before);
  // The count changes: a second arrival. A new generation, and the bar offers it again.
  const second = fixturePhoto(2001, { status: "approved", in_slideshow: false });
  net.scenario.db.push(second);
  net.realtime.pushChange("INSERT", { ...second });
  await expect(page.getByText("Library · 8", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(loadMore(page)).toBeVisible();
  // And Show still brings the arrivals in.
  await page.waitForTimeout(500);
  await lib(page).getByRole("button", { name: "2 new · Show" }).click();
  await expect.poll(() => guestNumbers(lib(page))).toEqual([2001, 2000, ...before]);
});

// Feature 011 T4.8 item 4 (Feature 012 T5R.1): Show drops ticks of cards its reload no
// longer holds.
test("Show drops a tick on a card the reload no longer holds: it comes back unticked", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "curation");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await expect.poll(async () => (await guestNumbers(lib(page))).length).toBe(48);
  await lib(page).getByRole("button", { name: "Select", exact: true }).click();
  await lib(page).getByRole("button", { name: "Load 48 more" }).click();
  await expect.poll(async () => (await guestNumbers(lib(page))).length).toBe(96);
  const target = (await guestNumbers(lib(page)))[60];
  await card(lib(page), target).getByRole("button", { name: "Select photo" }).click();
  await expect(lib(page).locator(".pick.on")).toHaveCount(1);
  const arrival = fixturePhoto(2000, {
    status: "approved",
    in_slideshow: false,
    created_at: "2099-01-01T00:00:00.000Z",
  });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  await lib(page).getByRole("button", { name: "1 new · Show" }).click();
  await expect.poll(async () => (await guestNumbers(lib(page))).length).toBe(48);
  expect(await guestNumbers(lib(page))).not.toContain(target);
  const more = lib(page).getByRole("button", { name: "Load 48 more" });
  for (let i = 0; i < 5 && (await card(lib(page), target).count()) === 0; i++) {
    await more.click();
    await page.waitForTimeout(400);
  }
  await expect(card(lib(page), target)).toHaveCount(1);
  await expect(lib(page).locator(".pick.on")).toHaveCount(0);
  await expect(lib(page).locator(".bulkbar")).toHaveCount(0);
});

// Feature 011 T4.8 item 6 (Feature 012 T5R.1): the organizer's R2 flow. Six on the TV,
// so the section holds them all and no Load more is ever offered.
test("take the top-left card off the TV, set the Library to No, put it back: top-left again, never a Load more", async ({ page, net }) => {
  await openManage(page, net, "bigqueue");
  const noMore = async () => {
    await expect(tv(page).getByRole("button", { name: /^Load \d+ more$/ })).toHaveCount(0);
    await expect(lib(page).getByRole("button", { name: /^Load \d+ more$/ })).toHaveCount(0);
  };
  const heading = () => page.getByText(/^On the TV · \d+$/).filter({ visible: true }).textContent();
  const start = await heading();
  expect(start).toBe("On the TV · 6");
  await noMore();
  await takeOff(page, 1000);
  await noMore();
  await lib(page).locator("select").filter({ has: page.locator('option[value="no"]') }).selectOption("no");
  await expect.poll(() => guestNumbers(lib(page))).toEqual([1000]);
  await noMore();
  await page.waitForTimeout(500); // the reloaded cards ignore clicks briefly
  await card(lib(page), 1000).getByRole("button", { name: "Put back on TV" }).click();
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  await noMore();
  await expect(page.getByText(start!, { exact: true }).filter({ visible: true })).toBeVisible();
});

// Feature 011 T4.7 item 3 (Feature 012 §2d, P2, for every grid): nothing from before
// comes back selected.
test("a ticked card another device takes off and puts back returns unticked, with no bulk bar", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await card(tv(page), 1002).getByRole("button", { name: "Select photo" }).click();
  await expect(tv(page).locator(".pick.on")).toHaveCount(1);
  await expect(tv(page).locator(".bulkbar")).toHaveCount(1);
  const row = dbRow(net, 1002);
  row.in_slideshow = false;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => guestNumbers(tv(page))).toEqual(without(1002));
  row.in_slideshow = true;
  net.realtime.pushChange("UPDATE", { ...row });
  await expect.poll(() => guestNumbers(tv(page))).toEqual(SIX);
  await expect(tv(page).locator(".pick.on")).toHaveCount(0);
  await expect(tv(page).locator(".bulkbar")).toHaveCount(0);
});

// Feature 012 T5R.6 items 2 and 3: when an empty Load more is recorded, and what clears it.
const libReads = (net: Net) =>
  net.requests.filter(
    (r) => r.method === "GET" && r.path === "/rest/v1/photos" && /status=neq\.pending/.test(r.query) && /[?&]limit=48(&|$)/.test(r.query),
  ).length;
/** The Library's own first read on mount has landed: a count it brings late would otherwise undo a later change. */
async function libraryReadLanded(page: Page, net: Net) {
  await expect.poll(() => libReads(net)).toBeGreaterThan(0);
  await page.waitForLoadState("networkidle");
}
const libHeading = (page: Page, n: number) => page.getByText(`Library · ${n}`, { exact: true }).filter({ visible: true });

test("an empty Load more is recorded against the count generation it was sent in: a count read landing meanwhile leaves Load more offered", async ({ page, net }) => {
  net.realtime.answer();
  await openManage(page, net, "bigqueue");
  await expect.poll(() => joinedPhotos(net)).toBe(1);
  await libraryReadLanded(page, net);
  const arrival = fixturePhoto(2000, { status: "approved", in_slideshow: false });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  await expect(libHeading(page, 7)).toBeVisible();
  await expect(loadMore(page)).toBeVisible();
  const release = net.holdListReads(/status=neq\.pending/);
  const reads = libReads(net);
  await loadMore(page).click();
  await expect.poll(() => libReads(net)).toBeGreaterThan(reads);
  // A count read lands while the Load more is held: the generation moves on.
  const h = heads(net);
  net.realtime.pushChange("UPDATE", { ...dbRow(net, 1002) });
  await expect.poll(() => heads(net)).toBeGreaterThan(h);
  await page.waitForTimeout(300);
  release();
  await expect(lib(page).getByRole("button", { name: "Loading…" })).toHaveCount(0);
  await page.waitForTimeout(800);
  await expect(loadMore(page)).toHaveCount(1);
});

/**
 * `curation` with every Library row it does not hold deleted elsewhere (unreported), and one
 * Load more returned empty, so the button is hidden. The count reads are held, so the count
 * generation stays where it is: only a clear can bring the button back. The rows are then
 * restored, so that a fresh first page has more past it.
 */
async function curationExhausted(page: Page, net: Net, realtime: boolean) {
  if (realtime) net.realtime.answer();
  await openManage(page, net, "curation");
  if (realtime) await expect.poll(() => joinedPhotos(net)).toBe(1);
  await expect.poll(async () => (await guestNumbers(lib(page))).length).toBe(48);
  // Its count would otherwise arrive after the deletion below and shrink the list.
  await libraryReadLanded(page, net);
  const releaseCounts = net.holdCountReads();
  const held = new Set(await lib(page).locator("img:visible").evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt)));
  const removed = net.scenario.db.filter((p) => p.status !== "pending" && !held.has(p.uploader_name ?? ""));
  net.scenario.db = net.scenario.db.filter((p) => !removed.includes(p));
  const reads = libReads(net);
  await loadMore(page).click();
  await expect.poll(() => libReads(net)).toBeGreaterThan(reads);
  await expect(lib(page).getByText(/^Showing /)).toHaveCount(0);
  net.scenario.db.push(...removed);
  return releaseCounts;
}

test("a sort change clears the exhaustion: Load more is offered again with the count generation unchanged", async ({ page, net }) => {
  const releaseCounts = await curationExhausted(page, net, false);
  await lib(page).locator("select").filter({ has: page.locator('option[value="oldest"]') }).selectOption("oldest");
  await expect.poll(async () => (await guestNumbers(lib(page))).length).toBe(48);
  await page.waitForTimeout(800);
  await expect(loadMore(page)).toHaveCount(1);
  releaseCounts();
});

test("Show clears the exhaustion: Load more is offered again with the count generation unchanged", async ({ page, net }) => {
  const releaseCounts = await curationExhausted(page, net, true);
  const arrival = fixturePhoto(2000, {
    status: "approved",
    in_slideshow: false,
    created_at: "2099-01-01T00:00:00.000Z",
  });
  net.scenario.db.push(arrival);
  net.realtime.pushChange("INSERT", { ...arrival });
  await lib(page).getByRole("button", { name: "1 new · Show" }).click();
  await expect.poll(async () => (await guestNumbers(lib(page)))[0]).toBe(2000);
  await page.waitForTimeout(800);
  await expect(loadMore(page)).toHaveCount(1);
  releaseCounts();
});
