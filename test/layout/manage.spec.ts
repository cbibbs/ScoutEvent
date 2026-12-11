import type { Page } from "@playwright/test";
import { test, expect } from "./net";
import { boxOf, isPhoneProject, openManage, screenshot, sidewaysOverflow } from "./helpers";
import { MANAGE_SCENARIOS, manageScenario } from "../../src/test/layoutFixtures";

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
    await expect(page.getByText("On the TV · 58").filter({ visible: true })).toBeVisible();
  });

  test("the tiles are the newest 18, in playing order, and the caption says so", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    // TV photos are numbered 1000-1057 by upload time: the newest 18 are 1040-1057,
    // oldest first, as the TV plays them (Feature 012 §4k, P15).
    await expect(tile(page)).toHaveCount(18);
    await expect(tile(page).first().locator("img")).toHaveAttribute("src", /-1040\.svg$/);
    await expect(tile(page).last().locator("img")).toHaveAttribute("src", /-1057\.svg$/);
    await expect(
      page.getByText("In the order the TV plays them. Tap a photo to take it off the TV.").filter({ visible: true }),
    ).toBeVisible();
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

  // Feature 012 T4.1 (US-58; Feature 010 T5.5 item 2; P11): a refresh replaces
  // the list, and a tap in the first 400 ms after it must not reach a tile.
  test("a tap about 100 ms after a refresh replaced the list sends nothing; one about 500 ms after does", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const release = net.holdListReads();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("Refreshing…")).toBeVisible();
    release();
    await expect(page.getByText("Refreshing…")).toBeHidden(); // the list has been replaced
    await page.waitForTimeout(100);
    await tile(page).first().click();
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is taken off the TV 100 ms after a refresh").toHaveLength(0);
    await page.waitForTimeout(300); // now about 550 ms
    await tile(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].body).toMatchObject({ in_slideshow: false });
  });

  test("the first load is not a replace: a tap at once takes the photo off", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await tile(page).first().click();
    await expect.poll(() => net.patches().length).toBe(1);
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
    const counts = page.getByText(/^\d+ on the TV$/);
    if (test.info().project.name === "desktop-1280") await expect(counts).toBeVisible();
    else if (isPhoneProject(test.info().project.name)) await expect(counts).toBeHidden();
  });
});

// ---------------------------------------------------------------------------
// T5.2a, the fix round after T5.2's first review.

test.describe("event page: On the TV across a refresh (T5.2a item 2)", () => {
  test("tiles do not move before, during or after a refresh that fails", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    const imgs = page.locator("section").filter({ hasText: /^(On the TV|In the slideshow) · / }).locator("img:visible");
    await expect(imgs.first()).toBeVisible();
    const boxes = async () => {
      const out = [];
      const sy = await page.evaluate(() => window.scrollY);
      for (let i = 0; i < 6; i++) {
        const b = await boxOf(imgs.nth(i));
        out.push({ ...b, y: b.y + sy });
      }
      return out;
    };
    const before = await boxes();
    const release = net.holdListReads();
    net.failListReads();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText("Refreshing…")).toBeVisible();
    expect(await boxes(), "during the refresh").toEqual(before);
    release();
    await expect(page.getByText(/Couldn.t refresh/)).toBeVisible();
    expect(await boxes(), "after the refresh failed").toEqual(before);
  });
});

test.describe("event page: every control is at least 44px on a phone (T5.2a item 3)", () => {
  test("Share with guests: both Copy link buttons", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await page.getByRole("button", { name: /^Share with guests/ }).click();
    const copy = page.getByRole("button", { name: "Copy link" });
    await expect(copy).toHaveCount(2);
    for (let i = 0; i < 2; i++) {
      const b = await boxOf(copy.nth(i));
      expect(b.height, `Copy link ${i} height`).toBeGreaterThanOrEqual(44);
      expect(b.width, `Copy link ${i} width`).toBeGreaterThanOrEqual(44);
    }
  });

  test("Settings: Save settings and the moderation checkbox's row", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "busy");
    await page.getByRole("button", { name: /^Settings/ }).click();
    const save = await boxOf(page.getByRole("button", { name: "Save settings" }));
    expect(save.height, "Save settings height").toBeGreaterThanOrEqual(44);
    expect(save.width, "Save settings width").toBeGreaterThanOrEqual(44);
    const row = await boxOf(page.locator("label").filter({ hasText: /Require my approval/ }));
    expect(row.height, "moderation row height").toBeGreaterThanOrEqual(44);
  });
});

