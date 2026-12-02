import { describe, expect, it } from "vitest";
import { configFor } from "../../next.config";

// Lock 1 (Feature 010 design §7b): without the flag the config must be what a
// deployment gets, with no fixture page extension and no separate distDir.
describe("fixture build flag", () => {
  it("changes nothing when the flag is absent or not exactly 1", () => {
    expect(configFor({})).toEqual({});
    expect(configFor({ SCOUTEVENT_FIXTURES: "" })).toEqual({});
    expect(configFor({ SCOUTEVENT_FIXTURES: "true" })).toEqual({});
    expect(configFor({ SCOUTEVENT_FIXTURES: "0" })).toEqual({});
  });
  it("adds fixture.tsx and its own distDir when set to 1, keeping the defaults", () => {
    const c = configFor({ SCOUTEVENT_FIXTURES: "1" });
    expect(c.distDir).toBe(".next-fixtures");
    expect(c.pageExtensions).toEqual(
      expect.arrayContaining(["tsx", "ts", "jsx", "js", "fixture.tsx"]),
    );
  });
});
