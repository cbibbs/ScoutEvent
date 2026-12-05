// The slideshow's refresh runner (Feature 014 design §2a steps 1, 2 and 9, §5;
// Feature 011 design §4c, §4b's box, and its T4.2b). One refresh runs at a time,
// each with its own abort signal, abandoned after `abandonMs`. No React, no I/O.

export type RefreshRunner = {
  /** Starts a refresh unless one is in flight or `skip()` says not to. True if one started. */
  tick(): boolean;
  /** The screen went out of view: abort the refresh in flight and release the guard. The runner goes on. */
  abandon(): void;
  /** The screen is going away: abort what is in flight, clear the timer, start nothing more. */
  dispose(): void;
};

export function createRefreshRunner(opts: {
  abandonMs: number;
  /** One refresh. It must not apply its answer if `signal.aborted` by then. */
  run: (signal: AbortSignal) => Promise<void>;
  /** True while a refresh must not start (the screen is hidden). */
  skip?: () => boolean;
}): RefreshRunner {
  let inFlight: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  // Releases the guard, but only for the refresh that still holds it: a refresh
  // abandoned earlier and settling late must not release the one after it.
  const release = (c: AbortController) => {
    if (inFlight !== c) return;
    clearTimeout(timer);
    inFlight = null;
  };

  return {
    tick() {
      // One refresh at a time: a slow network skips a beat rather than piling
      // requests up (Feature 011 design §4c).
      if (disposed || inFlight || opts.skip?.()) return false;
      const c = new AbortController();
      inFlight = c;
      // A request that never answers must not stop every later refresh: after
      // abandonMs it is abandoned, which is a failed refresh. The guard is released
      // here, not only when the run settles, so a run that never settles cannot hold
      // it. A setTimeout, not AbortSignal.timeout(), so the layout harness's clock
      // drives it (Feature 014 design §5).
      timer = setTimeout(() => {
        c.abort();
        release(c);
      }, opts.abandonMs);
      let started: Promise<void>;
      try {
        started = opts.run(c.signal);
      } catch (e) {
        started = Promise.reject(e);
      }
      // A failed refresh changes nothing; the next tick starts afresh.
      started.catch(() => {}).finally(() => release(c));
      return true;
    },
    abandon() {
      if (!inFlight) return;
      const c = inFlight;
      c.abort();
      release(c);
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      inFlight?.abort();
      inFlight = null;
    },
  };
}
