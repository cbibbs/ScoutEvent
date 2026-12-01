import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import {
  boxOf,
  decide,
  hydrated,
  imageLoaded,
  inViewport,
  isPhoneProject,
  openReview,
  review,
  screenshot,
  sidewaysOverflow,
  verticalOverflow,
} from "./helpers";
import { reviewScenario } from "../../src/test/layoutFixtures";

// Feature 010 T1.3 and T1.4: every review state, and the review rows of
// design §7c's table. Written against the screen as it was before Phase 2.

type State = { name: string; setup: (page: Page, net: Net) => Promise<void> };

const deciding = async (page: Page, net: Net) => {
  await openReview(page, net, "deciding");
  await imageLoaded(page);
};

// The first three photos are portrait (long name), landscape and wide.
const STATES: State[] = [
  { name: "deciding-portrait", setup: deciding },
  {
    name: "deciding-landscape",
    setup: async (page, net) => {
      await deciding(page, net);
      await page.keyboard.press("ArrowRight"); // Skip's key: setup must not depend on where the button is
      await expect(page.locator("img").first()).toHaveAttribute("src", /landscape-1\.svg/);
      await imageLoaded(page);
    },
  },
  {
    name: "deciding-wide",
    setup: async (page, net) => {
      await deciding(page, net);
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await expect(page.locator("img").first()).toHaveAttribute("src", /wide-2\.svg/);
      await imageLoaded(page);
    },
  },
  {
    name: "notice",
    setup: async (page, net) => {
      await openReview(page, net, "notice");
      await decide(page, "approve");
      await expect(review(page).notice).toBeVisible();
    },
  },
  {
    name: "held",
    setup: async (page, net) => {
      net.holdImages();
      await openReview(page, net, "held");
    },
  },
  {
    name: "failed",
    setup: async (page, net) => {
      net.failImages();
      await openReview(page, net, "failed");
      // The 404 has been seen (a failed image is "complete" with no width).
      await page.waitForFunction(() => {
        const img = document.querySelector("img");
        return !img || (img.complete && img.naturalWidth === 0);
      });
    },
  },
  {
    name: "end",
    setup: async (page, net) => {
      await openReview(page, net, "end");
      await decide(page, "approve");
      await expect(page.getByText(/2 new photos have arrived/)).toBeVisible();
    },
  },
  {
    name: "skipped",
    setup: async (page, net) => {
      await openReview(page, net, "skipped");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      await expect(page.getByText(/been through the batch/)).toBeVisible();
    },
  },
  {
    name: "empty",
    setup: async (page, net) => {
      await openReview(page, net, "empty");
      await expect(page.getByRole("heading", { name: "Nothing to review" })).toBeVisible();
    },
  },
  {
    name: "loadfail",
    setup: async (page, net) => {
      await openReview(page, net, "loadfail");
      await expect(page.getByText(/Couldn.t load more photos/)).toBeVisible();
    },
  },
];
const byName = (n: string) => STATES.find((s) => s.name === n)!;
const DECIDING = ["deciding-portrait", "deciding-landscape", "deciding-wide", "notice"];
const END_STATES = ["end", "skipped", "empty", "loadfail"];

test.describe("every review state renders (T1.3)", () => {
  for (const s of STATES) {
    test(`${s.name}: renders, and nothing scrolls sideways`, async ({ page, net }, testInfo) => {
      await s.setup(page, net);
      await screenshot(page, testInfo, `review-${s.name}`);
      const o = await sidewaysOverflow(page);
      expect(o.scrollWidth, "document scrollWidth must not exceed the viewport").toBeLessThanOrEqual(o.innerWidth);
    });
  }
});

test.describe("review: the way out", () => {
  for (const name of ["deciding-portrait", "loadfail"]) {
    test(`${name}: "Exit review" is top-left, at least 44 x 44, inside the viewport (phone)`, async ({ page, net }) => {
      test.skip(!isPhoneProject(test.info().project.name));
      await byName(name).setup(page, net);
      const exit = page.getByRole("link", { name: /^exit review$/i });
      await expect(exit).toBeVisible();
      const b = await boxOf(exit);
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(inViewport(b, page.viewportSize()!)).toBe(true);
      expect(b.x).toBeLessThan(page.viewportSize()!.width / 3);
      expect(b.y).toBeLessThan(100);
    });
  }
  for (const name of ["end", "empty"]) {
    test(`the ${name} screen says Back to event`, async ({ page, net }) => {
      await byName(name).setup(page, net);
      await expect(page.getByRole("link", { name: "Back to event" })).toBeVisible();
    });
  }
});

