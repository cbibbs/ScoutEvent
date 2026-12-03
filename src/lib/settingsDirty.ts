// Whether Settings has anything to save (Feature 010 T5.6). Pure, so it runs
// in Vitest without a DOM.
//
// "Changed" means changed as the field would be saved: each side is reduced to
// the value the update would write, then compared. A field edited and put back
// is therefore not a change.
import type { PhotoQuality } from "@/lib/supabase/types";
import { qualityPatch } from "@/lib/originals/quality";

export type SettingsValues = {
  name: string;
  eventDate: string;
  /** `datetime-local` text ("YYYY-MM-DDTHH:mm", local time) or "". */
  uploadStartsAt: string;
  uploadEndsAt: string;
  moderationEnabled: boolean;
  slideshowInterval: number;
  /** `undefined` when the column is not known to exist yet (migration not applied). */
  photoLimit: number | undefined;
  /** `undefined` when the column is not known to exist yet. */
  photoQuality: PhotoQuality | undefined;
};

function isoOrNull(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  // An unparseable value cannot be written as an instant; compare it raw.
  return Number.isNaN(d.getTime()) ? `invalid:${local}` : d.toISOString();
}

/** The slice of an `events` update these values would write. Unknown columns are omitted. */
export function settingsPatch(v: SettingsValues) {
  return {
    name: v.name,
    event_date: v.eventDate || null,
    upload_starts_at: isoOrNull(v.uploadStartsAt),
    upload_ends_at: isoOrNull(v.uploadEndsAt),
    moderation_enabled: v.moderationEnabled,
    slideshow_interval_seconds: v.slideshowInterval,
    ...(typeof v.photoLimit === "number" ? { photo_limit: v.photoLimit } : {}),
    ...qualityPatch(v.photoQuality !== undefined, v.photoQuality ?? "fast"),
  };
}

/** True when saving `current` would change anything relative to `baseline`. */
export function settingsDirty(
  baseline: SettingsValues,
  current: SettingsValues,
): boolean {
  const a: Record<string, unknown> = settingsPatch(baseline);
  const b: Record<string, unknown> = settingsPatch(current);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!Object.is(a[k], b[k])) return true;
  }
  return false;
}
