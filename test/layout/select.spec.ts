import type { Locator, Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { boxOf, isPhoneProject, openManage } from "./helpers";
import {
  CURATION_DAYS,
  LONG_NAME,
  FIXTURE_EVENT_ID,
  FIXTURE_TZ,
  curationPhotos,
  fixturePhoto,
  manageScenario,
} from "../../src/test/layoutFixtures";
import { PAGE_DELETE_TYPED_MIN } from "../../src/lib/review/library";

// Feature 013 Phase A, written before the code (design §9c): select all shown,
// the 48-card page and the settle interval, the day control, all matching,
// keyset "Load more", and the phone's invariance.
//
// `curation`: 30 waiting; 220 approved over three local days in America/Chicago
// (147 on the TV, 80 + 70 + 70); 60 rejected (30 on each of the last two days).
// The Library holds 280 and shows 48; the slideshow section 147 and shows 16.
// `bigqueue`: 120 waiting, 48 given to the page. Pending photos are Guest 0 ...,
// the curation photos Guest 3000 ....

test.use({ timezoneId: FIXTURE_TZ });

const PHOTOS_CHANNEL = `manage-photos-${FIXTURE_EVENT_ID}`;
const desktopOnly = () => test.skip(isPhoneProject(test.info().project.name));
const phoneOnly = () => test.skip(!isPhoneProject(test.info().project.name));

const section = (page: Page, re: RegExp) => page.locator("section").filter({ hasText: re });
const nr = (page: Page) => section(page, /^Needs review · /);
const tv = (page: Page) => section(page, /^On the TV · /);
const lib = (page: Page) => section(page, /^Library · /);
const grids = { "Needs review": nr, "the slideshow section": tv, "the Library": lib } as const;

const toolbar = (sec: Locator) => sec.getByRole("toolbar");
const picks = (sec: Locator) => sec.getByRole("button", { name: "Select photo" });
const selectAllShown = (sec: Locator) => sec.getByRole("button", { name: "Select all shown" });
const offer = (sec: Locator) => sec.getByRole("button", { name: /^Select all \d+ matching$/ });
const cardImages = (sec: Locator) => sec.locator("img:visible");
const alts = (sec: Locator) => cardImages(sec).evaluateAll((els) => els.map((e) => (e as HTMLImageElement).alt));
const guestNumbers = async (sec: Locator) => (await alts(sec)).map((a) => Number(a.replace("Guest ", "")));

const joinedPhotos = (net: Net) => net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && !j.refused).length;

/** Lazy images are fetched only near the viewport; a row that needs them all asks for them. */
async function loadImages(sec: Locator, expected?: number) {
  await sec.locator("img").evaluateAll((els) => els.forEach((e) => ((e as HTMLImageElement).loading = "eager")));
  await expect
    .poll(() =>
      cardImages(sec).evaluateAll(
        (els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).length,
      ),
    )
    .toBe(expected ?? (await cardImages(sec).count()));
}

/** A box in the document's coordinates, so a scroll between two looks does not count as a move. */
const docBox = (l: Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
  });

/** The Library's search box, by its accessible name (Feature 013 §16b). */
const searchBox = (page: Page) => lib(page).getByLabel("Search by uploader name", { exact: true });

/** WCAG contrast of an element's text colour against the background of its closest `ancestor`. */
const contrastAgainst = (l: Locator, ancestor: string) =>
  l.evaluate((el, sel) => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const bg = el.closest(sel) as HTMLElement;
    const a = lum(rgb(getComputedStyle(el).color));
    const b = lum(rgb(getComputedStyle(bg).backgroundColor));
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  }, ancestor);

const libraryControl = (page: Page, value: string) =>
  lib(page).locator("select").filter({ has: page.locator(`option[value="${value}"]`) });

async function enterSelectMode(page: Page) {
  await lib(page).getByRole("button", { name: "Select", exact: true }).click();
}

/** Every Library read that pages through photos (not counts, not the day edges), with its query. */
const libraryListReads = (net: Net) =>
  net.requests.filter(
    (r) =>
      r.method === "GET" &&
      r.path === "/rest/v1/photos" &&
      r.query.includes("status=neq.pending") &&
      /[?&]limit=48(&|$)/.test(r.query),
  );
const slideshowListReads = (net: Net) =>
  net.requests.filter(
    (r) =>
      r.method === "GET" &&
      r.path === "/rest/v1/photos" &&
      r.query.includes("in_slideshow=eq.true") &&
      r.query.includes("status=eq.approved") &&
      /[?&]limit=16(&|$)/.test(r.query),
  );
const heads = (net: Net) => net.requests.filter((r) => r.method === "HEAD" && r.path === "/rest/v1/photos");

// ---------------------------------------------------------------------------

test.describe("US-61 (P3): the 48-card page", () => {
  test.beforeEach(desktopOnly);

  test("Needs review shows 48 cards and 'Load 48 more'", async ({ page, net }) => {
    await openManage(page, net, "bigqueue");
    await expect(nr(page).getByRole("button", { name: "Approve", exact: true })).toHaveCount(48);
    await expect(nr(page).getByRole("button", { name: "Load 48 more" })).toBeVisible();
  });

  test("'Load 48 more' appends 48, and the read asks for 48", async ({ page, net }) => {
    await openManage(page, net, "bigqueue");
    await nr(page).getByRole("button", { name: "Load 48 more" }).click();
    await expect(nr(page).getByRole("button", { name: "Approve", exact: true })).toHaveCount(96);
    expect(net.requests.some((r) => r.query.includes("status=eq.pending") && /[?&]limit=48(&|$)/.test(r.query))).toBe(true);
  });

  test("the top-up of an emptied grid loads 48", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "bigqueue");
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const held = manageScenario("bigqueue").needsReview.items;
    expect(held).toHaveLength(48);
    for (const p of held) {
      const row = net.scenario.db.find((r) => r.id === p.id)!;
      row.status = "approved";
      row.in_slideshow = true;
      net.realtime.pushChange("UPDATE", { ...row });
    }
    // Photos 48-119 are still waiting: the next 48 arrive by themselves.
    await expect(nr(page).getByAltText("Guest 95", { exact: true })).toBeVisible();
    expect(await guestNumbers(nr(page))).toEqual(Array.from({ length: 48 }, (_, i) => 48 + i));
  });

  test("the Library shows 48 and 'Load 48 more' appends 48", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(lib(page).getByRole("button", { name: "Load 48 more" })).toBeVisible();
    await expect(lib(page).locator("img:visible")).toHaveCount(48);
    await lib(page).getByRole("button", { name: "Load 48 more" }).click();
    await expect(lib(page).locator("img:visible")).toHaveCount(96);
    expect(libraryListReads(net).length).toBeGreaterThanOrEqual(1);
  });
});

test.describe("US-60 (P4): Select all shown", () => {
  test.beforeEach(desktopOnly);

  test("with two cards' images held and one failed: 45 selected, 3 haven't loaded; once they load, they are selected", async ({ page, net }) => {
    const release = net.holdImages(/-(5|6)\.svg$/);
    net.failImages(true, /-7\.svg$/);
    await openManage(page, net, "bigqueue");
    await expect(nr(page).getByRole("button", { name: "Approve", exact: true })).toHaveCount(48);
    await loadImages(nr(page), 45);
    await selectAllShown(nr(page)).click();
    await expect(toolbar(nr(page)).getByText("45 selected", { exact: true })).toBeVisible();
    await expect(toolbar(nr(page)).getByText(/3 not loaded/)).toBeVisible();
    // The three cards left out are the held and the failed ones.
    const selected = await nr(page).locator(".pick.on").count();
    expect(selected).toBe(45);
    release();
    await loadImages(nr(page), 47);
    await selectAllShown(nr(page)).click();
    await expect(toolbar(nr(page)).getByText("47 selected", { exact: true })).toBeVisible();
    await expect(toolbar(nr(page)).getByText(/1 not loaded/)).toBeVisible();
    net.failImages(false);
  });

  for (const [name, grid, n] of [
    ["Needs review", nr, 30],
    ["the slideshow section", tv, 16],
    ["the Library", lib, 48],
  ] as const) {
    test(`${name}: selects every loaded card`, async ({ page, net }) => {
      await openManage(page, net, "curation");
      if (grid === lib) await enterSelectMode(page);
      await loadImages(grid(page));
      await selectAllShown(grid(page)).click();
      await expect(toolbar(grid(page)).getByText(`${n} selected`, { exact: true })).toBeVisible();
      await expect(grid(page).locator(".pick.on")).toHaveCount(n);
      await expect(toolbar(grid(page)).getByText(/not loaded/)).toHaveCount(0);
    });
  }

  test("Needs review: untick one, and the bulk action applies to the rest, by id", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await loadImages(nr(page));
    await selectAllShown(nr(page)).click();
    await picks(nr(page)).nth(3).click();
    await expect(toolbar(nr(page)).getByText("29 selected", { exact: true })).toBeVisible();
    await toolbar(nr(page)).getByRole("button", { name: "Approve selected" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    const q = new URLSearchParams(net.patches()[0].query);
    const ids = q.get("id")!.replace(/^in\.\(/, "").replace(/\)$/, "").split(",");
    expect(ids).toHaveLength(29);
    expect(ids).not.toContain("p00003");
    expect(q.get("status")).toBe("eq.pending");
  });
});

test.describe("US-60 (P6): the selection row never moves the grid", () => {
  test.beforeEach(desktopOnly);

  for (const [name, grid] of Object.entries(grids)) {
    test(`${name}: the first card's box is identical before a tick, after it, after Select all shown and after Clear`, async ({ page, net }) => {
      await openManage(page, net, "curation");
      if (grid === lib) await enterSelectMode(page);
      await loadImages(grid(page));
      const box = async () => ({ pick: await docBox(picks(grid(page)).first()), img: await docBox(cardImages(grid(page)).first()) });
      const before = await box();
      await picks(grid(page)).first().click();
      await expect(toolbar(grid(page)).getByText("1 selected", { exact: true })).toBeVisible();
      expect(await box(), "after one tick").toEqual(before);
      await selectAllShown(grid(page)).click();
      await expect(toolbar(grid(page)).getByText(/^\d\d+ selected$/)).toBeVisible();
      expect(await box(), "after Select all shown").toEqual(before);
      await toolbar(grid(page)).getByRole("button", { name: "Clear" }).click();
      await expect(grid(page).locator(".pick.on")).toHaveCount(0);
      expect(await box(), "after Clear").toEqual(before);
    });
  }

  test("the row is the same height whatever it holds", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await loadImages(nr(page));
    const h = async () => (await boxOf(toolbar(nr(page)))).height;
    const idle = await h();
    await picks(nr(page)).first().click();
    expect(await h()).toBe(idle);
    await selectAllShown(nr(page)).click();
    expect(await h()).toBe(idle);
  });
});

