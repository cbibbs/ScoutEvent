// Taking a place on an approver link (Feature 009 design §3, §5b). Pure
// orchestration over a client, so the sequence and the failure states can be
// tested without a browser. The component only renders the outcome.

export type ClaimOutcome =
  | { kind: "claimed"; slug: string }
  // An account session: nothing was signed in, out or claimed (design §5b).
  | { kind: "account" }
  // Rotated, deleted or never existed: one outcome by requirement (US-33).
  | { kind: "invalid" }
  | { kind: "full" }
  // Anonymous sign-ins are switched off for the project: a site problem.
  | { kind: "config" }
  // Retryable: wait a minute and press again.
  | { kind: "rate" }
  | { kind: "failed" };

type ErrorLike = { message: string; status?: number; code?: string };

// The slice of the Supabase client the sequence uses. `signOut` is
// deliberately absent: claiming never signs anyone out (US-33).
export type ClaimClient = {
  auth: {
    getSession(): Promise<{
      data: { session: { user: { is_anonymous?: boolean } } | null };
      error: ErrorLike | null;
    }>;
    signInAnonymously(): Promise<{ error: ErrorLike | null }>;
  };
  rpc(
    fn: "claim_approver_place",
    args: { p_token: string },
  ): PromiseLike<{ data: unknown; error: ErrorLike | null }>;
};

// Messages from `claim_approver_place` (design §2a); the project's convention
// is to match on the message (Feature 007 design §6).
function classifyClaimError(error: ErrorLike): ClaimOutcome {
  const m = error.message;
  if (/approver link not recognized/i.test(m)) return { kind: "invalid" };
  if (/approver places are full/i.test(m)) return { kind: "full" };
  if (/places are for visitors without an account/i.test(m)) return { kind: "account" };
  return { kind: "failed" };
}

function classifySignInError(error: ErrorLike): ClaimOutcome {
  if (error.code === "anonymous_provider_disabled" || /anonymous sign-ins are disabled/i.test(error.message)) {
    return { kind: "config" };
  }
  if (error.status === 429 || (error.code ?? "").startsWith("over_")) return { kind: "rate" };
  return { kind: "failed" };
}

export async function claimPlace(
  client: ClaimClient,
  token: string,
  // `linkFull`: the page already knows no place is free. Then only someone
  // who already holds one can get through, and a holder has a session, so
  // with none there is nothing to claim and nobody to sign in (T3.6 item 3).
  opts: { linkFull?: boolean } = {},
): Promise<ClaimOutcome> {
  try {
    const {
      data: { session },
      error: sessionError,
    } = await client.auth.getSession();

    // A failed read is not "nobody signed in". auth-js answers
    // { session: null, error } for an expired token whose refresh failed
    // retryably, while the account stays in storage; signing in anonymously
    // then would overwrite it (T3.6 item 1).
    if (sessionError) return { kind: "failed" };

    // An account session (anything not explicitly anonymous) is never
    // touched: no sign-out, no place (US-33, design §5b).
    if (session && session.user.is_anonymous !== true) return { kind: "account" };

    if (!session) {
      if (opts.linkFull) return { kind: "full" };
      const { error } = await client.auth.signInAnonymously();
      if (error) return classifySignInError(error);
    }

    const { data, error } = await client.rpc("claim_approver_place", { p_token: token });
    if (error) return classifyClaimError(error);

    // Success needs a row naming where to go. Anything less is not
    // "admitted" and must not look like it.
    const row = Array.isArray(data) ? (data[0] as { event_slug?: unknown } | undefined) : undefined;
    if (!row || typeof row.event_slug !== "string" || row.event_slug === "") return { kind: "failed" };
    return { kind: "claimed", slug: row.event_slug };
  } catch {
    return { kind: "failed" };
  }
}
