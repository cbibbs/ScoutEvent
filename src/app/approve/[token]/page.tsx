import { createClient } from "@/lib/supabase/server";
import { ClaimView } from "@/components/approve/ClaimView";
import { approveMetadata } from "@/components/approve/metadata";

export const metadata = approveMetadata;

// The claim page (Feature 009 design §3). Outside the /dashboard proxy
// matcher: it needs no session. Rendering it consumes nothing; only the
// button in ClaimView takes a place.
export default async function ApprovePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();

  // An error here (including the function not existing yet) reads as "not
  // valid": design §12, the new route regresses nothing.
  const { data: rows } = await supabase.rpc("approver_link_preview", { p_token: token });
  const row = rows?.[0];
  const preview = row ? { eventName: row.event_name, placesRemaining: row.places_remaining } : null;

  let account: { email: string | null; ownedSlug: string | null } | null = null;
  if (preview) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user && user.is_anonymous !== true) {
      // Only the owner can read the link row (its policy), so finding it
      // here is what "this account owns the event" means.
      let ownedSlug: string | null = null;
      const { data: link } = await supabase
        .from("event_approver_links")
        .select("event_id")
        .eq("token", token)
        .maybeSingle<{ event_id: string }>();
      if (link) {
        const { data: ev } = await supabase
          .from("events")
          .select("slug")
          .eq("id", link.event_id)
          .maybeSingle<{ slug: string }>();
        ownedSlug = ev?.slug ?? null;
      }
      account = { email: user.email ?? null, ownedSlug };
    }
  }

  return <ClaimView token={token} preview={preview} account={account} />;
}
