// The event page's order below `lg` (Feature 010 design §4a). The DOM keeps
// the desktop order; below `lg` the page is a flex column and each block takes
// one of these. Written once, here, and imported by both ManageEventView and
// PhotoManager, so the sequence has a single source. Literal strings so
// Tailwind's source scanning finds them.
export const phoneOrder = {
  title: "max-lg:order-1",
  needsReview: "max-lg:order-2",
  tv: "max-lg:order-3",
  uploadStatus: "max-lg:order-4",
  library: "max-lg:order-5",
  panels: "max-lg:order-6",
} as const;
