"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { createClient } from "@/lib/supabase/client";
import type { Photo } from "@/lib/supabase/types";
import { fetchPhotosByIds } from "@/lib/review/photosById";
import { NOW_EVENT, nowTopic } from "@/lib/slideshow/nowShowing";
import {
  initialNowState,
  nowReducer,
  nowView,
  rowsWanted,
  type NowAction,
  type NowState,
  type NowView,
} from "./nowOnTv";

type Client = ReturnType<typeof createClient>;

/**
 * The phone's "On the TV now" row (Feature 012 design §4d, §4e, §4j). Owns the private
 * channel `tv-now:<event id>`, the reducer, the one-second tick, the visibility listener
 * and the cache of rows. It subscribes only while `enabled` (the phone layout).
 *
 * `patch` and `gone` have stable identities: PhotoManager calls them from callbacks its
 * own realtime channel depends on.
 */
export function useNowOnTv(opts: {
  supabase: Client;
  eventId: string;
  enabled: boolean;
  /** Rows already on the page at mount (the TV list and the slideshow section's first page); read once. */
  seed: Photo[];
}): {
  view: NowView;
  patch: (rows: Photo[]) => void;
  gone: (ids: Iterable<string>) => void;
} {
  const { supabase, eventId, enabled } = opts;
  const [seed] = useState(opts.seed);
  const [state, setState] = useState<NowState>(initialNowState);
  // The reducer runs in `apply`, from callbacks, so the state it works on is current
  // when two actions arrive in one tick (the state itself is only what was last rendered).
  const stateRef = useRef<NowState>(state);
  const cacheRef = useRef<Map<string, Photo> | null>(null);
  const inFlightRef = useRef<Set<string> | null>(null);
  const cache = useCallback(() => (cacheRef.current ??= new Map<string, Photo>()), []);
  const inFlight = useCallback(() => (inFlightRef.current ??= new Set<string>()), []);

  const apply = useCallback((action: NowAction) => {
    const next = nowReducer(stateRef.current, action);
    if (next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
  }, []);

  // Give every slot that wants a row the cached one, then fetch the rest by id, only
  // while the page is visible. A failed fetch leaves the slot "loading"; the next report
  // (at the latest 10 seconds on) asks again.
  const lookup = useCallback(() => {
    const wanted = rowsWanted(stateRef.current);
    if (wanted.length === 0) return;
    const c = cache();
    const cached = wanted.flatMap((id) => {
      const row = c.get(id);
      return row ? [row] : [];
    });
    if (cached.length > 0) apply({ type: "rows", rows: cached });
    const pending = inFlight();
    const need = rowsWanted(stateRef.current).filter((id) => !pending.has(id));
    if (need.length === 0 || document.visibilityState !== "visible") return;
    for (const id of need) pending.add(id);
    void fetchPhotosByIds(supabase, eventId, need).then((r) => {
      for (const id of need) pending.delete(id);
      if (!r.ok) return;
      for (const row of r.rows) c.set(row.id, row);
      apply({ type: "rows", rows: r.rows });
      const got = new Set(r.rows.map((row) => row.id));
      apply({ type: "missing", ids: need.filter((id) => !got.has(id)) });
    });
  }, [apply, cache, inFlight, supabase, eventId]);

  const patch = useCallback(
    (rows: Photo[]) => {
      if (rows.length === 0) return;
      const c = cache();
      for (const row of rows) c.set(row.id, row);
      apply({ type: "rows", rows });
    },
    [apply, cache],
  );

  const gone = useCallback(
    (ids: Iterable<string>) => {
      const list = [...ids];
      const c = cache();
      for (const id of list) c.delete(id);
      apply({ type: "gone", ids: list });
    },
    [apply, cache],
  );

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let channel: ReturnType<Client["channel"]> | null = null;
    const c = cache();
    for (const row of seed) if (!c.has(row.id)) c.set(row.id, row);

    const onVisible = () => {
      if (document.visibilityState === "visible") apply({ type: "shown", now: performance.now() });
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => apply({ type: "tick", now: performance.now() }), 1000);

    void (async () => {
      // Needed for Realtime Authorization (T0.2): the join must carry the session's
      // token, or the server refuses it as the anon role.
      try {
        await supabase.realtime.setAuth();
      } catch {
        // The join below is then refused, and the row says the TV isn't reporting.
      }
      if (cancelled) return;
      apply({ type: "shown", now: performance.now() });
      channel = supabase
        .channel(nowTopic(eventId), { config: { private: true } })
        .on("broadcast", { event: NOW_EVENT }, (msg) => {
          apply({ type: "report", payload: msg.payload, now: performance.now() });
          lookup();
        })
        .subscribe((status) => {
          // A refused join is an error; a timeout is retried by the client, and the
          // 12-second rule covers it (design §4d).
          if (status === "CHANNEL_ERROR") apply({ type: "joinFailed", now: performance.now() });
        });
    })();

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, eventId, supabase, seed, apply, cache, lookup]);

  const view = useMemo(() => nowView(state), [state]);
  return { view, patch, gone };
}
