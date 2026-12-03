import { describe, expect, it } from "vitest";
import {
  settingsDirty,
  settingsPatch,
  type SettingsValues,
} from "./settingsDirty";

const base: SettingsValues = {
  name: "Camporee",
  eventDate: "2027-01-15",
  uploadStartsAt: "2027-01-15T09:00",
  uploadEndsAt: "2027-01-16T18:30",
  moderationEnabled: true,
  slideshowInterval: 6,
  photoLimit: 1100,
  photoQuality: "fast",
};

describe("settingsPatch", () => {
  it("is exactly the columns the form saves", () => {
    expect(settingsPatch(base)).toEqual({
      name: "Camporee",
      event_date: "2027-01-15",
      upload_starts_at: new Date("2027-01-15T09:00").toISOString(),
      upload_ends_at: new Date("2027-01-16T18:30").toISOString(),
      moderation_enabled: true,
      slideshow_interval_seconds: 6,
      photo_limit: 1100,
      photo_quality: "fast",
    });
  });

  it("writes nulls for cleared fields and omits unknown columns", () => {
    expect(
      settingsPatch({
        ...base,
        eventDate: "",
        uploadStartsAt: "",
        uploadEndsAt: "",
        photoLimit: undefined,
        photoQuality: undefined,
      }),
    ).toEqual({
      name: "Camporee",
      event_date: null,
      upload_starts_at: null,
      upload_ends_at: null,
      moderation_enabled: true,
      slideshow_interval_seconds: 6,
    });
  });
});

describe("settingsDirty", () => {
  it("is clean when nothing changed", () => {
    expect(settingsDirty(base, { ...base })).toBe(false);
  });

  const edits: [string, Partial<SettingsValues>][] = [
    ["name", { name: "Camporee 2" }],
    ["event date", { eventDate: "2027-01-16" }],
    ["event date cleared", { eventDate: "" }],
    ["uploads open", { uploadStartsAt: "2027-01-15T10:00" }],
    ["uploads open cleared", { uploadStartsAt: "" }],
    ["uploads close", { uploadEndsAt: "2027-01-16T19:00" }],
    ["uploads close cleared", { uploadEndsAt: "" }],
    ["moderation", { moderationEnabled: false }],
    ["slideshow interval", { slideshowInterval: 8 }],
    ["photo limit", { photoLimit: 1200 }],
    ["photo quality", { photoQuality: "archive" }],
  ];
  for (const [label, edit] of edits) {
    it(`sees a changed ${label}`, () => {
      expect(settingsDirty(base, { ...base, ...edit })).toBe(true);
    });
  }

  it("treats an edit that is put back as no change", () => {
    const edited = { ...base, name: "x", slideshowInterval: 9 };
    expect(settingsDirty(base, edited)).toBe(true);
    expect(
      settingsDirty(base, { ...edited, name: base.name, slideshowInterval: 6 }),
    ).toBe(false);
  });

  it("compares as saved: an empty date is the same as a null one", () => {
    const empty = { ...base, eventDate: "", uploadStartsAt: "" };
    expect(settingsDirty(empty, { ...empty })).toBe(false);
  });

  it("compares dates as the instant that would be written", () => {
    expect(settingsPatch(base).upload_starts_at).toBe(
      new Date("2027-01-15T09:00").toISOString(),
    );
  });

  it("an unknown photo_quality is never a change and is never written", () => {
    const unknown = { ...base, photoQuality: undefined };
    expect(settingsDirty(unknown, { ...unknown })).toBe(false);
    expect(settingsPatch(unknown)).not.toHaveProperty("photo_quality");
    expect(settingsDirty(unknown, { ...unknown, name: "x" })).toBe(true);
  });

  it("an unknown photo_limit is never a change and is never written", () => {
    const unknown = { ...base, photoLimit: undefined };
    expect(settingsDirty(unknown, { ...unknown })).toBe(false);
    expect(settingsPatch(unknown)).not.toHaveProperty("photo_limit");
    expect(
      settingsDirty(unknown, { ...unknown, moderationEnabled: false }),
    ).toBe(true);
  });

  it("a known photo_limit of 0 is a real value, not 'unknown'", () => {
    expect(settingsDirty(base, { ...base, photoLimit: 0 })).toBe(true);
  });
});
