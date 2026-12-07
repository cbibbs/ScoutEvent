import { describe, expect, it } from "vitest";
import { EXIT, errorVerdict, negativeVerdict, parseArgs } from "../../test/live/negativeVerdict.mjs";

// Feature 012 T9.2a item 1: the negative-check script may pass only when it has reached the provider.
const ok = { pubA: ["SUBSCRIBED"], pub: ["SUBSCRIBED"], a: { status: "CHANNEL_ERROR", reason: "no access", connected: true, closeSeen: false, separate: true }, c: { listenedMs: 30_000, wantedMs: 30_000, heard: 0 } };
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
      const r = v({ pubA: [status], pub: [status], a: null, c: null });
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

describe("(a) counts as a refusal only while the public channel stayed SUBSCRIBED", () => {
  for (const seen of [["SUBSCRIBED", "CHANNEL_ERROR"], ["SUBSCRIBED", "CLOSED"], ["SUBSCRIBED", "TIMED_OUT"]]) {
    it(`a public channel that went ${seen[1]} before (a) answered: inconclusive`, () => {
      const r = v({ pubA: seen, pub: seen });
      expect(r.verdict).toBe("INCONCLUSIVE");
      expect(r.sendB).toBe(false);
    });
  }
  it("an empty record is not a joined channel", () => {
    expect(v({ pubA: [], pub: [] }).verdict).toBe("INCONCLUSIVE");
  });
});

describe("every public-channel status is recorded through (c), and (b) needs it joined", () => {
  it("a status other than SUBSCRIBED during (c) is inconclusive", () => {
    for (const s of ["CHANNEL_ERROR", "CLOSED", "TIMED_OUT"]) {
      const r = v({ pub: ["SUBSCRIBED", s] });
      expect(r.verdict).toBe("INCONCLUSIVE");
      expect(r.sendB).toBe(false);
    }
  });
  it("a rejoin (SUBSCRIBED again) after a drop is still inconclusive", () => {
    expect(v({ pub: ["SUBSCRIBED", "CLOSED", "SUBSCRIBED"] }).verdict).toBe("INCONCLUSIVE");
  });
  it("repeated SUBSCRIBED alone is fine", () => {
    expect(v({ pubA: ["SUBSCRIBED", "SUBSCRIBED"], pub: ["SUBSCRIBED", "SUBSCRIBED", "SUBSCRIBED"] }).verdict).toBe("PASS");
  });
  it("a FAIL still outranks a dropped channel", () => {
    expect(v({ pub: ["SUBSCRIBED", "CLOSED"], c: { listenedMs: 30_000, wantedMs: 30_000, heard: 1 } }).verdict).toBe("FAIL");
  });
});

const UUID = "00000000-0000-4000-8000-0000000000e1";
const PHOTO = "00000000-0000-4000-8000-0000000000f1";
const base = ["--url", "https://x.supabase.co", "--key", "k", "--event", UUID, "--photo", PHOTO];
describe("parseArgs", () => {
  it("accepts UUIDs and defaults --listen to 30", () => {
    const r = parseArgs(base);
    expect(r).toMatchObject({ ok: true, value: { url: "https://x.supabase.co", key: "k", event: UUID, photo: PHOTO, listen: 30 } });
  });
  it("accepts a longer window", () => {
    expect(parseArgs([...base, "--listen", "45"])).toMatchObject({ ok: true, value: { listen: 45 } });
  });
  it("refuses a slug or any non-UUID --event or --photo", () => {
    for (const bad of ["wood-badge-2027", "", "123", `${UUID}x`]) {
      expect(parseArgs(["--url", "https://x.supabase.co", "--key", "k", "--event", bad, "--photo", PHOTO]).ok).toBe(false);
      expect(parseArgs(["--url", "https://x.supabase.co", "--key", "k", "--event", UUID, "--photo", bad]).ok).toBe(false);
    }
  });
  it("refuses --listen below 30, and one that is not a number", () => {
    expect(parseArgs([...base, "--listen", "29"]).ok).toBe(false);
    expect(parseArgs([...base, "--listen", "0"]).ok).toBe(false);
    expect(parseArgs([...base, "--listen", "abc"]).ok).toBe(false);
    expect(parseArgs([...base, "--listen", "30"]).ok).toBe(true);
  });
  it("refuses a missing option, a dangling flag and a stray word", () => {
    expect(parseArgs(["--url", "https://x.supabase.co", "--key", "k", "--event", UUID]).ok).toBe(false);
    expect(parseArgs([...base, "--listen"]).ok).toBe(false);
    expect(parseArgs(["stray", ...base]).ok).toBe(false);
    expect(parseArgs([]).ok).toBe(false);
  });
  it("says why", () => {
    const r = parseArgs(["--url", "https://x.supabase.co", "--key", "k", "--event", "slug", "--photo", PHOTO]);
    expect(!r.ok && r.error).toMatch(/event/);
  });
});

