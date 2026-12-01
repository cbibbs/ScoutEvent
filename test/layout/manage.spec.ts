import type { Page } from "@playwright/test";
import { test, expect } from "./net";
import { boxOf, isPhoneProject, openManage, screenshot, sidewaysOverflow } from "./helpers";
import { MANAGE_SCENARIOS } from "../../src/test/layoutFixtures";

// Feature 010 T1.6: the event page's rows of design §7c, owner scenarios.
// Written against the layout as it was before Phase 3.

const phoneOnly = () => test.skip(!isPhoneProject(test.info().project.name));

const sections = (page: Page) => ({
  needsReview: page.getByText(/^Needs review · /),
  // The heading is "In the slideshow" today and "On the TV" after Phase 3; the
  // order row must not depend on which (the label has its own row below).
  tv: page.getByText(/^(On the TV|In the slideshow) · /).filter({ visible: true }),
  upload: page.getByText(/^Uploads are (open|stopped|closed)/),
  library: page.getByText(/^Library · /),
  share: page.getByText("Share with guests", { exact: true }).filter({ visible: true }),
  settings: page.getByText("Settings", { exact: true }).filter({ visible: true }),
});

const y = async (l: import("@playwright/test").Locator) => (await boxOf(l.first())).y;

test.describe("event page: every owner scenario renders (T1.6)", () => {
  for (const name of MANAGE_SCENARIOS) {
    test(`${name}: renders, and nothing scrolls sideways`, async ({ page, net }, testInfo) => {
      await openManage(page, net, name);
      await expect(sections(page).library).toBeVisible();
      await screenshot(page, testInfo, `manage-${name}`);
      const o = await sidewaysOverflow(page);
      expect(o.scrollWidth).toBeLessThanOrEqual(o.innerWidth);
    });
  }

  test("busy: no hydration error in the browser console (T1.5)", async ({ page, net }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(String(e)));
    await openManage(page, net, "busy");
    await page.waitForTimeout(500);
    expect(errors.filter((e) => /hydrat/i.test(e)), errors.join("\n")).toEqual([]);
  });
});

test.describe("event page: section order", () => {
  test("phone: Needs review, On the TV, upload row, Library, Share, Settings", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const s = sections(page);
    const ys = [await y(s.needsReview), await y(s.tv), await y(s.upload), await y(s.library), await y(s.share), await y(s.settings)];
    expect(ys, "vertical positions in the required order").toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(6);
  });

  test("desktop-1280: upload row, Share and Settings, Needs review, Slideshow, Library (unchanged)", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    await openManage(page, net, "busy");
    const s = sections(page);
    const [up, share, settings, nr, tv, lib] = [
      await y(s.upload), await y(s.share), await y(s.settings), await y(s.needsReview), await y(s.tv), await y(s.library),
    ];
    expect(up).toBeLessThan(share);
    expect(share).toBeLessThan(nr);
    expect(settings).toBeLessThan(nr);
    expect(nr).toBeLessThan(tv);
    expect(tv).toBeLessThan(lib);
  });
});

test.describe("event page: Needs review on a phone (P9)", () => {
  for (const name of ["busy", "drained"]) {
    test(`${name}: a full-width "Review N waiting" button, at least 44 x 44`, async ({ page, net }) => {
      phoneOnly();
      await openManage(page, net, name);
      const n = name === "busy" ? 14 : 5;
      const btn = page.getByRole("link", { name: new RegExp(`^Review ${n} waiting`) });
      await expect(btn).toBeVisible();
      const b = await boxOf(btn);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    });
  }
  test("empty: says nothing is waiting and has no Review button", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "empty");
    await expect(page.getByText("Nothing waiting on you.")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Review \d+ waiting/ })).toHaveCount(0);
  });
  test("busy: no inline Approve or Reject on a phone", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await expect(page.getByRole("button", { name: /^(Approve|Reject)$/ })).toHaveCount(0);
  });
});

