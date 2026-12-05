import { describe, expect, it } from "vitest";
import { callsOf, createFakeSupabase } from "@/test/fakeSupabase";
import {
  holdsPlace,
  isApproverSession,
  newEventRedirect,
  roleForEvent,
  sharedEvents,
} from "./access";
import type { Event } from "@/lib/supabase/types";

// Feature 009 T5.1 and T5.2: who a session is, which role it has on an event,
// and the direction each check fails in when the migration is absent.

const ev = (id: string, organizer: string) => ({ id, organizer_id: organizer }) as Pick<Event, "id" | "organizer_id">;
const missingTable = { message: "relation does not exist", code: "42P01" };

describe("isApproverSession", () => {
  it("is true only for an explicitly anonymous session", () => {
    expect(isApproverSession({ id: "u", is_anonymous: true })).toBe(true);
    expect(isApproverSession({ id: "u", is_anonymous: false })).toBe(false);
    expect(isApproverSession({ id: "u" })).toBe(false);
    expect(isApproverSession(null)).toBe(false);
  });
});

describe("holdsPlace", () => {
  it("is true when the caller's own membership row for the event comes back", async () => {
    const { client, queries } = createFakeSupabase([{ data: { event_id: "e1" } }]);
    expect(await holdsPlace(client as never, "e1", "u1")).toBe(true);
    expect(queries[0].table).toBe("event_approvers");
    expect(callsOf(queries[0], "eq")).toEqual([["event_id", "e1"], ["approver_id", "u1"]]);
  });

  it("is false when there is no row", async () => {
    const { client } = createFakeSupabase([{ data: null }]);
    expect(await holdsPlace(client as never, "e1", "u1")).toBe(false);
  });

  it("is false, not an error, when the table is missing (migration absent)", async () => {
    const { client } = createFakeSupabase([{ data: null, error: missingTable }]);
    expect(await holdsPlace(client as never, "e1", "u1")).toBe(false);
  });
});

describe("roleForEvent", () => {
  it("the owner is the owner, and the membership table is never asked", async () => {
    const { client, queries } = createFakeSupabase([{ error: missingTable }]);
    expect(await roleForEvent(client as never, ev("e1", "u1"), { id: "u1" })).toBe("owner");
    expect(queries).toHaveLength(0);
  });

  it("someone holding a place is an approver", async () => {
    const { client } = createFakeSupabase([{ data: { event_id: "e1" } }]);
    expect(await roleForEvent(client as never, ev("e1", "owner"), { id: "u2", is_anonymous: true })).toBe("approver");
  });

  it("someone with neither is nobody (the page answers notFound)", async () => {
    const { client } = createFakeSupabase([{ data: null }]);
    expect(await roleForEvent(client as never, ev("e1", "owner"), { id: "u3" })).toBeNull();
  });

  it("a failed membership query is nobody: it fails false", async () => {
    const { client } = createFakeSupabase([{ error: missingTable }]);
    expect(await roleForEvent(client as never, ev("e1", "owner"), { id: "u2" })).toBeNull();
  });

  it("no session is nobody", async () => {
    const { client, queries } = createFakeSupabase([]);
    expect(await roleForEvent(client as never, ev("e1", "owner"), null)).toBeNull();
    expect(queries).toHaveLength(0);
  });
});

describe("sharedEvents", () => {
  const e1 = { id: "e1", name: "One" } as Event;

  it("lists the events behind the session's own places, via the membership rows", async () => {
    const { client, queries } = createFakeSupabase([
      { data: [{ event_id: "e1" }, { event_id: "e2" }] },
      { data: [e1] },
    ]);
    expect(await sharedEvents(client as never)).toEqual([e1]);
    expect(queries.map((q) => q.table)).toEqual(["event_approvers", "events"]);
    expect(callsOf(queries[1], "in")).toEqual([["id", ["e1", "e2"]]]);
  });

  it("asks nothing of events when the session holds no place", async () => {
    const { client, queries } = createFakeSupabase([{ data: [] }]);
    expect(await sharedEvents(client as never)).toEqual([]);
    expect(queries.map((q) => q.table)).toEqual(["event_approvers"]);
  });

  it("a failed membership query is an empty list, not an exception", async () => {
    const { client } = createFakeSupabase([{ data: null, error: missingTable }]);
    expect(await sharedEvents(client as never)).toEqual([]);
  });

  it("a failed events query is an empty list", async () => {
    const { client } = createFakeSupabase([
      { data: [{ event_id: "e1" }] },
      { data: null, error: { message: "boom" } },
    ]);
    expect(await sharedEvents(client as never)).toEqual([]);
  });
});

// T3.6 item 4: an approver session cannot create events (the database refuses
// it), so /dashboard/new sends it to the dashboard instead of showing the raw
// row-level-security message.
describe("newEventRedirect", () => {
  it("sends an anonymous (approver) session to the dashboard", () => {
    expect(newEventRedirect({ id: "u", is_anonymous: true })).toBe("/dashboard");
  });
  it("leaves an account session alone", () => {
    expect(newEventRedirect({ id: "u", is_anonymous: false })).toBeNull();
    expect(newEventRedirect({ id: "u" })).toBeNull();
  });
  it("leaves no session alone (the proxy already sends it to /login)", () => {
    expect(newEventRedirect(null)).toBeNull();
  });
});
