import { ManageEventView } from "@/components/manage/ManageEventView";
import { requireFixtureMode } from "@/lib/fixtures";
import { FIXTURE_ORIGIN, manageScenario } from "@/test/layoutFixtures";

export const dynamic = "force-dynamic";

// Feature 010 design §7a: the real event-page composition, owner view, with
// synthetic props. No guard and no server-side Supabase call; the owner
// scenarios only (Feature 009 adds the approver's).
export default async function ManageFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  requireFixtureMode();
  const { s } = await searchParams;
  const sc = manageScenario(s ?? "busy");
  return (
    <main className="bg-ground">
      <ManageEventView
        event={sc.event}
        origin={FIXTURE_ORIGIN}
        needsReview={sc.needsReview}
        slideshow={sc.slideshow}
        library={sc.library}
        tvRecent={sc.tvRecent}
        totalPhotoCount={sc.totalPhotoCount}
        needsReviewCountKnown={sc.needsReviewCountKnown}
        tvRecentOk={sc.tvRecentOk}
      />
    </main>
  );
}
