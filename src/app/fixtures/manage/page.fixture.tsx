import { ManageEventView } from "@/components/manage/ManageEventView";
import { requireFixtureMode } from "@/lib/fixtures";
import { FIXTURE_ORIGIN, manageScenario, panelScenario } from "@/test/layoutFixtures";

export const dynamic = "force-dynamic";

// Feature 010 design §7a: the real event-page composition with synthetic
// props. No guard and no server-side Supabase call. `?role=approver` renders
// the co-approver's view and `?panel=` the owner's reviewer-link panel state
// (Feature 009 Phases 4-5); `?full=1` puts the event at its photo limit.
export default async function ManageFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; role?: string; panel?: string; full?: string }>;
}) {
  requireFixtureMode();
  const { s, role, panel, full } = await searchParams;
  const sc = manageScenario(s ?? "busy");
  const event = full === "1" ? { ...sc.event, photo_limit: sc.totalPhotoCount } : sc.event;
  return (
    <main className="bg-ground">
      <ManageEventView
        event={event}
        origin={FIXTURE_ORIGIN}
        needsReview={sc.needsReview}
        slideshow={sc.slideshow}
        library={sc.library}
        tvRecent={sc.tvRecent}
        totalPhotoCount={sc.totalPhotoCount}
        needsReviewCountKnown={sc.needsReviewCountKnown}
        tvRecentOk={sc.tvRecentOk}
        role={role === "approver" ? "approver" : "owner"}
        approverPanel={panelScenario(panel ?? "none")}
        pageSize={sc.pageSize}
      />
    </main>
  );
}
