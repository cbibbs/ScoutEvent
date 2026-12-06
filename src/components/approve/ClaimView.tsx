"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { claimPlace, type ClaimOutcome } from "@/lib/approver/claim";

// The claim page's body (Feature 009 design §3, §5b; Feature 010 §5). One
// column, one full-width button, every message wrapping. The server page
// computes `preview` and `account` and hands them here; the fixture page
// hands the same props, so the layout check renders this real component.
//
// Nothing is consumed by loading it: no client is even created until the
// button is pressed.

export type ClaimViewProps = {
  token: string;
  /** null: the link is not recognised (rotated, deleted or never existed). */
  preview: { eventName: string; placesRemaining: number } | null;
  /** Set when the visitor is signed in to an account (design §5b). */
  account: { email: string | null; ownedSlug: string | null } | null;
};

type Phase =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "claimed" }
  | { kind: "outcome"; outcome: Exclude<ClaimOutcome, { kind: "claimed" }> };

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-ground">
      <div className="tartan-rule" />
      <div className="mx-auto flex max-w-md flex-col px-5 py-8">
        <div data-testid="claim-card" className="card flex flex-col gap-4 p-6">
          <h1 className="font-display text-2xl [overflow-wrap:anywhere]">{title}</h1>
          {children}
        </div>
      </div>
    </div>
  );
}

const MESSAGES = {
  config:
    "Reviewer links are not switched on for this site yet. This is a setting on the site, not a problem with your link. Tell the organizer.",
  rate: "Too many people have tried from this network just now. Wait a minute, then press the button again.",
  full: "All the places on this link are taken. Ask the organizer to make room or send you a new link.",
  failed:
    "That did not work, and you have not been given a place. Check your connection and press the button to try again.",
} as const;

// The press on a full link came back refused: whoever pressed it holds no place.
const NO_PLACE_HERE = "This browser doesn't hold a place on this link.";

function PrivateWindowAdvice() {
  return (
    <p className="text-[15px] text-ink-soft">
      Reviewer places are for people without an account. To help review this event, open this link in a private
      window, or sign out first.
    </p>
  );
}

export function ClaimView({ token, preview, account }: ClaimViewProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  if (!preview) {
    return (
      <Frame title="This link is no longer valid">
        <p className="text-[15px] text-ink-soft">Ask the organizer for a current one.</p>
      </Frame>
    );
  }

  if (account) {
    if (account.ownedSlug) {
      return (
        <Frame title="This is your event">
          <p className="text-[15px] text-ink-soft [overflow-wrap:anywhere]">
            {preview.eventName} is yours, so you don&apos;t need a reviewer place. You are still signed in.
          </p>
          <Link
            href={`/dashboard/${account.ownedSlug}`}
            className="btn btn-primary btn-lg min-h-12 w-full text-center"
          >
            <span className="leading-snug">Manage {preview.eventName}</span>
          </Link>
        </Frame>
      );
    }
    return (
      <Frame title="You're signed in to an account">
        <p className="text-[15px] [overflow-wrap:anywhere]">
          You&apos;re signed in as {account.email ?? "an account"}.
        </p>
        <PrivateWindowAdvice />
        <Link href="/dashboard" className="btn btn-outline min-h-12 w-full text-center">
          Back to your dashboard
        </Link>
      </Frame>
    );
  }

  if (phase.kind === "outcome" && phase.outcome.kind === "invalid") {
    return (
      <Frame title="This link is no longer valid">
        <p className="text-[15px] text-ink-soft">Ask the organizer for a current one.</p>
      </Frame>
    );
  }
  if (phase.kind === "outcome" && phase.outcome.kind === "account") {
    return (
      <Frame title="You're signed in to an account">
        <PrivateWindowAdvice />
        <Link href="/dashboard" className="btn btn-outline min-h-12 w-full text-center">
          Back to your dashboard
        </Link>
      </Frame>
    );
  }

  async function press() {
    setPhase({ kind: "working" });
    const outcome = await claimPlace(createClient(), token, { linkFull: preview?.placesRemaining === 0 });
    if (outcome.kind === "claimed") {
      setPhase({ kind: "claimed" });
      // replace, not push: the token must not stay in history (US-33).
      router.replace(`/dashboard/${outcome.slug}`);
      return;
    }
    setPhase({ kind: "outcome", outcome });
  }

  const outcome = phase.kind === "outcome" ? phase.outcome : null;
  const busy = phase.kind === "working" || phase.kind === "claimed";
  const full = preview.placesRemaining === 0;
  // After a refusal that no press can fix, there is nothing to press.
  const nothingToPress = outcome?.kind === "config" || outcome?.kind === "full";
  const left = preview.placesRemaining;

  return (
    <Frame title={preview.eventName}>
      {full ? (
        <p className="text-[15px] text-ink-soft">{MESSAGES.full}</p>
      ) : (
        <p className="text-[15px] text-ink-soft">
          {left} {left === 1 ? "place" : "places"} left
        </p>
      )}

      {/* A full link already says so above, once. Refused on one, this browser holds no place. */}
      {outcome && full && outcome.kind === "full" && (
        <p role="alert" data-testid="claim-alert" className="rounded-md border border-border bg-surface p-3 text-[15px] text-danger [overflow-wrap:anywhere]">
          {NO_PLACE_HERE}
        </p>
      )}
      {outcome && outcome.kind !== "account" && outcome.kind !== "invalid" && !(full && outcome.kind === "full") && (
        <p role="alert" data-testid="claim-alert" className="rounded-md border border-border bg-surface p-3 text-[15px] text-danger [overflow-wrap:anywhere]">
          {MESSAGES[outcome.kind]}
        </p>
      )}
      {phase.kind === "claimed" && (
        <p role="status" className="text-[15px] font-semibold text-success">
          You&apos;re in. Opening the event…
        </p>
      )}

      {!nothingToPress &&
        (full ? (
          // A holder re-opening a full link must get through: the claim is
          // idempotent for them and takes nothing (US-33, T3.4).
          <button
            type="button"
            onClick={press}
            disabled={busy}
            className="btn btn-outline min-h-12 w-full text-center"
          >
            <span className="leading-snug">I already have a place here</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={press}
            disabled={busy}
            className="btn btn-primary btn-lg min-h-12 w-full text-center"
          >
            <span className="leading-snug">Start reviewing photos for {preview.eventName}</span>
          </button>
        ))}
    </Frame>
  );
}
