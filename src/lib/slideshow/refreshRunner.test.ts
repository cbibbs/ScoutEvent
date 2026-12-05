import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefreshRunner } from "./refreshRunner";

// Feature 011 T4.2b item 1 and Feature 014 T3.2: the guard, the controller, the
// abandon timer and the clean-up, with fake timers and runs that ignore their signal.

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A run the test settles by hand; it ignores the signal, as a hung request would. */
function harness(opts: { abandonMs?: number; skip?: () => boolean } = {}) {
  const signals: AbortSignal[] = [];
  const settle: { resolve: () => void; reject: (e: unknown) => void }[] = [];
  const run = vi.fn((signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<void>((resolve, reject) => settle.push({ resolve, reject }));
  });
  const runner = createRefreshRunner({ abandonMs: opts.abandonMs ?? 25_000, run, skip: opts.skip });
  return { runner, run, signals, settle };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

describe("the one-at-a-time guard", () => {
  it("a tick while a refresh is in flight starts nothing", () => {
    const { runner, run } = harness();
    expect(runner.tick()).toBe(true);
    expect(runner.tick()).toBe(false);
    expect(runner.tick()).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("still starts nothing at 24.9 s, with the run unanswered", async () => {
    const { runner, run } = harness();
    runner.tick();
    await vi.advanceTimersByTimeAsync(24_900);
    expect(runner.tick()).toBe(false);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("starts the next refresh once the one in flight has settled", async () => {
    const { runner, run, settle } = harness();
    runner.tick();
    settle[0].resolve();
    await flush();
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("a run that fails releases the guard", async () => {
    const { runner, run, settle } = harness();
    runner.tick();
    settle[0].reject(new Error("boom"));
    await flush();
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("a run that throws at once releases the guard", async () => {
    const run = vi.fn((): Promise<void> => {
      throw new Error("sync boom");
    });
    const runner = createRefreshRunner({ abandonMs: 25_000, run });
    expect(runner.tick()).toBe(true);
    await flush();
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe("the abandon timer (design §5, P4)", () => {
  it("aborts the signal after abandonMs, not before", async () => {
    const { runner, signals } = harness();
    runner.tick();
    await vi.advanceTimersByTimeAsync(24_999);
    expect(signals[0].aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signals[0].aborted).toBe(true);
  });

  it("lets the next refresh start, even though the run never settles", async () => {
    const { runner, run, signals } = harness();
    runner.tick();
    await vi.advanceTimersByTimeAsync(25_000);
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false); // a fresh signal
  });

  it("an abandoned run settling late does not release the guard of the one after it", async () => {
    const { runner, run, settle } = harness();
    runner.tick();
    await vi.advanceTimersByTimeAsync(25_000);
    runner.tick(); // the second
    settle[0].resolve(); // the first, late
    await flush();
    expect(runner.tick()).toBe(false);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("is cleared when the run settles: no abort afterwards, and no timer left", async () => {
    const { runner, signals, settle } = harness();
    runner.tick();
    settle[0].resolve();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(signals[0].aborted).toBe(false);
  });
});

describe("skip (the screen is hidden)", () => {
  it("starts nothing while skip says so, and starts again when it does not", () => {
    let hidden = true;
    const { runner, run } = harness({ skip: () => hidden });
    expect(runner.tick()).toBe(false);
    expect(runner.tick()).toBe(false);
    expect(run).not.toHaveBeenCalled();
    hidden = false;
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("dispose (unmount, Feature 011 T4.2b item 3)", () => {
  it("aborts the refresh in flight and clears the abandon timer", () => {
    const { runner, signals } = harness();
    runner.tick();
    expect(vi.getTimerCount()).toBe(1);
    runner.dispose();
    expect(signals[0].aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts nothing afterwards", () => {
    const { runner, run } = harness();
    runner.dispose();
    expect(runner.tick()).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("with nothing in flight it leaves nothing behind", () => {
    const { runner } = harness();
    runner.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("abandon (the screen goes out of view; Feature 014 T5.2a item 3)", () => {
  it("aborts the refresh in flight and releases the guard, so the next tick starts at once", () => {
    const { runner, run, signals } = harness();
    runner.tick();
    runner.abandon();
    expect(signals[0].aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
    expect(signals[1].aborted).toBe(false);
  });

  it("is not a dispose: the runner goes on running refreshes", async () => {
    const { runner, run } = harness();
    runner.abandon(); // nothing in flight: nothing happens
    expect(runner.tick()).toBe(true);
    runner.abandon();
    expect(runner.tick()).toBe(true);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("the abandoned run settling late does not release the guard of the one after it", async () => {
    const { runner, settle } = harness();
    runner.tick();
    runner.abandon();
    runner.tick();
    settle[0].resolve();
    await flush();
    expect(runner.tick()).toBe(false);
  });
});
