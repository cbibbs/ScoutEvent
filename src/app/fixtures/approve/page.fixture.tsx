import { ClaimView } from "@/components/approve/ClaimView";
import { approveMetadata } from "@/components/approve/metadata";
import { requireFixtureMode } from "@/lib/fixtures";
import { approveScenario } from "@/test/layoutFixtures";

export const dynamic = "force-dynamic";

// The same metadata as the real route, so the layout check can see the
// no-referrer and noindex tags it renders (Feature 009 T3.2).
export const metadata = approveMetadata;

// Feature 009 T3.1 / Feature 010 §5: the real claim view with the props the
// server page would compute, one scenario per state it renders on arrival.
export default async function ApproveFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  requireFixtureMode();
  const { s } = await searchParams;
  const sc = approveScenario(s ?? "open");
  return <ClaimView token={sc.token} preview={sc.preview} account={sc.account} />;
}
