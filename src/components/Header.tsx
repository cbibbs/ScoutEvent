import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isApproverSession } from "@/lib/approver/access";
import { SignOutButton } from "./SignOutButton";

export async function Header() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // An anonymous session is an approver's (Feature 009 design §5a).
  return <HeaderView signedIn={!!user} approver={isApproverSession(user)} />;
}

// The markup alone, so the layout check can render the real header without a
// session (Feature 010 design §7a).
//
// An approver session (anonymous, holding a place) is signed in but has no
// account: it is never offered "Organizer sign in", and leaving reads as what
// it is (Feature 009 T5.1a, design §5b).
export function HeaderView({ signedIn, approver = false }: { signedIn: boolean; approver?: boolean }) {
  return (
    <header className="border-b border-border-soft bg-surface">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
        <Link href="/" className="flex items-center gap-2 max-lg:min-h-11">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3 L21 20 H3 Z" />
            <path d="M12 3 L12 20" />
            <path d="M7.5 12 H16.5" />
          </svg>
          <span className="font-display text-[17px]">ScoutEvent</span>
        </Link>
        <nav className="flex items-center gap-1 lg:gap-5">
          {signedIn ? (
            <>
              <Link
                href="/dashboard"
                className="text-sm font-semibold text-ink-soft hover:text-ink max-lg:inline-flex max-lg:min-h-11 max-lg:items-center max-lg:px-3"
              >
                Dashboard
              </Link>
              <SignOutButton approver={approver} />
            </>
          ) : (
            <Link
              href="/login"
              className="text-sm font-semibold text-ink-soft hover:text-ink max-lg:inline-flex max-lg:min-h-11 max-lg:items-center max-lg:px-3"
            >
              Organizer sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
