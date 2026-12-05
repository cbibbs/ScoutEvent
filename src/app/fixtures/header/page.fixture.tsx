import { HeaderView } from "@/components/Header";
import { requireFixtureMode } from "@/lib/fixtures";

export const dynamic = "force-dynamic";

// Feature 010 design §7a: the real site header with no session. Signed in by
// default; `?s=signedout` renders the signed-out variant (Feature 012 T4.3), `?s=approver` the
// anonymous approver session's (Feature 009 T5.1a).
export default async function HeaderFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  requireFixtureMode();
  const { s } = await searchParams;
  return <HeaderView signedIn={s !== "signedout"} approver={s === "approver"} />;
}