test.describe("review: touch targets (phone and landscape)", () => {
  for (const name of DECIDING) {
    test(`${name}: Approve, Reject, Skip are at least 44 x 44`, async ({ page, net }) => {
      test.skip(!isPhoneProject(test.info().project.name));
      await byName(name).setup(page, net);
      const r = review(page);
      for (const [label, l] of [["Approve", r.approve], ["Reject", r.reject], ["Skip", r.skip]] as const) {
        const b = await boxOf(l);
        expect(b.height, `${label} height`).toBeGreaterThanOrEqual(44);
        expect(b.width, `${label} width`).toBeGreaterThanOrEqual(44);
      }
    });
  }
  test("notice: its dismiss control is at least 44 x 44", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    await byName("notice").setup(page, net);
    const b = await boxOf(page.getByRole("button", { name: "Dismiss" }));
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.width).toBeGreaterThanOrEqual(44);
  });
  for (const name of END_STATES) {
    test(`${name}: every button and link is at least 44px tall`, async ({ page, net }) => {
      test.skip(!isPhoneProject(test.info().project.name));
      await byName(name).setup(page, net);
      const controls = page.locator("button:visible, a:visible");
      const n = await controls.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const b = await boxOf(controls.nth(i));
        const label = (await controls.nth(i).innerText()).trim();
        expect(b.height, `"${label}" height`).toBeGreaterThanOrEqual(44);
        expect(b.width, `"${label}" width`).toBeGreaterThanOrEqual(44);
      }
    });
  }
});

test.describe("review: everything needed is on screen without scrolling (phone and landscape)", () => {
  for (const name of DECIDING) {
    test(`${name}: Exit review and the three decision buttons are fully in the viewport; no vertical scroll`, async ({ page, net }) => {
      test.skip(!isPhoneProject(test.info().project.name));
      await byName(name).setup(page, net);
      const vp = page.viewportSize()!;
      const r = review(page);
      for (const [label, l] of [["Exit", r.exit], ["Approve", r.approve], ["Reject", r.reject], ["Skip", r.skip]] as const) {
        expect(inViewport(await boxOf(l), vp), `${label} fully in viewport`).toBe(true);
      }
      const v = await verticalOverflow(page);
      expect(v.scrollHeight, "page must not scroll vertically while deciding").toBeLessThanOrEqual(v.innerHeight);
    });
  }
});

test.describe("review: the action bar", () => {
  test("Skip lies between Reject and Approve, at every width", async ({ page, net }) => {
    await byName("deciding-portrait").setup(page, net);
    const r = review(page);
    const [rej, skip, app] = [await boxOf(r.reject), await boxOf(r.skip), await boxOf(r.approve)];
    expect(rej.x + rej.width, "Reject ends before Skip starts").toBeLessThanOrEqual(skip.x);
    expect(skip.x + skip.width, "Skip ends before Approve starts").toBeLessThanOrEqual(app.x);
  });

  test("buttons are at least 8px apart (phone and landscape)", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    await byName("deciding-portrait").setup(page, net);
    const r = review(page);
    const [rej, skip, app] = [await boxOf(r.reject), await boxOf(r.skip), await boxOf(r.approve)];
    expect(skip.x - (rej.x + rej.width)).toBeGreaterThanOrEqual(8);
    expect(app.x - (skip.x + skip.width)).toBeGreaterThanOrEqual(8);
  });

  test("the bar keeps its position across a decision and across a notice appearing and going (phone)", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    await openReview(page, net, "notice");
    await imageLoaded(page);
    const r = review(page);
    const before = await boxOf(r.approve);
    await decide(page, "approve"); // refused: a notice appears, next photo shown
    await expect(r.notice).toBeVisible();
    const withNotice = await boxOf(r.approve);
    await r.notice.getByRole("button", { name: "Dismiss" }).click();
    await expect(r.notice).toBeHidden();
    const after = await boxOf(r.approve);
    for (const b of [withNotice, after]) {
      expect(b.y).toBeCloseTo(before.y, 0);
      expect(b.height).toBeCloseTo(before.height, 0);
    }
  });

  test("the bar keeps its position from a portrait photo to a wide one (phone)", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    await byName("deciding-portrait").setup(page, net);
    const before = await boxOf(review(page).approve);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("img").first()).toHaveAttribute("src", /wide-2\.svg/);
    await imageLoaded(page);
    const after = await boxOf(review(page).approve);
    expect(after.y).toBeCloseTo(before.y, 0);
  });
});