test.describe("US-61 (P6): a card that slides ignores clicks for 400 ms", () => {
  test.beforeEach(desktopOnly);

  test("Needs review: a card decided elsewhere; a click on the card that slid into its place at ~100 ms does nothing, at ~500 ms it acts", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "curation");
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const row = net.scenario.db.find((r) => r.id === "p00000")!;
    row.status = "approved";
    row.in_slideshow = true;
    net.realtime.pushChange("UPDATE", { ...row });
    await expect(nr(page).getByAltText("Guest 0", { exact: true })).toHaveCount(0);
    await page.waitForTimeout(100);
    await nr(page).getByRole("button", { name: "Approve", exact: true }).first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms after the grid moved").toHaveLength(0);
    await page.waitForTimeout(300);
    await nr(page).getByRole("button", { name: "Approve", exact: true }).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(new URLSearchParams(net.patches()[0].query).get("id")).toBe("eq.p00001");
  });

  test("Needs review: the person's own Approve, then a second click where it was ~100 ms after the response: one write", async ({ page, net }) => {
    await openManage(page, net, "curation");
    const approve = nr(page).getByRole("button", { name: "Approve", exact: true });
    await approve.first().click();
    await expect(nr(page).getByAltText("Guest 0", { exact: true })).toHaveCount(0);
    await page.waitForTimeout(100);
    await approve.first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "the second click landed on the photo that slid under it").toHaveLength(1);
    expect(new URLSearchParams(net.patches()[0].query).get("id")).toBe("eq.p00000");
    await page.waitForTimeout(300);
    await approve.first().click();
    await expect.poll(() => net.patches().length).toBe(2);
  });

  test("Needs review: the selection box is ignored too", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "curation");
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const row = net.scenario.db.find((r) => r.id === "p00000")!;
    row.status = "approved";
    net.realtime.pushChange("UPDATE", { ...row });
    await expect(nr(page).getByAltText("Guest 0", { exact: true })).toHaveCount(0);
    await page.waitForTimeout(100);
    await picks(nr(page)).first().click();
    await page.waitForTimeout(150);
    await expect(nr(page).locator(".pick.on")).toHaveCount(0);
    await page.waitForTimeout(300);
    await picks(nr(page)).first().click();
    await expect(nr(page).locator(".pick.on")).toHaveCount(1);
  });

  test("the slideshow section: Take off TV, same rule", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "curation");
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const first = manageScenario("curation").slideshow.items[0];
    const row = net.scenario.db.find((r) => r.id === first.id)!;
    row.in_slideshow = false;
    net.realtime.pushChange("UPDATE", { ...row });
    await expect(tv(page).getByAltText(first.uploader_name!, { exact: true })).toHaveCount(0);
    await page.waitForTimeout(100);
    await tv(page).getByRole("button", { name: "Take off TV" }).first().click();
    await page.waitForTimeout(150);
    expect(net.patches()).toHaveLength(0);
    await page.waitForTimeout(300);
    await tv(page).getByRole("button", { name: "Take off TV" }).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
  });

  test("the Library: a card that stops matching elsewhere, same rule", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "curation");
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    await page.waitForLoadState("networkidle"); // the page's own first read has landed
    const first = manageScenario("curation").library.items[0];
    // Sent back to waiting elsewhere: it leaves the Library.
    const row = net.scenario.db.find((r) => r.id === first.id)!;
    row.status = "pending";
    row.in_slideshow = false;
    net.realtime.pushChange("UPDATE", { ...row });
    await expect(lib(page).getByAltText(first.uploader_name!, { exact: true })).toHaveCount(0);
    await page.waitForTimeout(100);
    await lib(page).locator(".card").first().getByRole("button").first().click();
    await page.waitForTimeout(150);
    expect(net.patches()).toHaveLength(0);
    await page.waitForTimeout(300);
    await lib(page).locator(".card").first().getByRole("button").first().click();
    await expect.poll(() => net.patches().length).toBe(1);
  });
});

// ---------------------------------------------------------------------------

test.describe("US-62 (P5): the day control", () => {
  test.beforeEach(desktopOnly);
  const dayControl = (page: Page) => lib(page).getByLabel("Uploaded", { exact: true });
  const optionValues = (page: Page) => dayControl(page).locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

  test("lists 'Any day' and the three days, in order", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(dayControl(page).locator("option")).toHaveCount(4);
    expect(await optionValues(page)).toEqual(["", ...CURATION_DAYS]);
    await expect(dayControl(page).locator("option").first()).toHaveText(/Any day/);
  });

  test("choosing a day sends created_at gte and lt at its local midnights, and the count and cards follow", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(dayControl(page).locator("option")).toHaveCount(4);
    const before = net.requests.length;
    await dayControl(page).selectOption("2026-12-05");
    // Chicago is UTC-6 on 5 December.
    await expect(page.getByText("Library · 100", { exact: true })).toBeVisible();
    const reads = net.requests.slice(before).filter((r) => r.method === "GET" && /[?&]limit=48(&|$)/.test(r.query));
    expect(reads).toHaveLength(1);
    const q = new URLSearchParams(reads[0].query);
    expect(q.getAll("created_at")).toEqual(["gte.2026-12-05T06:00:00.000Z", "lt.2026-12-06T06:00:00.000Z"]);
    // Photos 3080-3179 belong to that day; the page shows its newest 48.
    const numbers = await guestNumbers(lib(page));
    expect(numbers).toHaveLength(48);
    expect(numbers.every((n) => n >= 3080 && n <= 3179)).toBe(true);
    await expect(lib(page).getByText("Showing 1–48 of 100")).toBeVisible();
  });

  test("the day is applied with the other filters, and 'Any day' takes it off", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(dayControl(page).locator("option")).toHaveCount(4);
    await dayControl(page).selectOption("2026-12-04");
    await expect(page.getByText("Library · 80", { exact: true })).toBeVisible();
    await libraryControl(page, "yes").selectOption("yes");
    await expect(page.getByText("Library · 54", { exact: true })).toBeVisible(); // 80 approved, 54 of them on the TV (k % 3 != 2)
    await dayControl(page).selectOption("");
    await expect(page.getByText("Library · 147", { exact: true })).toBeVisible();
  });

  test("a day whose first photo arrives after the page opened is offered when the control is next focused", async ({ page, net }) => {
    const s = manageScenario("curation");
    const from = "2026-12-06T06:00:00.000Z"; // Chicago midnight starting 6 Dec
    const later = s.db.filter((p) => p.status !== "pending" && p.created_at >= from);
    net.scenario = { db: s.db.filter((p) => !later.includes(p)), event: s.event as unknown as Record<string, unknown> };
    await page.goto("/fixtures/manage?s=curation", { waitUntil: "domcontentloaded" });
    const control = lib(page).getByLabel("Uploaded", { exact: true });
    await expect(control.locator("option")).toHaveCount(3);
    net.scenario.db.push(...later);
    await control.focus();
    await expect(control.locator("option")).toHaveCount(4);
    expect(await control.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).toEqual(["", ...CURATION_DAYS]);
  });
});

