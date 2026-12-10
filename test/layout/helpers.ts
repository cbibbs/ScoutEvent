import type { Locator, Page, TestInfo } from "@playwright/test";
import { manageScenario, reviewScenario } from "../../src/test/layoutFixtures";
import type { Net } from "./net";

export type Box = { x: number; y: number; width: number; height: number };

export async function boxOf(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  if (!b) throw new Error(`no box for ${l}`);
  return b;
}

/** React has attached to the DOM (the SSR markup is interactive). */
export async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const el = document.querySelector("button, a");
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
}

export async function openReview(
  page: Page,
  net: Net,
  scenario: string,
  opts: { waitHydrated?: boolean } = {},
): Promise<void> {
  const s = reviewScenario(scenario);
  net.scenario = { db: s.db, failPhotoReads: s.failPhotoReads };
  // Not "load": a held image would block it forever.
  await page.goto(`/fixtures/review?s=${scenario}`, { waitUntil: "domcontentloaded" });
  if (opts.waitHydrated !== false) await hydrated(page);
}

export function review(page: Page) {
  return {
    exit: page.getByRole("link", { name: /^exit/i }),
    approve: page.getByRole("button", { name: /^approve/i }),
    reject: page.getByRole("button", { name: /^reject/i }),
    skip: page.getByRole("button", { name: /^skip/i }),
    hints: page.locator("kbd"),
    image: page.locator("img").first(),
    notice: page.getByRole("status"),
  };
}

export async function sidewaysOverflow(page: Page): Promise<{ scrollWidth: number; innerWidth: number }> {
  // Not window.innerWidth: in mobile emulation Chrome widens the layout
  // viewport to fit overflowing content, so innerWidth would hide the very
  // overflow this measures. The device's width is the project's viewport.
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  return { scrollWidth, innerWidth: page.viewportSize()!.width };
}

export async function verticalOverflow(page: Page): Promise<{ scrollHeight: number; innerHeight: number }> {
  const scrollHeight = await page.evaluate(() =>
    Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
  );
  return { scrollHeight, innerHeight: page.viewportSize()!.height };
}

export function inViewport(b: Box, vp: { width: number; height: number }, tol = 0.5): boolean {
  return (
    b.x >= -tol && b.y >= -tol && b.x + b.width <= vp.width + tol && b.y + b.height <= vp.height + tol
  );
}

export async function screenshot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.screenshot({
    path: `test-results/layout/${testInfo.project.name}-${name}.png`,
  });
}

export const isPhoneProject = (name: string) =>
  name === "phone-360" || name === "phone-390" || name === "landscape";

export async function imageLoaded(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const img = document.querySelector("img");
    return !!img && img.complete && img.naturalWidth > 0;
  });
}

/** Waits until the current photo is decidable (loaded, past the dwell), then decides it. */
export async function decide(page: Page, kind: "approve" | "reject"): Promise<void> {
  const r = review(page);
  await imageLoaded(page);
  await r[kind].waitFor();
  await page.waitForTimeout(500); // longer than the 400ms dwell (Feature 010 §3g)
  await r[kind].click();
}

export async function openManage(
  page: Page,
  net: Net,
  scenario: string,
  opts: { waitHydrated?: boolean } = {},
): Promise<void> {
  const s = manageScenario(scenario);
  net.scenario = { db: s.db, event: s.event as unknown as Record<string, unknown>, originals: s.originals };
  await page.goto(`/fixtures/manage?s=${scenario}`, { waitUntil: "domcontentloaded" });
  if (opts.waitHydrated !== false) await hydrated(page);
}

/**
 * Playwright cannot hide a tab, so a test says it did: `document.visibilityState`
 * is overridden and `visibilitychange` dispatched, which is all the page can see
 * of a tab being switched away from or a device being locked (Feature 014 §10b).
 */
export async function setVisibility(page: Page, state: "hidden" | "visible"): Promise<void> {
  await page.evaluate((next) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => next });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => next === "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}