test.describe("review: the image's box ends above the action bar (phone and landscape)", () => {
  for (const name of ["deciding-portrait", "deciding-landscape", "deciding-wide"]) {
    test(name, async ({ page, net }) => {
      test.skip(!isPhoneProject(test.info().project.name));
      await byName(name).setup(page, net);
      const r = review(page);
      const img = await boxOf(r.image);
      const bar = Math.min((await boxOf(r.approve)).y, (await boxOf(r.reject)).y, (await boxOf(r.skip)).y);
      expect(img.y + img.height, "image bottom is above the top of the action buttons").toBeLessThanOrEqual(bar);
      const vp = page.viewportSize()!;
      expect(img.x).toBeGreaterThanOrEqual(0);
      expect(img.x + img.width).toBeLessThanOrEqual(vp.width);
      // The photo is shown whole, not cropped: its box keeps the file's shape.
      const nat = await r.image.evaluate((i: HTMLImageElement) => i.naturalWidth / i.naturalHeight);
      const objectFit = await r.image.evaluate((i) => getComputedStyle(i).objectFit);
      expect(objectFit).toBe("contain");
      expect(nat).toBeGreaterThan(0);
    });
  }
});

test.describe("review: the decision rule (phone and landscape)", () => {
  test.beforeEach(() => {
    test.skip(!isPhoneProject(test.info().project.name));
  });

  test("held image: Approve and Reject disabled, Skip enabled; enabled once it loads", async ({ page, net }) => {
    const release = net.holdImages();
    await openReview(page, net, "held");
    const r = review(page);
    await expect(page.getByText("Loading photo…")).toBeVisible();
    await expect(r.approve).toBeDisabled();
    await expect(r.reject).toBeDisabled();
    await expect(r.skip).toBeEnabled();
    release();
    await imageLoaded(page);
    await expect(r.approve).toBeEnabled();
    await expect(r.reject).toBeEnabled();
  });

  test("failed image: Approve and Reject stay disabled, Skip is enabled, the screen says so", async ({ page, net }) => {
    net.failImages();
    await openReview(page, net, "failed");
    const r = review(page);
    await expect(page.getByText(/This photo didn.t load/)).toBeVisible();
    await expect(r.approve).toBeDisabled();
    await expect(r.reject).toBeDisabled();
    await expect(r.skip).toBeEnabled();
  });

  test("an image that finished loading before the page hydrated can be approved", async ({ page, net }) => {
    const release = net.holdScripts();
    const s = reviewScenario("preload");
    net.scenario = { db: s.db };
    await page.goto("/fixtures/review?s=preload", { waitUntil: "commit" });
    await page.waitForFunction(() => {
      const img = document.querySelector("img");
      return !!img && img.complete && img.naturalWidth > 0;
    });
    // Nothing has hydrated: no React handlers exist yet.
    expect(
      await page.evaluate(() => Object.keys(document.querySelector("button")!).some((k) => k.startsWith("__reactProps"))),
    ).toBe(false);
    release();
    await hydrated(page);
    const r = review(page);
    await expect(r.approve).toBeEnabled();
    await page.waitForTimeout(500);
    await r.approve.click();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].body).toMatchObject({ status: "approved" });
  });

  test("pressing A twice in quick succession sends exactly one write", async ({ page, net }) => {
    await openReview(page, net, "deciding");
    await imageLoaded(page);
    await page.waitForTimeout(500);
    await page.keyboard.press("a");
    await expect.poll(() => net.patches().length).toBe(1);
    await page.waitForTimeout(100); // the next photo is now under the thumb
    await page.keyboard.press("a");
    await page.waitForTimeout(250);
    expect(net.patches(), "the second press must not decide the next photo").toHaveLength(1);
  });
});

test.describe("review: figures and hints", () => {
  test("phone: '1100 left in this batch' and 'You: 0 decided'", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    await byName("deciding-portrait").setup(page, net);
    await expect(page.getByText("1100 left in this batch")).toBeVisible();
    await expect(page.getByText("You: 0 decided", { exact: true })).toBeVisible();
  });

  test("desktop keeps today's bar: '1100 of this batch still waiting'", async ({ page, net }) => {
    test.skip(isPhoneProject(test.info().project.name));
    await byName("deciding-portrait").setup(page, net);
    await expect(page.getByText("1100 of this batch still waiting")).toBeVisible();
  });

  test("keyboard hints are hidden on phone and landscape", async ({ page, net }) => {
    test.skip(!isPhoneProject(test.info().project.name));
    await byName("deciding-portrait").setup(page, net);
    await expect(review(page).hints.first()).toBeHidden();
  });

  test("keyboard hints are shown at desktop-1280", async ({ page, net }) => {
    test.skip(test.info().project.name !== "desktop-1280");
    await byName("deciding-portrait").setup(page, net);
    await expect(review(page).hints).toHaveCount(3);
    for (const k of await review(page).hints.all()) await expect(k).toBeVisible();
  });
});

