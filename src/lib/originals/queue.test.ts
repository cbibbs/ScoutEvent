import { describe, expect, it } from "vitest";
import {
  GIVE_UP_AFTER_MS,
  MAX_ATTEMPTS,
  RETRY_DELAYS_MS,
  SHOW_ORIGINALS_PROGRESS,
  addJob,
  classifyUploadError,
  jobsLeft,
  nextAction,
  settle,
  startJob,
  type Queue,
  type Job,
} from "./queue";

const H = 3_600_000;
const T0 = 1_000_000_000_000;
const empty: Queue = { jobs: [], uploading: null };
const job = (key: string, reservedAt: number): Omit<Job, "attempts" | "notBefore"> => ({
  key,
  name: `ev/${key}`,
  reservedAt,
});
const build = (...js: ReturnType<typeof job>[]) =>
  js.reduce((q, j) => addJob(q, j), empty);

describe("classifyUploadError", () => {
  const cls = classifyUploadError;
  it("none is done", () => expect(cls(null)).toBe("done"));
  it("StorageUnknownError and a plain TypeError retry", () => {
    expect(cls({ name: "StorageUnknownError", message: "x" })).toBe("retry");
    expect(cls(new TypeError("Failed to fetch"))).toBe("retry");
  });
  it("5xx, 408, 429 retry, by status or statusCode", () => {
    expect(cls({ name: "StorageApiError", message: "", status: 503 })).toBe("retry");
    expect(cls({ name: "StorageApiError", message: "", status: 408 })).toBe("retry");
    expect(cls({ name: "StorageApiError", message: "", status: 429 })).toBe("retry");
    expect(
      cls({ name: "StorageApiError", message: "", status: 400, statusCode: "504" }),
    ).toBe("retry");
    for (const c of ["500", "502", "503", "504", "408", "429"]) {
      expect(cls({ name: "StorageApiError", message: "", statusCode: c })).toBe("retry");
    }
  });
  it("already exists is done", () => {
    expect(cls({ name: "StorageApiError", message: "", code: "ResourceAlreadyExists" })).toBe("done");
    expect(cls({ name: "StorageApiError", message: "", code: "KeyAlreadyExists" })).toBe("done");
    expect(cls({ name: "StorageApiError", message: "", status: 409 })).toBe("done");
    expect(cls({ name: "StorageApiError", message: "", status: 400, statusCode: "409" })).toBe("done");
  });
  it("refusals give up", () => {
    expect(
      cls({
        name: "StorageApiError",
        message: "new row violates row-level security policy",
        status: 403,
        statusCode: "403",
      }),
    ).toBe("giveUp");
    expect(cls({ name: "StorageApiError", message: "too big", status: 413, statusCode: "413" })).toBe("giveUp");
    expect(
      cls({ name: "StorageApiError", message: "mime type text/plain is not supported", status: 415, statusCode: "415" }),
    ).toBe("giveUp");
    expect(cls({ name: "StorageApiError", message: "invalid jwt", status: 400, statusCode: "400" })).toBe("giveUp");
  });
});

