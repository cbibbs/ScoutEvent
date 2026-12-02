import { test, expect } from "./net";
import { boxOf, isPhoneProject } from "./helpers";

// T5.2a item 3: the site header's controls on a phone (US-48). The header is
// the real component, rendered without a session.
test("site header: the home link, Dashboard and Sign out are at least 44px tall (phone)", async ({ page }) => {
  test.skip(!isPhoneProject(test.info().project.name));
  await page.goto("/fixtures/header");
  const controls = [
    ["home link", page.getByRole("link", { name: /ScoutEvent/ })],
    ["Dashboard", page.getByRole("link", { name: "Dashboard" })],
    ["Sign out", page.getByRole("button", { name: "Sign out" })],
  ] as const;
  for (const [label, l] of controls) {
    const b = await boxOf(l);
    expect(b.height, `${label} height`).toBeGreaterThanOrEqual(44);
    expect(b.width, `${label} width`).toBeGreaterThanOrEqual(44);
  }
});
