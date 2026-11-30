import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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

  if (!event || !user || event.organizer_id !== user.id) {
    notFound();
  }

  // The session is fixed by a horizon, not a count: the newest pending photo
  // right now (Feature 009 design §7b). The walk covers pending photos at or
  // before it, so later uploads are excluded and photos decided by other
  // reviewers drop out instead of shifting the window.
  const horizon = await newestPendingCursor(supabase, event.id);
  const page = horizon
    ? await fetchPendingPage(supabase, {
        eventId: event.id,
        horizon,
        limit: REVIEW_BATCH,
      })
    : null;
  const photos = page && page.ok ? page.rows : [];
  const batchTotal = horizon
    ? ((await countPendingThrough(supabase, event.id, horizon)) ?? photos.length)
    : 0;

  return (
    <ReviewQueue
      eventId={event.id}
      eventSlug={event.slug}
      initialPhotos={photos}
      horizon={horizon}
      batchTotal={batchTotal}
    />
  );
}
