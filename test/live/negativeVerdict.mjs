// The decision of tv-now-negative.mjs, pure so it can be tested (Feature 012 T9.2a item 1).
// A pass needs the provider to have been reached: the public join SUBSCRIBED, the private
// join answered with CHANNEL_ERROR (nothing else counts as a refusal), and the whole
// listening window run with nothing heard.

export const EXIT = { PASS: 0, FAIL: 1, INCONCLUSIVE: 3 };

const result = (verdict, detail, sendB = false) => ({
  verdict,
  code: EXIT[verdict],
  sendB,
  line: verdict === "PASS" ? "RESULT: PASS (a) (c); now check (b) on the phone" : `RESULT: ${verdict} ${detail}`,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const joined = (list) => list.length > 0 && list.every((st) => st === "SUBSCRIBED");

/**
 * `pubA`: every status of the public channel from its join until (a) answered. `pub`: every
 * status from its join to now (through (c)). Both start with the join's own status.
 * @param {{ pubA: string[], pub: string[],
 *           a: { status: string, reason?: string } | null,
 *           c: { listenedMs: number, wantedMs: number, heard: number } | null }} i
 */
export function negativeVerdict(i) {
  if (i.pub[0] !== "SUBSCRIBED") {
    return result("INCONCLUSIVE", `the public join ended ${i.pub[0] ?? "with no status"}, so the provider was not reached; nothing else was run`);
  }
  const fails = [];
  const unsure = [];
  if (!i.a) unsure.push("(a) was not run");
  else if (i.a.status === "SUBSCRIBED") fails.push("(a) the private join SUBSCRIBED: an anonymous caller got in");
  else if (i.a.status !== "CHANNEL_ERROR") unsure.push(`(a) ended ${i.a.status}, which is not a refusal`);
  else if (!joined(i.pubA)) {
    // realtime-js raises CHANNEL_ERROR itself when the socket drops, and a drop errors every channel.
    unsure.push(`(a) CHANNEL_ERROR cannot be told from a dropped connection: the public channel went ${i.pubA.join(", ")}`);
  }
  if (!i.c) unsure.push("(c) was not run");
  else if (i.c.heard > 0) fails.push(`(c) ${i.c.heard} report(s) reached the public channel`);
  else if (i.c.listenedMs < i.c.wantedMs) unsure.push(`(c) listened ${i.c.listenedMs} ms of ${i.c.wantedMs} ms`);
  else if (!joined(i.pub)) unsure.push(`(c) the public channel did not stay joined: ${i.pub.join(", ")}`);
  if (fails.length > 0) return result("FAIL", fails.join("; "));
  if (unsure.length > 0) return result("INCONCLUSIVE", unsure.join("; "));
  return result("PASS", "", true);
}

/** Any thrown error is INCONCLUSIVE, never a FAIL. */
export function errorVerdict(e) {
  return result("INCONCLUSIVE", `(error: ${e instanceof Error ? e.message : String(e)})`);
}

/** The command line, checked. `--event` and `--photo` must be UUIDs: a slug would join a topic no TV uses. */
export function parseArgs(argv) {
  const out = { listen: 30 };
  const fail = (error) => ({ ok: false, error });
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!k?.startsWith("--") || v === undefined) return fail(`expected "--name value" pairs, got "${k ?? ""}"`);
    out[k.slice(2)] = k === "--listen" ? Number(v) : v;
  }
  for (const k of ["url", "key", "event", "photo"]) {
    if (!out[k]) return fail(`--${k} is required`);
  }
  if (!UUID.test(out.event)) return fail("--event must be the event's UUID, not its slug");
  if (!UUID.test(out.photo)) return fail("--photo must be a photo's UUID");
  if (!Number.isFinite(out.listen) || out.listen < 30) return fail("--listen must be a number of at least 30 seconds");
  return { ok: true, value: out };
}
