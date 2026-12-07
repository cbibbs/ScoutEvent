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
// Exit code 0 when (a) was refused and (c) heard nothing; 1 otherwise, and 2 on bad usage.
// What the owner sees on the phone for (b) is theirs to report: this script cannot see it.

import { createClient } from "@supabase/supabase-js";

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

const a = args(process.argv.slice(2));
if (!a) {
  console.error(
    "usage: node test/live/tv-now-negative.mjs --url <supabase url> --key <anon key> --event <event id> --photo <photo id> [--listen 30]",
  );
  process.exit(2);
}

const topic = `tv-now:${a.event}`;
const supabase = createClient(a.url, a.key, { auth: { persistSession: false, autoRefreshToken: false } });

/** Resolves with the first terminal status of a subscribe, or "TIMED_OUT" after `ms`. */
function join(channel, ms) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve("NO_ANSWER"), ms);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        clearTimeout(t);
        resolve(status);
      }
    });
  });
}

let failed = false;

// (a) A private join, with no session: must be refused.
const priv = supabase.channel(topic, { config: { private: true } });
const privStatus = await join(priv, 15_000);
const refused = privStatus !== "SUBSCRIBED";
console.log(`(a) private join of ${topic}: ${privStatus} -> ${refused ? "REFUSED, as it must be" : "JOINED: THE NOW ROW IS UNSAFE"}`);
if (!refused) failed = true;
await supabase.removeChannel(priv);

// (b) The same name as a public channel, and one report.
let heard = 0;
const pub = supabase.channel(topic);
pub.on("broadcast", { event: "showing" }, () => {
  heard += 1;
});
const pubStatus = await join(pub, 15_000);
console.log(`(b) public join of ${topic}: ${pubStatus}`);
if (pubStatus === "SUBSCRIBED") {
  const sent = await pub.send({
    type: "broadcast",
    event: "showing",
    payload: { v: 1, screen: "negative-check", ids: [a.photo] },
  });
  console.log(`(b) sent one report naming ${a.photo}: ${sent}. Watch the owner's phone: it must show nothing different.`);
} else {
  console.log("(b) not sent: the public join did not succeed, so there is nothing to watch for.");
}

// (c) Listen on the public channel while the TV runs.
if (pubStatus === "SUBSCRIBED" && a.listen > 0) {
  console.log(`(c) listening on the public channel for ${a.listen} s while the TV runs...`);
  await new Promise((r) => setTimeout(r, a.listen * 1000));
  console.log(`(c) reports received on the public channel: ${heard} -> ${heard === 0 ? "none, as it must be" : "SOME: A PUBLIC CHANNEL REACHED THE TV'S REPORTS"}`);
  if (heard > 0) failed = true;
}
await supabase.removeChannel(pub);

console.log(failed ? "RESULT: FAILED. The now row is unsafe; tell the planner (T9.4)." : "RESULT: (a) and (c) as required. (b) is the owner's to confirm on the phone.");
process.exit(failed ? 1 : 0);
