import type { PanelState } from "@/lib/approver/panel";
import type { Event, Photo } from "@/lib/supabase/types";
import type { Cursor } from "@/lib/review/keyset";
import { cursorOf } from "@/lib/review/keyset";
import { SLIDESHOW_PAGE_SIZE, SLIDESHOW_RECENT_COUNT } from "@/components/manage/constants";

// Synthetic scenario data for the layout check (Feature 010 design §7a). Used
// by the fixture pages (to build props) and by the Playwright network fake (to
// answer queries), so both sides agree on what "the database" holds.
//
// Everything here is invented. The images the fake serves are plain SVG
// shapes: no photograph, nothing resembling a person (CONSTITUTION principle 2).

export const FIXTURE_EVENT_ID = "00000000-0000-4000-8000-0000000000e1";
export const FIXTURE_SLUG = "fixture-event";

export type ImageShape = "portrait" | "landscape" | "wide";
export const SHAPE_SIZE: Record<ImageShape, { w: number; h: number }> = {
  portrait: { w: 1200, h: 1600 },
  landscape: { w: 1600, h: 1200 },
  wide: { w: 2560, h: 800 },
};
const SHAPES: ImageShape[] = ["portrait", "landscape", "wide"];

export const LONG_NAME = "Bartholomew-Maximilian Featherstonehaugh-Cholmondeley III";

const BASE = Date.parse("2026-12-01T10:00:00.000Z");

/** A UUID for photo `n`, for the scenarios whose photos a report names. */
export const fixtureUuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** `<shape>-<n>.svg`: the fake serves an SVG of that shape's size at this path. */
export function fixturePhoto(
  n: number,
  over: Partial<Photo> & { shape?: ImageShape } = {},
): Photo {
  const shape = over.shape ?? SHAPES[n % SHAPES.length];
  const { w, h } = SHAPE_SIZE[shape];
  return {
    id: `p${String(n).padStart(5, "0")}`,
    event_id: FIXTURE_EVENT_ID,
    storage_path: `${FIXTURE_EVENT_ID}/${shape}-${n}.svg`,
    uploader_name: `Guest ${n}`,
    status: "pending",
    in_slideshow: false,
    width: w,
    height: h,
    display_bytes: null,
    created_at: new Date(BASE + n * 60_000).toISOString(),
    ...over,
  };
}

export type ReviewScenarioName =
  | "deciding"
  | "notice"
  | "held"
  | "failed"
  | "preload"
  | "end"
  | "skipped"
  | "empty"
  | "loadfail"
  // One photo, for skipping it and going through it again (T5.2a item 1).
  | "single"
  // A refused decision empties the queue while more photos wait on the
  // server, so the notice meets "Loading…" and "Couldn't load" (item 5).
  | "noticeload"
  // Fifteen photos waiting up to the horizon (the first ten given), and one
  // more uploaded after it, in the db only (Feature 012 T2.3).
  | "horizon";

export const REVIEW_SCENARIOS: ReviewScenarioName[] = [
  "deciding",
  "notice",
  "held",
  "failed",
  "preload",
  "end",
  "skipped",
  "empty",
  "loadfail",
  "single",
  "noticeload",
  "horizon",
];

export type ReviewScenario = {
  props: {
    initialPhotos: Photo[] | null;
    horizon: Cursor | null;
    batchTotal: number | null;
  };
  /** What the fake database holds (may differ from what the page was given). */
  db: Photo[];
  /** The fake answers every read of `photos` with a server error. */
  failPhotoReads?: boolean;
};

