import { describe, expect, it } from "vitest";
import type { Photo } from "@/lib/supabase/types";
import { preloadTarget } from "./preload";
import { dropDecided, initQueue, skipCurrent } from "./session";

const p = (n: number): Photo =>
  ({
    id: `id-${String(n).padStart(2, "0")}`,
    created_at: `2026-11-30T10:00:${String(n).padStart(2, "0")}+00:00`,
    status: "pending",
  }) as Photo;
const ps = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => p(from + i));

describe("preloadTarget (Feature 015 §2a, P1)", () => {
  it("is null while the current photo is still loading", () => {
    expect(preloadTarget(initQueue(ps(1, 5), 10), "loading")).toBeNull();
  });
  it("is queue[1] once the current photo has loaded", () => {
    expect(preloadTarget(initQueue(ps(1, 5), 10), "loaded")?.id).toBe("id-02");
  });
  it("is queue[1] once the current photo has failed", () => {
    expect(preloadTarget(initQueue(ps(1, 5), 10), "failed")?.id).toBe("id-02");
  });
  it("is null when only the current photo is left", () => {
    expect(preloadTarget(initQueue(ps(1, 1), 10), "loaded")).toBeNull();
  });
  it("is null for an empty queue", () => {
    expect(preloadTarget(initQueue([], 10), "loaded")).toBeNull();
    expect(preloadTarget(initQueue([], 10), "loading")).toBeNull();
  });
  it("moves to queue[2] when queue[1] is dropped as decided elsewhere", () => {
    const s = dropDecided(initQueue(ps(1, 5), 10), ["id-02"]);
    expect(preloadTarget(s, "loaded")?.id).toBe("id-03");
  });
  it("follows a skip: the photo after the new current one", () => {
    const s = skipCurrent(initQueue(ps(1, 5), 10));
    expect(preloadTarget(s, "loaded")?.id).toBe("id-03");
  });
});