// ---------------------------------------------------------------------------

test.describe("US-63: all matching", () => {
  test.beforeEach(desktopOnly);

  /** Select mode, slideshow filter, every shown card selected, then "all matching". */
  async function pickAllMatching(
    page: Page,
    filter?: { slideshow?: string; status?: string; count: number },
  ) {
    await enterSelectMode(page);
    if (filter?.status) await libraryControl(page, "rejected").selectOption(filter.status);
    if (filter?.slideshow) await libraryControl(page, "yes").selectOption(filter.slideshow);
    if (filter) await expect(page.getByText(`Library · ${filter.count}`, { exact: true })).toBeVisible();
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await offer(lib(page)).click();
  }
  const allSelected = (page: Page, n: number) => toolbar(lib(page)).getByText(`All ${n} matching selected`, { exact: true });

  test("'Select all 280 matching' appears only once every shown card is selected and more match", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await loadImages(lib(page));
    await expect(offer(lib(page))).toHaveCount(0);
    await picks(lib(page)).first().click();
    await expect(offer(lib(page))).toHaveCount(0);
    await selectAllShown(lib(page)).click();
    await expect(offer(lib(page))).toHaveText("Select all 280 matching");
    await picks(lib(page)).nth(5).click();
    await expect(offer(lib(page))).toHaveCount(0);
  });

  test("it is not offered when everything that matches is shown", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await libraryControl(page, "rejected").selectOption("rejected"); // 60 rejected, 48 shown: offered
    await expect(page.getByText("Library · 60", { exact: true })).toBeVisible();
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await expect(offer(lib(page))).toHaveText("Select all 60 matching");
    await lib(page).getByRole("button", { name: "Load 48 more" }).click();
    await expect(cardImages(lib(page))).toHaveCount(60);
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await expect(toolbar(lib(page)).getByText("60 selected", { exact: true })).toBeVisible();
    await expect(offer(lib(page))).toHaveCount(0);
  });

  test("never in Needs review or the slideshow section", async ({ page, net }) => {
    await openManage(page, net, "bigqueue");
    await loadImages(nr(page));
    await selectAllShown(nr(page)).click();
    await expect(toolbar(nr(page)).getByText("48 selected", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /matching/ })).toHaveCount(0);
    await openManage(page, net, "curation");
    await loadImages(tv(page));
    await selectAllShown(tv(page)).click();
    await expect(page.getByRole("button", { name: /matching/ })).toHaveCount(0);
  });

  test("not for a co-approver, who keeps Select all shown", async ({ page, net }) => {
    const s = manageScenario("curation");
    net.scenario = { db: s.db, event: s.event as unknown as Record<string, unknown> };
    await page.goto("/fixtures/manage?s=curation&role=approver", { waitUntil: "domcontentloaded" });
    await enterSelectMode(page);
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await expect(toolbar(lib(page)).getByText("48 selected", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /matching/ })).toHaveCount(0);
    // And no Delete: the page-level actions are the co-approver's own.
    await expect(toolbar(lib(page)).getByRole("button", { name: "Delete" })).toHaveCount(0);
    // US-65: nor anywhere else in the Library section, and no "Select all N matching" to reach one.
    await expect(lib(page).getByRole("button", { name: "Delete" })).toHaveCount(0);
    await expect(offer(lib(page))).toHaveCount(0);
  });

  test("with all matching selected the owner's row offers Remove, Reject and Delete, with the note (P1, US-65)", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    await expect(allSelected(page, 280)).toBeVisible();
    const t = toolbar(lib(page));
    await expect(t.getByRole("button")).toHaveText(["Select all shown", "Clear", "Take off TV", "Reject", "Delete"]);
    await expect(t.getByText("To put photos on the TV, select them on the page.")).toBeVisible();
    for (const name of ["Approve", "Put back on TV", "Restore"]) {
      await expect(t.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
    }
  });

  test("the status 'Rejected' hides both; 'Slideshow: Not in' hides Remove", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { status: "rejected", count: 60 });
    await expect(allSelected(page, 60)).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button", { name: /^(Take off TV|Reject)$/ })).toHaveCount(0);
    await page.reload();
    await pickAllMatching(page, { slideshow: "no", count: 133 });
    // 73 approved and off the TV, and the 60 rejected.
    await expect(allSelected(page, 133)).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button", { name: "Reject" })).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button", { name: "Take off TV" })).toHaveCount(0);
  });

  test("cancel on the confirmation sends nothing", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    const messages: string[] = [];
    page.once("dialog", (d) => {
      messages.push(d.message());
      void d.dismiss();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect.poll(() => messages.length).toBe(1);
    expect(messages[0]).toMatch(/^Take 147 photos off the TV\? \(In the slideshow\.\) /);
    await page.waitForTimeout(300);
    expect(net.patches()).toHaveLength(0);
    await expect(allSelected(page, 147)).toBeVisible();
  });

  test("accepting sends exactly one PATCH: the event first, the filters, the expected status, a count, no id list", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    await page.waitForTimeout(300);
    expect(net.patches()).toHaveLength(1);
    const p = net.patches()[0];
    const q = new URLSearchParams(p.query);
    expect([...q.keys()][0]).toBe("event_id");
    expect(q.get("event_id")).toBe(`eq.${FIXTURE_EVENT_ID}`);
    expect(q.getAll("status")).toEqual(["neq.pending", "eq.approved"]);
    expect(q.getAll("in_slideshow")).toContain("eq.true");
    expect(q.has("id")).toBe(false);
    expect(p.prefer).toContain("count=exact");
    expect(p.body).toEqual({ in_slideshow: false });
    // The fake applied it to the TV's photos only, and to nobody else.
    const tvPhotos = curationPhotos().approved.filter((x) => x.in_slideshow).map((x) => x.id);
    expect(net.scenario.db.filter((x) => x.in_slideshow).map((x) => x.id)).toEqual([]);
    expect(net.scenario.db.filter((x) => x.status === "approved" && tvPhotos.includes(x.id))).toHaveLength(147);
  });

  test("Reject sends the rejection, expecting approved, over the day's photos only", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(lib(page).getByLabel("Uploaded", { exact: true }).locator("option")).toHaveCount(4);
    await lib(page).getByLabel("Uploaded", { exact: true }).selectOption("2026-12-04");
    await expect(page.getByText("Library · 80", { exact: true })).toBeVisible();
    await pickAllMatching(page);
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Reject" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    const q = new URLSearchParams(net.patches()[0].query);
    expect(q.getAll("created_at")).toEqual(["gte.2026-12-04T06:00:00.000Z", "lt.2026-12-05T06:00:00.000Z"]);
    expect(q.getAll("status")).toEqual(["neq.pending", "eq.approved"]);
    expect(net.patches()[0].body).toEqual({ status: "rejected", in_slideshow: false });
    await expect(page.getByRole("alert").getByText("Rejected 80 photos.")).toBeVisible();
    // Day 1's 80 are rejected; days 2 and 3 are untouched.
    expect(net.scenario.db.filter((x) => x.status === "rejected")).toHaveLength(60 + 80);
  });

  test("the confirmation counts the rows the action applies to: Reject under the default filters names only the approved", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    const messages: string[] = [];
    page.once("dialog", (d) => {
      messages.push(d.message());
      void d.accept();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Reject" }).click();
    await expect.poll(() => messages.length).toBe(1);
    // 280 match; 60 are already rejected.
    expect(messages[0]).toMatch(/^Reject 220 photos\? /);
    expect(messages[0]).toContain("(60 of the 280 matching already are.)");
    await expect(page.getByRole("alert").getByText("Rejected 220 photos.", { exact: true })).toBeVisible();
    await expect(page.getByText(/had already changed/)).toHaveCount(0);
  });

  test("the confirmation counts the rows the action applies to: Remove names only rows in the slideshow", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    const messages: string[] = [];
    page.once("dialog", (d) => {
      messages.push(d.message());
      void d.dismiss();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect.poll(() => messages.length).toBe(1);
    expect(messages[0]).toMatch(/^Take 147 photos off the TV\? /);
    expect(messages[0]).toContain("(133 of the 280 matching already are.)");
    expect(net.patches()).toHaveLength(0);
  });

  test("the result sentence: equal", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect(page.getByRole("alert").getByText("Took 147 photos off the TV.", { exact: true })).toBeVisible();
  });

  test("the result sentence: fewer changed than confirmed", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    page.once("dialog", (d) => {
      // Someone else takes seven off the TV while the confirmation is open.
      for (const p of net.scenario.db.filter((x) => x.in_slideshow).slice(0, 7)) p.in_slideshow = false;
      void d.accept();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect(page.getByRole("alert").getByText("Took 140 photos off the TV; 7 had already changed.", { exact: true })).toBeVisible();
  });

  test("the result sentence: more changed than confirmed", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    page.once("dialog", (d) => {
      net.scenario.db.push(...[1, 2, 3].map((n) => fixturePhoto(5000 + n, { status: "approved", in_slideshow: true })));
      void d.accept();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect(page.getByRole("alert").getByText("Took 150 photos off the TV; 3 more had matched by then.", { exact: true })).toBeVisible();
  });

  test("a failed write says so and keeps the selection, so a retry is one click", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    net.failPhotoWrites();
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect(page.getByRole("alert").getByText(/Couldn.t save those changes/)).toBeVisible();
    await expect(allSelected(page, 147)).toBeVisible();
    expect(net.scenario.db.filter((x) => x.in_slideshow)).toHaveLength(147);
    net.failPhotoWrites(false);
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect(page.getByRole("alert").getByText("Took 147 photos off the TV.", { exact: true })).toBeVisible();
  });

  test("afterwards: one first-page read each for the Library and the slideshow, the counts refresh, and a reloaded card ignores a click at ~100 ms", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    const libReads = libraryListReads(net).length;
    const tvReads = slideshowListReads(net).length;
    const headReads = heads(net).length;
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    await expect(page.getByText("On the TV · 0", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect.poll(() => libraryListReads(net).length - libReads).toBe(1);
    await expect.poll(() => slideshowListReads(net).length - tvReads).toBe(1);
    expect(heads(net).length).toBeGreaterThan(headReads);
    // Both reads are first pages: no cursor.
    for (const r of [...libraryListReads(net).slice(libReads), ...slideshowListReads(net).slice(tvReads)]) {
      expect(new URLSearchParams(r.query).has("or")).toBe(false);
    }
    // The selection is gone and the Library shows its first page again.
    await expect(toolbar(lib(page)).getByText(/\d+ selected|matching selected/)).toHaveCount(0);
    await expect(toolbar(lib(page)).getByText("Nothing selected", { exact: true })).toBeVisible();
    await expect(tv(page).getByText("Nothing is live yet.")).toBeVisible();
    await expect(page.getByRole("alert").getByText(/off the TV/)).toBeVisible();
  });

  test("a click on a reloaded card at ~100 ms is ignored, and taken at ~500 ms", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    const release = net.holdListReads();
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    release();
    // Old cards say "Take off TV"; "Add back" is the reloaded page's.
    const add = lib(page).getByRole("button", { name: "Put back on TV" }).first();
    await expect(add).toBeVisible();
    await page.waitForTimeout(100);
    await add.click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms into the reloaded cards' life").toHaveLength(1);
    await page.waitForTimeout(300);
    await add.click();
    await expect.poll(() => net.patches().length).toBe(2);
  });

  test("T4.8: while the re-read is held, a change of any filter leaves no action buttons in the row until the person selects again", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(page.getByLabel("Uploaded", { exact: true }).locator("option")).toHaveCount(4);
    await enterSelectMode(page);
    await loadImages(lib(page));
    const release = net.holdListReads();
    const t = toolbar(lib(page));
    const again = async () => {
      await selectAllShown(lib(page)).click();
      await offer(lib(page)).click();
      await expect(t.getByRole("button", { name: "Reject" })).toBeVisible();
    };
    // `within` is short for the search: it must clear on the keystroke, not at the
    // 350 ms commit (T4.9 item 2).
    const noActions = async (what: string, within = 5000) => {
      await expect(t.getByRole("button"), what).toHaveText(["Select all shown"], { timeout: within });
      await expect(t.getByText(/\d+ selected|matching selected/), what).toHaveCount(0, { timeout: within });
    };
    await again();
    await libraryControl(page, "approved").selectOption("approved");
    await noActions("status");
    await again();
    await libraryControl(page, "yes").selectOption("yes");
    await noActions("slideshow");
    await again();
    await libraryControl(page, "oldest").selectOption("oldest");
    await noActions("sort");
    await again();
    await page.getByLabel("Uploaded", { exact: true }).selectOption("2026-12-05");
    await noActions("day");
    await again();
    await searchBox(page).pressSequentially("G");
    // At once, not at the 350 ms commit.
    await noActions("search", 200);
    expect(net.patches()).toHaveLength(0);
    release();
  });

  test("T4.9: a filter changed while the action's count is being read cancels it: no dialog, no write", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(page.getByLabel("Uploaded", { exact: true }).locator("option")).toHaveCount(4);
    await pickAllMatching(page);
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const release = net.holdCountReads();
    await toolbar(lib(page)).getByRole("button", { name: "Reject" }).click();
    await libraryControl(page, "approved").selectOption("approved");
    release();
    await page.waitForTimeout(600);
    expect(dialogs, "no confirmation for filters that are no longer on screen").toBe(0);
    expect(net.patches()).toHaveLength(0);
  });

  test("T4.10: typing in the search while the action's count is read cancels it: no dialog, no write", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const release = net.holdCountReads();
    await toolbar(lib(page)).getByRole("button", { name: "Reject" }).click();
    await searchBox(page).pressSequentially("G");
    release(); // inside the search's 350 ms commit
    await page.waitForTimeout(600);
    expect(dialogs, "no confirmation once all matching has ended").toBe(0);
    expect(net.patches()).toHaveLength(0);
  });

  test("T4.8: the offer counts loaded photos: with nothing forced to load, Select all shown then Select all N matching", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await expect
      .poll(() => cardImages(lib(page)).evaluateAll((els) => els.filter((e) => (e as HTMLImageElement).complete && (e as HTMLImageElement).naturalWidth > 0).length))
      .toBeGreaterThan(0);
    await selectAllShown(lib(page)).click();
    await expect(offer(lib(page))).toHaveText("Select all 280 matching");
  });

  test("T4.8: Remove under the default filters carries in_slideshow=eq.true, and nothing 'more had matched'", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Take off TV" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    const q = new URLSearchParams(net.patches()[0].query);
    expect(q.getAll("in_slideshow")).toEqual(["eq.true"]);
    await expect(page.getByRole("alert").getByText("Took 147 photos off the TV.", { exact: true })).toBeVisible();
    await expect(page.getByText(/more had matched/)).toHaveCount(0);
  });

  test("T4.8: the P1 note is not cut off, and the day control's help text is shown", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(lib(page).getByText("Days are in this device's local time.")).toBeVisible();
    await pickAllMatching(page);
    const note = toolbar(lib(page)).getByText("To put photos on the TV, select them on the page.");
    await expect(note).toBeVisible();
    expect(await note.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  });

  test("a filter change ends the all-matching selection", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    await expect(allSelected(page, 280)).toBeVisible();
    await libraryControl(page, "yes").selectOption("yes");
    await expect(page.getByText("Library · 147", { exact: true })).toBeVisible();
    await expect(toolbar(lib(page)).getByText(/matching selected/)).toHaveCount(0);
    await expect(toolbar(lib(page)).getByText(/\d+ selected/)).toHaveCount(0);
    expect(net.patches()).toHaveLength(0);
  });

  test("unticking one card ends it: the selection becomes the cards shown, less that one", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    await picks(lib(page)).nth(2).click();
    await expect(toolbar(lib(page)).getByText(/matching selected/)).toHaveCount(0);
    await expect(toolbar(lib(page)).getByText("47 selected", { exact: true })).toBeVisible();
    await expect(offer(lib(page))).toHaveCount(0);
  });

  test("a search with % and _ is sent escaped, and matches literally", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await searchBox(page).fill("50%_x");
    await expect
      .poll(() => net.requests.some((r) => new URLSearchParams(r.query).get("uploader_name")?.startsWith("ilike.")))
      .toBe(true);
    const r = net.requests.find((x) => new URLSearchParams(x.query).get("uploader_name")?.startsWith("ilike."))!;
    expect(new URLSearchParams(r.query).get("uploader_name")).toBe("ilike.%50\\%\\_x%");
    await expect(page.getByText("Library · 0", { exact: true })).toBeVisible();
  });
});

