"use client";

import { useState } from "react";
import { CopyableLink } from "@/components/ShareLinks";
import { createClient } from "@/lib/supabase/client";
import {
  placesTakenText,
  replaceConfirmation,
  stopConfirmation,
  type PanelState,
} from "@/lib/approver/panel";
import { PhoneDisclosure } from "./PhoneDisclosure";

// The owner's reviewer-link card (Feature 009 design §9, US-38). Owner only:
// ManageEventView does not render it for a co-approver. The state it starts
// with is computed on the server; a missing migration arrives as
// "unavailable" and the rest of the page is untouched (design §12).

const PLACES = Array.from({ length: 20 }, (_, i) => i + 1);

export function ApproverPanel({
  eventId,
  origin,
  initial,
}: {
  eventId: string;
  origin: string;
  initial: PanelState;
}) {
  const [supabase] = useState(() => createClient());
  const [state, setState] = useState<PanelState>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const link = state.status === "link" ? state : null;

  // Issues the first link or replaces the current one: one function, because
  // the database treats "no link yet" and "rotate" alike (design §2a).
  async function issue(placeLimit: number) {
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("rotate_approver_link", { p_event_id: eventId });
    setBusy(false);
    if (rpcError || typeof data !== "string" || data === "") {
      setError("Couldn't make the link. Nothing was changed. Try again.");
      return;
    }
    // Rotation removes every admission, so no places are taken.
    setState({ status: "link", token: data, placeLimit, taken: 0 });
  }

  async function replace() {
    if (!link) return;
    if (!window.confirm(replaceConfirmation(link.taken))) return;
    await issue(link.placeLimit);
  }

  async function stop() {
    if (!link) return;
    if (!window.confirm(stopConfirmation(link.taken))) return;
    setBusy(true);
    setError(null);
    const { data, error: delError } = await supabase
      .from("event_approver_links")
      .delete()
      .eq("event_id", eventId)
      .select("event_id");
    setBusy(false);
    // A delete that matched nothing is not "stopped": say so.
    if (delError || !data || data.length === 0) {
      setError("Couldn't stop sharing. The link still works. Try again.");
      return;
    }
    setState({ status: "none" });
  }

  async function setLimit(next: number) {
    if (!link) return;
    setBusy(true);
    setError(null);
    const { data, error: upError } = await supabase
      .from("event_approver_links")
      .update({ place_limit: next })
      .eq("event_id", eventId)
      .select("event_id");
    setBusy(false);
    if (upError || !data || data.length === 0) {
      setError("Couldn't change the number of places. Try again.");
      return;
    }
    setState({ ...link, placeLimit: next });
  }

  return (
    <PhoneDisclosure title="Reviewer link">
      <div data-testid="reviewer-link" className="flex flex-col gap-4">
        {state.status === "unavailable" && (
          <p className="text-sm text-ink-soft">Reviewer links aren&apos;t available yet.</p>
        )}
        {state.status === "failed" && (
          <p className="text-sm text-danger">
            Couldn&apos;t load the reviewer link. Refresh the page to try again.
          </p>
        )}
        {state.status === "none" && (
          <>
            <p className="text-sm text-ink-soft">
              Anyone with this link can review photos for this event. They cannot change settings or stop
              uploads.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => issue(4)}
              className="btn btn-primary max-lg:min-h-11"
            >
              Create a reviewer link
            </button>
          </>
        )}
        {link && (
          <>
            {origin && <CopyableLink label="Reviewer link" url={`${origin}/approve/${link.token}`} />}
            <p className="text-sm font-semibold">{placesTakenText(link.taken, link.placeLimit)}</p>
            <label className="flex flex-col">
              <span className="field-label">Places on this link</span>
              <select
                className="input w-32 max-lg:min-h-11"
                value={link.placeLimit}
                disabled={busy}
                onChange={(e) => setLimit(Number(e.target.value))}
              >
                {PLACES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={busy}
                onClick={replace}
                className="btn btn-outline btn-sm flex-1 max-lg:min-h-11"
              >
                Replace link
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={stop}
                className="btn btn-danger-outline btn-sm flex-1 max-lg:min-h-11"
              >
                Stop sharing
              </button>
            </div>
          </>
        )}
        {error && (
          <p data-testid="panel-error" role="status" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </PhoneDisclosure>
  );
}
