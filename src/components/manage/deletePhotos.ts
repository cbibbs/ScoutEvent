import type { createClient } from "@/lib/supabase/client";
import type { Photo } from "@/lib/supabase/types";
import { objectsPresent } from "@/lib/storage/objectsPresent";

type Supabase = ReturnType<typeof createClient>;

// How many photos go to Storage and to the `photos` table per round trip.
// Small enough that a failure is reported against a bounded group and one
// request body stays modest; large enough that a 1500-photo clean-up is
// 30 round trips rather than 1500.
const CHUNK_SIZE = 50;
const PROBE_CONCURRENCY = 8;
// Consecutive probes that come back "unknown" before the run gives up. A
// handful of unknowns is a flaky request; this many in a row is Storage down,
// the network gone, or the probe no longer matching the bucket (see the note
// on probeObject) — and without a limit a 600-photo run is ~1200 doomed
// round trips with the UI stuck on "Deleting…".
const MAX_CONSECUTIVE_UNKNOWN = 5;
// Remove-then-ask rounds the orphan sweep makes for one event in one run.
const MAX_SWEEP_ROUNDS = 5;

export type DeleteFailure = {
  id: string;
  reason: string;
  /**
   * True when this photo's file is known to be gone but its row survives, so
   * it now renders as a broken image. False when the photo was left exactly
   * as it was. Lets the caller word a headline that matches the outcome.
   */
  fileDeleted: boolean;
};

export type DeleteOptions = {
  /** After each chunk that reached its row step: photos handled so far, and the total (Feature 013 §7b B9). */
  onProgress?: (done: number, total: number) => void;
  /**
   * Before each chunk's first step: which of these ids may still be deleted, or null
   * when that could not be checked (§7b B3). Ids left out are not touched and are
   * returned in `skippedIds`. null keeps this chunk and the rest, with
   * REASON_MATCH_NOT_CHECKED, and ends the run; the sweep still runs. An empty set
   * makes no request for that chunk.
   */
  stillMatching?: (ids: string[]) => Promise<Set<string> | null>;
};

export type DeleteResult = {
  /** Photos whose file is confirmed gone AND whose row is confirmed gone. */
  deletedIds: Set<string>;
  /** Everything else, each with a specific reason. Row and/or file may remain. */
  failures: DeleteFailure[];
  /**
   * What the orphan sweep did (design §3c, Decision 2). Counts only: a
   * reserved name is a write credential and is never logged or returned. The
   * sweep never changes `deletedIds` or `failures`. Absent when there was
   * nothing to sweep (no photographs).
   */
  sweep?: SweepSummary;
  /** Photos `stillMatching` left out, untouched. Present only when `stillMatching` was given. */
  skippedIds?: Set<string>;
};

export type SweepSummary = {
  /** Distinct orphaned originals any ask returned, summed over events. */
  found: number;
  /** Names the last ask still returned: ones that survived removal, and any not reached in the last round. */
  remaining: number;
  /** Calls that failed or answered nonsense. */
  errors: number;
};

// Reasons are shown to the organizer verbatim and grouped by identical text,
// so the same cause across 300 photos reads as one line with a count.
export const REASON_REFUSED =
  "Storage refused to delete this photo's file, so the photo was left exactly as it was. " +
  "Nothing was lost or changed. This is a setup problem that only the site maintainer " +
  "can fix, so please tell them. In the meantime, Reject or Take off TV will " +
  "still take the photo off the screen.";
// Diagnostic detail for whoever maintains the deployment. Shown in the console,
// not to the organizer, who can do nothing with a migration filename.
const REFUSED_DIAGNOSTIC =
  "[deletePhotos] Storage returned no error but did not delete a file that still " +
  "exists. The storage.objects SELECT policy for owners is probably missing: apply " +
  "supabase/migrations/20261005000000_storage_select_policy_for_delete.sql.";
// The same refusal, for a photo whose full-size original this run has already
// deleted: "Nothing was lost or changed" would be untrue of it.
export const REASON_REFUSED_ORIGINAL_GONE =
  "This photo was not deleted. Its full-size original was deleted, but Storage refused to " +
  "delete the photo itself, so it is still here and still shown. Try deleting it again.";
