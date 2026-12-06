import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { boxOf, hydrated, isPhoneProject } from "./helpers";
import { FIXTURE_EVENT_ID, FIXTURE_LINK_TOKEN, FIXTURE_ORIGIN, manageScenario } from "../../src/test/layoutFixtures";

// Feature 009 T4.1-T4.3: the owner's reviewer-link panel on the real event
// page, against the fake's link tables. Every owner-side write must name its
// event (the fake answers 400 otherwise).

const phone = () => isPhoneProject(test.info().project.name);

async function openManage(page: Page, net: Net, q: string) {
  const s = manageScenario("busy");
  net.scenario = { db: s.db, event: s.event as unknown as Record<string, unknown> };
  await page.goto(`/fixtures/manage?s=busy&${q}`, { waitUntil: "domcontentloaded" });
  await hydrated(page);
}

function withLink(net: Net, taken = 2, limit = 4) {
  net.approver.link = {
    event_id: FIXTURE_EVENT_ID,
    token: FIXTURE_LINK_TOKEN,
    place_limit: limit,
    created_at: "2026-12-05T10:00:00.000Z",
  };
  net.approver.taken = taken;
}

// On a phone the panel is collapsed until opened (Feature 010 §4f).
async function openPanel(page: Page) {
  if (phone()) {
    const toggle = page.getByRole("button", { name: /Reviewer link/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
  }
}

const panelWrites = (net: Net) =>
  net.requests.filter(
    (r) => r.method !== "GET" && r.method !== "HEAD" && r.path.includes("approver"),
  );

test.describe("reviewer link panel: no link yet (T4.1)", () => {
  test("says what a link does, and one button creates it", async ({ page, net }) => {
    await openManage(page, net, "panel=none");
    await openPanel(page);
    await expect(page.getByText(/cannot change settings or stop uploads/)).toBeVisible();
    net.approver.nextToken = "brand-new-token";
    await page.getByRole("button", { name: "Create a reviewer link" }).click();
    // The request may not have arrived when click() returns: wait for it.
    await expect.poll(() => net.requests.some((r) => r.path === "/rest/v1/rpc/rotate_approver_link")).toBe(true);
    const call = net.requests.find((r) => r.path === "/rest/v1/rpc/rotate_approver_link");
    expect(call?.body).toEqual({ p_event_id: FIXTURE_EVENT_ID });
    await expect(page.getByText(`${FIXTURE_ORIGIN}/approve/brand-new-token`)).toBeVisible();
    await expect(page.getByText("0 of 4 places taken")).toBeVisible();
  });
});

test.describe("reviewer link panel: a link exists (T4.1)", () => {
  test("shows the URL as text and as a QR, and the places taken", async ({ page, net }) => {
    withLink(net);
    await openManage(page, net, "panel=link");
    await openPanel(page);
    await expect(page.getByText(`${FIXTURE_ORIGIN}/approve/${FIXTURE_LINK_TOKEN}`)).toBeVisible();
    await expect(page.getByTestId("reviewer-link").locator("svg")).toHaveCount(1);
    await expect(page.getByText("2 of 4 places taken")).toBeVisible();
    await expect(page.getByLabel("Places on this link")).toHaveValue("4");
  });

  test("the places selector offers 1 to 20 and writes the limit to this event's link only", async ({ page, net }) => {
    withLink(net);
    await openManage(page, net, "panel=link");
    await openPanel(page);
    const sel = page.getByLabel("Places on this link");
    await expect(sel.locator("option")).toHaveCount(20);
    await expect(sel.locator("option").first()).toHaveText("1");
    await expect(sel.locator("option").last()).toHaveText("20");
    await sel.selectOption("6");
    await expect(page.getByText("2 of 6 places taken")).toBeVisible();
    const w = panelWrites(net);
    expect(w).toHaveLength(1);
    expect(w[0].method).toBe("PATCH");
    expect(w[0].query).toContain(`event_id=eq.${FIXTURE_EVENT_ID}`);
    expect(w[0].body).toEqual({ place_limit: 6 });
    expect(net.approver.link?.place_limit).toBe(6);
  });
});

test.describe("reviewer link panel: places lowered below the number taken (T3.6 item 5)", () => {
  test("says what the number now means, instead of '2 of 1 places taken'", async ({ page, net }) => {
    withLink(net);
    await openManage(page, net, "panel=link");
    await openPanel(page);
    await page.getByLabel("Places on this link").selectOption("1");
    await expect(
      page.getByText(
        "2 places taken; the limit is now 1. Nobody is removed. New claims are refused until a place is free, or replace the link to remove everyone.",
      ),
    ).toBeVisible();
    await expect(page.getByText("2 of 1")).toHaveCount(0);
    // Nobody was removed: the only write is the limit.
    expect(panelWrites(net).map((r) => r.method)).toEqual(["PATCH"]);
  });
});

test.describe("reviewer link panel: replacing and stopping (T4.2)", () => {
  test("Replace link names the consequence for everybody; declining changes nothing", async ({ page, net }) => {
    withLink(net);
    await openManage(page, net, "panel=link");
    await openPanel(page);
    let message = "";
    page.once("dialog", (d) => {
      message = d.message();
      void d.dismiss();
    });
    await page.getByRole("button", { name: "Replace link" }).click();
    await expect.poll(() => message).toBe(
      "Replace this link? The old link stops working and all 2 people using it will need the new one.",
    );
    expect(panelWrites(net)).toEqual([]);
    await expect(page.getByText(FIXTURE_LINK_TOKEN)).toBeVisible();
  });

  test("accepting rotates, shows the new link, and the places taken reset", async ({ page, net }) => {
    withLink(net);
    net.approver.nextToken = "the-replacement";
    await openManage(page, net, "panel=link");
    await openPanel(page);
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Replace link" }).click();
    await expect(page.getByText(`${FIXTURE_ORIGIN}/approve/the-replacement`)).toBeVisible();
    await expect(page.getByText("0 of 4 places taken")).toBeVisible();
    expect(page.getByText(FIXTURE_LINK_TOKEN)).toHaveCount(0);
  });

  test("Stop sharing confirms, then deletes this event's link row", async ({ page, net }) => {
    withLink(net);
    await openManage(page, net, "panel=link");
    await openPanel(page);
    let message = "";
    page.once("dialog", (d) => {
      message = d.message();
      void d.accept();
    });
    await page.getByRole("button", { name: "Stop sharing" }).click();
    await expect(page.getByRole("button", { name: "Create a reviewer link" })).toBeVisible();
    expect(message).toBe(
      "Stop sharing? The link stops working and all 2 people using it lose access to this event.",
    );
    const w = panelWrites(net);
    expect(w).toHaveLength(1);
    expect(w[0].method).toBe("DELETE");
    expect(w[0].query).toContain(`event_id=eq.${FIXTURE_EVENT_ID}`);
    expect(net.approver.link).toBeNull();
  });

  test("a write that fails is reported, and the panel still shows the link", async ({ page, net }) => {
    withLink(net);
    net.approver.failWrites = true;
    await openManage(page, net, "panel=link");
    await openPanel(page);
    page.once("dialog", (d) => void d.accept());
    await page.getByRole("button", { name: "Stop sharing" }).click();
    await expect(page.getByTestId("panel-error")).toBeVisible();
    await expect(page.getByText(`${FIXTURE_ORIGIN}/approve/${FIXTURE_LINK_TOKEN}`)).toBeVisible();
  });
});

test.describe("reviewer link panel: the migration is not applied (T4.3)", () => {
  test("says reviewer links aren't available yet, and Stop uploads still works", async ({ page, net }) => {
    net.approver.tableMissing = true;
    await openManage(page, net, "panel=unavailable");
    await openPanel(page);
    await expect(page.getByText("Reviewer links aren't available yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create a reviewer link" })).toHaveCount(0);
    await page.getByRole("button", { name: "Stop uploads" }).click();
    await expect(page.getByText("Uploads are stopped")).toBeVisible();
    const patch = net.requests.find((r) => r.method === "PATCH" && r.path === "/rest/v1/events");
    expect(patch?.query).toContain(`id=eq.${FIXTURE_EVENT_ID}`);
  });

  test("a failed lookup is not shown as 'no link yet'", async ({ page, net }) => {
    await openManage(page, net, "panel=failed");
    await openPanel(page);
    await expect(page.getByText(/Couldn't load the reviewer link/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Create a reviewer link" })).toHaveCount(0);
  });
});

test.describe("reviewer link panel: placement on a phone (Feature 010 §4f)", () => {
  test("collapsed, between Share with guests and Settings, with touch-sized controls", async ({ page, net }) => {
    test.skip(!phone());
    withLink(net);
    await openManage(page, net, "panel=link");
    const y = async (name: string) =>
      (await boxOf(page.getByRole("button", { name, exact: false }).filter({ visible: true }).first())).y;
    const share = await y("Share with guests");
    const panel = await y("Reviewer link");
    const settings = await y("Settings");
    expect(share).toBeLessThan(panel);
    expect(panel).toBeLessThan(settings);
    await page.getByRole("button", { name: /Reviewer link/ }).click();
    for (const name of ["Replace link", "Stop sharing", "Copy link"]) {
      const b = await boxOf(page.getByRole("button", { name }).last());
      expect(b.height, name).toBeGreaterThanOrEqual(44);
    }
    const sel = await boxOf(page.getByLabel("Places on this link"));
    expect(sel.height).toBeGreaterThanOrEqual(44);
  });
});
