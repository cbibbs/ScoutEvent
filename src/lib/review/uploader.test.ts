import { describe, expect, it } from "vitest";
import { uploaderLabel } from "./uploader";

describe("uploaderLabel (Feature 013 §16c, US-74)", () => {
  it("shows a name as given", () => {
    expect(uploaderLabel("Ann")).toEqual({ text: "Ann", guest: false });
  });
  it("trims a name", () => {
    expect(uploaderLabel("  Ann  ")).toEqual({ text: "Ann", guest: false });
  });
  it("says Guest for null, empty and blank", () => {
    expect(uploaderLabel(null)).toEqual({ text: "Guest", guest: true });
    expect(uploaderLabel("")).toEqual({ text: "Guest", guest: true });
    expect(uploaderLabel("   ")).toEqual({ text: "Guest", guest: true });
  });
  it("does not treat a typed Guest as the fallback", () => {
    expect(uploaderLabel("Guest")).toEqual({ text: "Guest", guest: false });
  });
});
