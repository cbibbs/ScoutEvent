import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { decide, imageLoaded, openReview, review } from "./helpers";
import { fixturePhoto } from "../../src/test/layoutFixtures";

// Feature 015 T2.2: the review screen fetches the next photo's image and the
// next batch ahead, and the decision rule is untouched by it (design §6c).
// Photo n of the "deciding" scenario's image is `<shape>-n.svg`, the shape
// cycling portrait, landscape, wide.

type Shown = { src: string; complete: boolean };
type Spy = { shown: Shown[]; sawLoading: boolean };

/** Watches the page for every <img> that is added, and whether it was already loaded, and for any "Loading" text. */
async function spyOnScreen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const spy = { shown: [] as Shown[], sawLoading: false };
    (window as unknown as { __spy: Spy }).__spy = spy;
    const look = () => {
      const t = document.body.innerText;
      if (t.includes("Loading photo…") || /(^|\n)Loading…(\n|$)/.test(t)) spy.sawLoading = true;
    };
    new MutationObserver((muts) => {
      for (const m of muts) {
        m.addedNodes.forEach((n) => {
          if (!(n instanceof Element)) return;
          const imgs = n instanceof HTMLImageElement ? [n] : Array.from(n.querySelectorAll("img"));
          for (const img of imgs) spy.shown.push({ src: img.src, complete: img.complete && img.naturalWidth > 0 });
        });
      }
      look();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
}
const spied = (page: Page) => page.evaluate(() => (window as unknown as { __spy: Spy }).__spy);

const asked = (net: Net, name: string) => net.imagesAsked().filter((p) => p === name).length;
const listReadsAfter = (net: Net, id: string) =>
  net.requests.filter(
    (r) =>
      r.method === "GET" &&
      r.path === "/rest/v1/photos" &&
      r.query.includes("limit=") &&
      decodeURIComponent(r.query).includes(`id.gt.${id}`),
  );
/** Photo n's image name, as the fake serves it. */
const imageOf = (n: number) => fixturePhoto(n).storage_path.replace(/^.*\//, "");

test.describe("review fetches ahead: the next image (US-71, P1, P2)", () => {
  test("only the current image is asked for while it is held; the next once it has loaded, before any decision; no third", async ({ page, net }) => {
    const release = net.holdImages();
    await openReview(page, net, "deciding");
    await page.waitForTimeout(500);
    expect(net.imagesAsked(), "the held current photo's image only").toEqual([imageOf(0)]);
    release();
    await imageLoaded(page);
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(1));
    await page.waitForTimeout(500);
    expect(net.imagesAsked(), "one photo ahead, no more").toEqual([imageOf(0), imageOf(1)]);
    expect(net.patches(), "nothing was decided").toHaveLength(0);
  });

  test("the current image failing to load: the next is fetched and no third (T5.5 item 2)", async ({ page, net }) => {
    net.failImages();
    await openReview(page, net, "deciding");
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(1));
    await page.waitForTimeout(600);
    expect(net.imagesAsked(), "the current and the next, no third").toEqual([imageOf(0), imageOf(1)]);
  });

  test("fetching ahead adds nothing to the page: one <img>, no preload <link> (T5.5 item 2)", async ({ page, net }) => {
    await openReview(page, net, "deciding");
    await imageLoaded(page);
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(1));
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.images.length), "one image in the page").toBe(1);
    expect(await page.locator('link[rel="preload"][as="image"], link[rel="prefetch"][as="image"]').count(), "no image preload link (the framework's own script and font links are not ours)").toBe(0);
  });

  test("after Approve the next photo appears already loaded, with no new request, and 'Loading photo…' is never shown", async ({ page, net }) => {
    await openReview(page, net, "deciding");
    await imageLoaded(page);
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(1));
    await page.waitForTimeout(400); // the preload has finished
    await spyOnScreen(page);
    await decide(page, "approve");
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(1).replace(".", "\\.")));
    await page.waitForTimeout(300);
    const spy = await spied(page);
    const second = spy.shown.find((s) => s.src.endsWith(imageOf(1)));
    expect(second, "the next photo's <img> was mounted").toBeTruthy();
    expect(second!.complete, "complete the moment it was mounted").toBe(true);
    expect(spy.sawLoading, "'Loading photo…' never shown").toBe(false);
    expect(asked(net, imageOf(1)), "fetched once, not again").toBe(1);
  });

  test("the next photo decided elsewhere over realtime: the photo shown is the one after it, and its image was fetched ahead", async ({ page, net }) => {
    net.realtime.answer();
    await openReview(page, net, "deciding");
    await expect.poll(() => net.realtime.joins.filter((j) => !j.refused).length).toBeGreaterThan(0);
    await imageLoaded(page);
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(1));
    await page.waitForTimeout(300);
    net.realtime.pushChange("UPDATE", { ...fixturePhoto(1), status: "approved", in_slideshow: true });
    // The target moved to the photo after the one decided elsewhere.
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(2));
    await page.waitForTimeout(300);
    await spyOnScreen(page);
    await decide(page, "approve");
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(2).replace(".", "\\.")));
    await page.waitForTimeout(300);
    const spy = await spied(page);
    expect(spy.shown.find((s) => s.src.endsWith(imageOf(2)))?.complete).toBe(true);
    expect(asked(net, imageOf(2)), "fetched once").toBe(1);
    expect(spy.sawLoading).toBe(false);
  });
});