test.describe("event page: the Review button never hides when the count is unknown (T5.2a item 4)", () => {
  test("unknown count: 'Review waiting photos' with no number, and not 'Nothing waiting on you'", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "unknowncount");
    const btn = page.getByRole("link", { name: /^Review waiting photos/ });
    await expect(btn).toBeVisible();
    const b = await boxOf(btn);
    expect(b.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByText("Nothing waiting on you.")).toBeHidden();
  });
});

test.describe("event page: the right empty message for On the TV (T5.2a item 7)", () => {
  // Moved from `tvempty` to `empty` (count 0) by Feature 012 design §5, which
  // signs it off: `tvempty`'s count is 58, and "Nothing is on the TV yet." above
  // "On the TV · 58" is the contradiction T5.5 item 4 removes. Same assertion.
  test("a list that loaded empty says 'Nothing is on the TV yet.'", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "empty");
    await expect(page.getByText("Nothing is on the TV yet.")).toBeVisible();
    await expect(page.getByText(/Couldn.t load the list/)).toBeHidden();
  });

  // Feature 012 T4.2 (US-58; Feature 010 T5.5 item 4).
  test("a list that loaded empty while the count is above 0 says 'Tap Refresh to see them.'", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "tvempty");
    await expect(page.getByText("On the TV · 58").filter({ visible: true })).toBeVisible();
    await expect(page.getByText("Tap Refresh to see them.")).toBeVisible();
    await expect(page.getByText("Nothing is on the TV yet.")).toBeHidden();
    await expect(page.getByText(/Couldn.t load the list/)).toBeHidden();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: /^Take off the TV/ }).first()).toBeVisible();
    await expect(page.getByText("Tap Refresh to see them.")).toBeHidden();
  });

  // Feature 012 T5R.5 item 3: the fixtures build `tvRecent` themselves, so the row above
  // cannot tell whether production's list is in playing order. Refresh reads through the
  // real `fetchSlideshowRecent`, so this one can.
  test("Refresh brings the newest 18 in playing order, from the real read", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "tvempty");
    await expect(page.getByText("Tap Refresh to see them.")).toBeVisible();
    await page.getByRole("button", { name: "Refresh" }).click();
    const tiles = page.getByRole("button", { name: /^Take off the TV/ });
    await expect(tiles).toHaveCount(18);
    const nums = await tiles.evaluateAll((els) =>
      els.map((e) => Number((e.querySelector("img") as HTMLImageElement).src.match(/-(\d+)\.svg$/)![1])),
    );
    expect(nums).toEqual(Array.from({ length: 18 }, (_, i) => 1040 + i));
  });

  test("a list whose fetch failed says so, and Refresh brings the tiles", async ({ page, net }) => {
    phoneOnly();
    await openManage(page, net, "tvfail");
    await expect(page.getByText(/Couldn.t load the list\. Tap Refresh/)).toBeVisible();
    await expect(page.getByText("Nothing is on the TV yet.")).toBeHidden();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: /^Take off the TV/ }).first()).toBeVisible();
    await expect(page.getByText(/Couldn.t load the list/)).toBeHidden();
  });
});

// ---------------------------------------------------------------------------
// T5.5 item 1: nothing moves under a finger when the pending count changes.

test.describe("event page: the TV tiles do not move when the pending count changes (T5.5 item 1)", () => {
  const tileImgs = (page: Page) =>
    page.locator("section").filter({ hasText: /^(On the TV|In the slideshow) · / }).locator("img:visible");
  // Page-relative boxes (box y plus scrollY), as the other tile rows do.
  const tileBoxes = async (page: Page) => {
    const imgs = tileImgs(page);
    await expect(imgs.first()).toBeVisible();
    const sy = await page.evaluate(() => window.scrollY);
    const out = [];
    for (let i = 0; i < 6; i++) {
      const b = await boxOf(imgs.nth(i));
      out.push({ ...b, y: b.y + sy });
    }
    return out;
  };
  // Settles the server's pending rows to `status`, then lets the 30 s poll
  // fire (the page's clock is faked so the test need not wait for it).
  const setPending = (net: import("./net").Net, status: "pending" | "approved") => {
    // Pending photos are numbered below 1000 (layoutFixtures).
    for (const p of net.scenario.db) if (Number(p.id.slice(1)) < 1000) p.status = status;
  };

  test("busy: N to 0 and back to N", async ({ page, net }) => {
    phoneOnly();
    await page.clock.install();
    await openManage(page, net, "busy");
    await expect(page.getByRole("link", { name: /^Review 14 waiting/ })).toBeVisible();
    const withN = await tileBoxes(page);

    setPending(net, "approved");
    await page.clock.fastForward(31_000);
    await expect(page.getByText("Nothing waiting on you.")).toBeVisible();
    expect(await tileBoxes(page), "after the count went from N to 0").toEqual(withN);

    setPending(net, "pending");
    await page.clock.fastForward(31_000);
    await expect(page.getByRole("link", { name: /^Review 14 waiting/ })).toBeVisible();
    expect(await tileBoxes(page), "after the count went from 0 to N").toEqual(withN);
  });

  test("unknowncount: the count resolving to 0 moves nothing", async ({ page, net }) => {
    phoneOnly();
    await page.clock.install();
    await openManage(page, net, "unknowncount");
    await expect(page.getByRole("link", { name: /^Review waiting photos/ })).toBeVisible();
    const unknown = await tileBoxes(page);

    setPending(net, "approved");
    await page.clock.fastForward(31_000);
    await expect(page.getByText("Nothing waiting on you.")).toBeVisible();
    expect(await tileBoxes(page), "after the unknown count resolved to 0").toEqual(unknown);
  });
});

