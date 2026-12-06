// Tuning constants, not protocol (design.md §1 of specs/004-photo-library-at-scale).
// Feature 013 P3: 48 to a page in Needs review and the Library; the slideshow
// section stays 16.
export const NEEDS_REVIEW_PAGE_SIZE = 48;
export const SLIDESHOW_PAGE_SIZE = 16;
export const LIBRARY_PAGE_SIZE = 48;

export const POLL_FALLBACK_MS = 30_000;

// A slideshow refresh that has not been answered by now is abandoned, so a
// request that hangs cannot stop every later refresh (Feature 011 design §4b,
// brought forward from Feature 014 §5). Under POLL_FALLBACK_MS, so a hung
// refresh never delays the next one; above the client's own retries of a
// failed read (up to three, after 1, 2 and 4 s).
export const REFRESH_ABANDON_MS = 25_000;

// After a change lands, re-ask the server for section counts rather than
// guessing them locally (design.md §3). Debounced so a burst of uploads
// or one bulk action collapses into a single refresh.
export const COUNT_REFRESH_DEBOUNCE_MS = 800;

// The phone's "On the TV" list: the newest photos in the slideshow (Feature
// 010 design §4c, §6). Six rows of three. A tuning constant.
export const SLIDESHOW_RECENT_COUNT = 18;