test.describe("review fetches ahead: the decision rule holds (US-72, P4)", () => {
  test("a preloaded photo ignores Approve by tap and by key at about 100 ms, and takes it at about 500 ms", async ({ page, net }) => {
    await openReview(page, net, "deciding");
    await imageLoaded(page);
    // Not a wait for the next image's request: this row must also pass against
    // today's code, where there is none (tasks T2.2). Time enough for a fetch
    // ahead to finish, and for the first photo's 400 ms to pass.
    await page.waitForTimeout(1000);
    await page.keyboard.press("a");
    await expect.poll(() => net.patches().length).toBe(1);
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(1).replace(".", "\\.")));
    await page.waitForTimeout(100); // the second photo has been on screen about 100 ms
    await review(page).approve.click({ force: true });
    await page.keyboard.press("a");
    await page.keyboard.press("r");
    await page.waitForTimeout(150);
    expect(net.patches(), "the photo fetched ahead is not decided 100 ms after it appears").toHaveLength(1);
    await page.waitForTimeout(400); // about 650 ms in
    await review(page).approve.click();
    await expect.poll(() => net.patches().length).toBe(2);
    expect(net.patches()[1].query).toContain(fixturePhoto(1).id);
  });
});

test.describe("review fetches ahead: the next batch (US-71, P3)", () => {
  // The first page holds photos 0-9. Eight skips leave the ninth on screen
  // with two photos left.
  async function toNinth(page: Page, net: Net) {
    await openReview(page, net, "deciding");
    await imageLoaded(page);
    for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(8).replace(".", "\\.")));
  }

  test("at the ninth of ten the next list is read, and the eleventh photo appears loaded, without a second fetch", async ({ page, net }) => {
    await toNinth(page, net);
    await expect.poll(() => listReadsAfter(net, fixturePhoto(9).id).length).toBeGreaterThan(0);
    await spyOnScreen(page);
    await page.keyboard.press("ArrowRight"); // the tenth
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(9).replace(".", "\\.")));
    await expect.poll(() => net.imagesAsked()).toContain(imageOf(10));
    // Requested is not loaded: under load the response can come late. The page's
    // resource timing lists the eleventh image once it has finished loading.
    await page.waitForFunction(
      (name) => performance.getEntriesByType("resource").some((e) => e.name.endsWith(name) && (e as PerformanceResourceTiming).responseEnd > 0),
      imageOf(10),
    );
    // Finished loading is not decoded and painted: let two frames pass, and then
    // wait the dwell out with room to spare, so a loaded machine cannot show the
    // eleventh before it is ready (Feature 015 T5.7).
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await page.waitForTimeout(800);
    await page.keyboard.press("ArrowRight"); // the eleventh
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(10).replace(".", "\\.")));
    await page.waitForTimeout(200);
    const spy = await spied(page);
    expect(spy.shown.find((s) => s.src.endsWith(imageOf(10)))?.complete).toBe(true);
    expect(asked(net, imageOf(10)), "the eleventh is not fetched a second time").toBe(1);
    // No `sawLoading` assertion here (Feature 015 T5.7, "Decided 2026-12-06"): the browser
    // may drop its list of available images at any time, so "no Loading… flash" is
    // stronger than the platform guarantees. US-71's "without fetching it again" is
    // asserted above (no second request) and by `complete`.
  });

  test("a background read that fails shows nothing; at the end of the batch a foreground read is made, its failure is shown, and 'Try again' loads", async ({ page, net }) => {
    net.failListReads();
    await toNinth(page, net);
    await expect.poll(() => listReadsAfter(net, fixturePhoto(9).id).length).toBe(1);
    await page.waitForTimeout(400);
    await expect(page.getByText(/Couldn.t load more photos/)).toHaveCount(0);
    await expect(review(page).image).toBeVisible();
    await page.keyboard.press("ArrowRight"); // the tenth: still held, nothing shown
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(9).replace(".", "\\.")));
    await page.waitForTimeout(300);
    await expect(page.getByText(/Couldn.t load more photos/)).toHaveCount(0);
    expect(listReadsAfter(net, fixturePhoto(9).id), "no second read while photos remain").toHaveLength(1);
    await page.keyboard.press("ArrowRight"); // the batch has run out
    await expect.poll(() => listReadsAfter(net, fixturePhoto(9).id).length).toBe(2);
    await expect(page.getByText(/Couldn.t load more photos/)).toBeVisible();
    net.failListReads(false);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(review(page).image).toHaveAttribute("src", new RegExp(imageOf(10).replace(".", "\\.")));
  });

  test("a page read that lands after leaving review starts no count read (T5.5 item 1)", async ({ page, net }) => {
    const release = net.holdListReads();
    await toNinth(page, net);
    await expect.poll(() => listReadsAfter(net, fixturePhoto(9).id).length).toBe(1);
    await page.waitForTimeout(1200); // counts from the skips have settled
    await review(page).exit.click();
    await expect(page).not.toHaveURL(/\/fixtures\/review/);
    const heads = () => net.requests.filter((r) => r.method === "HEAD").length;
    const before = heads();
    release();
    await page.waitForTimeout(1800); // past the 800 ms debounce, with room
    expect(heads(), "no count read after leaving").toBe(before);
  });
});