// ---------------------------------------------------------------------------
// T5.6: Settings' Save shows whether there is anything to save.

test.describe("event page: Settings' Save shows whether there is anything to save (T5.6)", () => {
  async function openSettings(page: Page, net: import("./net").Net) {
    await openManage(page, net, "busy");
    if (isPhoneProject(test.info().project.name)) {
      await page.getByRole("button", { name: /^Settings/ }).click();
    }
    // Whichever label the state gives it, it is the form's submit button.
    return {
      save: page.locator('form button[type="submit"]'),
      name: page.getByLabel("Event name"),
    };
  }

  test("pristine: disabled, with 'No changes'", async ({ page, net }) => {
    const s = await openSettings(page, net);
    await expect(s.save).toBeDisabled();
    await expect(page.getByText("No changes", { exact: true })).toBeVisible();
  });

  test("after an edit: enabled, primary, 'Save changes', 'Unsaved changes' as a status", async ({ page, net }) => {
    const s = await openSettings(page, net);
    await s.name.fill("A new name");
    await expect(s.save).toBeEnabled();
    await expect(s.save).toHaveClass(/btn-primary/);
    await expect(s.save).toHaveText("Save changes");
    await expect(page.getByRole("status").filter({ hasText: "Unsaved changes" })).toBeVisible();
    await expect(page.getByText("No changes", { exact: true })).toHaveCount(0);
  });

  test("reverting the edit returns it to disabled", async ({ page, net }) => {
    const s = await openSettings(page, net);
    const original = await s.name.inputValue();
    await s.name.fill("Something else");
    await expect(s.save).toBeEnabled();
    await s.name.fill(original);
    await expect(s.save).toBeDisabled();
    await expect(s.save).not.toHaveClass(/btn-primary/);
    await expect(page.getByText("No changes", { exact: true })).toBeVisible();
  });

  test("after a save: 'Saved', disabled, and the update carried the edit", async ({ page, net }) => {
    const s = await openSettings(page, net);
    await s.name.fill("Saved name");
    await s.save.click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect(s.save).toBeDisabled();
    const updates = net.requests.filter((r) => r.method === "PATCH" && r.path === "/rest/v1/events");
    expect(updates).toHaveLength(1);
    expect(updates[0].body).toMatchObject({ name: "Saved name" });
    // The next edit clears "Saved", and putting it back to the saved value is clean.
    await s.name.fill("Saved name again");
    await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
    await expect(s.save).toBeEnabled();
    await s.name.fill("Saved name");
    await expect(s.save).toBeDisabled();
  });

  test("a failed save keeps the edit, keeps the button enabled and shows the error", async ({ page, net }) => {
    const s = await openSettings(page, net);
    net.failEventUpdate = true;
    await s.name.fill("Will not save");
    await s.save.click();
    await expect(page.getByText("fixture: update failed")).toBeVisible();
    await expect(s.name).toHaveValue("Will not save");
    await expect(s.save).toBeEnabled();
  });

  test("phone: collapsing with unsaved changes shows 'Unsaved' in the header", async ({ page, net }) => {
    phoneOnly();
    const s = await openSettings(page, net);
    const header = page.getByRole("button", { name: /^Settings/ });
    await expect(header).not.toContainText("Unsaved");
    await s.name.fill("Typed but not saved");
    await header.click();
    await expect(s.name).toBeHidden();
    await expect(header).toContainText("Unsaved");
    await header.click();
    await s.name.fill(manageScenario("busy").event.name);
    await expect(s.save).toBeDisabled();
    await header.click();
    await expect(header).not.toContainText("Unsaved");
  });

  // T5.6a items 1-3.
  test("desktop: the first edit does not move what is below the button", async ({ page, net }) => {
    test.skip(isPhoneProject(test.info().project.name));
    const s = await openSettings(page, net);
    const nr = page.getByText(/^Needs review · /).first();
    const before = { y: await y(nr), save: await boxOf(s.save) };
    await s.name.fill("A new name");
    await expect(s.save).toHaveClass(/btn-primary/);
    const after = { y: await y(nr), save: await boxOf(s.save) };
    expect(after.save.height, "Save height").toBe(before.save.height);
    expect(after.y, "Needs review y").toBe(before.y);
  });

  test("save, edit, revert: the note says 'No changes', not 'Saved'", async ({ page, net }) => {
    const s = await openSettings(page, net);
    await s.name.fill("Saved name");
    await s.save.click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await s.name.fill("Saved name again");
    await s.name.fill("Saved name");
    await expect(s.save).toBeDisabled();
    await expect(page.getByText("No changes", { exact: true })).toBeVisible();
    await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
  });

  test("a failed validation is cleared by the next edit", async ({ page, net }) => {
    const s = await openSettings(page, net);
    const limit = page.getByLabel("Photo limit for this event");
    // The browser's own `min` check would stop a 0 before the form's handler
    // runs, so it is switched off here to reach the handler's own guard.
    await page.locator("form").filter({ has: limit }).evaluate((f) => ((f as HTMLFormElement).noValidate = true));
    await limit.fill("0");
    await s.save.click();
    await expect(page.getByText("Photo limit must be at least 1.")).toBeVisible();
    await s.name.fill("Another name");
    await expect(page.getByText("Photo limit must be at least 1.")).toHaveCount(0);
  });

  // T5.6b item 2: Save names this event's id, and only this event changes.
  test("Save updates the event it belongs to and no other", async ({ page, net }) => {
    const s = await openSettings(page, net);
    const other = { ...manageScenario("busy").event, id: "00000000-0000-4000-8000-0000000000e2", name: "Another troop's event" };
    net.scenario.otherEvents = [other];
    await s.name.fill("Saved name");
    await s.save.click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const updates = net.requests.filter((r) => r.method === "PATCH" && r.path === "/rest/v1/events");
    expect(updates).toHaveLength(1);
    expect(updates[0].query).toContain(`id=eq.${manageScenario("busy").event.id}`);
    expect(net.scenario.event?.name).toBe("Saved name");
    expect(net.scenario.otherEvents![0].name, "the other event is untouched").toBe("Another troop's event");
  });

  test("a failed save's error is cleared by the next edit", async ({ page, net }) => {
    const s = await openSettings(page, net);
    net.failEventUpdate = true;
    await s.name.fill("Will not save");
    await s.save.click();
    await expect(page.getByText("fixture: update failed")).toBeVisible();
    await s.name.fill("Will not save either");
    await expect(page.getByText("fixture: update failed")).toHaveCount(0);
  });

  test("Save is described by the status text", async ({ page, net }) => {
    const s = await openSettings(page, net);
    const id = await s.save.getAttribute("aria-describedby");
    expect(id, "aria-describedby").toBeTruthy();
    await expect(page.locator(`[id="${id}"]`)).toHaveText("No changes");
    await s.name.fill("A new name");
    await expect(page.locator(`[id="${id}"]`)).toHaveText("Unsaved changes");
  });
});

// Feature 010 T5.7: one label for taking a photo off the TV, on every desktop control.
test.describe("event page: 'Take off TV' everywhere (T5.7)", () => {
  test("the Library's slideshow filter, and no card or bulk button, has the new words and none of the old", async ({ page, net }) => {
    test.skip(isPhoneProject(test.info().project.name));
    await openManage(page, net, "busy");
    const filter = page.getByLabel("Slideshow", { exact: true });
    await expect(filter.locator("option")).toHaveText(["Slideshow: Any", "Slideshow: In", "Slideshow: Not in"]);
    await expect(page.getByText("On the TV · 58").filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Take off TV" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Put back on TV" }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Remove from slideshow|Add back to slideshow|Add to slideshow/ })).toHaveCount(0);
  });
});
