// Display wording for the owner's originals page (Feature 006 T3P.6).

export function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const LABELS: Record<string, string> = {
  "image/jpeg": "JPEG",
  "image/png": "PNG",
  "image/heic": "HEIC",
  "image/heif": "HEIF",
  "image/webp": "WEBP",
};

export function formatTypeLabel(contentType: string | null | undefined): string {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  return LABELS[type] ?? "unknown format";
}
