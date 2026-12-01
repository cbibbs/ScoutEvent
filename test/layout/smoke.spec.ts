import { test, expect } from "./net";

// Feature 010 T1.1: the fixture build runs, and its Supabase URL is the
// `.invalid` host (lock 2).
test("fixture build serves the smoke page", async ({ page }) => {
  await page.goto("/fixtures/smoke");
  await expect(page.getByText("Fixture build is running.")).toBeVisible();
  await expect(page.getByTestId("supabase-url")).toHaveText("http://supabase.fixture.invalid");
});

test("touch emulation makes (pointer: coarse) match on touch projects, fine elsewhere", async ({ page, hasTouch }) => {
  await page.goto("/fixtures/smoke");
  const m = await page.evaluate(() => ({
    coarse: matchMedia("(pointer: coarse)").matches,
    fine: matchMedia("(pointer: fine)").matches,
  }));
  if (hasTouch) expect(m).toEqual({ coarse: true, fine: false });
  else expect(m).toEqual({ coarse: false, fine: true });
});
