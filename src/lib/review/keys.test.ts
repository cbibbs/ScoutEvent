import { describe, expect, it } from "vitest";
import { reviewKeyAction } from "./keys";

const key = (k: string, over: Partial<{ repeat: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) => ({
  key: k,
  repeat: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...over,
});

describe("reviewKeyAction", () => {
  it("maps the three shortcuts, either case", () => {
    expect(reviewKeyAction(key("a"))).toBe("approve");
    expect(reviewKeyAction(key("A"))).toBe("approve");
    expect(reviewKeyAction(key("r"))).toBe("reject");
    expect(reviewKeyAction(key("R"))).toBe("reject");
    expect(reviewKeyAction(key("ArrowRight"))).toBe("skip");
  });
  it("ignores other keys", () => {
    expect(reviewKeyAction(key("x"))).toBeNull();
    expect(reviewKeyAction(key("Enter"))).toBeNull();
  });
  it("ignores auto-repeat", () => {
    for (const k of ["a", "r", "ArrowRight"]) expect(reviewKeyAction(key(k, { repeat: true }))).toBeNull();
  });
  it("ignores Ctrl, Alt and Meta combinations", () => {
    for (const k of ["a", "r", "ArrowRight"]) {
      expect(reviewKeyAction(key(k, { ctrlKey: true }))).toBeNull();
      expect(reviewKeyAction(key(k, { altKey: true }))).toBeNull();
      expect(reviewKeyAction(key(k, { metaKey: true }))).toBeNull();
    }
  });
});