test.describe("event page: On the TV on a phone (US-46)", () => {
  const tv = (page: Page) => page.locator("section").filter({ hasText: /^(On the TV|In the slideshow) · / });
  const tile = (page: Page) => page.getByRole("button", { name: /^Take off the TV/ });

  test("the heading reads 'On the TV · 58'", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await expect(page.getByText("On the TV · 58")).toBeVisible();
  });

  test("the first tile is the newest photo on the TV", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    // TV photos are numbered 1000-1057 by upload time: 1057 is the newest.
    await expect(tile(page).first().locator("img")).toHaveAttribute("src", /-1057\.svg$/);
  });

  test("tapping a tile marks it off and no other tile moves", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const imgs = tv(page).locator("img:visible");
    await expect(imgs.first()).toBeVisible();
    // Page-relative: the click may scroll the page (landscape), which moves
    // every viewport-relative box without any tile moving in the layout.
    const pageBox = async (i: number) => {
      const b = await boxOf(imgs.nth(i));
      const sy = await page.evaluate(() => window.scrollY);
      return { ...b, y: b.y + sy };
    };
    const before = [];
    for (let i = 0; i < 6; i++) before.push(await pageBox(i));
    await tile(page).first().click();
    await expect(page.getByText("Off the TV").first()).toBeVisible();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].body).toMatchObject({ in_slideshow: false });
    for (let i = 1; i < 6; i++) {
      const after = await pageBox(i);
      expect(after, `tile ${i} did not move`).toEqual(before[i]);
    }
  });

  test("tiles do not respond while a refresh is held", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const refresh = page.getByRole("button", { name: "Refresh" });
    await expect(refresh).toBeVisible();
    const release = net.holdPhotoReads();
    await refresh.click();
    await tile(page).first().click({ force: true, timeout: 2000 }).catch(() => undefined);
    await page.waitForTimeout(300);
    expect(net.patches()).toHaveLength(0);
    release();
  });

  test("tiles and Refresh are at least 44 x 44", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const refresh = await boxOf(page.getByRole("button", { name: "Refresh" }));
    expect(refresh.height).toBeGreaterThanOrEqual(44);
    expect(refresh.width).toBeGreaterThanOrEqual(44);
    const tiles = tile(page);
    expect(await tiles.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await tiles.count()); i++) {
      const b = await boxOf(tiles.nth(i));
      expect(b.height, `tile ${i}`).toBeGreaterThanOrEqual(44);
      expect(b.width, `tile ${i}`).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("event page: collapsed panels, upload row, title, banner (phone)", () => {
  test("Share and Settings are collapsed on load; headers are at least 44 x 44", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    for (const name of ["Share with guests", "Settings"]) {
      const h = page.getByRole("button", { name: new RegExp(`^${name}`) });
      await expect(h).toHaveAttribute("aria-expanded", "false");
      const b = await boxOf(h);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByLabel("Event name")).toBeHidden();
  });

  test("Settings' fields are shown after tapping its header", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await expect(page.getByLabel("Event name")).toBeHidden();
    await page.getByRole("button", { name: /^Settings/ }).click();
    await expect(page.getByLabel("Event name")).toBeVisible();
  });

  test("typing in Settings, collapsing and re-expanding keeps the text", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const header = page.getByRole("button", { name: /^Settings/ });
    await header.click();
    const field = page.getByLabel("Event name");
    await field.fill("Typed but not saved");
    await header.click();
    await expect(field).toBeHidden();
    await header.click();
    await expect(field).toHaveValue("Typed but not saved");
  });

  test("Stop uploads is at least 44px tall", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const b = await boxOf(page.getByRole("button", { name: "Stop uploads" }));
    expect(b.height).toBeGreaterThanOrEqual(44);
  });

  test("no 'bigger screen' banner at the top", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await expect(page.getByText(/Search, filters, and bulk tools work best on a bigger screen/)).toHaveCount(0);
  });

  test("the title shows no counts on a phone, and keeps them at desktop-1280", async ({ page, net }) => {
    await openManage(page, net, "busy");
    const counts = page.getByText(/^\d+ in slideshow$/);
    if (test.info().project.name === "desktop-1280") await expect(counts).toBeVisible();
    else if (isPhoneProject(test.info().project.name)) await expect(counts).toBeHidden();
  });
});