export const REASON_UNCONFIRMED =
  "Storage did not confirm the file was deleted and its state could not be checked, " +
  "so the photo was kept. Try again; if it keeps happening, Storage may be " +
  "unreachable, so try again later.";
export const REASON_ROW_FAILED =
  "The file was deleted but the photo record could not be removed, so this photo now " +
  "shows as a broken image. Delete it again to finish.";
export const REASON_MATCH_NOT_CHECKED =
  "Could not check that this photo still matches your filters, so it was kept. " +
  "Nothing was lost or changed. Try again.";
export const REASON_NOT_ATTEMPTED =
  "Not attempted — an earlier step failed and the rest were skipped. The photo was kept.";

// Reasons for photos kept because of their full-size original (design §3c,
// "Deleting"). Word for word.
export const REASON_ORIGINAL_NOT_CHECKED =
  "Could not check whether this photo has a full-size original, so the photo was " +
  "kept. Nothing was lost or changed. Try again.";
export const REASON_ORIGINAL_REFUSED =
  "Storage refused to delete this photo's full-size original, so the photo was kept. " +
  "This is a setup problem that only the site maintainer can fix, so please tell " +
  "them. In the meantime, Reject or Take off TV will still take the photo " +
  "off the screen.";
export const REASON_ORIGINAL_UNCONFIRMED =
  "Storage did not confirm this photo's full-size original was deleted, so the photo " +
  "was kept. Try again; if it keeps happening, Storage may be unreachable, so try " +
  "again later.";
const ORIGINAL_REFUSED_DIAGNOSTIC =
  "[deletePhotos] Storage returned no error but did not delete an original that still " +
  "exists. The owner SELECT and DELETE policies on the `originals` bucket from " +
  "supabase/migrations/20261201000000 are probably missing or wrong.";

type ProbeResult = "present" | "absent" | "unknown";

// !!! COUPLED TO THE BUCKET BEING PUBLIC — REWRITE THIS WHEN FEATURE 006 !!!
// !!! MAKES THE `photos` BUCKET PRIVATE.                                 !!!
//
// This probe reads `getPublicUrl()` and the public endpoint. Once the bucket
// is private that endpoint no longer answers "does this object exist": it
// returns "Bucket not found" for every path, so every probe comes back
// "unknown". Nothing will error and nothing will say why. The effect is:
//   * Photos `remove()` reports deleting still delete (the probe is skipped).
//   * Anything `remove()` does NOT report — an already-gone file, OR a file
//     RLS hid from the caller — can never be confirmed, so its row is never
//     deleted. If `remove()` can return an empty `data` on a genuine success
//     (the vendor's own docstring shows such an example response), deletion
//     becomes permanently inoperative: it fails safe, but never completes.
//   * The circuit breaker below trips, and the organizer sees "could not be
//     checked, try again" — which will be wrong, because retrying cannot help.
// The replacement must be an *authenticated* existence check made as the
// owner, and it must still tell "no such object" apart from "denied" and from
// a transport failure. `objectsPresent()` (src/lib/storage/objectsPresent.ts),
// which calls the `owner_objects_present` function, already does that for the
// `originals` bucket and is the shape to follow; a signed URL or the SDK's
// exists/info call were considered and rejected (design §3c, Decision 3). The
// README's "delete it again" advice for broken-image photos depends on this too.
//
// Asks the public endpoint — which never consults RLS — whether an object
// really exists. This exists because `remove()` cannot tell "already gone"
// from "hidden from you by RLS": both come back as an empty list with no
// error. Without it, a photo whose file was removed on an earlier attempt
// (and whose row delete then failed) could never be deleted, and a missing
// policy would be indistinguishable from success.
//
// Deliberately strict about "absent": only Storage's own "no such object"
// answer counts. Any other response (a different 4xx, a 5xx, a network
// error, and — important when the bucket goes private — "Bucket not found")
// is "unknown", which the caller treats as a failure that keeps the row.
async function probeObject(supabase: Supabase, path: string): Promise<ProbeResult> {
  const base = supabase.storage.from("photos").getPublicUrl(path).data.publicUrl;
  // Cache-bust: a CDN can answer for a deleted object for a while.
  const url = `${base}${base.includes("?") ? "&" : "?"}probe=${Date.now()}`;
  try {
    const head = await fetch(url, { method: "HEAD", cache: "no-store" });
    if (head.ok) return "present";
    // HEAD has no body; fetch it to see *why* it wasn't found.
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) return "present";
    const body: unknown = await res.json().catch(() => null);
    const code =
      body && typeof body === "object" && "code" in body
        ? (body as { code?: unknown }).code
        : undefined;
    return code === "NoSuchKey" ? "absent" : "unknown";
  } catch {
    return "unknown";
  }
}

