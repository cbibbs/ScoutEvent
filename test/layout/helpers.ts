import type { Locator, Page, TestInfo } from "@playwright/test";
import { reviewScenario } from "../../src/test/layoutFixtures";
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
  await page.goto(`/fixtures/review?s=${scenario}`);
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
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}

export async function verticalOverflow(page: Page): Promise<{ scrollHeight: number; innerHeight: number }> {
  return page.evaluate(() => ({
    scrollHeight: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight),
    innerHeight: window.innerHeight,
  }));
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
