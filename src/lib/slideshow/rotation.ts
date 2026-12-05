import type { Photo } from "@/lib/supabase/types";

// The slideshow's rotation (Feature 011 design §2-§8a). Pure, no I/O.

export type Rotation = {
  /** Every photo the screen may show, in playing order (§2). Ids unique. */
  photos: Photo[];
  /** The photo on screen. null exactly when `photos` is empty. */
  currentId: string | null;
  /** The photo on screen arrived by a cut or into an empty screen: absorb the next advance (§6). */
  fresh: boolean;
  /** A refresh is outstanding; ids changed by live updates since it was requested (§4c). */
  pending: { added: ReadonlySet<string>; removed: ReadonlySet<string> } | null;
};

export type RotationAction =
  | { type: "advance" } // the interval ticked
  | { type: "upsert"; photo: Photo } // live: a row that is approved and in the slideshow
  | { type: "remove"; id: string } // live: a row deleted, or no longer approved and in the slideshow
  | { type: "refreshStarted" } // a refresh has been requested
  | { type: "refreshed"; photos: Photo[] } // its answer: the full membership as of the request
  // A refresh's answer by id (Feature 014 design §2d): exactly these ids were members as of the
  // request; `rows` holds full rows for some of them.
  | { type: "membership"; ids: string[]; rows: Photo[] };

function showable(row: Partial<Photo>): boolean {
  return row.status === "approved" && row.in_slideshow === true;
}

/** Showable rows only, one per id (the last wins), in playing order (§8a, initRotation). */
function arrange(rows: Photo[]): Photo[] {
  const byId = new Map<string, Photo>();
  for (const row of rows) if (showable(row)) byId.set(row.id, row);
  return [...byId.values()].sort(comparePlayingOrder);
}

/**
 * The first photo after `place` in playing order, else the first of all (the
 * walk wraps), else undefined if there are none. `place` need not be in `photos`:
 * a departed photo is measured from where it was (design §4a).
 */
function after(photos: Photo[], place: Photo): Photo | undefined {
  return photos.find((p) => comparePlayingOrder(p, place) > 0) ?? photos[0];
}

/** The photo on screen is gone: cut to the one that would have followed it (§4a). */
function cut(departed: Photo, photos: Photo[]): Pick<Rotation, "photos" | "currentId" | "fresh"> {
  const next = after(photos, departed);
  return { photos, currentId: next?.id ?? null, fresh: next !== undefined };
}

export function initRotation(photos: Photo[]): Rotation {
  const arranged = arrange(photos);
  return { photos: arranged, currentId: arranged[0]?.id ?? null, fresh: false, pending: null };
}

export function currentPhoto(state: Rotation): Photo | undefined {
  return state.currentId === null ? undefined : state.photos.find((p) => p.id === state.currentId);
}

function withSets(
  state: Rotation,
  change: (added: Set<string>, removed: Set<string>) => void,
): Rotation["pending"] {
  if (!state.pending) return null;
  const added = new Set(state.pending.added);
  const removed = new Set(state.pending.removed);
  change(added, removed);
  return { added, removed };
}

