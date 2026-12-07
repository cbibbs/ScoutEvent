import { describe, expect, it } from "vitest";
import { EXIT, negativeVerdict } from "../../test/live/negativeVerdict.mjs";

// Feature 012 T9.2a item 1: the negative-check script may pass only when it has reached the provider.
const ok = { pub: "SUBSCRIBED", a: { status: "CHANNEL_ERROR", reason: "no access" }, c: { listenedMs: 30_000, wantedMs: 30_000, heard: 0 } };
type In = Parameters<typeof negativeVerdict>[0];
const v = (over: Partial<In>) => negativeVerdict({ ...ok, ...over } as In);

describe("negativeVerdict", () => {
  it("passes only for a reached provider, a refused private join and a full silent window", () => {
    const r = v({});
    expect(r.verdict).toBe("PASS");
    expect(r.code).toBe(EXIT.PASS);
    expect(r.line).toBe("RESULT: PASS (a) (c); now check (b) on the phone");
    expect(r.sendB).toBe(true);
  });

  it("exit codes: pass 0, fail 1, inconclusive neither", () => {
    expect(EXIT.PASS).toBe(0);
    expect(EXIT.FAIL).toBe(1);
    expect([0, 1]).not.toContain(EXIT.INCONCLUSIVE);
  });

  for (const status of ["TIMED_OUT", "CLOSED", "CHANNEL_ERROR", "NO_ANSWER"]) {
    it(`a public join that ends ${status} is inconclusive, and nothing else runs`, () => {
      const r = v({ pub: status, a: null, c: null });
      expect(r.verdict).toBe("INCONCLUSIVE");
      expect(r.code).toBe(EXIT.INCONCLUSIVE);
      expect(r.line).toMatch(/^RESULT: INCONCLUSIVE /);
      expect(r.line).toContain(status);
      expect(r.sendB).toBe(false);
    });
  }

  it("(a) passes only on CHANNEL_ERROR; SUBSCRIBED is a FAIL", () => {
    const r = v({ a: { status: "SUBSCRIBED", reason: "" } });
    expect(r.verdict).toBe("FAIL");
    expect(r.code).toBe(EXIT.FAIL);
    expect(r.line).toMatch(/^RESULT: FAIL /);
    expect(r.sendB).toBe(false);
  });

  for (const status of ["TIMED_OUT", "CLOSED", "NO_ANSWER"]) {
    it(`(a) ending ${status} is inconclusive, not a refusal`, () => {
      const r = v({ a: { status, reason: "" } });
      expect(r.verdict).toBe("INCONCLUSIVE");
      expect(r.sendB).toBe(false);
    });
  }

  it("(a) not run is inconclusive", () => {
    expect(v({ a: null }).verdict).toBe("INCONCLUSIVE");
  });

  it("(c) hearing a report is a FAIL", () => {
    const r = v({ c: { listenedMs: 30_000, wantedMs: 30_000, heard: 1 } });
    expect(r.verdict).toBe("FAIL");
    expect(r.sendB).toBe(false);
  });

  it("(c) cut short is inconclusive; the full window is not", () => {
    expect(v({ c: { listenedMs: 29_999, wantedMs: 30_000, heard: 0 } }).verdict).toBe("INCONCLUSIVE");
    expect(v({ c: { listenedMs: 30_000, wantedMs: 30_000, heard: 0 } }).verdict).toBe("PASS");
  });

  it("(c) not run is inconclusive", () => {
    expect(v({ c: null }).verdict).toBe("INCONCLUSIVE");
  });

  it("a FAIL outranks an inconclusive part", () => {
    expect(v({ a: { status: "SUBSCRIBED", reason: "" }, c: null }).verdict).toBe("FAIL");
    expect(v({ a: { status: "TIMED_OUT", reason: "" }, c: { listenedMs: 30_000, wantedMs: 30_000, heard: 2 } }).verdict).toBe("FAIL");
  });
});
