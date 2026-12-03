import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LG_MIN_WIDTH } from "./useMinWidth";

// Feature 012 T3.8 item 1 (design §2e): the top-up's desktop gate and the
// layout's `lg:` must be the same media query. A query in rem follows the
// browser's default font size, as Tailwind's own breakpoints do; one in px does
// not. This pins the gate to the theme so the two cannot drift.

const read = (p: string) => readFileSync(path.resolve(__dirname, p), "utf8");
const breakpointLg = (css: string) => css.match(/--breakpoint-lg:\s*([^;]+);/)?.[1].trim();

describe("the desktop gate is Tailwind's lg", () => {
  it("is the installed theme's --breakpoint-lg, or globals.css's override of it", () => {
    const theme = breakpointLg(read("../../../node_modules/tailwindcss/theme.css"));
    const override = breakpointLg(read("../../app/globals.css"));
    expect(theme, "the installed theme defines --breakpoint-lg").toBeTruthy();
    expect(LG_MIN_WIDTH).toBe(override ?? theme);
  });

  it("is in rem, so it follows the browser's default font size as `lg:` does", () => {
    expect(LG_MIN_WIDTH).toMatch(/^[\d.]+rem$/);
  });
});
