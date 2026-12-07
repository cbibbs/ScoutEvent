"use client";

import { useCallback, useRef } from "react";
import type { Photo } from "@/lib/supabase/types";
import { matchesSlideshow } from "./sections";
import { tapTarget, type NowView } from "./nowOnTv";

// The phone's "On the TV now" row (Feature 012 design §4f, §4g): a label line and three
// fixed square slots in the tiles' own grid. The state, the channel and the rows are
// `useNowOnTv`'s; this draws them and handles the tap.

type Down = { slot: number; id: string | null; since: number; at: number; row: Photo | null };

const labelOf = (view: NowView): string => {
  switch (view.status) {
    case "waiting":
      return "Waiting for the TV…";
    case "notReporting":
      return "The TV isn't reporting. Use the list below.";
    case "nothing":
      return "Nothing is on the TV.";
    case "showing":
      return view.others > 0 ? `On the TV now · 1 of ${view.others + 1} screens` : "On the TV now";
  }
};

export function NowOnTv({
  view,
  busyIds,
  takeOff,
  publicUrlFor,
}: {
  view: NowView;
  busyIds: ReadonlySet<string>;
  takeOff: (photo: Photo) => void;
  publicUrlFor: (path: string) => string;
}) {
  // The slot, its photo, when that photo arrived and when the finger came down (§4g).
  const downRef = useRef<Down | null>(null);
  // `performance.now()` is read from handlers only, never in render.
  const clock = useCallback(() => performance.now(), []);

  function onPointerDown(i: number) {
    const s = view.slots[i];
    downRef.current = { slot: i, id: s.id, since: s.since, at: clock(), row: s.row };
  }

  function onClick(i: number, detail: number) {
    const s = view.slots[i];
    // A keyboard activation (detail 0) has no pointerdown: it uses the slot as it is now.
    const down = detail > 0 && downRef.current?.slot === i ? downRef.current : null;
    downRef.current = null;
    const id = tapTarget({ id: s.id, since: s.since }, down, clock());
    if (id === null) return;
    const row = down ? down.row : s.row;
    if (!row || row.id !== id) return;
    // A photo that sits in a slot marked off, or whose write is in flight, takes no tap;
    // the guarded write refuses one someone else has already taken off.
    if (view.slots.some((x) => x.id === id && x.kind === "off")) return;
    if (busyIds.has(id) || !matchesSlideshow(row)) return;
    takeOff(row);
  }

  return (
    <div className="mb-3">
      {/* One line high in every state, so a message changing here never moves anything. */}
      <p
        data-testid="now-label"
        aria-live="polite"
        className="mb-2 h-5 truncate text-[12.5px] font-semibold leading-5 text-ink-soft"
      >
        {labelOf(view)}
      </p>
      <div data-testid="now-row" className="grid grid-cols-3 gap-2">
        {view.slots.map((slot, i) => {
          const isNow = view.nowIndex === i;
          const who = slot.row?.uploader_name ? `, photo from ${slot.row.uploader_name}` : "";
          return (
            <div key={i} data-testid="now-slot" className="relative aspect-square w-full overflow-hidden rounded-sm">
              {slot.kind === "empty" || slot.kind === "loading" ? (
                <div className="h-full w-full bg-border-soft/60" />
              ) : slot.kind === "missing" || !slot.row ? (
                // No row to show: asked for and not returned, or gone before its row was known.
                <div className="flex h-full w-full items-center justify-center bg-border-soft/60 p-1 text-center text-[11px] font-semibold text-ink-soft">
                  {slot.kind === "missing" ? "Not available" : "Off the TV"}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={slot.kind === "off" || (slot.id !== null && busyIds.has(slot.id))}
                  onPointerDown={() => onPointerDown(i)}
                  onClick={(e) => onClick(i, e.detail)}
                  aria-label={
                    slot.kind === "off"
                      ? `Off the TV${who}`
                      : `Take off the TV, ${isNow ? "on the TV now" : "shown just before"}${who}`
                  }
                  className={`relative block h-full w-full ${slot.id !== null && busyIds.has(slot.id) ? "opacity-60" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={publicUrlFor(slot.row.storage_path)}
                    alt=""
                    className={`h-full w-full object-cover ${slot.kind === "off" ? "opacity-50 grayscale" : ""}`}
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-ink/70 py-1 text-center text-[11px] font-bold text-white">
                    {slot.kind === "off" ? "Off the TV" : "Take off TV"}
                  </span>
                  {isNow && (
                    <span
                      data-testid="now-badge"
                      className="absolute left-1 top-1 rounded-sm bg-primary px-1.5 py-0.5 text-[11px] font-bold leading-none text-white"
                    >
                      Now
                    </span>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
