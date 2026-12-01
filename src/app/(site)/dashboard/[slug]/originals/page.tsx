import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OriginalDownloadButton } from "@/components/originals/OriginalDownloadButton";
import { originalFilename } from "@/lib/originals/filename";
import { formatMegabytes, formatTypeLabel } from "@/lib/originals/summary";
import type { Event, PhotoStatus } from "@/lib/supabase/types";

// The owner's originals page (Feature 006 T3P.6; design §3c). Owner only, like
// the manage page. Nothing signed is rendered here: the download button mints
// a 60-second URL only when pressed (design §6). A reserved name is a write
// credential, so none is rendered or passed to the client either.

const SHOWN = 100;
const PHOTO_ID_CHUNK = 50;
const LIST_PAGE = 1000;
const LIST_MAX_PAGES = 20;

type Stored = { size: number; mimetype: string | null };
type Row = {
  photoId: string;
  reservedAt: string;
  status: PhotoStatus | null;
  uploader: string | null;
  displayPath: string | null;
  stored: Stored | null;
};
type Loaded = {
  offered: number;
  storedCount: number;
  storedBytes: number;
  rows: Row[];
};

// Any read error returns null: the page then says it could not load, and
// never shows a zero in place of an error.
async function load(
  supabase: Awaited<ReturnType<typeof createClient>>,
  eventId: string,
): Promise<Loaded | null> {
  const { data: reservations, count, error } = await supabase
    .from("photo_originals")
    .select("photo_id,original_path,reserved_at", { count: "exact" })
    .like("original_path", `${eventId}/%`)
    .order("reserved_at", { ascending: false })
    .range(0, SHOWN - 1);
  if (error || !reservations || count === null) return null;

  const photos = new Map<
    string,
    { status: PhotoStatus; uploader_name: string | null; storage_path: string }
  >();
  for (let i = 0; i < reservations.length; i += PHOTO_ID_CHUNK) {
    const ids = reservations.slice(i, i + PHOTO_ID_CHUNK).map((r) => r.photo_id);
    const { data, error: photoError } = await supabase
      .from("photos")
      .select("id,status,uploader_name,storage_path")
      .in("id", ids);
    if (photoError || !data) return null;
    for (const p of data) photos.set(p.id, p);
  }

  // The event's folder, page by page, for each object's size and type.
  // list() returns names relative to the folder.
  const stored = new Map<string, Stored>();
  let storedBytes = 0;
  for (let page = 0; ; page++) {
    if (page >= LIST_MAX_PAGES) return null; // never present a truncated total as the total
    const { data, error: listError } = await supabase.storage
      .from("originals")
      .list(eventId, { limit: LIST_PAGE, offset: page * LIST_PAGE });
    if (listError || !data) return null;
    for (const o of data) {
      const meta = (o.metadata ?? null) as { size?: number; mimetype?: string } | null;
      if (!meta || typeof meta.size !== "number") continue; // a folder, not an object
      stored.set(o.name, { size: meta.size, mimetype: meta.mimetype ?? null });
      storedBytes += meta.size;
    }
    if (data.length < LIST_PAGE) break;
  }

  const rows: Row[] = reservations.map((r) => {
    const p = photos.get(r.photo_id);
    return {
      photoId: r.photo_id,
      reservedAt: r.reserved_at,
      status: p?.status ?? null,
      uploader: p?.uploader_name ?? null,
      displayPath: p?.storage_path ?? null,
      stored: stored.get(r.original_path.slice(eventId.length + 1)) ?? null,
    };
  });
  return { offered: count, storedCount: stored.size, storedBytes, rows };
}

export default async function OriginalsPage({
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
  if (!event || !user || event.organizer_id !== user.id) notFound();

  const loaded = await load(supabase, event.id);
  const thumb = (path: string) =>
    supabase.storage.from("photos").getPublicUrl(path).data.publicUrl;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <Link
        href={`/dashboard/${event.slug}`}
        prefetch={false}
        className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
      >
        Back to {event.name}
      </Link>
      <h1 className="font-display mt-2 text-2xl">Originals for {event.name}</h1>

      <p className="card mt-4 p-4 text-sm text-ink-soft">
        Reviewers approved the display copies, not these original files.
        Nothing checks that an original shows the same picture as its display
        copy, so look at an original before you share it.
      </p>

      {!loaded ? (
        <p role="alert" className="mt-6 text-sm text-danger">
          Couldn&apos;t load the originals for this event. Try again.
        </p>
      ) : (
        <>
          <p className="mt-6 text-sm">
            {loaded.offered} {loaded.offered === 1 ? "photo was" : "photos were"}{" "}
            offered an original. {loaded.storedCount} original{" "}
            {loaded.storedCount === 1 ? "file is" : "files are"} stored,{" "}
            {formatMegabytes(loaded.storedBytes)} in all.
          </p>

          {loaded.rows.length === 0 ? (
            <p className="mt-4 text-sm text-ink-soft">
              No photo has been offered an original yet.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-3">
              {loaded.rows.map((r) => (
                <li key={r.photoId} className="card flex items-center gap-3 p-3">
                  {r.displayPath ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb(r.displayPath)}
                      alt=""
                      loading="lazy"
                      className="h-16 w-16 shrink-0 rounded-sm object-cover"
                    />
                  ) : (
                    <div className="h-16 w-16 shrink-0 rounded-sm bg-border-soft" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
                      <span className="truncate">{r.uploader ?? "Anonymous"}</span>
                      <span>{new Date(r.reservedAt).toLocaleString("en-GB", { timeZone: "UTC" })} UTC</span>
                      {r.status && (
                        <span className={`badge badge-${r.status}`}>{r.status}</span>
                      )}
                    </div>
                    {r.stored ? (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-sm">
                          {formatMegabytes(r.stored.size)} · {formatTypeLabel(r.stored.mimetype)}
                        </span>
                        <OriginalDownloadButton
                          photoId={r.photoId}
                          filename={originalFilename(event.slug, r.photoId, r.stored.mimetype)}
                        />
                      </div>
                    ) : (
                      <span className="text-sm text-ink-soft">Not received</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {loaded.offered > SHOWN && (
            <p className="mt-4 text-sm text-ink-soft">
              Showing the {SHOWN} most recent. The bulk download will include
              all of them.
            </p>
          )}
        </>
      )}
    </div>
  );
}
