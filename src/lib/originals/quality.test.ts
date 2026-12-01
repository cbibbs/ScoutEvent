import { describe, expect, it } from "vitest";
import {
  QUALITY_OPTIONS,
  qualityKnown,
  qualityPatch,
  readQuality,
} from "./quality";

describe("readQuality / qualityKnown", () => {
  it("a missing property reads as fast, and as unknown", () => {
    expect(readQuality({})).toBe("fast");
    expect(qualityKnown({})).toBe(false);
  });
  it.each([null, "", "ultra"])("%j reads as fast, and as known", (v) => {
    expect(readQuality({ photo_quality: v })).toBe("fast");
    expect(qualityKnown({ photo_quality: v })).toBe(true);
  });
  it("an explicit undefined value is still a present property", () => {
    expect(qualityKnown({ photo_quality: undefined })).toBe(true);
  });
  it.each(["fast", "sharp", "archive"] as const)("%s reads back as itself", (v) => {
    expect(readQuality({ photo_quality: v })).toBe(v);
    expect(qualityKnown({ photo_quality: v })).toBe(true);
  });
});

describe("qualityPatch", () => {
  it("is {} when unknown, whatever was chosen", () => {
    for (const v of ["fast", "sharp", "archive"] as const) {
      expect(qualityPatch(false, v)).toEqual({});
    }
  });
  it.each(["fast", "sharp", "archive"] as const)("names the column for %s when known", (v) => {
    expect(qualityPatch(true, v)).toEqual({ photo_quality: v });
  });
});

describe("QUALITY_OPTIONS", () => {
  it("lists fast, sharp, archive in order", () => {
    expect(QUALITY_OPTIONS.map((o) => o.value)).toEqual(["fast", "sharp", "archive"]);
    expect(QUALITY_OPTIONS.map((o) => o.label)).toEqual(["Fast", "Sharp", "Archive"]);
  });
  it("marks only Sharp unavailable", () => {
    expect(QUALITY_OPTIONS.map((o) => [o.value, o.unavailable])).toEqual([
      ["fast", false],
      ["sharp", true],
      ["archive", false],
    ]);
  });
  it("uses the design's wording", () => {
    const [fast, sharp, archive] = QUALITY_OPTIONS;
    expect(fast.description).toBe(
      "Sharp on a normal (1080p) screen. Smallest and quickest for guests to upload. About 1,500 photos per GB.",
    );
    expect(sharp.description).toBe(
      "Sharp on a 4K screen, and big enough to print at snapshot size. About 650 photos per GB. Not available yet.",
    );
    expect(archive.description).toBe(
      "Photos as Fast, plus each guest's original photo exactly as their phone took it, for printing or editing later. Originals are about 4 MB each, about 250 per GB, and are kept only while this site has space set aside for them. Photos upload normally either way.",
    );
  });
});
