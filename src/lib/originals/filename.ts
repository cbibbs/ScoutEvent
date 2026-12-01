// The download's filename (Feature 006 T3P.6; design §3c). An original's
// reserved name has no extension, so one is taken from the object's stored
// content type. Anything unrecognised gets none.

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/webp": "webp",
};

export function originalFilename(
  slug: string,
  photoId: string,
  contentType: string | null | undefined,
): string {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  const ext = EXTENSIONS[type];
  return `${slug}-${photoId.slice(0, 8)}${ext ? `.${ext}` : ""}`;
}