export function reviewScenario(name: string): ReviewScenario {
  switch (name) {
    // 1100 waiting, three image shapes, a 60-character uploader name first.
    case "deciding":
    case "held":
    case "failed":
    case "preload": {
      const db = Array.from({ length: 1100 }, (_, i) => fixturePhoto(i));
      db[0] = { ...db[0], uploader_name: LONG_NAME };
      return {
        props: {
          initialPhotos: db.slice(0, 10),
          horizon: cursorOf(db[db.length - 1]),
          batchTotal: 1100,
        },
        db,
      };
    }
    // The first photo was decided elsewhere after this page loaded: the
    // reviewer's first Approve is refused and a notice appears.
    case "notice": {
      const db = [0, 1, 2].map((i) => fixturePhoto(i));
      const stale = db.map((p) => ({ ...p }));
      db[0] = { ...db[0], status: "approved", in_slideshow: true };
      return {
        props: { initialPhotos: stale, horizon: cursorOf(db[2]), batchTotal: 3 },
        db,
      };
    }
    // One photo to decide, two more that arrive after the horizon.
    case "end": {
      const db = [0, 1, 2].map((i) => fixturePhoto(i));
      return {
        props: { initialPhotos: [db[0]], horizon: cursorOf(db[0]), batchTotal: 1 },
        db,
      };
    }
    // Two photos; skipping both reaches "skipped remain".
    case "skipped": {
      const db = [0, 1].map((i) => fixturePhoto(i));
      return {
        props: { initialPhotos: db, horizon: cursorOf(db[1]), batchTotal: 2 },
        db,
      };
    }
    case "empty":
      return { props: { initialPhotos: [], horizon: null, batchTotal: 0 }, db: [] };
    case "loadfail": {
      const db = [0, 1].map((i) => fixturePhoto(i));
      return {
        props: { initialPhotos: null, horizon: cursorOf(db[1]), batchTotal: null },
        db,
        failPhotoReads: true,
      };
    }
    case "single": {
      const db = [fixturePhoto(0)];
      return {
        props: { initialPhotos: db, horizon: cursorOf(db[0]), batchTotal: 1 },
        db,
      };
    }
    // A full first page, whose last photo was decided elsewhere after the page
    // loaded, and one more photo still waiting. Skip the first nine and the
    // refused Approve on the tenth leaves the queue empty and not exhausted:
    // "Loading…", or "Couldn't load more photos", with the notice.
    case "noticeload": {
      const db = Array.from({ length: 11 }, (_, i) => fixturePhoto(i));
      const stale = db.slice(0, 10).map((p) => ({ ...p }));
      db[9] = { ...db[9], status: "approved", in_slideshow: true };
      return {
        props: { initialPhotos: stale, horizon: cursorOf(db[10]), batchTotal: 11 },
        db,
      };
    }
    // Photos 0-14 are waiting at the horizon (the newest of them, 14); photo
    // 15 arrived after it. The page was given the first ten.
    case "horizon": {
      const db = Array.from({ length: 16 }, (_, i) => fixturePhoto(i));
      return {
        props: { initialPhotos: db.slice(0, 10), horizon: cursorOf(db[14]), batchTotal: 15 },
        db,
      };
    }
    default:
      throw new Error(`Unknown review scenario: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// The event page (ManageEventView), owner scenarios (design §7c).

export type ManageScenarioName =
  | "busy"
  // Day-3 curation (Feature 013 §9c): ~220 approved over three local days, ~150
  // on the TV, some rejected, some pending.
  | "curation"
  // About 120 waiting, for the 48-card page and its top-up (Feature 013 §9c).
  | "bigqueue"
  | "empty"
  | "drained"
  // The server's pending count failed (T5.2a item 4).
  | "unknowncount"
  // The TV list loaded empty although photos are on the TV, and the case
  // where its fetch failed (item 7).
  | "tvempty"
  | "tvfail"
  // `busy`, with UUID ids on the TV's photos, because the now row's reports carry
  // UUIDs only (Feature 012 T7.4; `parseReport`).
  | "tvnow"
  // Who uploaded each photo: named, nameless, long-named and a typed "Guest"
  // in every section (Feature 013 §16f).
  | "uploaders";
export const MANAGE_SCENARIOS: ManageScenarioName[] = [
  "busy",
  "curation",
  "bigqueue",
  "empty",
  "drained",
  "unknowncount",
  "tvempty",
  "tvfail",
  "tvnow",
  "uploaders",
];

export const FIXTURE_ORIGIN = "https://scoutevent.fixture.test";

export type ManageScenario = {
  event: Event;
  needsReview: { items: Photo[]; count: number };
  slideshow: { items: Photo[]; count: number };
  library: { items: Photo[]; count: number };
  /** The newest photos in the slideshow, in playing order, oldest of them first (what the server page passes). */
  tvRecent: Photo[];
  totalPhotoCount: number;
  /** False when the server's pending count failed (it then passes 0). */
  needsReviewCountKnown: boolean;
  /** False when the server's "On the TV" fetch failed (it then passes []). */
  tvRecentOk: boolean;
  /** What the fake database holds. */
  db: Photo[];
  /**
   * Needs review's page size for this scenario. The scenarios Feature 012's and 009's
   * rows use keep their old 8; this feature's own pass the real 48 (Feature 013 T4.7).
   */
  pageSize: number;
  /** The `photo_originals` rows the fake database holds (Feature 013 §7h); none when absent. */
  originals?: { photo_id: string; original_path: string }[];
};

function fixtureEvent(over: Partial<Event> = {}): Event {
  return {
    id: FIXTURE_EVENT_ID,
    organizer_id: "00000000-0000-4000-8000-0000000000a1",
    name: "Wood Badge Section One Weekend Gathering and Photo Collection 2027",
    slug: FIXTURE_SLUG,
    description: null,
    event_date: "2027-02-05",
    upload_starts_at: null,
    upload_ends_at: null,
    moderation_enabled: true,
    slideshow_interval_seconds: 8,
    photo_limit: 250,
    uploads_paused: false,
    photo_quality: "fast",
    created_at: "2026-11-01T09:00:00.000Z",
    ...over,
  };
}

// Pending photos are numbered from 0, approved-on-the-TV from 1000, the rest
// of the library from 2000, so a test can say which is which from the id.
const TV_BASE = 1000;
const LIB_BASE = 2000;
const newestFirst = (a: Photo, b: Photo) =>
  a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : -1;

/**
 * The zone the `curation` scenario's days are in. A layout row sets the browser's
 * `timezoneId` to it, so "a day" means the same to the page and to the data.
 * Chicago is UTC-6 in December, with no clock change in the scenario's span.
 */
export const FIXTURE_TZ = "America/Chicago";
/** The three local days of the `curation` scenario, in order. */
export const CURATION_DAYS = ["2026-12-04", "2026-12-05", "2026-12-06"] as const;
const CURATION_BASE = 3000;
const BIGQUEUE_PENDING = 120;
const PAGE_OF_PHOTOS = 48; // the page the server hands the grids (Feature 013 P3)

/**
 * Approved photos per local day, rejected per day, and the pending ones. The
 * rejected are more than a page, so a Library filtered to them has more matching
 * than shown (Feature 013 §9c).
 */
const CURATION_SHAPE = { approved: [80, 70, 70], rejected: [0, 30, 30], pending: 30 };

/**
 * The `curation` scenario's photos. Each day's photos are spread across the whole
 * local day, the first 30 seconds after local midnight and the last 30 before the
 * next, so a day filter that is off by a few hours or by the zone changes the set.
 * Every third approved photo is out of the slideshow.
 */
export function curationPhotos(): { pending: Photo[]; approved: Photo[]; rejected: Photo[] } {
  const midnightUtc = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return Date.UTC(y, m - 1, d, 6, 0, 0); // Chicago, UTC-6
  };
  const spread = (day: string, n: number, k: number) => {
    const span = 86_400_000 - 60_000;
    return new Date(midnightUtc(day) + 30_000 + Math.round((span * k) / Math.max(1, n - 1))).toISOString();
  };
  const approved: Photo[] = [];
  const rejected: Photo[] = [];
  let n = CURATION_BASE;
  CURATION_DAYS.forEach((day, di) => {
    const a = CURATION_SHAPE.approved[di];
    for (let k = 0; k < a; k++) {
      approved.push(
        fixturePhoto(n, {
          status: "approved",
          in_slideshow: approved.length % 3 !== 2,
          created_at: spread(day, a, k),
        }),
      );
      n++;
    }
    const r = CURATION_SHAPE.rejected[di];
    for (let k = 0; k < r; k++) {
      // Between the approved ones: offset by half a step.
      const t = Date.parse(spread(day, a, k)) + 90_000;
      rejected.push(
        fixturePhoto(n, { status: "rejected", in_slideshow: false, created_at: new Date(t).toISOString() }),
      );
      n++;
    }
  });
  const pending = Array.from({ length: CURATION_SHAPE.pending }, (_, i) => fixturePhoto(i));
  return { pending, approved, rejected };
}

// The phone's list: the newest `n` TV photos, in playing order (Feature 012 §4k).
const tvRecentOf = (tv: Photo[], n: number = SLIDESHOW_RECENT_COUNT) =>
  [...tv].sort(newestFirst).slice(0, n).reverse();

const byPlayingOrder = (a: Photo, b: Photo) =>
  a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1;

export function manageScenario(name: string): ManageScenario {
  switch (name) {
    case "curation": {
      const { pending, approved, rejected } = curationPhotos();
      const tv = approved.filter((p) => p.in_slideshow);
      const nonPending = [...approved, ...rejected];
      const db = [...pending, ...nonPending];
      return {
        event: fixtureEvent(),
        needsReview: { items: pending.slice(0, PAGE_OF_PHOTOS), count: pending.length },
        slideshow: { items: [...tv].sort(byPlayingOrder).slice(0, SLIDESHOW_PAGE_SIZE), count: tv.length },
        library: {
          items: [...nonPending].sort(newestFirst).slice(0, PAGE_OF_PHOTOS),
          count: nonPending.length,
        },
        tvRecent: tvRecentOf(tv),
        totalPhotoCount: db.length,
        needsReviewCountKnown: true,
        tvRecentOk: true,
        db,
        pageSize: 48,
      };
    }
    case "bigqueue": {
      const pending = Array.from({ length: BIGQUEUE_PENDING }, (_, i) => fixturePhoto(i));
      const tv = Array.from({ length: 6 }, (_, i) =>
        fixturePhoto(TV_BASE + i, { status: "approved", in_slideshow: true }),
      );
      const db = [...pending, ...tv];
      return {
        event: fixtureEvent(),
        needsReview: { items: pending.slice(0, PAGE_OF_PHOTOS), count: pending.length },
        slideshow: { items: tv, count: tv.length },
        library: { items: [...tv].sort(newestFirst), count: tv.length },
        tvRecent: tvRecentOf(tv, Infinity),
        totalPhotoCount: db.length,
        needsReviewCountKnown: true,
        tvRecentOk: true,
        db,
        pageSize: 48,
      };
    }
    case "uploaders": {
      const names: (string | null)[] = ["Ann", null, LONG_NAME, "Guest"];
      const pending = names.map((n, i) => fixturePhoto(i, { uploader_name: n }));
      const tv = names.map((n, i) =>
        fixturePhoto(TV_BASE + i, { status: "approved", in_slideshow: true, uploader_name: n }),
      );
      const rest = [
        fixturePhoto(LIB_BASE, { status: "approved", in_slideshow: false, uploader_name: null }),
        fixturePhoto(LIB_BASE + 1, { status: "rejected", in_slideshow: false, uploader_name: null }),
      ];
      const db = [...pending, ...tv, ...rest];
      const nonPending = [...tv, ...rest];
      return {
        event: fixtureEvent(),
        needsReview: { items: pending, count: pending.length },
        slideshow: { items: [...tv].sort(byPlayingOrder), count: tv.length },
        library: { items: [...nonPending].sort(newestFirst), count: nonPending.length },
        tvRecent: tvRecentOf(tv),
        totalPhotoCount: db.length,
        needsReviewCountKnown: true,
        tvRecentOk: true,
        db,
        pageSize: 48,
      };
    }
    // 14 waiting, 58 on the TV, 220 in the library (58 of them the TV's),
    // a long event name, near the photo limit.
    case "busy":
    case "drained":
    case "unknowncount":
    case "tvempty":
    case "tvfail":
    case "tvnow": {
      const pendingCount = name === "drained" ? 5 : 14;
      const pending = Array.from({ length: pendingCount }, (_, i) => fixturePhoto(i));
      const tv = Array.from({ length: 58 }, (_, i) =>
        fixturePhoto(TV_BASE + i, {
          status: "approved",
          in_slideshow: true,
          ...(name === "tvnow" ? { id: fixtureUuid(TV_BASE + i) } : {}),
        }),
      );
      const rest = Array.from({ length: 162 }, (_, i) =>
        fixturePhoto(LIB_BASE + i, {
          status: i % 3 === 0 ? "rejected" : "approved",
          in_slideshow: false,
        }),
      );
      const db = [...pending, ...tv, ...rest];
      const nonPending = [...tv, ...rest];
      return {
        event: fixtureEvent(),
        needsReview: {
          // Drained: other reviewers have decided every card this page loaded,
          // but the server count still says photos are waiting.
          items: name === "busy" || name === "tvnow" ? pending.slice(0, 8) : [],
          count: name === "unknowncount" ? 0 : pendingCount,
        },
        slideshow: { items: tv.slice(0, 16), count: tv.length },
        library: { items: [...nonPending].sort(newestFirst).slice(0, 24), count: nonPending.length },
        tvRecent:
          name === "tvempty" || name === "tvfail"
            ? []
            : tvRecentOf(tv),
        totalPhotoCount: db.length,
        needsReviewCountKnown: name !== "unknowncount",
        tvRecentOk: name !== "tvfail",
        db,
        pageSize: 8,
      };
    }
    case "empty":
      return {
        event: fixtureEvent({ name: "Troop Camporee", photo_limit: 1100 }),
        needsReview: { items: [], count: 0 },
        slideshow: { items: [], count: 0 },
        library: { items: [], count: 0 },
        tvRecent: [],
        totalPhotoCount: 0,
        needsReviewCountKnown: true,
        tvRecentOk: true,
        db: [],
        pageSize: 8,
      };
    default:
      throw new Error(`Unknown manage scenario: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// The slideshow (Feature 011 design §9b).

export type SlideshowScenario = {
  event: Event;
  /** What the server page would pass as `initialPhotos`: six on the TV, n = 10 ... 60. */
  initial: Photo[];
  /** What the fake database holds; a test replaces or edits it between refreshes. */
  db: Photo[];
};

/** A photo on the TV: `n` places it in upload order (10, 20, ... so a test can slip one between). */
export function tvPhoto(n: number, over: Partial<Photo> = {}): Photo {
  return fixturePhoto(n, { status: "approved", in_slideshow: true, ...over });
}

/**
 * Scenarios: "steady" (six photos), "empty" (the page load failed: the screen opens
 * holding nothing and the database holds the six; Feature 014 P5), and "capped"
 * (1,050 photos, past the service's 1,000-row cap; Feature 014 §1b).
 */
export function slideshowScenario(name: string): SlideshowScenario {
  if (name !== "steady" && name !== "empty" && name !== "capped") {
    throw new Error(`Unknown slideshow scenario: ${name}`);
  }
  // Six photos and a 4-second display time: the ticks fall at 4, 8, ... 28, 32 s,
  // clear of the 30-second refresh, so a test can say which photo is up when it lands.
  const six = [10, 20, 30, 40, 50, 60].map((n) => tvPhoto(n));
  // "capped" plays so slowly that the first photo is still up when the refresh at 30 s lands.
  const event = fixtureEvent({
    slideshow_interval_seconds: name === "capped" ? 100 : 4,
    photo_limit: name === "capped" ? 1100 : 250,
  });
  if (name === "empty") return { event, initial: [], db: [...six] };
  if (name === "steady") return { event, initial: six, db: [...six] };
  // The six play first (they are the oldest) and sort last by id, after 1,044 others
  // whose ids start with "a": by id the six are past the 1,000th, in a read that stops there.
  const others = Array.from({ length: 1044 }, (_, i) =>
    tvPhoto(100 + i, { id: `a${String(i).padStart(5, "0")}` }),
  );
  const all = [...six, ...others];
  return { event, initial: all, db: [...all] };
}

// ---------------------------------------------------------------------------
// The claim page (Feature 009 T3.1, Feature 010 §5): what the server page
// would hand to the view, per state it renders on arrival.

export type ApproveScenarioName =
  | "open"
  | "last"
  | "full"
  | "invalid"
  | "account-owner"
  | "account-other";
export const APPROVE_SCENARIOS: ApproveScenarioName[] = [
  "open",
  "last",
  "full",
  "invalid",
  "account-owner",
  "account-other",
];

export const FIXTURE_TOKEN = "fixtureToken-0123456789abcdefghijklmnop";
export const LONG_EMAIL = "bartholomew.featherstonehaugh-cholmondeley@a-very-long-domain-name.example.org";

export type ApproveScenario = {
  token: string;
  preview: { eventName: string; placesRemaining: number } | null;
  account: { email: string | null; ownedSlug: string | null } | null;
};

export function approveScenario(name: string): ApproveScenario {
  const preview = (placesRemaining: number) => ({ eventName: fixtureEvent().name, placesRemaining });
  switch (name) {
    case "open":
      return { token: FIXTURE_TOKEN, preview: preview(3), account: null };
    case "last":
      return { token: FIXTURE_TOKEN, preview: preview(1), account: null };
    case "full":
      return { token: FIXTURE_TOKEN, preview: preview(0), account: null };
    case "invalid":
      return { token: FIXTURE_TOKEN, preview: null, account: null };
    case "account-owner":
      return {
        token: FIXTURE_TOKEN,
        preview: preview(3),
        account: { email: "owner@example.org", ownedSlug: FIXTURE_SLUG },
      };
    case "account-other":
      return {
        token: FIXTURE_TOKEN,
        preview: preview(3),
        account: { email: LONG_EMAIL, ownedSlug: null },
      };
    default:
      throw new Error(`Unknown approve scenario: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// The owner's reviewer-link panel (Feature 009 T4.1-T4.3).

export const FIXTURE_LINK_TOKEN = "fixtureLinkToken-abcdefghijklmnopqrstuvwx";

export function panelScenario(name: string): PanelState {
  switch (name) {
    case "none":
      return { status: "none" };
    case "link":
      return { status: "link", token: FIXTURE_LINK_TOKEN, placeLimit: 4, taken: 2 };
    case "unavailable":
      return { status: "unavailable" };
    case "failed":
      return { status: "failed" };
    default:
      throw new Error(`Unknown panel scenario: ${name}`);
  }
}

// ---------------------------------------------------------------------------
// The dashboard's list, by session type (Feature 009 T5.1).

export type DashboardScenario = { events: Event[]; approver: boolean };

export function dashboardScenario(name: string): DashboardScenario {
  const events = [
    fixtureEvent(),
    fixtureEvent({
      id: "00000000-0000-4000-8000-0000000000e2",
      name: "Troop Camporee",
      slug: "troop-camporee",
      event_date: null,
    }),
  ];
  switch (name) {
    case "owner":
      return { events, approver: false };
    case "owner-empty":
      return { events: [], approver: false };
    case "approver":
      return { events: [events[0]], approver: true };
    case "approver-empty":
      return { events: [], approver: true };
    default:
      throw new Error(`Unknown dashboard scenario: ${name}`);
  }
}
