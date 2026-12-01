import { describe, expect, it } from "vitest";
import { originalFilename } from "./filename";

const ID = "abcdef12-3456-7890-abcd-ef1234567890";

describe("originalFilename", () => {
  it.each([
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/heic", "heic"],
    ["image/heif", "heif"],
    ["image/webp", "webp"],
  ])("%s gives .%s", (type, ext) => {
    expect(originalFilename("wood-badge", ID, type)).toBe(`wood-badge-abcdef12.${ext}`);
  });

  it.each([["application/pdf"], ["image/gif"], [""], [null], [undefined]])(
    "an unknown type (%s) gives no extension",
    (type) => {
      expect(originalFilename("wood-badge", ID, type)).toBe("wood-badge-abcdef12");
    },
  );

  it("uses the slug and only the first 8 characters of the id", () => {
    const name = originalFilename("spring-camp", ID, "image/png");
    expect(name.startsWith("spring-camp-abcdef12.")).toBe(true);
    expect(name).not.toContain("3456");
  });

  it("ignores case and parameters in the stored type", () => {
    expect(originalFilename("s", ID, "IMAGE/JPEG; charset=binary")).toBe("s-abcdef12.jpg");
  });
});
