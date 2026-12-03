"use client";

import { Fragment, useId, useState } from "react";
import { PhoneDisclosure } from "@/components/manage/PhoneDisclosure";
import {
  settingsDirty,
  settingsPatch,
  type SettingsValues,
} from "@/lib/settingsDirty";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Event, PhotoQuality } from "@/lib/supabase/types";
import {
  QUALITY_OPTIONS,
  qualityKnown,
  readQuality,
} from "@/lib/originals/quality";

function toLocalInputValue(iso: string | null): string {
  if (!iso) return "";
  // datetime-local wants "YYYY-MM-DDTHH:mm" in local time, no timezone.
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventSettingsForm({ event }: { event: Event }) {
  const router = useRouter();
  const statusId = useId();
  const [name, setName] = useState(event.name);
  const [eventDate, setEventDate] = useState(event.event_date ?? "");
  const [uploadStartsAt, setUploadStartsAt] = useState(
    toLocalInputValue(event.upload_starts_at),
  );
  const [uploadEndsAt, setUploadEndsAt] = useState(
    toLocalInputValue(event.upload_ends_at),
  );
  const [moderationEnabled, setModerationEnabled] = useState(
    event.moderation_enabled,
  );
  const [slideshowInterval, setSlideshowInterval] = useState(
    event.slideshow_interval_seconds,
  );
  // `event.photo_limit` reads as `undefined` at runtime if Feature 007's
  // migration hasn't been applied yet, even though the type says
  // `number` — Postgres just never sent the column back. Tracked
  // separately from a plain "is it falsy" check so the rest of this
  // form can tell "not yet migrated" apart from "the organizer typed 0"
  // (specs/PROJECT.md, "Migrations and deploy order"; design.md §2/§3).
  const photoLimitKnown = typeof event.photo_limit === "number";
  const [photoLimit, setPhotoLimit] = useState(event.photo_limit);
  // Same rule as the photo limit: the column is absent until its migration
  // applies, so "missing" must stay distinguishable and must leave the save
  // untouched (tasks T1.3; PROJECT.md, "Migrations and deploy order").
  const photoQualityKnown = qualityKnown(event);
  const [photoQuality, setPhotoQuality] = useState<PhotoQuality>(
    readQuality(event),
  );
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );
  const [error, setError] = useState<string | null>(null);

  // The values as the form holds them now, and as they were last saved.
  // "Is there anything to save" is computed from these in render, so there is
  // no effect or ref to drift (T5.6). The same state feeds the Settings
  // disclosure's header below, which is why this component renders it.
  const current: SettingsValues = {
    name,
    eventDate,
    uploadStartsAt,
    uploadEndsAt,
    moderationEnabled,
    slideshowInterval,
    photoLimit: photoLimitKnown ? photoLimit : undefined,
    photoQuality: photoQualityKnown ? photoQuality : undefined,
  };
  const [baseline, setBaseline] = useState<SettingsValues>(current);
  const dirty = settingsDirty(baseline, current);
  const saving = status === "saving";

  // Any edit makes an earlier outcome stale: the error goes and "Saved" no
  // longer applies, so a revert after a save reads "No changes". An edit
  // during a save leaves the save's own state alone, the error included: a
  // keystroke handled before React has re-rendered a failed save would
  // otherwise still see "saving" and wipe the error that save just set.
  function edited() {
    if (status === "saving") return;
    setStatus("idle");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("saving");
    setError(null);

    // Clearing the number input to retype it yields "", and Number("")
    // is 0. In practice React writes "0" back into the field and the
    // browser's own `min={1}` check stops the submit with its bubble before
    // this handler runs. This check stays as a backstop, so a limit that
    // makes the event permanently full is refused client-side whatever the
    // browser does; the DB check constraint is the backstop behind it, not
    // the only guard (design.md §2). The layout check reaches this guard
    // only by switching the browser's validation off.
    //
    // Only validated (and only sent) when the column is actually known to
    // exist. Absent is not invalid: before this validation existed, this
    // form's only job for stopping uploads was editing `upload_ends_at`,
    // and a migration not being applied yet must never take that away —
    // an `undefined` limit failing this guard would refuse *every* save,
    // including one that has nothing to do with the photo limit
    // (specs/PROJECT.md, "Migrations and deploy order").
    if (photoLimitKnown && (!Number.isFinite(photoLimit) || photoLimit < 1)) {
      setStatus("error");
      setError("Photo limit must be at least 1.");
      return;
    }

    const supabase = createClient();
    const { error } = await supabase
      .from("events")
      .update(settingsPatch(current))
      .eq("id", event.id);

    if (error) {
      setStatus("error");
      setError(error.message);
      return;
    }

    setBaseline(current);
    setStatus("saved");
    router.refresh();
  }

  return (
    <PhoneDisclosure
      title="Settings"
      badge={dirty ? "Unsaved" : undefined}
    >
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col">
        <span className="field-label">Event name</span>
        <input
          required
          value={name}
          onChange={(e) => { setName(e.target.value); edited(); }}
          className="input"
        />
      </label>

      <label className="flex flex-col">
        <span className="field-label">Event date</span>
        <input
          type="date"
          value={eventDate}
          onChange={(e) => { setEventDate(e.target.value); edited(); }}
          className="input"
        />
      </label>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col">
          <span className="field-label">Uploads open (optional)</span>
          <input
            type="datetime-local"
            value={uploadStartsAt}
            onChange={(e) => { setUploadStartsAt(e.target.value); edited(); }}
            className="input"
          />
        </label>
        <label className="flex flex-col">
          <span className="field-label">Uploads close (optional)</span>
          <input
            type="datetime-local"
            value={uploadEndsAt}
            onChange={(e) => { setUploadEndsAt(e.target.value); edited(); }}
            className="input"
          />
        </label>
      </div>

      <label className="flex flex-col">
        <span className="field-label">
          Slideshow advance interval (seconds)
        </span>
        <input
          type="number"
          min={2}
          max={60}
          value={slideshowInterval}
          onChange={(e) => { setSlideshowInterval(Number(e.target.value)); edited(); }}
          className="input w-32"
        />
      </label>

      <label className="flex flex-col">
        <span className="field-label">Photo limit for this event</span>
        <input
          type="number"
          min={1}
          value={photoLimitKnown ? photoLimit : ""}
          disabled={!photoLimitKnown}
          onChange={(e) => { setPhotoLimit(Number(e.target.value)); edited(); }}
          className="input w-32"
        />
        <span className="mt-1 text-[13px] text-ink-soft">
          {photoLimitKnown
            ? "Guests can't upload past this many photos. Raise it here if a real event legitimately hits the cap — it never has to be dead in the water mid-occasion."
            : "Not available on this event yet — a database update for this feature hasn't been applied. Everything else on this form still saves normally."}
        </span>
      </label>

      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="field-label">Photo quality</legend>
        {photoQualityKnown ? (
          <>
            {QUALITY_OPTIONS.map((o) => (
              <Fragment key={o.value}>
              <label
                className={`flex min-h-11 items-start gap-3 rounded-md border border-border-soft px-3 py-2 ${
                  o.unavailable ? "opacity-60" : "cursor-pointer"
                }`}
              >
                <input
                  type="radio"
                  name="photo_quality"
                  value={o.value}
                  checked={photoQuality === o.value}
                  disabled={o.unavailable}
                  onChange={() => { setPhotoQuality(o.value); edited(); }}
                  className="mt-1 shrink-0"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-semibold">{o.label}</span>
                  <span className="text-[13px] text-ink-soft">
                    {o.description}
                  </span>
                </span>
              </label>
              {o.value === "archive" && (
                <Link
                  href={`/dashboard/${event.slug}/originals`}
                  prefetch={false}
                  className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-primary underline"
                >
                  See the originals kept for this event
                </Link>
              )}
              </Fragment>
            ))}
            <p className="text-[13px] text-ink-soft">
              Applies to photos uploaded from now on. Photos already uploaded
              keep the quality they had.
            </p>
          </>
        ) : (
          <p className="text-[13px] text-ink-soft">
            Not available on this event yet — a database update for this
            feature hasn&apos;t been applied. Everything else on this form
            still saves normally.
          </p>
        )}
      </fieldset>

      <label className="flex items-center gap-2 max-lg:min-h-11">
        <input
          type="checkbox"
          checked={moderationEnabled}
          onChange={(e) => { setModerationEnabled(e.target.checked); edited(); }}
        />
        <span className="text-sm text-ink-soft">
          Require my approval before photos appear (moderation)
        </span>
      </label>
      {!moderationEnabled && (
        <p className="-mt-2 rounded-md bg-warn-tint px-3 py-2 text-[13px] text-warn">
          With moderation off, photos appear immediately and the
          slideshow&apos;s join QR won&apos;t be shown — nothing should
          invite a roomful of strangers to put something on screen
          unreviewed. You can still share the upload link yourself; guests
          who have it can keep uploading either way.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving || !dirty}
          className={`btn ${dirty || saving ? "btn-primary" : "btn-outline"} btn-sm w-fit max-lg:min-h-11`}
          aria-describedby={statusId}
          // `.btn-outline` has a 1.5px border and `.btn-primary` none; the
          // filled state keeps the same box so nothing below moves on the
          // first edit. (Inline because `.btn { border: none }` is unlayered
          // and would beat a utility class.)
          style={dirty || saving ? { border: "1.5px solid transparent" } : undefined}
        >
          {saving ? "Saving…" : dirty ? "Save changes" : "Save settings"}
        </button>
        <span id={statusId} role="status" className="text-sm text-ink-soft">
          {saving
            ? ""
            : dirty
              ? "Unsaved changes"
              : status === "saved"
                ? "Saved"
                : "No changes"}
        </span>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </form>
    </PhoneDisclosure>
  );
}
