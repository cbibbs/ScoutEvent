import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Bundled variable woff2 files (latin subset, normal style), the same files
// Google serves. Builds must not fetch fonts: specs/PROJECT.md "Builds must
// not depend on the network".
const fraunces = localFont({
  src: "./fonts/Fraunces-latin.woff2",
  variable: "--font-fraunces",
  weight: "500 700",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

const workSans = localFont({
  src: "./fonts/WorkSans-latin.woff2",
  variable: "--font-work-sans",
  weight: "400 700",
  style: "normal",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ScoutEvent",
  description:
    "Collect photos from your event and show them as a live slideshow.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${workSans.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
