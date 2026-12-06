import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { decide, imageLoaded, isPhoneProject, openManage, openReview, review } from "./helpers";

// Feature 012 Phase 2 (US-59; design §7c, §7e): Feature 009's four concurrency
// paths, closed by tests wired where the screens use them. These rows cover
// behaviour that already exists, so each passes at once; each was then seen
// failing against a named, deliberate breakage (recorded in tasks.md T2.1-T2.4
// and in Feature 009's tasks, T2.5), which was restored.

const desktopOnly = () => test.skip(isPhoneProject(test.info().project.name));
const desktop1024or1280 = () =>
  test.skip(!["desktop-1024", "desktop-1280"].includes(test.info().project.name));

// Design §7e: the review rows run at phone-390 and desktop-1280.
const reviewProjects = () =>
  test.skip(!["phone-390", "desktop-1280"].includes(test.info().project.name));

const decidedElsewhere = (net: Net, ...ids: string[]) => {
  for (const id of ids) {
    const row = net.scenario.db.find((p) => p.id === id)!;
    row.status = "approved";
    row.in_slideshow = true;
  }
};

// ---------------------------------------------------------------------------
// T2.1: Feature 009 T1.3 (US-36, third criterion): a bulk decision refused in part.

test.describe("bulk decisions refused in part (F009 T1.3)", () => {
  async function selectThree(page: Page) {
    const pick = page.getByRole("button", { name: "Select photo" });
    for (let i = 0; i < 3; i++) await pick.nth(i).click();
    await expect(page.getByText("3 selected", { exact: true })).toBeVisible();
  }

  test("one of three already decided elsewhere: the write carries the expected status, the notice counts what the server wrote, the cards leave, no bulk bar remains", async ({ page, net }) => {
    desktop1024or1280();
    await openManage(page, net, "busy");
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toHaveCount(8);
    await selectThree(page);
    decidedElsewhere(net, "p00001"); // the page is not told
    await page.getByRole("button", { name: "Approve selected" }).click();

    await expect(
      page.getByRole("alert").filter({ hasText: "Approved 2; 1 had already been decided by someone else." }),
    ).toBeVisible();
    await expect.poll(() => net.patches().length).toBe(1);
    const patch = net.patches()[0];
    expect(patch.query).toContain("status=eq.pending");
    for (const id of ["p00000", "p00001", "p00002"]) expect(patch.query).toContain(id);
    expect(patch.body).toMatchObject({ status: "approved", in_slideshow: true });
    // All three leave the grid: two were approved, the third is shown as what it now is.
    await expect(approve).toHaveCount(5);
    for (const n of [0, 1, 2]) await expect(page.locator("section").filter({ hasText: /^Needs review · / }).getByAltText(`Guest ${n}`, { exact: true })).toHaveCount(0);
    await expect(page.getByText(/\d+ selected/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Approve selected" })).toHaveCount(0);
  });

  test("all three already decided elsewhere: 'Nothing was approved; all 3 had already been decided by someone else.'", async ({ page, net }) => {
    desktop1024or1280();
    await openManage(page, net, "busy");
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toHaveCount(8);
    await selectThree(page);
    decidedElsewhere(net, "p00000", "p00001", "p00002");
    await page.getByRole("button", { name: "Approve selected" }).click();

    await expect(
      page.getByRole("alert").filter({
        hasText: "Nothing was approved; all 3 had already been decided by someone else.",
      }),
    ).toBeVisible();
    await expect(approve).toHaveCount(5);
    await expect(page.getByRole("button", { name: "Approve selected" })).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------
// T2.2: Feature 009 T1.6 (US-37, first criterion): "Load more" skips nothing.

test.describe('"Load more" skips nothing (F009 T1.6)', () => {
  test("five held cards decided elsewhere without the page knowing: every remaining waiting photo appears", async ({ page, net }) => {
    desktopOnly();
    await openManage(page, net, "busy"); // 8 of 14 held
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toHaveCount(8);
    decidedElsewhere(net, "p00000", "p00001", "p00002", "p00003", "p00004");
    await page.getByRole("button", { name: "Load 8 more" }).click();
    // The six not yet held (8-13) all arrive: none skipped. The five stale cards stay,
    // because the page was not told.
    for (let n = 8; n <= 13; n++) {
      await expect(page.getByAltText(`Guest ${n}`, { exact: true }), `Guest ${n} is shown`).toHaveCount(1);
    }
    await expect(approve).toHaveCount(14);
  });
});

// ---------------------------------------------------------------------------
// T2.3: Feature 009 T1.7 (US-37): the session's horizon.

test.describe("the review session's horizon (F009 T1.7)", () => {
  test.beforeEach(reviewProjects);
  test("photos decided elsewhere before their page loads are passed over; the photo after the horizon never appears; the session ends", async ({ page, net }) => {
    await openReview(page, net, "horizon");
    const img = page.locator("img").first();
    await expect(img).toHaveAttribute("src", /-0\.svg$/);
    // Right after the page opens, before its second page loads: two of photos
    // 11-15 (ids 10-14) are decided by someone else.
    decidedElsewhere(net, "p00011", "p00013");
    // The photos in turn: the ten given, then the rest up to the horizon, in order.
    const expected = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14];
    const seen: string[] = [];
    for (const n of expected) {
      await expect(img).toHaveAttribute("src", new RegExp(`-${n}\\.svg$`));
      seen.push((await img.getAttribute("src"))!);
      await decide(page, "approve");
    }
    await expect(page.getByRole("heading", { name: "You're all caught up" })).toBeVisible();
    expect(seen.some((s) => /-(11|13|15)\.svg$/.test(s)), "no decided or post-horizon photo was shown").toBe(false);
    await expect(page.locator("img")).toHaveCount(0);
    // Photo 15, uploaded after the horizon, is waiting, and the end screen says so
    // rather than showing it.
    expect(net.scenario.db.find((p) => p.id === "p00015")!.status).toBe("pending");
    await expect(page.getByText("1 new photo has arrived since you started.")).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// T2.4: Feature 009 T1.9 (US-37, last criterion): the end screen.

test.describe("the end screen (F009 T1.9)", () => {
  test.beforeEach(reviewProjects);
  const tally = (page: Page, label: "Approved" | "Rejected" | "Skipped") =>
    page.getByText(label, { exact: true }).locator("xpath=preceding-sibling::span[1]");

  test("the reviewer's own tally, and that other reviewers may have decided some of it", async ({ page, net }) => {
    await openReview(page, net, "end");
    await decide(page, "approve");
    await expect(page.getByRole("heading", { name: "You're all caught up" })).toBeVisible();
    await expect(page.getByText(/Other reviewers may have decided some of it\./)).toBeVisible();
    await expect(tally(page, "Approved")).toHaveText("1");
    await expect(tally(page, "Rejected")).toHaveText("0");
    await expect(tally(page, "Skipped")).toHaveText("0");
  });

  test("arrivals, none: 'No new photos have arrived since you started.' and no 'Review the N new photos'", async ({ page, net }) => {
    await openReview(page, net, "single");
    await decide(page, "approve");
    await expect(page.getByText("No new photos have arrived since you started.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Review the \d+ new photo/ })).toHaveCount(0);
  });

  test("arrivals, N: the sentence names them, and 'Review the 2 new photos' is offered", async ({ page, net }) => {
    await openReview(page, net, "end");
    await decide(page, "approve");
    await expect(page.getByText("2 new photos have arrived since you started.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Review the 2 new photos" })).toBeVisible();
  });

  test("skipped photos are offered, shown again, decided, and the session then ends", async ({ page, net }) => {
    await openReview(page, net, "skipped");
    await imageLoaded(page);
    await review(page).skip.click();
    await expect(page.locator("img").first()).toHaveAttribute("src", /-1\.svg$/);
    await review(page).skip.click();
    await expect(page.getByRole("heading", { name: "You've been through the batch" })).toBeVisible();
    await expect(tally(page, "Skipped")).toHaveText("2");
    await page.getByRole("button", { name: "Go through the 2 you skipped" }).click();
    // Shown again, in the order skipped: decide each.
    await expect(page.locator("img").first()).toHaveAttribute("src", /-0\.svg$/);
    await decide(page, "approve");
    await expect(page.locator("img").first()).toHaveAttribute("src", /-1\.svg$/);
    await decide(page, "reject");
    await expect(page.getByRole("heading", { name: "You're all caught up" })).toBeVisible();
    await expect(tally(page, "Approved")).toHaveText("1");
    await expect(tally(page, "Rejected")).toHaveText("1");
    await expect(tally(page, "Skipped")).toHaveText("0");
    expect(net.patches()).toHaveLength(2);
  });
});
