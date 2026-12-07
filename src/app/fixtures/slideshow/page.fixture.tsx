import { Slideshow } from "@/components/Slideshow";
import { requireFixtureMode } from "@/lib/fixtures";
import { FIXTURE_ORIGIN, slideshowScenario } from "@/test/layoutFixtures";

export const dynamic = "force-dynamic";

// Feature 011 design §9b: the real `Slideshow` with synthetic rows. The fake
// answers its refresh, its realtime channels are the realtime fake's, and the
// test drives time with `page.clock`. `?report=1` turns the TV's reporter on, as the
// slideshow page does for the event owner's signed-in browser (Feature 012 T8.1).
export default async function SlideshowFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ s?: string; report?: string }>;
}) {
  requireFixtureMode();
  const { s, report } = await searchParams;
  const sc = slideshowScenario(s ?? "steady");
  return (
    <Slideshow
      eventId={sc.event.id}
      eventName={sc.event.name}
      intervalSeconds={sc.event.slideshow_interval_seconds}
      initialPhotos={sc.initial}
      guestUploadUrl={`${FIXTURE_ORIGIN}/e/${sc.event.slug}`}
      initialUploadStartsAt={null}
      initialUploadEndsAt={null}
      initialUploadsOpen
      initialModerationEnabled
      initialUploadsPaused={false}
      initialPhotoLimit={sc.event.photo_limit}
      initialPhotoCount={sc.db.length}
      report={report === "1"}
    />
  );
}
