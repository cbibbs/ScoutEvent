import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import type { Duplex } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Feature 012 T9.2c item 4: the wiring test the pure verdict cases could not be. It runs the REAL
// script (test/live/tv-now-negative.mjs) as a child process against a minimal Realtime stand-in
// on 127.0.0.1: a WebSocket on node:http, no dependency. Nothing here leaves the machine. The
// script never runs against anything else automatically.
//
// The stand-in records each join's topic, `private` flag and socket, every broadcast, and every
// HTTP request (a REST broadcast would show).

const EVENT = "00000000-0000-4000-8000-0000000000e1";
const PHOTO = "00000000-0000-4000-8000-0000000000f1";
const TOPIC = `tv-now:${EVENT}`;
const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

type Behaviour = {
  /** The private join is admitted instead of refused. */
  admitPrivate?: boolean;
  /** The public join is refused. */
  refusePublic?: boolean;
  /** Push a `showing` broadcast on the public channel this long after the private join. */
  pushAfterPrivateMs?: number;
  /** Destroy the private join's socket on receipt, with no reply. */
  closePrivateSocket?: boolean;
  /** Destroy the public socket this long after the private join was answered. */
  closePublicAfterPrivateMs?: number;
  /** Send a text frame that is not JSON on the public socket, this long after the private join. */
  junkOnPublicAfterPrivateMs?: number;
};

type Standin = {
  url: string;
  joins: { topic: string; private: boolean; socket: number }[];
  broadcasts: { socket: number; event: string }[];
  requests: { method: string; url: string }[];
  close: () => Promise<void>;
};

function textFrame(text: string): Buffer {
  const b = Buffer.from(text);
  const head = b.length < 126 ? Buffer.from([0x81, b.length]) : Buffer.from([0x81, 126, b.length >> 8, b.length & 255]);
  return Buffer.concat([head, b]);
}

async function standin(behaviour: Behaviour): Promise<Standin> {
  const st: Standin = { url: "", joins: [], broadcasts: [], requests: [], close: async () => {} };
  const sockets: Duplex[] = [];
  const server = http.createServer((req, res) => {
    st.requests.push({ method: req.method ?? "", url: req.url ?? "" });
    res.statusCode = 404;
    res.end();
  });
  let publicSocket: Duplex | null = null;
  server.on("upgrade", (req, sock: Duplex) => {
    const id = sockets.push(sock);
    const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + GUID).digest("base64");
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const reply = (f: unknown[], status: "ok" | "error", response: object = {}) =>
      sock.write(textFrame(JSON.stringify([f[0], f[1], f[2], "phx_reply", { status, response }])));
    let buf = Buffer.alloc(0);
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 2) {
        const op = buf[0] & 15;
        let len = buf[1] & 127;
        let off = 2;
        if (len === 126) {
          len = buf.readUInt16BE(2);
          off = 4;
        } else if (len === 127) {
          len = Number(buf.readBigUInt64BE(2));
          off = 10;
        }
        if (buf.length < off + 4 + len) return;
        const mask = buf.subarray(off, off + 4);
        const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
        for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
        buf = buf.subarray(off + 4 + len);
        if (op === 8) {
          sock.end();
          return;
        }
        if (op === 2) {
          // realtime-js's user broadcast push: [3, joinRefLen, refLen, topicLen, eventLen, metaLen, encoding, ...]
          if (data[0] === 3) {
            const [jl, rl, tl, el] = [data[1], data[2], data[3], data[4]];
            const event = data.subarray(7 + jl + rl + tl, 7 + jl + rl + tl + el).toString();
            st.broadcasts.push({ socket: id, event });
          }
          continue;
        }
        if (op !== 1) continue;
        const f = JSON.parse(data.toString()) as [string | null, string | null, string, string, { config?: { private?: boolean } }];
        const [, , topic, event, payload] = f;
        if (event === "phx_join") {
          const priv = payload?.config?.private === true;
          st.joins.push({ topic: topic.replace("realtime:", ""), private: priv, socket: id });
          if (priv) {
            if (behaviour.closePrivateSocket) {
              sock.destroy();
              return;
            }
            if (behaviour.admitPrivate) reply(f, "ok");
            else reply(f, "error", { reason: "stand-in: private joins refused" });
            if (behaviour.pushAfterPrivateMs !== undefined) {
              setTimeout(() => {
                publicSocket?.write(
                  textFrame(JSON.stringify([null, null, `realtime:${TOPIC}`, "broadcast", { type: "broadcast", event: "showing", payload: { v: 1 } }])),
                );
              }, behaviour.pushAfterPrivateMs);
            }
            if (behaviour.junkOnPublicAfterPrivateMs !== undefined) {
              setTimeout(() => publicSocket?.write(textFrame("this is not json")), behaviour.junkOnPublicAfterPrivateMs);
            }
            if (behaviour.closePublicAfterPrivateMs !== undefined) {
              setTimeout(() => publicSocket?.destroy(), behaviour.closePublicAfterPrivateMs);
            }
          } else if (behaviour.refusePublic) {
            reply(f, "error", { reason: "stand-in: public join refused" });
          } else {
            publicSocket = sock;
            reply(f, "ok");
          }
        } else if (event === "phx_leave" || event === "heartbeat" || event === "access_token") {
          reply(f, "ok");
        }
      }
    });
    sock.on("error", () => {});
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address() as { port: number };
  st.url = `http://127.0.0.1:${addr.port}`;
  st.close = () =>
    new Promise<void>((r) => {
      for (const s of sockets) s.destroy();
      server.close(() => r());
    });
  return st;
}

