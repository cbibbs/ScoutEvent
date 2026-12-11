import type { ReactNode } from "react";

// The row above each desktop grid that holds the selection control and the bulk
// actions (Feature 013 design §3, P6). It is the same size and in the same place
// whether or not anything is selected, so starting, changing or clearing a
// selection never moves the grid. It is only ever rendered inside a wrapper that
// is hidden below `lg` (PROJECT.md, "Hide on a plain wrapper").
//
// `.bulkbar` marks a live selection, as it always has; the idle row does not
// carry it.

export type MatchingActionButton = {
  label: string;
  onClick: () => void;
  tone: "primary" | "plain" | "danger";
};

export function SelectionRow({
  name,
  label,
  selected,
  notShown,
  onSelectAll,
  onClear,
  offer,
  allMatching,
  progress,
  busy = false,
  children,
}: {
  /** The section's name, shown at the row's left: "Needs review", "On the TV", "Library" (§15c). */
  name: string;
  /** Names the toolbar, e.g. "Library selection". */
  label: string;
  selected: number;
  /** How many cards "Select all shown" left out because their image had not loaded (P4). */
  notShown: number;
  onSelectAll: () => void;
  onClear: () => void;
  /** "Select all N matching", offered to the owner once every shown card is selected (US-63). */
  offer?: { count: number; onClick: () => void } | null;
  /** All matching photos are selected: only actions that take photos off the screen (P1). */
  allMatching?: { count: number; note: string; actions: MatchingActionButton[] } | null;
  /** A deletion is running (Feature 013 §7b B9): "Deleting… N of M" in place of the count. */
  progress?: { done: number; total: number } | null;
  busy?: boolean;
  /** The grid's page-level bulk actions, shown while a selection of cards exists. */
  children?: ReactNode;
}) {
  const live = selected > 0 || !!allMatching;
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={`mb-4 flex h-[52px] items-center gap-2 rounded-md px-4 ${
        live ? "bulkbar" : "border border-border-soft bg-white"
      }`}
    >
      <span className="shrink-0 text-[13.5px] font-bold">{name}</span>
      <button
        type="button"
        onClick={onSelectAll}
        disabled={busy}
        className={
          live
            ? "btn btn-sm shrink-0 border border-white/35 bg-transparent text-white"
            : "select-chip shrink-0"
        }
      >
        Select all shown
      </button>
      {progress ? (
        <span className="shrink-0 text-[13.5px] font-bold">
          Deleting… {progress.done} of {progress.total}
        </span>
      ) : allMatching ? (
        <span className="shrink-0 text-[13.5px] font-bold">
          All {allMatching.count} matching selected
        </span>
      ) : selected > 0 || notShown > 0 ? (
        <>
          <span className="shrink-0 text-[13.5px] font-bold">{selected} selected</span>
          {notShown > 0 && (
            <span className={`shrink-0 text-[13px] ${live ? "text-white/70" : "text-ink-soft"}`}>
              {" "}
              · {notShown} not loaded
            </span>
          )}
        </>
      ) : (
        <span className="shrink-0 text-[13.5px] font-bold">Nothing selected</span>
      )}
      {live && (
        <button
          type="button"
          disabled={busy}
          onClick={onClear}
          className="btn btn-ghost btn-sm shrink-0 text-white/60"
        >
          Clear
        </button>
      )}
      {!progress && !allMatching && offer && (
        <button
          type="button"
          onClick={offer.onClick}
          disabled={busy}
          className="btn btn-sm shrink-0 border border-white/35 bg-transparent text-white"
        >
          Select all {offer.count} matching
        </button>
      )}
      <div className="min-w-0 flex-grow" />
      {allMatching ? (
        <>
          <span className="line-clamp-2 min-w-0 text-xs leading-tight text-white/70">
            {allMatching.note}
          </span>
          {allMatching.actions.map((a) => (
            <button
              key={a.label}
              type="button"
              disabled={busy}
              onClick={a.onClick}
              className={`btn btn-sm shrink-0 ${
                a.tone === "primary"
                  ? "btn-primary"
                  : a.tone === "danger"
                    ? "bg-danger text-white"
                    : "border border-white/35 bg-transparent text-white"
              }`}
            >
              {a.label}
            </button>
          ))}
        </>
      ) : (
        selected > 0 && children
      )}
    </div>
  );
}
