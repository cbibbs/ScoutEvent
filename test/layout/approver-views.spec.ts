import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { boxOf, hydrated, isPhoneProject, sidewaysOverflow } from "./helpers";
import { sessionCookie } from "./approver";
import { manageScenario } from "../../src/test/layoutFixtures";

// Feature 009 T5.1, T5.1a, T5.3: what each kind of session sees, rendered by
// the real components. Hiding is cosmetic (design §5); these rows check the
// controls are OMITTED, not disabled, and that the owner still has them.
//
// Not covered here: the "On the TV now" row (Feature 012 Merge B) is covered by its
// own rows. "Select all matching" and Delete all matching (Feature 013) are built;
// their co-approver rows are in select.spec.ts ("not for a co-approver").

const phone = () => isPhoneProject(test.info().project.name);

async function openManage(page: Page, net: Net, q: string) {
  const s = manageScenario("busy");
  net.scenario = { db: s.db, event: s.event as unknown as Record<string, unknown> };
  await page.goto(`/fixtures/manage?s=busy&${q}`, { waitUntil: "domcontentloaded" });
  await hydrated(page);
}

const stopOrResume = (page: Page) => page.getByRole("button", { name: /^(Stop|Resume) uploads$/ });

test.describe("event page, co-approver (T5.3)", () => {
  test("no Stop/Resume, no Settings, no reviewer-link panel; owner has all three", async ({ page, net }) => {
    await openManage(page, net, "role=approver");
    await expect(stopOrResume(page)).toHaveCount(0);
    await expect(page.getByText("Settings", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Reviewer link", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Create a reviewer link" })).toHaveCount(0);
    // The contrast, so the rows above cannot pass on a page that is simply empty.
    await openManage(page, net, "role=owner");
    await expect(stopOrResume(page)).toHaveCount(1);
    await expect(page.getByText("Settings", { exact: true }).filter({ visible: true })).toHaveCount(1);
    await expect(page.getByText("Reviewer link", { exact: true }).filter({ visible: true })).toHaveCount(1);
  });

  test("the upload state and the count are shown read-only, in place", async ({ page, net }) => {
    await openManage(page, net, "role=approver");
    await expect(page.getByText("Uploads are open")).toBeVisible();
    const total = manageScenario("busy").totalPhotoCount;
    await expect(page.getByText(`${total} / 250 photos`)).toBeVisible();
  });

  test("an event at its limit tells the co-approver to tell the owner, not to delete or change Settings", async ({ page, net }) => {
    await openManage(page, net, "role=approver&full=1");
    await expect(page.getByText(/event is full\. Tell the owner\./)).toBeVisible();
    await expect(page.getByText(/Delete photos to free capacity/)).toHaveCount(0);
    await openManage(page, net, "role=owner&full=1");
    await expect(page.getByText(/Delete photos to free capacity/)).toBeVisible();
  });

  test("Share with guests is present, and collapsed on a phone", async ({ page, net }) => {
    await openManage(page, net, "role=approver");
    if (phone()) {
      await expect(page.getByRole("button", { name: "Share with guests" })).toHaveAttribute("aria-expanded", "false");
    } else {
      await expect(page.getByText("Guest upload")).toBeVisible();
    }
  });

  test("phone order: Needs review, On the TV, upload row, Library, Share, with no gap where Settings was", async ({ page, net }) => {
    test.skip(!phone());
    await openManage(page, net, "role=approver");
    const y = async (l: ReturnType<Page["getByText"]>) => (await boxOf(l.first())).y;
    const ys = [
      await y(page.getByText(/^Needs review · /)),
      await y(page.getByText(/^(On the TV|In the slideshow) · /).filter({ visible: true })),
      await y(page.getByText(/^Uploads are open/)),
      await y(page.getByText(/^Library · /)),
      await y(page.getByRole("button", { name: "Share with guests" })),
    ];
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(5);
    const o = await sidewaysOverflow(page);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.innerWidth);
  });

  test("the Library has no delete control at all: per card or in the bulk bar (desktop)", async ({ page, net }) => {
    test.skip(phone());
    const del = page.getByRole("button", { name: "Delete", exact: true });
    await openManage(page, net, "role=approver");
    // Library cards are there (a rejected one offers Restore), so zero deletes means omitted.
    await expect(page.getByRole("button", { name: "Restore" }).first()).toBeVisible();
    await expect(del).toHaveCount(0);
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("button", { name: "Select photo" }).first().click();
    await expect(page.getByText("1 selected")).toBeVisible();
    // Decisions stay: the bulk bar still offers them.
    await expect(page.getByRole("button", { name: "Take off TV" }).first()).toBeVisible();
    await expect(del).toHaveCount(0);
    // And for the owner both exist.
    await openManage(page, net, "role=owner");
    await expect(del.first()).toBeVisible();
    await page.getByRole("button", { name: "Select", exact: true }).click();
    await page.getByRole("button", { name: "Select photo" }).first().click();
    await expect(page.getByText("1 selected")).toBeVisible();
    expect(await del.count()).toBeGreaterThan(1);
  });
});

