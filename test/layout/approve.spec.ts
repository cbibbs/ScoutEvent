import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { boxOf, hydrated, isPhoneProject, sidewaysOverflow } from "./helpers";
import { sessionCookie } from "./approver";
import { APPROVE_SCENARIOS, FIXTURE_SLUG, FIXTURE_TOKEN, LONG_EMAIL } from "../../src/test/layoutFixtures";

// Feature 009 T3.1-T3.4 (and Feature 010 §5, US-47): the claim page, every
// state it can be in, on the real view with a fake auth service behind it.
// "Nothing consumed by loading" and "never sign anyone out" are asserted on
// the requests the page made, not on what it showed.

const open = async (page: Page, s: string) => {
  await page.goto(`/fixtures/approve?s=${s}`, { waitUntil: "domcontentloaded" });
  // The invalid page has no button or link to hydrate; it is static text.
  if (s !== "invalid") await hydrated(page);
};
const authCalls = (net: Net) => net.requests.filter((r) => r.path.startsWith("/auth/"));
const claimCalls = (net: Net) =>
  net.requests.filter((r) => r.path === "/rest/v1/rpc/claim_approver_place");
const startButton = (page: Page) => page.getByRole("button", { name: /^Start reviewing photos for / });
// Not getByRole("alert"): Next's route announcer is one too.
const alertText = (page: Page) => page.getByTestId("claim-alert");

test.describe("claim page: every state renders, and nothing scrolls sideways (T3.1)", () => {
  for (const name of APPROVE_SCENARIOS) {
    test(`${name}`, async ({ page }) => {
      await open(page, name);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const o = await sidewaysOverflow(page);
      expect(o.scrollWidth).toBeLessThanOrEqual(o.innerWidth);
    });
  }
});