describe("errorVerdict", () => {
  it("any thrown error is INCONCLUSIVE, exit 3, never 1", () => {
    const r = errorVerdict(new TypeError("Invalid URL"));
    expect(r.verdict).toBe("INCONCLUSIVE");
    expect(r.code).toBe(3);
    expect(r.sendB).toBe(false);
    expect(r.line).toBe("RESULT: INCONCLUSIVE (error: Invalid URL)");
  });
  it("copes with a thrown non-Error", () => {
    expect(errorVerdict("boom").line).toBe("RESULT: INCONCLUSIVE (error: boom)");
  });
});

describe("(a) needs a real refusal (T9.2c item 2)", () => {
  const A = { status: "CHANNEL_ERROR", reason: "refused", connected: true, closeSeen: false, separate: true };
  it("a CHANNEL_ERROR with A's socket not connected at that moment is inconclusive", () => {
    const r = v({ a: { ...A, connected: false } });
    expect(r.verdict).toBe("INCONCLUSIVE");
    expect(r.sendB).toBe(false);
  });
  it("a close or error of A's socket seen during the wait is inconclusive", () => {
    expect(v({ a: { ...A, closeSeen: true } }).verdict).toBe("INCONCLUSIVE");
  });
  it("A not being a separate single channel is inconclusive", () => {
    expect(v({ a: { ...A, separate: false } }).verdict).toBe("INCONCLUSIVE");
  });
  it("missing facts do not count as a refusal", () => {
    expect(v({ a: { status: "CHANNEL_ERROR", reason: "" } }).verdict).toBe("INCONCLUSIVE");
  });
  it("all three facts and P joined throughout pass", () => {
    expect(v({ a: A }).verdict).toBe("PASS");
  });
  it("SUBSCRIBED is still a FAIL whatever else", () => {
    expect(v({ a: { ...A, status: "SUBSCRIBED", connected: false } }).verdict).toBe("FAIL");
  });
});

describe("parseArgs: loopback and ids (T9.2c items 4 and 5)", () => {
  const withUrl = (url: string, listen?: string) => ["--url", url, "--key", "k", "--event", UUID, "--photo", PHOTO, ...(listen ? ["--listen", listen] : [])];
  it("--listen may go down to 1 on 127.0.0.1 and localhost only", () => {
    expect(parseArgs(withUrl("http://127.0.0.1:5000", "1"))).toMatchObject({ ok: true, value: { listen: 1 } });
    expect(parseArgs(withUrl("http://localhost:5000", "1")).ok).toBe(true);
    expect(parseArgs(withUrl("http://127.0.0.1:5000", "0")).ok).toBe(false);
    expect(parseArgs(withUrl("https://x.supabase.co", "1")).ok).toBe(false);
    expect(parseArgs(withUrl("https://x.supabase.co", "30")).ok).toBe(true);
  });
  it("a loopback default stays 30", () => {
    expect(parseArgs(withUrl("http://127.0.0.1:5000"))).toMatchObject({ value: { listen: 30 } });
  });
  it("any other host must be https", () => {
    expect(parseArgs(withUrl("http://x.supabase.co")).ok).toBe(false);
    expect(parseArgs(withUrl("http://127.0.0.1.evil.example", "1")).ok).toBe(false);
    expect(parseArgs(withUrl("not a url")).ok).toBe(false);
  });
  it("--event equal to --photo is a usage error", () => {
    const r = parseArgs(["--url", "https://x.supabase.co", "--key", "k", "--event", UUID, "--photo", UUID]);
    expect(r.ok).toBe(false);
  });
});
