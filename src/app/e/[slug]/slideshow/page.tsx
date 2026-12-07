import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Slideshow } from "@/components/Slideshow";
import { computeUploadsOpen } from "@/lib/uploadWindow";
import { resolveOrigin } from "@/lib/requestOrigin";
import { fetchSlideshowAll } from "@/lib/slideshow/membership";
import type { Event } from "@/lib/supabase/types";

export default async function SlideshowPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  const { data: event } = await supabase
    .from("events")
    .select("*")
    .eq("slug", slug)
    .maybeSingle<Event>();

  if (!event) notFound();

  // Every photo in the slideshow, however many: paged past the service's
  // 1,000-row cap (Feature 014 design §3). If it fails the screen opens
  // empty, and its first refresh reads everything.
  //
  // Who is looking joins the same `Promise.all`, so the owner check adds no round trip
  // (Feature 012 §4c, P9): only the event owner's signed-in browser reports what is on
  // screen. A guest's request has no session, so `getUser()` answers without a network
  // call, and an error counts as "not the owner".
  const [photosRead, { data: photoCount }, userRead] = await Promise.all([
    fetchSlideshowAll(supabase, event.id),
    // security definer — see event_photo_count() in
    // 20260921000000_upload_abuse_protection.sql (design.md §3): a plain
    // anonymous count would undercount past the photos SELECT policy.
    supabase.rpc("event_photo_count", { p_event_id: event.id }),
    supabase.auth.getUser(),
  ]);
  const user = userRead.error ? null : userRead.data.user;

  const origin = await resolveOrigin();

  return (
    <Slideshow
      eventId={event.id}
      eventName={event.name}
      intervalSeconds={event.slideshow_interval_seconds}
      initialPhotos={photosRead.ok ? photosRead.rows : []}
      guestUploadUrl={`${origin}/e/${event.slug}`}
      initialUploadStartsAt={event.upload_starts_at}
      initialUploadEndsAt={event.upload_ends_at}
      initialUploadsOpen={computeUploadsOpen(
        event.upload_starts_at,
        event.upload_ends_at,
      )}
      initialModerationEnabled={event.moderation_enabled}
      initialUploadsPaused={event.uploads_paused}
      initialPhotoLimit={event.photo_limit}
      initialPhotoCount={photoCount ?? 0}
      report={user?.id === event.organizer_id}
    />
  );
}
