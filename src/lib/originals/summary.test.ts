import { describe, expect, it } from "vitest";
import { formatMegabytes, formatTypeLabel } from "./summary";

describe("formatMegabytes", () => {
  it.each([
    [0, "0.0 MB"],
    [4_404_019, "4.2 MB"],
    [1_048_576, "1.0 MB"],
    [26_214_400, "25.0 MB"],
  ])("%d bytes is %s", (n, out) => {
    expect(formatMegabytes(n)).toBe(out);
  });
});

describe("formatTypeLabel", () => {
  it.each([
    ["image/jpeg", "JPEG"],
    ["image/png", "PNG"],
    ["image/heic", "HEIC"],
    ["image/heif", "HEIF"],
    ["image/webp", "WEBP"],
    ["IMAGE/JPEG; x=y", "JPEG"],
  ])("%s is %s", (t, out) => expect(formatTypeLabel(t)).toBe(out));

  it("an unknown or missing type says so", () => {
    expect(formatTypeLabel("application/pdf")).toBe("unknown format");
    expect(formatTypeLabel(null)).toBe("unknown format");
    expect(formatTypeLabel(undefined)).toBe("unknown format");
  });
});
