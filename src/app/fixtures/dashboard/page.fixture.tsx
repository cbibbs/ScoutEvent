import { DashboardView } from "@/components/DashboardView";
import { requireFixtureMode } from "@/lib/fixtures";
import { dashboardScenario } from "@/test/layoutFixtures";

export const dynamic = "force-dynamic";

// Feature 009 T5.1: the real dashboard list for each kind of session.
export default async function DashboardFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  requireFixtureMode();
  const { s } = await searchParams;
  const sc = dashboardScenario(s ?? "owner");
  return <DashboardView events={sc.events} approver={sc.approver} />;
}