// ---------------------------------------------------------------------------

test.describe("US-65: delete all matching (Phase B)", () => {
  test.beforeEach(desktopOnly);

  const rejectedIds = () => curationPhotos().rejected.map((p) => p.id).sort(); // 60: two chunks of 50 and 10

  async function pickAll(page: Page, filter?: { status?: string; slideshow?: string; count: number }) {
    await enterSelectMode(page);
    if (filter?.status) await libraryControl(page, "rejected").selectOption(filter.status);
    if (filter?.slideshow) await libraryControl(page, "yes").selectOption(filter.slideshow);
    if (filter) await expect(page.getByText(`Library · ${filter.count}`, { exact: true })).toBeVisible();
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await offer(lib(page)).click();
  }
  const allSelected = (page: Page, n: number) => toolbar(lib(page)).getByText(`All ${n} matching selected`, { exact: true });
  const deleteButton = (page: Page) => toolbar(lib(page)).getByRole("button", { name: "Delete", exact: true });

  /** Answers the next dialog (null dismisses it) and records what it was. */
  function answer(page: Page, typed: string | null) {
    const seen: { type: string; message: string }[] = [];
    page.once("dialog", (d) => {
      seen.push({ type: d.type(), message: d.message() });
      if (typed === null) void d.dismiss();
      else void d.accept(typed);
    });
    return seen;
  }

  const photosDeletes = (net: Net) => net.requests.filter((r) => r.method === "DELETE" && r.path === "/rest/v1/photos");
  const storageRemoves = (net: Net, bucket: string) =>
    net.requests.filter((r) => r.method === "DELETE" && r.path === `/storage/v1/object/${bucket}`);
  const prefixesOf = (r: { body: unknown }) => (r.body as { prefixes: string[] }).prefixes;
  const reservationReads = (net: Net) => net.requests.filter((r) => r.path === "/rest/v1/photo_originals");
  const matchingReads = (net: Net) =>
    net.requests.filter((r) => r.method === "GET" && r.path === "/rest/v1/photos" && /[?&]limit=500(&|$)/.test(r.query));
  const rechecks = (net: Net) =>
    net.requests.filter(
      (r) => r.method === "GET" && r.path === "/rest/v1/photos" && new URLSearchParams(r.query).get("id")?.startsWith("in."),
    );
  const nothingDeleteRelated = (net: Net) => {
    expect(reservationReads(net), "no reservations read").toHaveLength(0);
    expect(storageRemoves(net, "photos"), "no Storage call").toHaveLength(0);
    expect(storageRemoves(net, "originals"), "no Storage call").toHaveLength(0);
    expect(photosDeletes(net), "no photos DELETE").toHaveLength(0);
  };
  const beforeUnloadPrevented = (page: Page) =>
    page.evaluate(() => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });

  test("under 'Rejected', all matching offers Delete only (with Select all shown and Clear)", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    await expect(allSelected(page, 60)).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button")).toHaveText(["Select all shown", "Clear", "Delete"]);
  });

  test("the prompt names the count, the filters, the originals, 'cannot be undone' and the number to type; dismissing it sends nothing and keeps the selection", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    const seen = answer(page, null);
    await deleteButton(page).click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0].type).toBe("prompt");
    expect(seen[0].message).toContain("Permanently delete 60 photos (Rejected)?");
    expect(seen[0].message).toContain("Their original files are deleted too");
    expect(seen[0].message).toContain("This cannot be undone");
    expect(seen[0].message).toContain("Type 60 to delete them.");
    expect(seen[0].message, "none of the rejected are on the TV").not.toMatch(/on the TV now/);
    await page.waitForTimeout(300);
    nothingDeleteRelated(net);
    await expect(allSelected(page, 60)).toBeVisible();
  });

  test("typing 59: nothing is deleted, it says why, and the selection stays", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    const seen = answer(page, "59");
    await deleteButton(page).click();
    await expect(page.getByRole("alert").getByText("Nothing was deleted: the number typed didn't match.", { exact: true })).toBeVisible();
    expect(seen).toHaveLength(1);
    await page.waitForTimeout(300);
    nothingDeleteRelated(net);
    await expect(allSelected(page, 60)).toBeVisible();
    expect(net.scenario.db.filter((p) => p.status === "rejected")).toHaveLength(60);
  });

  test("under the default filters the prompt says 147 of the 280 are on the TV now", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page);
    const seen = answer(page, null);
    await deleteButton(page).click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0].message).toContain("Permanently delete 280 photos (Every photo in the Library)?");
    expect(seen[0].message).toContain("147 of them are on the TV now. Take them off the TV first if the room is watching.");
    expect(seen[0].message).toContain("Type 280 to delete them.");
    await page.waitForTimeout(200);
    nothingDeleteRelated(net);
  });

  test("accepting with 60: read by event, two chunks, progress, the Library locked, and a leave-page prompt only while it runs", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    expect(await beforeUnloadPrevented(page), "no prompt before a run").toBe(false);
    const holdFirst = net.holdPhotoDeletes();
    answer(page, "60");
    await deleteButton(page).click();
    await expect.poll(() => photosDeletes(net).length).toBe(1); // the first chunk's, held
    await expect(toolbar(lib(page)).getByText("Deleting… 0 of 60", { exact: true })).toBeVisible();
    const holdSecond = net.holdPhotoDeletes(); // armed after the first was taken: the second chunk's
    holdFirst();
    await expect(toolbar(lib(page)).getByText("Deleting… 50 of 60", { exact: true })).toBeVisible();
    await expect.poll(() => photosDeletes(net).length).toBe(2);

    // Locked: the search, the four selects, Select / Cancel selection, and every button in the Library.
    await expect(lib(page).locator("input:not([disabled]), select:not([disabled])")).toHaveCount(0);
    await expect(lib(page).locator("button:not([disabled])")).toHaveCount(0);
    expect(await beforeUnloadPrevented(page), "the leave-page prompt while it runs").toBe(true);

    holdSecond();
    await expect(page.getByRole("alert").getByText("Deleted 60 photos.", { exact: true })).toBeVisible();
    expect(await beforeUnloadPrevented(page), "and not after").toBe(false);

    // What was read and sent.
    const first = matchingReads(net)[0];
    const keys = [...new URLSearchParams(first.query).keys()].filter((k) => k !== "select");
    expect(keys[0], "the event is named first").toBe("event_id");
    expect(photosDeletes(net)).toHaveLength(2);
    expect(storageRemoves(net, "photos").map((r) => prefixesOf(r).length)).toEqual([50, 10]);
    const gone = new Set(rejectedIds());
    expect(net.scenario.db.some((p) => gone.has(p.id))).toBe(false);
    expect(net.scenario.db.filter((p) => p.status === "pending")).toHaveLength(30);
    expect(net.scenario.db).toHaveLength(310 - 60);
  });

  test("a rejected photo added after the read is in no Storage body, no DELETE and no re-check, and survives", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    const hold = net.holdPhotoDeletes();
    answer(page, "60");
    await deleteButton(page).click();
    await expect.poll(() => photosDeletes(net).length).toBe(1);
    const late = { ...net.scenario.db.find((p) => p.status === "rejected")!, id: "zz-late-1", storage_path: `${FIXTURE_EVENT_ID}/landscape-9999.svg` };
    net.scenario.db.push(late);
    hold();
    await expect(page.getByRole("alert").getByText("Deleted 60 photos.", { exact: true })).toBeVisible();
    const everything = JSON.stringify(net.requests.filter((r) => r.method !== "GET" || r.query.includes("id=in.")));
    expect(everything).not.toContain("zz-late-1");
    expect(everything).not.toContain("landscape-9999");
    expect(rechecks(net).every((r) => !r.query.includes("zz-late-1"))).toBe(true);
    expect(net.scenario.db.some((p) => p.id === "zz-late-1")).toBe(true);
  });

  test("a photo of the second chunk restored meanwhile is left alone, and the result says so", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    const hold = net.holdPhotoDeletes();
    answer(page, "60");
    await deleteButton(page).click();
    await expect.poll(() => photosDeletes(net).length).toBe(1);
    const restored = rejectedIds()[55]; // in the second chunk
    net.scenario.db.find((p) => p.id === restored)!.status = "approved";
    hold();
    await expect(
      page
        .getByRole("alert")
        .getByText("Deleted 59 photos. 1 had changed or gone since you confirmed, and was left alone.", { exact: true }),
    ).toBeVisible();
    const path = net.scenario.db.find((p) => p.id === restored)!.storage_path;
    expect(JSON.stringify(storageRemoves(net, "photos").map((r) => r.body))).not.toContain(path);
    expect(photosDeletes(net).every((r) => !r.query.includes(restored))).toBe(true);
    expect(net.scenario.db.find((p) => p.id === restored)?.status).toBe("approved");
  });

  test("a photo with a reservation: its original goes first, then the display copy, then the row", async ({ page, net }) => {
    await openManage(page, net, "curation");
    const ids = rejectedIds();
    const withOriginal = curationPhotos().rejected.find((p) => p.id === ids[3])!;
    net.scenario.originals = [{ photo_id: withOriginal.id, original_path: `${FIXTURE_EVENT_ID}/orig-3` }];
    await pickAll(page, { status: "rejected", count: 60 });
    answer(page, "60");
    await deleteButton(page).click();
    await expect(page.getByRole("alert").getByText("Deleted 60 photos.", { exact: true })).toBeVisible();
    const at = (pred: (r: (typeof net.requests)[number]) => boolean) => net.requests.findIndex(pred);
    const reservation = at((r) => r.path === "/rest/v1/photo_originals");
    const original = at((r) => r.method === "DELETE" && r.path === "/storage/v1/object/originals");
    const display = at((r) => r.method === "DELETE" && r.path === "/storage/v1/object/photos");
    const row = at((r) => r.method === "DELETE" && r.path === "/rest/v1/photos");
    expect(reservation).toBeGreaterThan(-1);
    expect(original).toBeGreaterThan(reservation);
    expect(display).toBeGreaterThan(original);
    expect(row).toBeGreaterThan(display);
    expect(prefixesOf(storageRemoves(net, "originals")[0])).toEqual([`${FIXTURE_EVENT_ID}/orig-3`]);
    expect(storageRemoves(net, "originals")).toHaveLength(1);
  });

  test("Storage failing: no photo is deleted, and the red notice groups the Storage error and the not-attempted rest", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    net.failStorageRemove();
    answer(page, "60");
    await deleteButton(page).click();
    const notice = lib(page).getByRole("alert");
    await expect(notice.getByText(/^Deleted 0 of 60 photos\./)).toBeVisible();
    await expect(notice.getByText(/50 photos: Storage error: fixture: storage remove failed/)).toBeVisible();
    await expect(notice.getByText(/10 photos: Not attempted/)).toBeVisible();
    expect(photosDeletes(net)).toHaveLength(0);
    expect(net.scenario.db.filter((p) => p.status === "rejected")).toHaveLength(60);
    // The selection always ends (B8).
    await expect(toolbar(lib(page)).getByText(/matching selected/)).toHaveCount(0);
    await expect(page.getByRole("alert").getByText(/^Deleted \d+ photos\.$/)).toHaveCount(0);
  });

  test("the matching read failing: it says so, shows no prompt, deletes nothing, and the selection stays", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    net.failListReads();
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    await deleteButton(page).click();
    await expect(
      page.getByRole("alert").getByText("Couldn't read those photos. Check your connection and try again. Nothing was deleted.", { exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(300);
    expect(dialogs).toBe(0);
    nothingDeleteRelated(net);
    await expect(allSelected(page, 60)).toBeVisible();
  });

  test("afterwards: one first-page read each for the Library and the slideshow, the counts refresh, all matching ended, and a reloaded card ignores a click at ~100 ms", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    const libReads = libraryListReads(net).length;
    const tvReads = slideshowListReads(net).length;
    const headReads = heads(net).length;
    answer(page, "60");
    await deleteButton(page).click();
    await expect(page.getByRole("alert").getByText("Deleted 60 photos.", { exact: true })).toBeVisible();
    await expect.poll(() => libraryListReads(net).length - libReads).toBe(1);
    await expect.poll(() => slideshowListReads(net).length - tvReads).toBe(1);
    // The count refresh is started without being awaited, so it may not be recorded yet.
    await expect.poll(() => heads(net).length).toBeGreaterThan(headReads);
    await expect(page.getByText("Library · 0", { exact: true })).toBeVisible();
    await expect(lib(page).getByText("Approved and rejected photos will show up here.")).toBeVisible();
    await expect(toolbar(lib(page))).toHaveCount(0);
    // The slideshow section's cards were reloaded too: a click on one at ~100 ms is ignored.
    const off = tv(page).getByRole("button", { name: "Take off TV" }).first();
    await expect(off).toBeVisible();
    await page.waitForTimeout(100);
    await off.click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 100 ms into the reloaded cards' life").toHaveLength(0);
  });

  test("B8, success: after a run whose filter still matches something, all matching has ended and Delete is not armed", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    const hold = net.holdPhotoDeletes();
    answer(page, "60");
    await deleteButton(page).click();
    await expect.poll(() => photosDeletes(net).length).toBe(1);
    // A rejected photo arrives after the read: it is not deleted, and it still matches.
    net.scenario.db.push({
      ...net.scenario.db.find((p) => p.status === "rejected")!,
      id: "zz-late-b8",
      storage_path: `${FIXTURE_EVENT_ID}/landscape-9998.svg`,
    });
    hold();
    await expect(page.getByRole("alert").getByText("Deleted 60 photos.", { exact: true })).toBeVisible();
    await expect(page.getByText("Library · 1", { exact: true })).toBeVisible();
    await expect(lib(page).getByAltText(/./)).toHaveCount(1);
    await expect(toolbar(lib(page)).getByText(/matching selected/)).toHaveCount(0);
    await expect(toolbar(lib(page)).getByText(/\d+ selected/)).toHaveCount(0);
    await expect(deleteButton(page)).toHaveCount(0);
    await expect(toolbar(lib(page)).getByRole("button")).toHaveText(["Select all shown"]);
    expect(photosDeletes(net)).toHaveLength(2);
  });

  test("B8, throw: when the run throws, it says so, nothing more is deleted, and all matching has ended", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    // Storage answers 200 with something that is not a list: `deletePhotos` throws on it.
    await page.route("**/storage/v1/object/photos", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
    );
    answer(page, "60");
    await deleteButton(page).click();
    await expect(
      lib(page).getByRole("alert").getByText("Delete stopped unexpectedly. Refresh the page to see what was removed.", { exact: true }),
    ).toBeVisible();
    await expect(toolbar(lib(page)).getByText(/matching selected/)).toHaveCount(0);
    await expect(deleteButton(page)).toHaveCount(0);
    expect(photosDeletes(net)).toHaveLength(0);
    expect(net.scenario.db.filter((p) => p.status === "rejected")).toHaveLength(60);
  });

  test("an empty read: it says none is left, shows no prompt, and deletes nothing", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    // Everything the Library showed has gone before the read.
    for (let i = net.scenario.db.length - 1; i >= 0; i--) {
      if (net.scenario.db[i].status === "rejected") net.scenario.db.splice(i, 1);
    }
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    await deleteButton(page).click();
    await expect(
      page.getByRole("alert").getByText("None of the matching photos is left to delete.", { exact: true }),
    ).toBeVisible();
    await page.waitForTimeout(300);
    expect(dialogs).toBe(0);
    nothingDeleteRelated(net);
  });

  test("a filter changed while the matching read is held: no prompt, no deletion request", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const release = net.holdListReads(/limit=500/);
    await deleteButton(page).click();
    await expect.poll(() => matchingReads(net).length).toBe(1);
    await libraryControl(page, "approved").selectOption("all");
    release();
    await page.waitForTimeout(600);
    expect(dialogs).toBe(0);
    nothingDeleteRelated(net);
  });

  test("T4.10, Delete: typing in the search while the matching read is held: no prompt, no deletion request", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAll(page, { status: "rejected", count: 60 });
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });
    const release = net.holdListReads(/limit=500/);
    await deleteButton(page).click();
    await expect.poll(() => matchingReads(net).length).toBe(1);
    await searchBox(page).pressSequentially("G");
    release(); // inside the search's 350 ms commit
    await page.waitForTimeout(600);
    expect(dialogs).toBe(0);
    nothingDeleteRelated(net);
  });

  // ---- T6.6 (design §15f): R5-R9, the typed count for a large page-level Delete ----

  /** Ticks the first n loaded cards of the Library, in Select mode. */
  async function tick(page: Page, n: number) {
    await enterSelectMode(page);
    await loadImages(lib(page));
    for (let i = 0; i < n; i++) await picks(lib(page)).nth(i).click();
    await expect(toolbar(lib(page)).getByText(`${n} selected`, { exact: true })).toBeVisible();
  }
  const N = PAGE_DELETE_TYPED_MIN;

  test("R5: below the threshold, page Delete is a plain confirm, and dismissing it sends nothing", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await tick(page, N - 1);
    const seen = answer(page, null);
    await deleteButton(page).click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0].type).toBe("confirm");
    expect(seen[0].message).toBe(`Delete ${N - 1} photo(s) permanently?`);
    await page.waitForTimeout(300);
    nothingDeleteRelated(net);
    await expect(toolbar(lib(page)).getByText(`${N - 1} selected`, { exact: true })).toBeVisible();
  });

  test("R6: at the threshold, page Delete asks for the count; dismissing it sends nothing and keeps the selection", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await tick(page, N);
    const seen = answer(page, null);
    await deleteButton(page).click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0].type).toBe("prompt");
    expect(seen[0].message).toContain(`Permanently delete ${N} photos?`);
    expect(seen[0].message).toContain("Their original files are deleted too");
    expect(seen[0].message).toContain("This cannot be undone");
    expect(seen[0].message).toContain(`Type ${N} to delete them.`);
    await page.waitForTimeout(300);
    nothingDeleteRelated(net);
    await expect(toolbar(lib(page)).getByText(`${N} selected`, { exact: true })).toBeVisible();
  });

  test("R7: typing one less: nothing is deleted, it says why, and the selection stays", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await tick(page, N);
    const seen = answer(page, String(N - 1));
    await deleteButton(page).click();
    await expect(page.getByRole("alert").getByText("Nothing was deleted: the number typed didn't match.", { exact: true })).toBeVisible();
    expect(seen).toHaveLength(1);
    await page.waitForTimeout(300);
    nothingDeleteRelated(net);
    await expect(toolbar(lib(page)).getByText(`${N} selected`, { exact: true })).toBeVisible();
  });

  test("R7b: after a wrong count, retrying with the right one clears the 'Nothing was deleted' notice", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await tick(page, N);
    answer(page, String(N - 1));
    await deleteButton(page).click();
    const stale = page.getByRole("alert").getByText("Nothing was deleted: the number typed didn't match.", { exact: true });
    await expect(stale).toBeVisible();
    answer(page, String(N));
    await deleteButton(page).click();
    await expect.poll(() => photosDeletes(net).length).toBe(1);
    await expect(stale).toHaveCount(0);
  });

  test("C2: the Library's search box clears its icon and lines up with the filter pills", async ({ page, net }) => {
    await openManage(page, net, "curation");
    const search = searchBox(page);
    const pill = lib(page).getByLabel("Uploaded");
    await expect(search).toBeVisible();
    const padLeft = await search.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
    // The icon sits 10px in and is 15px wide.
    expect(padLeft).toBeGreaterThanOrEqual(30);
    const hs = (await search.boundingBox())!.height;
    const hp = (await pill.boundingBox())!.height;
    expect(Math.abs(hs - hp)).toBeLessThanOrEqual(2);
  });

  test("C1: the selection bar's Clear text meets 4.5:1 against the bar, at rest and on hover", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await tick(page, 3);
    const clear = toolbar(lib(page)).getByRole("button", { name: "Clear", exact: true });
    const ratio = () => contrastAgainst(clear, '[role="toolbar"]');
    expect(await ratio()).toBeGreaterThanOrEqual(4.5);
    await clear.hover();
    expect(await ratio()).toBeGreaterThanOrEqual(4.5);
  });

  test("R8: typing the count deletes exactly the ticked photos", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await tick(page, N);
    const before = net.scenario.db.length;
    const seen = answer(page, String(N));
    await deleteButton(page).click();
    await expect.poll(() => photosDeletes(net).length).toBe(1);
    expect(seen[0].type).toBe("prompt");
    const q = new URLSearchParams(photosDeletes(net)[0].query);
    const sent = q.get("id")!.replace(/^in\.\(/, "").replace(/\)$/, "").split(",");
    expect(sent).toHaveLength(N);
    await expect.poll(() => net.scenario.db.length).toBe(before - N);
    for (const id of sent) {
      expect(net.scenario.db.some((p) => p.id === id), id).toBe(false);
      await expect(lib(page).getByAltText(`Guest ${Number(id.slice(1))}`, { exact: true }), id).toHaveCount(0);
    }
    await expect(toolbar(lib(page)).getByText(`${N} selected`)).toHaveCount(0);
  });

  test("R9: the prompt counts the selected photos that are on the TV; under Rejected it has no such sentence", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    const shown = await guestNumbers(lib(page));
    const rows = shown.map((n) => net.scenario.db.find((r) => r.id === `p${String(n).padStart(5, "0")}`)!);
    expect(rows.every(Boolean)).toBe(true);
    const k = rows.filter((r) => r.status === "approved" && r.in_slideshow).length;
    expect(k).toBeGreaterThan(0);
    const seen = answer(page, null);
    await deleteButton(page).click();
    await expect.poll(() => seen.length).toBe(1);
    expect(seen[0].message).toContain(`Permanently delete ${shown.length} photos?`);
    expect(seen[0].message).toContain(`${k} of them ${k === 1 ? "is" : "are"} on the TV now.`);
    nothingDeleteRelated(net);

    await libraryControl(page, "rejected").selectOption("rejected");
    await expect(page.getByText("Library · 60", { exact: true })).toBeVisible();
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    const seen2 = answer(page, null);
    await deleteButton(page).click();
    await expect.poll(() => seen2.length).toBe(1);
    expect(seen2[0].message).toContain("Permanently delete 48 photos?");
    expect(seen2[0].message).not.toMatch(/on the TV now/);
  });
});

