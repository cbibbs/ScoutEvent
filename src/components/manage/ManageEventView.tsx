import { EventSettingsForm } from "@/components/EventSettingsForm";
import { UploadStatusControl } from "@/components/UploadStatusControl";
import { ShareLinks } from "@/components/ShareLinks";
import { PhotoManager } from "@/components/manage/PhotoManager";
import type { Event } from "@/lib/supabase/types";
import type { SectionState } from "./sections";

// The event page's composition (Feature 010 design §4a, step 1). The server
// page keeps its guard and its queries and hands everything here as props, so
// the layout check can render the real composition with fixture data.
export type ManageEventViewProps = {
  event: Event;
  /** The absolute origin of this request, resolved on the server. */
  origin: string;
  needsReview: SectionState;
  slideshow: SectionState;
  library: SectionState;
  totalPhotoCount: number;
};

export function ManageEventView({
  event,
  origin,
  needsReview,
  slideshow,
  library,
  totalPhotoCount,
}: ManageEventViewProps) {
  return (
    <div className="mx-auto max-w-6xl px-6 py-10">
      <div className="mb-8">
        <h1 className="font-display text-2xl">{event.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[13.5px] text-ink-soft">
          {event.event_date && <span>{event.event_date}</span>}
          <span className="font-semibold text-secondary-dark">
            {slideshow.count} in slideshow
          </span>
          {needsReview.count > 0 && (
            <span className="font-semibold text-warn">
              {needsReview.count} waiting on you
            </span>
          )}
        </div>
      </div>

      {/* The total-photos figure lives here, live on its own poll, rather
          than also appearing frozen in the header above — one number, one
          source, or the two disagree from the first upload onward
          regardless of which is "right" (design.md §7). */}
      <UploadStatusControl
        eventId={event.id}
        initialUploadStartsAt={event.upload_starts_at}
        initialUploadEndsAt={event.upload_ends_at}
        initialUploadsPaused={event.uploads_paused}
        initialPhotoLimit={event.photo_limit}
        initialPhotoCount={totalPhotoCount}
      />

      <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="card p-6">
          <h2 className="section-label mb-4">Share with guests</h2>
          <ShareLinks slug={event.slug} origin={origin} />
        </section>
        <section className="card p-6">
          <h2 className="section-label mb-4">Settings</h2>
          <EventSettingsForm event={event} />
        </section>
      </div>

      <PhotoManager
        eventId={event.id}
        eventSlug={event.slug}
        needsReview={needsReview}
        slideshow={slideshow}
        library={library}
      />
    </div>
  );
}
