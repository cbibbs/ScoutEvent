import { ReviewQueue } from "@/components/manage/ReviewQueue";
import { requireFixtureMode } from "@/lib/fixtures";
import { FIXTURE_EVENT_ID, FIXTURE_SLUG, reviewScenario } from "@/test/layoutFixtures";

export const dynamic = "force-dynamic";

// Feature 010 design §7a: the real ReviewQueue with synthetic props. The
// scenario is chosen by `?s=`. There is no site layout here, as on the real
// review route, and no server-side Supabase call.
export default async function ReviewFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string }>;
}) {
  requireFixtureMode();
  const { s } = await searchParams;
  const scenario = reviewScenario(s ?? "deciding");
  return (
    <ReviewQueue
      eventId={FIXTURE_EVENT_ID}
      eventSlug={FIXTURE_SLUG}
      initialPhotos={scenario.props.initialPhotos}
      horizon={scenario.props.horizon}
      batchTotal={scenario.props.batchTotal}
    />
  );
}
