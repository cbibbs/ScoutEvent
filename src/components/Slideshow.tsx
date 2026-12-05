"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "@/lib/supabase/client";
import { computeUploadsOpen } from "@/lib/uploadWindow";
import {
  POLL_FALLBACK_MS,
  REFRESH_ABANDON_MS,
} from "@/components/manage/constants";
import {
  actionFromChange,
  currentPhoto,
  initRotation,
  rotationReducer,
} from "@/lib/slideshow/rotation";
import type { Event, Photo } from "@/lib/supabase/types";

// The QR card scales with the display rather than staying a fixed pixel
// box (design.md §3). A vw/px clamp() looked like it scaled but actually
// capped at an identical fixed size for every display at or above
// ~1600px wide — 1080p, 1440p and 4K all landed on the same 256px box.
// Sizing against vmin with only a floor, no ceiling, avoids that trap:
// it keeps growing on genuinely larger panels instead of plateauing.
// Shared with the uploader-name caption's reserved padding so the two
// can never drift out of sync (design.md §3, T3.4).
const QR_CARD_WIDTH = "max(140px, 23vmin)";
const QR_CARD_MARGIN = "clamp(1.5rem, 3vw, 3rem)";
// The quiet zone the QR needs on every side — the card's outer padding
// *and* the gap between the code and the caption below it both have to
// clear 4 QR modules, or the card frame / caption text intrude on the
// quiet zone exactly as a busy photo would (design.md §3). Tied to the
// same vmin basis as the card width so the ratio holds at any display
// size rather than being hand-tuned per breakpoint.
const QR_QUIET_ZONE = "max(18px, 2.9vmin)";
// The caption has to be legible from the distance the code is scannable
// from — a fixed 12-13px reads fine on a laptop and disappears on a 55"
// panel viewed from a few steps back (design.md §3).
const QR_CAPTION_SIZE = "max(13px, 1.7vmin)";

type PolledEventFields = Pick<
  Event,
  | "upload_starts_at"
  | "upload_ends_at"
  | "moderation_enabled"
  | "uploads_paused"
  | "photo_limit"
>;
type UploadWindow = Pick<Event, "upload_starts_at" | "upload_ends_at">;

