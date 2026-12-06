import type { Page } from "@playwright/test";
import { test, expect, type Net } from "./net";
import { slideshowScenario, tvPhoto } from "../../src/test/layoutFixtures";

// Feature 011 T5.1 (design §9b): the real `Slideshow` on a fixture page, its
// refresh answered by the network fake, its live updates by the realtime fake,
// time driven by `page.clock`.
//
// The scenario "steady" has six photos (n = 10 ... 60) and a 4 s display time,
// so the ticks fall at 4, 8, ... 28, 32 s and the 30 s refresh lands between
// two of them. The clock is paused as soon as the page is up, so the phase is
// fixed: the photo on screen at time t is the one after floor(t / 4) advances.
// Sizes are chosen so the pre-C26 component (`tick % photos.length`) shows a
// different photo after the first refresh in every row but the last two.

test.beforeEach(() => {
  test.skip(
    test.info().project.name !== "desktop-1280",
    "a TV is a desktop screen",
  );
});

const guest = (n: number) => `Guest ${n}`;

async function open(
  page: Page,
  net: Net,
  opts: { live?: boolean } = {},
): Promise<void> {
  const sc = slideshowScenario("steady");
  net.scenario = {
    db: [...sc.db],
    event: sc.event as unknown as Record<string, unknown>,
  };
  if (opts.live) net.realtime.answer();
  await page.clock.install();
  await page.goto("/fixtures/slideshow?s=steady", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForFunction(() => {
    const img = document.querySelector("img");
    return !!img && Object.keys(img).some((k) => k.startsWith("__reactProps"));
  });
  if (opts.live) {
    // Both channels (photos, event row) joined before time stops.
    await expect
      .poll(() => net.realtime.joins.filter((j) => !j.refused).length)
      .toBeGreaterThanOrEqual(2);
  }
  // Stop the clock where it is: from here only `runFor` moves it.
  // The margin is wide so the call cannot arrive after the time it names
  // ("Cannot fast-forward to the past"); the rows below assert that this gap
  // did not carry the page past the first refresh (`noRefreshYet`).
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 250);
}

const onScreen = (page: Page) => page.locator("img");
const expectShowing = (page: Page, n: number) =>
  expect(onScreen(page)).toHaveAttribute("alt", guest(n));
/**
 * The phase the rows depend on: the page was paused soon enough after mount
 * that no refresh has been asked for yet. A slow start fails here, loudly,
 * instead of passing against the wrong clock.
 */
const noRefreshYet = async (page: Page, net: Net) => {
  await page.waitForTimeout(300); // a request already fired reaches the fake
  expect(
    photoReads(net),
    "a photo read has already happened: the clock was paused too late after mount",
  ).toHaveLength(0);
};
const photoReads = (net: Net) =>
  net.requests.filter(
    (r) => r.method === "GET" && r.path === "/rest/v1/photos",
  );
const sec = (s: number) => s * 1000;

/** Waits until the refresh's three requests have been made, then lets the answers render. */
async function refreshLanded(page: Page, net: Net, reads: number) {
  await expect.poll(() => photoReads(net).length).toBeGreaterThanOrEqual(reads);
  await expect
    .poll(
      () =>
        net.requests.filter((r) => r.path === "/rest/v1/rpc/event_photo_count")
          .length,
    )
    .toBeGreaterThanOrEqual(reads);
  await page.waitForTimeout(300);
}

test("a photo joins and another leaves at the refresh: the screen keeps its photo, and its element", async ({
  page,
  net,
}) => {
  await open(page, net);
  await expectShowing(page, 10);
  await page.clock.runFor(sec(29)); // ticks at 4 ... 28: seven advances
  await noRefreshYet(page, net);
  await expectShowing(page, 20);
  await onScreen(page).evaluate(
    (el) => ((el as HTMLElement).dataset.mark = "same element"),
  );

  // Photo 10 is taken off the TV, and photo 70 is approved.
  net.scenario.db = [
    ...net.scenario.db.filter((p) => p.id !== tvPhoto(10).id),
    tvPhoto(70),
  ];
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30
  await refreshLanded(page, net, 1);
  await expectShowing(page, 20);
  await expect(onScreen(page)).toHaveAttribute("data-mark", "same element");

  // Display time was not shortened, and the walk goes on from where it was.
  await page.clock.runFor(sec(2)); // t = 33: the tick at 32
  await expectShowing(page, 30);
  // The new photo comes up in its turn, at the end of the pass, then the walk wraps past the one that left.
  await page.clock.runFor(sec(16)); // t = 49: ticks at 36, 40, 44, 48
  await expectShowing(page, 70);
  await page.clock.runFor(sec(4)); // t = 53
  await expectShowing(page, 20);
});

