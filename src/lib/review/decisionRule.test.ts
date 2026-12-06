import { describe, expect, it } from "vitest";
import { DECISION_DWELL_MS, decisionReady, photoLoadFor, settled } from "./decisionRule";

// Feature 010 design §3g (P5): Approve and Reject only on a photo that has
// loaded and been on screen DECISION_DWELL_MS. Skip is never gated, so it is
// not part of this rule.

describe("decisionReady", () => {
  const T0 = 10_000;

  it("the dwell is 400ms", () => {
    expect(DECISION_DWELL_MS).toBe(400);
  });

  it("is false while the image is loading, however long it has been", () => {
    expect(decisionReady({ load: "loading", loadedAt: null }, T0 + 60_000, 400)).toBe(false);
  });

  it("is false when the image failed, however long ago", () => {
    expect(decisionReady({ load: "failed", loadedAt: null }, T0 + 60_000, 400)).toBe(false);
    // Even a stray timestamp cannot make a failed image decidable.
    expect(decisionReady({ load: "failed", loadedAt: T0 }, T0 + 60_000, 400)).toBe(false);
  });

  it("is false 399ms after it loaded", () => {
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 399, 400)).toBe(false);
  });

  it("is true at exactly 400ms", () => {
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 400, 400)).toBe(true);
  });

  it("is true well after the dwell", () => {
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 8_000, 400)).toBe(true);
  });

  it("is false at the instant it loaded", () => {
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0, 400)).toBe(false);
  });

  it("is false when 'loaded' has no timestamp, or the clock is before it", () => {
    expect(decisionReady({ load: "loaded", loadedAt: null }, T0 + 5_000, 400)).toBe(false);
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 - 1, 400)).toBe(false);
  });

  it("uses the dwell it is given", () => {
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 100, 100)).toBe(true);
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 99, 100)).toBe(false);
  });

  it("defaults to DECISION_DWELL_MS", () => {
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 399)).toBe(false);
    expect(decisionReady({ load: "loaded", loadedAt: T0 }, T0 + 400)).toBe(true);
  });
});

describe("photoLoadFor", () => {
  it("is 'loading' when nothing has been recorded", () => {
    expect(photoLoadFor(null, "a")).toEqual({ load: "loading", loadedAt: null });
  });

  it("is 'loading' for a photo other than the one recorded, so nothing needs resetting", () => {
    const rec = { photoId: "a", load: "loaded" as const, loadedAt: 5 };
    expect(photoLoadFor(rec, "b")).toEqual({ load: "loading", loadedAt: null });
  });

  it("returns the record for the current photo", () => {
    expect(photoLoadFor({ photoId: "a", load: "loaded", loadedAt: 5 }, "a")).toEqual({
      load: "loaded",
      loadedAt: 5,
    });
    expect(photoLoadFor({ photoId: "a", load: "failed", loadedAt: null }, "a")).toEqual({
      load: "failed",
      loadedAt: null,
    });
  });

  it("is 'loading' when there is no current photo", () => {
    expect(photoLoadFor({ photoId: "a", load: "loaded", loadedAt: 5 }, undefined)).toEqual({
      load: "loading",
      loadedAt: null,
    });
  });
});

// Feature 013 design §5 (P6): a grid's cards ignore clicks until the dwell has
// passed since a card last left the grid.
describe("settled", () => {
  const T0 = 10_000;
  it("is true when no card has left", () => {
    expect(settled(null, T0)).toBe(true);
  });
  it("is false 399ms after a card left", () => {
    expect(settled(T0, T0 + 399)).toBe(false);
  });
  it("is true at exactly 400ms, and after", () => {
    expect(settled(T0, T0 + 400)).toBe(true);
    expect(settled(T0, T0 + 60_000)).toBe(true);
  });
  it("is false at the very instant a card left", () => {
    expect(settled(T0, T0)).toBe(false);
  });
  it("takes the interval as a parameter", () => {
    expect(settled(T0, T0 + 99, 100)).toBe(false);
    expect(settled(T0, T0 + 100, 100)).toBe(true);
  });
});