test.describe("event page panels grid (T3.6 item 6)", () => {
  // The columns of the grid that holds Share (and, for the owner, the
  // reviewer link and Settings).
  const columns = (page: Page) =>
    page
      .getByText("Guest upload")
      .locator("xpath=ancestor::section[1]/..")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);

  test("a co-approver, with Share the only panel, gets one column and no empty right half", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    await openManage(page, net, "role=approver");
    expect(await columns(page)).toBe(1);
    const grid = await boxOf(page.getByText("Guest upload").locator("xpath=ancestor::section[1]"));
    // Share spans the content width (the page is max-w-6xl less padding), not 1.2/2.2 of it.
    expect(grid.width).toBeGreaterThan(900);
  });

  test("the owner keeps two columns", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    await openManage(page, net, "role=owner");
    expect(await columns(page)).toBe(2);
  });
});

test.describe("site header (T5.1a)", () => {
  test("an approver session offers Leave review, not Sign out and never Organizer sign in", async ({ page, net }) => {
    await page.goto("/fixtures/header?s=approver");
    await expect(page.getByRole("button", { name: "Leave review" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Organizer sign in" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Dashboard" })).toBeVisible();
    expect(net.requests).toEqual([]);
  });

  test("Leave review says it gives up the place; declining signs nobody out", async ({ page, net }) => {
    await page.goto("/fixtures/header?s=approver");
    await hydrated(page);
    let message = "";
    page.once("dialog", (d) => {
      message = d.message();
      void d.dismiss();
    });
    await page.getByRole("button", { name: "Leave review" }).click();
    await expect.poll(() => message).toBe(
      "Leave review? You'll give up your place. Getting back in needs the reviewer link and a free place.",
    );
    expect(net.requests.filter((r) => r.path.startsWith("/auth/"))).toEqual([]);
  });

  test("accepting leaves: the session is ended", async ({ page, net, context }) => {
    // Signing out with no session sends nothing, so hold one.
    await context.addCookies([sessionCookie(true)]);
    await page.goto("/fixtures/header?s=approver");
    await hydrated(page);
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Leave review" }).click();
    await expect.poll(() => net.requests.some((r) => r.path === "/auth/v1/logout")).toBe(true);
  });

  test("the owner's header is unchanged: Sign out, with its own warning", async ({ page }) => {
    await page.goto("/fixtures/header");
    await hydrated(page);
    let message = "";
    page.once("dialog", (d) => {
      message = d.message();
      void d.dismiss();
    });
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect.poll(() => message).toBe("Sign out? Getting back in needs a new sign-in email.");
  });

  test("Leave review is at least 44 x 44 on a phone", async ({ page }) => {
    test.skip(!phone());
    await page.goto("/fixtures/header?s=approver");
    const b = await boxOf(page.getByRole("button", { name: "Leave review" }));
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.width).toBeGreaterThanOrEqual(44);
  });
});

test.describe("dashboard list, by session type (T5.1)", () => {
  test("an account session lists its events, with New event", async ({ page }) => {
    await page.goto("/fixtures/dashboard?s=owner");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your events");
    await expect(page.getByRole("link", { name: "New event" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Manage/ })).toHaveCount(2);
  });

  test("an approver session lists only what it holds, with no New event", async ({ page }) => {
    await page.goto("/fixtures/dashboard?s=approver");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Events shared with you");
    await expect(page.getByRole("link", { name: "New event" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Manage|Review/ })).toHaveCount(1);
    await expect(page.getByText("Troop Camporee")).toHaveCount(0);
  });

  test("an approver with no place says how to get one; an owner with no events says how to start", async ({ page }) => {
    await page.goto("/fixtures/dashboard?s=approver-empty");
    await expect(page.getByText(/reviewer link you were given/)).toBeVisible();
    await page.goto("/fixtures/dashboard?s=owner-empty");
    await expect(page.getByText(/Create your first one/)).toBeVisible();
  });
});