test("live arrivals take their place, and the refresh that re-sorts them moves nothing", async ({
  page,
  net,
}) => {
  await open(page, net, { live: true });
  await page.clock.runFor(sec(5)); // the tick at 4
  await expectShowing(page, 20);

  // Photo 25 is put back in the slideshow over a live update; photo 60 is taken off the TV (a signed-in screen is told; a deletion would not be, design §1c).
  net.realtime.pushChange("INSERT", tvPhoto(25));
  net.realtime.pushChange("UPDATE", { ...tvPhoto(60), in_slideshow: false });
  await page.waitForTimeout(300);
  await expectShowing(page, 20); // nothing on screen moved
  await page.clock.runFor(sec(4)); // t = 9: the tick at 8
  await expectShowing(page, 25); // reached at its place, not appended at the end

  // The server's rows come back in upload order, as they always do.
  net.scenario.db = [
    ...net.scenario.db.filter((p) => p.id !== tvPhoto(60).id),
    tvPhoto(25),
  ];
  await page.clock.runFor(sec(4)); // t = 13: the tick at 12
  await expectShowing(page, 30);
  await page.clock.runFor(sec(16)); // t = 29: ticks at 16, 20, 24, 28
  await expectShowing(page, 20); // 40, 50, then wrapped to 10, then 20
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30 re-sorts everything
  await refreshLanded(page, net, 1);
  await expectShowing(page, 20);
  await page.clock.runFor(sec(2)); // t = 33: the tick at 32
  await expectShowing(page, 25);
});

test("the photo on screen is taken off over a live update: cut at once, and a refresh already under way cannot bring it back", async ({
  page,
  net,
}) => {
  await open(page, net, { live: true });
  await page.clock.runFor(sec(29)); // seven advances: photo 20
  await noRefreshYet(page, net);
  await expectShowing(page, 20);

  const release = net.holdPhotoReads();
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30 is asked, and its photos read is held
  await expect.poll(() => photoReads(net).length).toBe(1);

  // Photo 20 is rejected. The held read will answer from before that: the fake database still has it.
  net.realtime.pushChange("UPDATE", { ...tvPhoto(20), status: "rejected" });
  await expectShowing(page, 30); // cut at once, to the one that would have followed

  release();
  await refreshLanded(page, net, 1);
  await expectShowing(page, 30); // the stale answer does not put it back

  // A full display time for the photo that replaced it (the tick at 32 is absorbed), then on,
  // and photo 20 never returns through the whole pass.
  await page.clock.runFor(sec(2)); // t = 33
  await expectShowing(page, 30);
  const walk = [40, 50, 60, 10, 30];
  for (const n of walk) {
    await page.clock.runFor(sec(4));
    await expectShowing(page, n);
  }
});

test("a signed-out screen learns of a removal only from the refresh: cut to the next photo, which then gets a full display time", async ({
  page,
  net,
}) => {
  await open(page, net); // the realtime fake is silent: no live updates
  await page.clock.runFor(sec(29));
  await noRefreshYet(page, net);
  await expectShowing(page, 20);

  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(20).id);
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30
  await refreshLanded(page, net, 1);
  await expectShowing(page, 30);

  await page.clock.runFor(sec(2)); // t = 33: the tick at 32 is absorbed
  await expectShowing(page, 30);
  await page.clock.runFor(sec(4)); // t = 37: the tick at 36
  await expectShowing(page, 40);
});

// Replaces "a refresh is not started while the previous one waits": design §4b's
// box (2026-12-05) bounds the wait at 25 s, under the 30 s tick, so a second
// refresh can no longer be seen starting while the first still waits.
test("a slow answer inside 25 s is still applied, and the next tick starts a fresh refresh", async ({
  page,
  net,
}) => {
  await open(page, net);
  const release = net.holdPhotoReads();
  await page.clock.runFor(sec(31)); // the refresh at 30
  await expect.poll(() => photoReads(net).length).toBe(1);
  await page.clock.runFor(sec(19)); // t = 50: twelve advances, back on photo 10
  await expectShowing(page, 10);
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(10).id);
  release(); // 20 s after it was asked: slow, not abandoned
  await refreshLanded(page, net, 1);
  await expect(onScreen(page)).not.toHaveAttribute("alt", guest(10));
  expect(photoReads(net)).toHaveLength(1);
  await page.clock.runFor(sec(11)); // t = 61: the refresh at 60
  await expect.poll(() => photoReads(net).length).toBe(2);
});

