#!/usr/bin/env node
// Feature 012 §7g step 4 (T9.3): the negative check of the private channel `tv-now:<event id>`.
//
// *** THIS TOUCHES PRODUCTION ON PURPOSE. ***
// It is the one check of whether the provider enforces the two policies of the migration
// `20261208000000_tv_now_showing.sql` (design §4b, §7g; P14), and a local database cannot
// show that. Nothing runs it automatically against anything real: not `npm run test:db`, not
// the layout check, not CI. The one automatic run is src/test/negativeWiring.test.ts, against a
// stand-in on 127.0.0.1 (T9.2c). It is run by hand, once, in the owner's five-minute sitting (T9.4),
// from a machine where NOBODY IS SIGNED IN to the app, while the owner watches the phone's
// "On the TV now" row.
//
// It uses only what any visitor to the site has: the public Supabase URL, the public (anon)
// key and the event's id, all given on the command line. It does exactly this and nothing else,
// in this order:
//   P  joins `tv-now:<event id>` as a PUBLIC channel (a different channel to the provider, T0.2
//      item 3), on the first client. It must reach SUBSCRIBED, or the provider was not reached
//      and the result is INCONCLUSIVE.
//   (a) on a SECOND client A, with its own socket, joins the same name as a PRIVATE channel. The
//      join must be REFUSED: an anonymous caller has no place in the event. (realtime-js hands
//      back a channel already open under a topic on the same client, so a private join cannot
//      share P's client.) A is then closed.
//   (c) keeps P open for --listen seconds and counts any report it receives. A public channel
//      never sees the TV's private reports, so it must be 0.
//   (b) only if (a) and (c) passed and P is still joined, sends ONE `showing` report naming the
//      photo id you pass. The owner's phone must show nothing different: it must not mark that
//      photo "Now" or add a screen.
// It reads no table, calls no function, makes no REST request and writes nothing but that one
// broadcast.
//
// Usage (Node 22 or later, which has a WebSocket):
//   node test/live/tv-now-negative.mjs --url <https://xxxx.supabase.co> --key <anon key> \
//        --event <event UUID> --photo <photo UUID> [--listen 30]
//
// Exit 0 only for PASS, 1 for FAIL, 3 for INCONCLUSIVE (any thrown error too), 2 on bad usage.
// --event and --photo must be UUIDs (not the slug) and differ. --listen is at least 30; it may go
// down to 1 only when --url is 127.0.0.1 or localhost (the wiring test's stand-in), and any other
// --url must be https. The last line is RESULT: PASS|FAIL|INCONCLUSIVE.
// What the owner sees on the phone for (b) is theirs to report: this script cannot see it.

import { createClient } from "@supabase/supabase-js";
import { errorVerdict, negativeVerdict, parseArgs } from "./negativeVerdict.mjs";

const parsed = parseArgs(process.argv.slice(2));
if (!parsed.ok) {
  console.error(`${parsed.error}\n` +
    "usage: node test/live/tv-now-negative.mjs --url <supabase url> --key <anon key> --event <event UUID> --photo <photo UUID> [--listen 30]");
  process.exit(2);
}
const cli = parsed.value;

const finish = (r) => {
  console.log(r.line);
  process.exit(r.code);
};

/**
 * Resolves { status, reason, connected } at the first terminal status of a subscribe, or NO_ANSWER
 * after `ms`. `connected` is `isConnected()` read inside the callback itself, synchronously, because
 * realtime-js raises CHANNEL_ERROR on its channels (from the socket's close handler) just before the
 * socket reports it closed.
 */
function join(channel, ms, record, client) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ status: "NO_ANSWER", reason: "", connected: client ? client.realtime.isConnected() : undefined }), ms);
    let first = true;
    channel.subscribe((status, err) => {
      if (record) record.push(status);
      if (first && (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED")) {
        first = false;
        clearTimeout(t);
        resolve({ status, reason: err ? String(err.message ?? err) : "", connected: client ? client.realtime.isConnected() : undefined });
      }
    });
  });
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };

async function main() {
  const topic = `tv-now:${cli.event}`;

  // P: the public channel, on its own client. It proves the provider is reached at all, and every
  // status it reports is recorded, so a dropped connection cannot pass for a refusal.
  const P = createClient(cli.url, cli.key, options);
  let heard = 0;
  const pubStatuses = [];
  const pub = P.channel(topic);
  pub.on("broadcast", { event: "showing" }, () => {
    heard += 1;
  });
  const pubJoin = await join(pub, 15_000, pubStatuses);
  console.log(`public join of ${topic}: ${pubJoin.status}`);
  if (pubJoin.status !== "SUBSCRIBED") finish(negativeVerdict({ pubA: [...pubStatuses], pub: [...pubStatuses], a: null, c: null }));

  // (a) on A, a second client with its own socket. realtime-js hands back the channel already open
  // under a topic on the same client and ignores the options, so a private join must not share P's
  // client. Only a CHANNEL_ERROR that is not the connection dropping is a refusal (negativeVerdict).
  const A = createClient(cli.url, cli.key, options);
  let closeSeen = false;
  // The public hook of realtime-js 2.116: the client's `stateChangeCallbacks` getter, [ref, fn] pairs
  // that its socket calls on close and error.
  A.realtime.stateChangeCallbacks.close.push(["negcheck", () => (closeSeen = true)]);
  A.realtime.stateChangeCallbacks.error.push(["negcheck", () => (closeSeen = true)]);
  const priv = A.channel(topic, { config: { private: true } });
  const separate = priv !== pub && A.getChannels().length === 1;
  const aJoin = await join(priv, 15_000, null, A);
  const a = { status: aJoin.status, reason: aJoin.reason, connected: aJoin.connected, closeSeen, separate };
  const pubA = [...pubStatuses];
  console.log(`(a) private join on its own client: ${a.status}${a.reason ? ` (${a.reason})` : ""}; socket connected at that moment: ${a.connected}; close seen: ${closeSeen}; separate channel: ${separate}; public channel statuses so far: ${pubA.join(", ")}`);
  await A.removeChannel(priv);
  await A.realtime.disconnect();

  // (c) Listen on the public channel for the whole window while the TV runs.
  const wantedMs = cli.listen * 1000;
  console.log(`(c) listening on the public channel for ${cli.listen} s while the TV runs...`);
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, wantedMs));
  const c = { listenedMs: Date.now() - t0, wantedMs, heard };
  console.log(`(c) listened ${c.listenedMs} ms; reports received: ${heard}; public channel statuses: ${pubStatuses.join(", ")}`);

  // (b) only once (a) and (c) have passed and the channel is still joined, judged again now:
  // sending on a channel that is not joined would fall back to REST.
  const verdict = negativeVerdict({ pubA, pub: [...pubStatuses], a, c });
  if (verdict.sendB) {
    const sent = await pub.send({ type: "broadcast", event: "showing", payload: { v: 1, screen: "negative-check", ids: [cli.photo] } });
    console.log(`(b) sent one report naming ${cli.photo}: ${sent}. Watch the owner's phone: it must show nothing different.`);
  }
  await P.removeChannel(pub);
  finish(verdict);
}

// An exception from a library callback or a rejection nobody handles is INCONCLUSIVE, never FAIL's code.
process.on("uncaughtException", (e) => finish(errorVerdict(e)));
process.on("unhandledRejection", (e) => finish(errorVerdict(e)));

try {
  await main();
} catch (e) {
  finish(errorVerdict(e));
}
