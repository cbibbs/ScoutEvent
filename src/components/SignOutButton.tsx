"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();

  return (
    <button
      onClick={async () => {
        // A stray tap costs the owner a sign-in email (two an hour, which can
        // fail silently), so ask first, at every width (Feature 010 P12).
        if (!window.confirm("Sign out? Getting back in needs a new sign-in email.")) return;
        const supabase = createClient();
        await supabase.auth.signOut();
        router.push("/");
        router.refresh();
      }}
      className="text-sm font-semibold text-ink-soft hover:text-ink max-lg:min-h-11 max-lg:px-3"
    >
      Sign out
    </button>
  );
}