// Runs `fn` over `items` with bounded concurrency. Once `shouldStop()` is true
// no further items are started (those already in flight finish); skipped items
// are left `undefined` in the result.
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
  shouldStop: () => boolean = () => false,
): Promise<(R | undefined)[]> {
  const results = new Array<R | undefined>(items.length).fill(undefined);
  let next = 0;
  async function worker() {
    while (next < items.length && !shouldStop()) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker()),
  );
  return results;
}

// PostgREST says the table is missing with PGRST205 (not in the schema
// cache); Postgres itself says 42P01. Either means the originals migration has
// not applied, so no original can exist.
const isMissingTable = (code: string | undefined) =>
  code === "PGRST205" || code === "42P01";

/**
 * Permanently deletes photos: originals first, display copies second, rows
 * third, and an orphan sweep last (design §3c, "Deleting"). A row is deleted
 * only once its original AND its display copy are confirmed gone.
 *
 * Order, and why: if the object goes first and the row delete then fails, the
 * organizer is left with a row pointing at a missing file — visible (a broken
 * image), recoverable (delete again; the already-gone file is recognised),
 * and nothing is lost that was not meant to be. The reverse order leaves a
 * file with no row — invisible, unfindable from the app, and publicly
 * fetchable forever. That is the bug this replaces. An original is deleted
 * before the display copy for the same reason: the reservation row (which
 * names the original) cascades away with the photo row, so the photo row must
 * outlive the original.
 *
 * For each chunk:
 *   1. read the reservations (`photo_originals`). A table that does not exist
 *      means no original can; ANY other error keeps the chunk, because "can't
 *      check" read as "no original" would cascade the reservation away and
 *      strand the original for good.
 *   2. delete the originals. A name remove() did not report is asked about
 *      with objectsPresent(): only a confirmed "absent" counts as gone.
 *      Present, denied and unknown all keep the photo.
 *   3. display copies, only for photos whose original is gone or never was.
 *   4. rows, only for photos whose display copy is confirmed gone.
 * After the last chunk, however the run ended: the sweep.
 *
 * Residual, accepted (design §3c): an original that lands after the last
 * sweep stays until the owner's next deletion in that event, or the retention
 * deletion. A reservation must never be deleted by hand: an object with no
 * reservation is, by definition, an orphan and the sweep will delete it.
 *
 * Never throws for an expected failure; every photo either lands in
 * `deletedIds` or in `failures` with a reason.
 */
