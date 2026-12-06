import { describe, expect, it } from "vitest";
import { LIBRARY_PAGE_SIZE, NEEDS_REVIEW_PAGE_SIZE, SLIDESHOW_PAGE_SIZE } from "./constants";

// Feature 013 P3 (T4.8 item 3): the layout fixtures pass their own page size, so
// production's is pinned here. Setting either back to 8 or 24 must fail.
describe("page sizes (Feature 013 P3)", () => {
  it("Needs review and the Library show 48 to a page", () => {
    expect(NEEDS_REVIEW_PAGE_SIZE).toBe(48);
    expect(LIBRARY_PAGE_SIZE).toBe(48);
  });
  it("the slideshow section stays 16", () => {
    expect(SLIDESHOW_PAGE_SIZE).toBe(16);
  });
});
