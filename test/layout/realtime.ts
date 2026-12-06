import type { WebSocketRoute } from "@playwright/test";

// The layout check's realtime fake (Feature 012 design §7b, tasks T1.1/T1.2).
//
// Wire format read from the installed library, @supabase/realtime-js 2.116.0
// (vsn 2.0.0), not from memory:
//   - lib/serializer.js: a frame is a JSON text array
//       [join_ref, ref, topic, event, payload]
//     except a client broadcast, which realtime-js sends as a binary
//     "user broadcast push": a 7-byte header [kind=3, joinRefLen, refLen,
//     topicLen, userEventLen, metadataLen, encoding (0 binary, 1 JSON)], then
//     joinRef, ref, topic, userEvent, metadata, then the payload.
//   - RealtimeChannel.subscribe(): the join payload is
//       { config: { broadcast, presence, postgres_changes: [{event, schema,
//         table, filter}], private }, access_token? }
//     and a reply of { status: "ok", response: { postgres_changes: [{id, ...the
//     same four fields}] } } makes the channel SUBSCRIBED once each client
//     binding is matched by index, event, schema, table and filter
//     (_updatePostgresBindings). A reply without `postgres_changes` is
//     SUBSCRIBED at once. status "error" is CHANNEL_ERROR.
//   - _updateFilterMessage/_updateFilterTransform: a Postgres Change arrives as
//     event "postgres_changes" with payload { ids: [binding ids], data: {
//     schema, table, commit_timestamp, type, columns, record, old_record,
//     errors } }; `columns` must be an array (convertChangeData reads it).
//   - A broadcast arrives as event "broadcast" with payload { type:
//     "broadcast", event, payload }, delivered to a binding whose event is "*"
//     or equal.
//   - The Phoenix socket heartbeats ("phoenix", "heartbeat") and expects an ok
//     reply with the same ref, or it reconnects. Every channel topic on the
//     wire is "realtime:" + the name the app gave it; this fake takes the
//     app's name and adds the prefix itself.
//
// SILENT BY DEFAULT: the socket is accepted and nothing is ever sent, as
// before this file existed, so no existing row changes. A test calls
// `answer()` before the page opens to switch the behaviour on.

export type Join = { topic: string; private: boolean; refused: boolean };
export type SentBroadcast = {
  topic: string;
  event: string;
  payload: unknown;
  /** Whether the channel the page sent it on was joined privately (null: not joined). */
  private: boolean | null;
};

type Frame = [string | null, string | null, string, string, Record<string, unknown>];
type Binding = { id: number; event: string; schema?: string; table?: string; filter?: string };
type Chan = { ws: WebSocketRoute; topic: string; joinRef: string | null; private: boolean; bindings: Binding[] };

const PREFIX = "realtime:";
const decoder = new TextDecoder();

function bytesOf(data: string | Buffer): Uint8Array {
  return typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

/** serializer.js, _encodeUserBroadcastPush, read back. */
function decodeUserBroadcastPush(bytes: Uint8Array): { joinRef: string; ref: string; topic: string; event: string; payload: unknown } | null {
  if (bytes.length < 7 || bytes[0] !== 3) return null;
  const [joinRefLen, refLen, topicLen, eventLen, metaLen, encoding] = [bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6]];
  let o = 7;
  const take = (n: number) => {
    const s = bytes.slice(o, o + n);
    o += n;
    return s;
  };
  const joinRef = decoder.decode(take(joinRefLen));
  const ref = decoder.decode(take(refLen));
  const topic = decoder.decode(take(topicLen));
  const event = decoder.decode(take(eventLen));
  take(metaLen);
  const body = bytes.slice(o);
  const payload = encoding === 1 ? JSON.parse(decoder.decode(body)) : body;
  return { joinRef, ref, topic, event, payload };
}

export class RealtimeFake {
  /** Every join the page made, in order (a rejoin after a refusal is a new entry). */
  joins: Join[] = [];
  /** Every broadcast the page sent over the socket, decoded. */
  sent: SentBroadcast[] = [];

  private on = false;
  private refused = new Set<string>();
  private channels: Chan[] = [];
  private nextBindingId = 1;

  /** Switches the fake on. Call before the page opens. */
  answer(): void {
    this.on = true;
  }

  /** Answers every join of this channel (the app's name for it) with an error. */
  refuse(topic: string): void {
    this.refused.add(topic);
  }

