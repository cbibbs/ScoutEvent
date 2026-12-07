import { EventSettingsForm } from "@/components/EventSettingsForm";
import { UploadStatusControl } from "@/components/UploadStatusControl";
import { ShareLinks } from "@/components/ShareLinks";
import { ApproverPanel } from "@/components/manage/ApproverPanel";
import { PhotoManager } from "@/components/manage/PhotoManager";
import type { Role } from "@/lib/approver/access";
import type { PanelState } from "@/lib/approver/panel";
import type { Event, Photo } from "@/lib/supabase/types";
import { PhoneDisclosure } from "./PhoneDisclosure";
import { phoneOrder } from "./phoneOrder";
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
  /** The newest photos in the slideshow, in playing order (phone "On the TV"). */
  tvRecent: Photo[];
  totalPhotoCount: number;
  /** False when the server's pending count failed and `needsReview.count` is a placeholder 0. */
  needsReviewCountKnown?: boolean;
  /** False when the server's "On the TV" fetch failed and `tvRecent` is a placeholder []. */
  tvRecentOk?: boolean;
  /** Who is looking (Feature 009 design §5). Defaults to the owner. */
  role?: Role;
  /** What the owner's reviewer-link panel starts with. Owner only; ignored for an approver. */
  approverPanel?: PanelState;
  /** Needs review's page size; only the layout fixtures pass it (Feature 013 T4.7). */
  pageSize?: number;
};

export function ManageEventView({
  event,
  origin,
  needsReview,
  slideshow,
  library,
  tvRecent,
  totalPhotoCount,
  needsReviewCountKnown = true,
  tvRecentOk = true,
  role = "owner",
  approverPanel = { status: "none" },
  pageSize,
}: ManageEventViewProps) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-10 max-lg:flex max-lg:flex-col max-lg:gap-8">
      <div className={`lg:mb-8 ${phoneOrder.title}`}>
        <h1 className="font-display text-2xl">{event.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[13.5px] text-ink-soft">
          {event.event_date && <span>{event.event_date}</span>}
          {/* Counts only at lg and up: fixed at page load, they would
              disagree with the live ones in the sections below (P14). */}
          <span className="hidden font-semibold text-secondary-dark lg:inline">
            {slideshow.count} on the TV
          </span>
          {needsReview.count > 0 && (
            <span className="hidden font-semibold text-warn lg:inline">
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
        className={phoneOrder.uploadStatus}
        eventId={event.id}
        initialUploadStartsAt={event.upload_starts_at}
        initialUploadEndsAt={event.upload_ends_at}
        initialUploadsPaused={event.uploads_paused}
        initialPhotoLimit={event.photo_limit}
        initialPhotoCount={totalPhotoCount}
        readOnly={role !== "owner"}
      />

      <div
        className={`grid grid-cols-1 gap-6 lg:mb-10 ${role === "owner" ? "lg:grid-cols-[1.2fr_1fr]" : ""} ${phoneOrder.panels}`}
      >
        <PhoneDisclosure title="Share with guests">
          <ShareLinks slug={event.slug} origin={origin} />
        </PhoneDisclosure>
        {/* The reviewer-link panel: owner only, collapsed below lg (design §4f). */}
        {role === "owner" && (
          <ApproverPanel eventId={event.id} origin={origin} initial={approverPanel} />
        )}
        {/* The form renders its own PhoneDisclosure so the header can show
            "Unsaved" from the form's state (T5.6). */}
        {role === "owner" && <EventSettingsForm event={event} />}
      </div>

      <PhotoManager
        eventId={event.id}
        eventSlug={event.slug}
        canDelete={role === "owner"}
        owner={role === "owner"}
        pageSize={pageSize}
        needsReview={needsReview}
        slideshow={slideshow}
        library={library}
        tvRecent={tvRecent}
        tvRecentOk={tvRecentOk}
        needsReviewCountKnown={needsReviewCountKnown}
      />
    </div>
  );
}
