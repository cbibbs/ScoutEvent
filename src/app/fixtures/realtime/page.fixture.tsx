import { RealtimeProbe } from "./RealtimeProbe";
import { requireFixtureMode } from "@/lib/fixtures";

export const dynamic = "force-dynamic";

// Feature 012 design §7b: a page for the realtime fake's guard rows. It joins
// the channel named by `?topic=` (privately with `?private=1`), shows the last
// broadcast it received, and can send one, guarded and unguarded.
export default async function RealtimeFixturePage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string; private?: string }>;
}) {
  requireFixtureMode();
  const { topic, private: priv } = await searchParams;
  return <RealtimeProbe topic={topic ?? "probe"} priv={priv === "1"} />;
}