test.describe("claim page: a valid link", () => {
  test("names the event and the places left, with one button; loading consumed nothing", async ({ page, net }) => {
    await open(page, "open");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Wood Badge Section One Weekend");
    await expect(page.getByText("3 places left")).toBeVisible();
    await expect(startButton(page)).toHaveCount(1);
    await page.waitForTimeout(300);
    expect(authCalls(net), "no sign-in at load").toEqual([]);
    expect(claimCalls(net), "no claim at load").toEqual([]);
  });

  test("the last place reads in the singular", async ({ page }) => {
    await open(page, "last");
    await expect(page.getByText("1 place left")).toBeVisible();
  });

  test("the button is full width and at least 48 px tall", async ({ page }) => {
    await open(page, "open");
    const btn = await boxOf(startButton(page));
    expect(btn.height).toBeGreaterThanOrEqual(48);
    const card = await boxOf(page.getByTestId("claim-card"));
    // Full width of its container, less the card's own padding.
    expect(btn.width).toBeGreaterThanOrEqual(card.width - 64);
  });

  test("no-referrer and noindex are in the page head", async ({ page }) => {
    await open(page, "open");
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

test.describe("claim page: taking a place (T3.2)", () => {
  test("no session: signs in anonymously, then claims with that session, then replaces the page", async ({ page, net }) => {
    await open(page, "open");
    const lengthBefore = await page.evaluate(() => history.length);
    const nav = page.waitForRequest((r) => new URL(r.url()).pathname.startsWith(`/dashboard/${FIXTURE_SLUG}`));
    await startButton(page).click();
    await nav;
    await page.waitForURL((u) => !u.pathname.startsWith("/fixtures/approve"));
    const order = net.requests.map((r) => r.path).filter((p) => p.startsWith("/auth/") || p.includes("claim_approver_place"));
    expect(order).toEqual(["/auth/v1/signup", "/rest/v1/rpc/claim_approver_place"]);
    expect(claimCalls(net)[0].body).toEqual({ p_token: FIXTURE_TOKEN });
    // replace, not push: the token is not left in history, nor in the address bar.
    expect(page.url()).not.toContain(FIXTURE_TOKEN);
    expect(await page.evaluate(() => history.length)).toBe(lengthBefore);
  });

  test("an anonymous session already held is reused: no second sign-in", async ({ page, net, context }) => {
    await context.addCookies([sessionCookie(true)]);
    await open(page, "open");
    const nav = page.waitForRequest((r) => new URL(r.url()).pathname.startsWith(`/dashboard/${FIXTURE_SLUG}`));
    await startButton(page).click();
    await nav;
    expect(authCalls(net)).toEqual([]);
    expect(claimCalls(net)).toHaveLength(1);
  });

  test("a claim that is refused leaves no sign of success and no navigation", async ({ page, net }) => {
    net.approver.claim = { kind: "error" };
    await open(page, "open");
    await startButton(page).click();
    await expect(alertText(page)).toContainText("did not work");
    await expect(page.getByText(/^You're in/)).toHaveCount(0);
    // (Same-origin requests are not recorded by the fake, so navigation is
    // checked by the address: the page did not move.)
    expect(page.url()).toContain("/fixtures/approve");
  });
});

test.describe("claim page: each failure is its own message (T3.3)", () => {
  test("anonymous sign-in switched off says it is a site setting, offers nothing to press, and never claims", async ({ page, net }) => {
    net.approver.signup = "disabled";
    await open(page, "open");
    await startButton(page).click();
    await expect(alertText(page)).toContainText("not switched on for this site yet");
    await expect(startButton(page)).toHaveCount(0);
    expect(claimCalls(net)).toEqual([]);
  });

  test("rate limited says to wait, and is retryable: pressing again works", async ({ page, net }) => {
    net.approver.signup = "rate";
    await open(page, "open");
    await startButton(page).click();
    await expect(alertText(page)).toContainText(/wait a minute/i);
    await expect(startButton(page)).toBeEnabled();
    net.approver.signup = "ok";
    const nav = page.waitForRequest((r) => new URL(r.url()).pathname.startsWith(`/dashboard/${FIXTURE_SLUG}`));
    await startButton(page).click();
    await nav;
  });

  test("places taken at the moment of pressing: says so and names the organizer", async ({ page, net }) => {
    net.approver.claim = { kind: "refuse", message: "approver places are full" };
    await open(page, "open");
    await startButton(page).click();
    await expect(alertText(page)).toContainText("All the places on this link are taken");
    await expect(alertText(page)).toContainText("organizer");
    await expect(startButton(page)).toHaveCount(0);
  });

  test("a link withdrawn at the moment of pressing becomes the 'no longer valid' page", async ({ page, net }) => {
    net.approver.claim = { kind: "refuse", message: "approver link not recognized" };
    await open(page, "open");
    await startButton(page).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link is no longer valid");
    await expect(page.getByRole("button")).toHaveCount(0);
  });

  test("any other failure says it did not work and is retryable", async ({ page, net }) => {
    net.approver.claim = { kind: "refuse", message: "something unexpected" };
    await open(page, "open");
    await startButton(page).click();
    await expect(alertText(page)).toContainText("did not work");
    await expect(alertText(page)).toContainText("not been given a place");
    await expect(startButton(page)).toBeEnabled();
  });

  test("the four messages are different from one another", async ({ page, net }) => {
    const seen = new Set<string>();
    const cases: [() => void, string][] = [
      [() => (net.approver.signup = "disabled"), "config"],
      [() => ((net.approver.signup = "rate")), "rate"],
      [() => { net.approver.signup = "ok"; net.approver.claim = { kind: "refuse", message: "approver places are full" }; }, "full"],
      [() => { net.approver.claim = { kind: "error" }; }, "failed"],
    ];
    for (const [setup] of cases) {
      setup();
      await open(page, "open");
      await startButton(page).click();
      await expect(alertText(page)).toBeVisible();
      seen.add((await alertText(page).textContent()) ?? "");
    }
    expect(seen.size).toBe(4);
  });

  test("every failure wraps at the phone's width", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    net.approver.signup = "disabled";
    await open(page, "open");
    await startButton(page).click();
    await expect(alertText(page)).toBeVisible();
    const o = await sidewaysOverflow(page);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.innerWidth);
    const a = await boxOf(alertText(page));
    expect(a.x + a.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  });
});

test.describe("claim page: a link that is not valid, or full", () => {
  test("not recognised: one message, nothing to press", async ({ page, net }) => {
    await open(page, "invalid");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link is no longer valid");
    await expect(page.getByText(/ask the organizer for a current one/i)).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    expect(authCalls(net)).toEqual([]);
  });

  test("all places taken: says so, names the organizer, and lets a holder carry on", async ({ page, net }) => {
    await open(page, "full");
    await expect(page.getByText(/All the places on this link are taken/)).toBeVisible();
    await expect(startButton(page)).toHaveCount(0);
    const carryOn = page.getByRole("button", { name: "I already have a place here" });
    await expect(carryOn).toBeVisible();
    // T3.4: re-opening a full link while holding a place goes through, and
    // takes a place from nobody (the claim is the idempotent one).
    await page.context().addCookies([sessionCookie(true)]);
    const nav = page.waitForRequest((r) => new URL(r.url()).pathname.startsWith(`/dashboard/${FIXTURE_SLUG}`));
    await carryOn.click();
    await nav;
    expect(authCalls(net), "no new sign-in").toEqual([]);
    expect(claimCalls(net)).toHaveLength(1);
  });
});

test.describe("claim page: a stranger on a full link (T3.6 item 3)", () => {
  test("no session, full link, press: no sign-in, no claim, the 'full' sentence exactly once", async ({ page, net }) => {
    await open(page, "full");
    await page.getByRole("button", { name: "I already have a place here" }).click();
    // The press has finished when the button is gone; only then are the requests final.
    await expect(page.getByRole("button", { name: "I already have a place here" })).toHaveCount(0);
    await expect(page.getByText(/All the places on this link are taken/)).toHaveCount(1);
    // Someone who expected a place (a new phone, cleared data) is told why not (T3.7 item 3).
    await expect(page.getByTestId("claim-alert")).toHaveText("This browser doesn't hold a place on this link.");
    await expect(page.getByTestId("claim-alert")).toHaveAttribute("role", "alert");
    expect(authCalls(net).filter((r) => r.path === "/auth/v1/signup")).toEqual([]);
    expect(claimCalls(net)).toEqual([]);
  });
});

test.describe("claim page: an account session is refused without being disturbed (T3.3a)", () => {
  test("it owns the event: says so and offers the way to manage it", async ({ page, net }) => {
    await open(page, "account-owner");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This is your event");
    await expect(page.getByText(/you don't need a reviewer place/i)).toBeVisible();
    const manage = page.getByRole("link", { name: /Manage / });
    await expect(manage).toHaveAttribute("href", `/dashboard/${FIXTURE_SLUG}`);
    await expect(page.getByRole("button")).toHaveCount(0);
    expect(authCalls(net)).toEqual([]);
    expect(claimCalls(net)).toEqual([]);
  });

  test("it does not: names the account and the private window, and wraps a long address", async ({ page, net }) => {
    await open(page, "account-other");
    await expect(page.getByText(`You're signed in as ${LONG_EMAIL}`)).toBeVisible();
    await expect(page.getByText(/private window/)).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    expect(authCalls(net)).toEqual([]);
    expect(claimCalls(net)).toEqual([]);
    const o = await sidewaysOverflow(page);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.innerWidth);
  });

  test("an account session that appeared after the page rendered: pressing signs nobody in or out and claims nothing", async ({ page, net, context }) => {
    await open(page, "open");
    await context.addCookies([sessionCookie(false, "someone@example.org")]);
    await startButton(page).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("You're signed in to an account");
    await expect(page.getByText(/private window/)).toBeVisible();
    expect(authCalls(net), "no sign-in, no sign-out").toEqual([]);
    expect(claimCalls(net)).toEqual([]);
    // Their session is still there.
    const cookies = await context.cookies();
    expect(cookies.some((c) => c.name === "sb-supabase-auth-token")).toBe(true);
  });
});