// ---------------------------------------------------------------------------

// Feature 013 T6.6 (design §15f), written before the code: R1-R4. R5-R9 are in
// the Phase B describe above, to reuse its helpers.
test.describe("US-67, US-68 (T6.6): the toggle, the row's name and summary", () => {
  test.beforeEach(desktopOnly);

  const parts = (sec: Locator) =>
    toolbar(sec)
      .locator(":scope > *")
      .evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()).filter((t) => t !== ""));

  test("R1: 'Cancel selection' ends the selection, all matching included, and stops selecting", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await expect(lib(page).getByRole("button", { name: "Cancel selection", exact: true })).toBeVisible();
    await expect(lib(page).getByRole("button", { name: "Done" })).toHaveCount(0);
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await offer(lib(page)).click();
    await expect(toolbar(lib(page)).getByText("All 280 matching selected", { exact: true })).toBeVisible();
    await lib(page).getByRole("button", { name: "Cancel selection", exact: true }).click();
    await expect(picks(lib(page))).toHaveCount(0);
    await expect(toolbar(lib(page))).toHaveCount(0);
    await expect(lib(page).getByRole("button", { name: "Select", exact: true })).toBeVisible();
    await enterSelectMode(page);
    await expect(toolbar(lib(page)).getByText("Nothing selected", { exact: true })).toBeVisible();
    await expect(toolbar(lib(page)).getByText(/matching selected/)).toHaveCount(0);
    await expect(lib(page).locator(".pick.on")).toHaveCount(0);
  });

  test("R2: each grid's toolbar holds its section's name", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    for (const [name, grid] of [
      ["Needs review", nr],
      ["On the TV", tv],
      ["Library", lib],
    ] as const) {
      await expect(toolbar(grid(page)).getByText(name, { exact: true }), name).toBeVisible();
    }
  });

  test("R3: the Library's row, in order, in each state; Needs review idle", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(toolbar(nr(page)).getByText("Nothing selected", { exact: true })).toBeVisible();
    await enterSelectMode(page);
    await loadImages(lib(page));
    expect(await parts(lib(page))).toEqual(["Library", "Select all shown", "Nothing selected"]);
    await expect(toolbar(lib(page)).getByRole("button", { name: "Clear", exact: true })).toHaveCount(0);

    await picks(lib(page)).first().click();
    expect((await parts(lib(page))).slice(0, 4)).toEqual(["Library", "Select all shown", "1 selected", "Clear"]);

    await selectAllShown(lib(page)).click();
    await offer(lib(page)).click();
    expect((await parts(lib(page))).slice(0, 4)).toEqual([
      "Library",
      "Select all shown",
      "All 280 matching selected",
      "Clear",
    ]);
  });

  test("R3: during a held deletion the summary is 'Deleting… 0 of 60' and Clear is disabled", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await libraryControl(page, "rejected").selectOption("rejected");
    await expect(page.getByText("Library · 60", { exact: true })).toBeVisible();
    await loadImages(lib(page));
    await selectAllShown(lib(page)).click();
    await offer(lib(page)).click();
    const hold = net.holdPhotoDeletes();
    page.once("dialog", (d) => void d.accept("60"));
    await toolbar(lib(page)).getByRole("button", { name: "Delete", exact: true }).click();
    await expect(toolbar(lib(page)).getByText("Deleting… 0 of 60", { exact: true })).toBeVisible();
    expect((await parts(lib(page))).slice(0, 4)).toEqual(["Library", "Select all shown", "Deleting… 0 of 60", "Clear"]);
    await expect(toolbar(lib(page)).getByRole("button", { name: "Clear", exact: true })).toBeDisabled();
    hold();
  });

  test("R4: at 1024 x 768 the widest rows stay on one line, 52 px tall, and every button is inside", async ({ page, net }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    const items = manageScenario("curation").library.items;
    for (const p of [items[2], items[3]]) {
      const file = p.storage_path.split("/").pop()!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      net.holdImages(new RegExp(`/${file}$`));
    }
    await openManage(page, net, "curation");
    await enterSelectMode(page);
    await loadImages(lib(page), 46);
    await selectAllShown(lib(page)).click();
    const t = toolbar(lib(page));
    const check = async (what: string) => {
      const box = await t.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return {
          h: r.height,
          sw: el.scrollWidth,
          cw: el.clientWidth,
          buttons: [...el.querySelectorAll("button")].map((b) => {
            const q = b.getBoundingClientRect();
            return { name: b.textContent, l: q.left, r: q.right, t: q.top, b: q.bottom };
          }),
          l: r.left,
          r: r.right,
          t: r.top,
          b: r.bottom,
        };
      });
      expect(box.h, `${what}: height`).toBe(52);
      expect(box.sw, `${what}: scrollWidth`).toBeLessThanOrEqual(box.cw);
      for (const b of box.buttons) {
        expect(b.l, `${what}: ${b.name} left`).toBeGreaterThanOrEqual(box.l);
        expect(b.r, `${what}: ${b.name} right`).toBeLessThanOrEqual(box.r);
        expect(b.t, `${what}: ${b.name} top`).toBeGreaterThanOrEqual(box.t);
        expect(b.b, `${what}: ${b.name} bottom`).toBeLessThanOrEqual(box.b);
      }
    };
    await expect(t.getByText("46 selected", { exact: true })).toBeVisible();
    await expect(t.getByText(/not loaded/)).toBeVisible();
    await expect(offer(lib(page))).toBeVisible();
    for (const name of ["Take off TV", "Put back on TV", "Delete"]) {
      await expect(t.getByRole("button", { name, exact: true }), name).toBeVisible();
    }
    await check("page selection");
    await offer(lib(page)).click();
    await expect(t.getByText("All 280 matching selected", { exact: true })).toBeVisible();
    await check("all matching");
  });
});

