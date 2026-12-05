"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";

export function CopyableLink({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="rounded-md border border-border bg-white p-2.5">
        <QRCodeSVG value={url} size={110} />
      </div>
      <span className="text-[12.5px] font-semibold text-ink-soft">
        {label}
      </span>
      {/* US-2 requires the URL readable as text, not only as a QR code —
          someone reading it aloud or typing it on a second device can't
          scan their own screen. */}
      <p className="w-full [overflow-wrap:anywhere] text-center text-[11px] leading-snug text-ink-faint select-all">
        {url}
      </p>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="btn btn-outline btn-sm w-full max-lg:min-h-11"
      >
        {copied ? "Copied!" : "Copy link"}
      </button>
    </div>
  );
}

// `origin` is resolved on the server (requestOrigin.ts) and passed in, so the
// server and client first renders are identical (Feature 005 design §1).
export function ShareLinks({ slug, origin }: { slug: string; origin: string }) {
  if (!origin) return null;

  return (
    <div className="grid grid-cols-2 gap-5">
      <CopyableLink label="Guest upload" url={`${origin}/e/${slug}`} />
      <CopyableLink
        label="Slideshow (TV)"
        url={`${origin}/e/${slug}/slideshow`}
      />
    </div>
  );
}