test.describe("review: no site chrome", () => {
  for (const s of STATES) {
    test(`${s.name}: no "Sign out" or "Dashboard"`, async ({ page, net }) => {
      await s.setup(page, net);
      await expect(page.getByText(/sign out/i)).toHaveCount(0);
      await expect(page.getByText("Dashboard", { exact: true })).toHaveCount(0);
    });
  }
});

test.describe("review: end screens (P13)", () => {
  test("end of batch with arrivals offers 'Review the 2 new photos'", async ({ page, net }) => {
    await byName("end").setup(page, net);
    await expect(page.getByRole("button", { name: "Review the 2 new photos" })).toBeVisible();
  });
  test("nothing to review offers 'Check again'", async ({ page, net }) => {
    await byName("empty").setup(page, net);
    await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// T5.2a, the fix round after T5.2's first review.

test.describe("review: the 400ms rule restarts on every showing (T5.2a item 1)", () => {
  const goThrough = (page: Page) => page.getByRole("button", { name: "Go through the 1 you skipped" });

  // One photo, looked at, skipped, and shown again through "Go through".
  async function showAgain(page: Page, net: Net, settleMs: number) {
    await openReview(page, net, "single");
    await imageLoaded(page);
    await page.waitForTimeout(settleMs);
    await review(page).skip.click();
    await expect(goThrough(page)).toBeVisible();
    await goThrough(page).click();
  }

  test("a skipped photo shown again cannot be decided at once, by tap or by key (about 60 ms)", async ({ page, net }) => {
    await showAgain(page, net, 600); // long enough that its first showing's 400ms is long past
    await page.waitForTimeout(60);
    await review(page).approve.click({ force: true });
    await page.keyboard.press("a");
    await page.keyboard.press("r");
    await page.waitForTimeout(150);
    expect(net.patches(), "nothing is decided 60 ms into a showing").toHaveLength(0);
  });

  test("the delay holds at 250 ms and is over by 550 ms into the second showing", async ({ page, net }) => {
    await showAgain(page, net, 600);
    await page.waitForTimeout(250);
    await review(page).approve.click({ force: true });
    await page.waitForTimeout(100);
    expect(net.patches(), "still inert 250 ms in").toHaveLength(0);
    await page.waitForTimeout(300); // now well past 400ms from the showing
    await review(page).approve.click();
    await expect.poll(() => net.patches().length).toBe(1);
    expect(net.patches()[0].body).toMatchObject({ status: "approved" });
  });
});

test.describe("review: a refused decision's notice shows in every state (T5.2a item 5)", () => {
  // Skip the first nine, then Approve the tenth: it was decided elsewhere, so
  // the write is refused and the queue is empty with more on the server.
  async function refusedLast(page: Page, net: Net) {
    await openReview(page, net, "noticeload");
    for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
    await expect(page.locator("img").first()).toHaveAttribute("src", /-9\.svg/);
    await decide(page, "approve");
  }

  test("while the next page is loading", async ({ page, net }) => {
    const release = net.holdListReads();
    await refusedLast(page, net);
    await expect(page.getByText("Loading…", { exact: true })).toBeVisible();
    await expect(review(page).notice).toBeVisible();
    release();
  });

  test("when the next page could not be loaded", async ({ page, net }) => {
    net.failListReads();
    await refusedLast(page, net);
    await expect(page.getByText(/Couldn.t load more photos/)).toBeVisible();
    await expect(review(page).notice).toBeVisible();
  });
});

test.describe("review: keyboard shortcuts ignore key repeat and modifier keys (T5.2a item 6)", () => {
  test("Ctrl, Alt and Meta combinations and auto-repeat decide nothing; a plain key still does", async ({ page, net }) => {
    await openReview(page, net, "deciding");
    await imageLoaded(page);
    await page.waitForTimeout(600);
    for (const combo of ["Control+a", "Alt+r", "Meta+a", "Control+ArrowRight"]) await page.keyboard.press(combo);
    await page.evaluate(() => {
      for (const key of ["a", "r", "ArrowRight"]) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key, repeat: true }));
      }
    });
    await page.waitForTimeout(250);
    expect(net.patches()).toHaveLength(0);
    await expect(page.locator("img").first()).toHaveAttribute("src", /portrait-0\.svg/); // nothing skipped either
    await page.keyboard.press("a");
    await expect.poll(() => net.patches().length).toBe(1);
  });
});
