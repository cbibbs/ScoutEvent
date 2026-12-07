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

/**
 * @param {{ pub: string,
 *           a: { status: string, reason?: string } | null,
 *           c: { listenedMs: number, wantedMs: number, heard: number } | null }} i
 */
export function negativeVerdict(i) {
  if (i.pub !== "SUBSCRIBED") {
    return result("INCONCLUSIVE", `the public join ended ${i.pub}, so the provider was not reached; nothing else was run`);
  }
  const fails = [];
  const unsure = [];
  if (!i.a) unsure.push("(a) was not run");
  else if (i.a.status === "SUBSCRIBED") fails.push("(a) the private join SUBSCRIBED: an anonymous caller got in");
  else if (i.a.status !== "CHANNEL_ERROR") unsure.push(`(a) ended ${i.a.status}, which is not a refusal`);
  if (!i.c) unsure.push("(c) was not run");
  else if (i.c.heard > 0) fails.push(`(c) ${i.c.heard} report(s) reached the public channel`);
  else if (i.c.listenedMs < i.c.wantedMs) unsure.push(`(c) listened ${i.c.listenedMs} ms of ${i.c.wantedMs} ms`);
  if (fails.length > 0) return result("FAIL", fails.join("; "));
  if (unsure.length > 0) return result("INCONCLUSIVE", unsure.join("; "));
  return result("PASS", "", true);
}
