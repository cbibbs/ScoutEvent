"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Mints a 60-second signed URL only when pressed, and goes to it. Nothing
// signed is ever rendered into the page (design §6, §3c). The reserved name
// is a write credential, so the page does not pass it down: the button reads
// it from `photo_originals` as the owner, at the moment of the press.
export function OriginalDownloadButton({
  photoId,
  filename,
}: {
  photoId: string;
  filename: string;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onPress() {
    setBusy(true);
    setFailed(false);
    try {
      const supabase = createClient();
      const { data: row, error: rowError } = await supabase
        .from("photo_originals")
        .select("original_path")
        .eq("photo_id", photoId)
        .maybeSingle();
      if (rowError || !row) throw new Error("no reservation");
      const { data, error } = await supabase.storage
        .from("originals")
        .createSignedUrl(row.original_path, 60, { download: filename });
      if (error || !data?.signedUrl) throw new Error("no signed url");
      window.location.assign(data.signedUrl);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={onPress}
        disabled={busy}
        className="btn btn-outline btn-sm min-h-11 min-w-11"
      >
        {busy ? "Preparing…" : "Download original"}
      </button>
      {failed && (
        <p role="alert" className="text-[13px] text-danger">
          Couldn&apos;t prepare this download. Try again.
        </p>
      )}
    </div>
  );
}
