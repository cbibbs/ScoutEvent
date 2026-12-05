import type { Route } from "@playwright/test";

// The layout check's fake for Feature 009's endpoints: the auth service's
// anonymous sign-in and the reviewer-link tables and functions. It answers
// the way the real services do, from state a test sets, and records nothing
// itself: every request it sees is already in `net.requests`.
//
// Like the rest of the network fake, it can only be reached through the
// `.invalid` fixture host; nothing here talks to a real service.
//
// Rules it keeps, so a component cannot pass by being sloppy:
//  - a claim sent without a signed-in session's token is refused as the
//    database does ("no session to attach this place to"), so the order
//    "sign in, then claim" is checked, not assumed;
//  - an update or delete of `event_approver_links` with no `event_id` filter
//    is a 400, like the `events` update without an `id`.

export type SignupMode = "ok" | "disabled" | "rate" | "error";
export type ClaimMode =
  | { kind: "ok"; slug: string }
  | { kind: "refuse"; message: string }
  | { kind: "error" };

export type FakeLink = {
  event_id: string;
  token: string;
  place_limit: number;
  created_at: string;
};

const b64url = (s: string) => Buffer.from(s).toString("base64url");

export const FAKE_ANON_USER_ID = "00000000-0000-4000-8000-0000000000b1";

/** A JWT-shaped token carrying the claims the app reads. Not signed. */
export function fakeAccessToken(isAnonymous: boolean): string {
  const payload = {
    sub: FAKE_ANON_USER_ID,
    role: "authenticated",
    is_anonymous: isAnonymous,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  return `${b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64url(JSON.stringify(payload))}.fixture`;
}

export function fakeSession(isAnonymous: boolean, email?: string) {
  return {
    access_token: fakeAccessToken(isAnonymous),
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: "fixture-refresh",
    user: {
      id: FAKE_ANON_USER_ID,
      aud: "authenticated",
      role: "authenticated",
      is_anonymous: isAnonymous,
      email,
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-12-01T10:00:00.000Z",
    },
  };
}

/** The cookie value @supabase/ssr reads for a stored session (key `sb-supabase-auth-token`). */
export function sessionCookie(isAnonymous: boolean, email?: string) {
  return {
    name: "sb-supabase-auth-token",
    value: `base64-${b64url(JSON.stringify(fakeSession(isAnonymous, email)))}`,
    domain: "localhost",
    path: "/",
  };
}

export class ApproverFake {
  signup: SignupMode = "ok";
  claim: ClaimMode = { kind: "ok", slug: "fixture-event" };
  /** The migration is not applied: the tables and functions answer as a project without them. */
  tableMissing = false;
  link: FakeLink | null = null;
  taken = 0;
  /** What the next `rotate_approver_link` returns. */
  nextToken = "rotated-token-1";
  /** Make the next link read fail with a server error. */
  failLinkRead = false;
  /** Make rotate/update/delete fail with a server error. */
  failWrites = false;

  async answer(
    route: Route,
    method: string,
    path: string,
    searchParams: URLSearchParams,
    body: unknown,
    cors: Record<string, string>,
  ): Promise<boolean> {
    const json = (status: number, j: unknown, extra: Record<string, string> = {}) =>
      route.fulfill({ status, headers: { ...cors, ...extra }, json: j });
    const headers = route.request().headers();
    const bearer = (headers["authorization"] ?? "").replace(/^Bearer /, "");
    const anonKey = headers["apikey"];

    if (path === "/auth/v1/signup" && method === "POST") {
      if (this.signup === "disabled") {
        await json(422, { code: 422, error_code: "anonymous_provider_disabled", msg: "Anonymous sign-ins are disabled" });
      } else if (this.signup === "rate") {
        await json(429, { code: 429, error_code: "over_request_rate_limit", msg: "Request rate limit reached" });
      } else if (this.signup === "error") {
        await json(500, { code: 500, error_code: "unexpected_failure", msg: "fixture: sign-in failed" });
      } else {
        await json(200, fakeSession(true));
      }
      return true;
    }
    if (path === "/auth/v1/logout" && method === "POST") {
      await route.fulfill({ status: 204, headers: cors });
      return true;
    }

    const missing = () =>
      json(404, { code: "PGRST205", message: "Could not find the table in the schema cache", details: null, hint: null });

    if (path === "/rest/v1/rpc/claim_approver_place" && method === "POST") {
      if (this.tableMissing) {
        await json(404, { code: "PGRST202", message: "Could not find the function in the schema cache" });
        return true;
      }
      if (!bearer || bearer === anonKey) {
        await json(400, { code: "P0001", message: "no session to attach this place to", details: null, hint: null });
        return true;
      }
      const c = this.claim;
      if (c.kind === "refuse") await json(400, { code: "P0001", message: c.message, details: null, hint: null });
      else if (c.kind === "error") await json(500, { message: "fixture: claim failed" });
      else await json(200, [{ event_id: "00000000-0000-4000-8000-0000000000e1", event_slug: c.slug }]);
      return true;
    }

    if (path === "/rest/v1/rpc/rotate_approver_link" && method === "POST") {
      if (this.tableMissing) return (await missing(), true);
      if (this.failWrites) return (await json(500, { message: "fixture: rotate failed" }), true);
      const eventId = (body as { p_event_id?: string } | null)?.p_event_id ?? "";
      this.link = {
        event_id: eventId,
        token: this.nextToken,
        place_limit: this.link?.place_limit ?? 4,
        created_at: "2026-12-05T10:00:00.000Z",
      };
      this.taken = 0;
      await json(200, this.nextToken);
      return true;
    }

    if (path === "/rest/v1/event_approver_links") {
      if (this.tableMissing) return (await missing(), true);
      if (method === "GET") {
        if (this.failLinkRead) return (await json(500, { message: "fixture: link read failed" }), true);
        const wanted = searchParams.get("event_id")?.replace(/^eq\./, "");
        await json(200, this.link && this.link.event_id === wanted ? [this.link] : []);
        return true;
      }
      if (method === "PATCH" || method === "DELETE") {
        if (!searchParams.has("event_id")) {
          await json(400, { message: "fixture: event_approver_links write without an event_id filter" });
          return true;
        }
        if (this.failWrites) return (await json(500, { message: "fixture: write failed" }), true);
        const wanted = searchParams.get("event_id")!.replace(/^eq\./, "");
        const hit = this.link && this.link.event_id === wanted ? this.link : null;
        if (hit && method === "PATCH") Object.assign(hit, body);
        if (hit && method === "DELETE") {
          this.link = null;
          this.taken = 0;
        }
        const wantsRows = (headers["prefer"] ?? "").includes("return=representation");
        if (wantsRows) await json(200, hit ? [hit] : []);
        else await route.fulfill({ status: 204, headers: cors });
        return true;
      }
    }

    if (path === "/rest/v1/event_approvers" && (method === "GET" || method === "HEAD")) {
      if (this.tableMissing) return (await missing(), true);
      const hdr = { "content-range": this.taken === 0 ? "*/0" : `0-${this.taken - 1}/${this.taken}` };
      if (method === "HEAD") await route.fulfill({ status: 200, headers: { ...cors, ...hdr } });
      else await json(200, [], hdr);
      return true;
    }

    return false;
  }
}
