// The decision rule (Feature 010 design §3g, P5): Approve and Reject act only
// on a photo that has loaded and then been on screen for DECISION_DWELL_MS.
// Approve has no undo, and a photo that appears under a thumb after the last
// decision must not be approvable by the tap that decided the one before.
//
// Skip is never gated: it is how a reviewer gets past a photo that will not
// load. Pure, so the timing is a unit test and not a flaky browser test.

/** Longer than a double tap, shorter than any real look at a photo. A tuning constant. */
export const DECISION_DWELL_MS = 400;

export type LoadState = "loading" | "loaded" | "failed";

export type PhotoLoad = { load: LoadState; loadedAt: number | null };

/** What the component remembers: which photo's image reported what, and when. */
export type LoadRecord = PhotoLoad & { photoId: string };

/**
 * The load state of the current photo from the one record held. A record for
 * any other photo says nothing about this one, so there is nothing to reset
 * when the photo changes.
 */
export function photoLoadFor(rec: LoadRecord | null, currentId: string | undefined): PhotoLoad {
  if (rec && currentId !== undefined && rec.photoId === currentId) {
    return { load: rec.load, loadedAt: rec.loadedAt };
  }
  return { load: "loading", loadedAt: null };
}

/** `now` and `loadedAt` come from the same clock (performance.now()). */
export function decisionReady(
  p: PhotoLoad,
  now: number,
  dwellMs: number = DECISION_DWELL_MS,
): boolean {
  if (p.load !== "loaded" || p.loadedAt === null) return false;
  return now - p.loadedAt >= dwellMs;
}

/**
 * Whether a grid's cards may be clicked (Feature 013 design §5, P6): true when
 * nothing has left the grid, or at least `dwellMs` has passed since a card did.
 * `changedAt` and `now` come from the same clock (performance.now()).
 */
export function settled(
  changedAt: number | null,
  now: number,
  dwellMs: number = DECISION_DWELL_MS,
): boolean {
  return changedAt === null || now - changedAt >= dwellMs;
}
