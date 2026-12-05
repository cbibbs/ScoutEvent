import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Feature 009 T3.5 (the automated half): the proxy treats an anonymous
// session as signed in for /dashboard, so a fresh co-approver is not bounced
// to /login, and its matcher leaves /approve alone. What the real auth service
// returns for a live anonymous token is the live half and stays with the
// organizer's pass.

let user: { id: string; is_anonymous?: boolean } | null = null;
let getUserCalls = 0;
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => {
        getUserCalls++;
        return { data: { user } };
      },
    },
  }),
}));

import { config, proxy } from "./proxy";

beforeEach(() => {
  getUserCalls = 0;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.fixture.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "k";
});

const at = (path: string) => new NextRequest(`http://localhost:3000${path}`);

describe("proxy", () => {
  it("lets an anonymous (approver) session through to the dashboard", async () => {
    user = { id: "anon-1", is_anonymous: true };
    const res = await proxy(at("/dashboard/wood-badge"));
    expect(res.headers.get("location")).toBeNull();
    expect(res.status).toBe(200);
  });

  it("lets an account session through", async () => {
    user = { id: "owner-1", is_anonymous: false };
    expect((await proxy(at("/dashboard"))).headers.get("location")).toBeNull();
  });

  it("sends no session to /login, remembering where it was going", async () => {
    user = null;
    const res = await proxy(at("/dashboard/wood-badge"));
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("next")).toBe("/dashboard/wood-badge");
  });

  it("does not gate /approve: the claim page needs no session", async () => {
    user = null;
    expect((await proxy(at("/approve/sometoken"))).headers.get("location")).toBeNull();
  });

  // T3.6 item 2: the proxy refreshes the session on /approve, so the claim
  // page's getUser() sees a refreshed account session.
  it("runs on /approve too, and the refresh path (getUser) runs there", async () => {
    expect(config.matcher).toEqual(["/dashboard/:path*", "/approve/:path*"]);
    user = { id: "owner-1", is_anonymous: false };
    const res = await proxy(at("/approve/sometoken"));
    expect(getUserCalls).toBe(1);
    expect(res.headers.get("location")).toBeNull();
  });
});
