import { HeaderView } from "@/components/Header";
import { requireFixtureMode } from "@/lib/fixtures";

export const dynamic = "force-dynamic";

// Feature 010 design §7a: the real site header, signed in, with no session.
export default function HeaderFixturePage() {
  requireFixtureMode();
  return <HeaderView signedIn />;
}
