// Reading and writing an event's photo quality (design §3c, "Reading the
// mode"). Pure, so it runs in Vitest without a DOM.
import type { PhotoQuality } from "@/lib/supabase/types";

const VALUES: readonly PhotoQuality[] = ["fast", "sharp", "archive"];

// `photo_quality` is absent at runtime until the migration applies,
// whatever the type says (specs/PROJECT.md, "Migrations and deploy order").
type MaybeQuality = { photo_quality?: unknown };

/** The mode, with anything missing or unrecognised read as `fast`. */
export function readQuality(event: MaybeQuality): PhotoQuality {
  const v = event.photo_quality;
  return VALUES.find((x) => x === v) ?? "fast";
}

/** Whether the property is present at all (not whether it is truthy). */
export function qualityKnown(event: object): boolean {
  return "photo_quality" in event;
}

/** The slice of an events update that concerns quality. */
export function qualityPatch(
  known: boolean,
  chosen: PhotoQuality,
): { photo_quality?: PhotoQuality } {
  return known ? { photo_quality: chosen } : {};
}

export interface QualityOption {
  value: PhotoQuality;
  label: string;
  description: string;
  unavailable: boolean;
}

export const QUALITY_OPTIONS: readonly QualityOption[] = [
  {
    value: "fast",
    label: "Fast",
    description:
      "Sharp on a normal (1080p) screen. Smallest and quickest for guests to upload. About 1,500 photos per GB.",
    unavailable: false,
  },
  {
    value: "sharp",
    label: "Sharp",
    description:
      "Sharp on a 4K screen, and big enough to print at snapshot size. About 650 photos per GB. Not available yet.",
    unavailable: true,
  },
  {
    value: "archive",
    label: "Archive",
    description:
      "Photos as Fast, plus each guest's original photo exactly as their phone took it, for printing or editing later. Originals are about 4 MB each, about 250 per GB, and are kept only while this site has space set aside for them. Photos upload normally either way.",
    unavailable: false,
  },
];
