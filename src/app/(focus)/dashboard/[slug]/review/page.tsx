import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { roleForEvent } from "@/lib/approver/access";
import { ReviewQueue } from "@/components/manage/ReviewQueue";
import {
  countPendingThrough,
  fetchPendingPage,
  newestPendingCursor,
} from "@/lib/review/keyset";
import { REVIEW_BATCH } from "@/lib/review/session";
import type { Event } from "@/lib/supabase/types";

export default async function ReviewOneAtATimePage({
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

  // Owner or approver; anyone else gets the answer for a missing event
  // (Feature 009 US-35). The approver check fails false on any error.
  if (!event || !(await roleForEvent(supabase, event, user))) {
    notFound();
  }

  // The session is fixed by a horizon, not a count: the newest pending photo
  // right now (Feature 009 design §7b). The walk covers pending photos at or
  // before it, so later uploads are excluded and photos decided by other
  // reviewers drop out instead of shifting the window.
  const found = await newestPendingCursor(supabase, event.id);
  // A failed lookup must not read as "nothing to review".
  if (!found.ok) throw new Error("Could not load the review queue.");
  const horizon = found.cursor;
  const page = horizon
    ? await fetchPendingPage(supabase, {
        eventId: event.id,
        horizon,
        limit: REVIEW_BATCH,
      })
    : null;
  // null (not []) when the first page failed, so the client keeps loading and
  // can retry instead of showing "all caught up".
  const photos = page ? (page.ok ? page.rows : null) : [];
  // null when the count failed: shown as unknown, not as 0.
  const batchTotal = horizon ? await countPendingThrough(supabase, event.id, horizon) : 0;

  return (
    // Keyed by the horizon so that "Review the N new photos" and "Check
    // again" (router.refresh()) mount a fresh queue, with a fresh tally, when
    // the server computes a new horizon (Feature 010 design §3i, P13).
    <ReviewQueue
      key={horizon ? `${horizon.created_at}|${horizon.id}` : "none"}
      eventId={event.id}
      eventSlug={event.slug}
      initialPhotos={photos}
      horizon={horizon}
      batchTotal={batchTotal}
    />
  );
}