// ---------------------------------------------------------------------------

test.describe("US-64 (P8): 'Load more' skips nothing", () => {
  test.beforeEach(desktopOnly);

  test("the slideshow section: photos ahead of the last card removed in the database, then Load more shows the next 16", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await page.waitForLoadState("networkidle"); // the page's own first read has landed
    const inOrder = net.scenario.db
      .filter((p) => p.status === "approved" && p.in_slideshow)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1));
    // Four of the cards the page holds leave the slideshow without a realtime message.
    for (const p of inOrder.slice(0, 4)) net.scenario.db.find((r) => r.id === p.id)!.in_slideshow = false;
    await tv(page).getByRole("button", { name: "Load 16 more" }).click();
    await expect(tv(page).locator("img:visible")).toHaveCount(32);
    const want = inOrder.slice(16, 32).map((p) => p.uploader_name);
    const got = (await alts(tv(page))).slice(16);
    expect(got).toEqual(want);
  });

  for (const sort of ["newest", "oldest"] as const) {
    test(`the Library, ${sort} first: cards removed in the database, then Load more shows every remaining card in order`, async ({ page, net }) => {
      await openManage(page, net, "curation");
      await page.waitForLoadState("networkidle"); // the page's own first read has landed
      if (sort === "oldest") {
        await libraryControl(page, "oldest").selectOption("oldest");
        await expect(lib(page).getByText("Showing 1–48 of 280")).toBeVisible();
      }
      const order = (rows: typeof net.scenario.db) =>
        [...rows]
          .filter((p) => p.status !== "pending")
          .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1));
      const all = sort === "newest" ? order(net.scenario.db).reverse() : order(net.scenario.db);
      const held = (await alts(lib(page))).length;
      expect(held).toBe(48);
      // Four held cards are deleted behind the page's back.
      const gone = new Set(all.slice(0, 4).map((p) => p.id));
      net.scenario.db = net.scenario.db.filter((p) => !gone.has(p.id));
      await lib(page).getByRole("button", { name: "Load 48 more" }).click();
      await expect(lib(page).locator("img:visible")).toHaveCount(96);
      const want = all.slice(48, 96).map((p) => p.uploader_name);
      expect((await alts(lib(page))).slice(48)).toEqual(want);
    });
  }
});

