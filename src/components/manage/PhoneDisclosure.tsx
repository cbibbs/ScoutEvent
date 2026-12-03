"use client";

import { useId, useState, type ReactNode } from "react";

// A card that is a collapsed disclosure below `lg` and today's card at `lg`
// and up (Feature 010 design §4f). Closed on every load; nothing is
// remembered. The body stays mounted while hidden, so a form inside keeps its
// unsaved input and a component its state: only visibility changes.
//
// Two headings, not a button that does nothing on desktop: the plain heading
// is `display: none` below `lg`, the button is hidden at `lg`, so only one
// heading is in the accessibility tree at any width. Component classes such as `.section-label` set `display`
// outside Tailwind's layers and would beat `hidden`, so visibility is put on
// plain elements.
export function PhoneDisclosure({
  title,
  children,
  className = "",
  badge,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  /** Shown in the phone header beside the title, e.g. "Unsaved" (T5.6). */
  badge?: string;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  return (
    <section className={`card lg:p-6 ${className}`}>
      <div className="hidden lg:block">
        <h2 className="section-label mb-4">{title}</h2>
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left lg:hidden"
      >
        <span className="section-label">{title}</span>
        {badge && (
          <span className="ml-auto text-[13px] font-semibold text-warn">
            {badge}
          </span>
        )}
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`shrink-0 text-ink-faint transition-transform ${open ? "rotate-180" : ""}`}
        >
          <path d="M6 9 L12 15 L18 9" />
        </svg>
      </button>
      <div id={bodyId} className={open ? "px-4 pt-1 pb-4 lg:p-0" : "max-lg:hidden"}>
        {children}
      </div>
    </section>
  );
}
