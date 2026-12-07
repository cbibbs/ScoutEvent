#!/usr/bin/env node
// Feature 012 §7g step 4 (T9.3): the negative check of the private channel `tv-now:<event id>`.
//
// *** THIS TOUCHES PRODUCTION ON PURPOSE. ***
// It is the one check of whether the provider enforces the two policies of the migration
// `20261208000000_tv_now_showing.sql` (design §4b, §7g; P14), and a local database cannot
// show that. Nothing runs it automatically: not `npm test`, not `npm run test:db`, not the
// layout check, not CI. It is run by hand, once, in the owner's five-minute sitting (T9.4),
// from a machine where NOBODY IS SIGNED IN to the app, while the owner watches the phone's
// "On the TV now" row.
//
// It uses only what any visitor to the site has: the public Supabase URL, the public (anon)
// key and an event id, all given on the command line. It does exactly this and nothing else:
//   (a) joins `tv-now:<event id>` as a PRIVATE channel. The join must be REFUSED: an
//       anonymous caller has no place in the event.
//   (b) joins the SAME NAME as a PUBLIC channel (a different channel to the provider, T0.2
//       item 3) and sends ONE `showing` report naming the photo id you pass. The owner's phone
//       must show nothing different: it must not mark that photo "Now" or add a screen.
//   (c) keeps that public channel open for --listen seconds (default 30) and counts any report
//       it receives. A public channel never sees the TV's private reports, so it must be 0.
// It reads no table, calls no function, makes no REST request and writes nothing but that one
// broadcast.
//
// Usage (Node 22 or later, which has a WebSocket):
//   node test/live/tv-now-negative.mjs --url <https://xxxx.supabase.co> --key <anon key> \
//        --event <event id> --photo <the id of a photo in the slideshow> [--listen 30]
//
// Order: the public channel first (if it does not SUBSCRIBE, the provider was not reached:
// INCONCLUSIVE), then (a), then (c), and (b) only once both have passed. Exit 0 only for PASS,
// 1 for FAIL, 3 for INCONCLUSIVE, 2 on bad usage. The last line is RESULT: PASS|FAIL|INCONCLUSIVE.
// What the owner sees on the phone for (b) is theirs to report: this script cannot see it.

import { createClient } from "@supabase/supabase-js";
import { negativeVerdict } from "./negativeVerdict.mjs";

function args(argv) {
  const out = { listen: 30 };
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!k?.startsWith("--") || v === undefined) return null;
    out[k.slice(2)] = k === "--listen" ? Number(v) : v;
  }
  return out.url && out.key && out.event && out.photo && Number.isFinite(out.listen) ? out : null;
}

const cli = args(process.argv.slice(2));
if (!cli) {
  console.error(
    "usage: node test/live/tv-now-negative.mjs --url <supabase url> --key <anon key> --event <event id> --photo <photo id> [--listen 30]",
  );
  process.exit(2);
}

const topic = `tv-now:${cli.event}`;
const supabase = createClient(cli.url, cli.key, { auth: { persistSession: false, autoRefreshToken: false } });

/** Resolves { status, reason } at the first terminal status of a subscribe, or NO_ANSWER after `ms`. */
function join(channel, ms) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ status: "NO_ANSWER", reason: "" }), ms);
    channel.subscribe((status, err) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        clearTimeout(t);
        resolve({ status, reason: err ? String(err.message ?? err) : "" });
      }
    });
  });
}

const finish = async (r) => {
  console.log(r.line);
  process.exit(r.code);
};

// The public channel first: it proves the provider is reached at all.
let heard = 0;
const pub = supabase.channel(topic);
pub.on("broadcast", { event: "showing" }, () => {
  heard += 1;
});
const pubJoin = await join(pub, 15_000);
console.log(`public join of ${topic}: ${pubJoin.status}`);
if (pubJoin.status !== "SUBSCRIBED") await finish(negativeVerdict({ pub: pubJoin.status, a: null, c: null }));

// (a) A private join, with no session: only CHANNEL_ERROR is a refusal.
const priv = supabase.channel(topic, { config: { private: true } });
const a = await join(priv, 15_000);
console.log(`(a) private join: ${a.status}${a.reason ? ` (${a.reason})` : ""}`);
await supabase.removeChannel(priv);

// (c) Listen on the public channel for the whole window while the TV runs.
let c = { listenedMs: 0, wantedMs: 0, heard: 0 };
const wantedMs = cli.listen * 1000;
console.log(`(c) listening on the public channel for ${wantedMs / 1000} s while the TV runs...`);
const t0 = Date.now();
await new Promise((r) => setTimeout(r, wantedMs));
c = { listenedMs: Date.now() - t0, wantedMs, heard };
console.log(`(c) listened ${c.listenedMs} ms; reports received: ${heard}`);

const verdict = negativeVerdict({ pub: pubJoin.status, a, c });
// (b) only once (a) and (c) have passed: one report, which the owner's phone must ignore.
if (verdict.sendB) {
  const sent = await pub.send({ type: "broadcast", event: "showing", payload: { v: 1, screen: "negative-check", ids: [cli.photo] } });
  console.log(`(b) sent one report naming ${cli.photo}: ${sent}. Watch the owner's phone: it must show nothing different.`);
}
await supabase.removeChannel(pub);
await finish(verdict);