// ---------------------------------------------------------------------------

test.describe("US-60: phones", () => {
  test.beforeEach(phoneOnly);

  test("no Select all, no day control, no selection row", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await expect(page.getByText(/^Library · /)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Select all/ })).toHaveCount(0);
    // Hidden, not merely absent: a role query sees only what is shown.
    await expect(page.getByRole("combobox", { name: "Uploaded" })).toHaveCount(0);
    await expect(page.getByRole("toolbar")).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------

// Feature 013 T6.7 (design §16f), written before the code: U1-U5.
test.describe("US-74 (T6.7): who uploaded each photo", () => {
  test.beforeEach(desktopOnly);

  const labels = (sec: Locator) => sec.locator('[data-testid="uploader"]');
  const SHOWN = (names: (string | null)[]) => names.map((n) => n ?? "Guest");
  const sc = manageScenario("uploaders");
  const grid = {
    "Needs review": { sec: nr, photos: sc.needsReview.items },
    "the slideshow section": { sec: tv, photos: sc.slideshow.items },
    "the Library": { sec: lib, photos: sc.library.items },
  } as const;

  test("U1: the search box is labelled 'Search by uploader name', the label fits, and the controls stay on one line", async ({ page, net }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openManage(page, net, "curation");
    const box = page.getByRole("textbox", { name: "Search by uploader name", exact: true });
    await expect(box).toHaveCount(1);
    await expect(box).toHaveAttribute("placeholder", "Search by uploader name…");
    await expect(page.getByPlaceholder("Search by name…")).toHaveCount(0);
    const fit = await box.evaluate((el) => {
      const cs = getComputedStyle(el);
      const c = document.createElement("canvas").getContext("2d")!;
      c.font = cs.font;
      const text = c.measureText((el as HTMLInputElement).placeholder).width;
      // The box less its borders and padding, from its rect: an input's clientWidth is
      // already its content width in Chrome, so subtracting the padding again would count it twice.
      const room =
        el.getBoundingClientRect().width -
        parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) -
        parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return { text, room };
    });
    expect(fit.text).toBeLessThanOrEqual(fit.room);
    const toggle = lib(page).getByRole("button", { name: "Select", exact: true });
    await expect(toggle).toBeVisible();
    expect(Math.abs((await boxOf(box)).y - (await boxOf(toggle)).y)).toBeLessThanOrEqual(2); // one line; the controls differ in height by under a pixel
    await toggle.click();
    const cancel = lib(page).getByRole("button", { name: "Cancel selection", exact: true });
    await expect(cancel).toBeVisible();
    expect(Math.abs((await boxOf(box)).y - (await boxOf(cancel)).y)).toBeLessThanOrEqual(2);
  });

  for (const [where, g] of Object.entries(grid)) {
    test(`U2: every card in ${where} says who uploaded it, in grid order`, async ({ page, net }) => {
      await openManage(page, net, "uploaders");
      const sec = g.sec(page);
      await expect(cardImages(sec)).toHaveCount(g.photos.length);
      await expect(labels(sec)).toHaveCount(g.photos.length);
      expect(await labels(sec).allTextContents()).toEqual(SHOWN(g.photos.map((p) => p.uploader_name)));
    });
  }

  test("U3: 'Guest' for no name is italic, a typed name is upright, and every label is readable", async ({ page, net }) => {
    await openManage(page, net, "uploaders");
    for (const [where, g] of Object.entries(grid)) {
      const ls = labels(g.sec(page));
      await expect(ls, where).toHaveCount(g.photos.length);
      for (let i = 0; i < g.photos.length; i++) {
        const style = await ls.nth(i).evaluate((el) => getComputedStyle(el).fontStyle);
        expect(style, `${where} #${i}`).toBe(g.photos[i].uploader_name === null ? "italic" : "normal");
        expect(await contrastAgainst(ls.nth(i), ".card"), `${where} #${i}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test("U4: a long name is cut to one line like a short one, inside its card", async ({ page, net }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openManage(page, net, "uploaders");
    for (const [where, g] of Object.entries(grid)) {
      const ls = labels(g.sec(page));
      await expect(ls, where).toHaveCount(g.photos.length);
      const info = await ls.evaluateAll((els) =>
        els.map((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const c = el.closest(".card")!.getBoundingClientRect();
          return {
            text: el.textContent,
            ws: cs.whiteSpace,
            of: cs.overflow,
            to: cs.textOverflow,
            cut: el.scrollWidth > el.clientWidth,
            h: r.height,
            inside: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom,
          };
        }),
      );
      for (const i of info) {
        expect(i.ws, where).toBe("nowrap");
        expect(i.of, where).toBe("hidden");
        expect(i.to, where).toBe("ellipsis");
        expect(i.inside, `${where} ${i.text}`).toBe(true);
      }
      const guestH = info.find((i) => i.text === "Guest")!.h;
      const long = info.find((i) => i.text === LONG_NAME)!;
      expect(long.cut, where).toBe(true);
      expect(long.h, where).toBe(guestH);
    }
  });

  test("U5: searching 'Guest' finds only the uploader who typed it, not the nameless photos", async ({ page, net }) => {
    await openManage(page, net, "uploaders");
    // Either label: this row pins the filter, and holds against today's box too (§16f).
    await lib(page).getByPlaceholder(/^Search by (uploader )?name…$/).fill("Guest");
    await expect(cardImages(lib(page))).toHaveCount(1);
    await expect(lib(page).getByRole("img", { name: "Guest", exact: true })).toHaveCount(1);
    // By text, not by test id, so this row also holds against today's cards (§16f).
    const only = lib(page).locator(".card span").filter({ hasText: /^Guest$/ });
    await expect(only).toHaveCount(1);
    expect(await only.evaluate((el) => getComputedStyle(el).fontStyle)).toBe("normal");
    const last = libraryListReads(net).at(-1)!;
    expect(new URLSearchParams(last.query).get("uploader_name")).toBe("ilike.%Guest%");
  });
});