test("a burst of live arrivals does not stall the advance", async ({
  page,
  net,
}) => {
  await open(page, net, { live: true });
  // A photo approved every second for 13 s, so the page re-renders much more often than once
  // per display time. The interval must not be restarted by any of it.
  for (let i = 1; i <= 13; i++) {
    await page.clock.runFor(sec(1));
    net.realtime.pushChange("INSERT", tvPhoto(100 + i * 10));
  }
  await expectShowing(page, 40); // ticks at 4, 8, 12
});

test("a refresh that never answers is abandoned after 25 s, and the next one delivers a removal", async ({
  page,
  net,
}) => {
  await open(page, net); // signed out: the refresh is the only way to learn of a removal
  net.hangNextPhotoReads(); // the first refresh's photos read is never answered
  await page.clock.runFor(sec(31)); // the refresh at 30
  await expect.poll(() => photoReads(net).length).toBe(1);
  await expectShowing(page, 20);

  // Photo 40 is taken off the TV while that request hangs.
  net.scenario.db = net.scenario.db.filter((p) => p.id !== tvPhoto(40).id);
  await page.clock.runFor(sec(25)); // t = 56: the abandon at 55 has fired
  await page.clock.runFor(sec(5)); // t = 61: the refresh at 60 is a fresh one
  await refreshLanded(page, net, 2);
  expect(photoReads(net)).toHaveLength(2);
  await expect(onScreen(page)).not.toHaveAttribute("alt", guest(40));

  // And it does not come back: a whole pass and more without Guest 40.
  for (let i = 0; i < 7; i++) {
    await page.clock.runFor(sec(4));
    await expect(onScreen(page)).not.toHaveAttribute("alt", guest(40));
  }
});

// Feature 011 T4.5, item 1: the display time is live. "When I changed the time to
// 30 seconds, I had to reload the TV display."
test("a new display time pushed over the events row is used from the next advance", async ({
  page,
  net,
}) => {
  await open(page, net, { live: true });
  await page.clock.runFor(sec(5)); // the tick at 4
  await expectShowing(page, 20);

  const event = net.scenario.event as Record<string, unknown>;
  event.slideshow_interval_seconds = 10;
  net.realtime.pushChange("UPDATE", { ...event }, undefined, "events");
  await page.waitForTimeout(300);
  await page.clock.runFor(sec(8)); // t = 13: the old time would have ticked at 8 and 12
  await expectShowing(page, 20);
  await page.clock.runFor(sec(3)); // t = 16: 10 s after the change
  await expectShowing(page, 30);
  await page.clock.runFor(sec(8)); // t = 24
  await expectShowing(page, 30);
  await page.clock.runFor(sec(3)); // t = 27
  await expectShowing(page, 40);
});

test("a new display time read by the refresh is used from the next advance", async ({
  page,
  net,
}) => {
  await open(page, net); // signed out: the refresh is the only way to learn of it
  await page.clock.runFor(sec(29));
  await noRefreshYet(page, net);
  await expectShowing(page, 20);

  (net.scenario.event as Record<string, unknown>).slideshow_interval_seconds = 10;
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30
  await refreshLanded(page, net, 1);
  await expectShowing(page, 20);
  await page.clock.runFor(sec(9)); // t = 40: the old time would have ticked at 32, 36, 40
  await expectShowing(page, 20);
  await page.clock.runFor(sec(2)); // t = 42: 10 s after the answer
  await expectShowing(page, 30);
});

// Feature 011 T4.7 item 2: a refresh that read the event before a live update, and lands
// after it, must not put the old fields back.
test("a refresh that read the event before a live update does not put the old display time back", async ({
  page,
  net,
}) => {
  await open(page, net, { live: true });
  await page.clock.runFor(sec(29)); // seven advances: photo 20
  await noRefreshYet(page, net);
  await expectShowing(page, 20);

  const release = net.holdEventReads();
  await page.clock.runFor(sec(2)); // t = 31: the refresh at 30 asks for the event; its read is held
  await expect
    .poll(() => net.requests.filter((r) => r.path === "/rest/v1/events" && r.method === "GET").length)
    .toBe(1);
  // The database the held read will answer from still says 4 s; the live update says 10 s.
  const event = net.scenario.event as Record<string, unknown>;
  net.realtime.pushChange("UPDATE", { ...event, slideshow_interval_seconds: 10 }, undefined, "events");
  await page.waitForTimeout(300);
  release();
  await refreshLanded(page, net, 1);
  await expectShowing(page, 20);
  await page.clock.runFor(sec(9)); // t = 40: at 4 s it would have ticked at 35 and 39
  await expectShowing(page, 20);
  await page.clock.runFor(sec(2)); // t = 42: 10 s after the update
  await expectShowing(page, 30);
});
