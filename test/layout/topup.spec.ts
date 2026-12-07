import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { isPhoneProject, openManage } from "./helpers";
import { FIXTURE_EVENT_ID, fixturePhoto, manageScenario } from "../../src/test/layoutFixtures";

// Feature 012 Phase 3 (US-54, US-55; design §2, §3, §7e "Top-up and 'Load more'"):
// the Needs review grid refills itself when it empties, says what it is doing
// while it does, and "Load more" is there whenever more are waiting.
//
// Scenarios (layoutFixtures): `busy` holds 8 of 14 waiting photos; `drained`
// holds none of 5 (others decided every card its page loaded, but the count
// still says 5 are waiting); `empty` has nothing waiting; `unknowncount` holds
// nothing and the server's count failed. Pending photos are numbered below
// 1000, so Guest 0 is p00000.

const PHOTOS_CHANNEL = `manage-photos-${FIXTURE_EVENT_ID}`;

const desktopOnly = () => test.skip(isPhoneProject(test.info().project.name));
const phoneOnly = () => test.skip(!isPhoneProject(test.info().project.name));

const nr = (page: Page) => page.locator("section").filter({ hasText: /^Needs review · / });
const cards = (page: Page) => nr(page).locator("img");
const approveButtons = (page: Page) => nr(page).getByRole("button", { name: "Approve", exact: true });
// The phone block also says it, hidden at desktop, so only a visible one counts.
const nothingWaiting = (page: Page) => nr(page).getByText("Nothing waiting on you.").filter({ visible: true });
const guest = (page: Page, n: number) => nr(page).getByAltText(`Guest ${n}`, { exact: true });

/** The reads that fetch a page of waiting photos (not counts, which are HEADs). */
const pendingListReads = (net: Net) =>
  net.requests.filter(
    (r) =>
      r.method === "GET" &&
      r.path === "/rest/v1/photos" &&
      r.query.includes("status=eq.pending") &&
      r.query.includes("limit="),
  );

const joinedPhotos = (net: Net) =>
  net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && !j.refused).length;

const pendingCountReads = (net: Net) =>
  net.requests.filter((r) => r.method === "HEAD" && r.query.includes("status=eq.pending"));

async function guestAlts(page: Page): Promise<string[]> {
  return cards(page).evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt));
}

