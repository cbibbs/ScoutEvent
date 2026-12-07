import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ManageEventView } from "@/components/manage/ManageEventView";
import {
  LIBRARY_PAGE_SIZE,
  NEEDS_REVIEW_PAGE_SIZE,
  SLIDESHOW_PAGE_SIZE,
  SLIDESHOW_RECENT_COUNT,
} from "@/components/manage/constants";
import { roleForEvent } from "@/lib/approver/access";
import { loadPanelState } from "@/lib/approver/panel";
import { resolveOrigin } from "@/lib/requestOrigin";
import { countPendingAll, fetchPendingPage } from "@/lib/review/keyset";
import { defaultLibraryFilters, narrowToLibrary } from "@/lib/review/library";
import { fetchSlideshowRecent } from "@/lib/review/slideshowRecent";
import type { Event, Photo } from "@/lib/supabase/types";

function slideshowFirstPage(supabase: Awaited<ReturnType<typeof createClient>>, eventId: string) {
  return supabase
    .from("photos")
    .select("*", { count: "exact" })
    .eq("event_id", eventId)
    .eq("status", "approved")
    .eq("in_slideshow", true)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(SLIDESHOW_PAGE_SIZE)
    .returns<Photo[]>();
}

export default async function ManageEventPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: event } = await supabase
    .from("events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle<Event>();

  // The owner, or someone holding a place on the event's reviewer link.
  // Anything else is the same answer as for an event that does not exist
  // (Feature 009 US-35); events are otherwise publicly readable for the
  // guest/slideshow pages. The approver check fails false on any error.
  const role = event ? await roleForEvent(supabase, event, user) : null;
  if (!event || !role) {
    notFound();
  }

  // Three independently-paginated first pages, one per Manage Event
  // section (specs/004-photo-library-at-scale design.md §1), plus a
  // total-photos count for the header stat line, plus the phone's "On the TV"
  // window (the newest 18, in playing order) (Feature 010 §4c).
  const [needsReviewPage, needsReviewCount, slideshowRes, libraryRes, totalRes, tvRecentRes, approverPanel] = await Promise.all([
    // Same (created_at, id) order as "Load more", so rows sharing a
    // timestamp at the page boundary cannot be lost between the two.
    fetchPendingPage(supabase, { eventId: event.id, limit: NEEDS_REVIEW_PAGE_SIZE }),
    countPendingAll(supabase, event.id),
    // The slideshow section and the Library page by keyset, so each first page
    // carries the `id` tie-breaker "Load more" uses (Feature 013 §6).
    slideshowFirstPage(supabase, event.id),
    narrowToLibrary(
      supabase.from("photos").select("*", { count: "exact" }),
      event.id,
      defaultLibraryFilters,
    )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(LIBRARY_PAGE_SIZE)
      .returns<Photo[]>(),
    supabase
      .from("photos")
      .select("id", { count: "exact", head: true })
      .eq("event_id", event.id),
    fetchSlideshowRecent(supabase, event.id, SLIDESHOW_RECENT_COUNT),
    // The owner's reviewer-link panel. A missing migration or a failed read
    // comes back as a state to render, never a throw: this page carries Stop
    // uploads (design §12). Not asked for a co-approver.
    role === "owner" ? loadPanelState(supabase, event.id) : Promise.resolve(undefined),
  ]);

  return (
    <ManageEventView
      event={event}
      origin={await resolveOrigin()}
      needsReview={{
        items: needsReviewPage.ok ? needsReviewPage.rows : [],
        count: needsReviewCount ?? 0,
      }}
      slideshow={{ items: slideshowRes.data ?? [], count: slideshowRes.count ?? 0 }}
      library={{ items: libraryRes.data ?? [], count: libraryRes.count ?? 0 }}
      tvRecent={tvRecentRes.ok ? tvRecentRes.rows : []}
      totalPhotoCount={totalRes.count ?? 0}
      needsReviewCountKnown={needsReviewCount !== null}
      tvRecentOk={tvRecentRes.ok}
      approverPanel={approverPanel}
      role={role}
    />
  );
}
