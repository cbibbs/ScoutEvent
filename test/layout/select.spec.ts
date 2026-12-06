import type { Locator, Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { boxOf, isPhoneProject, openManage } from "./helpers";
import {
  CURATION_DAYS,
  FIXTURE_EVENT_ID,
  FIXTURE_TZ,
  curationPhotos,
  fixturePhoto,
  manageScenario,
} from "../../src/test/layoutFixtures";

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
const tv = (page: Page) => section(page, /^In the slideshow · /);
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
    await expect(toolbar(nr(page)).getByText(/3 haven.t loaded/)).toBeVisible();
    // The three cards left out are the held and the failed ones.
    const selected = await nr(page).locator(".pick.on").count();
    expect(selected).toBe(45);
    release();
    await loadImages(nr(page), 47);
    await selectAllShown(nr(page)).click();
    await expect(toolbar(nr(page)).getByText("47 selected", { exact: true })).toBeVisible();
    await expect(toolbar(nr(page)).getByText(/1 haven.t loaded/)).toBeVisible();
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
      await expect(toolbar(grid(page)).getByText(/haven.t loaded/)).toHaveCount(0);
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

  test("the slideshow section: Remove from slideshow, same rule", async ({ page, net }) => {
    net.realtime.answer();
    await openManage(page, net, "curation");
    await expect.poll(() => joinedPhotos(net)).toBe(1);
    const first = manageScenario("curation").slideshow.items[0];
    const row = net.scenario.db.find((r) => r.id === first.id)!;
    row.in_slideshow = false;
    net.realtime.pushChange("UPDATE", { ...row });
    await expect(tv(page).getByAltText(first.uploader_name!, { exact: true })).toHaveCount(0);
    await page.waitForTimeout(100);
    await tv(page).getByRole("button", { name: "Remove from slideshow" }).first().click();
    await page.waitForTimeout(150);
    expect(net.patches()).toHaveLength(0);
    await page.waitForTimeout(300);
    await tv(page).getByRole("button", { name: "Remove from slideshow" }).first().click();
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
  });

  test("with all matching selected the row offers Remove and Reject only, with the note (P1)", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    await expect(allSelected(page, 280)).toBeVisible();
    const t = toolbar(lib(page));
    await expect(t.getByRole("button")).toHaveText(["Select all shown", "Remove from slideshow", "Reject", "Clear"]);
    await expect(t.getByText("To put photos on the TV, select them on the page.")).toBeVisible();
    for (const name of ["Approve", "Add to slideshow", "Restore", "Delete"]) {
      await expect(t.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
    }
  });

  test("the status 'Rejected' hides both; 'In slideshow: No' hides Remove", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { status: "rejected", count: 60 });
    await expect(allSelected(page, 60)).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button", { name: /^(Remove from slideshow|Reject)$/ })).toHaveCount(0);
    await page.reload();
    await pickAllMatching(page, { slideshow: "no", count: 133 });
    // 73 approved and off the TV, and the 60 rejected.
    await expect(allSelected(page, 133)).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button", { name: "Reject" })).toBeVisible();
    await expect(toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" })).toHaveCount(0);
  });

  test("cancel on the confirmation sends nothing", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    const messages: string[] = [];
    page.once("dialog", (d) => {
      messages.push(d.message());
      void d.dismiss();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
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
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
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
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect.poll(() => messages.length).toBe(1);
    expect(messages[0]).toMatch(/^Take 147 photos off the TV\? /);
    expect(messages[0]).toContain("(133 of the 280 matching already are.)");
    expect(net.patches()).toHaveLength(0);
  });

  test("the result sentence: equal", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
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
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect(page.getByRole("alert").getByText("Took 140 photos off the TV; 7 had already changed.", { exact: true })).toBeVisible();
  });

  test("the result sentence: more changed than confirmed", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    page.once("dialog", (d) => {
      net.scenario.db.push(...[1, 2, 3].map((n) => fixturePhoto(5000 + n, { status: "approved", in_slideshow: true })));
      void d.accept();
    });
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect(page.getByRole("alert").getByText("Took 150 photos off the TV; 3 more had matched by then.", { exact: true })).toBeVisible();
  });

  test("a failed write says so and keeps the selection, so a retry is one click", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page, { slideshow: "yes", count: 147 });
    net.failPhotoWrites();
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect(page.getByRole("alert").getByText(/Couldn.t save those changes/)).toBeVisible();
    await expect(allSelected(page, 147)).toBeVisible();
    expect(net.scenario.db.filter((x) => x.in_slideshow)).toHaveLength(147);
    net.failPhotoWrites(false);
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect(page.getByRole("alert").getByText("Took 147 photos off the TV.", { exact: true })).toBeVisible();
  });

  test("afterwards: one first-page read each for the Library and the slideshow, the counts refresh, and a reloaded card ignores a click at ~100 ms", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    const libReads = libraryListReads(net).length;
    const tvReads = slideshowListReads(net).length;
    const headReads = heads(net).length;
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    await expect(page.getByText("In the slideshow · 0", { exact: true })).toBeVisible();
    await expect.poll(() => libraryListReads(net).length - libReads).toBe(1);
    await expect.poll(() => slideshowListReads(net).length - tvReads).toBe(1);
    expect(heads(net).length).toBeGreaterThan(headReads);
    // Both reads are first pages: no cursor.
    for (const r of [...libraryListReads(net).slice(libReads), ...slideshowListReads(net).slice(tvReads)]) {
      expect(new URLSearchParams(r.query).has("or")).toBe(false);
    }
    // The selection is gone and the Library shows its first page again.
    await expect(toolbar(lib(page)).getByText(/selected/)).toHaveCount(0);
    await expect(tv(page).getByText("Nothing is live yet.")).toBeVisible();
    await expect(page.getByRole("alert").getByText(/off the TV/)).toBeVisible();
  });

  test("a click on a reloaded card at ~100 ms is ignored, and taken at ~500 ms", async ({ page, net }) => {
    await openManage(page, net, "curation");
    await pickAllMatching(page);
    const release = net.holdListReads();
    page.once("dialog", (d) => void d.accept());
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
    await expect.poll(() => net.patches().length).toBe(1);
    release();
    // Old cards say "Remove from slideshow"; "Add back" is the reloaded page's.
    const add = lib(page).getByRole("button", { name: "Add back to slideshow" }).first();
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
    await lib(page).getByPlaceholder("Search by name…").pressSequentially("G");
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
    await toolbar(lib(page)).getByRole("button", { name: "Remove from slideshow" }).click();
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
    await lib(page).getByPlaceholder("Search by name…").fill("50%_x");
    await expect
      .poll(() => net.requests.some((r) => new URLSearchParams(r.query).get("uploader_name")?.startsWith("ilike.")))
      .toBe(true);
    const r = net.requests.find((x) => new URLSearchParams(x.query).get("uploader_name")?.startsWith("ilike."))!;
    expect(new URLSearchParams(r.query).get("uploader_name")).toBe("ilike.%50\\%\\_x%");
    await expect(page.getByText("Library · 0", { exact: true })).toBeVisible();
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