export function rotationReducer(state: Rotation, action: RotationAction): Rotation {
  switch (action.type) {
    case "advance": {
      if (state.photos.length === 0) return state;
      // A photo that arrived by a cut, or into an empty screen, gets a full display time (§6).
      if (state.fresh) return { ...state, fresh: false };
      const current = currentPhoto(state);
      const next = current ? after(state.photos, current) : state.photos[0];
      if (!next || next.id === state.currentId) return state;
      return { ...state, currentId: next.id };
    }

    case "upsert": {
      const { photo } = action;
      const photos = arrange([...state.photos.filter((p) => p.id !== photo.id), photo]);
      const pending = withSets(state, (added, removed) => {
        added.add(photo.id);
        removed.delete(photo.id);
      });
      if (state.currentId === null) {
        return { ...state, photos, currentId: photo.id, fresh: true, pending };
      }
      return { ...state, photos, pending };
    }

    case "remove": {
      const { id } = action;
      const pending = withSets(state, (added, removed) => {
        added.delete(id);
        removed.add(id);
      });
      const departed = state.photos.find((p) => p.id === id);
      if (!departed) return pending ? { ...state, pending } : state;
      const photos = state.photos.filter((p) => p.id !== id);
      if (id !== state.currentId) return { ...state, photos, pending };
      return { ...state, ...cut(departed, photos), pending };
    }

    case "refreshStarted":
      return { ...state, pending: { added: new Set(), removed: new Set() } };

    case "membership": {
      // Build the snapshot §2d describes, here, so it is made from the rotation as it is at
      // dispatch, then apply `refreshed` to it: the cut, the pending sets and `fresh` follow.
      const fetched = new Map(action.rows.map((r) => [r.id, r]));
      const own = new Map(state.photos.map((p) => [p.id, p]));
      const snapshot: Photo[] = [];
      for (const listed of new Set(action.ids)) {
        const row = own.get(listed) ?? fetched.get(listed);
        if (row) snapshot.push(row); // `arrange` drops a fetched row that is not showable
      }
      return refresh(state, snapshot);
    }

    case "refreshed":
      return refresh(state, action.photos);
  }
}

/** A refresh's answer, as the full membership with rows (design §4c, §8a). */
function refresh(state: Rotation, photos: Photo[]): Rotation {
  let rows = arrange(photos);
  if (state.pending) {
    const { added, removed } = state.pending;
    // Live changes since the request win for their ids (§4c).
    const own = state.photos.filter((p) => added.has(p.id));
    rows = arrange([...rows.filter((p) => !removed.has(p.id) && !added.has(p.id)), ...own]);
  }
  const current = currentPhoto(state);
  if (current === undefined) {
    const first = rows[0];
    return { photos: rows, currentId: first?.id ?? null, fresh: first !== undefined, pending: null };
  }
  if (rows.some((p) => p.id === current.id)) {
    return { ...state, photos: rows, pending: null };
  }
  return { ...state, ...cut(current, rows), pending: null };
}

/** Maps a live change to an action, or null to ignore it (§7). */
export function actionFromChange(
  change: {
    eventType: "INSERT" | "UPDATE" | "DELETE";
    new?: Partial<Photo>;
    old?: Partial<Photo>;
  },
  eventId: string,
): RotationAction | null {
  if (change.eventType === "DELETE") {
    const id = change.old?.id;
    return id ? { type: "remove", id } : null;
  }
  const row = change.new;
  if (!row?.id || row.event_id !== eventId) return null;
  return showable(row) ? { type: "upsert", photo: row as Photo } : { type: "remove", id: row.id };
}

/**
 * A timestamp as an instant in milliseconds, or null if it does not parse.
 * The REST API and Realtime may format one instant differently (design §2), so
 * it is normalised first: a space between date and time becomes `T`, a bare
 * `±HH` offset gains `:00`, and fractional seconds are cut to three digits.
 */
function instantOf(value: string): number | null {
  let s = value.trim().replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, "$1T");
  if (/T\d{2}:\d{2}/.test(s)) {
    s = s.replace(/(\d)([+-]\d{2})$/, "$1$2:00");
    s = s.replace(/(\.\d{3})\d+/, "$1");
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Playing order (§2): (created_at as an instant, id). Exported for its own tests. */
export function comparePlayingOrder(
  a: Pick<Photo, "created_at" | "id">,
  b: Pick<Photo, "created_at" | "id">,
): number {
  const ta = instantOf(a.created_at);
  const tb = instantOf(b.created_at);
  if (ta !== null && tb !== null && ta !== tb) return ta < tb ? -1 : 1;
  // An unparseable value sorts last, so a surprise format misplaces a photo
  // instead of breaking the screen.
  if (ta === null && tb !== null) return 1;
  if (ta !== null && tb === null) return -1;
  return compareIds(a.id, b.id);
}