export async function deletePhotos(
  supabase: Supabase,
  photos: Photo[],
  opts?: DeleteOptions,
): Promise<DeleteResult> {
  const deletedIds = new Set<string>();
  const failures: DeleteFailure[] = [];
  // Present in the result only when a stillMatching hook was given (§7d).
  const skippedIds = opts?.stillMatching ? new Set<string>() : undefined;
  const fail = (batch: Photo[], reason: string, fileDeleted = false) => {
    for (const p of batch) failures.push({ id: p.id, reason, fileDeleted });
  };
  let consecutiveUnknown = 0;
  const breakerTripped = () => consecutiveUnknown >= MAX_CONSECUTIVE_UNKNOWN;

  for (let start = 0; start < photos.length; start += CHUNK_SIZE) {
    let allChunk = photos.slice(start, start + CHUNK_SIZE);
    const rest = () => photos.slice(start + CHUNK_SIZE);

    // 0. Feature 013 §7b B3: of this chunk, only what still matches the caller's
    // filters. An id left out is not touched. A check that could not be made keeps
    // this chunk and the rest, and ends the run (the sweep still runs).
    if (opts?.stillMatching) {
      const still = await opts.stillMatching(allChunk.map((p) => p.id));
      if (still === null) {
        fail(allChunk, REASON_MATCH_NOT_CHECKED);
        fail(rest(), REASON_MATCH_NOT_CHECKED);
        break;
      }
      for (const p of allChunk) if (!still.has(p.id)) skippedIds!.add(p.id);
      allChunk = allChunk.filter((p) => still.has(p.id));
      if (allChunk.length === 0) {
        // Nothing of this chunk to do, and it counts as handled (§7b B9).
        opts.onProgress?.(Math.min(start + CHUNK_SIZE, photos.length), photos.length);
        continue;
      }
    }

    // 1. Reservations.
    const { data: reservations, error: reservationError } = await supabase
      .from("photo_originals")
      .select("photo_id,original_path")
      .in(
        "photo_id",
        allChunk.map((p) => p.id),
      );
    if (reservationError && !isMissingTable(reservationError.code)) {
      fail(allChunk, REASON_ORIGINAL_NOT_CHECKED);
      fail(rest(), REASON_NOT_ATTEMPTED);
      break;
    }
    const originalsOf = new Map<string, string[]>();
    if (!reservationError) {
      for (const r of reservations ?? []) {
        const list = originalsOf.get(r.photo_id) ?? [];
        list.push(r.original_path);
        originalsOf.set(r.photo_id, list);
      }
    }

    // 2. Originals.
    let stopAfterChunk = false;
    const kept = new Set<string>(); // photo ids whose original is not confirmed gone
    const deletedNames = new Set<string>(); // originals Storage reported deleting in this run
    const withOriginals = allChunk.filter((p) => originalsOf.has(p.id));
    if (withOriginals.length > 0) {
      const names = withOriginals.flatMap((p) => originalsOf.get(p.id)!);
      const { data: removed, error: removeError } = await supabase.storage
        .from("originals")
        .remove(names);
      if (removeError) {
        fail(allChunk, `Storage error: ${removeError.message}. The photo was kept.`);
        fail(rest(), REASON_NOT_ATTEMPTED);
        break;
      }
      const reported = new Set((removed ?? []).map((o) => o.name));
      reported.forEach((n) => deletedNames.add(n));
      const unreported = names.filter((n) => !reported.has(n));
      if (unreported.length > 0) {
        // remove() answers the same empty list for "already gone" and "hidden
        // by RLS". Ask the database, as the owner. Only a confirmed absence
        // counts as gone: an upload that never finished is gone.
        const presence = await objectsPresent(supabase, "originals", unreported);
        for (const p of withOriginals) {
          const mine = originalsOf.get(p.id)!.filter((n) => !reported.has(n));
          if (mine.length === 0) continue;
          if (presence.status === "known") {
            if (mine.some((n) => presence.present.has(n))) {
              kept.add(p.id);
              failures.push({ id: p.id, reason: REASON_ORIGINAL_REFUSED, fileDeleted: false });
            }
          } else {
            // denied or unknown: "can't check" is never "gone".
            kept.add(p.id);
            failures.push({ id: p.id, reason: REASON_ORIGINAL_UNCONFIRMED, fileDeleted: false });
          }
        }
        if (kept.size > 0) {
          stopAfterChunk = true;
          if (presence.status === "known") console.warn(ORIGINAL_REFUSED_DIAGNOSTIC);
          else
            console.warn(
              `[deletePhotos] Could not confirm originals were deleted (${presence.status}); ` +
                "stopping after this group. Photos were kept.",
            );
        }
      }
    }

    // A kept photo is not touched again: it keeps its display copy and its
    // row, so it stays visible and a second Delete can finish it. The other
    // order would leave an original with no row to find it by.
    const chunk = allChunk.filter((p) => !kept.has(p.id));
    // Photos whose original this run has just deleted (not one that was never
    // uploaded): if the display copy is then refused, the reason must say so.
    const originalGone = new Set(
      withOriginals
        .filter((p) => !kept.has(p.id) && originalsOf.get(p.id)!.some((n) => deletedNames.has(n)))
        .map((p) => p.id),
    );

    // 3. Display copies. Unchanged from the display-only version.
    let sawRefusal = false;
    const confirmed: Photo[] = [];
    let displayStorageError = false;
    if (chunk.length > 0) {
      const { data, error } = await supabase.storage
        .from("photos")
        .remove(chunk.map((p) => p.storage_path));

      if (error) {
        fail(chunk, `Storage error: ${error.message}. The photo was kept.`);
        // An error (expired session, offline, service down) will not fix
        // itself between chunks; stop rather than hammer it.
        fail(rest(), REASON_NOT_ATTEMPTED);
        displayStorageError = true;
      } else {
        // Which files are confirmed gone? Anything Storage reported deleting
        // is. Anything it did not report is either already gone or hidden by
        // RLS — `remove()` returns the same empty answer for both — so ask
        // the public endpoint.
        const reported = new Set((data ?? []).map((o) => o.name));
        const unreported = chunk.filter((p) => {
          if (reported.has(p.storage_path)) {
            confirmed.push(p);
            return false;
          }
          return true;
        });

        if (unreported.length > 0) {
          const probes = await mapWithConcurrency(
            unreported,
            PROBE_CONCURRENCY,
            async (p) => {
              const result = await probeObject(supabase, p.storage_path);
              consecutiveUnknown = result === "unknown" ? consecutiveUnknown + 1 : 0;
              return result;
            },
            breakerTripped,
          );
          unreported.forEach((p, i) => {
            const probe = probes[i];
            if (probe === "absent") {
              confirmed.push(p); // already gone — finish the job on the row
            } else if (probe === "present") {
              sawRefusal = true;
              failures.push({
                id: p.id,
                reason: originalGone.has(p.id) ? REASON_REFUSED_ORIGINAL_GONE : REASON_REFUSED,
                fileDeleted: false,
              });
            } else {
              // "unknown", or never probed because the breaker tripped
              // mid-chunk. remove() was already called for these, so "not
              // attempted" would be untrue; their state is simply unconfirmed.
              failures.push({ id: p.id, reason: REASON_UNCONFIRMED, fileDeleted: false });
            }
          });
        }
      }
    }
    if (displayStorageError) break;

    // 4. Rows — only for photos whose files are confirmed gone.
    if (confirmed.length > 0) {
      const { data: gone, error: rowError } = await supabase
        .from("photos")
        .delete()
        .in(
          "id",
          confirmed.map((p) => p.id),
        )
        .select("id");
      if (rowError) {
        fail(confirmed, `${REASON_ROW_FAILED} (${rowError.message})`, true);
      } else {
        const removed = new Set((gone ?? []).map((r) => r.id));
        const unmatched: Photo[] = [];
        for (const p of confirmed) {
          if (removed.has(p.id)) deletedIds.add(p.id);
          else unmatched.push(p);
        }

        // A DELETE that matches nothing is ambiguous: the row may already be
        // gone (another tab, a double-click before the realtime echo) or the
        // DELETE may have been blocked. Ask which.
        if (unmatched.length > 0) {
          const { data: still, error: checkError } = await supabase
            .from("photos")
            .select("id")
            .in(
              "id",
              unmatched.map((p) => p.id),
            );
          if (checkError) {
            fail(unmatched, `${REASON_ROW_FAILED} (${checkError.message})`, true);
          } else {
            const present = new Set((still ?? []).map((r) => r.id));
            for (const p of unmatched) {
              if (present.has(p.id)) fail([p], REASON_ROW_FAILED, true);
              else deletedIds.add(p.id); // already gone: that is a success
            }
          }
        }
      }
    }

    // The chunk reached the end of its row step (§7b B9). A chunk that ended the
    // run before this point (a failed check or read, a Storage error) is not reported.
    opts?.onProgress?.(Math.min(start + CHUNK_SIZE, photos.length), photos.length);

    // An original that could not be confirmed gone (refused, denied or
    // unknown) will recur on every remaining chunk: stop.
    if (stopAfterChunk) {
      fail(rest(), REASON_NOT_ATTEMPTED);
      break;
    }

    // A file that exists but was not deleted, without an error, is a
    // permissions problem — it will recur on every remaining chunk, so
    // stop instead of probing and failing thousands more.
    if (sawRefusal) {
      console.warn(REFUSED_DIAGNOSTIC);
      fail(rest(), REASON_NOT_ATTEMPTED);
      break;
    }

    // Likewise a run of probes that cannot tell us anything is systematic.
    if (breakerTripped()) {
      console.warn(
        `[deletePhotos] ${MAX_CONSECUTIVE_UNKNOWN} consecutive existence probes were ` +
          "inconclusive; stopping. Storage may be down, or the probe no longer " +
          "matches the bucket (see the note on probeObject).",
      );
      fail(rest(), REASON_NOT_ATTEMPTED);
      break;
    }
  }

  // 5. The sweep, however the run ended.
  const eventIds = [...new Set(photos.map((p) => p.event_id))];
  const sweep = eventIds.length > 0 ? await sweepOrphans(supabase, eventIds) : undefined;

  return {
    deletedIds,
    failures,
    ...(sweep ? { sweep } : {}),
    ...(skippedIds ? { skippedIds } : {}),
  };
}