  /** Called by Net for each realtime socket the page opens. */
  attach(ws: WebSocketRoute): void {
    if (!this.on) return; // silent
    ws.onMessage((data) => this.receive(ws, data));
    ws.onClose(() => {
      this.channels = this.channels.filter((c) => c.ws !== ws);
    });
  }

  /** Sends a `photos` change (or, with `table`, an `events` change) to every joined channel whose bindings match. */
  pushChange(type: "INSERT" | "UPDATE" | "DELETE", record: Record<string, unknown>, old?: Record<string, unknown>, table: "photos" | "events" = "photos"): void {
    const shown = type === "DELETE" ? (old ?? record) : record;
    for (const c of this.channels) {
      const ids = c.bindings.filter((b) => this.matches(b, type, shown, table)).map((b) => b.id);
      if (ids.length === 0) continue;
      const data: Record<string, unknown> = {
        schema: "public",
        table,
        commit_timestamp: "2026-12-03T12:00:00.000Z",
        type,
        columns: [],
        errors: null,
      };
      if (type !== "DELETE") data.record = record;
      if (type !== "INSERT") data.old_record = old ?? { id: shown.id };
      this.send(c.ws, [null, null, PREFIX + c.topic, "postgres_changes", { ids, data }]);
    }
  }

  /** Delivers a broadcast to every channel the page has joined under this name. */
  pushBroadcast(topic: string, event: string, payload: unknown): void {
    for (const c of this.channels) {
      if (c.topic !== topic) continue;
      this.send(c.ws, [null, null, PREFIX + topic, "broadcast", { type: "broadcast", event, payload }]);
    }
  }

  private matches(b: Binding, type: string, row: Record<string, unknown>, table: string): boolean {
    if (b.schema && b.schema !== "public") return false;
    if (b.table && b.table !== table) return false;
    if (b.event !== "*" && b.event !== type) return false;
    if (b.filter) {
      const m = b.filter.match(/^([a-z_]+)=eq\.(.*)$/);
      if (!m) throw new Error(`realtime fake: unsupported filter ${b.filter}`);
      if (String(row[m[1]]) !== m[2]) return false;
    }
    return true;
  }

  private send(ws: WebSocketRoute, frame: Frame): void {
    ws.send(JSON.stringify(frame));
  }

  private reply(ws: WebSocketRoute, f: Frame, status: "ok" | "error", response: Record<string, unknown>): void {
    this.send(ws, [f[0], f[1], f[2], "phx_reply", { status, response }]);
  }

  private receive(ws: WebSocketRoute, data: string | Buffer): void {
    if (typeof data !== "string") {
      const b = decodeUserBroadcastPush(bytesOf(data));
      if (!b) return;
      const name = b.topic.replace(PREFIX, "");
      const chan = this.channels.find((c) => c.ws === ws && c.topic === name);
      this.sent.push({ topic: name, event: b.event, payload: b.payload, private: chan ? chan.private : null });
      return;
    }
    const f = JSON.parse(data) as Frame;
    const [joinRef, , topic, event, payload] = f;
    if (event === "heartbeat") return this.reply(ws, f, "ok", {});
    if (event === "phx_leave") {
      this.channels = this.channels.filter((c) => !(c.ws === ws && c.topic === topic.replace(PREFIX, "")));
      return this.reply(ws, f, "ok", {});
    }
    if (event === "phx_join") {
      const name = topic.replace(PREFIX, "");
      const config = (payload.config ?? {}) as { private?: boolean; postgres_changes?: Omit<Binding, "id">[] };
      const isPrivate = config.private === true;
      const refused = this.refused.has(name);
      this.joins.push({ topic: name, private: isPrivate, refused });
      if (refused) return this.reply(ws, f, "error", { reason: "fixture: join refused" });
      const bindings = (config.postgres_changes ?? []).map((b) => ({ ...b, id: this.nextBindingId++ }));
      this.channels = this.channels.filter((c) => !(c.ws === ws && c.topic === name));
      this.channels.push({ ws, topic: name, joinRef, private: isPrivate, bindings });
      // Echo each requested binding with an id, as the server does; with none
      // requested, no `postgres_changes` key (SUBSCRIBED at once).
      return this.reply(ws, f, "ok", bindings.length > 0 ? { postgres_changes: bindings } : {});
    }
    // Anything else (access_token, presence, ...) is not answered.
  }
}
