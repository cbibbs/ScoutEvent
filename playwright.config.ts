import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// The layout check (Feature 010 design §7). It builds the app in fixture mode
// and drives a browser against fixture pages. It must never reach the live
// project, by three locks (design §7b):
//   1. fixture pages exist only in a build made with SCOUTEVENT_FIXTURES=1;
//   2. that build's Supabase URL is a `.invalid` host (set below);
//   3. the browser fails any request to any host but this server and that
//      `.invalid` host (test/layout/net.ts).

const PORT = Number(process.env.SCOUTEVENT_LAYOUT_PORT ?? 3417);

// Chrome 158 is already in the container; nothing is downloaded. Override
// with SCOUTEVENT_CHROME.
const CHROME =
  process.env.SCOUTEVENT_CHROME ??
  ["/opt/pw-browsers/chromium", "/usr/bin/google-chrome"].find((p) => existsSync(p));

// Set in the process environment, which Next reads before any .env file, so a
// developer's .env.local (the real project) can never leak into this build.
export const FIXTURE_SUPABASE_URL = "http://supabase.fixture.invalid";
const fixtureEnv = {
  SCOUTEVENT_FIXTURES: "1",
  NEXT_PUBLIC_SUPABASE_URL: FIXTURE_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture-anon-key-not-a-real-key",
};

const phone = (name: string, width: number, height: number) => ({
  name,
  use: {
    ...devices["Pixel 7"],
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
});

export default defineConfig({
  testDir: "./test/layout",
  outputDir: "./test-results/artifacts",
  reporter: [["list"]],
  fullyParallel: true,
  workers: 4,
  retries: 0,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    launchOptions: { executablePath: CHROME },
  },
  projects: [
    phone("phone-360", 360, 640),
    phone("phone-390", 390, 664),
    {
      name: "landscape",
      use: {
        ...devices["Pixel 7 landscape"],
        viewport: { width: 844, height: 390 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "desktop-1024",
      use: { viewport: { width: 1024, height: 768 }, hasTouch: false, isMobile: false },
    },
    {
      name: "desktop-1280",
      use: { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false },
    },
  ],
  webServer: {
    command: `npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/fixtures/smoke`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: fixtureEnv,
    stdout: "ignore",
    stderr: "pipe",
  },
});
