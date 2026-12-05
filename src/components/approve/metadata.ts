import type { Metadata } from "next";

// The claim page carries a credential in its address, so it asks browsers not
// to send it on as a referrer and crawlers not to index it (Feature 009
// design §3 step 4). Shared by the real route and its layout fixture.
export const approveMetadata: Metadata = {
  title: "Review photos",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
