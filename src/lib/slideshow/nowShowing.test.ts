import { describe, expect, it } from "vitest";
import { NOW_EVENT, NOW_MAX_IDS, REPORT_HEARTBEAT_MS, heartbeatDue, nowTopic, parseReport, pushShown } from "./nowShowing";

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("constants", () => {
  it("are the design's (§4c, §4e, §4j)", () => {
    expect(NOW_EVENT).toBe("showing");
    expect(NOW_MAX_IDS).toBe(3);
    expect(REPORT_HEARTBEAT_MS).toBe(10_000);
  });
});

describe("nowTopic", () => {
  it("is tv-now: and the event id", () => {
    expect(nowTopic(u(7))).toBe(`tv-now:${u(7)}`);
  });
});

describe("pushShown", () => {
  it("puts the id on screen first, then the distinct ones before it, most recent first", () => {
    let h: string[] = [];
    h = pushShown(h, "a");
    expect(h).toEqual(["a"]);
    h = pushShown(h, "b");
    expect(h).toEqual(["b", "a"]);
    h = pushShown(h, "c");
    expect(h).toEqual(["c", "b", "a"]);
  });

  it("keeps at most three, dropping the oldest", () => {
    const h = pushShown(["c", "b", "a"], "d");
    expect(h).toEqual(["d", "c", "b"]);
    expect(h).toHaveLength(NOW_MAX_IDS);
  });

  it("is distinct: an id shown again moves to the front instead of repeating", () => {
    expect(pushShown(["c", "b", "a"], "a")).toEqual(["a", "c", "b"]);
  });

  it("the same id twice changes nothing (the same array back)", () => {
    const h = ["b", "a"];
    expect(pushShown(h, "b")).toBe(h);
  });

  it("null empties it", () => {
    expect(pushShown(["b", "a"], null)).toEqual([]);
  });

  it("starts again after nothing was shown", () => {
    expect(pushShown(pushShown(["b", "a"], null), "c")).toEqual(["c"]);
  });

  it("does not change the array it is given", () => {
    const h = ["b", "a"];
    pushShown(h, "c");
    expect(h).toEqual(["b", "a"]);
  });
});

describe("parseReport", () => {
  const ok = { v: 1, screen: "s1", ids: [u(1), u(2), u(3)] };

  it("accepts a valid report, with 0 to 3 ids", () => {
    expect(parseReport(ok)).toEqual(ok);
    expect(parseReport({ ...ok, ids: [] })).toEqual({ ...ok, ids: [] });
    expect(parseReport({ ...ok, ids: [u(1)] })).toEqual({ ...ok, ids: [u(1)] });
  });

  it("ignores extra fields", () => {
    expect(parseReport({ ...ok, extra: "x", more: { a: 1 } })).toEqual(ok);
  });

  it("refuses another version", () => {
    expect(parseReport({ ...ok, v: 2 })).toBeNull();
    expect(parseReport({ ...ok, v: "1" })).toBeNull();
    const { v, ...noVersion } = ok;
    void v;
    expect(parseReport(noVersion)).toBeNull();
  });

  it("refuses four ids", () => {
    expect(parseReport({ ...ok, ids: [u(1), u(2), u(3), u(4)] })).toBeNull();
  });

  it("refuses an id that is not a UUID", () => {
    expect(parseReport({ ...ok, ids: ["not-a-uuid"] })).toBeNull();
    expect(parseReport({ ...ok, ids: [u(1), 42] })).toBeNull();
    expect(parseReport({ ...ok, ids: [`${u(1)}x`] })).toBeNull();
  });

  it("refuses duplicate ids", () => {
    expect(parseReport({ ...ok, ids: [u(1), u(1)] })).toBeNull();
  });

  it("refuses ids that are not an array", () => {
    expect(parseReport({ ...ok, ids: u(1) })).toBeNull();
    expect(parseReport({ ...ok, ids: undefined })).toBeNull();
    expect(parseReport({ ...ok, ids: { 0: u(1) } })).toBeNull();
  });

  it("refuses a screen that is not a short string", () => {
    expect(parseReport({ ...ok, screen: 7 })).toBeNull();
    expect(parseReport({ ...ok, screen: "" })).toBeNull();
    expect(parseReport({ ...ok, screen: "x".repeat(65) })).toBeNull();
  });

  it("refuses anything that is not an object", () => {
    for (const bad of [null, undefined, 1, "x", true, [], [ok]]) expect(parseReport(bad)).toBeNull();
  });
});

describe("heartbeatDue", () => {
  it("is due when nothing has been sent yet", () => {
    expect(heartbeatDue(null, 0)).toBe(true);
  });

  it("is not due before 10 seconds, and is due at 10 seconds", () => {
    expect(heartbeatDue(1_000, 10_999)).toBe(false);
    expect(heartbeatDue(1_000, 11_000)).toBe(true);
    expect(heartbeatDue(1_000, 60_000)).toBe(true);
  });
});