function runScript(url: string): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["test/live/tv-now-negative.mjs", "--url", url, "--key", "local-key", "--event", EVENT, "--photo", PHOTO, "--listen", "1"],
      { cwd: process.cwd() },
    );
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const t = setTimeout(() => child.kill("SIGKILL"), 25_000);
    child.on("close", (code) => {
      clearTimeout(t);
      resolve({ code, out });
    });
  });
}

let s: Standin | null = null;
beforeEach(() => {
  s = null;
});
afterEach(async () => {
  await s?.close();
});
async function run(b: Behaviour) {
  s = await standin(b);
  const r = await runScript(s.url);
  return { ...r, st: s };
}
const lastLine = (out: string) => out.trim().split("\n").at(-1) ?? "";
const restBroadcasts = (st: Standin) => st.requests.filter((r) => /broadcast/.test(r.url));

describe("tv-now-negative.mjs against a loopback stand-in (T9.2c)", () => {
  it("1. private refused, public admitted, nothing broadcast: PASS, on two sockets, (b) over the WebSocket only", async () => {
    const { code, out, st } = await run({});
    expect(lastLine(out)).toBe("RESULT: PASS (a) (c); now check (b) on the phone");
    expect(code).toBe(0);
    const priv = st.joins.filter((j) => j.private);
    const pub = st.joins.filter((j) => !j.private);
    expect(priv).toHaveLength(1);
    expect(pub).toHaveLength(1);
    expect(priv[0].socket).not.toBe(pub[0].socket);
    expect(priv[0].topic).toBe(TOPIC);
    expect(pub[0].topic).toBe(TOPIC);
    expect(st.broadcasts).toEqual([{ socket: pub[0].socket, event: "showing" }]);
    expect(restBroadcasts(st)).toEqual([]);
  }, 30_000);

  it("2. the private join admitted: FAIL, exit 1, (b) not sent", async () => {
    const { code, out, st } = await run({ admitPrivate: true });
    expect(lastLine(out)).toMatch(/^RESULT: FAIL /);
    expect(code).toBe(1);
    expect(st.broadcasts).toEqual([]);
    expect(restBroadcasts(st)).toEqual([]);
  }, 30_000);

  it("3. a broadcast on the public channel during (c): FAIL, (b) not sent", async () => {
    const { code, out, st } = await run({ pushAfterPrivateMs: 300 });
    expect(lastLine(out)).toMatch(/^RESULT: FAIL /);
    expect(code).toBe(1);
    expect(st.broadcasts).toEqual([]);
  }, 30_000);

  it("4. the private join's socket closed while the join is pending: INCONCLUSIVE, exit 3, (b) not sent", async () => {
    const { code, out, st } = await run({ closePrivateSocket: true });
    expect(lastLine(out)).toMatch(/^RESULT: INCONCLUSIVE /);
    expect(code).toBe(3);
    expect(st.broadcasts).toEqual([]);
    expect(restBroadcasts(st)).toEqual([]);
  }, 30_000);

  it("5. the public join refused: INCONCLUSIVE, and no private join was made", async () => {
    const { code, out, st } = await run({ refusePublic: true });
    expect(lastLine(out)).toMatch(/^RESULT: INCONCLUSIVE /);
    expect(code).toBe(3);
    expect(st.joins.filter((j) => j.private)).toEqual([]);
    expect(st.broadcasts).toEqual([]);
  }, 30_000);

  it("6. the public socket closed during (c): INCONCLUSIVE, (b) not sent, no REST broadcast", async () => {
    const { code, out, st } = await run({ closePublicAfterPrivateMs: 400 });
    expect(lastLine(out)).toMatch(/^RESULT: INCONCLUSIVE /);
    expect(code).toBe(3);
    expect(st.broadcasts).toEqual([]);
    expect(restBroadcasts(st)).toEqual([]);
  }, 30_000);

  it("7. a frame that is not JSON on the public socket: INCONCLUSIVE (error: ...), exit 3, (b) not sent", async () => {
    const { code, out, st } = await run({ junkOnPublicAfterPrivateMs: 300 });
    expect(lastLine(out)).toMatch(/^RESULT: INCONCLUSIVE \(error: /);
    expect(code).toBe(3);
    expect(st.broadcasts).toEqual([]);
    expect(restBroadcasts(st)).toEqual([]);
  }, 30_000);
});
