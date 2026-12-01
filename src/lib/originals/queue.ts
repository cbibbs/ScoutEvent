// The originals queue (design §3c): a pure state machine. The component
// keeps one in a ref, and asks `nextAction` whenever something settles.
// Times are passed in, so nothing here reads a clock.
//
// A job's `name` is a write credential: never log it, render it, or put it
// in a URL.

// O1, confirmed by the organizer 2026-12-01: show the guest's line.
export const SHOW_ORIGINALS_PROGRESS = true;

// A reservation lasts 24 hours on the server; one hour of margin for clock
// skew.
export const GIVE_UP_AFTER_MS = 23 * 3_600_000;
export const MAX_ATTEMPTS = 3;
// Waits before the second and the third attempt.
export const RETRY_DELAYS_MS = [30_000, 120_000] as const;

export interface Job {
  key: string;
  name: string;
  reservedAt: number;
  attempts: number;
  notBefore: number;
}

export interface Queue {
  jobs: Job[];
  // The key of the job whose upload is in flight.
  uploading: string | null;
}

export type UploadOutcome = "done" | "retry" | "giveUp";

export type Action =
  | { type: "start"; key: string }
  | { type: "giveUp"; key: string }
  // `until` is when the earliest waiting job becomes ready, if any.
  | { type: "wait"; until?: number }
  | { type: "idle" };

type StorageErrorLike = {
  message?: string;
  name?: string;
  code?: string;
  status?: number;
  statusCode?: string | number;
};

const RETRY_CODES = new Set(["500", "502", "503", "504", "408", "429"]);

/** done, retry or give up, from what `upload()` returned or threw. */
export function classifyUploadError(error: unknown): UploadOutcome {
  if (error === null || error === undefined) return "done";
  const e = error as StorageErrorLike;
  const code = String(e.code ?? "");
  const statusCode = e.statusCode === undefined ? "" : String(e.statusCode);

  if (
    code === "ResourceAlreadyExists" ||
    code === "KeyAlreadyExists" ||
    e.status === 409 ||
    statusCode === "409"
  ) {
    return "done";
  }
  // No answer came back (offline, dropped, timed out), or something other
  // than a Storage error was thrown, such as fetch's TypeError.
  if (e.name === "StorageUnknownError") return "retry";
  if (e.name !== "StorageApiError") return "retry";
  if (
    (typeof e.status === "number" &&
      (e.status >= 500 || e.status === 408 || e.status === 429)) ||
    RETRY_CODES.has(statusCode)
  ) {
    return "retry";
  }
  // An RLS refusal, too large, a MIME type the bucket refuses, an invalid
  // session. A client rule stricter than the server's would lose originals
  // the server accepts, so none is applied here.
  return "giveUp";
}

export function addJob(
  q: Queue,
  job: Pick<Job, "key" | "name" | "reservedAt">,
): Queue {
  return {
    ...q,
    jobs: [...q.jobs, { ...job, attempts: 0, notBefore: 0 }],
  };
}

/** Jobs not yet finished, including one uploading. Drives O1's line. */
export function jobsLeft(q: Queue): number {
  return q.jobs.length;
}

const tooOld = (j: Job, at: number) => at - j.reservedAt > GIVE_UP_AFTER_MS;

/**
 * What to do now. `busyDisplayCopies` counts display copies in this page
 * that are being prepared, uploaded or submitted.
 */
export function nextAction(
  q: Queue,
  now: number,
  busyDisplayCopies: number,
): Action {
  const stale = q.jobs.find((j) => j.key !== q.uploading && tooOld(j, now));
  if (stale) return { type: "giveUp", key: stale.key };
  if (q.uploading !== null) return { type: "wait" };
  if (q.jobs.length === 0) return { type: "idle" };
  if (busyDisplayCopies > 0) return { type: "wait" };

  const ready = q.jobs
    .filter((j) => j.notBefore <= now)
    .sort((a, b) => a.reservedAt - b.reservedAt)[0];
  if (ready) return { type: "start", key: ready.key };

  return { type: "wait", until: Math.min(...q.jobs.map((j) => j.notBefore)) };
}

/** Marks a job as uploading, and counts the attempt. */
export function startJob(q: Queue, key: string, _now: number): Queue {
  void _now;
  return {
    uploading: key,
    jobs: q.jobs.map((j) =>
      j.key === key ? { ...j, attempts: j.attempts + 1 } : j,
    ),
  };
}

/** Records how an upload ended. A give-up is silent: the caller shows nothing. */
export function settle(
  q: Queue,
  key: string,
  outcome: UploadOutcome,
  now: number,
): { queue: Queue; outcome: "done" | "retrying" | "gaveUp" } {
  const free = (jobs: Job[]): Queue => ({
    uploading: q.uploading === key ? null : q.uploading,
    jobs,
  });
  const others = q.jobs.filter((j) => j.key !== key);
  const job = q.jobs.find((j) => j.key === key);
  if (!job) return { queue: free(q.jobs), outcome: "gaveUp" };

  if (outcome === "done") return { queue: free(others), outcome: "done" };
  if (outcome === "giveUp" || job.attempts >= MAX_ATTEMPTS) {
    return { queue: free(others), outcome: "gaveUp" };
  }
  const notBefore = now + RETRY_DELAYS_MS[job.attempts - 1];
  if (notBefore - job.reservedAt > GIVE_UP_AFTER_MS) {
    return { queue: free(others), outcome: "gaveUp" };
  }
  return {
    queue: free(q.jobs.map((j) => (j.key === key ? { ...j, notBefore } : j))),
    outcome: "retrying",
  };
}