describe("the queue", () => {
  it("nothing starts while a display copy is busy, including one that became busy later", () => {
    const q = build(job("a", T0));
    expect(nextAction(q, T0, 0)).toEqual({ type: "start", key: "a" });
    // The same queue, now a display copy was picked afterwards.
    expect(nextAction(q, T0, 1)).toEqual({ type: "wait" });
  });

  it("only one runs at a time", () => {
    let q = build(job("a", T0), job("b", T0 + 1));
    q = startJob(q, "a", T0);
    expect(nextAction(q, T0, 0)).toEqual({ type: "wait" });
  });

  it("the earliest reservation goes first, whatever the add order", () => {
    const q = build(job("late", T0 + 50), job("early", T0), job("mid", T0 + 10));
    expect(nextAction(q, T0 + 100, 0)).toEqual({ type: "start", key: "early" });
  });

  it("a job waiting for its retry does not hold back a later ready job", () => {
    let q = build(job("a", T0), job("b", T0 + 1));
    q = startJob(q, "a", T0);
    q = settle(q, "a", "retry", T0 + 10).queue;
    const act = nextAction(q, T0 + 11, 0);
    expect(act).toEqual({ type: "start", key: "b" });
  });

  it("with only a waiting job, says when to look again", () => {
    let q = build(job("a", T0));
    q = startJob(q, "a", T0);
    q = settle(q, "a", "retry", T0 + 10).queue;
    expect(nextAction(q, T0 + 11, 0)).toEqual({
      type: "wait",
      until: T0 + 10 + RETRY_DELAYS_MS[0],
    });
  });

  it("waits 30 s, then 2 min, and gives up on the third failure", () => {
    expect(RETRY_DELAYS_MS).toEqual([30_000, 120_000]);
    expect(MAX_ATTEMPTS).toBe(3);
    let q = build(job("a", T0));
    q = startJob(q, "a", T0);
    q = settle(q, "a", "retry", T0 + 1_000).queue;
    expect(q.jobs[0].notBefore).toBe(T0 + 1_000 + 30_000);
    q = startJob(q, "a", T0 + 40_000);
    q = settle(q, "a", "retry", T0 + 41_000).queue;
    expect(q.jobs[0].notBefore).toBe(T0 + 41_000 + 120_000);
    q = startJob(q, "a", T0 + 200_000);
    const r = settle(q, "a", "retry", T0 + 201_000);
    expect(r.queue.jobs).toHaveLength(0);
    expect(r.outcome).toBe("gaveUp");
  });

  it("done and giveUp remove the job and free the slot", () => {
    let q = build(job("a", T0));
    q = startJob(q, "a", T0);
    expect(settle(q, "a", "done", T0).queue).toEqual(empty);
    expect(settle(q, "a", "giveUp", T0).queue).toEqual(empty);
    expect(settle(q, "a", "done", T0).outcome).toBe("done");
    expect(settle(q, "a", "giveUp", T0).outcome).toBe("gaveUp");
  });

  it("a job over 23 hours old is given up, not started", () => {
    const q = build(job("old", T0), job("new", T0 + 22 * H));
    const now = T0 + 23 * H + 1;
    expect(GIVE_UP_AFTER_MS).toBe(23 * H);
    expect(nextAction(q, now, 0)).toEqual({ type: "giveUp", key: "old" });
  });

  it("a job exactly 23 hours old is still started", () => {
    expect(nextAction(build(job("a", T0)), T0 + 23 * H, 0)).toEqual({ type: "start", key: "a" });
  });

  it("a retry due after the 23-hour mark is given up", () => {
    let q = build(job("a", T0));
    q = startJob(q, "a", T0 + 23 * H - 10_000);
    const r = settle(q, "a", "retry", T0 + 23 * H - 5_000);
    // 30 s later would be past 23 h.
    expect(r.queue.jobs).toHaveLength(0);
    expect(r.outcome).toBe("gaveUp");
  });

  it("giving up on a stale job removes it, and the next one can start", () => {
    let q = build(job("old", T0), job("new", T0 + 22 * H));
    const now = T0 + 23 * H + 1;
    q = settle(q, "old", "giveUp", now).queue;
    expect(nextAction(q, now, 0)).toEqual({ type: "start", key: "new" });
  });

  it("an empty queue is idle", () => {
    expect(nextAction(empty, T0, 0)).toEqual({ type: "idle" });
  });

  it("counts jobs left: waiting, retrying and uploading", () => {
    let q = build(job("a", T0), job("b", T0 + 1), job("c", T0 + 2));
    expect(jobsLeft(q)).toBe(3);
    q = startJob(q, "a", T0);
    expect(jobsLeft(q)).toBe(3);
    q = settle(q, "a", "retry", T0 + 5).queue;
    expect(jobsLeft(q)).toBe(3);
    q = settle(startJob(q, "b", T0 + 6), "b", "done", T0 + 7).queue;
    expect(jobsLeft(q)).toBe(2);
    q = settle(startJob(q, "c", T0 + 8), "c", "giveUp", T0 + 9).queue;
    expect(jobsLeft(q)).toBe(1);
  });

  it("the guest's line is switched on by the organizer's O1 answer", () => {
    expect(SHOW_ORIGINALS_PROGRESS).toBe(true);
  });
});
