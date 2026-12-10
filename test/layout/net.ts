import { test as base, expect, type Page, type Route } from "@playwright/test";
import { ilikeToRegExp, parseOr } from "../../src/test/modelSupabase";
import {
  SHAPE_SIZE,
  type ImageShape,
} from "../../src/test/layoutFixtures";
import type { Photo } from "../../src/lib/supabase/types";
import { RealtimeFake } from "./realtime";
import { ApproverFake } from "./approver";

// The layout check's network (Feature 010 design §7a, §7b).
//
// Lock 3: every request from the browser goes through the guard below. The
// fixture server and the `.invalid` fixture Supabase host are the only hosts
// it lets through; anything else is aborted and fails the test. Requests to
// the fixture Supabase host are answered here, never sent anywhere; one the
// fake does not recognise is answered 501 and also fails the test.

export const FIXTURE_SUPABASE_HOST = "supabase.fixture.invalid";

type Row = Record<string, unknown> & { id: string };

export type Scenario = {
  db: Photo[];
  event?: Record<string, unknown>;
  /** Other events the database holds: an `events` update must touch only the one it names. */
  otherEvents?: Record<string, unknown>[];
  failPhotoReads?: boolean;
  /**
   * The `photo_originals` rows the database holds (Feature 013 §7h): the reservations
   * `deletePhotos` reads. Default none.
   */
  originals?: { photo_id: string; original_path: string }[];
};

export type RecordedRequest = {
  method: string;
  path: string;
  query: string;
  body: unknown;
  /** The `Prefer` header, "" when there was none (Feature 013 §9c: a counted update). */
  prefer: string;
};

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "GET,HEAD,POST,PATCH,DELETE,OPTIONS",
  "access-control-expose-headers": "Content-Range",
};

const RESERVED = new Set(["select", "order", "limit", "offset", "or"]);

