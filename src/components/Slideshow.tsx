"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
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
  type RotationAction,
} from "@/lib/slideshow/rotation";
import {
  fetchMembershipIds,
  fetchSlideshowAll,
  fetchSlideshowRows,
  missingIds,
} from "@/lib/slideshow/membership";
import { createRefreshRunner } from "@/lib/slideshow/refreshRunner";
import {
  NOW_EVENT,
  heartbeatDue,
  nowTopic,
  pushShown,
} from "@/lib/slideshow/nowShowing";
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
  | "slideshow_interval_seconds"
>;
type UploadWindow = Pick<Event, "upload_starts_at" | "upload_ends_at">;

export function Slideshow({
  eventId,
  eventName,
  intervalSeconds: initialIntervalSeconds,
  initialPhotos,
  guestUploadUrl,
  initialUploadStartsAt,
  initialUploadEndsAt,
  initialUploadsOpen,
  initialModerationEnabled,
  initialUploadsPaused,
  initialPhotoLimit,
  initialPhotoCount,
  report = false,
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
  /**
   * Whether this screen tells the owner's phones what it is showing (Feature 012 §4c). True
   * only in the event owner's signed-in browser; a guest's screen never joins the channel.
   */
  report?: boolean;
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
  // The ids the rotation holds as of the last commit, so a refresh can tell
  // which listed photos it lacks (Feature 014 design §2a step 5). It can be a
  // commit behind: that costs a read of a row already held, never a wrong
  // removal, because the reducer decides membership from the ids at dispatch.
  const heldIdsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    heldIdsRef.current = new Set(rotation.photos.map((p) => p.id));
  }, [rotation.photos]);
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
  // The display time is live too (Feature 011 T4.5): an organizer who changes it
  // mid-show is not asked to reload the TV. The advance effect depends on it, so a
  // new value restarts that timer; the same value leaves it alone.
  const [intervalSeconds, setIntervalSeconds] = useState(initialIntervalSeconds);

  // The upload window isn't fixed for the life of the page — an
  // organizer can shorten upload_ends_at mid-show from the event
  // settings form (design.md §2). The 30s poll below refreshes this ref
  // so the auto-advance interval's own re-check always gates against the
  // latest known window rather than what page load saw. A ref (not
  // state) because it only needs to be read from inside interval
  // callbacks, not to trigger a render on its own.
  // Counts the realtime updates of the event row. A refresh that read the event
  // before one of them and lands after it must not put the older fields back (Feature
  // 011 T4.7): it applies what it read only if this is as it was when it started.
  const eventStampRef = useRef(0);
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
          eventStampRef.current += 1;
          uploadWindowRef.current = row;
          setUploadsOpen(
            computeUploadsOpen(row.upload_starts_at, row.upload_ends_at),
          );
          setModerationEnabled(row.moderation_enabled);
          setUploadsPaused(row.uploads_paused);
          setPhotoLimit(row.photo_limit);
          if (typeof row.slideshow_interval_seconds === "number") {
            setIntervalSeconds(row.slideshow_interval_seconds);
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, supabase]);

  // Self-healing refresh in case the realtime subscription silently drops on
  // a screen left running for hours (design.md §6). It is also the only
  // path guaranteed to tell a signed-out screen that a photo has left
  // (Feature 011 design §1c), so it reads the slideshow's membership by id and
  // applies it through the reducer, which keeps what live updates changed
  // since the request was made (Feature 011 design §4c; Feature 014 design
  // §2a). Photos the screen does not hold are fetched by id, and only those.
  // One refresh runs at a time, one is abandoned after REFRESH_ABANDON_MS
  // (refreshRunner.ts), none runs while the page is hidden, and one runs at once
  // when it becomes visible again (Feature 014 design §4). It also re-reads the
  // event's upload window and the photo count alongside, so an organizer
  // shortening upload_ends_at mid-show takes effect here within one refresh
  // — the fixed-cutoff case below is immediate, but a live edit to the
  // window itself can only be observed by asking the database again
  // (design.md §2).
  useEffect(() => {
    const runner = createRefreshRunner({
      abandonMs: REFRESH_ABANDON_MS,
      skip: () => document.visibilityState === "hidden",
      run: async (signal) => {
        dispatch({ type: "refreshStarted" });
        const eventStamp = eventStampRef.current;
        const held = heldIdsRef.current;
        // The photos: every member's row if the screen holds none, else the ids,
        // then rows for the ones it lacks. null if the answer cannot be trusted.
        const readPhotos = async (): Promise<RotationAction | null> => {
          if (held.size === 0) {
            const all = await fetchSlideshowAll(supabase, eventId, signal);
            return all.ok ? { type: "refreshed", photos: all.rows } : null;
          }
          const listed = await fetchMembershipIds(supabase, eventId, signal);
          if (!listed.ok) return null;
          const missing = missingIds(held, listed.ids);
          let rows: Photo[] = [];
          if (missing.length > 0) {
            // If this fails, the removals still apply and the new photos join at a later refresh.
            const fetched = await fetchSlideshowRows(supabase, eventId, missing, signal);
            if (fetched.ok) rows = fetched.rows;
          }
          return { type: "membership", ids: listed.ids, rows };
        };
        const [photosAction, { data: freshEvent }, { data: freshCount }] =
          await Promise.all([
            readPhotos(),
            supabase
              .from("events")
              .select(
                "upload_starts_at, upload_ends_at, moderation_enabled, uploads_paused, photo_limit, slideshow_interval_seconds",
              )
              .eq("id", eventId)
              .abortSignal(signal)
              .maybeSingle<PolledEventFields>(),
            // Rows of every status count toward the cap (design.md §2), which
            // an anonymous `select count(*)` on photos cannot see past its
            // RLS policy — event_photo_count() is security definer for
            // exactly this (design.md §3).
            supabase
              .rpc("event_photo_count", { p_event_id: eventId })
              .abortSignal(signal),
          ]);
        // An abandoned refresh is a failed one: nothing is applied because of it.
        if (signal.aborted) return;
        if (photosAction) dispatch(photosAction);
        if (freshEvent && eventStampRef.current === eventStamp) {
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
          if (typeof freshEvent.slideshow_interval_seconds === "number") {
            setIntervalSeconds(freshEvent.slideshow_interval_seconds);
          }
        }
        if (typeof freshCount === "number") setPhotoCount(freshCount);
      },
    });
    const id = setInterval(() => runner.tick(), POLL_FALLBACK_MS);
    // A phone brought back from the lock screen catches up at once, and the join
    // QR's state with it, instead of showing what it missed until the next tick.
    // One going out of view abandons the refresh in flight, so the guard cannot
    // swallow the refresh on return, which then reads current membership (Feature
    // 014 design §4's box).
    const onVisibility = () => {
      if (document.visibilityState === "visible") runner.tick();
      else runner.abandon();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
      // Aborts a refresh in flight and clears its abandon timer.
      runner.dispose();
    };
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

  // ---- The reporter (Feature 012 design §4c, §4j) ------------------------------
  // Tells the owner's phones which photo is on screen. All of it sits in its own effects
  // and refs: nothing above reads or changes any of it, and a failure here is ignored.
  // It sends only while the private channel is SUBSCRIBED (so realtime-js never falls
  // back to its REST endpoint) and only while this page is visible (P16).
  const reportChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const reportJoinedRef = useRef(false);
  const reportScreenRef = useRef<string | null>(null);
  const reportHistoryRef = useRef<string[]>([]);
  const reportLastSentRef = useRef<number | null>(null);

  const sendReport = useCallback(() => {
    const channel = reportChannelRef.current;
    const screen = reportScreenRef.current;
    if (!channel || !screen || !reportJoinedRef.current) return;
    if (document.visibilityState !== "visible") return;
    reportLastSentRef.current = performance.now();
    try {
      void Promise.resolve(
        channel.send({
          type: "broadcast",
          event: NOW_EVENT,
          payload: { v: 1, screen, ids: reportHistoryRef.current },
        }),
      ).catch(() => {});
    } catch {
      // A report that cannot be sent is not worth the slideshow.
    }
  }, []);

  // The channel: private, joined after the session's token is set (Feature 012 T0.2),
  // one `screen` id for this page load, and the current report at once on every (re)join.
  useEffect(() => {
    if (!report) return;
    // If an id cannot be made, the reporter does nothing and the slideshow runs on (US-57).
    try {
      reportScreenRef.current = crypto.randomUUID();
    } catch {
      return;
    }
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      try {
        await supabase.realtime.setAuth();
      } catch {
        // The join is then refused, and the phones say the TV isn't reporting.
      }
      if (cancelled) return;
      channel = supabase.channel(nowTopic(eventId), { config: { private: true } });
      reportChannelRef.current = channel;
      channel.subscribe((status) => {
        reportJoinedRef.current = status === "SUBSCRIBED";
        if (status === "SUBSCRIBED") sendReport();
      });
    })();
    return () => {
      cancelled = true;
      reportJoinedRef.current = false;
      reportChannelRef.current = null;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [report, eventId, supabase, sendReport]);

  // Whenever the id on screen changes, keeping the last three distinct ones.
  const shownId = rotation.currentId;
  useEffect(() => {
    if (!report) return;
    reportHistoryRef.current = pushShown(reportHistoryRef.current, shownId);
    sendReport();
  }, [report, shownId, sendReport]);

  // The heartbeat: a second timer that only sends, so a TV showing one photo, or none,
  // still reports. The advance interval above is not involved.
  useEffect(() => {
    if (!report) return;
    const id = setInterval(() => {
      if (heartbeatDue(reportLastSentRef.current, performance.now())) sendReport();
    }, 1000);
    return () => clearInterval(id);
  }, [report, sendReport]);

  // Back in view: report at once. (The refresh runner's own listener is separate.)
  useEffect(() => {
    if (!report) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") sendReport();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [report, sendReport]);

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
