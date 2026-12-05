"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// For an approver session, signing out is leaving review: the place is given
// up and getting back needs the reviewer link and a free place (Feature 009
// design §5b; Feature 010 P12).
export function SignOutButton({ approver = false }: { approver?: boolean }) {
  const router = useRouter();

  return (
    <button
      onClick={async () => {
        // A stray tap costs the owner a sign-in email (two an hour, which can
        // fail silently), so ask first, at every width (Feature 010 P12).
        const ask = approver
          ? "Leave review? You'll give up your place. Getting back in needs the reviewer link and a free place."
          : "Sign out? Getting back in needs a new sign-in email.";
        if (!window.confirm(ask)) return;
        const supabase = createClient();
        await supabase.auth.signOut();
        router.push("/");
        router.refresh();
      }}
      className="text-sm font-semibold text-ink-soft hover:text-ink max-lg:min-h-11 max-lg:px-3"
    >
      {approver ? "Leave review" : "Sign out"}
    </button>
  );
}
