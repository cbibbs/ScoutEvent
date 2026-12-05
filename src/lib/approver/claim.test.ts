import { describe, expect, it } from "vitest";
import { claimPlace, type ClaimClient } from "./claim";

// Feature 009 T3.2 / T3.3 / T3.3a: the claim sequence, against a stub client
// that records what was called, so "never sign out" and "sign in before
// claiming" are asserted rather than inferred.

type Err = { message: string; status?: number; code?: string } | null;

function stub(opts: {
  session?: { user: { is_anonymous?: boolean } } | null;
  signIn?: { error: Err };
  rpc?: { data?: unknown; error?: Err };
  rpcThrows?: boolean;
  signInThrows?: boolean;
}) {
  const calls: string[] = [];
  let session = opts.session ?? null;
  const client: ClaimClient = {
    auth: {
      async getSession() {
        calls.push("getSession");
        return { data: { session } };
      },
      async signInAnonymously() {
        calls.push("signInAnonymously");
        if (opts.signInThrows) throw new Error("network");
        const error = opts.signIn?.error ?? null;
        if (!error) session = { user: { is_anonymous: true } };
        return { data: {}, error };
      },
      // Present so a test fails loudly if the code ever reaches for it.
      async signOut() {
        calls.push("signOut");
        return { error: null };
      },
    } as ClaimClient["auth"],
    async rpc(fn, args) {
      calls.push(`rpc:${fn}:${args.p_token}:${session ? "session" : "no-session"}`);
      if (opts.rpcThrows) throw new Error("network");
      return {
        data: opts.rpc?.data ?? null,
        error: opts.rpc?.error ?? null,
      };
    },
  };
  return { client, calls };
}

const GOOD = { data: [{ event_id: "e1", event_slug: "wood-badge" }] };

describe("claimPlace: the sequence", () => {
  it("signs in anonymously when there is no session, then claims with that session", async () => {
    const { client, calls } = stub({ session: null, rpc: GOOD });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "claimed", slug: "wood-badge" });
    expect(calls).toEqual(["getSession", "signInAnonymously", "rpc:claim_approver_place:tok:session"]);
  });

  it("reuses an anonymous session: no second sign-in", async () => {
    const { client, calls } = stub({ session: { user: { is_anonymous: true } }, rpc: GOOD });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "claimed", slug: "wood-badge" });
    expect(calls).not.toContain("signInAnonymously");
  });

  it("an account session: stops before claiming, signs nothing in or out", async () => {
    const { client, calls } = stub({ session: { user: { is_anonymous: false } }, rpc: GOOD });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "account" });
    expect(calls).toEqual(["getSession"]);
  });

  it("a session whose user does not say it is anonymous counts as an account", async () => {
    const { client, calls } = stub({ session: { user: {} }, rpc: GOOD });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "account" });
    expect(calls).toEqual(["getSession"]);
  });

  it("the server refusing an account session is the same outcome, with nothing signed out", async () => {
    const { client, calls } = stub({
      session: { user: { is_anonymous: true } },
      rpc: { error: { message: "places are for visitors without an account" } },
    });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "account" });
    expect(calls).not.toContain("signOut");
  });
});

describe("claimPlace: every failure is its own outcome, and none is a success", () => {
  const signedOut = { session: null } as const;

  it("a link not recognised (rotated, deleted or never existed alike)", async () => {
    const { client } = stub({ ...signedOut, rpc: { error: { message: "approver link not recognized" } } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "invalid" });
  });

  it("places full", async () => {
    const { client } = stub({ ...signedOut, rpc: { error: { message: "approver places are full" } } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "full" });
  });

  it("anonymous sign-ins switched off: a configuration problem, by its error code", async () => {
    const { client, calls } = stub({
      ...signedOut,
      signIn: { error: { message: "Anonymous sign-ins are disabled", status: 422, code: "anonymous_provider_disabled" } },
      rpc: GOOD,
    });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "config" });
    expect(calls.some((c) => c.startsWith("rpc:"))).toBe(false);
  });

  it("anonymous sign-ins switched off: still recognised from the message alone", async () => {
    const { client } = stub({
      ...signedOut,
      signIn: { error: { message: "Anonymous sign-ins are disabled", status: 422 } },
    });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "config" });
  });

  it("rate limited, by status 429", async () => {
    const { client } = stub({ ...signedOut, signIn: { error: { message: "slow down", status: 429 } } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "rate" });
  });

  it("rate limited, by error code", async () => {
    const { client } = stub({
      ...signedOut,
      signIn: { error: { message: "x", code: "over_request_rate_limit" } },
    });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "rate" });
  });

  it("any other sign-in error is a plain failure", async () => {
    const { client } = stub({ ...signedOut, signIn: { error: { message: "boom", status: 500 } } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "failed" });
  });

  it("any other claim error is a plain failure", async () => {
    const { client } = stub({ ...signedOut, rpc: { error: { message: "something else" } } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "failed" });
  });

  it("a claim that returns no row is not a success", async () => {
    const { client } = stub({ ...signedOut, rpc: { data: [] } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "failed" });
  });

  it("a claim that returns a row with no slug is not a success", async () => {
    const { client } = stub({ ...signedOut, rpc: { data: [{ event_id: "e1", event_slug: "" }] } });
    expect(await claimPlace(client, "tok")).toEqual({ kind: "failed" });
  });

  it("a thrown network error is a plain failure, at either step", async () => {
    expect(await claimPlace(stub({ ...signedOut, signInThrows: true }).client, "tok")).toEqual({ kind: "failed" });
    expect(await claimPlace(stub({ ...signedOut, rpcThrows: true, rpc: GOOD }).client, "tok")).toEqual({ kind: "failed" });
  });
});