// Deletes, for each event, every object in its `originals` folder that no
// reservation points at, then asks again to confirm (design §3c, Decision 2).
// It never changes what the caller reports about photos: any failure is
// warned about and counted, and the next deletion sweeps again. Nothing here
// logs or returns a name: a reserved name is a write credential.
async function sweepOrphans(
  supabase: Supabase,
  eventIds: string[],
): Promise<SweepSummary> {
  const summary: SweepSummary = { found: 0, remaining: 0, errors: 0 };
  const ask = async (eventId: string): Promise<string[] | null> => {
    try {
      const { data, error } = await supabase.rpc("orphan_originals", {
        p_event_id: eventId,
      });
      if (error) {
        // PGRST202 before the migration applies: the sweep is skipped.
        console.warn(`[deletePhotos] orphan sweep skipped (${error.code ?? "no code"}).`);
        return null;
      }
      if (!Array.isArray(data) || !data.every((n) => typeof n === "string")) {
        console.warn("[deletePhotos] orphan sweep got an unusable answer; skipped.");
        return null;
      }
      return data as string[];
    } catch {
      console.warn("[deletePhotos] orphan sweep could not reach the database; skipped.");
      return null;
    }
  };

  for (const eventId of eventIds) {
    const first = await ask(eventId);
    if (first === null) {
      summary.errors++;
      continue;
    }
    // Nothing to remove or confirm: the common case, including every
    // deletion while the originals budget is closed.
    if (first.length === 0) continue;
    // The function returns at most 1,000 names an ask, so what the second ask
    // returns can include names the first never reached. Remove, then ask again,
    // until an answer holds nothing new, for at most MAX_SWEEP_ROUNDS rounds.
    const seen = new Set(first);
    const attempted = new Set<string>();
    let pending = first;
    let last: string[] = first;
    let stopped = false;
    for (let round = 1; round <= MAX_SWEEP_ROUNDS; round++) {
      for (let i = 0; i < pending.length; i += CHUNK_SIZE) {
        const chunk = pending.slice(i, i + CHUNK_SIZE);
        try {
          const { error } = await supabase.storage.from("originals").remove(chunk);
          if (error) {
            summary.errors++;
            stopped = true;
            console.warn("[deletePhotos] orphan sweep could not remove some originals.");
            break; // it will not fix itself within this run; the next ask counts what is left
          }
        } catch {
          summary.errors++;
          stopped = true;
          console.warn("[deletePhotos] orphan sweep could not reach Storage.");
          break;
        }
      }
      pending.forEach((n) => attempted.add(n));

      const answer = await ask(eventId);
      if (answer === null) {
        summary.errors++;
        last = [];
        break;
      }
      last = answer;
      const fresh = answer.filter((n) => !attempted.has(n));
      answer.forEach((n) => seen.add(n));
      if (stopped || fresh.length === 0) break;
      pending = fresh;
    }
    summary.found += seen.size;
    const stuck = last.filter((n) => attempted.has(n)).length;
    const unreached = last.length - stuck;
    summary.remaining += last.length;
    if (stuck > 0) {
      console.warn(
        `[deletePhotos] ${stuck} orphaned original(s) could not be deleted. ` +
          "Check the owner DELETE policy on the `originals` bucket (20261201000000).",
      );
    }
    if (unreached > 0) {
      console.warn(
        `[deletePhotos] ${unreached} more orphaned original(s) were left for the next deletion.`,
      );
    }
  }
  return summary;
}

/** Groups failures by identical reason, most common first. */
export function summarizeFailures(
  failures: DeleteFailure[],
): { reason: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const f of failures) counts.set(f.reason, (counts.get(f.reason) ?? 0) + 1);
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);
}
