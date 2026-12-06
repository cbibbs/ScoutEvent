import type { Page } from "@playwright/test";
import { test, expect } from "./net";
import { hydrated, openManage } from "./helpers";
import { FIXTURE_EVENT_ID, manageScenario } from "../../src/test/layoutFixtures";

// Feature 012 T1.1 and T1.2: guard rows for the realtime fake
// (test/layout/realtime.ts). They prove the fake works end to end against the
// real client library: a pushed Postgres Change reaches the event page, a
// refused join is recorded, a pushed broadcast reaches a listener, a broadcast
// sent by the page decodes to its payload, and an unguarded send is caught.

const PHOTOS_CHANNEL = `manage-photos-${FIXTURE_EVENT_ID}`;

test.describe("realtime fake: Postgres Changes (T1.1)", () => {
  test("a pushed UPDATE turning a held Needs review card approved removes that card", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    net.realtime.answer();
    await openManage(page, net, "busy");
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect(approve).toHaveCount(8);
    await expect.poll(() => net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && !j.refused).length).toBe(1);
    const held = manageScenario("busy").needsReview.items[0];
    net.realtime.pushChange("UPDATE", { ...held, status: "approved", in_slideshow: true });
    await expect(approve).toHaveCount(7);
    await expect(page.locator("section").filter({ hasText: /^Needs review · / }).getByAltText(held.uploader_name!, { exact: true })).toHaveCount(0);
  });

  test("a change for another event does not reach the page", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    net.realtime.answer();
    await openManage(page, net, "busy");
    const approve = page.getByRole("button", { name: "Approve", exact: true });
    await expect.poll(() => net.realtime.joins.length).toBeGreaterThan(0);
    const held = manageScenario("busy").needsReview.items[0];
    net.realtime.pushChange("UPDATE", { ...held, event_id: "someone-elses", status: "approved" });
    await page.waitForTimeout(400);
    await expect(approve).toHaveCount(8);
  });
});

test.describe("realtime fake: joins (T1.1)", () => {
  test("a refused join is recorded as refused", async ({ page, net }) => {
    net.realtime.answer();
    net.realtime.refuse(PHOTOS_CHANNEL);
    await openManage(page, net, "busy");
    await expect.poll(() => net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && j.refused).length).toBeGreaterThan(0);
    expect(net.realtime.joins.filter((j) => j.topic === PHOTOS_CHANNEL && !j.refused)).toHaveLength(0);
  });

  test("the fake is silent unless answer() is called", async ({ page, net }) => {
    await openManage(page, net, "busy");
    await page.waitForTimeout(500);
    expect(net.realtime.joins).toEqual([]);
  });
});

// The fixture page /fixtures/realtime joins ?topic=, privately with ?private=1.
async function openProbe(page: Page, topic: string, priv: boolean) {
  await page.goto(`/fixtures/realtime?topic=${encodeURIComponent(topic)}${priv ? "&private=1" : ""}`, {
    waitUntil: "domcontentloaded",
  });
  await hydrated(page);
}

test.describe("realtime fake: broadcasts (T1.2)", () => {
  const TOPIC = "tv-now:probe";

  test("a pushed broadcast is shown on the page", async ({ page, net }) => {
    net.realtime.answer();
    await openProbe(page, TOPIC, true);
    await expect(page.getByTestId("status")).toHaveText("SUBSCRIBED");
    net.realtime.pushBroadcast(TOPIC, "showing", { ids: ["one", "two"] });
    await expect(page.getByTestId("last")).toHaveText('showing {"ids":["one","two"]}');
  });

  test("'Send' decodes to its payload, and its join was private", async ({ page, net }) => {
    net.realtime.answer();
    await openProbe(page, TOPIC, true);
    await expect(page.getByTestId("status")).toHaveText("SUBSCRIBED");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect.poll(() => net.realtime.sent.length).toBe(1);
    expect(net.realtime.sent[0]).toMatchObject({
      topic: TOPIC,
      event: "showing",
      payload: { n: 1, text: "héllo" },
      private: true,
    });
    expect(net.realtime.joins.find((j) => j.topic === TOPIC)).toMatchObject({ private: true, refused: false });
  });

  test("a public join is recorded as not private", async ({ page, net }) => {
    net.realtime.answer();
    await openProbe(page, TOPIC, false);
    await expect(page.getByTestId("status")).toHaveText("SUBSCRIBED");
    expect(net.realtime.joins.find((j) => j.topic === TOPIC)).toMatchObject({ private: false });
  });

  test("'Send' is disabled until the join is answered", async ({ page }) => {
    // Silent: the join is never answered.
    await openProbe(page, TOPIC, true);
    await expect(page.getByTestId("status")).toHaveText("CONNECTING");
    await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  });

  test("'Send unguarded' before the join is answered falls back to REST, which the fake refuses (the trap of design §1e item 4)", async ({ page, net }) => {
    // Silent: the join is never answered, so realtime-js sends over HTTP.
    await openProbe(page, TOPIC, true);
    await page.getByRole("button", { name: "Send unguarded" }).click();
    await expect.poll(() => net.violations.length).toBe(1);
    const v = net.expectViolations();
    expect(v[0]).toContain("does not recognise");
    expect(v[0]).toContain("/realtime/v1/api/broadcast");
    expect(net.realtime.sent).toEqual([]);
  });
});
