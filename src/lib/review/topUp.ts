import type { Photo } from "@/lib/supabase/types";

// Top-up of the event page's Needs review grid (Feature 012 design §2). Pure:
// the component keeps the state and these functions decide from it.

/**
 * How the last Needs review load ended, when it failed or came back empty, and
 * the count generation it happened at (§2b). Any load that completes without
 * error clears a recorded `failed`; `empty` is recorded only for a first page
 * that came back with nothing (design §2f, settled 2026-12-03). A load whose
 * rows were all decided during it records nothing.
 */
export type LoadOutcome = { outcome: "failed" | "empty"; gen: number } | null;

export type NeedsReviewInput = {
  /** Cards in the grid. */
  held: number;
  /** Server count of waiting photos; null = not known. */
  count: number | null;
  /** Count generation (§2a, item 5): bumped each time a server count arrives. */
  gen: number;
  /** The last load's outcome, if it failed or was empty (see LoadOutcome). */
  last: LoadOutcome;
  /** A load the person asked for is in flight (state, §2b); a top-up's is derived. */
  loading: boolean;
};

/**
 * §2a: should the page start a top-up now? `inFlight` is the ref of §2b, for
 * either trigger. All five conditions must hold.
 */
export function shouldTopUp(i: NeedsReviewInput & { desktop: boolean; inFlight: boolean }): boolean {
  if (!i.desktop) return false;
  if (i.held > 0) return false;
  if (i.count !== null && i.count <= 0) return false;
  if (i.inFlight) return false;
  if (i.last !== null && i.last.gen === i.gen) return false;
  return true;
}

export type NeedsReviewView =
  | { body: "grid"; bar: null | { held: number; count: number; loading: boolean; failed: boolean } }
  | { body: "nothing" }
  | { body: "loading" | "failed" | "checking"; waiting: number | null };

/** §2c's table, desktop layout only. */
export function needsReviewView(i: NeedsReviewInput): NeedsReviewView {
  if (i.held > 0) {
    // Top-ups happen only with an empty grid, so with cards held a recorded
    // failure can only be the person's own click.
    if (i.count !== null && i.count > i.held) {
      return {
        body: "grid",
        bar: {
          held: i.held,
          count: i.count,
          loading: i.loading,
          failed: !i.loading && i.last?.outcome === "failed",
        },
      };
    }
    return { body: "grid", bar: null };
  }
  if (i.count === 0) return { body: "nothing" };
  // An empty grid with photos waiting, or the count unknown: never "nothing".
  // A load in flight, or no outcome recorded at this generation, is loading.
  if (i.loading || i.last === null || i.last.gen !== i.gen) return { body: "loading", waiting: i.count };
  return { body: i.last.outcome === "failed" ? "failed" : "checking", waiting: i.count };
}

/** §2b: rows decided while the load was in flight are not shown. */
export function dropDecidedDuring(rows: Photo[], decided: ReadonlySet<string>): Photo[] {
  return decided.size === 0 ? rows : rows.filter((p) => !decided.has(p.id));
}