export function Slideshow({
  eventId,
  eventName,
  intervalSeconds,
  initialPhotos,
  guestUploadUrl,
  initialUploadStartsAt,
  initialUploadEndsAt,
  initialUploadsOpen,
  initialModerationEnabled,
  initialUploadsPaused,
  initialPhotoLimit,
  initialPhotoCount,
}: {
  eventId: string;
  eventName: string;
  intervalSeconds: number;
  initialPhotos: Photo[];
  guestUploadUrl: string;
  initialUploadStartsAt: string | null;
  initialUploadEndsAt: string | null;
  initialUploadsOpen: boolean;
  initialModerationEnabled: boolean;
  initialUploadsPaused: boolean;
  initialPhotoLimit: number;
  initialPhotoCount: number;
}) {
  const supabase = useMemo(() => createClient(), []);
  // The photos in playing order and *which one is on screen, by id*
  // (Feature 011 design §2). The screen never works out its photo from a
  // count and the list's length, so a photo joining or leaving, or a
  // refresh, cannot move it; only an advance, or the photo itself leaving,
  // does (src/lib/slideshow/rotation.ts).
  const [rotation, dispatch] = useReducer(
    rotationReducer,
    initialPhotos,
    initRotation,
  );
  // True while a background refresh is waiting for its answer, so refreshes
  // never overlap and the reducer has exactly one request to reconcile
  // against (design §4c). Written only inside the refresh's callback.
  const refreshInFlightRef = useRef(false);
  const [uploadsOpen, setUploadsOpen] = useState(initialUploadsOpen);
  // Whether moderation is on gates the join QR the same as the upload
  // window does (design.md §4): nothing should invite a roomful of
  // strangers to put something on screen unreviewed. Unlike the window,
  // this doesn't need re-evaluating against the clock on every
  // auto-advance tick — it only changes when the organizer flips it, which
  // the poll below picks up directly, so plain state (not a ref) is enough.
  const [moderationEnabled, setModerationEnabled] = useState(
    initialModerationEnabled,
  );
  // Stop uploads (US-23) and the photo cap (US-22) gate the QR the same
  // way: a scan that can only end in refusal is worse than no invitation
  // at all (design.md §4, the same reasoning Feature 005 already gives
  // for the closed window). photoLimit is tracked live too since an
  // organizer can raise it mid-event.
  const [uploadsPaused, setUploadsPaused] = useState(initialUploadsPaused);
  const [photoLimit, setPhotoLimit] = useState(initialPhotoLimit);
  const [photoCount, setPhotoCount] = useState(initialPhotoCount);

  // The upload window isn't fixed for the life of the page — an
  // organizer can shorten upload_ends_at mid-show from the event
  // settings form (design.md §2). The 30s poll below refreshes this ref
  // so the auto-advance interval's own re-check always gates against the
  // latest known window rather than what page load saw. A ref (not
  // state) because it only needs to be read from inside interval
  // callbacks, not to trigger a render on its own.
  const uploadWindowRef = useRef<UploadWindow>({
    upload_starts_at: initialUploadStartsAt,
    upload_ends_at: initialUploadEndsAt,
  });

  // Realtime: a photo that joins takes its place in playing order and is
  // shown when the rotation reaches it; one that leaves is dropped, and the
  // screen cuts away only if it was the one on screen (Feature 011 design
  // §3, §4). The mapping from a change to an action is rotation.ts's.
  useEffect(() => {
    const channel = supabase
      .channel(`photos-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "photos",
          filter: `event_id=eq.${eventId}`,
        },
        (payload) => {
          const action = actionFromChange(
            {
              eventType: payload.eventType,
              new: payload.new as Partial<Photo>,
              old: payload.old as Partial<Photo>,
            },
            eventId,
          );
          if (action) dispatch(action);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, supabase]);

  // Realtime for the event row itself (design.md §5 — corrected after
  // review). The window's effect is recomputed against the clock on
  // every slide tick, so a schedule change lands within a slide either
  // way — but a pause can only be *learned*, and on the 30s poll alone
  // the projector could keep inviting scans for up to thirty seconds
  // after the organizer hits Stop, while they stand there watching it
  // not work. That's the exact scenario US-23 exists for, so this
  // subscribes to the same row the poll below re-reads; the poll stays
  // as the self-healing fallback if realtime silently drops, exactly as
  // it already does for photos.
  useEffect(() => {
    const channel = supabase
      .channel(`event-${eventId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "events",
          filter: `id=eq.${eventId}`,
        },
        (payload) => {
          const row = payload.new as PolledEventFields | undefined;
          if (!row) return;
          uploadWindowRef.current = row;
          setUploadsOpen(
            computeUploadsOpen(row.upload_starts_at, row.upload_ends_at),
          );
          setModerationEnabled(row.moderation_enabled);
          setUploadsPaused(row.uploads_paused);
          setPhotoLimit(row.photo_limit);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, supabase]);

  // Self-healing poll in case the realtime subscription silently drops on
  // a screen left running for hours (design.md §6). It is also the only
  // path guaranteed to tell a signed-out screen that a photo has left
  // (Feature 011 design §1c), so it applies the answer as the full
  // membership through the reducer, which keeps what live updates changed
  // since the request was made (design §4c). Also re-reads the
  // event's upload window alongside the photos, so an organizer
  // shortening upload_ends_at mid-show takes effect here within one poll
  // — the fixed-cutoff case below is immediate, but a live edit to the
  // window itself can only be observed by asking the database again
  // (design.md §2).
  useEffect(() => {
    const id = setInterval(async () => {
      // One refresh at a time: a slow network skips a beat rather than
      // piling requests up (design §4c).
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      dispatch({ type: "refreshStarted" });
      // A request that never answers must not stop every later refresh: after
      // REFRESH_ABANDON_MS the refresh is abandoned, which is a failed refresh
      // (nothing dispatched; the next tick starts afresh). A setTimeout, not
      // AbortSignal.timeout(), so the layout harness's clock drives it
      // (design §4b, Feature 014 §5).
      const abort = new AbortController();
      const abandonTimer = setTimeout(() => abort.abort(), REFRESH_ABANDON_MS);
      try {
        const [
          { data: freshPhotos },
          { data: freshEvent },
          { data: freshCount },
        ] = await Promise.all([
          supabase
            .from("photos")
            .select("*")
            .eq("event_id", eventId)
            .eq("status", "approved")
            .eq("in_slideshow", true)
            .order("created_at", { ascending: true })
            .abortSignal(abort.signal)
            .returns<Photo[]>(),
          supabase
            .from("events")
            .select(
              "upload_starts_at, upload_ends_at, moderation_enabled, uploads_paused, photo_limit",
            )
            .eq("id", eventId)
            .abortSignal(abort.signal)
            .maybeSingle<PolledEventFields>(),
          // Rows of every status count toward the cap (design.md §2), which
          // an anonymous `select count(*)` on photos cannot see past its
          // RLS policy — event_photo_count() is security definer for
          // exactly this (design.md §3).
          supabase
            .rpc("event_photo_count", { p_event_id: eventId })
            .abortSignal(abort.signal),
        ]);
        if (freshPhotos) dispatch({ type: "refreshed", photos: freshPhotos });
        if (freshEvent) {
          uploadWindowRef.current = freshEvent;
          setUploadsOpen(
            computeUploadsOpen(
              freshEvent.upload_starts_at,
              freshEvent.upload_ends_at,
            ),
          );
          setModerationEnabled(freshEvent.moderation_enabled);
          setUploadsPaused(freshEvent.uploads_paused);
          setPhotoLimit(freshEvent.photo_limit);
        }
        if (typeof freshCount === "number") setPhotoCount(freshCount);
      } finally {
        clearTimeout(abandonTimer);
        refreshInFlightRef.current = false;
      }
    }, POLL_FALLBACK_MS);
    return () => clearInterval(id);
  }, [eventId, supabase]);

  // Auto-advance: shows the photo after the current one, as the collection
  // then stands (design §2, §6). Nothing that changes the collection touches
  // this timer, so a photo that stays on screen keeps its display time. Also
  // re-evaluates "are uploads open" on every tick
  // rather than on a second timer, so a slideshow left running for hours
  // stops advertising the QR within one slide of the cutoff without
  // anyone reloading the screen (design.md §2). Reads uploadWindowRef
  // (kept fresh by the poll above) rather than closing over the initial
  // props, so this reflects a mid-show edit to upload_ends_at too, not
  // only time passing a value frozen at page load. Date.now() stays out
  // of the render body and setUploadsOpen stays out of an effect body by
  // living inside this interval callback instead.
  useEffect(() => {
    const ms = Math.max(2, intervalSeconds) * 1000;
    const id = setInterval(() => {
      dispatch({ type: "advance" });
      setUploadsOpen(
        computeUploadsOpen(
          uploadWindowRef.current.upload_starts_at,
          uploadWindowRef.current.upload_ends_at,
        ),
      );
    }, ms);
    return () => clearInterval(id);
  }, [intervalSeconds]);

  const current = currentPhoto(rotation);

  // The join QR is the broadcast invitation to a roomful of strangers
  // (design.md §4, US-21/US-22/US-23): it shows only while uploads are
  // open, not paused, moderation is on, and the event isn't full — a scan
  // that can only end in refusal is worse than no invitation at all, the
  // same reasoning Feature 005 already gives for the closed window.
  // Derived once here so the QR card and the caption's reserved padding
  // below can never drift out of sync with each other.
  //
  // `photoLimit` reads as `undefined` at runtime if Feature 007's
  // migration hasn't been applied yet, even though the type says
  // `number`. A bare `photoCount < photoLimit` would then be `0 <
  // undefined`, always `false` — silently hiding the QR on every event
  // regardless of the real moderation/window state, which takes away
  // capability Feature 005 already shipped. Explicit `typeof` check so
  // "unknown" fails toward the pre-existing behavior (QR shown) rather
  // than toward the new one (QR hidden) — specs/PROJECT.md, "Migrations
  // and deploy order".
  const full = typeof photoLimit === "number" && photoCount >= photoLimit;
  const qrVisible = uploadsOpen && !uploadsPaused && moderationEnabled && !full;

  // The encoded value is constant for the life of the page — resolved
  // server-side from the request (design.md §1), not
  // window.location.origin, so there's no client/server divergence to
  // hydrate through and no "origin unknown yet" state to gate on. Still
  // memoized so the component re-rendering on every tick doesn't rebuild
  // the QR's SVG on every slide advance (design.md §4, T3.5).
  const qrCode = useMemo(
    () => (
      <QRCodeSVG
        value={guestUploadUrl}
        size={256}
        style={{ width: "100%", height: "100%" }}
      />
    ),
    [guestUploadUrl],
  );

  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center bg-black">
      {current ? (
        // Dynamic, user-uploaded images from Supabase Storage; next/image
        // would need a remote-pattern config per project for little gain here.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={current.id}
          src={
            supabase.storage.from("photos").getPublicUrl(current.storage_path)
              .data.publicUrl
          }
          alt={current.uploader_name ?? eventName}
          className="max-h-screen max-w-screen object-contain"
        />
      ) : (
        <div className="flex flex-col items-center gap-2 text-white">
          <p className="font-display text-3xl">{eventName}</p>
          <p className="text-white/50">Waiting for the first photo…</p>
        </div>
      )}
      {current?.uploader_name && (
        <p
          className="absolute right-0 bottom-6 left-0 text-center text-sm text-white/70"
          // Reserve at least the QR card's width plus its margin so a long
          // uploader name can never run underneath it (design.md §3, T3.4).
          // Only reserved while the card is actually showing, so the
          // caption re-centers once uploads close or moderation goes off.
          style={
            qrVisible
              ? { paddingRight: `calc(${QR_CARD_WIDTH} + ${QR_CARD_MARGIN})` }
              : undefined
          }
        >
          {current.uploader_name}
        </p>
      )}
      {qrVisible && (
        // Opaque light card so the QR is legible over any photo — a code
        // drawn straight onto a dark or busy image won't scan. The
        // card's padding *and* the gap to the caption below the code
        // both have to clear the QR's 4-module quiet zone, so both reuse
        // QR_QUIET_ZONE rather than an arbitrary smaller gap
        // (design.md §3, T3.1-T3.3).
        <div
          className="absolute flex flex-col items-center rounded-xl bg-surface-raised shadow-lg"
          style={{
            right: QR_CARD_MARGIN,
            bottom: QR_CARD_MARGIN,
            width: QR_CARD_WIDTH,
            padding: QR_QUIET_ZONE,
            gap: QR_QUIET_ZONE,
          }}
        >
          <div className="aspect-square w-full">{qrCode}</div>
          <p
            className="text-center leading-snug font-semibold text-ink-soft"
            style={{ fontSize: QR_CAPTION_SIZE }}
          >
            Scan to add your photos
          </p>
        </div>
      )}
    </div>
  );
}