test.describe("top-up: the grid refills itself when it empties (US-54)", () => {
  test.beforeEach(desktopOnly);

  test("drained: the grid fills by itself, oldest first, and never says 'Nothing waiting on you.'", async ({ page, net }) => {
    const release = net.holdListReads();
    await openManage(page, net, "drained");
    await expect(nr(page).getByText("Loading the next photos…")).toBeVisible();
    await expect(nothingWaiting(page)).toHaveCount(0);
    release();
    await expect(cards(page)).toHaveCount(5);
    expect(await guestAlts(page)).toEqual(["Guest 0", "Guest 1", "Guest 2", "Guest 3", "Guest 4"]);
    await expect(nothingWaiting(page)).toHaveCount(0);
    expect(pendingListReads(net)).toHaveLength(1);
  });

  test("drained by this person's own decisions: the next page appears without a click", async ({ page, net }) => {
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    // A card that left the grid makes the others ignore clicks for 400 ms (Feature 013
    // US-61, T4.7), so each decision waits that out. The assertions are unchanged.
    for (let left = 7; left >= 1; left--) {
      await page.waitForTimeout(450);
      await approveButtons(page).first().click();
      await expect(approveButtons(page)).toHaveCount(left);
    }
    await page.waitForTimeout(450);
    await approveButtons(page).first().click(); // the last card
    // The six still waiting (8-13) arrive by themselves, oldest first.
    await expect(guest(page, 13)).toBeVisible();
    expect(await guestAlts(page)).toEqual([8, 9, 10, 11, 12, 13].map((n) => `Guest ${n}`));
    await expect(nothingWaiting(page)).toHaveCount(0);
  });

  test("drained by a bulk action: the next page appears without a click", async ({ page, net }) => {
    await openManage(page, net, "busy");
    const pick = nr(page).getByRole("button", { name: "Select photo" });
    await expect(pick).toHaveCount(8);
    for (let i = 0; i < 8; i++) await pick.nth(i).click();
    await expect(page.getByText("8 selected", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Approve selected" }).click();
    await expect(guest(page, 13)).toBeVisible();
    expect(await guestAlts(page)).toEqual([8, 9, 10, 11, 12, 13].map((n) => `Guest ${n}`));
    await expect(page.getByText(/\d+ selected/)).toHaveCount(0);
  });

  test("drained by others over realtime: the grid refills", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const held = manageScenario("busy").needsReview.items;
    for (const p of held) {
      const row = net.scenario.db.find((r) => r.id === p.id)!;
      row.status = "approved";
      row.in_slideshow = true;
      net.realtime.pushChange("UPDATE", { ...row });
    }
    await expect(guest(page, 13)).toBeVisible();
    expect(await guestAlts(page)).toEqual([8, 9, 10, 11, 12, 13].map((n) => `Guest ${n}`));
    await expect(nothingWaiting(page)).toHaveCount(0);
  });

  test("arrivals into an empty grid load by themselves (P1)", async ({ page, net }) => {
    await page.clock.install();
    await openManage(page, net, "empty");
    await expect(nothingWaiting(page)).toBeVisible();
    // The poll's interval is registered by a passive effect, which can run after
    // hydration has been seen: a fast-forward before that moves the clock past a
    // timer that does not exist yet, and the poll never fires. The Library's first
    // read is made by an effect that follows the poll's in the same commit, so once
    // it has been sent the interval is in place (Feature 012 T5R.1 item 7). That relies on
    // the poll effect being declared before the Library's read effect in
    // PhotoManager.tsx: keep that order (T5R.5 item 5).
    await expect
      .poll(() => net.requests.some((r) => r.method === "GET" && r.path === "/rest/v1/photos" && /[?&]limit=48(&|$)/.test(r.query)))
      .toBe(true);
    net.scenario.db.push(fixturePhoto(0), fixturePhoto(1));
    await page.clock.fastForward(31_000); // the 30 s poll learns the count
    await expect(guest(page, 1)).toBeVisible();
    expect(await guestAlts(page)).toEqual(["Guest 0", "Guest 1"]);
    await expect(nothingWaiting(page)).toHaveCount(0);
  });

  test("unknown count, nothing held: loads, and never says 'Nothing waiting on you.'", async ({ page, net }) => {
    const release = net.holdListReads();
    await openManage(page, net, "unknowncount");
    await expect(nr(page).getByText("Loading the next photos…")).toBeVisible();
    await expect(nr(page).getByText("Photos may be waiting", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(nothingWaiting(page)).toHaveCount(0);
    release();
    await expect(cards(page)).toHaveCount(8);
    await expect(nothingWaiting(page)).toHaveCount(0);
  });

  test("a photo decided over realtime while the page is loading is not shown", async ({ page, net }) => {
    net.realtime.answer();
    const release = net.holdListReads();
    await openManage(page, net, "drained");
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    // Someone approves Guest 2 while the page is on its way. The read below
    // still has it as waiting (it was taken before the decision), so only
    // what the page learned over realtime can keep it off the grid.
    net.realtime.pushChange("UPDATE", { ...fixturePhoto(2), status: "approved", in_slideshow: true });
    await page.waitForTimeout(300);
    release();
    await expect(guest(page, 4)).toBeVisible();
    expect(await guestAlts(page)).toEqual(["Guest 0", "Guest 1", "Guest 3", "Guest 4"]);
  });

  test("two cards selected, then the grid drained: the topped-up cards are unselected and there is no bulk bar (P2)", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    const pick = nr(page).getByRole("button", { name: "Select photo" });
    await pick.nth(0).click();
    await pick.nth(1).click();
    await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    // Others decide every card the page holds, but the database rows stay as
    // they were: the grid empties and the top-up's read brings the very same
    // photos back. What was selected before must not come back selected.
    for (const p of manageScenario("busy").needsReview.items) {
      net.realtime.pushChange("UPDATE", { ...p, status: "approved", in_slideshow: true });
    }
    await expect(approveButtons(page)).toHaveCount(8);
    await expect(guest(page, 0)).toBeVisible();
    await expect(nr(page).locator(".pick.on")).toHaveCount(0);
    await expect(page.getByText(/\d+ selected/)).toHaveCount(0);
    await expect(page.locator(".bulkbar")).toHaveCount(0);
  });

  test("a topped-up card ignores Approve at about 100 ms and takes it at about 500 ms (P3)", async ({ page, net }) => {
    const release = net.holdListReads();
    await openManage(page, net, "drained");
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    release();
    const first = guest(page, 0);
    await expect(first).toBeVisible();
    await page.waitForTimeout(100);
    await approveButtons(page).first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms into a topped-up card's life").toHaveLength(0);
    await page.waitForTimeout(300); // now about 550 ms
    await approveButtons(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].body).toMatchObject({ status: "approved" });
    expect(net.patches()[0].query).toContain("id=eq.p00000");
  });
});

test.describe("top-up: what the empty grid says and the bar (US-54, US-55)", () => {
  test.beforeEach(desktopOnly);

  test("while the load is held: 'Loading the next photos…', '5 waiting', the button disabled; released: the cards", async ({ page, net }) => {
    const release = net.holdListReads();
    await openManage(page, net, "drained");
    await expect(nr(page).getByText("Loading the next photos…")).toBeVisible();
    await expect(nr(page).getByText("5 waiting", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(nr(page).getByRole("button", { name: "Loading…" })).toBeDisabled();
    release();
    await expect(cards(page)).toHaveCount(5);
    await expect(nr(page).getByText("Loading the next photos…")).toHaveCount(0);
  });

  test("a failed top-up: the message and 'Try again'; 'Try again' loads", async ({ page, net }) => {
    net.failListReads();
    await openManage(page, net, "drained");
    await expect(nr(page).getByText(/Couldn.t load the next photos\. Check your connection\./)).toBeVisible();
    await expect(nr(page).getByText("5 waiting", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(nothingWaiting(page)).toHaveCount(0);
    const retry = nr(page).getByRole("button", { name: "Try again" });
    await expect(retry).toBeEnabled();
    net.failListReads(false);
    await retry.click();
    await expect(cards(page)).toHaveCount(5);
    await expect(nr(page).getByText(/Couldn.t load the next photos/)).toHaveCount(0);
  });

  test("a failed top-up is retried at the next poll, and not before", async ({ page, net }) => {
    await page.clock.install();
    net.failListReads();
    await openManage(page, net, "drained");
    await expect(nr(page).getByText(/Couldn.t load the next photos/)).toBeVisible();
    const failedReads = pendingListReads(net).length;
    net.failListReads(false);
    await page.clock.fastForward(5_000); // no new count yet: nothing retries by itself
    await page.waitForTimeout(300);
    expect(pendingListReads(net), "no retry before a count arrives").toHaveLength(failedReads);
    await page.clock.fastForward(26_000); // the 30 s poll's count arrives
    await expect(cards(page)).toHaveCount(5);
  });

  test("an empty page while the count still says photos wait: 'Checking what's waiting…' and 'Load 8 more'", async ({ page, net }) => {
    const releaseList = net.holdListReads();
    const releaseCount = net.holdCountReads();
    await openManage(page, net, "drained");
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    // Everyone else decided the rest before this page's read was taken.
    for (const p of net.scenario.db) if (p.status === "pending") p.status = "approved";
    releaseList(); // the first page comes back empty; the count has not arrived yet
    await expect(nr(page).getByText("Checking what's waiting…")).toBeVisible();
    await expect(nr(page).getByText("5 waiting", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(nr(page).getByRole("button", { name: "Load 8 more" })).toBeEnabled();
    await expect(nothingWaiting(page)).toHaveCount(0);
    expect(pendingListReads(net), "an empty page is not read again until a count arrives").toHaveLength(1);
    releaseCount(); // the fresh count says 0
    await expect(nothingWaiting(page)).toBeVisible();
  });

  test("while the top-up's read is held the button is disabled and the poll starts no second read: exactly one list read", async ({ page, net }) => {
    await page.clock.install();
    const release = net.holdListReads();
    await openManage(page, net, "drained");
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    // The poll's count lands while the top-up's read is held. The button is
    // disabled, so the person cannot start a second load by clicking (the
    // loader's own guard is the backstop and is not reached from here).
    await page.clock.fastForward(31_000);
    await expect(nr(page).getByRole("button", { name: "Loading…" })).toBeDisabled();
    await page.waitForTimeout(300);
    expect(pendingListReads(net), "still the one read").toHaveLength(1);
    release();
    await expect(cards(page)).toHaveCount(5);
    await page.waitForTimeout(300);
    expect(pendingListReads(net), "and still one").toHaveLength(1);
  });

  test("a failed 'Load more': \"Couldn't load more. Try again.\", the selection kept, and a retry loads", async ({ page, net }) => {
    await openManage(page, net, "busy");
    const pick = nr(page).getByRole("button", { name: "Select photo" });
    await pick.nth(0).click();
    await pick.nth(1).click();
    await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
    net.failListReads();
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect(nr(page).getByText("Couldn't load more. Try again.")).toBeVisible();
    await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
    await expect(approveButtons(page)).toHaveCount(8);
    const retry = nr(page).getByRole("button", { name: "Load 8 more" });
    await expect(retry).toBeEnabled();
    net.failListReads(false);
    await retry.click();
    await expect(guest(page, 13)).toBeVisible();
    await expect(nr(page).getByText("Couldn't load more. Try again.")).toHaveCount(0);
    await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
  });
});

test.describe("top-up: phones have no grid and make no list read (US-54)", () => {
  test.beforeEach(phoneOnly);

  test("the drained scenario makes no list read, even after a poll", async ({ page, net }) => {
    await page.clock.install();
    await openManage(page, net, "drained");
    await expect(page.getByRole("link", { name: /^Review 5 waiting/ })).toBeVisible();
    await page.clock.fastForward(31_000);
    await page.waitForTimeout(400);
    expect(pendingListReads(net)).toHaveLength(0);
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Review 5 waiting/ })).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// T3.7: the three cases settled after Merge A's build (design §2f's box).

test.describe("T3.7: a page landing in an empty grid is a top-up landing, whatever started it", () => {
  test.beforeEach(desktopOnly);

  test("Try again from 'failed' clears the raw selection (P2)", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    const pick = nr(page).getByRole("button", { name: "Select photo" });
    await pick.nth(0).click();
    await pick.nth(1).click();
    await expect(page.getByText("2 selected", { exact: true })).toBeVisible();
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    net.failListReads(); // the automatic top-up will fail
    for (const p of manageScenario("busy").needsReview.items) {
      net.realtime.pushChange("UPDATE", { ...p, status: "approved", in_slideshow: true });
    }
    await expect(nr(page).getByText(/Couldn.t load the next photos/)).toBeVisible();
    net.failListReads(false);
    await nr(page).getByRole("button", { name: "Try again" }).click();
    // The read is stale (the rows are still waiting in the db): the same photos come back.
    await expect(approveButtons(page)).toHaveCount(8);
    await expect(nr(page).locator(".pick.on")).toHaveCount(0);
    await expect(page.locator(".bulkbar")).toHaveCount(0);
  });

  test("Try again from 'failed': the cards it lands ignore Approve at about 100 ms and take it at about 500 ms (P3)", async ({ page, net }) => {
    net.failListReads();
    await openManage(page, net, "drained");
    await expect(nr(page).getByText(/Couldn.t load the next photos/)).toBeVisible();
    net.failListReads(false);
    await nr(page).getByRole("button", { name: "Try again" }).click();
    await expect(guest(page, 0)).toBeVisible();
    await page.waitForTimeout(100);
    await approveButtons(page).first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms into the card's life").toHaveLength(0);
    await page.waitForTimeout(300);
    await approveButtons(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
  });

  test("Load 8 more from 'checking': the cards it lands ignore Approve at about 100 ms and take it at about 500 ms (P3)", async ({ page, net }) => {
    const releaseList = net.holdListReads();
    const releaseCount = net.holdCountReads();
    await openManage(page, net, "drained");
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    const approved = net.scenario.db.filter((p) => p.status === "pending");
    for (const p of approved) p.status = "approved";
    releaseList();
    await expect(nr(page).getByText("Checking what's waiting…")).toBeVisible();
    for (const p of approved) p.status = "pending"; // they are waiting after all
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect(guest(page, 0)).toBeVisible();
    await page.waitForTimeout(100);
    await approveButtons(page).first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms into the card's life").toHaveLength(0);
    await page.waitForTimeout(300);
    await approveButtons(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
    releaseCount();
  });
});

test.describe("T3.7: rows landing with the count unknown ask for a count", () => {
  test.beforeEach(desktopOnly);

  test("unknowncount: once the top-up lands, the heading shows the count without waiting for a poll", async ({ page, net }) => {
    await openManage(page, net, "unknowncount");
    await expect(cards(page)).toHaveCount(8);
    await expect(page.getByText("Needs review · 14", { exact: true })).toBeVisible();
    await expect(page.getByText("Needs review · 0", { exact: true })).toHaveCount(0);
  });
});

test.describe("T3.7: a load that completes without error clears 'failed'", () => {
  test.beforeEach(desktopOnly);

  async function failedLoadMore(page: Page, net: Net) {
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    net.failListReads();
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect(nr(page).getByText("Couldn't load more. Try again.")).toBeVisible();
    net.failListReads(false);
  }

  test("a held grid's failed Load 8 more, then a retry that brings no rows: 'Couldn't load more' goes", async ({ page, net }) => {
    await failedLoadMore(page, net);
    for (const p of net.scenario.db) if (p.status === "pending") p.status = "approved"; // nothing waits any more
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect(nr(page).getByText("Couldn't load more. Try again.")).toHaveCount(0);
  });

  test("that empty retry asks for one fresh count", async ({ page, net }) => {
    await failedLoadMore(page, net);
    for (const p of net.scenario.db) if (p.status === "pending") p.status = "approved";
    const before = pendingCountReads(net).length;
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect.poll(() => pendingCountReads(net).length).toBe(before + 1);
    await page.waitForTimeout(400);
    expect(pendingCountReads(net)).toHaveLength(before + 1);
  });

  test("a retry whose rows were all decided during it: 'Couldn't load more' goes too", async ({ page, net }) => {
    net.realtime.answer();
    await failedLoadMore(page, net);
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const release = net.holdListReads();
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect.poll(() => pendingListReads(net).length).toBe(2); // the failed read, and this one
    // Guest 8-13 are decided while the page is on its way; the read, taken
    // before, still has them as waiting.
    for (let n = 8; n <= 13; n++) {
      net.realtime.pushChange("UPDATE", { ...fixturePhoto(n), status: "approved", in_slideshow: true });
    }
    await page.waitForTimeout(300);
    release();
    // The load has ended (the button is back), and only then is the message judged:
    // while it runs the message is hidden anyway.
    await expect(nr(page).getByRole("button", { name: "Load 8 more" })).toBeEnabled();
    await page.waitForTimeout(300);
    await expect(nr(page).getByText("Couldn't load more. Try again.")).toHaveCount(0);
    await expect(approveButtons(page)).toHaveCount(8);
  });
});

// ---------------------------------------------------------------------------
// T3.8: Merge A's cold review, round 1.

test.describe("T3.8: the gate is lg in rem, and landing is judged at landing", () => {
  test("a 12 px default font and a 900 px window: lg applies, and a drained grid tops up", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    await page.setViewportSize({ width: 900, height: 800 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Page.enable");
    await cdp.send("Page.setFontSizes", { fontSizes: { standard: 12, fixed: 12 } });
    await openManage(page, net, "drained");
    // At 12 px, 64rem is 768 px, so the 900 px window is wide: the grid shows.
    expect(await page.evaluate(() => matchMedia("(min-width: 64rem)").matches)).toBe(true);
    expect(await page.evaluate(() => matchMedia("(min-width: 1024px)").matches)).toBe(false);
    await expect(cards(page)).toHaveCount(5);
    await expect(nr(page).getByText("Loading the next photos…")).toHaveCount(0);
  });

  test("a Load 8 more that realtime empties the grid under lands as a top-up: Approve 100 ms after landing sends nothing (P3)", async ({ page, net }) => {
    desktopOnly();
    net.realtime.answer();
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const release = net.holdListReads();
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    // Others decide every card held while the page is on its way: the grid is
    // empty by the time the response is applied.
    for (const p of manageScenario("busy").needsReview.items) {
      net.realtime.pushChange("UPDATE", { ...p, status: "approved", in_slideshow: true });
    }
    await expect(approveButtons(page)).toHaveCount(0);
    release();
    await expect(guest(page, 8)).toBeVisible();
    await page.waitForTimeout(100);
    await approveButtons(page).first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms into the landed card's life").toHaveLength(0);
    await page.waitForTimeout(300);
    await approveButtons(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
  });

  // Feature 012 T5R.2 item 2: only a page landing in an EMPTY grid is gated (P3). A
  // page appended to cards the person already holds shifts nothing under a finger.
  test("a Load 8 more appended to a held grid is not gated: Approve on an appended card 100 ms after it lands is sent", async ({ page, net }) => {
    desktopOnly();
    await openManage(page, net, "busy");
    await expect(approveButtons(page)).toHaveCount(8);
    await nr(page).getByRole("button", { name: "Load 8 more" }).click();
    await expect(guest(page, 8)).toBeVisible();
    await page.waitForTimeout(100);
    await nr(page)
      .locator(".card")
      .filter({ has: page.getByAltText("Guest 8", { exact: true }) })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].query).toContain("id=eq.p00008");
  });
});

// ---------------------------------------------------------------------------
// T5.4a: the gate is in force from the landing's first frame.

test.describe("T5.4a: a real click arriving while the landing task runs is inside the gate (P3)", () => {
  test("Approve by a mouse click that arrives during the landing task, stretched to 150 ms, sends nothing", async ({ page, net }) => {
    desktopOnly();
    const cdp = await page.context().newCDPSession(page);
    const release = net.holdListReads();
    await openManage(page, net, "drained");
    await expect.poll(() => pendingListReads(net).length).toBe(1);
    // When the first Approve button appears, tell the test where it is, then keep the
    // task busy for 150 ms: the click is queued by the browser and runs after the task,
    // before React has run any passive effect it scheduled.
    let sent = false;
    page.on("console", (msg) => {
      const t = msg.text();
      if (!t.startsWith("LANDED ") || sent) return;
      sent = true;
      const { x, y } = JSON.parse(t.slice("LANDED ".length));
      void cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
      void cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    });
    await page.evaluate(() => {
      // Where the press landed (T5R.2 item 1): the row must prove its click hit the
      // landed card's Approve, or "sends nothing" would also hold for a click that
      // missed.
      const w = window as unknown as { __pressTarget?: EventTarget | null; __landedBtn?: HTMLButtonElement };
      document.addEventListener("mousedown", (e) => (w.__pressTarget ??= e.target), true);
      const find = () => {
        const sec = Array.from(document.querySelectorAll("section")).find((s) => /^Needs review · /.test(s.textContent ?? ""));
        return sec
          ? (Array.from(sec.querySelectorAll("button")).find(
              (b) => b.textContent?.trim() === "Approve" && b.getBoundingClientRect().width > 0,
            ) as HTMLButtonElement | undefined)
          : undefined;
      };
      const mo = new MutationObserver(() => {
        const b = find();
        if (!b) return;
        mo.disconnect();
        w.__landedBtn = b;
        b.scrollIntoView({ block: "center" });
        const r = b.getBoundingClientRect();
        console.log("LANDED " + JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
        const until = performance.now() + 150; // well inside the 400 ms gate
        while (performance.now() < until) {
          /* the landing task, stretched */
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    });
    release();
    await expect.poll(() => sent).toBe(true);
    await page.waitForTimeout(500);
    expect(
      await page.evaluate(() => {
        const w = window as unknown as { __pressTarget?: Element | null; __landedBtn?: HTMLButtonElement };
        return !!w.__pressTarget && w.__pressTarget.closest("button") === w.__landedBtn;
      }),
      "the press landed on the landed card's Approve",
    ).toBe(true);
    expect(net.patches(), "the click that arrived inside the gate decided nothing").toHaveLength(0);
    // And the gate does end: a click after 400 ms goes through.
    await approveButtons(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
  });
});
