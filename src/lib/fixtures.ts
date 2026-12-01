import { notFound } from "next/navigation";

// Lock 1's second half (Feature 010 design §7b): a fixture page is a 404
// unless the server was started with the fixture flag, even if one were ever
// built by mistake.
export function requireFixtureMode(): void {
  if (process.env.SCOUTEVENT_FIXTURES !== "1") notFound();
}