function cmp(a: unknown, b: unknown): number {
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

/** Evaluates a PostgREST query string against rows. Throws on anything unsupported. */
export function evaluate(
  rows: Row[],
  params: URLSearchParams,
): { matched: Row[]; page: Row[] } {
  const preds: ((r: Row) => boolean)[] = [];
  for (const [key, val] of params.entries()) {
    if (key === "or") {
      preds.push(parseOr(val.replace(/^\(/, "").replace(/\)$/, "")));
    } else if (!RESERVED.has(key)) {
      const dot = val.indexOf(".");
      const op = val.slice(0, dot);
      const arg = val.slice(dot + 1);
      const coerce = (v: unknown) => (typeof v === "boolean" ? String(v) : v);
      if (op === "eq") preds.push((r) => coerce(r[key]) === arg);
      else if (op === "gt") preds.push((r) => cmp(r[key], arg) > 0);
      else if (op === "gte") preds.push((r) => cmp(r[key], arg) >= 0);
      else if (op === "lt") preds.push((r) => cmp(r[key], arg) < 0);
      else if (op === "ilike") {
        // As Postgres reads it (backslash escapes; PostgREST reads `*` as `%`).
        const re = ilikeToRegExp(arg);
        preds.push((r) => typeof r[key] === "string" && re.test(r[key] as string));
      }
      else if (op === "neq") preds.push((r) => coerce(r[key]) !== arg);
      else if (op === "in") {
        const set = arg.replace(/^\(/, "").replace(/\)$/, "").split(",");
        preds.push((r) => set.includes(String(r[key])));
      } else throw new Error(`unsupported filter ${key}=${val}`);
    }
  }
  const matched = rows.filter((r) => preds.every((p) => p(r)));
  const order = params.get("order");
  let sorted = [...matched];
  if (order) {
    const keys = order.split(",").map((o) => {
      const [col, dir] = o.split(".");
      return { col, asc: dir !== "desc" };
    });
    sorted.sort((a, b) => {
      for (const k of keys) {
        const c = cmp(a[k.col], b[k.col]);
        if (c !== 0) return k.asc ? c : -c;
      }
      return 0;
    });
  }
  const offset = Number(params.get("offset") ?? 0);
  const limit = params.get("limit");
  sorted = sorted.slice(offset, limit === null ? undefined : offset + Number(limit));
  return { matched, page: sorted };
}

function svg(shape: ImageShape, label: string): string {
  const { w, h } = SHAPE_SIZE[shape];
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="${w}" height="${h}" fill="#cfe3d4"/>` +
    `<rect x="${w * 0.05}" y="${h * 0.05}" width="${w * 0.9}" height="${h * 0.9}" fill="none" stroke="#2f5d46" stroke-width="12"/>` +
    `<path d="M0 0 L${w} ${h} M${w} 0 L0 ${h}" stroke="#7aa88a" stroke-width="8"/>` +
    `<text x="${w / 2}" y="${h / 2}" font-size="${Math.min(w, h) / 8}" text-anchor="middle" fill="#2f5d46">${label}</text>` +
    `</svg>`
  );
}

/** PostgREST's default "Max rows": the most rows one request returns (Feature 014 design §1b, §10b). */
export const MAX_ROWS = 1000;

/** The columns a plain `select=a,b` names, or null for `*` or anything richer. */
function selectedColumns(params: URLSearchParams): string[] | null {
  const sel = params.get("select");
  if (!sel || sel === "*" || !/^[a-z_]+(,[a-z_]+)*$/.test(sel)) return null;
  return sel.split(",");
}

export class Net {
  /** The provider's row cap on every `photos` read; the count is not affected (Feature 014 §10b). */
  maxRows = MAX_ROWS;
  violations: string[] = [];
  /** Violations a test has said it expects (the guard's own tests). */
  expected: string[] = [];
  requests: RecordedRequest[] = [];
  /**
   * Every image request, in the order it arrived, recorded before any hold
   * (Feature 015 §6b). Kept apart from `requests`, which holds API calls only.
   */
  imageRequests: { path: string; at: number }[] = [];
  /** The realtime fake: silent until a test calls `realtime.answer()` (Feature 012 §7b). */
  realtime = new RealtimeFake();
  /** The anonymous sign-in and reviewer-link endpoints (Feature 009 Phases 3-5). */
  approver = new ApproverFake();
  scenario: Scenario = { db: [] };
  /** Held images: each gate holds the requests whose path matches (every one when it has no pattern). */
  private imageGates = new Set<{ path: RegExp | null; open: Promise<void> }>();
  private scriptGate: Promise<void> | null = null;
  private readGate: Promise<void> | null = null;
  private listGates = new Set<{ query: RegExp | null; open: Promise<void> }>();
  private countGate: Promise<void> | null = null;
  private hangReads = 0;
  private failListsOn = false;
  private failImagePaths: (RegExp | null)[] = [];
  private failRowsOn = false;
  private eventGate: Promise<void> | null = null;
  /** Makes the next `events` updates fail with a 500. */
  failEventUpdate = false;
  /** Makes `photos` updates fail with a 500 (Feature 013 §9c: "the error case keeps the selection"). */
  private failPhotoWritesOn = false;
  /** Armed by holdPhotoDeletes; the next photos DELETE takes it (§7h). */
  private deleteArm: { open: Promise<void> } | null = null;
  private failStorageRemoveOn = false;
  /** Storage objects `remove` has deleted, as "bucket:name". */
  private removedObjects = new Set<string>();
  private localHost: string;

  constructor(baseURL: string) {
    this.localHost = new URL(baseURL).host;
  }

  /** Paths of the image requests made so far, ending in e.g. `landscape-1.svg`. */
  imagesAsked(): string[] {
    return this.imageRequests.map((r) => r.path.replace(/^.*\//, ""));
  }

  patches(): RecordedRequest[] {
    return this.requests.filter((r) => r.method === "PATCH");
  }

  /**
   * Images are held (not answered) until the returned function is called. With a
   * pattern, only the images whose path matches it are held (Feature 013 §9b);
   * several holds can be in force at once.
   */
  holdImages(path?: RegExp): () => void {
    let release!: () => void;
    const gate = {
      path: path ?? null,
      open: new Promise<void>((res) => (release = res)),
    };
    this.imageGates.add(gate);
    return () => {
      release();
      this.imageGates.delete(gate);
    };
  }

  /** Reads of `photos` are held (not answered) until the returned function is called. */
  holdPhotoReads(): () => void {
    let release!: () => void;
    this.readGate = new Promise<void>((res) => (release = res));
    return () => {
      release();
      this.readGate = null;
    };
  }

  /**
   * Like holdPhotoReads, but only for reads that page through photos (they
   * carry `limit=`): the review queue's next page and the phone's "On the TV"
   * refresh. Counts and single-row read-backs go through. With a pattern, only the
   * reads whose query string matches it are held (Feature 011 T4.7).
   */
  holdListReads(query?: RegExp): () => void {
    let release!: () => void;
    const gate = {
      query: query ?? null,
      open: new Promise<void>((res) => (release = res)),
    };
    this.listGates.add(gate);
    return () => {
      release();
      this.listGates.delete(gate);
    };
  }

  /**
   * Count reads of `photos` (the HEAD requests of the section counts) are held
   * until the returned function is called. List reads go through, so a test can
   * let a page load and keep the count it triggers from arriving (Feature 012
   * T3.3, the empty grid's "Checking what's waiting…").
   */
  holdCountReads(): () => void {
    let release!: () => void;
    this.countGate = new Promise<void>((res) => (release = res));
    return () => {
      release();
      this.countGate = null;
    };
  }

  /** The next `count` reads of `photos` are never answered (a connection dropped silently); later ones are. */
  hangNextPhotoReads(count = 1): void {
    this.hangReads = count;
  }

  /** Answers list reads (see holdListReads) with a server error, after any hold. */
  failListReads(on = true): void {
    this.failListsOn = on;
  }

  /** Reads of the `events` row are held (not answered) until the returned function is called. */
  holdEventReads(): () => void {
    let release!: () => void;
    this.eventGate = new Promise<void>((res) => (release = res));
    return () => {
      release();
      this.eventGate = null;
    };
  }

  /** Answers reads of photos by id (`id=in.(...)`, the slideshow's details for new photos) with a server error. */
  failRowsByIdReads(on = true): void {
    this.failRowsOn = on;
  }

  /**
   * Answers image requests with 404, so the page sees an error event: every one,
   * or only those whose path matches `path`. `failImages(false)` ends them all.
   */
  failImages(on = true, path?: RegExp): void {
    if (!on) this.failImagePaths = [];
    else this.failImagePaths.push(path ?? null);
  }

  /** Answers every `photos` update with a server error, changing nothing. */
  failPhotoWrites(on = true): void {
    this.failPhotoWritesOn = on;
  }

  /**
   * The next `photos` DELETE by ids is held until the returned function is called, and
   * only that one: later ones go through, and it can be armed again (Feature 013 §7h).
   */
  holdPhotoDeletes(): () => void {
    let release!: () => void;
    const gate = { open: new Promise<void>((res) => (release = res)) };
    this.deleteArm = gate;
    return () => {
      release();
      if (this.deleteArm === gate) this.deleteArm = null;
    };
  }

  /** Answers every Storage `remove` (either bucket) with a 500, removing nothing; `false` ends it. */
  failStorageRemove(on = true): void {
    this.failStorageRemoveOn = on;
  }

  /** The page's script bundles are held until released: the page cannot hydrate. */
  holdScripts(): () => void {
    let release!: () => void;
    this.scriptGate = new Promise<void>((res) => (release = res));
    return () => {
      release();
      this.scriptGate = null;
    };
  }

  /** Marks violations recorded so far as expected, and returns them. */
  expectViolations(): string[] {
    const v = this.violations;
    this.expected.push(...v);
    this.violations = [];
    return v;
  }

  async install(page: Page): Promise<void> {
    // Silent realtime: the socket is accepted and nothing is ever sent.
    await page.routeWebSocket(/.*/, (ws) => {
      const u = new URL(ws.url());
      if (u.host === FIXTURE_SUPABASE_HOST && u.pathname.startsWith("/realtime/v1/websocket")) {
        this.realtime.attach(ws); // accepted; silent unless a test called answer()
        return;
      }
      this.violations.push(`websocket to ${ws.url()}`);
      void ws.close();
    });
    await page.route("**/*", (route) => this.handle(route));
  }

  private violate(route: Route, why: string, status?: number): Promise<void> {
    const r = route.request();
    this.violations.push(`${why}: ${r.method()} ${r.url()}`);
    return status
      ? route.fulfill({ status, headers: CORS, body: `fixture network fake: ${why}` })
      : route.abort("blockedbyclient");
  }

  private async handle(route: Route): Promise<void> {
    const req = route.request();
    const url = new URL(req.url());
    if (url.host === this.localHost) {
      if (this.scriptGate && url.pathname.endsWith(".js")) await this.scriptGate;
      return route.continue();
    }
    if (url.host !== FIXTURE_SUPABASE_HOST) {
      return this.violate(route, "request to a host other than the fixture server", undefined);
    }
    try {
      return await this.fake(route, url);
    } catch (e) {
      return this.violate(route, `fake could not evaluate (${(e as Error).message})`, 501);
    }
  }

  private async fake(route: Route, url: URL): Promise<void> {
    const req = route.request();
    const method = req.method();
    const path = url.pathname;
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });

    const imageMatch = path.match(/^\/storage\/v1\/object\/public\/photos\/.*\/(portrait|landscape|wide)-(\d+)\.svg$/);
    if (imageMatch && method === "GET") {
      this.imageRequests.push({ path, at: Date.now() });
      for (const gate of [...this.imageGates]) {
        if (!gate.path || gate.path.test(path)) await gate.open;
      }
      if (this.failImagePaths.some((p) => !p || p.test(path))) {
        return route.fulfill({ status: 404, headers: CORS, body: "no" });
      }
      return route.fulfill({
        status: 200,
        headers: { ...CORS, "content-type": "image/svg+xml", "cache-control": "no-store" },
        body: svg(imageMatch[1] as ImageShape, `${imageMatch[1]} ${imageMatch[2]}`),
      });
    }

    const body = req.postData() ? JSON.parse(req.postData()!) : null;
    this.requests.push({ method, path, query: url.search, body, prefer: req.headers()["prefer"] ?? "" });

    if (path === "/rest/v1/photos") {
      if (this.scenario.failPhotoReads && method !== "PATCH") {
        return route.fulfill({ status: 500, headers: CORS, json: { message: "fixture: read failed" } });
      }
      const prefer = req.headers()["prefer"] ?? "";
      if (method === "GET" || method === "HEAD") {
        if (this.hangReads > 0 && method === "GET") {
          this.hangReads--;
          return new Promise<void>(() => {});
        }
        if (this.readGate) await this.readGate;
        if (this.failRowsOn && (url.searchParams.get("id") ?? "").startsWith("in.")) {
          return route.fulfill({ status: 500, headers: CORS, json: { message: "fixture: rows read failed" } });
        }
        if (method === "HEAD" && this.countGate) await this.countGate;
        if (url.searchParams.has("limit")) {
          for (const gate of [...this.listGates]) {
            if (!gate.query || gate.query.test(url.search)) await gate.open;
          }
          if (this.failListsOn) {
            return route.fulfill({ status: 500, headers: CORS, json: { message: "fixture: list read failed" } });
          }
        }
        const found = evaluate(this.scenario.db as unknown as Row[], url.searchParams);
        const { matched } = found;
        // The service returns at most `maxRows` rows to one request, silently, and still
        // counts every match. Columns not selected are not sent.
        const cols = selectedColumns(url.searchParams);
        const page = found.page
          .slice(0, this.maxRows)
          .map((r) => (cols ? Object.fromEntries(cols.map((c) => [c, r[c]])) : r));
        const headers: Record<string, string> = { ...CORS };
        if (prefer.includes("count=exact")) {
          const offset = Number(url.searchParams.get("offset") ?? 0);
          headers["content-range"] =
            page.length === 0 ? `*/${matched.length}` : `${offset}-${offset + page.length - 1}/${matched.length}`;
        }
        if (method === "HEAD") return route.fulfill({ status: 200, headers });
        return route.fulfill({ status: 200, headers, json: page });
      }
      if (method === "DELETE") {
        // The delete lock (Feature 013 §7h), the event lock's other half: a photos
        // DELETE must name its ids. With none, a real request would delete every
        // photo the policies allow, in both of the owner's events.
        if (!(url.searchParams.get("id") ?? "").startsWith("in.")) {
          return route.fulfill({
            status: 400,
            headers: CORS,
            json: { message: "fixture: photos delete without an id=in. filter" },
          });
        }
        const gate = this.deleteArm;
        this.deleteArm = null; // one-shot: later deletes go through
        if (gate) await gate.open;
        const { matched } = evaluate(this.scenario.db as unknown as Row[], url.searchParams);
        const gone = new Set(matched.map((r) => r.id));
        // In place: a test may hold a reference to the scenario's array.
        for (let i = this.scenario.db.length - 1; i >= 0; i--) {
          if (gone.has(this.scenario.db[i].id)) this.scenario.db.splice(i, 1);
        }
        const cols = selectedColumns(url.searchParams);
        const out = matched.map((r) => (cols ? Object.fromEntries(cols.map((c) => [c, r[c]])) : r));
        const wants = (req.headers()["prefer"] ?? "").includes("return=representation");
        return wants
          ? route.fulfill({ status: 200, headers: CORS, json: out })
          : route.fulfill({ status: 204, headers: CORS });
      }
      if (method === "PATCH") {
        if (this.failPhotoWritesOn) {
          return route.fulfill({ status: 500, headers: CORS, json: { message: "fixture: photos update failed" } });
        }
        // The event lock (Feature 013 §9b): a photos update must name an id or its
        // event, as every real one does. With neither, a real request would change
        // every photo the policies allow, in both of the owner's events.
        if (!url.searchParams.has("id") && !(url.searchParams.get("event_id") ?? "").startsWith("eq.")) {
          return route.fulfill({
            status: 400,
            headers: CORS,
            json: { message: "fixture: photos update with neither an id nor an event_id filter" },
          });
        }
        // The expected-status precondition is one of the query's filters, so
        // "refused" is simply "no row matches": zero rows, as PostgREST does.
        const { matched } = evaluate(this.scenario.db as unknown as Row[], url.searchParams);
        for (const r of matched) Object.assign(r, body);
        const wants = prefer.includes("return=representation");
        // `Prefer: count=exact` is answered with the number of rows changed, as a
        // `Content-Range` of `*/N` (Feature 013 §9b).
        const headers: Record<string, string> = { ...CORS };
        if (prefer.includes("count=exact")) headers["content-range"] = `*/${matched.length}`;
        return wants
          ? route.fulfill({ status: 200, headers, json: matched })
          : route.fulfill({ status: 204, headers });
      }
    }

    // Feature 013 §7h: the reservations `deletePhotos` reads, Storage's remove, and the sweep.
    if (path === "/rest/v1/photo_originals" && method === "GET") {
      const { page } = evaluate((this.scenario.originals ?? []) as unknown as Row[], url.searchParams);
      return route.fulfill({ status: 200, headers: CORS, json: page });
    }
    const removeMatch = path.match(/^\/storage\/v1\/object\/(photos|originals)$/);
    if (removeMatch && method === "DELETE") {
      if (this.failStorageRemoveOn) {
        return route.fulfill({
          status: 500,
          headers: CORS,
          json: { message: "fixture: storage remove failed", statusCode: "500", error: "Internal" },
        });
      }
      const bucket = removeMatch[1];
      const reserved = new Set((this.scenario.originals ?? []).map((o) => o.original_path));
      // As Storage does: it reports each name that was there, and nothing for one that was not.
      const present = ((body as { prefixes?: string[] } | null)?.prefixes ?? []).filter(
        (n) => !this.removedObjects.has(`${bucket}:${n}`) && (bucket === "photos" || reserved.has(n)),
      );
      for (const n of present) this.removedObjects.add(`${bucket}:${n}`);
      return route.fulfill({ status: 200, headers: CORS, json: present.map((name) => ({ name })) });
    }
    if (path === "/rest/v1/rpc/orphan_originals" && method === "POST") {
      return route.fulfill({ status: 200, headers: CORS, json: [] });
    }

    if (path === "/rest/v1/events" && method === "GET" && this.scenario.event) {
      if (this.eventGate) await this.eventGate;
      const { page } = evaluate([this.scenario.event as Row], url.searchParams);
      const accept = req.headers()["accept"] ?? "";
      if (accept.includes("vnd.pgrst.object")) {
        return route.fulfill({ status: 200, headers: CORS, json: page[0] ?? null });
      }
      return route.fulfill({ status: 200, headers: CORS, json: page });
    }

    if (path === "/rest/v1/events" && method === "PATCH" && this.scenario.event) {
      // The organizer's Settings save: the fake applies it to the one event.
      if (this.failEventUpdate) {
        return route.fulfill({ status: 500, headers: CORS, json: { message: "fixture: update failed" } });
      }
      // Like the photos update, it must name its row: no `id` filter is a
      // 400 (a real update with no filter would touch every event), and an id
      // that is not the event's updates nothing.
      if (!url.searchParams.has("id")) {
        return route.fulfill({
          status: 400,
          headers: CORS,
          json: { message: "fixture: events update without an id filter" },
        });
      }
      const events = [this.scenario.event, ...(this.scenario.otherEvents ?? [])] as Row[];
      const { matched } = evaluate(events, url.searchParams);
      for (const r of matched) Object.assign(r, body);
      return route.fulfill({ status: 204, headers: CORS });
    }

    // Feature 009: anonymous sign-in, the claim, and the reviewer-link tables.
    if (
      await this.approver.answer(route, method, path, url.searchParams, body, CORS)
    ) {
      return;
    }

    // The slideshow's refresh asks for the event's photo count (Feature 011 §9b):
    // rows of every status in the event, as the real security-definer function counts.
    if (path === "/rest/v1/rpc/event_photo_count" && method === "POST") {
      const eventId = (body as { p_event_id?: string } | null)?.p_event_id;
      const count = this.scenario.db.filter((p) => p.event_id === eventId).length;
      return route.fulfill({ status: 200, headers: CORS, json: count });
    }

    return this.violate(route, "request the fixture fake does not recognise", 501);
  }
}

type Fixtures = { net: Net };

export const test = base.extend<Fixtures>({
  net: [
    async ({ page, baseURL }, use) => {
      const net = new Net(baseURL!);
      await net.install(page);
      await use(net);
      // A request the fake did not recognise, or to another host, fails the
      // test, so a new query cannot pass by silently getting nothing.
      expect(net.violations, "unexpected network requests").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
